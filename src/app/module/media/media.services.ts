import status from "http-status";
import AppError from "../../errorHandler/AppError";
import { prisma } from "../../lib/prisma";
import {
  TCreateMediaInput,
  TUpdateMediaStatusInput,
} from "./media.interface";
import { mediaIncludeConfig } from "./media.constrat";
import type { TMediaQuery } from "../../interface/query.interface";
import { buildMediaQuery } from "../../utils/queryBuilder";

const createMedia = async (payload: TCreateMediaInput) => {
  const { genreIds, credits, availabilities, ...mediaData } = payload;

  return prisma.$transaction(async (transaction) => {
    if (genreIds?.length) {
      const genres = await transaction.genre.findMany({
        where: { id: { in: genreIds }, isDeleted: false },
        select: { id: true },
      });
      if (genres.length !== genreIds.length) {
        throw new AppError(
          status.NOT_FOUND,
          "One or more genres were not found or are deleted.",
        );
      }
    }

    if (credits?.length) {
      const personIds = [...new Set(credits.map(({ personId }) => personId))];
      const people = await transaction.person.findMany({
        where: { id: { in: personIds }, isDeleted: false },
        select: { id: true },
      });
      if (people.length !== personIds.length) {
        throw new AppError(
          status.NOT_FOUND,
          "One or more credited people were not found or are deleted.",
        );
      }
    }

    if (availabilities?.length) {
      const platformIds = [
        ...new Set(availabilities.map(({ platformId }) => platformId)),
      ];
      const platforms = await transaction.streamingPlatform.findMany({
        where: { id: { in: platformIds } },
        select: { id: true },
      });
      if (platforms.length !== platformIds.length) {
        throw new AppError(
          status.NOT_FOUND,
          "One or more streaming platforms were not found.",
        );
      }
    }

    const purchasePrice =
      mediaData.purchasePrice ?? mediaData.price ?? null;

    return transaction.media.create({
      data: {
        ...mediaData,
        purchasePrice,
        ...(genreIds?.length
          ? { genres: { connect: genreIds.map((id) => ({ id })) } }
          : {}),
        ...(credits?.length
          ? {
              credits: {
                create: credits.map(({ personId, ...credit }) => ({
                  ...credit,
                  person: { connect: { id: personId } },
                })),
              },
            }
          : {}),
        ...(availabilities?.length
          ? {
              mediaAvailabilities: {
                create: availabilities.map(
                  ({ platformId, ...availability }) => ({
                    ...availability,
                    Platform: { connect: { id: platformId } },
                  }),
                ),
              },
            }
          : {}),
      },
      include: {
        genres: true,
        credits: { include: { person: true } },
        mediaAvailabilities: { include: { Platform: true } },
      },
    });
  });
};

const getAllMedia = async (query: TMediaQuery) => {
  const queryOptions = buildMediaQuery(query);
  const [result, total] = await Promise.all([
    prisma.media.findMany({
      ...queryOptions,
      include: mediaIncludeConfig,
    }),
    prisma.media.count({ where: queryOptions.where }),
  ]);

  return {
    data: result,
    meta: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.ceil(total / query.limit),
    },
  };
};

const getMediaById = async (id: string) => {
  const result = prisma.media.findFirst({
    where: {
      id,
      isDeleted: false,
       status:"PUBLISHED"
    },
     include: {
      genres: true,
      seasons: { include: { episodes: true } },
      credits: { include: { person: true } },
      refundRequests: {
        select: {
          id: true,
          status: true,
          createdAt: true,
        },
      },
      mediaAvailabilities: { include: { Platform: true } },
      reviews:{
         where:{
          status:"APPROVED"
        },
        include:{
          tags: true,
          reviewLikes:true,
          moderator:true,
          user:true,
          reports:true,
          comments:{
             where:{
          status:"APPROVED"
        },
            include:{
              commentLikes:true,
              user:true,
              replies:{
                include:{
                  user:true,
                  commentLikes:true,
                  _count:{
                    select:{
                      commentLikes:true,
                    }
                  }
                }
              },
              reports:true,
              _count:{
                select:{
                  commentLikes:true,
                  replies:true
                }
              }
            }
          },
          _count:{
            select:{
              reviewLikes:true,
              comments:true
            }
          }
        }
      }
    },
  });
  return result;
};

const updateMediaStatus = async (
  mediaId: string,
  payload: TUpdateMediaStatusInput,
) => {
  const media = await prisma.media.findFirst({
    where: {
      id: mediaId,
      isDeleted: false,
    },
    select: { id: true },
  });

  if (!media) {
    throw new AppError(status.NOT_FOUND, "Media not found.");
  }

  return prisma.media.update({
    where: { id: media.id },
    data: {
      status: payload.status,
    },
  });
};

export const mediaService = {
  createMedia,
  getAllMedia,
  getMediaById,
  updateMediaStatus,
};
