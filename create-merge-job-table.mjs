import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

console.log('Creating MergeJob table...');

try {
  // Execute the raw SQL to create the table
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "MergeJob" (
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
    )
  `);

  console.log('✓ MergeJob table created');

  // Create the index
  await prisma.$executeRawUnsafe(`
    CREATE INDEX IF NOT EXISTS "MergeJob_shop_status_idx" ON "MergeJob"("shop", "status")
  `);

  console.log('✓ MergeJob index created');
  console.log('\n✅ Database migration complete! You can now refresh your app.');

} catch (error) {
  console.error('Error creating table:', error);
  process.exit(1);
} finally {
  await prisma.$disconnect();
}
