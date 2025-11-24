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
    const job = await prisma.mergeJob.findFirst({
      where: { id: jobId, shop },
    });

    if (!job) {
      return data({ success: false, error: 'Job not found' }, { status: 404 });
    }

    return data({
      success: true,
      job: {
        id: job.id,
        status: job.status,
        progress: job.progress,
        totalGroups: job.totalGroups,
        processedGroups: job.processedGroups,
        totalCustomers: job.totalCustomers,
        successCount: job.successCount,
        failedCount: job.failedCount,
        partialCount: job.partialCount,
        customersMerged: job.customersMerged,
        mergeDetails: job.mergeDetails ? JSON.parse(job.mergeDetails) : null,
        errors: job.errors ? JSON.parse(job.errors) : null,
        errorMessage: job.errorMessage,
        startedAt: job.startedAt,
        completedAt: job.completedAt,
      },
    });

  } catch (error: any) {
    console.error('Merge status check error:', error);
    return data({ success: false, error: error.message }, { status: 500 });
  }
};
