// Background job processor for customer merging
import { prisma } from '../db.server';

interface MergeGroup {
  clusterId: string;
  customerIds: string[];
  primaryCustomerId?: string;
}

// Process a merge job in the background
export async function processMergeJob(
  jobId: string,
  shop: string,
  groups: MergeGroup[],
  admin: any
) {
  try {
    console.log(`[MergeJob ${jobId}] Starting merge of ${groups.length} groups`);

    const results = {
      success: 0,
      failed: 0,
      partial: 0,
      totalCustomersMerged: 0,
      mergeDetails: [] as Array<{
        winnerName: string;
        winnerId: string;
        customersMerged: number;
      }>,
      errors: [] as string[],
    };

    let totalCustomersToMerge = 0;
    groups.forEach(group => {
      if (group.customerIds.length >= 2) {
        totalCustomersToMerge += group.customerIds.length - 1;
      }
    });

    // Process each group
    for (let groupIndex = 0; groupIndex < groups.length; groupIndex++) {
      const group = groups[groupIndex];
      const { clusterId, customerIds, primaryCustomerId } = group;

      console.log(`[MergeJob ${jobId}] Processing group ${groupIndex + 1}/${groups.length}`);

      // Update progress
      const progress = Math.floor(((groupIndex) / groups.length) * 100);
      await prisma.mergeJob.update({
        where: { id: jobId },
        data: {
          processedGroups: groupIndex,
          progress,
        },
      }).catch(() => {});

      if (customerIds.length < 2) {
        console.log(`Skipping group ${clusterId} - needs at least 2 customers to merge`);
        continue;
      }

      try {
        // Use the provided primary customer ID, or default to first customer
        const winnerId = primaryCustomerId || customerIds[0];

        // Verify the winner is in the customer list
        if (!customerIds.includes(winnerId)) {
          results.failed++;
          results.errors.push(`Group ${clusterId}: Primary customer not in selection`);
          continue;
        }

        // Get customers to merge (all except winner)
        const toMerge = customerIds.filter((id) => id !== winnerId);

        if (toMerge.length === 0) {
          console.log(`Group ${clusterId}: No customers to merge after winner selection`);
          continue;
        }

        console.log(
          `Merging group ${clusterId}: ${toMerge.length} customers into winner ${winnerId}`
        );

        let mergedCount = 0;
        let failedCount = 0;
        const mergeErrors: string[] = [];
        let currentWinnerId = winnerId;

        // Verify the winner customer still exists in Shopify before attempting merge
        try {
          const checkResponse = await admin.graphql(
            `query getCustomer($id: ID!) {
              customer(id: $id) {
                id
              }
            }`,
            { variables: { id: winnerId } }
          );
          const checkData = await checkResponse.json();

          if (!checkData.data?.customer) {
            results.failed++;
            results.errors.push(`Group skipped: Primary customer ${winnerId} no longer exists (may have been deleted or merged)`);
            console.error(`  Winner customer ${winnerId} does not exist - skipping group`);
            continue;
          }
        } catch (error: any) {
          results.failed++;
          results.errors.push(`Group skipped: Could not verify primary customer exists - ${error.message}`);
          console.error(`  Failed to verify winner customer:`, error);
          continue;
        }

        // Merge each customer one by one
        for (let i = 0; i < toMerge.length; i++) {
          try {
            const customerToMerge = toMerge[i];

            console.log(
              `  [${i + 1}/${toMerge.length}] Merging ${customerToMerge} into ${currentWinnerId}...`
            );

            const mergeResponse = await admin.graphql(
              `mutation customerMerge($customerOneId: ID!, $customerTwoId: ID!) {
                customerMerge(customerOneId: $customerOneId, customerTwoId: $customerTwoId) {
                  resultingCustomerId
                  userErrors {
                    field
                    message
                  }
                }
              }`,
              {
                variables: {
                  customerOneId: currentWinnerId,
                  customerTwoId: customerToMerge,
                },
              }
            );

            const mergeResult = await mergeResponse.json();

            if (mergeResult.data?.customerMerge?.userErrors?.length > 0) {
              const errorMsg = mergeResult.data.customerMerge.userErrors
                .map((e: any) => e.message)
                .join(', ');
              mergeErrors.push(`Customer ${i + 1}: ${errorMsg}`);
              failedCount++;
              console.error(`  Failed to merge customer ${i + 1}:`, errorMsg);
            } else if (mergeResult.data?.customerMerge?.resultingCustomerId) {
              currentWinnerId = mergeResult.data.customerMerge.resultingCustomerId;
              mergedCount++;
              console.log(`  Successfully merged customer ${i + 1}/${toMerge.length}`);
            } else {
              failedCount++;
              mergeErrors.push(`Customer ${i + 1}: No resulting customer ID returned`);
              console.error(`  Failed to merge customer ${i + 1}: No resulting ID`);
            }

            // Add delay between merges to avoid Shopify rate limiting
            if (i < toMerge.length - 1) {
              await new Promise(resolve => setTimeout(resolve, 1000));
            }
          } catch (error: any) {
            failedCount++;
            mergeErrors.push(`Customer ${i + 1}: ${error.message}`);
            console.error(`  Error merging customer ${i + 1}:`, error);
          }
        }

        console.log(
          `Group ${clusterId} complete: ${mergedCount} merged, ${failedCount} failed`
        );

        // Track merge details if any customers were merged
        if (mergedCount > 0) {
          try {
            const winnerResponse = await admin.graphql(
              `query getCustomer($id: ID!) {
                customer(id: $id) {
                  id
                  firstName
                  lastName
                }
              }`,
              { variables: { id: currentWinnerId } }
            );
            const winnerData = await winnerResponse.json();
            const winner = winnerData.data?.customer;

            if (winner) {
              const winnerName = [winner.firstName, winner.lastName].filter(Boolean).join(' ') || 'No Name';
              results.mergeDetails.push({
                winnerName,
                winnerId: currentWinnerId,
                customersMerged: mergedCount,
              });
              results.totalCustomersMerged += mergedCount;
            }
          } catch (error) {
            console.error(`Failed to fetch winner customer details:`, error);
          }
        }

        if (mergedCount === toMerge.length && failedCount === 0) {
          results.success++;
        } else if (mergedCount > 0 && failedCount > 0) {
          results.partial++;
          results.errors.push(
            `Group partially merged: ${mergedCount}/${toMerge.length} customers merged successfully. ${failedCount} failed: ${mergeErrors.join('; ')}`
          );
        } else if (mergedCount === 0) {
          results.failed++;
          results.errors.push(
            `Group failed: All ${toMerge.length} merge attempts failed: ${mergeErrors.join('; ')}`
          );
        }

        // Update cluster in database based on what was merged
        if (mergedCount > 0) {
          const cluster = await prisma.duplicateCluster.findUnique({
            where: { id: clusterId },
          });

          if (cluster) {
            const allCustomerIds = JSON.parse(cluster.customerIds);
            const allCustomerDetails = cluster.customerDetails ? JSON.parse(cluster.customerDetails) : [];

            const allCustomersSelected = allCustomerIds.every((id: string) => customerIds.includes(id));

            if (allCustomersSelected) {
              await prisma.duplicateCluster.update({
                where: { id: clusterId },
                data: { status: 'merged' },
              });
              console.log(`  Cluster ${clusterId} fully merged`);
            } else {
              const mergedCustomerIds = toMerge.slice(0, mergedCount);
              const remainingCustomerIds = allCustomerIds.filter((id: string) => !mergedCustomerIds.includes(id));
              const remainingCustomerDetails = allCustomerDetails.filter((c: any) => !mergedCustomerIds.includes(c.id));

              if (remainingCustomerIds.length >= 2) {
                await prisma.duplicateCluster.update({
                  where: { id: clusterId },
                  data: {
                    customerIds: JSON.stringify(remainingCustomerIds),
                    customerDetails: JSON.stringify(remainingCustomerDetails),
                    status: 'pending',
                  },
                });
                console.log(`  Cluster ${clusterId} partially merged - ${remainingCustomerIds.length} remain`);
              } else {
                await prisma.duplicateCluster.update({
                  where: { id: clusterId },
                  data: { status: 'merged' },
                });
                console.log(`  Cluster ${clusterId} has < 2 customers - marked complete`);
              }
            }
          }
        }
      } catch (error: any) {
        results.failed++;
        results.errors.push(`Group ${clusterId}: ${error.message}`);
        console.error(`Error merging group ${clusterId}:`, error);
      }
    }

    console.log(
      `[MergeJob ${jobId}] Complete: ${results.success} success, ${results.partial} partial, ${results.failed} failed`
    );

    // Mark job as completed
    await prisma.mergeJob.update({
      where: { id: jobId },
      data: {
        status: 'completed',
        progress: 100,
        processedGroups: groups.length,
        successCount: results.success,
        failedCount: results.failed,
        partialCount: results.partial,
        customersMerged: results.totalCustomersMerged,
        mergeDetails: JSON.stringify(results.mergeDetails),
        errors: JSON.stringify(results.errors),
        completedAt: new Date(),
      },
    });

    // Note: Group merge count is already incremented in api.merge.ts before job starts

    return { success: true };

  } catch (error: any) {
    console.error(`[MergeJob ${jobId}] Failed:`, error);

    await prisma.mergeJob.update({
      where: { id: jobId },
      data: {
        status: 'failed',
        errorMessage: error.message,
        completedAt: new Date(),
      },
    }).catch(() => {});

    return { success: false, error: error.message };
  }
}
