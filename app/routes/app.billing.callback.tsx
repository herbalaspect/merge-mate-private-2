import { redirect } from "react-router";
import { authenticate } from "../shopify.server";
import { updateSubscriptionPlan } from "../utils/billing.server";
import { PRICING_TIERS } from "../config/pricing";

export const loader = async ({ request }: { request: Request }) => {
  const { billing, session } = await authenticate.admin(request);
  const shop = session.shop;

  const url = new URL(request.url);
  const planId = url.searchParams.get('plan');
  const charge_id = url.searchParams.get('charge_id');

  try {
    // Verify that the billing was approved
    const billingCheck = await billing.require({
      plans: [billing.BillingInterval.Every30Days],
      isTest: process.env.NODE_ENV !== 'production',
      onFailure: async () => {
        // Billing not approved, redirect back to pricing
        return redirect('/app/pricing?error=billing_declined');
      },
    });

    // If we have an active subscription, update our database
    if (billingCheck.appSubscriptions.length > 0 && planId) {
      const tierInfo = Object.values(PRICING_TIERS).find(t => t.id === planId);

      if (tierInfo && tierInfo.id !== 'free') {
        const activeSubscription = billingCheck.appSubscriptions[0];

        await updateSubscriptionPlan(
          shop,
          activeSubscription.id,
          tierInfo.id
        );
      }
    }

    // Redirect back to pricing page with success message
    return redirect('/app/pricing?success=true');
  } catch (error) {
    console.error('Billing callback error:', error);
    return redirect('/app/pricing?error=billing_failed');
  }
};
