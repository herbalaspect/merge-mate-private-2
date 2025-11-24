import { prisma } from '../db.server';
import { PRICING_TIERS, getPlanFromId, type PricingTier } from '../config/pricing';

/**
 * Get or create subscription for a shop
 */
export async function getOrCreateSubscription(shop: string) {
  let subscription = await prisma.subscription.findUnique({
    where: { shop },
  });

  if (!subscription) {
    // Create free tier subscription for new shops
    subscription = await prisma.subscription.create({
      data: {
        shop,
        planName: 'free',
        status: 'active',
        currentPeriodStart: new Date(),
      },
    });
  }

  return subscription;
}

/**
 * Get current month usage for a shop
 */
export async function getCurrentMonthUsage(shop: string) {
  const currentMonth = new Date().toISOString().slice(0, 7); // "YYYY-MM"

  let usage = await prisma.usageTracking.findUnique({
    where: {
      shop_month: {
        shop,
        month: currentMonth,
      },
    },
  });

  if (!usage) {
    // Create new usage record for this month
    usage = await prisma.usageTracking.create({
      data: {
        shop,
        month: currentMonth,
        scansCount: 0,
        mergesCount: 0,
      },
    });
  }

  return usage;
}

/**
 * Increment scan count for current month
 */
export async function incrementScanCount(shop: string) {
  const currentMonth = new Date().toISOString().slice(0, 7);

  return await prisma.usageTracking.upsert({
    where: {
      shop_month: {
        shop,
        month: currentMonth,
      },
    },
    update: {
      scansCount: { increment: 1 },
    },
    create: {
      shop,
      month: currentMonth,
      scansCount: 1,
      mergesCount: 0,
    },
  });
}

/**
 * Increment merge count for current month (customer merges - deprecated)
 */
export async function incrementMergeCount(shop: string, count: number = 1) {
  const currentMonth = new Date().toISOString().slice(0, 7);

  return await prisma.usageTracking.upsert({
    where: {
      shop_month: {
        shop,
        month: currentMonth,
      },
    },
    update: {
      mergesCount: { increment: count },
    },
    create: {
      shop,
      month: currentMonth,
      scansCount: 0,
      mergesCount: count,
      mergeGroupsCount: 0,
    },
  });
}

/**
 * Increment group merge count for current month
 */
export async function incrementGroupMergeCount(shop: string, groupCount: number = 1) {
  const currentMonth = new Date().toISOString().slice(0, 7);

  return await prisma.usageTracking.upsert({
    where: {
      shop_month: {
        shop,
        month: currentMonth,
      },
    },
    update: {
      mergeGroupsCount: { increment: groupCount },
    },
    create: {
      shop,
      month: currentMonth,
      scansCount: 0,
      mergesCount: 0,
      mergeGroupsCount: groupCount,
    },
  });
}

/**
 * Check if shop can perform a scan based on their plan limits
 */
export async function canPerformScan(shop: string, customerCount?: number): Promise<{ allowed: boolean; reason?: string; tier: PricingTier }> {
  const subscription = await getOrCreateSubscription(shop);
  const usage = await getCurrentMonthUsage(shop);

  const tier = getPlanFromId(subscription.planName);
  const limits = PRICING_TIERS[tier].limits;

  // Check scan count limit
  if (usage.scansCount >= limits.scansPerMonth) {
    return {
      allowed: false,
      reason: `You've reached your monthly limit of ${limits.scansPerMonth} scan${limits.scansPerMonth === 1 ? '' : 's'}. Upgrade to perform more scans.`,
      tier,
    };
  }

  // Check customer limit for scan
  if (customerCount && customerCount > limits.maxCustomersPerScan) {
    return {
      allowed: false,
      reason: `Your ${PRICING_TIERS[tier].name} plan supports up to ${limits.maxCustomersPerScan.toLocaleString()} customers. You have ${customerCount.toLocaleString()} customers. Upgrade to scan more customers.`,
      tier,
    };
  }

  return { allowed: true, tier };
}

/**
 * Check if shop can perform merges based on their plan limits
 */
export async function canPerformMerge(shop: string, groupCount: number): Promise<{ allowed: boolean; reason?: string; tier: PricingTier }> {
  const subscription = await getOrCreateSubscription(shop);
  const usage = await getCurrentMonthUsage(shop);

  const tier = getPlanFromId(subscription.planName);
  const limits = PRICING_TIERS[tier].limits;

  // Check per-merge group limit
  if (groupCount > limits.maxGroupsPerMerge) {
    return {
      allowed: false,
      reason: `Your ${PRICING_TIERS[tier].name} plan allows merging ${limits.maxGroupsPerMerge} group${limits.maxGroupsPerMerge === 1 ? '' : 's'} at a time. You selected ${groupCount} groups. ${limits.maxGroupsPerMerge === 1 ? 'Upgrade to merge multiple groups at once.' : 'Please select fewer groups or upgrade.'}`,
      tier,
    };
  }

  // Check monthly group merge limit
  if (usage.mergeGroupsCount + groupCount > limits.mergeGroupsPerMonth) {
    const remaining = Math.max(0, limits.mergeGroupsPerMonth - usage.mergeGroupsCount);
    return {
      allowed: false,
      reason: `This would exceed your monthly limit of ${limits.mergeGroupsPerMonth} group merge${limits.mergeGroupsPerMonth === 1 ? '' : 's'}. You have ${remaining} remaining this month. Upgrade for unlimited merges.`,
      tier,
    };
  }

  return { allowed: true, tier };
}

/**
 * Update subscription plan
 */
export async function updateSubscriptionPlan(shop: string, planId: string, planName: string) {
  return await prisma.subscription.upsert({
    where: { shop },
    update: {
      planId,
      planName,
      status: 'active',
      currentPeriodStart: new Date(),
    },
    create: {
      shop,
      planId,
      planName,
      status: 'active',
      currentPeriodStart: new Date(),
    },
  });
}

/**
 * Cancel subscription (downgrade to free)
 */
export async function cancelSubscription(shop: string) {
  return await prisma.subscription.update({
    where: { shop },
    data: {
      planId: null,
      planName: 'free',
      status: 'cancelled',
      cancelledAt: new Date(),
    },
  });
}

/**
 * Get subscription info with current usage
 */
export async function getSubscriptionInfo(shop: string) {
  const subscription = await getOrCreateSubscription(shop);
  const usage = await getCurrentMonthUsage(shop);
  const tier = getPlanFromId(subscription.planName);
  const tierInfo = PRICING_TIERS[tier];

  return {
    subscription,
    usage,
    tier,
    tierInfo,
    limits: tierInfo.limits,
    remainingScans: tierInfo.limits.scansPerMonth === Infinity
      ? Infinity
      : Math.max(0, tierInfo.limits.scansPerMonth - usage.scansCount),
    remainingGroupMerges: tierInfo.limits.mergeGroupsPerMonth === Infinity
      ? Infinity
      : Math.max(0, tierInfo.limits.mergeGroupsPerMonth - usage.mergeGroupsCount),
  };
}
