 
/* eslint-disable @typescript-eslint/no-explicit-any */
import { Request, Response } from "express";
import status from "http-status";
import { envVars } from "../../config/env";
import { stripe } from "../../config/stripe.config";
import catchAsync from "../../shared/catchAsync";
import { PaymentService } from "./payment.services";
import sendResponse from "../../shared/sendResponse";
import { IRequest } from "../../interface/requestUser.interface";
import AppError from "../../errorHandler/AppError";

const getRefundRequestId = (req: Request): string => {
  const { requestId } = req.params;

  if (typeof requestId !== "string" || !requestId.trim()) {
    throw new AppError(status.BAD_REQUEST, "Invalid refund request ID.");
  }

  return requestId;
};

const createMediaCheckout = catchAsync(
  async (req: Request, res: Response) => {
    const data = await PaymentService.createMediaCheckout(
      req.user as IRequest,
      req.body,
    );

    sendResponse({
      res,
      statusCode: status.CREATED,
      success: true,
      message: "Media checkout session created successfully.",
      data,
    });
  },
);

const getMyPayments = catchAsync(async (req: Request, res: Response) => {
  const data = await PaymentService.getMyPayments(req.user as IRequest);

  sendResponse({
    res,
    statusCode: status.OK,
    success: true,
    message: "Payments retrieved successfully.",
    data,
  });
});

const createRefundRequest = catchAsync(async (req: Request, res: Response) => {
  const data = await PaymentService.createRefundRequest(
    req.user as IRequest,
    req.body,
  );

  sendResponse({
    res,
    statusCode: status.CREATED,
    success: true,
    message: "Refund request submitted successfully.",
    data,
  });
});

const getRefundRequests = catchAsync(async (req: Request, res: Response) => {
  const data = await PaymentService.getRefundRequests(req.user as IRequest);

  sendResponse({
    res,
    statusCode: status.OK,
    success: true,
    message: "Refund requests retrieved successfully.",
    data,
  });
});

const approveRefundRequest = catchAsync(
  async (req: Request, res: Response) => {
    const data = await PaymentService.approveRefundRequest(
      getRefundRequestId(req),
      (req.user as IRequest).userId,
    );

    sendResponse({
      res,
      statusCode: status.OK,
      success: true,
      message:
        data.status === "succeeded"
          ? "Refund approved and processed successfully."
          : "Refund approved and is processing.",
      data,
    });
  },
);

const rejectRefundRequest = catchAsync(
  async (req: Request, res: Response) => {
    const data = await PaymentService.rejectRefundRequest(
      getRefundRequestId(req),
      (req.user as IRequest).userId,
      req.body.adminNote,
    );

    sendResponse({
      res,
      statusCode: status.OK,
      success: true,
      message: "Refund request rejected.",
      data,
    });
  },
);


const handleStripeWebhookEvent = catchAsync(async (req : Request, res : Response) => {
    const signature = req.headers['stripe-signature'] as string
    const webhookSecret = envVars.STRIPE_WEBHOOK_SECRET

    if(!signature || !webhookSecret){
        console.error("Missing Stripe signature or webhook secret");
        return res.status(status.BAD_REQUEST).json({message : "Missing Stripe signature or webhook secret"})
    }

    let event;

    try {
        event = stripe.webhooks.constructEvent(req.body, signature, webhookSecret);
        console.log(event)
    } catch (error : any) {
        console.error("Error processing Stripe webhook:", error);
        return res.status(status.BAD_REQUEST).json({message : "Error processing Stripe webhook"})
    }

    try {
        const result = await PaymentService.handlerStripeWebhookEvent(event);

        sendResponse({res, 
            statusCode : status.OK,
            success : true,
            message : "Stripe webhook event processed successfully",
            data : result
        })
    } catch (error) {
        console.error("Error handling Stripe webhook event:", error);
        sendResponse({res, 
            statusCode : status.INTERNAL_SERVER_ERROR,
            success : false,
            message : "Error handling Stripe webhook event"
        })
    }
})


export const PaymentController = {
    handleStripeWebhookEvent,
    createMediaCheckout,
    getMyPayments,
    createRefundRequest,
    getRefundRequests,
    approveRefundRequest,
    rejectRefundRequest,
}