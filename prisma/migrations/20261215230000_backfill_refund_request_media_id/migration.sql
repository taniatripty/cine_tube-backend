WITH unique_media_per_payment AS (
    SELECT
        "paymentId",
        MIN("mediaId") AS "mediaId"
    FROM "mediaAccess"
    WHERE "paymentId" IS NOT NULL
    GROUP BY "paymentId"
    HAVING COUNT(DISTINCT "mediaId") = 1
)
UPDATE "refund_requests" AS refund_request
SET "mediaId" = unique_media_per_payment."mediaId"
FROM unique_media_per_payment
WHERE refund_request."paymentId" = unique_media_per_payment."paymentId"
  AND refund_request."mediaId" IS NULL;
