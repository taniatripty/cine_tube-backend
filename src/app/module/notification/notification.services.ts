import status from "http-status";
import type { Prisma } from "../../../generated/prisma/client";
import {
  UserRole,
  UserStatus,
  NotificationType
} from "../../../generated/prisma/enums";
import AppError from "../../errorHandler/AppError";
import type { IRequest } from "../../interface/requestUser.interface";
import { prisma } from "../../lib/prisma";
import type { TNotificationInput } from "./notification.interface";

const createForUsers = async (
  db: Prisma.TransactionClient,
  recipientIds: string[],
  notification: TNotificationInput,
) => {
  const uniqueRecipientIds = [...new Set(recipientIds)];
  if (uniqueRecipientIds.length === 0) {
    return;
  }

  await db.notification.createMany({
    data: uniqueRecipientIds.map((recipientId) => ({
      recipientId,
      type: notification.type,
      title: notification.title,
      message: notification.message,
      entityType: notification.entityType,
      entityId: notification.entityId,
      dedupeKey: `${notification.dedupeKey}:${recipientId}`,
    })),
    skipDuplicates: true,
  });
};

const notifyUser = async (
  db: Prisma.TransactionClient,
  recipientId: string,
  notification: TNotificationInput,
) => createForUsers(db, [recipientId], notification);

const notifyAdmins = async (
  db: Prisma.TransactionClient,
  notification: TNotificationInput,
) => {
  const admins = await db.user.findMany({
    where: { role: UserRole.ADMIN, status: UserStatus.ACTIVE },
    select: { id: true },
  });
  await createForUsers(
    db,
    admins.map(({ id }) => id),
    notification,
  );
};

const notifyUsers = async (
  db: Prisma.TransactionClient,
  notification: TNotificationInput,
) => {
  const users = await db.user.findMany({
    where: { role: UserRole.USER, status: UserStatus.ACTIVE },
    select: { id: true },
  });
  await createForUsers(
    db,
    users.map(({ id }) => id),
    notification,
  );
};

const getMyNotifications = async (user: IRequest, limit = 50) => {
  const where = { recipientId: user.userId };
  const [notifications, unreadCount] = await Promise.all([
    prisma.notification.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: limit,
    }),
    prisma.notification.count({ where: { ...where, readAt: null } }),
  ]);

  return { notifications, unreadCount };
};

const markAsRead = async (user: IRequest, notificationId: string) => {
  const result = await prisma.notification.updateMany({
    where: { id: notificationId, recipientId: user.userId, readAt: null },
    data: { readAt: new Date() },
  });

  if (result.count === 0) {
    const notification = await prisma.notification.findFirst({
      where: { id: notificationId, recipientId: user.userId },
      select: { id: true },
    });
    if (!notification) {
      throw new AppError(status.NOT_FOUND, "Notification not found.");
    }
  }

  return prisma.notification.findFirstOrThrow({
    where: { id: notificationId, recipientId: user.userId },
  });
};

const markAllAsRead = async (user: IRequest) => {
  const result = await prisma.notification.updateMany({
    where: { recipientId: user.userId, readAt: null },
    data: { readAt: new Date() },
  });
  return { updatedCount: result.count };
};

export const notificationService = {
  createForUsers,
  notifyUser,
  notifyAdmins,
  notifyUsers,
  getMyNotifications,
  markAsRead,
  markAllAsRead,
};