import { data } from "react-router";
import { useLoaderData, useFetcher, useRevalidator, Link, useSearchParams, useNavigate } from "react-router";
import { Page, Card, Text, BlockStack, Button, Banner, ProgressBar, InlineStack, Badge, Pagination, Checkbox, Divider, RadioButton, Link as PolarisLink, Select, ButtonGroup, Collapsible, Icon } from "@shopify/polaris";
import { ChevronDownIcon, ChevronUpIcon } from "@shopify/polaris-icons";
import { authenticate } from "../shopify.server";
import { prisma } from "../db.server";
import { useEffect, useState, useMemo } from "react";
import { PRICING_TIERS } from "../config/pricing";

export const loader = async ({ request }) => {
  const { admin, session } = await authenticate.admin(request);
  const shop = session.shop;

  // Parse pagination and filters from URL
  const url = new URL(request.url);
  const page = parseInt(url.searchParams.get('page') || '1', 10);
  const perPage = parseInt(url.searchParams.get('perPage') || '5', 10);
  const sortBy = url.searchParams.get('sortBy') || 'recentlyUpdated'; // recentlyUpdated, customerCount, riskScore, nameAZ, nameZA
  const riskFilter = url.searchParams.get('riskFilter') || 'all'; // all, high, medium, low

  // Clean up old stuck jobs
  const tenMinutesAgo = new Date(Date.now() - 10 * 60 * 1000);

  await prisma.scanJob.updateMany({
    where: {
      shop,
      status: { in: ['queued', 'running'] },
      startedAt: { lt: tenMinutesAgo },
    },
    data: {
      status: 'failed',
      errorMessage: 'Job timed out',
      completedAt: new Date(),
    },
  });

  // Clean up old stuck merge jobs (gracefully handle if table doesn't exist yet)
  let runningMergeJob = null;
  try {
    await prisma.mergeJob.updateMany({
      where: {
        shop,
        status: { in: ['queued', 'running'] },
        startedAt: { lt: tenMinutesAgo },
      },
      data: {
        status: 'failed',
        errorMessage: 'Job timed out',
        completedAt: new Date(),
      },
    });

    // Check for recent running merge job
    runningMergeJob = await prisma.mergeJob.findFirst({
      where: {
        shop,
        status: { in: ['queued', 'running'] },
        startedAt: { gte: tenMinutesAgo },
      },
      orderBy: { startedAt: 'desc' },
    });
  } catch (error: any) {
    // MergeJob table doesn't exist yet - that's OK, we'll create it
    if (!error.message?.includes('does not exist')) {
      throw error;
    }
  }

  // Check for recent running or just completed scan job
  const runningJob = await prisma.scanJob.findFirst({
    where: {
      shop,
      status: { in: ['queued', 'running'] },
      startedAt: { gte: tenMinutesAgo },
    },
    orderBy: { startedAt: 'desc' },
  });

  // Check for recently completed scan (within last 30 seconds) to show success message
  const recentlyCompletedJob = !runningJob ? await prisma.scanJob.findFirst({
    where: {
      shop,
      status: 'completed',
      completedAt: { gte: new Date(Date.now() - 30 * 1000) }, // Last 30 seconds
    },
    orderBy: { completedAt: 'desc' },
  }) : null;

  // Get subscription info for billing
  const { getSubscriptionInfo } = await import('../utils/billing.server');
  const subscriptionInfo = await getSubscriptionInfo(shop);

  // Get customer count for plan recommendations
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

  // Clear old clusters if no recent completed scan
  if (!runningJob) {
    const lastScan = await prisma.scanJob.findFirst({
      where: { shop, status: 'completed' },
      orderBy: { completedAt: 'desc' },
    });

    const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000);
    if (!lastScan || lastScan.completedAt! < oneHourAgo) {
      await prisma.duplicateCluster.deleteMany({ where: { shop } });
    }
  }

  // Get all clusters (lightweight - just IDs and customerIds for sorting)
  const allClusters = await prisma.duplicateCluster.findMany({
    where: { shop, status: 'pending' },
    select: {
      id: true,
      customerIds: true,
      customerDetails: true, // Include cached customer details
      matchReason: true,
      riskScore: true,
      updatedAt: true, // For sorting recently edited clusters to top
    },
  });

  // Filter by risk level
  let filteredClusters = allClusters;
  if (riskFilter === 'high') {
    filteredClusters = allClusters.filter(c => c.riskScore >= 90);
  } else if (riskFilter === 'medium') {
    filteredClusters = allClusters.filter(c => c.riskScore >= 70 && c.riskScore < 90);
  } else if (riskFilter === 'low') {
    filteredClusters = allClusters.filter(c => c.riskScore < 70);
  }

  // Add customer count and first customer name for sorting
  const clustersWithMeta = filteredClusters.map(cluster => {
    const customerDetails = cluster.customerDetails ? JSON.parse(cluster.customerDetails) : [];
    const firstCustomer = customerDetails[0];
    const firstCustomerName = firstCustomer
      ? [firstCustomer.firstName, firstCustomer.lastName].filter(Boolean).join(' ').toLowerCase()
      : '';

    return {
      ...cluster,
      customerCount: JSON.parse(cluster.customerIds).length,
      firstCustomerName,
    };
  });

  // Sort based on user selection
  const sortedClusters = clustersWithMeta.sort((a, b) => {
    switch (sortBy) {
      case 'nameAZ':
        return a.firstCustomerName.localeCompare(b.firstCustomerName);
      case 'nameZA':
        return b.firstCustomerName.localeCompare(a.firstCustomerName);
      case 'riskScore':
        // Risk score descending (high to low)
        if (b.riskScore !== a.riskScore) return b.riskScore - a.riskScore;
        return b.customerCount - a.customerCount;
      case 'customerCount':
        // Customer count descending (most first)
        if (b.customerCount !== a.customerCount) return b.customerCount - a.customerCount;
        return b.riskScore - a.riskScore;
      case 'recentlyUpdated':
      default:
        // Recently updated first (default)
        const dateA = new Date(a.updatedAt).getTime();
        const dateB = new Date(b.updatedAt).getTime();
        if (dateB !== dateA) return dateB - dateA;
        return b.customerCount - a.customerCount;
    }
  });

  // Calculate pagination
  const totalClusters = sortedClusters.length;
  const totalPages = Math.ceil(totalClusters / perPage);
  const currentPage = Math.min(Math.max(1, page), totalPages || 1);
  const skip = (currentPage - 1) * perPage;

  // Get clusters for current page with cached customer details
  const clustersWithDetails = sortedClusters.slice(skip, skip + perPage).map(cluster => {
    // Parse cached customer details from database (instant, no API calls!)
    const customers = cluster.customerDetails
      ? JSON.parse(cluster.customerDetails)
      : [];

    return {
      ...cluster,
      customers,
    };
  });

  return data({
    clusters: clustersWithDetails,
    hasClusters: clustersWithDetails.length > 0,
    shop,
    sortBy,
    riskFilter,
    pagination: {
      currentPage,
      totalPages,
      totalClusters,
      perPage,
      hasNextPage: currentPage < totalPages,
      hasPrevPage: currentPage > 1,
    },
    runningJob: runningJob ? {
      id: runningJob.id,
      status: runningJob.status,
      progress: runningJob.progress,
      stage: runningJob.stage,
      totalCustomers: runningJob.totalCustomers,
      foundClusters: runningJob.foundClusters,
    } : null,
    runningMergeJob: runningMergeJob ? {
      id: runningMergeJob.id,
      status: runningMergeJob.status,
      progress: runningMergeJob.progress,
      totalGroups: runningMergeJob.totalGroups,
      processedGroups: runningMergeJob.processedGroups,
      totalCustomers: runningMergeJob.totalCustomers,
    } : null,
    recentlyCompletedJob: recentlyCompletedJob ? {
      id: recentlyCompletedJob.id,
      foundClusters: recentlyCompletedJob.foundClusters,
    } : null,
    subscriptionInfo: {
      tier: subscriptionInfo.tier,
      tierInfo: subscriptionInfo.tierInfo,
      usage: subscriptionInfo.usage,
      limits: subscriptionInfo.limits,
      remainingScans: subscriptionInfo.remainingScans,
      remainingGroupMerges: subscriptionInfo.remainingGroupMerges,
    },
    customerCount,
  });
};

export default function Index() {
  const { clusters, hasClusters, shop, sortBy, riskFilter, pagination, runningJob, runningMergeJob, recentlyCompletedJob, subscriptionInfo, customerCount } = useLoaderData();
  const scanFetcher = useFetcher();
  const revalidator = useRevalidator();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const mergeStatusFetcher = useFetcher();

  // Selection state: Map<clusterId, Set<customerId>>
  const [selectedCustomers, setSelectedCustomers] = useState<Map<string, Set<string>>>(new Map());
  // Primary customer per cluster: Map<clusterId, customerId>
  const [primaryCustomers, setPrimaryCustomers] = useState<Map<string, string>>(new Map());
  // Track which clusters are expanded: Set<clusterId>
  const [expandedClusters, setExpandedClusters] = useState<Set<string>>(new Set());
  const mergeFetcher = useFetcher();

  // Track merge job ID for polling
  const [mergeJobId, setMergeJobId] = useState<string | null>(null);
  // Track which clusters are currently being merged
  const [mergingClusterIds, setMergingClusterIds] = useState<Set<string>>(new Set());
  // Track if merge error should be dismissed
  const [dismissMergeError, setDismissMergeError] = useState(false);

  // Reset dismiss state when mergeFetcher data changes (new merge attempt)
  useEffect(() => {
    if (mergeFetcher.data) {
      setDismissMergeError(false);
    }
  }, [mergeFetcher.data]);

  const isScanning = scanFetcher.state === "submitting" ||
                     (runningJob && (runningJob.status === 'queued' || runningJob.status === 'running'));

  const isMerging = mergeFetcher.state === "submitting" ||
                    (runningMergeJob && (runningMergeJob.status === 'queued' || runningMergeJob.status === 'running')) ||
                    (mergeJobId && mergeStatusFetcher.data?.job?.status === 'running');

  // Set merge job ID when merge starts
  useEffect(() => {
    if (mergeFetcher.data?.success && mergeFetcher.data?.jobId && mergeFetcher.state === "idle") {
      setMergeJobId(mergeFetcher.data.jobId);
    }
  }, [mergeFetcher.data, mergeFetcher.state]);

  // Poll merge status
  useEffect(() => {
    if (mergeJobId || runningMergeJob) {
      const jobId = mergeJobId || runningMergeJob?.id;

      const checkStatus = () => {
        mergeStatusFetcher.load(`/api/merge-status?jobId=${jobId}`);
      };

      // Initial check
      checkStatus();

      // Poll every 2 seconds
      const interval = setInterval(checkStatus, 2000);

      return () => clearInterval(interval);
    }
  }, [mergeJobId, runningMergeJob]);

  // Clear merge job and refresh when merge completes
  useEffect(() => {
    const job = mergeStatusFetcher.data?.job;
    if (job?.status === 'completed' && mergeJobId) {
      // Only run this effect once when merge completes (not on every poll)
      setMergeJobId(null);
      setMergingClusterIds(new Set()); // Clear merging state
      deselectAll();
      revalidator.revalidate();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, [mergeStatusFetcher.data?.job?.status, mergeJobId]);

  // Clear stale selections when clusters change (e.g., after pagination or data reload)
  useEffect(() => {
    if (clusters.length === 0) {
      // No clusters, clear all state
      deselectAll();
      setExpandedClusters(new Set());
      setMergingClusterIds(new Set());
      return;
    }

    const currentClusterIds = new Set(clusters.map(c => c.id));
    let hasStaleData = false;

    // Check if any selected clusters no longer exist
    selectedCustomers.forEach((_, clusterId) => {
      if (!currentClusterIds.has(clusterId)) {
        hasStaleData = true;
      }
    });

    // Check if any primary customer references are stale
    primaryCustomers.forEach((_, clusterId) => {
      if (!currentClusterIds.has(clusterId)) {
        hasStaleData = true;
      }
    });

    // Check if any expanded clusters are stale
    expandedClusters.forEach((clusterId) => {
      if (!currentClusterIds.has(clusterId)) {
        hasStaleData = true;
      }
    });

    // Check if any merging clusters are stale
    mergingClusterIds.forEach((clusterId) => {
      if (!currentClusterIds.has(clusterId)) {
        hasStaleData = true;
      }
    });

    if (hasStaleData) {
      // Clean up stale references
      setSelectedCustomers(prev => {
        const newMap = new Map();
        prev.forEach((customers, clusterId) => {
          if (currentClusterIds.has(clusterId)) {
            newMap.set(clusterId, customers);
          }
        });
        return newMap;
      });

      setPrimaryCustomers(prev => {
        const newMap = new Map();
        prev.forEach((customerId, clusterId) => {
          if (currentClusterIds.has(clusterId)) {
            newMap.set(clusterId, customerId);
          }
        });
        return newMap;
      });

      setExpandedClusters(prev => {
        const newSet = new Set<string>();
        prev.forEach(clusterId => {
          if (currentClusterIds.has(clusterId)) {
            newSet.add(clusterId);
          }
        });
        return newSet;
      });

      setMergingClusterIds(prev => {
        const newSet = new Set<string>();
        prev.forEach(clusterId => {
          if (currentClusterIds.has(clusterId)) {
            newSet.add(clusterId);
          }
        });
        return newSet;
      });
    }
  }, [clusters]);

  // Calculate selection stats
  const selectionStats = useMemo(() => {
    let totalGroups = 0;
    let totalCustomers = 0;

    selectedCustomers.forEach((customerSet) => {
      if (customerSet.size > 0) {
        totalGroups++;
        totalCustomers += customerSet.size;
      }
    });

    return { totalGroups, totalCustomers };
  }, [selectedCustomers]);

  // Toggle individual customer selection
  const toggleCustomer = (clusterId: string, customerId: string) => {
    setSelectedCustomers(prev => {
      const newMap = new Map(prev);
      const clusterSet = prev.get(clusterId) || new Set<string>();
      const newSet = new Set(clusterSet); // Create new Set to avoid mutation

      if (newSet.has(customerId)) {
        newSet.delete(customerId);
        // If unselecting the primary, clear it
        setPrimaryCustomers(prevPrimary => {
          if (prevPrimary.get(clusterId) === customerId) {
            const newPrimaryMap = new Map(prevPrimary);
            newPrimaryMap.delete(clusterId);
            return newPrimaryMap;
          }
          return prevPrimary;
        });
      } else {
        newSet.add(customerId);
        // Auto-set as primary if it's the first selected in this cluster
        setPrimaryCustomers(prevPrimary => {
          if (!prevPrimary.has(clusterId)) {
            const newPrimaryMap = new Map(prevPrimary);
            newPrimaryMap.set(clusterId, customerId);
            return newPrimaryMap;
          }
          return prevPrimary;
        });
      }

      if (newSet.size === 0) {
        newMap.delete(clusterId);
      } else {
        newMap.set(clusterId, newSet);
      }

      return newMap;
    });
  };

  // Set primary customer for a cluster
  const setPrimaryCustomer = (clusterId: string, customerId: string) => {
    setPrimaryCustomers(prev => {
      const newMap = new Map(prev);
      newMap.set(clusterId, customerId);
      return newMap;
    });
  };

  // Toggle cluster expansion
  const toggleClusterExpansion = (clusterId: string) => {
    setExpandedClusters(prev => {
      const newSet = new Set(prev);
      if (newSet.has(clusterId)) {
        newSet.delete(clusterId);
      } else {
        newSet.add(clusterId);
      }
      return newSet;
    });
  };

  // Toggle entire cluster
  const toggleCluster = (cluster: any) => {
    const clusterId = cluster.id;
    const customerIds = cluster.customers.map((c: any) => c.id);

    setSelectedCustomers(prev => {
      const newMap = new Map(prev);
      const clusterSet = prev.get(clusterId) || new Set<string>();

      // If all customers are selected, deselect all; otherwise select all
      const allSelected = customerIds.every((id: string) => clusterSet.has(id));

      if (allSelected) {
        newMap.delete(clusterId);
        // Clear primary when deselecting all
        setPrimaryCustomers(prevPrimary => {
          const newPrimaryMap = new Map(prevPrimary);
          newPrimaryMap.delete(clusterId);
          return newPrimaryMap;
        });
      } else {
        newMap.set(clusterId, new Set(customerIds));
        // Set first customer as primary if none selected
        setPrimaryCustomers(prevPrimary => {
          if (!prevPrimary.has(clusterId)) {
            const newPrimaryMap = new Map(prevPrimary);
            newPrimaryMap.set(clusterId, customerIds[0]);
            return newPrimaryMap;
          }
          return prevPrimary;
        });
      }

      return newMap;
    });
  };

  // Select all groups on current page
  const selectAllGroups = () => {
    setSelectedCustomers(prev => {
      const newMap = new Map(prev);

      clusters.forEach((cluster: any) => {
        const customerIds = cluster.customers.map((c: any) => c.id);
        newMap.set(cluster.id, new Set(customerIds));
      });

      return newMap;
    });

    // Set primary for each cluster if not already set
    setPrimaryCustomers(prev => {
      const newPrimaryMap = new Map(prev);

      clusters.forEach((cluster: any) => {
        if (!newPrimaryMap.has(cluster.id)) {
          const customerIds = cluster.customers.map((c: any) => c.id);
          if (customerIds.length > 0) {
            newPrimaryMap.set(cluster.id, customerIds[0]);
          }
        }
      });

      return newPrimaryMap;
    });
  };

  // Deselect all
  const deselectAll = () => {
    setSelectedCustomers(new Map());
    setPrimaryCustomers(new Map());
  };

  // Check if a customer is selected
  const isCustomerSelected = (clusterId: string, customerId: string) => {
    return selectedCustomers.get(clusterId)?.has(customerId) || false;
  };

  // Check if entire cluster is selected
  const isClusterFullySelected = (cluster: any) => {
    const clusterSet = selectedCustomers.get(cluster.id);
    if (!clusterSet || clusterSet.size === 0) return false;

    const customerIds = cluster.customers.map((c: any) => c.id);
    return customerIds.every((id: string) => clusterSet.has(id));
  };

  // Check if cluster is partially selected
  const isClusterPartiallySelected = (cluster: any) => {
    const clusterSet = selectedCustomers.get(cluster.id);
    if (!clusterSet || clusterSet.size === 0) return false;

    const customerIds = cluster.customers.map((c: any) => c.id);
    const allSelected = customerIds.every((id: string) => clusterSet.has(id));

    return !allSelected && clusterSet.size > 0;
  };

  // Handle merge
  const handleMerge = () => {
    // Convert selection to API format, including primary customer
    const groups = Array.from(selectedCustomers.entries()).map(([clusterId, customerSet]) => ({
      clusterId,
      customerIds: Array.from(customerSet),
      primaryCustomerId: primaryCustomers.get(clusterId) || Array.from(customerSet)[0],
    }));

    // Track which clusters are being merged
    setMergingClusterIds(new Set(groups.map(g => g.clusterId)));

    // Submit as form data (JSON string)
    const formData = new FormData();
    formData.append('groups', JSON.stringify(groups));

    mergeFetcher.submit(formData, { method: "post", action: "/api/merge" });
  };


  // Auto-refresh while job is running
  useEffect(() => {
    if (isScanning) {
      const interval = setInterval(() => {
        revalidator.revalidate();
      }, 2000);

      return () => clearInterval(interval);
    }
  }, [isScanning, revalidator]);

  const handleScan = () => {
    // Reset merge error state when starting a new scan
    setDismissMergeError(false);
    scanFetcher.submit({}, { method: "post", action: "/api/scan" });
  };

  const getStageLabel = (stage: string | null) => {
    if (!stage || stage === 'starting') return 'Starting scan...';
    if (stage === 'fetching_customers') return 'Fetching customers from Shopify';
    if (stage === 'detecting_duplicates') return 'Detecting duplicates';
    if (stage === 'exact_matches') return 'Finding exact matches';
    if (stage === 'fuzzy_matching') return 'Finding similar names';
    return stage.replace(/_/g, ' ');
  };

  const formatAddress = (address: any) => {
    if (!address) return 'No address';
    const parts = [
      address.address1,
      address.city,
      address.province,
      address.zip
    ].filter(Boolean);
    return parts.length > 0 ? parts.join(', ') : 'No address';
  };

  return (
    <Page
      title="Merge Mate"
      secondaryActions={hasClusters && !isScanning ? [
        {
          content: "Rescan for Duplicates",
          onAction: handleScan,
          loading: scanFetcher.state === "submitting",
        }
      ] : []}
    >
      <BlockStack gap="400">
        {/* Plan Info Banner */}
        <Card>
          <BlockStack gap="300">
            <InlineStack align="space-between" blockAlign="center">
              <InlineStack gap="200" blockAlign="center">
                <Badge tone={subscriptionInfo.tier === 'FREE' ? 'info' : subscriptionInfo.tier === 'PRO' ? 'success' : 'attention'}>
                  {subscriptionInfo.tierInfo.name} Plan
                </Badge>
                {subscriptionInfo.tier !== 'FREE' && subscriptionInfo.limits.mergeGroupsPerMonth !== Infinity && (
                  <Text as="span" variant="bodySm" tone="subdued">
                    {subscriptionInfo.usage.mergeGroupsCount} group merges this month
                  </Text>
                )}
                {subscriptionInfo.tier !== 'FREE' && subscriptionInfo.limits.mergeGroupsPerMonth === Infinity && (
                  <Text as="span" variant="bodySm" tone="subdued">
                    Unlimited merges
                  </Text>
                )}
              </InlineStack>
              {subscriptionInfo.tier === 'FREE' && (
                <Button onClick={() => navigate('/app/subscription')} size="slim">
                  Upgrade Plan
                </Button>
              )}
            </InlineStack>

            {subscriptionInfo.tier === 'FREE' && (
              <>
                <Divider />
                <InlineStack gap="400" blockAlign="center">
                  <div>
                    <Text as="p" variant="bodySm" fontWeight="semibold">Group Merges</Text>
                    <Text as="p" variant="headingSm">
                      {subscriptionInfo.remainingGroupMerges} / {subscriptionInfo.limits.mergeGroupsPerMonth} remaining
                    </Text>
                  </div>
                  <div>
                    <Text as="p" variant="bodySm" fontWeight="semibold">Bulk Operations</Text>
                    <Text as="p" variant="headingSm" tone="subdued">
                      Not available
                    </Text>
                  </div>
                </InlineStack>
                <Banner tone="info">
                  <Text as="p" variant="bodySm">
                    {customerCount > PRICING_TIERS.STARTER.limits.maxCustomersPerScan ? (
                      <>
                        Upgrade to Professional ($49/mo) for unlimited customers, unlimited merges, bulk operations, and advanced features
                      </>
                    ) : (
                      <>
                        Upgrade to Starter ($19/mo) for unlimited merges, bulk operations, and support for up to 5,000 customers per scan
                      </>
                    )}
                  </Text>
                </Banner>
              </>
            )}
          </BlockStack>
        </Card>

        {(scanFetcher.data?.success && !isScanning || recentlyCompletedJob) && (
          <Banner tone={hasClusters ? "success" : "info"}>
            {hasClusters ? (
              <>Scan complete! Found {pagination?.totalClusters || clusters.length} duplicate groups.</>
            ) : (
              <>Scan complete! No duplicate customers found. Your customer data looks clean! 🎉</>
            )}
          </Banner>
        )}

        {scanFetcher.data?.success === false && (
          <Banner
            tone={scanFetcher.data.limitExceeded ? "warning" : "critical"}
            action={scanFetcher.data.limitExceeded ? {
              content: 'View Plans',
              onAction: () => navigate('/app/subscription'),
            } : undefined}
          >
            {scanFetcher.data.error}
          </Banner>
        )}

        {/* Merging in Progress Indicator */}
        {isMerging && (
          <Banner tone="info">
            <BlockStack gap="200">
              <InlineStack align="space-between">
                <Text as="p" fontWeight="semibold">
                  Merging in progress...
                </Text>
                {mergeStatusFetcher.data?.job && (
                  <Text as="p" fontWeight="semibold">
                    {mergeStatusFetcher.data.job.progress}%
                  </Text>
                )}
              </InlineStack>
              {mergeStatusFetcher.data?.job ? (
                <>
                  <ProgressBar progress={mergeStatusFetcher.data.job.progress} size="medium" tone="primary" />
                  <Text as="p" variant="bodySm">
                    Processing group {mergeStatusFetcher.data.job.processedGroups + 1} of {mergeStatusFetcher.data.job.totalGroups} ({mergeStatusFetcher.data.job.totalCustomers} total customers)
                  </Text>
                </>
              ) : (
                <>
                  <ProgressBar size="small" />
                  <Text as="p" variant="bodySm">
                    Starting merge process...
                  </Text>
                </>
              )}
              <Banner tone="info">
                <Text as="p" variant="bodySm">
                  💡 This merge runs in the background on the server. Feel free to navigate away and return later - your merge will continue processing.
                </Text>
              </Banner>
            </BlockStack>
          </Banner>
        )}

        {/* Merge Results Banner */}
        {mergeStatusFetcher.data?.job?.status === 'completed' && mergeStatusFetcher.data.job.mergeDetails && (
          <Banner
            tone={mergeStatusFetcher.data.job.failedCount === 0 && mergeStatusFetcher.data.job.partialCount === 0 ? "success" : "warning"}
            onDismiss={() => {
              setMergeJobId(null);
              mergeStatusFetcher.data = undefined;
            }}
          >
            <BlockStack gap="200">
              <Text as="p" fontWeight="semibold">
                Merge Complete: {mergeStatusFetcher.data.job.customersMerged} {mergeStatusFetcher.data.job.customersMerged === 1 ? 'customer' : 'customers'} merged
              </Text>
              {mergeStatusFetcher.data.job.mergeDetails && mergeStatusFetcher.data.job.mergeDetails.length > 0 && (
                <BlockStack gap="100">
                  {mergeStatusFetcher.data.job.mergeDetails.map((detail: any, i: number) => {
                    const customerId = detail.winnerId.replace('gid://shopify/Customer/', '');
                    const customerUrl = `https://${shop}/admin/customers/${customerId}`;

                    return (
                      <Text key={i} as="p" variant="bodySm">
                        • {detail.customersMerged} {detail.customersMerged === 1 ? 'customer' : 'customers'} merged into:{' '}
                        <PolarisLink url={customerUrl} target="_blank" removeUnderline={false}>
                          {detail.winnerName} ({customerId})
                        </PolarisLink>
                      </Text>
                    );
                  })}
                </BlockStack>
              )}
              {mergeStatusFetcher.data.job.errors && mergeStatusFetcher.data.job.errors.length > 0 && (
                <BlockStack gap="100">
                  <Text as="p" variant="bodySm" fontWeight="semibold" tone="critical">
                    Errors:
                  </Text>
                  {mergeStatusFetcher.data.job.errors.slice(0, 5).map((error: string, i: number) => (
                    <Text key={i} as="p" variant="bodySm">
                      • {error}
                    </Text>
                  ))}
                  {mergeStatusFetcher.data.job.errors.length > 5 && (
                    <Text as="p" variant="bodySm" tone="subdued">
                      ... and {mergeStatusFetcher.data.job.errors.length - 5} more errors
                    </Text>
                  )}
                </BlockStack>
              )}
            </BlockStack>
          </Banner>
        )}

        {mergeFetcher.data?.success === false && !dismissMergeError && (
          <Banner
            tone={mergeFetcher.data.limitExceeded ? "warning" : "critical"}
            action={mergeFetcher.data.limitExceeded ? {
              content: 'View Plans',
              onAction: () => navigate('/app/subscription'),
            } : undefined}
            onDismiss={() => setDismissMergeError(true)}
          >
            {mergeFetcher.data.error}
          </Banner>
        )}

        {/* Show scan card when scanning or when no clusters exist */}
        {(isScanning || !hasClusters) && (
          <Card>
            <BlockStack gap="400">
              <Text as="h2" variant="headingMd">Scan for Duplicate Customers</Text>

              {isScanning && runningJob ? (
              <BlockStack gap="300">
                <InlineStack align="space-between">
                  <Text as="p" fontWeight="semibold">
                    {getStageLabel(runningJob.stage)}
                  </Text>
                  <Text as="p" fontWeight="semibold">
                    {runningJob.progress}%
                  </Text>
                </InlineStack>
                <ProgressBar progress={runningJob.progress} size="medium" tone="primary" />
                {runningJob.totalCustomers && (
                  <Text as="p" tone="subdued">
                    Scanning {runningJob.totalCustomers.toLocaleString()} customers...
                  </Text>
                )}
                {runningJob.foundClusters && runningJob.foundClusters > 0 && (
                  <Text as="p" tone="success">
                    Found {runningJob.foundClusters} duplicate groups so far
                  </Text>
                )}
                <Banner tone="info">
                  <Text as="p" variant="bodySm">
                    💡 This scan runs in the background on the server. Feel free to navigate away and return later - your scan will continue processing and results will be ready when you come back.
                  </Text>
                </Banner>
              </BlockStack>
            ) : (
              <>
                <Text as="p">
                  Scan your store to find duplicate customer records. 
                  This will detect exact matches and similar names.
                </Text>
                <Button 
                  variant="primary" 
                  onClick={handleScan}
                  loading={scanFetcher.state === "submitting"}
                  disabled={isScanning}
                >
                  {scanFetcher.state === "submitting" ? "Starting..." : "Scan for Duplicates"}
                </Button>
              </>
            )}
          </BlockStack>
        </Card>
        )}

        {hasClusters && !isScanning && (
          <>
            {/* Selection Summary and Actions */}
            {selectionStats.totalCustomers > 0 && (
              <Card>
                <BlockStack gap="300">
                  <InlineStack align="space-between" blockAlign="center">
                    <InlineStack gap="300" blockAlign="center">
                      <Text as="p" variant="headingSm">
                        Selected: {selectionStats.totalCustomers} customers from {selectionStats.totalGroups} groups
                      </Text>
                    </InlineStack>
                    <InlineStack gap="200">
                      <Button onClick={deselectAll}>
                        Clear Selection
                      </Button>
                      <Button
                        variant="primary"
                        tone="success"
                        onClick={handleMerge}
                        loading={mergeFetcher.state === "submitting"}
                      >
                        Merge Selected
                      </Button>
                    </InlineStack>
                  </InlineStack>
                </BlockStack>
              </Card>
            )}

            <Card>
              <BlockStack gap="400">
                <InlineStack align="space-between" blockAlign="center">
                  <Text as="h2" variant="headingMd">
                    Found {pagination.totalClusters} Duplicate Groups
                  </Text>
                  <InlineStack gap="200">
                    {subscriptionInfo.limits.allowBulkMerge ? (
                      <Button onClick={selectAllGroups} size="slim">
                        Select All on Page
                      </Button>
                    ) : (
                      <Button
                        onClick={() => navigate('/app/subscription')}
                        size="slim"
                        variant="plain"
                        tone="critical"
                      >
                        Unlock Bulk Merge - Upgrade
                      </Button>
                    )}
                    <Text as="p" tone="subdued">
                      Page {pagination.currentPage} of {pagination.totalPages}
                    </Text>
                  </InlineStack>
                </InlineStack>

                {/* Sort and Filter Controls */}
                <InlineStack gap="400" blockAlign="center" wrap={true}>
                  <div style={{ minWidth: '200px' }}>
                    <Select
                      label="Sort by"
                      options={[
                        { label: 'Recently Updated', value: 'recentlyUpdated' },
                        { label: 'Customer Count (High-Low)', value: 'customerCount' },
                        ...(subscriptionInfo.limits.showRiskScores ? [{ label: 'Risk Score (High-Low)', value: 'riskScore' }] : []),
                        { label: 'Name (A-Z)', value: 'nameAZ' },
                        { label: 'Name (Z-A)', value: 'nameZA' },
                      ]}
                      value={sortBy}
                      onChange={(value) => {
                        const params = new URLSearchParams(searchParams);
                        params.set('sortBy', value);
                        params.set('page', '1'); // Reset to page 1 when sorting
                        navigate(`?${params.toString()}`);
                      }}
                    />
                  </div>
                  <div style={{ minWidth: '150px' }}>
                    <Select
                      label="Groups per page"
                      options={[
                        { label: '5', value: '5' },
                        { label: '10', value: '10' },
                        { label: '25', value: '25' },
                        { label: '50', value: '50' },
                        { label: '100', value: '100' },
                      ]}
                      value={pagination.perPage.toString()}
                      onChange={(value) => {
                        const params = new URLSearchParams(searchParams);
                        params.set('perPage', value);
                        params.set('page', '1'); // Reset to page 1 when changing page size
                        navigate(`?${params.toString()}`);
                      }}
                    />
                  </div>
                  {subscriptionInfo.limits.showRiskScores && (
                    <InlineStack gap="200" blockAlign="center">
                      <Text as="span" variant="bodyMd" fontWeight="medium">Risk Level:</Text>
                      <ButtonGroup variant="segmented">
                        <Button
                          pressed={riskFilter === 'all'}
                          onClick={() => {
                            const params = new URLSearchParams(searchParams);
                            params.set('riskFilter', 'all');
                            params.set('page', '1');
                            navigate(`?${params.toString()}`);
                          }}
                        >
                          All
                        </Button>
                        <Button
                          pressed={riskFilter === 'high'}
                          onClick={() => {
                            const params = new URLSearchParams(searchParams);
                            params.set('riskFilter', 'high');
                            params.set('page', '1');
                            navigate(`?${params.toString()}`);
                          }}
                        >
                          High (90+)
                        </Button>
                        <Button
                          pressed={riskFilter === 'medium'}
                          onClick={() => {
                            const params = new URLSearchParams(searchParams);
                            params.set('riskFilter', 'medium');
                            params.set('page', '1');
                            navigate(`?${params.toString()}`);
                          }}
                        >
                          Medium (70-89)
                        </Button>
                        <Button
                          pressed={riskFilter === 'low'}
                          onClick={() => {
                            const params = new URLSearchParams(searchParams);
                            params.set('riskFilter', 'low');
                            params.set('page', '1');
                            navigate(`?${params.toString()}`);
                          }}
                        >
                          Low (&lt;70)
                        </Button>
                      </ButtonGroup>
                    </InlineStack>
                  )}
                </InlineStack>

                <Divider />

                {clusters.map((cluster) => {
                  const isExpanded = expandedClusters.has(cluster.id);
                  const isMergingThis = mergingClusterIds.has(cluster.id);
                  const firstCustomer = cluster.customers[0];
                  const firstCustomerName = firstCustomer
                    ? [firstCustomer.firstName, firstCustomer.lastName].filter(Boolean).join(' ') || '(No name)'
                    : '(No name)';

                  return (
                  <Card key={cluster.id} background="bg-surface-secondary">
                    <BlockStack gap="300">
                      <InlineStack align="space-between" blockAlign="center" wrap={false}>
                        <InlineStack gap="200" blockAlign="center">
                          <Button
                            icon={isExpanded ? ChevronUpIcon : ChevronDownIcon}
                            variant="plain"
                            onClick={() => toggleClusterExpansion(cluster.id)}
                            accessibilityLabel={isExpanded ? "Collapse group" : "Expand group"}
                            disabled={isMergingThis}
                          />
                          <Checkbox
                            label=""
                            checked={isClusterFullySelected(cluster)}
                            onChange={() => toggleCluster(cluster)}
                            disabled={isMergingThis}
                          />
                          <Text as="span" variant="headingSm" fontWeight="semibold" tone={isMergingThis ? "subdued" : undefined}>
                            {firstCustomerName}
                          </Text>
                          {isMergingThis && (
                            <Badge tone="warning">Merging...</Badge>
                          )}
                          <Badge tone="info" size="large">
                            {cluster.customers.length} customers
                          </Badge>
                          {subscriptionInfo.limits.showRiskScores && (
                            <Badge tone={cluster.riskScore >= 85 ? "success" : cluster.riskScore >= 70 ? "attention" : "warning"}>
                              Risk: {cluster.riskScore}/100
                            </Badge>
                          )}
                          {subscriptionInfo.limits.showMatchReasons && (
                            <Badge>{cluster.matchReason.replace(/_/g, ' ')}</Badge>
                          )}
                        </InlineStack>
                        <Button size="slim" onClick={() => toggleCluster(cluster)} disabled={isMergingThis}>
                          {isClusterFullySelected(cluster) ? 'Deselect All' : 'Select All'}
                        </Button>
                      </InlineStack>

                      <Collapsible
                        open={isExpanded}
                        id={`cluster-${cluster.id}`}
                        transition={{duration: '200ms', timingFunction: 'ease-in-out'}}
                      >
                      <BlockStack gap="200">
                        <Divider />
                        {cluster.customers.map((customer: any) => {
                          const isSelected = isCustomerSelected(cluster.id, customer.id);
                          const isPrimary = primaryCustomers.get(cluster.id) === customer.id;
                          const clusterHasSelections = (selectedCustomers.get(cluster.id)?.size || 0) > 0;

                          return (
                            <Card key={customer.id} padding="300" background={isPrimary && isSelected ? "bg-surface-success-subdued" : undefined}>
                              <InlineStack gap="300" blockAlign="start" wrap={false}>
                                <div style={{ paddingTop: '2px' }}>
                                  <Checkbox
                                    label=""
                                    checked={isSelected}
                                    onChange={() => toggleCustomer(cluster.id, customer.id)}
                                    disabled={isMergingThis}
                                  />
                                </div>
                                {clusterHasSelections && isSelected && (
                                  <div style={{ paddingTop: '2px' }}>
                                    <RadioButton
                                      label=""
                                      checked={isPrimary}
                                      onChange={() => setPrimaryCustomer(cluster.id, customer.id)}
                                      disabled={isMergingThis}
                                    />
                                  </div>
                                )}
                                <BlockStack gap="100">
                                  <InlineStack gap="200" blockAlign="center">
                                    <Text as="p" fontWeight="medium">
                                      {customer.firstName || '(No first name)'} {customer.lastName || '(No last name)'}
                                    </Text>
                                    {isPrimary && isSelected && (
                                      <Badge tone="success">Primary - Keep This</Badge>
                                    )}
                                  </InlineStack>
                                  <Text as="p" variant="bodySm" tone="subdued">
                                    Email: {customer.email || '(None)'}
                                  </Text>
                                  <Text as="p" variant="bodySm" tone="subdued">
                                    Phone: {customer.phone || '(None)'}
                                  </Text>
                                  <Text as="p" variant="bodySm" tone="subdued">
                                    Address: {formatAddress(customer.defaultAddress)}
                                  </Text>
                                  <Text as="p" variant="bodySm" tone="subdued">
                                    Orders: {customer.numberOfOrders}
                                  </Text>
                                </BlockStack>
                              </InlineStack>
                            </Card>
                          );
                        })}
                      </BlockStack>
                      </Collapsible>
                    </BlockStack>
                  </Card>
                  );
                })}

                {pagination.totalPages > 1 && (
                  <InlineStack align="center">
                    <Pagination
                      hasPrevious={pagination.hasPrevPage}
                      onPrevious={() => {
                        const prevPage = pagination.currentPage - 1;
                        const params = new URLSearchParams(searchParams);
                        params.set('page', prevPage.toString());
                        navigate(`?${params.toString()}`);
                      }}
                      hasNext={pagination.hasNextPage}
                      onNext={() => {
                        const nextPage = pagination.currentPage + 1;
                        const params = new URLSearchParams(searchParams);
                        params.set('page', nextPage.toString());
                        navigate(`?${params.toString()}`);
                      }}
                    />
                  </InlineStack>
                )}
              </BlockStack>
            </Card>
          </>
        )}
      </BlockStack>
    </Page>
  );
}