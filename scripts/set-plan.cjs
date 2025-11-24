#!/usr/bin/env node

/**
 * Dev Helper Script: Set Plan Level
 *
 * Usage:
 *   npm run set-plan <shop> <plan>
 *
 * Plans: free, starter, pro
 *
 * Examples:
 *   npm run set-plan mystore.myshopify.com free
 *   npm run set-plan mystore.myshopify.com starter
 *   npm run set-plan mystore.myshopify.com pro
 */

const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();

const PLAN_NAMES = {
  free: 'free',
  starter: 'Merge Mate - Starter',
  pro: 'Merge Mate - Professional',
};

async function setPlan(shop, plan) {
  const planName = PLAN_NAMES[plan.toLowerCase()];

  if (!planName) {
    console.error(`\n❌ Invalid plan: ${plan}`);
    console.error(`Valid plans: ${Object.keys(PLAN_NAMES).join(', ')}\n`);
    process.exit(1);
  }

  try {
    // Update or create subscription
    const subscription = await prisma.subscription.upsert({
      where: { shop },
      update: {
        planName,
        status: 'active',
        currentPeriodStart: new Date(),
      },
      create: {
        shop,
        planName,
        status: 'active',
        currentPeriodStart: new Date(),
      },
    });

    console.log('\n✅ Plan updated successfully!');
    console.log(`   Shop: ${shop}`);
    console.log(`   Plan: ${plan.toUpperCase()} (${planName})`);
    console.log(`   Status: ${subscription.status}\n`);
  } catch (error) {
    console.error('\n❌ Error updating plan:', error.message, '\n');
    process.exit(1);
  } finally {
    await prisma.$disconnect();
  }
}

// Get command line arguments
const args = process.argv.slice(2);

if (args.length !== 2) {
  console.log('\n📋 Usage: npm run set-plan <shop> <plan>');
  console.log('\nPlans:');
  console.log('  - free      Free plan (unlimited customers, 10 merges/month)');
  console.log('  - starter   Starter plan ($19, 5,000 customers)');
  console.log('  - pro       Professional plan ($49, unlimited)\n');
  console.log('Example:');
  console.log('  npm run set-plan mystore.myshopify.com starter\n');
  process.exit(1);
}

const [shop, plan] = args;

setPlan(shop, plan);
