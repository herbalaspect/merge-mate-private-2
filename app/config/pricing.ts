export const PRICING_TIERS = {
  FREE: {
    id: 'free',
    name: 'Free',
    description: 'Try before you buy',
    tagline: 'Perfect for testing on small datasets',
    price: 0,
    features: [
      'Up to 1,000 customers',
      '25 group merges per month',
      'Merge one group at a time',
      'Basic duplicate detection',
      'Email support',
    ],
    limits: {
      scansPerMonth: Infinity, // Can scan anytime
      maxCustomersPerScan: 1000, // Limited to 1000 customers
      mergeGroupsPerMonth: 25, // Can merge 25 groups per month
      maxGroupsPerMerge: 1, // Can only merge 1 group at a time
      showRiskScores: false, // No risk scores
      showMatchReasons: false, // No match reasons
      allowBulkMerge: false, // No bulk merge
    },
  },
  STARTER: {
    id: 'starter',
    name: 'Starter',
    planName: 'Merge Mate - Starter',
    description: 'For growing stores',
    tagline: 'Affordable entry point for small businesses',
    price: 19,
    features: [
      'Up to 5,000 customers',
      'Unlimited group merges',
      'Bulk merge multiple groups',
      'Advanced duplicate detection',
      'Risk scores & match reasons',
      'Priority email support',
      'Export merge reports',
    ],
    limits: {
      scansPerMonth: Infinity,
      maxCustomersPerScan: 5000,
      mergeGroupsPerMonth: Infinity,
      maxGroupsPerMerge: Infinity,
      showRiskScores: true,
      showMatchReasons: true,
      allowBulkMerge: true,
    },
  },
  PRO: {
    id: 'pro',
    name: 'Professional',
    planName: 'Merge Mate - Professional',
    description: 'Most Popular',
    tagline: 'Everything you need for professional stores',
    price: 49,
    popular: true,
    features: [
      'Everything in Starter',
      'Unlimited customers',
      'Unlimited group merges',
      'Fuzzy matching & phonetic search',
      'Batch operations',
      'Priority support (24hr response)',
      'Advanced reporting & analytics',
      'Auto-merge recommendations',
    ],
    limits: {
      scansPerMonth: Infinity,
      maxCustomersPerScan: Infinity,
      mergeGroupsPerMonth: Infinity,
      maxGroupsPerMerge: Infinity,
      showRiskScores: true,
      showMatchReasons: true,
      allowBulkMerge: true,
    },
  },
  ENTERPRISE: {
    id: 'enterprise',
    name: 'Enterprise',
    planName: 'Merge Mate - Enterprise',
    description: 'Premium & Agency',
    tagline: 'For high-volume stores and agencies',
    price: 149,
    features: [
      'Everything in Professional',
      'AI-powered duplicate detection',
      'Custom matching rules',
      'API access',
      'White-label reports',
      'Dedicated account manager',
      'Priority support (4hr response)',
      'Custom integrations',
      'Multi-store management',
    ],
    limits: {
      scansPerMonth: Infinity,
      maxCustomersPerScan: Infinity,
      mergeGroupsPerMonth: Infinity,
      maxGroupsPerMerge: Infinity,
      showRiskScores: true,
      showMatchReasons: true,
      allowBulkMerge: true,
    },
  },
} as const;

export type PricingTier = keyof typeof PRICING_TIERS;

export function getPlanFromId(planId: string | null): PricingTier {
  if (!planId) return 'FREE';

  // Match plan name to tier
  if (planId.includes('Starter')) return 'STARTER';
  if (planId.includes('Professional')) return 'PRO';
  if (planId.includes('Enterprise')) return 'ENTERPRISE';

  return 'FREE';
}

export function getPlanLimits(tier: PricingTier) {
  return PRICING_TIERS[tier].limits;
}

export function canPerformScan(tier: PricingTier, currentScansThisMonth: number): boolean {
  const limits = PRICING_TIERS[tier].limits;
  return currentScansThisMonth < limits.scansPerMonth;
}

export function canPerformMerge(tier: PricingTier, groupCount: number, currentGroupMergesThisMonth: number): boolean {
  const limits = PRICING_TIERS[tier].limits;

  // Check monthly limit
  if (currentGroupMergesThisMonth + groupCount > limits.mergeGroupsPerMonth) {
    return false;
  }

  // Check per-merge limit
  if (groupCount > limits.maxGroupsPerMerge) {
    return false;
  }

  return true;
}

export function getRemainingScans(tier: PricingTier, currentScansThisMonth: number): number {
  const limits = PRICING_TIERS[tier].limits;
  if (limits.scansPerMonth === Infinity) return Infinity;
  return Math.max(0, limits.scansPerMonth - currentScansThisMonth);
}

export function getRemainingGroupMerges(tier: PricingTier, currentGroupMergesThisMonth: number): number {
  const limits = PRICING_TIERS[tier].limits;
  if (limits.mergeGroupsPerMonth === Infinity) return Infinity;
  return Math.max(0, limits.mergeGroupsPerMonth - currentGroupMergesThisMonth);
}
