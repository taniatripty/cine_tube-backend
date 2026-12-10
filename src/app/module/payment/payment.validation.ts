import { z } from "zod";
import { AccessType } from "../../../generated/prisma/enums";

export const createMediaCheckoutValidation = z.object({
  mediaId: z.string().trim().min(1),
  accessType: z.enum([
    AccessType.PURCHASE,
    AccessType.RENT_MONTH,
    AccessType.RENT_YEAR,
  ]),
});

export const createRefundRequestValidation = z.object({
  paymentId: z.string().trim().min(1),
  reason: z.string().trim().min(5).max(1000),
});

export const rejectRefundRequestValidation = z.object({
  adminNote: z.string().trim().min(1).max(1000),
});

