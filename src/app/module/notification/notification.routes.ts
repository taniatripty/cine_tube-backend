import { Router } from "express";
import { UserRole } from "../../../generated/prisma/enums";
import { checkAuth } from "../../middleware/checkAuth";
import { notificationController } from "./notification.controller";

const router = Router();
const authenticatedUser = checkAuth(UserRole.ADMIN, UserRole.USER);

router.get("/", authenticatedUser, notificationController.getMyNotifications);
router.patch("/read-all", authenticatedUser, notificationController.markAllAsRead);
router.patch(
  "/:id/read",
  authenticatedUser,
  notificationController.markAsRead,
);

export const notificationRoutes = router;