import { Router } from "express";
import { authRoutes } from "../module/auth/auth.routes";
import { episodeRoutes } from "../module/episode/episode.routes";
import { genreRoutes } from "../module/genre/genre.routes";
import { mediaRoutes } from "../module/media/media.routes";
import { personRoutes } from "../module/person/person.route";
import { seasonRoutes } from "../module/season/season.routes";

import { streamingPlatformRoutes } from "../module/streamingPlatform/streamingPlatform.routes";
import { watchListRoutes } from "../module/watchList/watchList.routes";
import { paymentRoutes } from "../module/payment/payment.routes";
import { subscriptionRoutes } from "../module/subscription/subscription.routes";
import { mediaAccessRoutes } from "../module/mediaAccess/mediaAccess.routes";
import { reviewRoutes } from "../module/review/review.route";
import { tagRoutes } from "../module/tag/tag.routes";
import { commentRoutes } from "../module/commnet/comment.routes";
import { contentReportRoutes } from "../module/contentReport/contentReport.routes";
import { userRoutes } from "../module/user/user.routes";
import { statsRoutes } from "../module/stats/stats.routes";
import { notificationRoutes } from "../module/notification/notification.routes";




const router=Router();
router.use("/auth",authRoutes);
router.use("/episodes", episodeRoutes);
router.use("/genres", genreRoutes);
router.use("/media", mediaRoutes);
router.use("/person", personRoutes);
router.use("/seasons", seasonRoutes);

router.use("/streaming-platforms", streamingPlatformRoutes);
router.use("/watchlists", watchListRoutes);
router.use("/payments", paymentRoutes);
router.use("/subscriptions", subscriptionRoutes);
router.use("/media-access", mediaAccessRoutes);
router.use("/reviews", reviewRoutes);
router.use("/tags", tagRoutes);
router.use("/comments", commentRoutes);
router.use("/content-reports", contentReportRoutes);
router.use("/users", userRoutes);
router.use("/stats", statsRoutes);
router.use("/notifications", notificationRoutes);

export const indexRoutes=router;
