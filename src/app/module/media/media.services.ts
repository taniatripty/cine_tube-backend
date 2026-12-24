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
import { MediaAccessService } from "../mediaAccess/mediaAccess.services";
import {
  MediaStatus,
  NotificationType,
  UserRole,
} from "../../../generated/prisma/enums";
import { notificationService } from "../notification/notification.services";

const hideStreamingUrls = <
  T extends {
    mediaAvailabilities: Array<{ streamingUrl: string }>;
    seasons: Array<{
      episodes: Array<{ videoUrl: string | null }>;
    }>;
  },
>(
  media: T,
  canStream: boolean,
) => ({
  ...media,
  mediaAvailabilities: media.mediaAvailabilities.map(
    ({ streamingUrl, ...availability }) =>
      canStream ? { ...availability, streamingUrl } : availability,
  ),
  seasons: media.seasons.map((season) => ({
    ...season,
    episodes: season.episodes.map(({ videoUrl, ...episode }) =>
      canStream ? { ...episode, videoUrl } : episode,
    ),
  })),
});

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

    const media = await transaction.media.create({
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

    if (media.status === MediaStatus.PUBLISHED) {
      await notificationService.notifyUsers(transaction, {
        type: NotificationType.NEW_MEDIA_PUBLISHED,
        title: "New media published",
        message: "A new movie or series is available",
        entityType: "MEDIA",
        entityId: media.id,
        dedupeKey: `media-published:${media.id}`,
      });
    }

    return media;
  });
};

const getAllMedia = async (
  query: TMediaQuery,
  userId?: string,
  role?: UserRole,
) => {
  const queryOptions = buildMediaQuery(query);
  const [result, total] = await Promise.all([
    prisma.media.findMany({
      ...queryOptions,
      include: mediaIncludeConfig,
    }),
    prisma.media.count({ where: queryOptions.where }),
  ]);
  const premiumMediaIds = result
    .filter(({ isPremium }) => isPremium)
    .map(({ id }) => id);
  const accessibleMediaIds =
    role === UserRole.ADMIN
      ? new Set(premiumMediaIds)
      : userId
        ? new Set(
            await MediaAccessService.getAccessibleMediaIds(
              userId,
              premiumMediaIds,
              role,
            ),
          )
    : new Set<string>();

  return {
    data: result.map((media) =>
      hideStreamingUrls(
        media,
        !media.isPremium || accessibleMediaIds.has(media.id),
      ),
    ),
    meta: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.ceil(total / query.limit),
    },
  };
};

const getMediaById = async (
  id: string,
  userId?: string,
  role?: UserRole,
) => {
  const result = await prisma.media.findFirst({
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
  if (!result) {
    return result;
  }

  const canStream =
    role === UserRole.ADMIN ||
    !result.isPremium ||
    (userId
      ? (
          await MediaAccessService.getAccessibleMediaIds(
            userId,
            [result.id],
            role,
          )
        ).length > 0
      : false);

  return hideStreamingUrls(result, canStream);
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
    select: { id: true, status: true },
  });

  if (!media) {
    throw new AppError(status.NOT_FOUND, "Media not found.");
  }

  return prisma.$transaction(async (transaction) => {
    const updatedMedia = await transaction.media.update({
      where: { id: media.id },
      data: { status: payload.status },
    });

    if (
      media.status !== MediaStatus.PUBLISHED &&
      payload.status === MediaStatus.PUBLISHED
    ) {
      await notificationService.notifyUsers(transaction, {
        type: NotificationType.NEW_MEDIA_PUBLISHED,
        title: "New media published",
        message: "A new movie or series is available",
        entityType: "MEDIA",
        entityId: media.id,
        dedupeKey: `media-published:${media.id}`,
      });
    }

    return updatedMedia;
  });
};

export const mediaService = {
  createMedia,
  getAllMedia,
  getMediaById,
  updateMediaStatus,
};
