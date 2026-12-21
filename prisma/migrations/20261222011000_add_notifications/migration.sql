-- CreateEnum
CREATE TYPE "NotificationType" AS ENUM (
    'REVIEW_APPROVED',
    'REVIEW_REJECTED',
    'COMMENT_APPROVED',
    'COMMENT_REJECTED',
    'COMMENT_REPLY',
    'REVIEW_REACTION',
    'SUBSCRIPTION_SUCCESSFUL',
    'SUBSCRIPTION_EXPIRING',
    'SUBSCRIPTION_EXPIRED',
    'PAYMENT_SUCCESSFUL',
    'PAYMENT_FAILED',
    'REFUND_SUCCESSFUL',
    'NEW_MEDIA_PUBLISHED',
    'NEW_USER_REGISTRATION',
    'NEW_REVIEW_SUBMITTED',
    'NEW_COMMENT_SUBMITTED',
    'NEW_CONTENT_REPORT',
    'NEW_PAYMENT',
    'REFUND_REQUESTED',
    'SUBSCRIPTION_ISSUE'
);

-- CreateTable
CREATE TABLE "notifications" (
    "id" TEXT NOT NULL,
    "recipientId" TEXT NOT NULL,
    "type" "NotificationType" NOT NULL,
    "title" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "entityType" TEXT,
    "entityId" TEXT,
    "readAt" TIMESTAMP(3),
    "dedupeKey" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "notifications_dedupeKey_key" ON "notifications"("dedupeKey");

-- CreateIndex
CREATE INDEX "notifications_recipientId_createdAt_idx" ON "notifications"("recipientId", "createdAt");

-- CreateIndex
CREATE INDEX "notifications_recipientId_readAt_idx" ON "notifications"("recipientId", "readAt");

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_recipientId_fkey" FOREIGN KEY ("recipientId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;
