import { Request, Response } from "express";
import catchAsync from "../../shared/catchAsync";
import sendResponse from "../../shared/sendResponse";
import { notificationService } from "./notification.services";
import { notificationListValidation } from "./notification.validation";

const getMyNotifications = catchAsync(
  async (req: Request, res: Response) => {
    const query = notificationListValidation.safeParse(req.query);
    if (!query.success) {
      throw query.error;
    }
    const data = await notificationService.getMyNotifications(
      req.user,
      query.data.limit,
    );
    sendResponse({
      res,
      statusCode: 200,
      success: true,
      message: "Notifications retrieved successfully.",
      data,
    });
  },
);

const markAsRead = catchAsync(async (req: Request, res: Response) => {
  const data = await notificationService.markAsRead(
    req.user,
    req.params.id as string,
  );
  sendResponse({
    res,
    statusCode: 200,
    success: true,
    message: "Notification marked as read.",
    data,
  });
});

const markAllAsRead = catchAsync(async (req: Request, res: Response) => {
  const data = await notificationService.markAllAsRead(req.user);
  sendResponse({
    res,
    statusCode: 200,
    success: true,
    message: "Notifications marked as read.",
    data,
  });
});

export const notificationController = {
  getMyNotifications,
  markAsRead,
  markAllAsRead,
};