import type { NotificationType } from "../../../generated/prisma/enums";

export type TNotificationInput = {
  type: NotificationType;
  title: string;
  message: string;
  entityType?: string;
  entityId?: string;
  dedupeKey: string;
};