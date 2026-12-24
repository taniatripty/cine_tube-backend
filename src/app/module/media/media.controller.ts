import { Request, Response } from "express";
import catchAsync from "../../shared/catchAsync";
import sendResponse from "../../shared/sendResponse";
import { mediaQueryValidation } from "../../interface/query.interface";
import { mediaService } from "./media.services";

const createMedia = catchAsync(
  async (req: Request, res: Response) => {
    const files = req.files;
    const fileFields = files && !Array.isArray(files) ? files : {};
    const payload = {
      ...req.body,
      poster: fileFields.poster?.[0]?.path ?? req.body.poster,
      backdrop: fileFields.backdrop?.[0]?.path ?? req.body.backdrop,
    };

    const data = await mediaService.createMedia(payload);

    sendResponse({
      res,
      statusCode: 201,
      success: true,
      message: "Media created successfully.",
      data,
    });
  },
);

const getAllMedia = catchAsync(async (req: Request, res: Response) => {
  const normalizedQuery = Object.fromEntries(
    Object.entries(req.query).map(([key, value]) => [key.trim(), value]),
  );
  const query = mediaQueryValidation.parse(normalizedQuery);
  const { data, meta } = await mediaService.getAllMedia(
    query,
    req.user?.userId,
    req.user?.role,
  );

  sendResponse({
    res,
    statusCode: 200,
    success: true,
    message: "Media retrieved successfully.",
    data,
    meta,
  });
});

const getMediaById = catchAsync(async (req: Request, res: Response) => {
  const { id } = req.params;
  const data = await mediaService.getMediaById(
    id as string,
    req.user?.userId,
    req.user?.role,
  );

  if (!data) {
    sendResponse({
      res,
      statusCode: 404,
      success: false,
      message: "Media not found.",
    });
    return;
  }

  sendResponse({
    res,
    statusCode: 200,
    success: true,
    message: "Media retrieved successfully.",
    data,
  });
});

const updateMediaStatus = catchAsync(async (req: Request, res: Response) => {
  const data = await mediaService.updateMediaStatus(
    req.params.id as string,
    req.body,
  );

  sendResponse({
    res,
    statusCode: 200,
    success: true,
    message: "Media status updated successfully.",
    data,
  });
});

export const mediaController = {
  createMedia,
  getAllMedia,
  getMediaById,
  updateMediaStatus,
};