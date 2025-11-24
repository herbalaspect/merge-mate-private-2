import { data } from "react-router";
import { useLoaderData, useFetcher, useNavigate } from "react-router";
import { Page, Card, Text, BlockStack, Button, InlineStack, Badge, Divider, Banner } from "@shopify/polaris";
import { authenticate } from "../shopify.server";
import { getSubscriptionInfo } from "../utils/billing.server";
import { PRICING_TIERS } from "../config/pricing";

export const loader = async ({ request }: { request: Request }) => {
  const { session, admin } = await authenticate.admin(request);
  const shop = session.shop;

  const subscriptionInfo = await getSubscriptionInfo(shop);

  // Get customer count to check plan eligibility
  let customerCount = 0;
  try {
    const response = await admin.graphql(
      `#graphql
      query {
        customersCount(limit: null) {
          count
        }
      }`,
    );
    const result = await response.json();
    customerCount = result.data?.customersCount?.count || 0;
  } catch (error) {
    console.error('Error fetching customer count:', error);
  }

  return data({
    subscriptionInfo,
    tiers: PRICING_TIERS,
    customerCount,
  });
};

export const action = async ({ request }: { request: Request }) => {
  const { billing, session } = await authenticate.admin(request);
  const shop = session.shop;

  const formData = await request.formData();
  const planId = formData.get('planId') as string;
  const action = formData.get('action') as string;

  try {
    if (action === 'cancel') {
      // Get current subscription to check if it has a real billing subscription
      const { getOrCreateSubscription } = await import('../utils/billing.server');
      const currentSubscription = await getOrCreateSubscription(shop);

      // Try to cancel Shopify billing subscription if it exists
      // In dev stores with manual subscriptions (via set-plan script), this will fail
      try {
        await billing.cancel({
          isTest: process.env.NODE_ENV !== 'production',
        });
      } catch (billingError: any) {
        // If billing cancel fails (e.g., no active subscription in Shopify),
        // just log it and continue to update the database
        console.log('Billing cancel skipped (likely dev store):', billingError.message);
      }

      // Always update database to downgrade to free
      const { prisma } = await import('../db.server');
      await prisma.subscription.update({
        where: { shop },
        data: {
          planName: 'free',
          status: 'cancelled',
          cancelledAt: new Date(),
        },
      });

      return data({ success: true, message: 'Subscription cancelled successfully. You are now on the Free plan.' });
    }

    if (action === 'subscribe') {
      const tierInfo = Object.values(PRICING_TIERS).find(t => t.id === planId);

      if (!tierInfo) {
        return data({ success: false, error: 'Invalid plan selected' }, { status: 400 });
      }

      // Handle downgrade to Free (same as cancellation)
      if (tierInfo.id === 'free') {
        // Try to cancel Shopify billing subscription if it exists
        try {
          await billing.cancel({
            isTest: process.env.NODE_ENV !== 'production',
          });
        } catch (billingError: any) {
          console.log('Billing cancel skipped (likely dev store):', billingError.message);
        }

        // Update database to downgrade to free
        const { prisma } = await import('../db.server');
        await prisma.subscription.update({
          where: { shop },
          data: {
            planName: 'free',
            status: 'active',
            cancelledAt: null,
          },
        });

        return data({ success: true, message: 'Downgraded to Free plan successfully.' });
      }

      // Create billing request for paid plans
      await billing.request({
        plan: tierInfo.planName!,
        amount: tierInfo.price,
        currencyCode: "USD",
        interval: billing.BillingInterval.Every30Days,
        isTest: process.env.NODE_ENV !== 'production',
      });

      return data({ success: true, message: `Subscribed to ${tierInfo.name} plan` });
    }

    return data({ success: false, error: 'Invalid action' }, { status: 400 });
  } catch (error: any) {
    console.error('Billing error:', error);
    return data({ success: false, error: error.message }, { status: 500 });
  }
};

export default function SubscriptionPage() {
  const { subscriptionInfo, tiers, customerCount } = useLoaderData<typeof loader>();
  const fetcher = useFetcher();
  const navigate = useNavigate();

  const currentTier = subscriptionInfo.tier;

  // Check if a plan can support the current customer count
  const canSupportCustomerCount = (tier: any) => {
    if (tier.limits.maxCustomersPerScan === Infinity) return true;
    return customerCount <= tier.limits.maxCustomersPerScan;
  };

  const handleSubscribe = (planId: string) => {
    fetcher.submit(
      { planId, action: 'subscribe' },
      { method: 'post' }
    );
  };

  const handleCancel = () => {
    if (confirm('Are you sure you want to cancel your subscription? You will be downgraded to the Free plan.')) {
      fetcher.submit(
        { action: 'cancel' },
        { method: 'post' }
      );
    }
  };

  // Check if current plan exceeds customer limit
  const currentPlanLimits = tiers[currentTier].limits;
  const exceedsCurrentPlanLimit =
    currentPlanLimits.maxCustomersPerScan !== Infinity &&
    customerCount > currentPlanLimits.maxCustomersPerScan;

  return (
    <Page
      title="Subscription"
      subtitle="Manage your plan and billing"
      backAction={{ content: 'Dashboard', onAction: () => navigate('/app') }}
    >
      <BlockStack gap="600">
        {/* Customer Limit Exceeded Warning */}
        {exceedsCurrentPlanLimit && (
          <Banner tone="critical">
            <BlockStack gap="200">
              <Text as="p" variant="bodyMd" fontWeight="semibold">
                ⚠️ Your customer count exceeds your plan limit
              </Text>
              <Text as="p" variant="bodySm">
                You have <strong>{customerCount.toLocaleString()} customers</strong>, but your {tiers[currentTier].name} plan only supports up to <strong>{currentPlanLimits.maxCustomersPerScan.toLocaleString()} customers</strong>.
              </Text>
              <Text as="p" variant="bodySm">
                You cannot scan or merge customers until you upgrade to the <strong>Professional plan</strong>, which supports unlimited customers.
              </Text>
            </BlockStack>
          </Banner>
        )}

        {/* Current Plan Info */}
        <Card>
          <BlockStack gap="400">
            <InlineStack align="space-between" blockAlign="center">
              <div>
                <Text as="h2" variant="headingMd">Current Plan</Text>
                <Text as="p" tone="subdued">
                  You are currently on the <strong>{tiers[currentTier].name}</strong> plan
                </Text>
              </div>
              {currentTier !== 'FREE' && (
                <Button onClick={handleCancel} tone="critical">
                  Cancel Subscription
                </Button>
              )}
            </InlineStack>

            <Divider />

            {/* Usage Stats */}
            <InlineStack gap="600">
              <div>
                <Text as="p" variant="bodyMd" fontWeight="semibold">Scans This Month</Text>
                <Text as="p" variant="headingLg">
                  {subscriptionInfo.remainingScans === Infinity ? (
                    <Text as="span" tone="subdued">Unlimited</Text>
                  ) : (
                    <>
                      {subscriptionInfo.usage.scansCount}
                      <Text as="span" tone="subdued"> / {tiers[currentTier].limits.scansPerMonth}</Text>
                    </>
                  )}
                </Text>
              </div>
              <div>
                <Text as="p" variant="bodyMd" fontWeight="semibold">Group Merges This Month</Text>
                <Text as="p" variant="headingLg">
                  {subscriptionInfo.remainingGroupMerges === Infinity ? (
                    <Text as="span" tone="subdued">Unlimited</Text>
                  ) : (
                    <>
                      {subscriptionInfo.usage.mergeGroupsCount}
                      <Text as="span" tone="subdued"> / {tiers[currentTier].limits.mergeGroupsPerMonth}</Text>
                    </>
                  )}
                </Text>
              </div>
            </InlineStack>
          </BlockStack>
        </Card>

        {/* Pricing Cards */}
        <BlockStack gap="400">
          <Text as="h2" variant="headingLg">Available Plans</Text>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '1rem' }}>
            {Object.entries(tiers).map(([key, tier]) => {
              const isCurrentPlan = currentTier === key;
              const isEligible = canSupportCustomerCount(tier);
              const isDowngrade = tier.price < tiers[currentTier].price;
              const isFree = tier.id === 'free';

              // Always allow downgrades to Free plan (for easy cancellation)
              // For other downgrades, check if user exceeds their current plan's limits
              const canDowngrade = isFree || !exceedsCurrentPlanLimit || !isDowngrade;

              const isDisabled = isCurrentPlan || fetcher.state !== 'idle' || (!isEligible && !isCurrentPlan && !isFree) || !canDowngrade;

              return (
                <Card key={key} background={tier.popular ? 'bg-surface-success-subdued' : undefined}>
                  <BlockStack gap="400">
                    <InlineStack align="space-between" blockAlign="start">
                      <div>
                        <Text as="h3" variant="headingMd">{tier.name}</Text>
                        <Text as="p" tone="subdued" variant="bodySm">{tier.tagline}</Text>
                      </div>
                      {tier.popular && <Badge tone="success">Most Popular</Badge>}
                      {isCurrentPlan && <Badge tone="info">Current</Badge>}
                      {!isEligible && !isCurrentPlan && !isFree && <Badge tone="warning">Exceeds Limit</Badge>}
                    </InlineStack>

                    <div>
                      <Text as="p" variant="heading2xl">
                        ${tier.price}
                      </Text>
                      <Text as="p" tone="subdued" variant="bodySm">per month</Text>
                    </div>

                    <Divider />

                    <BlockStack gap="200">
                      {tier.features.map((feature, idx) => (
                        <InlineStack key={idx} gap="200" blockAlign="start">
                          <Text as="span">✓</Text>
                          <Text as="p" variant="bodySm">{feature}</Text>
                        </InlineStack>
                      ))}
                    </BlockStack>

                    {!isEligible && !isCurrentPlan && !isFree && (
                      <Banner tone="warning">
                        <Text as="p" variant="bodySm">
                          You have {customerCount.toLocaleString()} customers, which exceeds this plan's limit of {tier.limits.maxCustomersPerScan.toLocaleString()}.
                        </Text>
                      </Banner>
                    )}

                    {!canDowngrade && !isCurrentPlan && !isFree && (
                      <Banner tone="critical">
                        <Text as="p" variant="bodySm">
                          You cannot downgrade while exceeding your current plan's customer limit. Upgrade to Professional to continue.
                        </Text>
                      </Banner>
                    )}

                    {isFree && !isCurrentPlan && currentTier !== 'FREE' && (
                      <Banner tone="info">
                        <Text as="p" variant="bodySm">
                          Downgrading to Free limits you to 10 group merges per month. You can merge one group at a time.
                        </Text>
                      </Banner>
                    )}

                    <Button
                      variant="primary"
                      fullWidth
                      disabled={isDisabled}
                      onClick={() => handleSubscribe(tier.id)}
                      loading={fetcher.state !== 'idle'}
                    >
                      {isCurrentPlan ? 'Current Plan' : !isEligible && !isFree ? 'Not Available' : tier.price === 0 ? 'Downgrade to Free' : 'Upgrade'}
                    </Button>
                  </BlockStack>
                </Card>
              );
            })}
          </div>
        </BlockStack>

        {fetcher.data?.success === false && (
          <Banner tone="critical">
            {fetcher.data.error}
          </Banner>
        )}

        {fetcher.data?.success && (
          <Banner tone="success">
            {fetcher.data.message}
          </Banner>
        )}
      </BlockStack>
    </Page>
  );
}
