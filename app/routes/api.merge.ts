import { data } from "react-router";
import { authenticate } from "../shopify.server";
import { prisma } from "../db.server";

interface MergeRequest {
  groups: {
    clusterId: string;
    customerIds: string[];
    primaryCustomerId?: string;
  }[];
}

export async function action({ request }: { request: Request }) {
  const { admin, session } = await authenticate.admin(request);
  const shop = session.shop;

  try {
    const formData = await request.formData();
    const groupsJson = formData.get('groups') as string;
    const groups = JSON.parse(groupsJson);

    console.log(`[${shop}] Starting merge of ${groups.length} groups`);

    // Calculate total customers to merge
    let totalCustomers = 0;
    groups.forEach((group: any) => {
      if (group.customerIds.length >= 2) {
        totalCustomers += group.customerIds.length - 1;
      }
    });

    // Check billing limits (based on number of groups, not customers)
    const { canPerformMerge, incrementGroupMergeCount } = await import("../utils/billing.server");
    const mergeCheck = await canPerformMerge(shop, groups.length);

    if (!mergeCheck.allowed) {
      return data({
        success: false,
        error: mergeCheck.reason,
        limitExceeded: true,
        tier: mergeCheck.tier,
      }, { status: 403 });
    }

    // Increment group merge count BEFORE starting the merge
    await incrementGroupMergeCount(shop, groups.length);

    // Try to use background merge jobs (if table exists)
    try {
      // Check if there's already a running job
      const existingJob = await prisma.mergeJob.findFirst({
        where: {
          shop,
          status: { in: ['queued', 'running'] },
        },
      });

      if (existingJob) {
        return data({
          success: false,
          error: 'A merge is already in progress',
          jobId: existingJob.id,
        });
      }

      // Create merge job
      const job = await prisma.mergeJob.create({
        data: {
          shop,
          status: 'running',
          progress: 0,
          totalGroups: groups.length,
          totalCustomers,
        },
      });

      console.log(`[${shop}] Created merge job ${job.id}, starting background processing`);

      // Start background processing immediately (don't await)
      const { processMergeJob } = await import("../utils/mergeJobProcessor.server");

      processMergeJob(job.id, shop, groups, admin)
        .then(() => {
          console.log(`[${shop}] Background merge completed for job ${job.id}`);
        })
        .catch(err => {
          console.error(`[${shop}] Background merge FAILED for job ${job.id}:`, err);
        });

      // Return immediately so UI can start polling
      return data({
        success: true,
        jobId: job.id,
        message: 'Merge started in background',
      });
    } catch (error: any) {
      // If MergeJob table doesn't exist, show helpful error
      if (error.message?.includes('does not exist')) {
        return data({
          success: false,
          error: 'Database not fully set up. Please run: node create-merge-job-table.mjs',
        }, { status: 500 });
      }
      throw error;
    }

  } catch (error: any) {
    console.error('Merge request failed:', error);
    return data(
      {
        success: false,
        error: error.message,
      },
      { status: 500 }
    );
  }
}
