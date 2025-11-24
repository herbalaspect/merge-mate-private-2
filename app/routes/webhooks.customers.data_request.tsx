import type { ActionFunctionArgs } from "react-router";
import { authenticate } from "../shopify.server";
import { prisma } from "../db.server";

/**
 * GDPR Mandatory Webhook: Customer Data Request
 *
 * Triggered when a customer requests their data from the merchant.
 *
 * IMPORTANT: This app does not permanently store customer PII.
 * All customer data is cached temporarily for duplicate detection and
 * is automatically deleted after 1 hour or when scans are cleared.
 */
export const action = async ({ request }: ActionFunctionArgs) => {
  const { shop, topic, payload } = await authenticate.webhook(request);

  console.log(`Received ${topic} webhook for ${shop}`);
  console.log('Customer ID:', payload.customer?.id);
  console.log('Shop domain:', payload.shop_domain);

  // This app does not store customer PII permanently.
  // All customer data is:
  // 1. Fetched via Shopify API only when needed
  // 2. Cached temporarily in DuplicateCluster.customerDetails (JSON)
  // 3. Automatically deleted after 1 hour
  // 4. Deleted when the shop uninstalls the app
  //
  // MergeLog only contains customer IDs, not PII.
  // The merchant controls all customer data through Shopify's native interface.

  return new Response(null, { status: 200 });
};
