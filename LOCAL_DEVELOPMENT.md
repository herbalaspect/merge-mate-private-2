# Local Development Guide

## Quick Start

### Option 1: SQLite (Easiest for Development)

1. **Set DATABASE_URL**:
   ```bash
   # In .env file (create from .env.example)
   DATABASE_URL=file:./dev.sqlite
   ```

2. **Install dependencies**:
   ```bash
   npm install
   ```

3. **Generate Prisma client & run migrations**:
   ```bash
   npx prisma generate
   npx prisma db push  # Creates dev.sqlite file
   ```

4. **Start development server**:
   ```bash
   npm run dev
   ```

**Note**: SQLite works fine for local development but **must** be switched to PostgreSQL for production on Render.

---

### Option 2: PostgreSQL (Recommended for Production Parity)

1. **Install PostgreSQL locally**:
   - **Mac**: `brew install postgresql@16 && brew services start postgresql@16`
   - **Ubuntu**: `sudo apt install postgresql postgresql-contrib`
   - **Windows**: Download from https://www.postgresql.org/download/

2. **Create database**:
   ```bash
   createdb merge_mate
   ```

3. **Set DATABASE_URL**:
   ```bash
   # In .env file
   DATABASE_URL=postgresql://localhost:5432/merge_mate
   ```

4. **Install dependencies**:
   ```bash
   npm install
   ```

5. **Run migrations**:
   ```bash
   npx prisma migrate dev
   ```

6. **Start development server**:
   ```bash
   npm run dev
   ```

---

## Database Management

### View Database

```bash
# Open Prisma Studio (visual database browser)
npx prisma studio
```

### Reset Database

```bash
# Delete all data and reapply migrations
npx prisma migrate reset
```

### Create Migration

```bash
# After changing schema.prisma
npx prisma migrate dev --name description_of_changes
```

---

## Testing Different Plans

Use the dev helper scripts:

```bash
# Set plan to Free
npm run set-plan free

# Set plan to Starter
npm run set-plan starter

# Set plan to Professional
npm run set-plan pro

# View current plan and usage
npm run view-plan
```

---

## Switching Between SQLite and PostgreSQL

### Currently Using SQLite, Want PostgreSQL:

1. Update `prisma/schema.prisma`:
   ```prisma
   datasource db {
     provider = "postgresql"
     url      = env("DATABASE_URL")
   }
   ```

2. Update `.env`:
   ```
   DATABASE_URL=postgresql://localhost:5432/merge_mate
   ```

3. Create initial migration:
   ```bash
   npx prisma migrate dev --name init
   ```

### Currently Using PostgreSQL, Want SQLite:

1. Update `prisma/schema.prisma`:
   ```prisma
   datasource db {
     provider = "sqlite"
     url      = "file:./dev.sqlite"
   }
   ```

2. Push schema to SQLite:
   ```bash
   npx prisma db push
   ```

---

## Common Issues

### "Port 3000 already in use"

Kill the process:
```bash
lsof -ti:3000 | xargs kill -9
```

### "Can't reach database server"

**PostgreSQL**: Make sure it's running:
```bash
# Mac
brew services list

# Ubuntu
sudo systemctl status postgresql
```

**SQLite**: Check `DATABASE_URL` points to a writable location

### "Error: P1001: Can't reach database server"

Your DATABASE_URL is incorrect. Check:
- PostgreSQL is running
- Database exists
- Connection string format is correct

---

## Environment Variables

Copy `.env.example` to `.env` and fill in values:

```bash
cp .env.example .env
```

Required variables:
- `SHOPIFY_API_KEY` - From Shopify Partner Dashboard
- `SHOPIFY_API_SECRET` - From Shopify Partner Dashboard
- `SHOPIFY_APP_URL` - `http://localhost:3000` for dev
- `DATABASE_URL` - Database connection string
- `SCOPES` - Shopify API scopes (already set in example)

---

## Production Deployment

When ready to deploy to production, see `RENDER_DEPLOYMENT.md` for full instructions.

**Key differences for production**:
- Must use PostgreSQL (not SQLite)
- Environment variables set in Render dashboard
- Migrations run automatically via `npm run setup`
- App URL points to Render domain
