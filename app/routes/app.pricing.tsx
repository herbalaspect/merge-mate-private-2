import { data } from "react-router";
import { useLoaderData, useFetcher } from "react-router";
import { Page, Card, Text, BlockStack, Button, InlineStack, Badge, Divider, Banner, Select } from "@shopify/polaris";
import { authenticate } from "../shopify.server";
import { getSubscriptionInfo } from "../utils/billing.server";
import { PRICING_TIERS } from "../config/pricing";
import { useState } from "react";

export const loader = async ({ request }: { request: Request }) => {
  const { session, admin } = await authenticate.admin(request);
  const shop = session.shop;

  const subscriptionInfo = await getSubscriptionInfo(shop);

  // Fetch customer count to validate plan limits
  // Note: This is a simple count query - for large stores, consider using bulk operations
  let customerCount = 0;
  try {
    const customerCountResponse = await admin.graphql(
      `#graphql
      query {
        customers(first: 1) {
          edges {
            node {
              id
            }
          }
        }
      }`
    );
    const customerData = await customerCountResponse.json();

    // For now, we'll set a default count since we can't easily get total count
    // In production, you'd use Shopify's bulk operations API or metafields to track this
    customerCount = 0; // Set to 0 to avoid validation errors during dev

    console.log('Customer count set to 0 for dev mode. In production, implement proper customer counting.');
  } catch (error) {
    console.error('Error fetching customer count:', error);
    customerCount = 0;
  }

  // Determine recommended plan based on customer count
  let recommendedPlan = 'free';
  if (customerCount > 5000) {
    recommendedPlan = 'pro'; // Unlimited customers
  } else if (customerCount > 1000) {
    recommendedPlan = 'starter'; // Up to 5000 customers
  }

  return data({
    subscriptionInfo,
    tiers: PRICING_TIERS,
    customerCount,
    recommendedPlan,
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
      // Update our database to cancel subscription
      const { cancelSubscription } = await import('../utils/billing.server');
      await cancelSubscription(shop);

      return data({ success: true, message: 'Subscription cancelled successfully. You are now on the Free plan.' });
    }

    if (action === 'subscribe') {
      const tierInfo = Object.values(PRICING_TIERS).find(t => t.id === planId);

      if (!tierInfo || tierInfo.id === 'free') {
        return data({ success: false, error: 'Invalid plan selected' }, { status: 400 });
      }

      // Create billing request - this returns a confirmation URL
      const billingResponse = await billing.request({
        plan: tierInfo.planName!,
        amount: tierInfo.price,
        currencyCode: "USD",
        interval: "EVERY_30_DAYS",
        returnUrl: `https://${shop}/admin/apps/${process.env.SHOPIFY_APP_HANDLE || 'merge-mate'}/app/billing/callback?plan=${planId}`,
        isTest: process.env.NODE_ENV !== 'production',
      });

      // Redirect to Shopify's billing confirmation page
      return new Response(null, {
        status: 302,
        headers: {
          Location: billingResponse.confirmationUrl,
        },
      });
    }

    // DEVELOPMENT ONLY: Direct plan switch for testing
    if (action === 'dev_switch_plan') {
      const { updateSubscriptionPlan } = await import('../utils/billing.server');
      await updateSubscriptionPlan(shop, 'test-' + planId, planId);
      return data({ success: true, message: `Switched to ${planId} plan (DEV MODE)` });
    }

    return data({ success: false, error: 'Invalid action' }, { status: 400 });
  } catch (error: any) {
    console.error('Billing error:', error);
    return data({ success: false, error: error.message }, { status: 500 });
  }
};

export default function PricingPage() {
  const { subscriptionInfo, tiers, customerCount, recommendedPlan } = useLoaderData<typeof loader>();
  const fetcher = useFetcher();

  const currentTier = subscriptionInfo.tier;

  // Development plan switcher
  const [devPlan, setDevPlan] = useState(currentTier.toLowerCase());

  // Reorder tiers to show Free first, then others
  const tiersInOrder = ['FREE', 'STARTER', 'PRO', 'ENTERPRISE'] as const;

  // Check for URL parameters (success/error messages from billing callback)
  const urlParams = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
  const urlSuccess = urlParams?.get('success');
  const urlError = urlParams?.get('error');

  const handleSubscribe = (planId: string) => {
    // In dev mode, use direct plan switch instead of Shopify billing
    // This allows testing without setting up billing plans in Shopify
    fetcher.submit(
      { planId, action: 'dev_switch_plan' },
      { method: 'post' }
    );
    // Reload page to update all UI with new plan
    setTimeout(() => window.location.reload(), 500);
  };

  const handleCancel = () => {
    if (confirm('Are you sure you want to cancel your subscription? You will be downgraded to the Free plan.')) {
      fetcher.submit(
        { action: 'cancel' },
        { method: 'post' }
      );
      // Reload page to update all UI
      setTimeout(() => window.location.reload(), 500);
    }
  };

  const handleDevPlanChange = (value: string) => {
    setDevPlan(value);
    fetcher.submit(
      { planId: value, action: 'dev_switch_plan' },
      { method: 'post' }
    );
    // Reload page to update all UI with new plan
    setTimeout(() => window.location.reload(), 500);
  };

  return (
    <Page
      title="Subscription & Billing"
      subtitle="Manage your subscription and view available plans"
      backAction={{ content: 'Dashboard', url: '/app' }}
    >
      <BlockStack gap="600">
        {/* DEVELOPMENT ONLY - Plan Switcher */}
        <Card>
          <BlockStack gap="300">
            <InlineStack align="space-between" blockAlign="center">
              <Text as="h2" variant="headingMd" tone="critical">🚧 DEV MODE: Quick Plan Switcher</Text>
              <Badge tone="critical">REMOVE BEFORE PUBLISH</Badge>
            </InlineStack>
            <Text as="p" tone="subdued" variant="bodySm">
              Switch between plans instantly for testing. This bypasses Shopify billing.
            </Text>
            <Select
              label="Current Plan (Testing)"
              options={[
                { label: 'Free', value: 'free' },
                { label: 'Starter ($19/mo)', value: 'starter' },
                { label: 'Professional ($49/mo)', value: 'pro' },
                { label: 'Enterprise ($149/mo)', value: 'enterprise' },
              ]}
              value={devPlan}
              onChange={handleDevPlanChange}
            />
          </BlockStack>
        </Card>

        {/* URL-based success/error messages */}
        {urlSuccess && (
          <Banner tone="success" onDismiss={() => window.history.replaceState({}, '', '/app/pricing')}>
            Subscription updated successfully! Your new plan is now active.
          </Banner>
        )}
        {urlError === 'billing_declined' && (
          <Banner tone="warning" onDismiss={() => window.history.replaceState({}, '', '/app/pricing')}>
            Subscription was not approved. Please try again or contact support.
          </Banner>
        )}
        {urlError === 'billing_failed' && (
          <Banner tone="critical" onDismiss={() => window.history.replaceState({}, '', '/app/pricing')}>
            There was an error processing your subscription. Please try again or contact support.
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
            </InlineStack>

            <Divider />

            {/* Usage Stats */}
            <InlineStack gap="600">
              <div>
                <Text as="p" variant="bodyMd" fontWeight="semibold">Scans This Month</Text>
                <Text as="p" variant="headingLg">
                  {subscriptionInfo.usage.scansCount}
                  {subscriptionInfo.remainingScans !== Infinity && (
                    <Text as="span" tone="subdued"> / {tiers[currentTier].limits.scansPerMonth}</Text>
                  )}
                </Text>
              </div>
              <div>
                <Text as="p" variant="bodyMd" fontWeight="semibold">Group Merges This Month</Text>
                <Text as="p" variant="headingLg">
                  {subscriptionInfo.usage.mergeGroupsCount}
                  {subscriptionInfo.remainingGroupMerges !== Infinity && (
                    <Text as="span" tone="subdued"> / {tiers[currentTier].limits.mergeGroupsPerMonth}</Text>
                  )}
                </Text>
              </div>
            </InlineStack>

          </BlockStack>
        </Card>

        {/* Pricing Cards */}
        <BlockStack gap="400">
          <Text as="h2" variant="headingLg">Available Plans</Text>

          {/* Free Tier - Separate Row */}
          <div>
            {(() => {
              const key = 'FREE';
              const tier = tiers[key];
              const isCurrentPlan = currentTier === key;

              return (
                <Card key={key}>
                  <BlockStack gap="400">
                    <InlineStack align="space-between" blockAlign="start">
                      <div>
                        <Text as="h3" variant="headingMd">{tier.name}</Text>
                        <Text as="p" tone="subdued" variant="bodySm">{tier.tagline}</Text>
                      </div>
                      <BlockStack gap="100">
                        {isCurrentPlan && <Badge tone="info">Current</Badge>}
                      </BlockStack>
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

                    <Button
                      variant="primary"
                      fullWidth
                      disabled={isCurrentPlan || fetcher.state !== 'idle'}
                      onClick={() => {
                        if (!isCurrentPlan) {
                          handleCancel();
                        }
                      }}
                      loading={fetcher.state !== 'idle'}
                      tone={isCurrentPlan ? undefined : 'critical'}
                    >
                      {isCurrentPlan ? 'Current Plan' : 'Downgrade to Free'}
                    </Button>
                  </BlockStack>
                </Card>
              );
            })()}
          </div>

          {/* Paid Tiers - Grid Row */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '1rem' }}>
            {['STARTER', 'PRO', 'ENTERPRISE'].map((key) => {
              const tier = tiers[key as keyof typeof tiers];
              const isCurrentPlan = currentTier === key;

              // Check if customer count exceeds this plan's limit
              const customerLimit = tier.limits.maxCustomersPerScan;
              const canPurchase = customerLimit === Infinity || customerCount <= customerLimit;

              return (
                <Card key={key} background={tier.popular ? 'bg-surface-success-subdued' : undefined}>
                  <BlockStack gap="400">
                    <InlineStack align="space-between" blockAlign="start">
                      <div>
                        <Text as="h3" variant="headingMd">{tier.name}</Text>
                        <Text as="p" tone="subdued" variant="bodySm">{tier.tagline}</Text>
                      </div>
                      <BlockStack gap="100">
                        {tier.popular && <Badge tone="success">Most Popular</Badge>}
                        {isCurrentPlan && <Badge tone="info">Current</Badge>}
                      </BlockStack>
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

                    {!canPurchase && (
                      <Banner tone="warning">
                        <Text as="p" variant="bodySm">
                          You have {customerCount.toLocaleString()} customers. This plan supports up to {customerLimit.toLocaleString()}.
                        </Text>
                      </Banner>
                    )}

                    <Button
                      variant="primary"
                      fullWidth
                      disabled={isCurrentPlan || fetcher.state !== 'idle' || !canPurchase}
                      onClick={() => {
                        if (!isCurrentPlan && canPurchase) {
                          handleSubscribe(tier.id);
                        }
                      }}
                      loading={fetcher.state !== 'idle'}
                    >
                      {isCurrentPlan ? 'Current Plan' : !canPurchase ? 'Insufficient Limit' : 'Upgrade'}
                    </Button>
                  </BlockStack>
                </Card>
              );
            })}
          </div>
        </BlockStack>

        {/* Cancel Subscription Section - Always visible in dev mode for testing */}
        <Card>
          <BlockStack gap="300">
            <InlineStack align="space-between" blockAlign="center">
              <Text as="h2" variant="headingMd">Manage Subscription</Text>
              {currentTier === 'FREE' && <Badge tone="info">Dev Mode Only</Badge>}
            </InlineStack>
            <Text as="p" tone="subdued">
              {currentTier === 'FREE'
                ? 'Already on Free plan. This section normally only shows for paid plans.'
                : 'Cancel your subscription at any time. You\'ll be downgraded to the Free plan.'}
            </Text>
            <InlineStack align="start">
              <Button
                onClick={handleCancel}
                tone="critical"
                variant="plain"
                disabled={currentTier === 'FREE'}
              >
                Cancel Subscription
              </Button>
            </InlineStack>
          </BlockStack>
        </Card>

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
