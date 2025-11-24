// Optimized duplicate detection for large datasets
import { distance } from 'fastest-levenshtein';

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

// Normalize functions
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

// Fuzzy matching for remaining customers - AGGRESSIVE MODE
async function findFuzzyMatches(
  customers: Customer[],
  onProgress?: (current: number, total: number) => void
): Promise<DuplicateCluster[]> {
  console.log(`=== FUZZY MATCHING START ===`);
  console.log(`Total customers to scan: ${customers.length}`);

  const clusters: DuplicateCluster[] = [];
  const processedPairs = new Set<string>();

  // Count customers with no contact info
  const noContactCount = customers.filter(c => !c.email && !c.phone).length;
  console.log(`Customers with no email/phone: ${noContactCount}`);

  // Count customers named "A"
  const aCustomers = customers.filter(c =>
    normalizeString(c.firstName) === 'a' ||
    normalizeString(c.firstName).startsWith('a ')
  );
  console.log(`Customers with first name starting with 'a': ${aCustomers.length}`);

  // Strategy 1: Group by name alone (for customers with no contact info)
  const nameOnlyMap = new Map<string, Customer[]>();

  customers.forEach(c => {
    const firstName = normalizeString(c.firstName);
    const lastName = normalizeString(c.lastName);

    if (!firstName) return; // Skip if no name at all

    // If customer has no email AND no phone, they're a candidate for name-only matching
    if (!c.email && !c.phone) {
      const nameKey = `${firstName}|${lastName}`;

      // DEBUG: Log what we're finding
      if (firstName === 'a' || firstName.startsWith('a ')) {
        console.log(`Found customer with name "${firstName} ${lastName}", email: ${c.email}, phone: ${c.phone}`);
      }

      if (!nameOnlyMap.has(nameKey)) nameOnlyMap.set(nameKey, []);
      nameOnlyMap.get(nameKey)!.push(c);
    }
  });

  // DEBUG: Log the name-only groups we found
  console.log(`Name-only groups found: ${nameOnlyMap.size}`);
  nameOnlyMap.forEach((group, key) => {
    if (group.length > 5) {
      console.log(`Large group: "${key}" has ${group.length} customers`);
    }
  });

  // Create clusters for name-only matches
  nameOnlyMap.forEach((group, nameKey) => {
    if (group.length > 1) {
      clusters.push({
        customerIds: group.map(c => c.id),
        matchReason: 'name_only_no_contact',
        riskScore: 60, // Medium risk - no contact info to verify
        customers: group,
      });

      group.forEach(c => processedPairs.add(c.id));
    }
  });

  // Strategy 2: Same full name, different/missing emails (show to user for decision)
  const nameMap = new Map<string, Customer[]>();

  customers.forEach(c => {
    if (processedPairs.has(c.id)) return; // Already clustered

    const firstName = normalizeString(c.firstName);
    const lastName = normalizeString(c.lastName);

    if (!firstName) return;

    const nameKey = `${firstName}|${lastName}`;
    if (!nameMap.has(nameKey)) nameMap.set(nameKey, []);
    nameMap.get(nameKey)!.push(c);
  });

  nameMap.forEach((group) => {
    if (group.length > 1) {
      // Check if they have different emails or phones
      const emails = new Set(group.map(c => c.email).filter(Boolean));
      const phones = new Set(group.map(c => normalizePhone(c.phone)).filter(Boolean));

      // If same name but different contact info, or some have contact and some don't
      let riskScore = 70;
      let matchReason = 'same_name_different_contact';

      if (emails.size === 0 && phones.size === 0) {
        // All have same name, none have contact info
        riskScore = 65;
        matchReason = 'same_name_no_contact';
      } else if (emails.size <= 1 && phones.size <= 1) {
        // Same name, same or no contact info
        riskScore = 80;
        matchReason = 'same_name_similar_contact';
      }

      clusters.push({
        customerIds: group.map(c => c.id),
        matchReason,
        riskScore,
        customers: group,
      });
    }
  });

  // Strategy 3: Similar names with address match (for typos, variations)
  const remainingCustomers = customers.filter(c =>
    !processedPairs.has(c.id) &&
    normalizeString(c.firstName).length >= 3
  );

  const totalComparisons = (remainingCustomers.length * (remainingCustomers.length - 1)) / 2;
  let completedComparisons = 0;

  for (let i = 0; i < remainingCustomers.length; i++) {
    for (let j = i + 1; j < remainingCustomers.length; j++) {
      const c1 = remainingCustomers[i];
      const c2 = remainingCustomers[j];

      const pairKey = [c1.id, c2.id].sort().join('|');

      const firstName1 = normalizeString(c1.firstName);
      const firstName2 = normalizeString(c2.firstName);
      const lastName1 = normalizeString(c1.lastName);
      const lastName2 = normalizeString(c2.lastName);

      // Names must be similar (not exact, for typo catching)
      const firstNameSim = calculateSimilarity(firstName1, firstName2);
      const lastNameSim = calculateSimilarity(lastName1, lastName2);

      if (firstNameSim < 0.80 || lastNameSim < 0.80) {
        completedComparisons++;
        continue;
      }

      // Check if addresses match
      const zip1 = c1.defaultAddress?.zip?.trim();
      const zip2 = c2.defaultAddress?.zip?.trim();
      const city1 = normalizeString(c1.defaultAddress?.city);
      const city2 = normalizeString(c2.defaultAddress?.city);

      const zipMatch = zip1 && zip2 && zip1 === zip2;
      const cityMatch = city1 && city2 && city1 === city2;

      if (zipMatch || cityMatch) {
        let score = 75;
        if (firstNameSim >= 0.90) score += 5;
        if (lastNameSim >= 0.90) score += 5;
        if (zipMatch) score += 5;

        clusters.push({
          customerIds: [c1.id, c2.id],
          matchReason: 'similar_name_same_address',
          riskScore: score,
          customers: [c1, c2],
        });
      }

      completedComparisons++;
      if (onProgress && completedComparisons % 100 === 0) {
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

  if (onProgress) onProgress('exact_matches', 0, customers.length);
  console.log('Stage 1: Finding exact matches...');

  const exactClusters = findExactMatches(customers);
  console.log(`Found ${exactClusters.length} exact match clusters in ${Date.now() - startTime}ms`);

  const clusteredIds = new Set(exactClusters.flatMap(c => c.customerIds));
  const remainingCustomers = customers.filter(c => !clusteredIds.has(c.id));

  console.log(`Stage 2: Fuzzy matching on ${remainingCustomers.length} remaining customers...`);

  if (onProgress) onProgress('fuzzy_matching', 0, remainingCustomers.length);

  let fuzzyClusters: DuplicateCluster[] = [];

  if (remainingCustomers.length <= 50000) {
    fuzzyClusters = await findFuzzyMatches(remainingCustomers, (current, total) => {
      if (onProgress) onProgress('fuzzy_matching', current, total);
    });
  } else {
    console.log('Too many customers for fuzzy matching - skipping');
  }

  console.log(`Found ${fuzzyClusters.length} fuzzy match clusters`);

  const allClusters = [...exactClusters, ...fuzzyClusters];
  console.log(`Detection complete: ${allClusters.length} total clusters in ${Date.now() - startTime}ms`);

  return allClusters;
}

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
