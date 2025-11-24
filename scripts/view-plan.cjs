#!/usr/bin/env node

/**
 * Dev Helper Script: View Current Plan
 *
 * Usage:
 *   npm run view-plan <shop>
 *
 * Examples:
 *   npm run view-plan mystore.myshopify.com
 */

const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();

async function viewPlan(shop) {
  try {
    // Get subscription
    const subscription = await prisma.subscription.findUnique({
      where: { shop },
    });

    if (!subscription) {
      console.log(`\n⚠️  No subscription found for shop: ${shop}`);
      console.log('   Creating a free plan subscription...\n');

      const newSubscription = await prisma.subscription.create({
        data: {
          shop,
          planName: 'free',
          status: 'active',
          currentPeriodStart: new Date(),
        },
      });

      console.log('✅ Free plan created successfully!\n');
      displaySubscription(shop, newSubscription);
      return;
    }

    displaySubscription(shop, subscription);

    // Get current month usage
    const currentMonth = new Date().toISOString().slice(0, 7);
    const usage = await prisma.usageTracking.findUnique({
      where: {
        shop_month: {
          shop,
          month: currentMonth,
        },
      },
    });

    if (usage) {
      console.log('📊 Usage This Month:');
      console.log(`   Scans: ${usage.scansCount}`);
      console.log(`   Group Merges: ${usage.mergeGroupsCount || 0}\n`);
    }
  } catch (error) {
    console.error('\n❌ Error fetching plan:', error.message, '\n');
    process.exit(1);
  } finally {
    await prisma.$disconnect();
  }
}

function displaySubscription(shop, subscription) {
  const planMap = {
    'free': 'FREE',
    'Merge Mate - Starter': 'STARTER',
    'Merge Mate - Professional': 'PRO',
  };

  const tier = planMap[subscription.planName] || 'UNKNOWN';

  console.log('\n📋 Current Subscription:');
  console.log(`   Shop: ${shop}`);
  console.log(`   Plan: ${tier} (${subscription.planName})`);
  console.log(`   Status: ${subscription.status}`);
  console.log(`   Period Start: ${subscription.currentPeriodStart?.toISOString().split('T')[0]}\n`);
}

// Get command line arguments
const args = process.argv.slice(2);

if (args.length !== 1) {
  console.log('\n📋 Usage: npm run view-plan <shop>');
  console.log('\nExample:');
  console.log('  npm run view-plan mystore.myshopify.com\n');
  process.exit(1);
}

const [shop] = args;

viewPlan(shop);
