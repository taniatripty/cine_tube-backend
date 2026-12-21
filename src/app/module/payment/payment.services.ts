import Stripe from "stripe";
import {
  AccessType,
  MediaStatus,
  PaymentStatus,
  PaymentPurpose,
  RefundRequestStatus,
  RentDuration,
  SubscriptionStatus,
  UserRole,
  NotificationType,
} from "../../../generated/prisma/enums";
import { stripe } from "../../config/stripe.config";
import { prisma } from "../../lib/prisma";
import { envVars } from "../../config/env";
import status from "http-status";
import AppError from "../../errorHandler/AppError";
import { IRequest } from "../../interface/requestUser.interface";
import { randomUUID } from "node:crypto";
import { sendEmail } from "../../utils/email";
import { uploadFileToCloudinary } from "../../config/cloudinary.config";
import { generatePaymentReceiptPdf } from "./payment.utils";
import { notificationService } from "../notification/notification.services";

type PaymentEventUpdate = {
  event: Stripe.Event;
  paymentId: string;
  stripeObjectId: string;
  status: PaymentStatus;
  paymentIntentId?: string;
  paidAt?: Date;
  mediaId?: string;
  accessType?: AccessType;
};

const findPaymentIdByIntent = async (paymentIntentId: string) => {
  const payment = await prisma.payment.findUnique({
    where: { stripePaymentIntentId: paymentIntentId },
    select: { id: true },
  });

  return payment?.id;
};

const getMediaIdFromPaymentGatewayData = (data: unknown): string | null => {
  if (typeof data !== "object" || data === null || Array.isArray(data)) {
    return null;
  }

  const mediaId = "mediaId" in data ? data.mediaId : null;
  return typeof mediaId === "string" ? mediaId : null;
};

const sendPaymentConfirmation = async (paymentId: string) => {
  const payment = await prisma.payment.findUnique({
    where: { id: paymentId },
    select: {
      id: true,
      transactionId: true,
      purpose: true,
      amount: true,
      currency: true,
      paidAt: true,
      invoiceUrl: true,
      user: {
        select: {
          name: true,
          email: true,
        },
      },
      mediaAccesses: {
        select: {
          media: {
            select: { title: true },
          },
        },
      },
    },
  });

  if (!payment) {
    throw new Error(`Payment ${paymentId} was not found when sending its receipt`);
  }
  if (!payment.paidAt) {
    throw new Error(`Paid payment ${paymentId} is missing its paid timestamp`);
  }

  const itemName =
    payment.mediaAccesses[0]?.media.title ??
    (payment.purpose === PaymentPurpose.SUBSCRIPTION
      ? "CineTube subscription"
      : "CineTube media access");
  const amount = Number(payment.amount).toFixed(2);
  const receipt = await generatePaymentReceiptPdf({
    customerName: payment.user.name,
    customerEmail: payment.user.email,
    paymentId: payment.id,
    transactionId: payment.transactionId,
    itemName,
    purpose: payment.purpose.replaceAll("_", " "),
    amount,
    currency: payment.currency,
    paidAt: payment.paidAt,
  });
  const filename = `payment-receipt-${payment.transactionId}.pdf`;
  let invoiceUrl = payment.invoiceUrl;

  if (!invoiceUrl) {
    const uploadedReceipt = await uploadFileToCloudinary(receipt, filename);
    invoiceUrl = uploadedReceipt.secure_url;
    await prisma.payment.update({
      where: { id: payment.id },
      data: { invoiceUrl },
    });
  }

  await sendEmail({
    to: payment.user.email,
    subject: "Payment confirmed - CineTube",
    templateName: "payment-confirmation",
    templateData: {
      name: payment.user.name,
      itemName,
      amount,
      currency: payment.currency.toUpperCase(),
      transactionId: payment.transactionId,
      filename,
      invoiceUrl,
      paidAt: payment.paidAt.toLocaleString("en-US", {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone: "UTC",
      }),
    },
    attachments: [
      {
        filename,
        content: receipt,
        contentType: "application/pdf",
      },
    ],
  });
};

const updatePaymentFromEvent = async ({
  event,
  paymentId,
  stripeObjectId,
  status,
  paymentIntentId,
  paidAt,
  mediaId,
  accessType,
}: PaymentEventUpdate) => {
  const payment = await prisma.payment.findUnique({
    where: { id: paymentId },
    select: {
      id: true,
      userId: true,
      purpose: true,
      rentDuration: true,
      stripeEventId: true,
      paymentGatewayData: true,
    },
  });

  if (!payment) {
    throw new Error(`Payment ${paymentId} referenced by Stripe was not found`);
  }

  if (payment.stripeEventId === event.id) {
    return { message: `Event ${event.id} was already processed` };
  }

  const linkedMediaId =
    mediaId ?? getMediaIdFromPaymentGatewayData(payment.paymentGatewayData);
  const where =
    status === PaymentStatus.REFUNDED
      ? { id: payment.id }
      : {
          id: payment.id,
          status: {
            notIn: [PaymentStatus.PAID, PaymentStatus.REFUNDED],
          },
        };

  const result = await prisma.$transaction(async (transaction) => {
    const updateResult = await transaction.payment.updateMany({
      where,
      data: {
        status,
        stripeEventId: event.id,
        ...(paymentIntentId ? { stripePaymentIntentId: paymentIntentId } : {}),
        ...(paidAt ? { paidAt } : {}),
        paymentGatewayData: {
          eventId: event.id,
          eventType: event.type,
          objectId: stripeObjectId,
          ...(linkedMediaId ? { mediaId: linkedMediaId } : {}),
        },
      },
    });

    if (updateResult.count === 0) {
      return updateResult;
    }

    if (status === PaymentStatus.PAID) {
      await notificationService.notifyUser(transaction, payment.userId, {
        type: NotificationType.PAYMENT_SUCCESSFUL,
        title: "Payment successful",
        message: "Your payment was successful",
        entityType: "PAYMENT",
        entityId: payment.id,
        dedupeKey: `payment-success:${payment.id}`,
      });
      await notificationService.notifyAdmins(transaction, {
        type: NotificationType.NEW_PAYMENT,
        title: "New payment",
        message: "A payment was completed",
        entityType: "PAYMENT",
        entityId: payment.id,
        dedupeKey: `new-payment:${payment.id}`,
      });
    } else if (
      status === PaymentStatus.UNPAID &&
      (event.type === "checkout.session.async_payment_failed" ||
        event.type === "payment_intent.payment_failed")
    ) {
      await notificationService.notifyUser(transaction, payment.userId, {
        type: NotificationType.PAYMENT_FAILED,
        title: "Payment failed",
        message: "Your payment could not be processed",
        entityType: "PAYMENT",
        entityId: payment.id,
        dedupeKey: `payment-failed:${payment.id}:${event.id}`,
      });
      if (payment.purpose === PaymentPurpose.SUBSCRIPTION) {
        await notificationService.notifyAdmins(transaction, {
          type: NotificationType.SUBSCRIPTION_ISSUE,
          title: "Subscription issue",
          message: "A subscription payment failed",
          entityType: "PAYMENT",
          entityId: payment.id,
          dedupeKey: `subscription-payment-failed:${payment.id}:${event.id}`,
        });
      }
    } else if (status === PaymentStatus.REFUNDED) {
      await notificationService.notifyUser(transaction, payment.userId, {
        type: NotificationType.REFUND_SUCCESSFUL,
        title: "Refund successful",
        message: "Your refund has been processed",
        entityType: "PAYMENT",
        entityId: payment.id,
        dedupeKey: `refund-success:${payment.id}`,
      });
    }

    if (
      status === PaymentStatus.PAID &&
      payment.purpose !== PaymentPurpose.SUBSCRIPTION
    ) {
      if (linkedMediaId && accessType) {
        const existingAccess = await transaction.mediaAccess.findFirst({
          where: { paymentId: payment.id, mediaId: linkedMediaId },
          select: { id: true },
        });

        if (!existingAccess) {
          let expiresAt: Date | null = null;
          const startDate = paidAt ?? new Date();

          if (accessType === AccessType.RENT_MONTH) {
            expiresAt = new Date(startDate);
            expiresAt.setUTCMonth(expiresAt.getUTCMonth() + 1);
          } else if (accessType === AccessType.RENT_YEAR) {
            expiresAt = new Date(startDate);
            expiresAt.setUTCFullYear(expiresAt.getUTCFullYear() + 1);
          }

          await transaction.mediaAccess.create({
            data: {
              userId: payment.userId,
              mediaId: linkedMediaId,
              paymentId: payment.id,
              type: accessType,
              expiresAt,
            },
          });
        }
      }
    }

    if (status === PaymentStatus.REFUNDED) {
      await transaction.mediaAccess.updateMany({
        where: { paymentId: payment.id, revokedAt: null },
        data: { revokedAt: paidAt ?? new Date() },
      });
    }
    return updateResult;
  });

  if (result.count === 0) {
    return { message: `Ignoring stale event ${event.id} for payment ${paymentId}` };
  }

  if (status === PaymentStatus.PAID) {
    await sendPaymentConfirmation(payment.id);
  }

  return { message: `Payment ${paymentId} updated to ${status}` };
};

const getPaymentIdForIntent = async (paymentIntent: Stripe.PaymentIntent) => {
  const metadataPaymentId = paymentIntent.metadata.paymentId;
  if (metadataPaymentId) {
    return metadataPaymentId;
  }

  const paymentId = await findPaymentIdByIntent(paymentIntent.id);
  if (!paymentId) {
    throw new Error(
      `No payment is linked to Stripe PaymentIntent ${paymentIntent.id}`,
    );
  }

  return paymentId;
};

const subscriptionStatusByStripeStatus: Record<string, SubscriptionStatus> = {
  incomplete: SubscriptionStatus.INCOMPLETE,
  active: SubscriptionStatus.ACTIVE,
  past_due: SubscriptionStatus.PAST_DUE,
  canceled: SubscriptionStatus.CANCELED,
  unpaid: SubscriptionStatus.UNPAID,
  trialing: SubscriptionStatus.TRIALING,
  incomplete_expired: SubscriptionStatus.CANCELED,
};

const getLatestInvoicePaymentIntentId = async (
  subscription: Stripe.Subscription,
) => {
  const latestInvoice = subscription.latest_invoice;
  if (!latestInvoice) {
    return undefined;
  }

  const invoice =
    typeof latestInvoice === "string"
      ? await stripe.invoices.retrieve(latestInvoice)
      : latestInvoice;
  const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === "object" && value !== null && !Array.isArray(value);
  const invoicePayments = isRecord(invoice) && isRecord(invoice.payments)
    ? invoice.payments.data
    : undefined;

  if (!Array.isArray(invoicePayments)) {
    return undefined;
  }

  const payments: unknown[] = invoicePayments;
  for (const invoicePayment of payments) {
    const payment = isRecord(invoicePayment)
      ? invoicePayment.payment
      : undefined;
    const paymentIntent = isRecord(payment)
      ? payment.payment_intent
      : undefined;

    if (typeof paymentIntent === "string") {
      return paymentIntent;
    }
    if (isRecord(paymentIntent) && typeof paymentIntent.id === "string") {
      return paymentIntent.id;
    }
  }

  return undefined;
};

const syncSubscriptionFromStripe = async (
  subscriptionId: string,
  stripeEventId: string,
) => {
  const subscription = await stripe.subscriptions.retrieve(subscriptionId);
  const existing = await prisma.subscription.findUnique({
    where: { stripeSubscriptionId: subscription.id },
    select: { userId: true },
  });
  const userId = subscription.metadata.userId || existing?.userId;
  const paymentId = subscription.metadata.paymentId;

  if (!userId) {
    return {
      message: `Ignoring Stripe subscription ${subscription.id} without a linked user.`,
    };
  }

  if (subscription.status === "paused") {
    return {
      message: `Stripe subscription ${subscription.id} is paused; the local schema has no paused status.`,
    };
  }

  const status = subscriptionStatusByStripeStatus[subscription.status];
  if (!status) {
    throw new Error(
      `Stripe subscription status ${subscription.status} is not supported by the local schema.`,
    );
  }

  const item = subscription.items.data[0];
  if (!item) {
    throw new Error(`Stripe subscription ${subscription.id} has no price item.`);
  }

  const data = {
    userId,
    stripePriceId: item.price.id,
    billingInterval: item.price.recurring?.interval ?? null,
    billingIntervalCount: item.price.recurring?.interval_count ?? null,
    status,
    currentPeriodStart: new Date(item.current_period_start * 1000),
    currentPeriodEnd: new Date(item.current_period_end * 1000),
    cancelAtPeriodEnd: subscription.cancel_at_period_end,
    canceledAt: subscription.canceled_at
      ? new Date(subscription.canceled_at * 1000)
      : null,
  };

  let stripePaymentIntentId: string | undefined;
  if (paymentId) {
    const existingPayment = await prisma.payment.findUnique({
      where: { id: paymentId },
      select: { stripePaymentIntentId: true },
    });
    stripePaymentIntentId =
      existingPayment?.stripePaymentIntentId ??
      (existingPayment
        ? await getLatestInvoicePaymentIntentId(subscription)
        : undefined);
  }

  const isPaid =
    status === SubscriptionStatus.ACTIVE ||
    status === SubscriptionStatus.TRIALING;
  const { result, paymentPaid } = await prisma.$transaction(async (transaction) => {
    const previous = await transaction.subscription.findUnique({
      where: { stripeSubscriptionId: subscription.id },
      select: {
        status: true,
        cancelAtPeriodEnd: true,
      },
    });
    const syncedSubscription = await transaction.subscription.upsert({
      where: { stripeSubscriptionId: subscription.id },
      create: {
        ...data,
        stripeSubscriptionId: subscription.id,
      },
      update: data,
    });

    const wasActive =
      previous?.status === SubscriptionStatus.ACTIVE ||
      previous?.status === SubscriptionStatus.TRIALING;
    if (isPaid && !wasActive) {
      await notificationService.notifyUser(transaction, userId, {
        type: NotificationType.SUBSCRIPTION_SUCCESSFUL,
        title: "Subscription successful",
        message: "Your subscription is now active",
        entityType: "SUBSCRIPTION",
        entityId: syncedSubscription.id,
        dedupeKey: `subscription-active:${syncedSubscription.id}:${stripeEventId}`,
      });
    }

    if (data.cancelAtPeriodEnd && !previous?.cancelAtPeriodEnd) {
      await notificationService.notifyUser(transaction, userId, {
        type: NotificationType.SUBSCRIPTION_EXPIRING,
        title: "Subscription expiring",
        message: "Your subscription will expire soon",
        entityType: "SUBSCRIPTION",
        entityId: syncedSubscription.id,
        dedupeKey: `subscription-expiring:${syncedSubscription.id}:${stripeEventId}`,
      });
    }

    if (
      status === SubscriptionStatus.CANCELED &&
      previous?.status !== SubscriptionStatus.CANCELED
    ) {
      await notificationService.notifyUser(transaction, userId, {
        type: NotificationType.SUBSCRIPTION_EXPIRED,
        title: "Subscription expired",
        message: "Your premium access has expired",
        entityType: "SUBSCRIPTION",
        entityId: syncedSubscription.id,
        dedupeKey: `subscription-expired:${syncedSubscription.id}:${stripeEventId}`,
      });
    }

    const hasPaymentIssue =
      status === SubscriptionStatus.PAST_DUE ||
      status === SubscriptionStatus.UNPAID;
    if (hasPaymentIssue && previous?.status !== status) {
      await notificationService.notifyUser(transaction, userId, {
        type: NotificationType.PAYMENT_FAILED,
        title: "Payment failed",
        message: "Your payment could not be processed",
        entityType: "SUBSCRIPTION",
        entityId: syncedSubscription.id,
        dedupeKey: `subscription-payment-failed:${syncedSubscription.id}:${stripeEventId}`,
      });
      await notificationService.notifyAdmins(transaction, {
        type: NotificationType.SUBSCRIPTION_ISSUE,
        title: "Subscription issue",
        message: "A subscription payment failed",
        entityType: "SUBSCRIPTION",
        entityId: syncedSubscription.id,
        dedupeKey: `subscription-issue:${syncedSubscription.id}:${stripeEventId}`,
      });
    }

    let paymentPaid = false;
    if (paymentId) {
      const paymentUpdate = await transaction.payment.updateMany({
        where: {
          id: paymentId,
          subscriptionId: null,
          status: {
            notIn: [PaymentStatus.PAID, PaymentStatus.REFUNDED],
          },
        },
        data: {
          subscriptionId: syncedSubscription.id,
          status: isPaid ? PaymentStatus.PAID : PaymentStatus.UNPAID,
          paidAt: isPaid ? new Date() : null,
          stripeEventId,
          ...(stripePaymentIntentId ? { stripePaymentIntentId } : {}),
        },
      });

      if (paymentUpdate.count === 0) {
        await transaction.payment.updateMany({
          where: { id: paymentId },
          data: {
            subscriptionId: syncedSubscription.id,
            stripeEventId,
            ...(stripePaymentIntentId ? { stripePaymentIntentId } : {}),
          },
        });
      } else if (isPaid) {
        const payment = await transaction.payment.findUniqueOrThrow({
          where: { id: paymentId },
          select: { userId: true },
        });
        await notificationService.notifyUser(transaction, payment.userId, {
          type: NotificationType.PAYMENT_SUCCESSFUL,
          title: "Payment successful",
          message: "Your payment was successful",
          entityType: "PAYMENT",
          entityId: paymentId,
          dedupeKey: `payment-success:${paymentId}`,
        });
        await notificationService.notifyAdmins(transaction, {
          type: NotificationType.NEW_PAYMENT,
          title: "New payment",
          message: "A payment was completed",
          entityType: "PAYMENT",
          entityId: paymentId,
          dedupeKey: `new-payment:${paymentId}`,
        });
        paymentPaid = true;
      }
    }

    return { result: syncedSubscription, paymentPaid };
  });

  if (paymentId && paymentPaid) {
    await sendPaymentConfirmation(paymentId);
  }
  return result;
};

const handlerStripeWebhookEvent = async (event: Stripe.Event) => {
  switch (event.type) {
    case "checkout.session.completed":
    case "checkout.session.async_payment_succeeded":
    case "checkout.session.async_payment_failed":
    case "checkout.session.expired": {
      const session = event.data.object;
      if (session.mode === "subscription") {
        const subscriptionId =
          typeof session.subscription === "string"
            ? session.subscription
            : session.subscription?.id;

        if (!subscriptionId) {
          if (event.type === "checkout.session.expired") {
            return { message: `Checkout session ${session.id} expired.` };
          }
          throw new Error(
            `Stripe Checkout session ${session.id} has no subscription.`,
          );
        }

        return syncSubscriptionFromStripe(subscriptionId, event.id);
      }

      const paymentId = session.metadata?.paymentId;

      if (!paymentId) {
        throw new Error(
          `Stripe Checkout session ${session.id} has no paymentId metadata`,
        );
      }

      const paymentIntentId =
        typeof session.payment_intent === "string"
          ? session.payment_intent
          : session.payment_intent?.id;
      const succeeded =
        event.type === "checkout.session.async_payment_succeeded" ||
        (event.type === "checkout.session.completed" &&
          (session.payment_status === "paid" ||
            session.payment_status === "no_payment_required"));

      return updatePaymentFromEvent({
        event,
        paymentId,
        stripeObjectId: session.id,
        status: succeeded ? PaymentStatus.PAID : PaymentStatus.UNPAID,
        ...(succeeded ? { paidAt: new Date(event.created * 1000) } : {}),
        ...(paymentIntentId ? { paymentIntentId } : {}),
        ...(session.metadata?.mediaId
          ? { mediaId: session.metadata.mediaId }
          : {}),
        ...(session.metadata?.accessType &&
          Object.values(AccessType).includes(
            session.metadata.accessType as AccessType,
          )
          ? { accessType: session.metadata.accessType as AccessType }
          : {}),
      });
    }

    case "customer.subscription.created":
    case "customer.subscription.updated":
    case "customer.subscription.deleted": {
      const subscription = event.data.object;
      return syncSubscriptionFromStripe(subscription.id, event.id);
    }

    case "payment_intent.succeeded":
    case "payment_intent.payment_failed": {
      const paymentIntent = event.data.object;
      const paymentId = await getPaymentIdForIntent(paymentIntent);
      const succeeded = event.type === "payment_intent.succeeded";

      return updatePaymentFromEvent({
        event,
        paymentId,
        stripeObjectId: paymentIntent.id,
        paymentIntentId: paymentIntent.id,
        status: succeeded ? PaymentStatus.PAID : PaymentStatus.UNPAID,
        ...(succeeded ? { paidAt: new Date(event.created * 1000) } : {}),
        ...(paymentIntent.metadata.mediaId
          ? { mediaId: paymentIntent.metadata.mediaId }
          : {}),
        ...(paymentIntent.metadata.accessType &&
          Object.values(AccessType).includes(
            paymentIntent.metadata.accessType as AccessType,
          )
          ? { accessType: paymentIntent.metadata.accessType as AccessType }
          : {}),
      });
    }

    case "charge.refunded": {
      const charge = event.data.object;
      if (charge.amount_refunded < charge.amount) {
        return {
          message: `Partial refund for charge ${charge.id} is not represented by PaymentStatus`,
        };
      }

      const paymentIntentId =
        typeof charge.payment_intent === "string"
          ? charge.payment_intent
          : charge.payment_intent?.id;
      if (!paymentIntentId) {
        throw new Error(`Refunded charge ${charge.id} has no PaymentIntent`);
      }

      const paymentId = await findPaymentIdByIntent(paymentIntentId);
      if (!paymentId) {
        throw new Error(
          `No payment is linked to refunded PaymentIntent ${paymentIntentId}`,
        );
      }

      const result = await updatePaymentFromEvent({
        event,
        paymentId,
        stripeObjectId: charge.id,
        paymentIntentId,
        status: PaymentStatus.REFUNDED,
      });
      await prisma.refundRequest.updateMany({
        where: {
          paymentId,
          status: {
            in: [
              RefundRequestStatus.PENDING,
              RefundRequestStatus.PROCESSING,
              RefundRequestStatus.FAILED,
            ],
          },
        },
        data: {
          status: RefundRequestStatus.REFUNDED,
          reviewedAt: new Date(event.created * 1000),
        },
      });
      return result;
    }

    default:
      return { message: `Unhandled Stripe event type ${event.type}` };
  }
};

export const PaymentService = {
  handlerStripeWebhookEvent,
  createMediaCheckout: async (
    user: IRequest,
    payload: { mediaId: string; accessType: AccessType },
  ) => {
    const media = await prisma.media.findFirst({
      where: {
        id: payload.mediaId,
        isDeleted: false,
      },
      select: {
        id: true,
        title: true,
        status: true,
        purchasePrice: true,
        monthlyRentPrice: true,
        yearlyRentPrice: true,
        price: true,
      },
    });

    if (!media) {
      throw new AppError(status.NOT_FOUND, "Media not found.");
    }

    if (media.status !== MediaStatus.PUBLISHED) {
      throw new AppError(
        status.BAD_REQUEST,
        `Media is ${media.status.toLowerCase()} and cannot be purchased or rented.`,
      );
    }

    const amount =
      payload.accessType === AccessType.PURCHASE
        ? (media.purchasePrice ?? media.price)
        : payload.accessType === AccessType.RENT_MONTH
          ? media.monthlyRentPrice
          : media.yearlyRentPrice;

    if (amount === null || amount === undefined) {
      throw new AppError(
        status.BAD_REQUEST,
        `This media does not have a price for ${payload.accessType}.`,
      );
    }

    const purpose =
      payload.accessType === AccessType.PURCHASE
        ? PaymentPurpose.MEDIA_PURCHASE
        : PaymentPurpose.MEDIA_RENT;
    const rentDuration =
      payload.accessType === AccessType.RENT_MONTH
        ? RentDuration.MONTH
        : payload.accessType === AccessType.RENT_YEAR
          ? RentDuration.YEAR
          : null;

    const numericAmount = Number(amount);
    if (!Number.isFinite(numericAmount) || numericAmount < 0) {
      throw new AppError(status.BAD_REQUEST, "Invalid media price.");
    }

    const payment = await prisma.payment.create({
      data: {
        userId: user.userId,
        purpose,
        rentDuration,
        currency: "USD",
        amount: numericAmount,
        transactionId: randomUUID(),
        status: PaymentStatus.UNPAID,
        paymentGatewayData: {
          mediaId: media.id,
          accessType: payload.accessType,
        },
      },
    });

    const session = await stripe.checkout.sessions.create({
      mode: "payment",
      customer_email: user.email,
      success_url: `${envVars.FRONTEND_URL}`,
      cancel_url: `${envVars.FRONTEND_URL}/payment/cancel`,
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: "usd",
            unit_amount: Math.round(numericAmount * 100),
            product_data: {
              name: media.title,
            },
          },
        },
      ],
      metadata: {
        paymentId: payment.id,
        mediaId: media.id,
        accessType: payload.accessType,
      },
      payment_intent_data: {
        metadata: {
          paymentId: payment.id,
          mediaId: media.id,
          accessType: payload.accessType,
        },
      },
    });

    return {
      checkoutUrl: session.url,
      sessionId: session.id,
      paymentId: payment.id,
    };
  },
  getMyPayments: async (user: IRequest) => {
    const payments = await prisma.payment.findMany({
      where: { userId: user.userId },
      include: {
        subscription: true,
        refundRequests: {
          include: {
            reviewedBy: { select: { id: true, name: true, email: true } },  }},
        mediaAccesses: {
          include: {
            media: {
              select: {
                id: true,
                title: true,
                synopsis: true,
                poster: true,
                backdrop: true,
                type: true,
                releaseDate: true,
                releaseYear: true,
                runtime: true,
              },
            },
          },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    return payments.map((payment) => {
      const mediaIds = new Set(
        payment.mediaAccesses.map((access) => access.mediaId),
      );
      const paymentMediaId = getMediaIdFromPaymentGatewayData(
        payment.paymentGatewayData,
      );
      if (paymentMediaId) {
        mediaIds.add(paymentMediaId);
      }
      const fallbackMediaId =
        mediaIds.size === 1 ? mediaIds.values().next().value ?? null : null;

      return {
        ...payment,
        refundRequests: payment.refundRequests.map((request) => ({
          ...request,
          mediaId: request.mediaId ?? fallbackMediaId,
        })),
        mediaAccesses: payment.mediaAccesses.filter(
          (access) => access.revokedAt === null,
        ),
      };
    });
  },
  createRefundRequest: async (
    user: IRequest,
    payload: { paymentId: string; reason: string },
  ) => {
    return prisma.$transaction(
      async (tx) => {
        const payment = await tx.payment.findUnique({
          where: { id: payload.paymentId },
          select: {
            id: true,
            userId: true,
            status: true,
            stripePaymentIntentId: true,
            paymentGatewayData: true,
            mediaAccesses: {
              select: { mediaId: true },
            },
          },
        });

        if (!payment) {
          throw new AppError(status.NOT_FOUND, "Payment not found.");
        }

        if (payment.userId !== user.userId) {
          throw new AppError(
            status.FORBIDDEN,
            "You are not authorized to request a refund for this payment.",
          );
        }

        if (payment.status !== PaymentStatus.PAID) {
          throw new AppError(
            status.CONFLICT,
            "Only paid payments can be refunded.",
          );
        }

        if (!payment.stripePaymentIntentId) {
          throw new AppError(
            status.CONFLICT,
            "Payment is not linked to a Stripe PaymentIntent.",
          );
        }

        const activeRequest = await tx.refundRequest.findFirst({
          where: {
            paymentId: payment.id,
            status: {
              in: [
                RefundRequestStatus.PENDING,
                RefundRequestStatus.PROCESSING,
              ],
            },
          },
          select: { id: true },
        });

        if (activeRequest) {
          throw new AppError(
            status.CONFLICT,
            "A refund request is already active for this payment.",
          );
        }

        const mediaIds = new Set(
          payment.mediaAccesses.map((access) => access.mediaId),
        );
        const paymentMediaId = getMediaIdFromPaymentGatewayData(
          payment.paymentGatewayData,
        );
        if (paymentMediaId) {
          mediaIds.add(paymentMediaId);
        }
        const mediaId =
          mediaIds.size === 1 ? mediaIds.values().next().value ?? null : null;

        const refundRequest = await tx.refundRequest.create({
          data: {
            paymentId: payment.id,
            mediaId,
            userId: user.userId,
            reason: payload.reason,
          },
        });
        await notificationService.notifyAdmins(tx, {
          type: NotificationType.REFUND_REQUESTED,
          title: "Refund requested",
          message: "A user requested a refund",
          entityType: "REFUND_REQUEST",
          entityId: refundRequest.id,
          dedupeKey: `refund-request:${refundRequest.id}`,
        });
        return refundRequest;
      },
      { isolationLevel: "Serializable" },
    );
  },
  getRefundRequests: async (user: IRequest) => {
    return prisma.refundRequest.findMany({
      where: user.role === UserRole.ADMIN ? {} : { userId: user.userId },
      include: {
        payment: {
          select: {
            id: true,
            status: true,
            amount: true,
            currency: true,
            purpose: true,
          },
        },
        user: { select: { id: true, name: true, email: true } },
        reviewedBy: { select: { id: true, name: true, email: true } },
      },
      orderBy: { createdAt: "desc" },
    });
  },
  approveRefundRequest: async (requestId: string, adminId: string) => {
    const request = await prisma.refundRequest.findUnique({
      where: { id: requestId },
      include: {
        payment: {
          select: {
            id: true,
            status: true,
            stripePaymentIntentId: true,
          },
        },
      },
    });

    if (!request) {
      throw new AppError(status.NOT_FOUND, "Refund request not found.");
    }

    if (request.status !== RefundRequestStatus.PENDING) {
      throw new AppError(
        status.CONFLICT,
        "Only pending refund requests can be approved.",
      );
    }

    if (request.payment.status !== PaymentStatus.PAID) {
      throw new AppError(
        status.CONFLICT,
        "The payment is no longer eligible for a refund.",
      );
    }

    if (!request.payment.stripePaymentIntentId) {
      throw new AppError(
        status.CONFLICT,
        "Payment is not linked to a Stripe PaymentIntent.",
      );
    }

    const claimedRequest = await prisma.refundRequest.updateMany({
      where: { id: request.id, status: RefundRequestStatus.PENDING },
      data: {
        status: RefundRequestStatus.PROCESSING,
        reviewedById: adminId,
        reviewedAt: new Date(),
      },
    });

    if (claimedRequest.count === 0) {
      throw new AppError(
        status.CONFLICT,
        "Refund request has already been reviewed.",
      );
    }

    let refund: Stripe.Refund;
    try {
      refund = await stripe.refunds.create(
        { payment_intent: request.payment.stripePaymentIntentId },
        { idempotencyKey: `refund-request-${request.id}` },
      );
    } catch (error) {
      await prisma.refundRequest.updateMany({
        where: {
          id: request.id,
          status: RefundRequestStatus.PROCESSING,
        },
        data: {
          status: RefundRequestStatus.FAILED,
          adminNote:
            error instanceof Error
              ? error.message
              : "Stripe refund request failed.",
        },
      });
      throw new AppError(
        status.BAD_GATEWAY,
        "Refund could not be processed. Please try again later or contact support.",
      );
    }

    if (refund.status === "failed" || refund.status === "canceled") {
      await prisma.refundRequest.update({
        where: { id: request.id },
        data: {
          status: RefundRequestStatus.FAILED,
          stripeRefundId: refund.id,
          adminNote: refund.failure_reason ?? `Stripe refund ${refund.status}.`,
        },
      });
      throw new AppError(
        status.BAD_GATEWAY,
        "Refund could not be processed. Please try again later or contact support.",
      );
    }

    if (refund.status === "succeeded") {
      await prisma.$transaction(async (tx) => {
        const result = await tx.payment.updateMany({
          where: {
            id: request.payment.id,
            status: PaymentStatus.PAID,
          },
          data: { status: PaymentStatus.REFUNDED },
        });

        if (result.count > 0) {
          await tx.mediaAccess.updateMany({
            where: { paymentId: request.payment.id, revokedAt: null },
            data: { revokedAt: new Date() },
          });
        }

        await tx.refundRequest.updateMany({
          where: {
            id: request.id,
            status: RefundRequestStatus.PROCESSING,
          },
          data: {
            status: RefundRequestStatus.REFUNDED,
            stripeRefundId: refund.id,
          },
        });
        await notificationService.notifyUser(tx, request.userId, {
          type: NotificationType.REFUND_SUCCESSFUL,
          title: "Refund successful",
          message: "Your refund has been processed",
          entityType: "REFUND_REQUEST",
          entityId: request.id,
          dedupeKey: `refund-success:${request.payment.id}`,
        });
      });
    } else {
      await prisma.refundRequest.updateMany({
        where: {
          id: request.id,
          status: RefundRequestStatus.PROCESSING,
        },
        data: { stripeRefundId: refund.id },
      });
    }

    return {
      requestId: request.id,
      paymentId: request.payment.id,
      refundId: refund.id,
      status: refund.status,
      amount: refund.amount,
      currency: refund.currency,
    };
  },
  rejectRefundRequest: async (
    requestId: string,
    adminId: string,
    adminNote: string,
  ) => {
    const request = await prisma.refundRequest.findUnique({
      where: { id: requestId },
      select: { id: true, status: true },
    });

    if (!request) {
      throw new AppError(status.NOT_FOUND, "Refund request not found.");
    }

    if (request.status !== RefundRequestStatus.PENDING) {
      throw new AppError(
        status.CONFLICT,
        "Only pending refund requests can be rejected.",
      );
    }

    const result = await prisma.refundRequest.updateMany({
      where: { id: request.id, status: RefundRequestStatus.PENDING },
      data: {
        status: RefundRequestStatus.REJECTED,
        adminNote,
        reviewedById: adminId,
        reviewedAt: new Date(),
      },
    });

    if (result.count === 0) {
      throw new AppError(
        status.CONFLICT,
        "Refund request has already been reviewed.",
      );
    }

    return prisma.refundRequest.findUniqueOrThrow({
      where: { id: request.id },
    });
  },
};