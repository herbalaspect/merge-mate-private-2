import { Page, Card, BlockStack, Text, InlineStack, Link, Divider } from "@shopify/polaris";
import { useNavigate } from "react-router";

export default function SupportPage() {
  const navigate = useNavigate();

  return (
    <Page
      title="Support"
      subtitle="Get help and access important information"
      backAction={{ content: 'Dashboard', onAction: () => navigate('/app') }}
    >
      <BlockStack gap="600">
        {/* Contact Information */}
        <Card>
          <BlockStack gap="400">
            <Text as="h2" variant="headingMd">
              Contact Us
            </Text>
            <Divider />
            <BlockStack gap="300">
              <InlineStack gap="200" blockAlign="center">
                <Text as="span" variant="bodyMd" fontWeight="semibold">
                  Email:
                </Text>
                <Link url="mailto:support@mergemate.app" external>
                  support@mergemate.app
                </Link>
              </InlineStack>
              <Text as="p" variant="bodySm" tone="subdued">
                We typically respond within 24 hours during business days.
              </Text>
            </BlockStack>
          </BlockStack>
        </Card>

        {/* Documentation & Resources */}
        <Card>
          <BlockStack gap="400">
            <Text as="h2" variant="headingMd">
              Documentation & Resources
            </Text>
            <Divider />
            <BlockStack gap="300">
              <div>
                <Text as="p" variant="bodyMd" fontWeight="semibold">
                  Getting Started
                </Text>
                <Text as="p" variant="bodySm" tone="subdued">
                  New to Merge Mate? Check out our quick start guide to learn how to scan for duplicates and merge customer records safely.
                </Text>
              </div>
              <div>
                <Text as="p" variant="bodyMd" fontWeight="semibold">
                  Best Practices
                </Text>
                <Text as="p" variant="bodySm" tone="subdued">
                  Learn how to effectively manage duplicate customers, interpret risk scores, and avoid common pitfalls when merging records.
                </Text>
              </div>
            </BlockStack>
          </BlockStack>
        </Card>

        {/* Legal & Privacy */}
        <Card>
          <BlockStack gap="400">
            <Text as="h2" variant="headingMd">
              Legal & Privacy
            </Text>
            <Divider />
            <BlockStack gap="300">
              <InlineStack gap="200" blockAlign="center">
                <Text as="span" variant="bodyMd">
                  <Link url="https://mergemate.app/terms" external>
                    Terms of Service
                  </Link>
                </Text>
                <Text as="span" variant="bodySm" tone="subdued">
                  •
                </Text>
                <Text as="span" variant="bodyMd">
                  <Link url="https://mergemate.app/privacy" external>
                    Privacy Policy
                  </Link>
                </Text>
              </InlineStack>
              <Text as="p" variant="bodySm" tone="subdued">
                Your privacy and data security are our top priorities. Merge Mate does not permanently store customer personal information. All customer data is fetched directly from your Shopify store when needed and is automatically cleared after one hour.
              </Text>
            </BlockStack>
          </BlockStack>
        </Card>

        {/* Data & Security */}
        <Card>
          <BlockStack gap="400">
            <Text as="h2" variant="headingMd">
              Data & Security
            </Text>
            <Divider />
            <BlockStack gap="300">
              <div>
                <Text as="p" variant="bodyMd" fontWeight="semibold">
                  What data does Merge Mate store?
                </Text>
                <Text as="p" variant="bodySm" tone="subdued">
                  Merge Mate stores only what's necessary for the app to function:
                </Text>
                <ul style={{ marginLeft: '20px', marginTop: '8px' }}>
                  <li>
                    <Text as="span" variant="bodySm" tone="subdued">
                      Authentication tokens (required to access your store)
                    </Text>
                  </li>
                  <li>
                    <Text as="span" variant="bodySm" tone="subdued">
                      Temporary duplicate detection results (automatically deleted after 1 hour)
                    </Text>
                  </li>
                  <li>
                    <Text as="span" variant="bodySm" tone="subdued">
                      Merge history with customer IDs (for audit purposes, no PII)
                    </Text>
                  </li>
                  <li>
                    <Text as="span" variant="bodySm" tone="subdued">
                      Usage statistics (number of scans and merges per month)
                    </Text>
                  </li>
                </ul>
              </div>
              <div>
                <Text as="p" variant="bodyMd" fontWeight="semibold">
                  What happens when I uninstall?
                </Text>
                <Text as="p" variant="bodySm" tone="subdued">
                  All your data is automatically deleted when you uninstall the app, including authentication tokens, scan results, and usage statistics. This ensures complete data removal and GDPR compliance.
                </Text>
              </div>
            </BlockStack>
          </BlockStack>
        </Card>

        {/* FAQ */}
        <Card>
          <BlockStack gap="400">
            <Text as="h2" variant="headingMd">
              Frequently Asked Questions
            </Text>
            <Divider />
            <BlockStack gap="300">
              <div>
                <Text as="p" variant="bodyMd" fontWeight="semibold">
                  Can I undo a merge?
                </Text>
                <Text as="p" variant="bodySm" tone="subdued">
                  Once customers are merged in Shopify, the operation cannot be automatically undone. We recommend carefully reviewing the duplicate groups and selecting the correct primary customer before merging.
                </Text>
              </div>
              <div>
                <Text as="p" variant="bodyMd" fontWeight="semibold">
                  How does duplicate detection work?
                </Text>
                <Text as="p" variant="bodySm" tone="subdued">
                  Merge Mate uses multiple matching algorithms to find duplicates based on email addresses, phone numbers, and names. Each potential duplicate is assigned a risk score to help you make informed decisions.
                </Text>
              </div>
              <div>
                <Text as="p" variant="bodyMd" fontWeight="semibold">
                  What are the plan limits?
                </Text>
                <Text as="p" variant="bodySm" tone="subdued">
                  Free plan: 10 group merges per month. Starter plan: Unlimited merges, up to 5,000 customers per scan. Professional plan: Unlimited everything. Visit the Subscription page for details.
                </Text>
              </div>
            </BlockStack>
          </BlockStack>
        </Card>
      </BlockStack>
    </Page>
  );
}
