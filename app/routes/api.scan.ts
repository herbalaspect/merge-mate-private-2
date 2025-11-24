import { data } from "react-router";
import { authenticate } from "../shopify.server";
import { prisma } from "../db.server";

// Separate function that runs completely in background
async function fetchAndProcessCustomers(jobId: string, shop: string, admin: any) {
  try {
    console.log(`[Job ${jobId}] Starting customer fetch`);

    // Fetch all customers with progress updates (no total count needed)
    let allCustomers: any[] = [];
    let hasNextPage = true;
    let cursor: string | null = null;
    let pageCount = 0;

    while (hasNextPage) {
      const query = `
        query getCustomers($cursor: String) {
          customers(first: 250, after: $cursor) {
            edges {
              node {
                id
                defaultEmailAddress {
                  emailAddress
                }
                defaultPhoneNumber {
                  phoneNumber
                }
                firstName
                lastName
                numberOfOrders
                updatedAt
                defaultAddress {
                  zip
                  city
                }
              }
              cursor
            }
            pageInfo {
              hasNextPage
            }
          }
        }
      `;

      const response = await admin.graphql(query, {
        variables: { cursor },
      });

      const responseData = await response.json();

      // Check for GraphQL errors
      if (responseData.errors) {
        console.error(`[Job ${jobId}] GraphQL errors:`, JSON.stringify(responseData.errors, null, 2));
        console.error(`[Job ${jobId}] Full response:`, JSON.stringify(responseData, null, 2));
        throw new Error(`GraphQL error: ${responseData.errors[0].message}`);
      }

      if (!responseData.data?.customers) {
        console.error(`[Job ${jobId}] No customer data in response:`, JSON.stringify(responseData, null, 2));
        throw new Error('No customer data returned from API');
      }

      const customers = responseData.data.customers;

      // Map the new field structure to the old format for compatibility
      const mappedCustomers = customers.edges.map((edge: any) => ({
        ...edge.node,
        email: edge.node.defaultEmailAddress?.emailAddress || null,
        phone: edge.node.defaultPhoneNumber?.phoneNumber || null,
      }));

      allCustomers.push(...mappedCustomers);
      hasNextPage = customers.pageInfo.hasNextPage;
      cursor = customers.edges[customers.edges.length - 1]?.cursor || null;

      pageCount++;

      // Update progress every 4 pages (1000 customers)
      // Estimate we're 40% done when we stop fetching
      if (pageCount % 4 === 0) {
        const estimatedProgress = Math.min(40, Math.floor((allCustomers.length / 25000) * 40));

        await prisma.scanJob.update({
          where: { id: jobId },
          data: {
            progress: estimatedProgress,
            totalCustomers: allCustomers.length,
            stage: 'fetching_customers',
          },
        }).catch(() => {});
      }

      // Add delay between pages to avoid rate limiting (500ms per page)
      if (hasNextPage) {
        await new Promise(resolve => setTimeout(resolve, 500));
      }
    }

    console.log(`[Job ${jobId}] Fetch complete: ${allCustomers.length} customers`);

    // Update to detection stage
    await prisma.scanJob.update({
      where: { id: jobId },
      data: { 
        progress: 45,
        totalCustomers: allCustomers.length,
        stage: 'detecting_duplicates',
      },
    });

    // Now run detection
    const { processScanJob } = await import("../utils/scanJobProcessor.server");
    await processScanJob(jobId, shop, allCustomers);

  } catch (error: any) {
    console.error(`[Job ${jobId}] Failed:`, error);
    
    await prisma.scanJob.update({
      where: { id: jobId },
      data: { 
        status: 'failed',
        errorMessage: error.message,
        completedAt: new Date(),
      },
    }).catch(() => {});
  }
}

export const action = async ({ request }: { request: Request }) => {
  const { admin, session } = await authenticate.admin(request);
  const shop = session.shop;

  try {
    // Get customer count first to check limits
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

    // Check billing limits with customer count
    const { canPerformScan, incrementScanCount } = await import("../utils/billing.server");
    const scanCheck = await canPerformScan(shop, customerCount);

    if (!scanCheck.allowed) {
      return data({
        success: false,
        error: scanCheck.reason,
        limitExceeded: true,
        tier: scanCheck.tier,
      }, { status: 403 });
    }

    // Check if there's already a running job
    const existingJob = await prisma.scanJob.findFirst({
      where: {
        shop,
        status: { in: ['queued', 'running'] },
      },
    });

    if (existingJob) {
      return data({
        success: false,
        error: 'A scan is already in progress',
        jobId: existingJob.id,
      });
    }

    // Increment scan count
    await incrementScanCount(shop);

    // Create job
    const job = await prisma.scanJob.create({
      data: {
        shop,
        status: 'running',
        progress: 0,
        stage: 'starting',
      },
    });

    console.log(`[${shop}] Created job ${job.id}, starting background processing`);

// Start background processing immediately (don't await)
console.log(`[${shop}] About to start background fetch for job ${job.id}`);

fetchAndProcessCustomers(job.id, shop, admin)
  .then(() => {
    console.log(`[${shop}] Background fetch completed for job ${job.id}`);
  })
  .catch(err => {
    console.error(`[${shop}] Background fetch FAILED for job ${job.id}:`, err);
    console.error('Full error:', JSON.stringify(err, null, 2));
  });

console.log(`[${shop}] Returned from starting background fetch`);

    // Return immediately so UI can start polling
    return data({
      success: true,
      jobId: job.id,
      message: 'Scan started in background',
    });

  } catch (error: any) {
    console.error('Scan error:', error);
    return data({ success: false, error: error.message }, { status: 500 });
  }
};