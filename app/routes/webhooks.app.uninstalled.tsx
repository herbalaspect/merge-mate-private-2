import type { ActionFunctionArgs } from "react-router";
import { authenticate } from "../shopify.server";
import { prisma } from "../db.server";

export const action = async ({ request }: ActionFunctionArgs) => {
  const { shop, session, topic } = await authenticate.webhook(request);

  console.log(`Received ${topic} webhook for ${shop}`);

  // Webhook requests can trigger multiple times and after an app has already been uninstalled.
  // If this webhook already ran, the session may have been deleted previously.
  if (session) {
    // Delete all shop data on uninstall for complete cleanup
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

    console.log(`Successfully deleted all data for shop: ${shop}`);
  }

  return new Response();
};
