 
/* eslint-disable @typescript-eslint/no-explicit-any */
import { Request, Response } from "express";
import status from "http-status";
import { envVars } from "../../config/env";
import { stripe } from "../../config/stripe.config";
import catchAsync from "../../shared/catchAsync";
import { PaymentService } from "./payment.services";
import sendResponse from "../../shared/sendResponse";
import { IRequest } from "../../interface/requestUser.interface";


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

const refundPayment = catchAsync(async (req: Request, res: Response) => {
  const data = await PaymentService.refundPayment(req.body.paymentId);

  sendResponse({
    res,
    statusCode: status.OK,
    success: true,
    message:
      data.status === "succeeded"
        ? "Payment refunded successfully."
        : "Refund request submitted to Stripe.",
    data,
  });
});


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
    refundPayment,
}