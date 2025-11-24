# Render Production Deployment Guide

This guide walks you through deploying Merge Mate to Render for production.

## Prerequisites

- [ ] Render account (free tier works)
- [ ] GitHub repository with your code
- [ ] Shopify Partner account
- [ ] Domain name (optional, Render provides free subdomain)

---

## Step 1: Switch from SQLite to PostgreSQL

SQLite doesn't work in production cloud environments. We need PostgreSQL.

### 1.1 Update Prisma Schema

Edit `prisma/schema.prisma`:

```prisma
datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
}
```

**Before:**
```prisma
datasource db {
  provider = "sqlite"
  url      = "file:dev.sqlite"
}
```

### 1.2 Create Initial Migration

Since you've been using SQLite in dev, create a baseline migration:

```bash
# Create migrations folder with current schema
npx prisma migrate dev --name init
```

This creates a migration file representing your current database structure.

---

## Step 2: Set Up Render

### 2.1 Create PostgreSQL Database

1. Go to [Render Dashboard](https://dashboard.render.com/)
2. Click **New +** → **PostgreSQL**
3. Configure:
   - **Name**: `merge-mate-db`
   - **Database**: `merge_mate`
   - **User**: `merge_mate_user`
   - **Region**: Choose closest to your users
   - **Plan**: Free (or paid for production)
4. Click **Create Database**
5. **IMPORTANT**: Copy the **Internal Database URL** (starts with `postgresql://`)

### 2.2 Create Web Service

1. Click **New +** → **Web Service**
2. Connect your GitHub repository
3. Configure:

**Basic Settings:**
- **Name**: `merge-mate`
- **Region**: Same as database
- **Branch**: `main` (or your production branch)
- **Root Directory**: Leave blank
- **Runtime**: `Node`
- **Build Command**: `npm install && npm run setup && npm run build`
- **Start Command**: `npm run start`

**Advanced Settings:**
- **Plan**: Starter ($7/month minimum for production apps)
- **Node Version**: `20.19` (matches package.json)

---

## Step 3: Configure Environment Variables

In Render's Web Service dashboard, go to **Environment** and add:

### Required Variables:

```bash
# Database
DATABASE_URL=<paste Internal Database URL from Step 2.1>

# Shopify App Credentials (from Partner Dashboard)
SHOPIFY_API_KEY=<your-app-api-key>
SHOPIFY_API_SECRET=<your-app-secret>

# Shopify App URL (will be Render URL)
SHOPIFY_APP_URL=https://merge-mate.onrender.com

# Scopes (from shopify.app.toml)
SCOPES=write_products,read_customers,write_customers,read_customer_merge,write_customer_merge

# Node Environment
NODE_ENV=production
```

### How to Get Shopify Credentials:

1. Go to [Shopify Partners Dashboard](https://partners.shopify.com/)
2. Select your app
3. Go to **App Setup** → **Client credentials**
4. Copy:
   - **Client ID** = `SHOPIFY_API_KEY`
   - **Client secret** = `SHOPIFY_API_SECRET`

---

## Step 4: Update Shopify App Configuration

### 4.1 Update App URLs in Partner Dashboard

1. Go to [Shopify Partners Dashboard](https://partners.shopify.com/)
2. Select your app
3. Go to **App Setup** → **URLs**
4. Update:
   - **App URL**: `https://merge-mate.onrender.com`
   - **Allowed redirection URL(s)**: `https://merge-mate.onrender.com/auth/callback`

### 4.2 Configure GDPR Webhooks

In **App Setup** → **GDPR webhooks**, add:

```
Customer data request: https://merge-mate.onrender.com/webhooks/customers/data_request
Customer redact: https://merge-mate.onrender.com/webhooks/customers/redact
Shop redact: https://merge-mate.onrender.com/webhooks/shop/redact
```

**Note**: The webhook handlers are already implemented in:
- `app/routes/webhooks.customers.data_request.tsx`
- `app/routes/webhooks.customers.redact.tsx`
- `app/routes/webhooks.shop.redact.tsx`

See `GDPR_WEBHOOKS_SETUP.md` for details.

---

## Step 5: Deploy

### 5.1 Initial Deployment

1. Click **Manual Deploy** in Render dashboard (or push to your branch)
2. Watch the build logs
3. Wait for deployment to complete (usually 3-5 minutes)

### 5.2 Verify Deployment

Check these URLs in your browser:

- **App URL**: `https://merge-mate.onrender.com` (should redirect to Shopify OAuth)
- **Health Check**: Render automatically monitors your app

### 5.3 Run Database Migrations

Migrations run automatically during build via `npm run setup`, but you can manually run them:

```bash
# In Render Shell (Dashboard → Shell tab)
npx prisma migrate deploy
```

---

## Step 6: Set Up Billing Plans

### 6.1 Create Shopify Billing Plans

1. Go to Partner Dashboard → Your App → **App Setup** → **Billing**
2. Create recurring charges:

**Starter Plan:**
- Name: `Merge Mate - Starter`
- Price: $19.00 USD
- Interval: Every 30 days

**Professional Plan:**
- Name: `Merge Mate - Professional`
- Price: $49.00 USD
- Interval: Every 30 days

### 6.2 Verify Plan Names Match Code

Check `app/config/pricing.ts`:
```typescript
STARTER: {
  planName: 'Merge Mate - Starter',  // Must match exactly
  price: 19,
}
PRO: {
  planName: 'Merge Mate - Professional',  // Must match exactly
  price: 49,
}
```

---

## Step 7: Test Production App

### 7.1 Install App on Test Store

1. In Partner Dashboard, go to **Test on development store**
2. Select a store and click **Test app**
3. Complete OAuth installation
4. Verify all features work:
   - ✅ Scan for duplicates
   - ✅ Merge customers
   - ✅ Subscription page
   - ✅ Upgrade/downgrade plans
   - ✅ Support page

### 7.2 Test Webhooks

```bash
# Test app/uninstalled webhook
shopify webhook trigger --topic app/uninstalled

# Verify data deletion in database
```

---

## Step 8: Production Checklist

Before going live:

### App Configuration
- [ ] All environment variables set correctly in Render
- [ ] Database migrations applied successfully
- [ ] Shopify app URLs point to Render production URL
- [ ] GDPR webhooks configured in Partner Dashboard
- [ ] Billing plans created and names match code

### Testing
- [ ] Install app on test store successfully
- [ ] Scan for duplicates works
- [ ] Merge customers works
- [ ] Subscription upgrades/downgrades work
- [ ] Free plan limits enforced correctly
- [ ] Customer count limits enforced correctly
- [ ] App uninstall deletes all data
- [ ] Support page displays correctly

### Legal & Privacy
- [ ] Terms of Service created and live at `https://mergemate.app/terms`
- [ ] Privacy Policy created and live at `https://mergemate.app/privacy`
- [ ] Support email set up (support@mergemate.app)
- [ ] Update support page with real URLs (app/routes/app.support.tsx)

### App Store Submission
- [ ] App listing completed in Partner Dashboard
- [ ] Screenshots uploaded (5-7 high-quality screenshots)
- [ ] App description written (highlights features and benefits)
- [ ] Pricing information clear
- [ ] Demo video (optional but recommended)
- [ ] Category selected
- [ ] App tested thoroughly

---

## Step 9: Monitoring & Maintenance

### 9.1 Set Up Error Monitoring (Optional but Recommended)

Consider adding [Sentry](https://sentry.io/) for error tracking:

```bash
npm install @sentry/node @sentry/react
```

### 9.2 Monitor Render Logs

- Go to Render Dashboard → Logs
- Monitor for errors, warnings
- Set up log alerts for critical errors

### 9.3 Database Backups

Render automatically backs up PostgreSQL databases, but verify:
- Go to Database → Backups tab
- Enable automatic backups if not already enabled

---

## Step 10: Custom Domain (Optional)

### 10.1 Add Custom Domain in Render

1. Go to Web Service → Settings → Custom Domains
2. Add your domain: `app.mergemate.com`
3. Follow DNS instructions provided by Render

### 10.2 Update Shopify App URLs

After custom domain is active:
1. Update all URLs in Shopify Partner Dashboard
2. Update `SHOPIFY_APP_URL` in Render environment variables
3. Redeploy

---

## Troubleshooting

### Build Fails

**Error: "Module not found"**
- Check `package.json` dependencies
- Ensure `npm install` runs before build

**Error: "Prisma Client not generated"**
- Verify `npm run setup` runs in build command
- Check DATABASE_URL is set correctly

### App Won't Install

**Error: "Invalid OAuth redirect"**
- Verify redirect URLs in Shopify Partner Dashboard
- Check SHOPIFY_APP_URL matches actual Render URL

### Database Connection Fails

**Error: "Can't reach database server"**
- Use **Internal Database URL** (not External)
- Verify DATABASE_URL format: `postgresql://user:pass@host/db`
- Check database and web service are in same region

### Webhooks Not Firing

- Verify webhook URLs in Partner Dashboard
- Check webhook handlers exist at correct routes
- Monitor Render logs for incoming webhook requests

---

## Cost Estimate

### Render Costs (Monthly)

- **Web Service**: $7/month (Starter plan minimum)
- **PostgreSQL**: Free tier (or $7/month for paid tier)
- **Total**: ~$7-14/month

### Scaling

As your app grows:
- Upgrade to Render Pro ($25/month) for better performance
- Upgrade database for more storage/connections
- Consider CDN for static assets

---

## Support & Resources

- **Render Docs**: https://render.com/docs
- **Shopify App Docs**: https://shopify.dev/docs/apps
- **Prisma Docs**: https://www.prisma.io/docs
- **React Router Docs**: https://reactrouter.com/

---

## Quick Reference

### Environment Variables Summary

```bash
DATABASE_URL=postgresql://...
SHOPIFY_API_KEY=your_client_id
SHOPIFY_API_SECRET=your_client_secret
SHOPIFY_APP_URL=https://merge-mate.onrender.com
SCOPES=write_products,read_customers,write_customers,read_customer_merge,write_customer_merge
NODE_ENV=production
```

### Useful Render Commands

```bash
# View logs
# (Dashboard → Logs)

# Run migrations
# (Dashboard → Shell → npx prisma migrate deploy)

# Restart service
# (Dashboard → Manual Deploy → Clear build cache & deploy)
```

### Useful Shopify CLI Commands

```bash
# Trigger webhooks for testing
shopify webhook trigger --topic app/uninstalled
shopify webhook trigger --topic customers/data_request

# Deploy app
shopify app deploy
```

---

## Next Steps After Deployment

1. **Monitor for 24-48 hours** - Watch logs, check for errors
2. **Test thoroughly** - Install on multiple test stores
3. **Gather feedback** - Share with beta users
4. **Submit to App Store** - Once confident everything works
5. **Set up support** - Monitor support@mergemate.app
6. **Marketing** - Prepare app store listing, screenshots, description

Good luck with your launch! 🚀
