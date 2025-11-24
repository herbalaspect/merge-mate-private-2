# Shopify App Store Setup Guide

This guide will help you prepare Merge Mate for submission to the Shopify App Store with a 4-tier pricing model.

## 🎯 Pricing Tiers

### Free Tier - "Try Before You Buy"
- **Price**: $0/month
- **Limits**:
  - 1 scan per month
  - Up to 10 customer merges per month
  - Max 500 customers per scan
- **Use Case**: Let users prove value on small dataset

### Starter - "For Growing Stores"
- **Price**: $19/month
- **Limits**:
  - Unlimited scans
  - Up to 100 customer merges per month
- **Use Case**: Affordable entry point that covers your costs

### Professional - "Most Popular" ⭐
- **Price**: $49/month
- **Limits**:
  - Unlimited scans
  - Unlimited merges
- **Features**: Fuzzy matching, batch operations, priority support
- **Use Case**: Target 70% of customers here - this is where you make profit

### Enterprise - "Premium & Agency"
- **Price**: $149/month
- **Limits**: Unlimited everything
- **Features**: AI-powered detection, API access, white-label, dedicated support
- **Use Case**: High-touch, custom solutions for agencies

## 🛠️ Setup Steps

### 1. Database Migration

Run the following command to create the subscription and usage tracking tables:

```bash
npx prisma db push
```

This will create:
- `Subscription` table - tracks current plan for each shop
- `UsageTracking` table - tracks monthly scan/merge usage

### 2. Configure Shopify Billing Plans

1. Go to your [Shopify Partners Dashboard](https://partners.shopify.com/)
2. Select your app
3. Navigate to **App Setup > Billing**
4. Create the following recurring charges:

**Starter Plan:**
- Name: "Merge Mate - Starter"
- Price: $19.00 USD
- Interval: Every 30 days

**Professional Plan:**
- Name: "Merge Mate - Professional"
- Price: $49.00 USD
- Interval: Every 30 days

**Enterprise Plan:**
- Name: "Merge Mate - Enterprise"
- Price: $149.00 USD
- Interval: Every 30 days

### 3. Test Billing in Development

Set your environment to test mode:

```bash
# In your .env file or environment variables
NODE_ENV=development
```

This will create test charges that won't actually bill merchants during development.

### 4. Features Implemented

✅ **Billing System**
- `/app/config/pricing.ts` - Pricing tier configuration
- `/app/utils/billing.server.ts` - Billing utilities and usage tracking
- `/app/routes/app.pricing.tsx` - Pricing page for users

✅ **Usage Limits**
- Scans checked before execution (`/app/routes/api.scan.ts`)
- Merges checked before execution (`/app/routes/api.merge.ts`)
- Usage automatically tracked after completion

✅ **Upgrade Prompts**
- Banner on main page showing current plan (Free tier only)
- Upgrade prompts when limits are exceeded
- "View Plans" button in error messages

✅ **Admin UI**
- Current plan display
- Usage statistics (scans/merges this month)
- Pricing page with all tiers
- Subscribe/cancel actions

## 📝 App Store Listing Requirements

### App Name
**Merge Mate** - Customer Duplicate Merger

### Tagline (60 characters max)
Automatically find and merge duplicate customers

### App Description

#### Short Description (120 characters)
Find and merge duplicate customer profiles automatically. Clean your customer data with AI-powered duplicate detection.

#### Full Description

**Merge Mate** helps Shopify merchants maintain clean customer data by automatically detecting and merging duplicate customer profiles.

**🔍 Smart Duplicate Detection**
- Exact matching on email, phone, and name
- Fuzzy matching for typos and variations
- Phonetic search for name variations
- Risk scoring to prioritize high-confidence matches

**⚡ Powerful Merging**
- Select primary customer to keep
- Batch merge multiple groups at once
- Background processing for large datasets
- Detailed merge reports

**💼 Built for Businesses**
- Filter by risk level (high/medium/low)
- Sort by customer count, risk score, or name
- Pagination with customizable page size
- Export merge history

**🎯 Use Cases**
- Clean up after importing customers
- Merge duplicate accounts from multiple sources
- Maintain data quality over time
- Improve customer analytics accuracy

**⭐ Why Choose Merge Mate?**
- Easy to use - no technical skills required
- Safe - you control which customers to merge
- Fast - background processing handles large datasets
- Reliable - built on Shopify's official APIs

### Key Features (5-10)
1. Automatic duplicate customer detection
2. AI-powered fuzzy matching
3. Batch merge operations
4. Risk-based prioritization
5. Background processing
6. Detailed merge reports
7. Safe - you control what gets merged
8. No customer data stored

### Screenshots Required

You'll need 5-10 high-quality screenshots (1920x1080px minimum):

1. **Main Dashboard** - Show the duplicate groups list
2. **Duplicate Group Expanded** - Show customer details in a group
3. **Batch Selection** - Show multiple groups selected for merge
4. **Merge in Progress** - Show the progress indicator
5. **Scan Results** - Show scan completion banner
6. **Pricing Page** - Show the pricing tiers
7. **Merge Complete** - Show successful merge results
8. **Risk Filtering** - Show the risk level filters

### Categories
- Customer Service
- Productivity
- Reports

### Target Audience
- Small to medium-sized e-commerce stores
- Stores that import customers from multiple sources
- Stores migrating from other platforms
- Agencies managing multiple Shopify stores

## 🔒 Privacy & Security

### Data Handling
- No customer data is stored permanently
- All data is processed in memory
- Scans are deleted after 1 hour
- Merge logs retained for audit purposes
- All communication via Shopify's secure APIs

### GDPR Compliance
- App processes but doesn't store customer PII
- Merchants control all merge decisions
- Merge history for compliance tracking
- Easy to export merge reports

## 🚀 Pre-Launch Checklist

### Testing
- [ ] Test all 4 pricing tiers
- [ ] Test upgrade flow
- [ ] Test downgrade flow
- [ ] Test usage limits (scan and merge)
- [ ] Test with large datasets (1000+ customers)
- [ ] Test error handling
- [ ] Test on mobile devices

### Documentation
- [ ] Update README with installation instructions
- [ ] Create user documentation
- [ ] Create video tutorial (optional but recommended)
- [ ] Prepare support email/system

### Legal
- [ ] Create Privacy Policy
- [ ] Create Terms of Service
- [ ] Add support contact information
- [ ] Set up support ticketing system

### Shopify Partners
- [ ] Complete app listing
- [ ] Upload screenshots
- [ ] Set up billing plans
- [ ] Configure webhooks for billing
- [ ] Test in development store
- [ ] Submit for review

## 📞 Support Setup

Set up support channels:
- **Email**: support@your-domain.com
- **Documentation**: Link to user guide
- **Video Tutorials**: YouTube or Loom
- **FAQ**: Common questions and answers

## 🎓 Resources

- [Shopify App Store Requirements](https://shopify.dev/docs/apps/launch/app-store-review-requirements)
- [Shopify Billing API](https://shopify.dev/docs/apps/billing)
- [App Store Optimization](https://shopify.dev/docs/apps/launch/marketing)

## 🆘 Troubleshooting

### Billing Not Working
- Check that plans are created in Partners Dashboard
- Verify plan names match exactly in code
- Ensure `shopify.billing` is configured in `shopify.app.toml`

### Usage Limits Not Enforced
- Run database migration: `npx prisma db push`
- Check that usage tracking is being incremented
- Verify subscription info is loaded in routes

### Can't Test Billing
- Make sure `NODE_ENV=development` for test charges
- Use a development store, not a real store
- Check Shopify Partners Dashboard for billing logs

---

## Next Steps

1. ✅ Run database migration
2. ✅ Configure billing plans in Partners Dashboard
3. ✅ Test all features end-to-end
4. ✅ Take screenshots
5. ✅ Write app listing copy
6. ✅ Submit to Shopify App Store

Good luck with your app launch! 🚀
