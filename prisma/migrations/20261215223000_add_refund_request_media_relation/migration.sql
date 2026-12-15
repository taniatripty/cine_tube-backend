-- Add optional media relation to refund requests.
ALTER TABLE "refund_requests" ADD COLUMN "mediaId" TEXT;

CREATE INDEX "refund_requests_mediaId_idx" ON "refund_requests"("mediaId");

ALTER TABLE "refund_requests"
ADD CONSTRAINT "refund_requests_mediaId_fkey"
FOREIGN KEY ("mediaId") REFERENCES "media"("id")
ON DELETE SET NULL ON UPDATE CASCADE;
