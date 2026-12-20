import {
  AccessType,
  MediaStatus,
  PaymentPurpose,
  PaymentStatus,
  ReviewStatus,
  SubscriptionStatus,
  UserRole,
  UserStatus,
} from "../../../generated/prisma/enums";
import { IRequest } from "../../interface/requestUser.interface";
import { prisma } from "../../lib/prisma";

const RECENT_ITEMS_LIMIT = 10;

const getMyStats = async (user: IRequest) => {
  const now = new Date();
  const [
    account,
    reviewStatusGroups,
    commentCount,
    watchlistCount,
    paymentStatusGroups,
    paidAmountByCurrency,
    mediaAccessGroups,
    subscriptionStatusGroups,
  ] = await Promise.all([
    prisma.user.findUniqueOrThrow({
      where: { id: user.userId },
      select: { createdAt: true, status: true },
    }),
    prisma.review.groupBy({
      by: ["status"],
      where: { userId: user.userId },
      _count: { _all: true },
    }),
    prisma.comment.count({ where: { userId: user.userId } }),
    prisma.watchList.count({ where: { userId: user.userId } }),
    prisma.payment.groupBy({
      by: ["status"],
      where: { userId: user.userId },
      _count: { _all: true },
    }),
    prisma.payment.groupBy({
      by: ["currency"],
      where: { userId: user.userId, status: PaymentStatus.PAID },
      _sum: { amount: true },
      orderBy: { currency: "asc" },
    }),
    prisma.mediaAccess.groupBy({
      by: ["type"],
      where: {
        userId: user.userId,
        revokedAt: null,
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
      },
      _count: { _all: true },
    }),
    prisma.subscription.groupBy({
      by: ["status"],
      where: { userId: user.userId },
      _count: { _all: true },
    }),
  ]);

  const countReviewStatus = (status: ReviewStatus) =>
    reviewStatusGroups.find((group) => group.status === status)?._count._all ??
    0;
  const countPaymentStatus = (status: PaymentStatus) =>
    paymentStatusGroups.find((group) => group.status === status)?._count._all ??
    0;

  return {
    account,
    contributions: {
      reviews: {
        total: reviewStatusGroups.reduce(
          (total, group) => total + group._count._all,
          0,
        ),
        pending: countReviewStatus(ReviewStatus.PENDING),
        approved: countReviewStatus(ReviewStatus.APPROVED),
        rejected: countReviewStatus(ReviewStatus.REJECTED),
        unpublished: countReviewStatus(ReviewStatus.UNPUBLISHED),
      },
      comments: commentCount,
    },
    engagement: {
      watchlistItems: watchlistCount,
    },
    payments: {
      total: paymentStatusGroups.reduce(
        (total, group) => total + group._count._all,
        0,
      ),
      paid: countPaymentStatus(PaymentStatus.PAID),
      unpaid: countPaymentStatus(PaymentStatus.UNPAID),
      refunded: countPaymentStatus(PaymentStatus.REFUNDED),
      paidAmountByCurrency: paidAmountByCurrency.map(
        ({ currency, _sum }) => ({
          currency,
          amount: _sum.amount?.toString() ?? "0",
        }),
      ),
    },
    mediaAccess: {
      total: mediaAccessGroups.reduce(
        (total, group) => total + group._count._all,
        0,
      ),
      byType: Object.values(AccessType).reduce(
        (counts, type) => {
          counts[type] =
            mediaAccessGroups.find((group) => group.type === type)?._count
              ._all ?? 0;
          return counts;
        },
        {} as Record<AccessType, number>,
      ),
    },
    subscriptions: {
      total: subscriptionStatusGroups.reduce(
        (total, group) => total + group._count._all,
        0,
      ),
      byStatus: Object.values(SubscriptionStatus).reduce(
        (counts, status) => {
          counts[status] =
            subscriptionStatusGroups.find((group) => group.status === status)
              ?._count._all ?? 0;
          return counts;
        },
        {} as Record<SubscriptionStatus, number>,
      ),
    },
  };
};

const getAdminStats = async () => {
  const [
    totalUsers,
    activeUsers,
    pendingReviewCount,
    pendingReviews,
    publishedContentCount,
    publishedContent,
    recentUsers,
    recentReviews,
    recentComments,
    paymentStatusGroups,
    paidRevenueByCurrency,
    recentPayments,
  ] = await Promise.all([
    prisma.user.count({
      where: {
        role: UserRole.USER,
        status: { not: UserStatus.DELETED },
      },
    }),
    prisma.user.count({
      where: {
        role: UserRole.USER,
        status: UserStatus.ACTIVE,
      },
    }),
    prisma.review.count({
      where: { status: ReviewStatus.PENDING },
    }),
    prisma.review.findMany({
      where: { status: ReviewStatus.PENDING },
      select: {
        id: true,
        rating: true,
        content: true,
        createdAt: true,
        user: {
          select: { id: true, name: true, image: true },
        },
        media: {
          select: { id: true, title: true, poster: true },
        },
      },
      orderBy: { createdAt: "desc" },
      take: RECENT_ITEMS_LIMIT,
    }),
    prisma.media.count({
      where: {
        status: MediaStatus.PUBLISHED,
        isDeleted: false,
      },
    }),
    prisma.media.findMany({
      where: {
        status: MediaStatus.PUBLISHED,
        isDeleted: false,
      },
      select: {
        id: true,
        title: true,
        type: true,
        poster: true,
        releaseYear: true,
        reviewCount: true,
        averageRating: true,
        createdAt: true,
      },
      orderBy: { createdAt: "desc" },
      take: RECENT_ITEMS_LIMIT,
    }),
    prisma.user.findMany({
      where: {
        role: UserRole.USER,
        status: { not: UserStatus.DELETED },
      },
      select: {
        id: true,
        name: true,
        image: true,
        createdAt: true,
      },
      orderBy: { createdAt: "desc" },
      take: RECENT_ITEMS_LIMIT,
    }),
    prisma.review.findMany({
      where: {
        user: { is: { status: { not: UserStatus.DELETED } } },
      },
      select: {
        id: true,
        content: true,
        status: true,
        createdAt: true,
        user: {
          select: { id: true, name: true, image: true },
        },
        media: {
          select: { id: true, title: true },
        },
      },
      orderBy: { createdAt: "desc" },
      take: RECENT_ITEMS_LIMIT,
    }),
    prisma.comment.findMany({
      where: {
        user: { is: { status: { not: UserStatus.DELETED } } },
      },
      select: {
        id: true,
        content: true,
        status: true,
        createdAt: true,
        user: {
          select: { id: true, name: true, image: true },
        },
        review: {
          select: {
            id: true,
            media: {
              select: { id: true, title: true },
            },
          },
        },
      },
      orderBy: { createdAt: "desc" },
      take: RECENT_ITEMS_LIMIT,
    }),
    prisma.payment.groupBy({
      by: ["status"],
      _count: { _all: true },
    }),
    prisma.payment.groupBy({
      by: ["currency"],
      where: { status: PaymentStatus.PAID },
      _sum: { amount: true },
      orderBy: { currency: "asc" },
    }),
    prisma.payment.findMany({
      select: {
        id: true,
        amount: true,
        currency: true,
        purpose: true,
        status: true,
        createdAt: true,
        paidAt: true,
        user: {
          select: { id: true, name: true },
        },
      },
      orderBy: { createdAt: "desc" },
      take: RECENT_ITEMS_LIMIT,
    }),
  ]);

  const paymentCounts = {
    paid:
      paymentStatusGroups.find(({ status }) => status === PaymentStatus.PAID)
        ?._count._all ?? 0,
    unpaid:
      paymentStatusGroups.find(({ status }) => status === PaymentStatus.UNPAID)
        ?._count._all ?? 0,
    refunded:
      paymentStatusGroups.find(
        ({ status }) => status === PaymentStatus.REFUNDED,
      )?._count._all ?? 0,
  };
  const paymentStatistics = {
    total: paymentStatusGroups.reduce(
      (total, group) => total + group._count._all,
      0,
    ),
    ...paymentCounts,
    pieChart: Object.values(PaymentStatus).map((status) => ({
      name: status,
      value:
        paymentStatusGroups.find((group) => group.status === status)?._count
          ._all ?? 0,
    })),
    revenueByCurrency: paidRevenueByCurrency.map(({ currency, _sum }) => ({
      currency,
      amount: _sum.amount?.toString() ?? "0",
    })),
  };

  const recentActivity = [
    ...recentUsers.map((user) => ({
      type: "USER_REGISTERED" as const,
      createdAt: user.createdAt,
      user,
    })),
    ...recentReviews.map((review) => ({
      type: "REVIEW_SUBMITTED" as const,
      createdAt: review.createdAt,
      user: review.user,
      review: {
        id: review.id,
        content: review.content,
        status: review.status,
      },
      media: review.media,
    })),
    ...recentComments.map((comment) => ({
      type: "COMMENT_POSTED" as const,
      createdAt: comment.createdAt,
      user: comment.user,
      comment: {
        id: comment.id,
        content: comment.content,
        status: comment.status,
      },
      review: comment.review,
    })),
  ]
    .sort((left, right) => right.createdAt.getTime() - left.createdAt.getTime())
    .slice(0, RECENT_ITEMS_LIMIT);

  return {
    summary: {
      totalUsers,
      activeUsers,
      pendingReviews: pendingReviewCount,
      publishedContent: publishedContentCount,
      payments: paymentStatistics,
    },
    pendingReviews,
    publishedContent,
    recentPayments,
    recentActivity,
  };
};

const getSalesRentalAnalytics = async () => {
  const [paidPaymentsByPurpose, paidRentalsByDuration, paidPaymentsWithMedia] =
    await Promise.all([
      prisma.payment.groupBy({
        by: ["purpose", "currency"],
        where: {
          status: PaymentStatus.PAID,
          purpose: {
            in: [PaymentPurpose.MEDIA_PURCHASE, PaymentPurpose.MEDIA_RENT],
          },
        },
        _count: { _all: true },
        _sum: { amount: true },
        orderBy: [{ purpose: "asc" }, { currency: "asc" }],
      }),
      prisma.payment.groupBy({
        by: ["rentDuration", "currency"],
        where: {
          status: PaymentStatus.PAID,
          purpose: PaymentPurpose.MEDIA_RENT,
          rentDuration: { not: null },
        },
        _count: { _all: true },
        _sum: { amount: true },
        orderBy: [{ rentDuration: "asc" }, { currency: "asc" }],
      }),
      prisma.payment.findMany({
        where: {
          status: PaymentStatus.PAID,
          purpose: {
            in: [PaymentPurpose.MEDIA_PURCHASE, PaymentPurpose.MEDIA_RENT],
          },
        },
        select: {
          purpose: true,
          mediaAccesses: {
            select: {
              media: {
                select: {
                  id: true,
                  title: true,
                  poster: true,
                  type: true,
                  releaseYear: true,
                },
              },
            },
          },
        },
      }),
    ]);

  const summarize = (groups: typeof paidPaymentsByPurpose) => ({
    transactions: groups.reduce(
      (total, group) => total + group._count._all,
      0,
    ),
    revenueByCurrency: groups.map(({ currency, _sum, _count }) => ({
      currency,
      transactions: _count._all,
      amount: _sum.amount?.toString() ?? "0",
    })),
  });

  const sales = summarize(
    paidPaymentsByPurpose.filter(
      ({ purpose }) => purpose === PaymentPurpose.MEDIA_PURCHASE,
    ),
  );
  const rentals = summarize(
    paidPaymentsByPurpose.filter(
      ({ purpose }) => purpose === PaymentPurpose.MEDIA_RENT,
    ),
  );
  const mediaStats = new Map<
    string,
    {
      id: string;
      title: string;
      poster: string | null;
      type: string;
      releaseYear: number | null;
      salesTransactions: number;
      rentalTransactions: number;
    }
  >();
  const transactionsWithoutMedia = { sales: 0, rentals: 0 };

  for (const payment of paidPaymentsWithMedia) {
    const mediaForPayment = new Map(
      payment.mediaAccesses.map(({ media }) => [media.id, media]),
    );
    if (mediaForPayment.size === 0) {
      if (payment.purpose === PaymentPurpose.MEDIA_PURCHASE) {
        transactionsWithoutMedia.sales += 1;
      } else {
        transactionsWithoutMedia.rentals += 1;
      }
      continue;
    }

    for (const media of mediaForPayment.values()) {
      const currentStats = mediaStats.get(media.id) ?? {
        ...media,
        salesTransactions: 0,
        rentalTransactions: 0,
      };

      if (payment.purpose === PaymentPurpose.MEDIA_PURCHASE) {
        currentStats.salesTransactions += 1;
      } else {
        currentStats.rentalTransactions += 1;
      }

      mediaStats.set(media.id, currentStats);
    }
  }

  const allMediaStats = [...mediaStats.values()];

  return {
    sales: {
      ...sales,
      transactionsWithoutMedia: transactionsWithoutMedia.sales,
      media: allMediaStats
        .filter(({ salesTransactions }) => salesTransactions > 0)
        .map(({ id, title, poster, type, releaseYear, salesTransactions }) => ({
          id,
          title,
          poster,
          type,
          releaseYear,
          transactions: salesTransactions,
        })),
    },
    rentals: {
      ...rentals,
      transactionsWithoutMedia: transactionsWithoutMedia.rentals,
      media: allMediaStats
        .filter(({ rentalTransactions }) => rentalTransactions > 0)
        .map(({ id, title, poster, type, releaseYear, rentalTransactions }) => ({
          id,
          title,
          poster,
          type,
          releaseYear,
          transactions: rentalTransactions,
        })),
      byDuration: paidRentalsByDuration.flatMap(
        ({ rentDuration, currency, _count, _sum }) =>
          rentDuration !== null
            ? [
                {
                  duration: rentDuration,
                  currency,
                  transactions: _count._all,
                  amount: _sum.amount?.toString() ?? "0",
                },
              ]
            : [],
      ),
    },
  };
};

export const statsService = {
  getAdminStats,
  getMyStats,
  getSalesRentalAnalytics,
};