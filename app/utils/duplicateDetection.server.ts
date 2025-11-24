// Optimized duplicate detection for large datasets
import { distance } from 'fastest-levenshtein';
import { prisma } from '../db.server';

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

interface DuplicateCluster {
  customerIds: string[];
  matchReason: string;
  riskScore: number;
  customers: Customer[];
}

const THRESHOLDS = {
  NAME_SIMILARITY: 0.80,
  EMAIL_SIMILARITY: 0.85,
  BATCH_SIZE: 500,  // Process 500 customers at a time
};

// Normalize functions (same as before)
function normalizeEmail(email: string | null): string | null {
  if (!email) return null;
  return email.toLowerCase().trim().replace(/\+[^@]*@/, '@');
}

function normalizePhone(phone: string | null): string | null {
  if (!phone) return null;
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 10 || digits.length > 15) return null;
  return digits.slice(-10);
}

function normalizeString(str: string | null): string {
  if (!str) return '';
  return str.toLowerCase().trim().replace(/\s+/g, ' ');
}

function calculateSimilarity(str1: string | null, str2: string | null): number {
  const s1 = normalizeString(str1);
  const s2 = normalizeString(str2);
  if (!s1 || !s2) return 0;
  if (s1 === s2) return 1;
  const maxLen = Math.max(s1.length, s2.length);
  if (maxLen === 0) return 1;
  const dist = distance(s1, s2);
  return 1 - (dist / maxLen);
}

function calculateNameSimilarity(c1: Customer, c2: Customer): number {
  const name1 = `${normalizeString(c1.firstName)} ${normalizeString(c1.lastName)}`;
  const name2 = `${normalizeString(c2.firstName)} ${normalizeString(c2.lastName)}`;
  if (!name1.trim() || !name2.trim()) return 0;
  return calculateSimilarity(name1, name2);
}

// Fast exact match detection using in-memory maps
function findExactMatches(customers: Customer[]): DuplicateCluster[] {
  const clusters: DuplicateCluster[] = [];
  
  // Group by exact email
  const emailMap = new Map<string, Customer[]>();
  customers.forEach(c => {
    if (c.email) {
      const key = c.email.toLowerCase().trim();
      if (!emailMap.has(key)) emailMap.set(key, []);
      emailMap.get(key)!.push(c);
    }
  });
  
  emailMap.forEach((group) => {
    if (group.length > 1) {
      clusters.push({
        customerIds: group.map(c => c.id),
        matchReason: 'exact_email',
        riskScore: 95,
        customers: group,
      });
    }
  });
  
  // Group by normalized email (remove +tags)
  const processedIds = new Set(clusters.flatMap(c => c.customerIds));
  const normEmailMap = new Map<string, Customer[]>();
  
  customers.forEach(c => {
    if (!processedIds.has(c.id) && c.email) {
      const key = normalizeEmail(c.email);
      if (key) {
        if (!normEmailMap.has(key)) normEmailMap.set(key, []);
        normEmailMap.get(key)!.push(c);
      }
    }
  });
  
  normEmailMap.forEach((group) => {
    if (group.length > 1) {
      clusters.push({
        customerIds: group.map(c => c.id),
        matchReason: 'normalized_email',
        riskScore: 90,
        customers: group,
      });
    }
  });
  
  // Group by exact phone
  processedIds.clear();
  clusters.forEach(c => c.customerIds.forEach(id => processedIds.add(id)));
  
  const phoneMap = new Map<string, Customer[]>();
  customers.forEach(c => {
    if (!processedIds.has(c.id) && c.phone) {
      const key = normalizePhone(c.phone);
      if (key) {
        if (!phoneMap.has(key)) phoneMap.set(key, []);
        phoneMap.get(key)!.push(c);
      }
    }
  });
  
  phoneMap.forEach((group) => {
    if (group.length > 1) {
      clusters.push({
        customerIds: group.map(c => c.id),
        matchReason: 'exact_phone',
        riskScore: 85,
        customers: group,
      });
    }
  });
  
  return clusters;
}

// Fuzzy matching for remaining customers (batched)
async function findFuzzyMatches(
  customers: Customer[], 
  onProgress?: (current: number, total: number) => void
): Promise<DuplicateCluster[]> {
  const clusters: DuplicateCluster[] = [];
  const processedPairs = new Set<string>();
  
  // Process in batches to avoid memory issues
  const batchSize = THRESHOLDS.BATCH_SIZE;
  const totalComparisons = (customers.length * (customers.length - 1)) / 2;
  let completedComparisons = 0;
  
  for (let i = 0; i < customers.length; i++) {
    // Compare with remaining customers
    for (let j = i + 1; j < customers.length; j++) {
      const c1 = customers[i];
      const c2 = customers[j];
      
      const pairKey = [c1.id, c2.id].sort().join('|');
      if (processedPairs.has(pairKey)) continue;
      
      // Calculate name similarity first (cheapest check)
      const nameSim = calculateNameSimilarity(c1, c2);
      
      if (nameSim >= THRESHOLDS.NAME_SIMILARITY) {
        // Check if they have address overlap
        const zip1 = c1.defaultAddress?.zip?.trim();
        const zip2 = c2.defaultAddress?.zip?.trim();
        const city1 = normalizeString(c1.defaultAddress?.city);
        const city2 = normalizeString(c2.defaultAddress?.city);
        
        const zipMatch = zip1 && zip2 && zip1 === zip2;
        const cityMatch = city1 && city2 && city1 === city2;
        
        if (zipMatch || cityMatch) {
          let score = 75;
          const details: string[] = [`Names ${Math.round(nameSim * 100)}% similar`];
          
          if (zipMatch) {
            score += 10;
            details.push('Same ZIP');
          }
          if (cityMatch) {
            score += 5;
            details.push('Same city');
          }
          
          clusters.push({
            customerIds: [c1.id, c2.id],
            matchReason: 'fuzzy_match',
            riskScore: score,
            customers: [c1, c2],
          });
          
          processedPairs.add(pairKey);
        }
      }
      
      completedComparisons++;
      
      // Report progress every 1000 comparisons
      if (onProgress && completedComparisons % 1000 === 0) {
        onProgress(completedComparisons, totalComparisons);
      }
    }
  }
  
  return clusters;
}

// Main optimized detection function
export async function detectDuplicatesOptimized(
  customers: Customer[],
  onProgress?: (stage: string, current: number, total: number) => void
): Promise<DuplicateCluster[]> {
  console.log(`Starting optimized detection on ${customers.length} customers...`);
  
  const startTime = Date.now();
  
  // Stage 1: Fast exact matches (O(n))
  if (onProgress) onProgress('exact_matches', 0, customers.length);
  console.log('Stage 1: Finding exact matches...');
  
  const exactClusters = findExactMatches(customers);
  console.log(`Found ${exactClusters.length} exact match clusters in ${Date.now() - startTime}ms`);
  
  // Get IDs that are already clustered
  const clusteredIds = new Set(exactClusters.flatMap(c => c.customerIds));
  
  // Stage 2: Fuzzy matching on remaining customers (O(n²) but optimized)
  const remainingCustomers = customers.filter(c => !clusteredIds.has(c.id));
  console.log(`Stage 2: Fuzzy matching on ${remainingCustomers.length} remaining customers...`);
  
  if (onProgress) onProgress('fuzzy_matching', 0, remainingCustomers.length);
  
  let fuzzyClusters: DuplicateCluster[] = [];
  
  // Only do fuzzy matching if reasonable number of customers left
  if (remainingCustomers.length <= 5000) {
    fuzzyClusters = await findFuzzyMatches(remainingCustomers, (current, total) => {
      if (onProgress) onProgress('fuzzy_matching', current, total);
    });
  } else {
    console.log('Too many customers for fuzzy matching - skipping this stage');
  }
  
  console.log(`Found ${fuzzyClusters.length} fuzzy match clusters`);
  
  const allClusters = [...exactClusters, ...fuzzyClusters];
  const totalTime = Date.now() - startTime;
  
  console.log(`Detection complete: ${allClusters.length} total clusters in ${totalTime}ms`);
  
  return allClusters;
}

// Helper to pick winner
export function pickWinnerCustomer(customers: Customer[]): Customer {
  return customers.sort((a, b) => {
    if (b.numberOfOrders !== a.numberOfOrders) {
      return b.numberOfOrders - a.numberOfOrders;
    }
    if (a.updatedAt !== b.updatedAt) {
      return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
    }
    return a.id.localeCompare(b.id);
  })[0];
}

export { THRESHOLDS };