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

export const statsController = { getAdminStats };