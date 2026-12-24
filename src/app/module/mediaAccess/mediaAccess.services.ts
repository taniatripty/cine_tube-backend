import status from "http-status";
import AppError from "../../errorHandler/AppError";
import { prisma } from "../../lib/prisma";
import { IRequest } from "../../interface/requestUser.interface";
import {
  AccessType,
  SubscriptionStatus,
  UserRole,
} from "../../../generated/prisma/enums";

const getActiveSubscription = async (userId: string, now: Date) => {
  return prisma.subscription.findFirst({
    where: {
      userId,
      status: {
        in: [
          SubscriptionStatus.ACTIVE,
          SubscriptionStatus.TRIALING,
          SubscriptionStatus.PAST_DUE,
        ],
      },
      cancelAtPeriodEnd: false,
      AND: [
        {
          OR: [
            { currentPeriodEnd: null },
            { currentPeriodEnd: { gt: now } },
          ],
        },
      ],
    },
  });
};

const activeOwnedAccessWhere = (userId: string, mediaId: string) => ({
  userId,
  mediaId,
  revokedAt: null,
  OR: [
    { type: AccessType.PURCHASE, expiresAt: null },
    {
      type: { in: [AccessType.RENT_MONTH, AccessType.RENT_YEAR] },
      expiresAt: { gt: new Date() },
    },
  ],
});

const getMyAccess = async (user: IRequest) => {
  return prisma.mediaAccess.findMany({
    where: {
      userId: user.userId,
      revokedAt: null,
      OR: [
        { expiresAt: null },
        { expiresAt: { gt: new Date() } },
      ],
    },
    include: { media: true, payment: true },
    orderBy: { createdAt: "desc" },
  });
};

const hasMediaAccess = async (
  userId: string,
  mediaId: string,
  role?: UserRole,
) => {
  const media = await prisma.media.findFirst({
    where: { id: mediaId, isDeleted: false },
    select: { id: true },
  });

  if (!media) {
    throw new AppError(status.NOT_FOUND, "Media not found.");
  }

  if (role === UserRole.ADMIN) {
    return {
      allowed: true,
      accessType: null,
      expiresAt: null,
    };
  }

  const ownedAccess = await prisma.mediaAccess.findFirst({
    where: activeOwnedAccessWhere(userId, mediaId),
  });

  if (ownedAccess) {
    return {
      allowed: true,
      accessType: ownedAccess.type,
      expiresAt: ownedAccess.expiresAt,
    };
  }

  const subscription = await getActiveSubscription(userId, new Date());

  if (subscription) {
    return {
      allowed: true,
      accessType: AccessType.SUBSCRIPTION,
      expiresAt: subscription.currentPeriodEnd,
    };
  }

  return {
    allowed: false,
    accessType: null,
    expiresAt: null,
  };
};

const getAccessibleMediaIds = async (
  userId: string,
  mediaIds: string[],
  role?: UserRole,
) => {
  if (mediaIds.length === 0) {
    return [];
  }

  if (role === UserRole.ADMIN) {
    return mediaIds;
  }

  if (await getActiveSubscription(userId, new Date())) {
    return mediaIds;
  }

  const ownedAccesses = await prisma.mediaAccess.findMany({
    where: {
      ...activeOwnedAccessWhere(userId, mediaIds[0]),
      mediaId: { in: mediaIds },
    },
    select: { mediaId: true },
  });

  return [...new Set(ownedAccesses.map(({ mediaId }) => mediaId))];
};

const checkMyMediaAccess = async (user: IRequest, mediaId: string) => {
  return hasMediaAccess(user.userId, mediaId, user.role);
};

const revokeAccess = async (accessId: string) => {
  const access = await prisma.mediaAccess.updateMany({
    where: { id: accessId, revokedAt: null },
    data: { revokedAt: new Date() },
  });

  if (access.count === 0) {
    throw new AppError(status.NOT_FOUND, "Active media access not found.");
  }

  return { accessId, revoked: true };
};

export const MediaAccessService = {
  getMyAccess,
  hasMediaAccess,
  getAccessibleMediaIds,
  checkMyMediaAccess,
  revokeAccess,
};