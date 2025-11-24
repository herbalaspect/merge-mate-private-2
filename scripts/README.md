# Development Helper Scripts

These scripts help you manage subscription plans during development and testing.

## Available Scripts

### Set Plan Level

Quickly switch a shop's subscription plan for testing purposes.

**Usage:**
```bash
npm run set-plan <shop> <plan>
```

**Available Plans:**
- `free` - Free plan (unlimited customers, 10 merges/month)
- `starter` - Starter plan ($19, 5,000 customers, unlimited merges)
- `pro` - Professional plan ($49, unlimited everything)

**Examples:**
```bash
# Set shop to Free plan
npm run set-plan mystore.myshopify.com free

# Upgrade to Starter
npm run set-plan mystore.myshopify.com starter

# Upgrade to Professional
npm run set-plan mystore.myshopify.com pro
```

### View Current Plan

Check what plan a shop is currently on and view usage statistics.

**Usage:**
```bash
npm run view-plan <shop>
```

**Example:**
```bash
npm run view-plan mystore.myshopify.com
```

**Output:**
```
📋 Current Subscription:
   Shop: mystore.myshopify.com
   Plan: STARTER (Merge Mate - Starter)
   Status: active
   Period Start: 2025-11-19

📊 Usage This Month:
   Scans: 3
   Group Merges: 12
```

## Workflow Example

During development, you can test different plan tiers:

```bash
# Check current plan
npm run view-plan mystore.myshopify.com

# Test Free plan limits
npm run set-plan mystore.myshopify.com free
# Try to merge >10 groups

# Test Starter plan
npm run set-plan mystore.myshopify.com starter
# Try to scan >5000 customers

# Test Pro plan (unlimited)
npm run set-plan mystore.myshopify.com pro
# All features unlocked

# View plan again to confirm
npm run view-plan mystore.myshopify.com
```

## Notes

- These scripts modify the database directly and should only be used in development
- Changes take effect immediately - refresh your app to see the updated plan
- The scripts use Prisma to interact with the database
- Shop names should be in the format: `storename.myshopify.com`
