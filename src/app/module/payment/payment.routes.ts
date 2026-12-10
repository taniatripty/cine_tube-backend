import { Router } from "express";
import { UserRole } from "../../../generated/prisma/enums";
import { checkAuth } from "../../middleware/checkAuth";
import { validateRequest } from "../../middleware/validateRequest";
import { PaymentController } from "./payment.controller";
import {
  createMediaCheckoutValidation,
  createRefundRequestValidation,
  rejectRefundRequestValidation,
} from "./payment.validation";

const router = Router();

router.post(
  "/media/checkout",
  checkAuth(UserRole.ADMIN, UserRole.USER),
  validateRequest(createMediaCheckoutValidation),
  PaymentController.createMediaCheckout,
);

router.get(
  "/",
  checkAuth(UserRole.ADMIN, UserRole.USER),
  PaymentController.getMyPayments,
);

router
  .route("/refund-requests")
  .post(
    checkAuth(UserRole.ADMIN, UserRole.USER),
    validateRequest(createRefundRequestValidation),
    PaymentController.createRefundRequest,
  )
  .get(
    checkAuth(UserRole.ADMIN, UserRole.USER),
    PaymentController.getRefundRequests,
  );

router.post(
  "/refund-requests/:requestId/approve",
  checkAuth(UserRole.ADMIN),
  PaymentController.approveRefundRequest,
);

router.post(
  "/refund-requests/:requestId/reject",
  checkAuth(UserRole.ADMIN),
  validateRequest(rejectRefundRequestValidation),
  PaymentController.rejectRefundRequest,
);

export const paymentRoutes = router;