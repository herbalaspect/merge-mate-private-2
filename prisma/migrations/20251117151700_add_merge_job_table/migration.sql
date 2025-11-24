-- CreateTable
CREATE TABLE "MergeJob" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "shop" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "progress" INTEGER NOT NULL DEFAULT 0,
    "totalGroups" INTEGER NOT NULL,
    "processedGroups" INTEGER NOT NULL DEFAULT 0,
    "totalCustomers" INTEGER NOT NULL,
    "successCount" INTEGER NOT NULL DEFAULT 0,
    "failedCount" INTEGER NOT NULL DEFAULT 0,
    "partialCount" INTEGER NOT NULL DEFAULT 0,
    "customersMerged" INTEGER NOT NULL DEFAULT 0,
    "mergeDetails" TEXT,
    "errors" TEXT,
    "errorMessage" TEXT,
    "startedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" DATETIME
);

-- CreateIndex
CREATE INDEX "MergeJob_shop_status_idx" ON "MergeJob"("shop", "status");
