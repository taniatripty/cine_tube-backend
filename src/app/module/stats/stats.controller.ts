import { Request, Response } from "express";
import catchAsync from "../../shared/catchAsync";
import sendResponse from "../../shared/sendResponse";
import { statsService } from "./stats.services";

const getAdminStats = catchAsync(async (_req: Request, res: Response) => {
  const data = await statsService.getAdminStats();

  sendResponse({
    res,
    statusCode: 200,
    success: true,
    message: "Admin statistics retrieved successfully.",
    data,
  });
});

const getSalesRentalAnalytics = catchAsync(
  async (_req: Request, res: Response) => {
    const data = await statsService.getSalesRentalAnalytics();

    sendResponse({
      res,
      statusCode: 200,
      success: true,
      message: "Sales and rental analytics retrieved successfully.",
      data,
    });
  },
);

const getMyStats = catchAsync(async (req: Request, res: Response) => {
  const data = await statsService.getMyStats(req.user);

  sendResponse({
    res,
    statusCode: 200,
    success: true,
    message: "Your statistics retrieved successfully.",
    data,
  });
});

export const statsController = {
  getAdminStats,
  getSalesRentalAnalytics,
  getMyStats,
};