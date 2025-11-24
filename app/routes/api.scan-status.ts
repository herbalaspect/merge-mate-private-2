import { data } from "react-router";
import { authenticate } from "../shopify.server";
import { prisma } from "../db.server";

export const loader = async ({ request }: { request: Request }) => {
  const { session } = await authenticate.admin(request);
  const shop = session.shop;

  const url = new URL(request.url);
  const jobId = url.searchParams.get('jobId');

  if (!jobId) {
    return data({ success: false, error: 'jobId required' }, { status: 400 });
  }

  try {
    const job = await prisma.scanJob.findFirst({
      where: { id: jobId, shop },
    });

    if (!job) {
      return data({ success: false, error: 'Job not found' }, { status: 404 });
    }

    // If job is completed, also fetch the clusters
    let clusters = null;
    if (job.status === 'completed') {
      clusters = await prisma.duplicateCluster.findMany({
        where: { shop, status: 'pending' },
        orderBy: { riskScore: 'desc' },
      });
    }

    return data({
      success: true,
      job: {
        id: job.id,
        status: job.status,
        progress: job.progress,
        stage: job.stage,
        totalCustomers: job.totalCustomers,
        foundClusters: job.foundClusters,
        errorMessage: job.errorMessage,
        startedAt: job.startedAt,
        completedAt: job.completedAt,
      },
      clusters: clusters ? clusters.map(c => ({
        ...c,
        customerIds: JSON.parse(c.customerIds),
      })) : null,
    });

  } catch (error: any) {
    console.error('Status check error:', error);
    return data({ success: false, error: error.message }, { status: 500 });
  }
};