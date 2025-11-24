# GDPR Webhooks Setup Guide

## Overview

Shopify requires all apps to implement three mandatory GDPR webhooks for App Store approval:

1. **customers/data_request** - Respond to customer data requests
2. **customers/redact** - Delete specific customer data
3. **shop/redact** - Delete all shop data after uninstall

## Implementation Status

✅ **Webhook handlers are implemented** in the following files:
- `app/routes/webhooks.customers.data_request.tsx`
- `app/routes/webhooks.customers.redact.tsx`
- `app/routes/webhooks.shop.redact.tsx`

## How to Configure GDPR Webhooks

GDPR webhooks **cannot** be registered via `shopify.app.toml` during development. They must be configured in the Shopify Partner Dashboard.

### Step 1: Access Partner Dashboard

1. Go to [Shopify Partners Dashboard](https://partners.shopify.com/)
2. Select your app
3. Navigate to **App Setup**

### Step 2: Configure GDPR Webhooks

In the **GDPR webhooks** section, add the following endpoints:

#### Customer Data Request
- **URL**: `https://your-domain.com/webhooks/customers/data_request`
- **Purpose**: Respond to customer data access requests

#### Customer Redact
- **URL**: `https://your-domain.com/webhooks/customers/redact`
- **Purpose**: Delete specific customer data when requested

#### Shop Redact
- **URL**: `https://your-domain.com/webhooks/shop/redact`
- **Purpose**: Delete all shop data 48 hours after uninstall

### Step 3: Testing GDPR Webhooks

You can test GDPR webhooks using the Shopify CLI:

```bash
# Test customer data request
shopify webhook trigger --topic customers/data_request

# Test customer redact
shopify webhook trigger --topic customers/redact

# Test shop redact
shopify webhook trigger --topic shop/redact
```

## What Our Handlers Do

### customers/data_request
- **Action**: Returns information about what data we store
- **Data Stored**: Only temporary duplicate detection results and merge logs with customer IDs (no PII)
- **Response**: Acknowledges the request (we don't permanently store PII)

### customers/redact
- **Action**: Removes customer from duplicate clusters
- **Process**:
  1. Finds all duplicate clusters containing the customer
  2. Removes customer from clusters
  3. Deletes clusters with fewer than 2 customers
  4. Clears cached customer details

### shop/redact
- **Action**: Complete data deletion for the shop
- **Deletes**:
  - All sessions and access tokens
  - All duplicate clusters
  - All merge logs
  - All app settings
  - All scan jobs
  - All merge jobs
  - All subscription data
  - All usage tracking data

## Production Deployment

When deploying to production:

1. Deploy your app: `npm run deploy`
2. The app URL will be generated
3. Go to Partner Dashboard and add GDPR webhook URLs with your production domain
4. Test the webhooks using the CLI or trigger them manually
5. Submit for App Store review

## App Store Review Checklist

- ✅ GDPR webhook endpoints configured in Partner Dashboard
- ✅ Webhook handlers implemented and tested
- ✅ app/uninstalled webhook deletes all data
- ✅ Privacy Policy describes data handling
- ✅ Terms of Service in place

## Important Notes

- **Development**: GDPR webhooks won't be called during local development unless manually triggered
- **Staging**: Set up GDPR webhooks in Partner Dashboard for staging environment
- **Production**: Must be configured before App Store submission
- **Response Time**: GDPR webhooks must respond within 5 seconds
- **Status Code**: Always return 200 OK to acknowledge receipt

## Data Privacy Summary

For App Store reviewers and merchants:

**What we store:**
- Authentication tokens (required for API access)
- Temporary duplicate detection results (auto-deleted after 1 hour)
- Merge history with customer IDs only (for audit, no PII)
- Usage statistics (scan/merge counts)

**What we DON'T store:**
- Customer names, emails, or phone numbers permanently
- Customer addresses or payment information
- Any customer PII beyond what's needed for active scans

**On uninstall:**
- All data is automatically deleted via `app/uninstalled` webhook
- Second cleanup happens 48 hours later via `shop/redact` webhook
- Zero data retention after uninstall

This approach ensures full GDPR compliance and gives merchants complete control over their data.
