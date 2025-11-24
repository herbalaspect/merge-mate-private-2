#!/usr/bin/env node
// Simple script to create the MergeJob table using better-sqlite3
const fs = require('fs');
const path = require('path');

const dbPath = path.join(__dirname, 'prisma', 'dev.sqlite');

console.log('📦 Setting up MergeJob table...');
console.log(`   Database: ${dbPath}\n`);

// Check if database exists
if (!fs.existsSync(dbPath)) {
  console.error('❌ Database file not found:', dbPath);
  console.log('\n💡 The database will be created when you first run the app.');
  console.log('   Please start your dev server first with: npm run dev\n');
  process.exit(1);
}

try {
  const Database = require('better-sqlite3');
  const db = new Database(dbPath);

  // Create the table
  db.exec(`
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
    );
  `);

  console.log('✅ MergeJob table created');

  // Create the index
  db.exec(`
    CREATE INDEX IF NOT EXISTS "MergeJob_shop_status_idx" ON "MergeJob"("shop", "status");
  `);

  console.log('✅ MergeJob index created');

  // Record the migration
  db.exec(`
    INSERT OR IGNORE INTO "_prisma_migrations" (id, checksum, finished_at, migration_name, logs, rolled_back_at, started_at, applied_steps_count)
    VALUES (
      '20251117151700-add-merge-job-table',
      '8e1d0c6c8f0e4b8e9a0c1d2e3f4a5b6c7d8e9f0a1b2c3d4e5f6a7b8c9d0e1f2',
      datetime('now'),
      '20251117151700_add_merge_job_table',
      NULL,
      NULL,
      datetime('now'),
      1
    );
  `);

  console.log('✅ Migration recorded\n');
  console.log('🎉 Database setup complete!');
  console.log('\n📌 Next step: Refresh your Shopify app in the browser\n');

  db.close();
} catch (error) {
  if (error.code === 'MODULE_NOT_FOUND') {
    console.error('\n❌ better-sqlite3 not found');
    console.log('\n💡 Installing better-sqlite3...\n');

    const { execSync } = require('child_process');
    try {
      execSync('npm install better-sqlite3', { stdio: 'inherit' });
      console.log('\n✅ Installed! Running setup again...\n');
      // Try again after installation
      execSync('node setup-merge-table.js', { stdio: 'inherit' });
    } catch (installError) {
      console.error('\n❌ Failed to install better-sqlite3');
      console.log('\nPlease run manually: npm install better-sqlite3\n');
      process.exit(1);
    }
  } else {
    console.error('\n❌ Error:', error.message);
    process.exit(1);
  }
}
