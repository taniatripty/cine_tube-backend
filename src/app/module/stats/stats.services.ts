import {
  MediaStatus,
  PaymentStatus,
  ReviewStatus,
  UserRole,
  UserStatus,
} from "../../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";

const RECENT_ITEMS_LIMIT = 10;

const getAdminStats = async () => {
  const [
    totalUsers,
    activeUsers,
    pendingReviewCount,
    pendingReviews,
    publishedContentCount,
    publishedContent,
    recentUsers,
    recentReviews,
    recentComments,
    paymentStatusGroups,
    paidRevenueByCurrency,
    recentPayments,
  ] = await Promise.all([
    prisma.user.count({
      where: {
        role: UserRole.USER,
        status: { not: UserStatus.DELETED },
      },
    }),
    prisma.user.count({
      where: {
        role: UserRole.USER,
        status: UserStatus.ACTIVE,
      },
    }),
    prisma.review.count({
      where: { status: ReviewStatus.PENDING },
    }),
    prisma.review.findMany({
      where: { status: ReviewStatus.PENDING },
      select: {
        id: true,
        rating: true,
        content: true,
        createdAt: true,
        user: {
          select: { id: true, name: true, image: true },
        },
        media: {
          select: { id: true, title: true, poster: true },
        },
      },
      orderBy: { createdAt: "desc" },
      take: RECENT_ITEMS_LIMIT,
    }),
    prisma.media.count({
      where: {
        status: MediaStatus.PUBLISHED,
        isDeleted: false,
      },
    }),
    prisma.media.findMany({
      where: {
        status: MediaStatus.PUBLISHED,
        isDeleted: false,
      },
      select: {
        id: true,
        title: true,
        type: true,
        poster: true,
        releaseYear: true,
        reviewCount: true,
        averageRating: true,
        createdAt: true,
      },
      orderBy: { createdAt: "desc" },
      take: RECENT_ITEMS_LIMIT,
    }),
    prisma.user.findMany({
      where: {
        role: UserRole.USER,
        status: { not: UserStatus.DELETED },
      },
      select: {
        id: true,
        name: true,
        image: true,
        createdAt: true,
      },
      orderBy: { createdAt: "desc" },
      take: RECENT_ITEMS_LIMIT,
    }),
    prisma.review.findMany({
      where: {
        user: { is: { status: { not: UserStatus.DELETED } } },
      },
      select: {
        id: true,
        content: true,
        status: true,
        createdAt: true,
        user: {
          select: { id: true, name: true, image: true },
        },
        media: {
          select: { id: true, title: true },
        },
      },
      orderBy: { createdAt: "desc" },
      take: RECENT_ITEMS_LIMIT,
    }),
    prisma.comment.findMany({
      where: {
        user: { is: { status: { not: UserStatus.DELETED } } },
      },
      select: {
        id: true,
        content: true,
        status: true,
        createdAt: true,
        user: {
          select: { id: true, name: true, image: true },
        },
        review: {
          select: {
            id: true,
            media: {
              select: { id: true, title: true },
            },
          },
        },
      },
      orderBy: { createdAt: "desc" },
      take: RECENT_ITEMS_LIMIT,
    }),
    prisma.payment.groupBy({
      by: ["status"],
      _count: { _all: true },
    }),
    prisma.payment.groupBy({
      by: ["currency"],
      where: { status: PaymentStatus.PAID },
      _sum: { amount: true },
      orderBy: { currency: "asc" },
    }),
    prisma.payment.findMany({
      select: {
        id: true,
        amount: true,
        currency: true,
        purpose: true,
        status: true,
        createdAt: true,
        paidAt: true,
        user: {
          select: { id: true, name: true },
        },
      },
      orderBy: { createdAt: "desc" },
      take: RECENT_ITEMS_LIMIT,
    }),
  ]);

  const paymentCounts = {
    paid:
      paymentStatusGroups.find(({ status }) => status === PaymentStatus.PAID)
        ?._count._all ?? 0,
    unpaid:
      paymentStatusGroups.find(({ status }) => status === PaymentStatus.UNPAID)
        ?._count._all ?? 0,
    refunded:
      paymentStatusGroups.find(
        ({ status }) => status === PaymentStatus.REFUNDED,
      )?._count._all ?? 0,
  };
  const paymentStatistics = {
    total: paymentStatusGroups.reduce(
      (total, group) => total + group._count._all,
      0,
    ),
    ...paymentCounts,
    revenueByCurrency: paidRevenueByCurrency.map(({ currency, _sum }) => ({
      currency,
      amount: _sum.amount?.toString() ?? "0",
    })),
  };

  const recentActivity = [
    ...recentUsers.map((user) => ({
      type: "USER_REGISTERED" as const,
      createdAt: user.createdAt,
      user,
    })),
    ...recentReviews.map((review) => ({
      type: "REVIEW_SUBMITTED" as const,
      createdAt: review.createdAt,
      user: review.user,
      review: {
        id: review.id,
        content: review.content,
        status: review.status,
      },
      media: review.media,
    })),
    ...recentComments.map((comment) => ({
      type: "COMMENT_POSTED" as const,
      createdAt: comment.createdAt,
      user: comment.user,
      comment: {
        id: comment.id,
        content: comment.content,
        status: comment.status,
      },
      review: comment.review,
    })),
  ]
    .sort((left, right) => right.createdAt.getTime() - left.createdAt.getTime())
    .slice(0, RECENT_ITEMS_LIMIT);

  return {
    summary: {
      totalUsers,
      activeUsers,
      pendingReviews: pendingReviewCount,
      publishedContent: publishedContentCount,
      payments: paymentStatistics,
    },
    pendingReviews,
    publishedContent,
    recentPayments,
    recentActivity,
  };
};

export const statsService = { getAdminStats };