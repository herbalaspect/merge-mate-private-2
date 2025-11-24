// Background job processor for customer scanning
import { prisma } from '../db.server';
import * as DetectionModule from './duplicateDetectionOptimized.server';
const { detectDuplicatesOptimized } = DetectionModule;
interface Customer {
  id: string;
  email: string | null;
  phone: string | null;
  firstName: string | null;
  lastName: string | null;
  numberOfOrders: number;
  updatedAt: string;
  defaultAddress?: {
    zip?: string | null;
    city?: string | null;
  } | null;
}

// Process a scan job
export async function processScanJob(jobId: string, shop: string, customers: Customer[]) {
  try {
    console.log(`[Job ${jobId}] Starting scan of ${customers.length} customers`);

    // Run detection with progress callbacks
    const clusters = await detectDuplicatesOptimized(
      customers,
      async (stage, current, total) => {
        // Map to 45-95% range (0-45% was customer fetching)
        const stageProgress = Math.round((current / total) * 100);
        const progress = Math.min(95, 45 + Math.round(stageProgress * 0.5));
        
        // Update progress in database
        await prisma.scanJob.update({
          where: { id: jobId },
          data: { 
            progress,
            stage,
          },
        }).catch(err => {
          console.error(`[Job ${jobId}] Failed to update progress:`, err);
        });
      }
    );

    console.log(`[Job ${jobId}] Detection complete, saving ${clusters.length} clusters`);

    // Clear old clusters for this shop
    await prisma.duplicateCluster.deleteMany({
      where: { shop },
    });

    // Save new clusters to database with cached customer details
    for (const cluster of clusters) {
      // Extract lightweight customer details for caching
      const cachedDetails = cluster.customers.map(c => ({
        id: c.id,
        firstName: c.firstName,
        lastName: c.lastName,
        email: c.email,
        phone: c.phone,
        numberOfOrders: c.numberOfOrders,
        updatedAt: c.updatedAt,
        defaultAddress: c.defaultAddress,
      }));

      await prisma.duplicateCluster.create({
        data: {
          shop,
          customerIds: JSON.stringify(cluster.customerIds),
          customerDetails: JSON.stringify(cachedDetails),
          matchReason: cluster.matchReason,
          riskScore: cluster.riskScore,
          status: 'pending',
        },
      });
    }

    // Mark job as completed
    await prisma.scanJob.update({
      where: { id: jobId },
      data: { 
        status: 'completed',
        progress: 100,
        foundClusters: clusters.length,
        completedAt: new Date(),
      },
    });

    console.log(`[Job ${jobId}] Scan job completed successfully`);

    return { success: true, clusters: clusters.length };

  } catch (error: any) {
    console.error(`[Job ${jobId}] Scan job failed:`, error);

    // Mark job as failed
    await prisma.scanJob.update({
      where: { id: jobId },
      data: { 
        status: 'failed',
        errorMessage: error.message,
        completedAt: new Date(),
      },
    }).catch(err => {
      console.error(`[Job ${jobId}] Failed to update job status:`, err);
    });

    return { success: false, error: error.message };
  }
}