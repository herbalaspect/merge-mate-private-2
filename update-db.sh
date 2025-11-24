#!/bin/bash
echo "🔄 Updating database with new MergeJob table..."

# Create the SQL to add the MergeJob table
sqlite3 prisma/dev.sqlite << 'SQL'
CREATE TABLE IF NOT EXISTS MergeJob (
  id TEXT PRIMARY KEY,
  shop TEXT NOT NULL,
  status TEXT NOT NULL,
  progress INTEGER DEFAULT 0,
  totalGroups INTEGER NOT NULL,
  processedGroups INTEGER DEFAULT 0,
  totalCustomers INTEGER NOT NULL,
  successCount INTEGER DEFAULT 0,
  failedCount INTEGER DEFAULT 0,
  partialCount INTEGER DEFAULT 0,
  customersMerged INTEGER DEFAULT 0,
  mergeDetails TEXT,
  errors TEXT,
  errorMessage TEXT,
  startedAt DATETIME DEFAULT CURRENT_TIMESTAMP,
  completedAt DATETIME
);

CREATE INDEX IF NOT EXISTS MergeJob_shop_status_idx ON MergeJob(shop, status);
SQL

echo "✅ Database updated successfully!"
echo ""
echo "Next steps:"
echo "1. Stop your dev server (Ctrl+C in the terminal where it's running)"
echo "2. Run: npm run dev"
echo "3. Your app should now work with background merge jobs!"
