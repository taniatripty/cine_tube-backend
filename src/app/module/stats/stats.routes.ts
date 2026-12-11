import { Router } from "express";
import { UserRole } from "../../../generated/prisma/enums";
import { checkAuth } from "../../middleware/checkAuth";
import { statsController } from "./stats.controller";

const router = Router();

router.get("/", checkAuth(UserRole.ADMIN), statsController.getAdminStats);
router.get(
  "/sales-rentals",
  checkAuth(UserRole.ADMIN),
  statsController.getSalesRentalAnalytics,
);
router.get(
  "/me",
  checkAuth(UserRole.ADMIN, UserRole.USER),
  statsController.getMyStats,
);

export const statsRoutes = router;
