import { z } from "zod";

export const notificationListValidation = z.object({
  limit: z.coerce.number().int().positive().max(100).optional(),
});