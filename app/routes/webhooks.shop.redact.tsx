import type { ActionFunctionArgs } from "react-router";
import { authenticate } from "../shopify.server";
import { prisma } from "../db.server";

/**
 * GDPR Mandatory Webhook: Shop Data Redaction
 *
 * Triggered 48 hours after a merchant uninstalls your app.
 * You must delete all data related to the shop.
 */
export const action = async ({ request }: ActionFunctionArgs) => {
  const { shop, topic } = await authenticate.webhook(request);

  console.log(`Received ${topic} webhook for ${shop}`);

  // Delete ALL shop data (same as uninstall, but this is the final cleanup)
  try {
    await Promise.all([
      prisma.session.deleteMany({ where: { shop } }),
      prisma.duplicateCluster.deleteMany({ where: { shop } }),
      prisma.mergeLog.deleteMany({ where: { shop } }),
      prisma.appSettings.deleteMany({ where: { shop } }),
      prisma.scanJob.deleteMany({ where: { shop } }),
      prisma.mergeJob.deleteMany({ where: { shop } }),
      prisma.subscription.deleteMany({ where: { shop } }),
      prisma.usageTracking.deleteMany({ where: { shop } }),
    ]);

    console.log(`Successfully redacted all data for shop: ${shop}`);
  } catch (error) {
    console.error(`Error redacting shop data for ${shop}:`, error);
    // Still return 200 to acknowledge receipt
  }

  return new Response(null, { status: 200 });
};
