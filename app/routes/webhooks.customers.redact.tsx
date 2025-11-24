import type { ActionFunctionArgs } from "react-router";
import { authenticate } from "../shopify.server";
import { prisma } from "../db.server";

/**
 * GDPR Mandatory Webhook: Customer Data Redaction
 *
 * Triggered when a merchant requests deletion of a specific customer's data,
 * typically 48 hours after the customer's data is deleted from the Shopify store.
 */
export const action = async ({ request }: ActionFunctionArgs) => {
  const { shop, topic, payload } = await authenticate.webhook(request);

  console.log(`Received ${topic} webhook for ${shop}`);
  console.log('Customer ID:', payload.customer?.id);
  console.log('Shop domain:', payload.shop_domain);

  const customerId = payload.customer?.id;

  if (customerId) {
    const customerIdStr = String(customerId);

    // Delete customer data from DuplicateClusters
    // customerIds is stored as JSON array, so we need to filter
    const clusters = await prisma.duplicateCluster.findMany({
      where: { shop },
    });

    for (const cluster of clusters) {
      const customerIds = JSON.parse(cluster.customerIds);
      const updatedIds = customerIds.filter((id: string) => id !== customerIdStr);

      if (updatedIds.length !== customerIds.length) {
        if (updatedIds.length < 2) {
          // If less than 2 customers remain, delete the cluster
          await prisma.duplicateCluster.delete({ where: { id: cluster.id } });
        } else {
          // Update cluster with customer removed
          await prisma.duplicateCluster.update({
            where: { id: cluster.id },
            data: {
              customerIds: JSON.stringify(updatedIds),
              customerDetails: null, // Clear cached details
            },
          });
        }
      }
    }

    // Note: MergeLog entries are kept for audit/compliance purposes
    // They only contain customer IDs, not PII
    // If you need to redact these as well, uncomment below:
    // await db.mergeLog.deleteMany({
    //   where: {
    //     shop,
    //     OR: [
    //       { winnerCustomerId: customerIdStr },
    //       { loserCustomerId: customerIdStr },
    //     ],
    //   },
    // });

    console.log(`Successfully redacted customer ${customerIdStr} from shop: ${shop}`);
  }

  return new Response(null, { status: 200 });
};
