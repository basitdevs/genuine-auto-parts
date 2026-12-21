# Genuine Auto & Truck Parts

Online store for genuine OEM used auto and truck parts, built with **Next.js 16** and **Supabase**.

Customers can search parts by year, make, model, VIN or OEM part number, browse the vehicles being dismantled, send part requests, and manage an account and cart. Staff manage products and leads from an admin panel. Products are imported from eBay CSV exports.

> Architecture, design system and roadmap are in [PLAN.md](PLAN.md).

---

## Contents

- [Features](#features)
- [Tech stack](#tech-stack)
- [Quick start](#quick-start)
- [Environment variables](#environment-variables)
- [Database setup](#database-setup)
- [Importing products from eBay](#importing-products-from-ebay)
- [Admin panel](#admin-panel)
- [Customer accounts and email](#customer-accounts-and-email)
- [Scripts](#scripts)
- [Testing](#testing)
- [Project structure](#project-structure)
- [Before launch checklist](#before-launch-checklist)

---

## Features

| Area | What's included |
| --- | --- |
| **Catalog** | `/parts` search with Year → Make → Model → Part filters, condition and price filters, OEM part-number search, VIN decode |
| **Vehicles** | `/vehicles` lists donor vehicles being dismantled, each linked to its parts |
| **Forms** | Contact, part request, sell your car, returns (with spam rate limiting) |
| **Accounts** | Sign up, sign in, password reset, profile (Supabase Auth) |
| **Cart** | Cookie-based cart. "Send order request" creates a lead until Stripe checkout is added |
| **Admin** | `/admin`: manage products, vehicles, leads, orders, customers, imports and settings, with admin and staff roles |
| **SEO** | Sitemap, robots.txt, Open Graph images, structured data |

## Tech stack

- **Framework:** Next.js 16 (App Router) + React 19 + TypeScript
- **Database & auth:** Supabase (Postgres, Auth, Row Level Security)
- **Styling:** Tailwind CSS v4 with shadcn/ui conventions
- **Forms:** React Hook Form + Zod
- **Email:** Resend
- **Tests:** Playwright

---

## Quick start

You need **Node.js 20.9+** and a free [Supabase](https://supabase.com) project.

```bash
# 1. Install dependencies
npm install

# 2. Create your local env file, then fill it in (see the next section)
cp .env.example .env.local

# 3. Create the database tables (see "Database setup")
npm run db:apply

# 4. Optional: load demo products
#    Paste supabase/seed.sql into Supabase → SQL Editor → Run

# 5. Start the dev server
npm run dev
```

Open <http://localhost:3000>.

> **Tip:** Without Supabase keys the site still starts and shows empty lists.

---

## Environment variables

Put these in `.env.local`. **Never commit that file.** [.env.example](.env.example) lists them all with comments.

| Variable | Required | Where to get it |
| --- | :---: | --- |
| `NEXT_PUBLIC_SITE_URL` | ✅ | `http://localhost:3000` locally, your custom domain in production (not the Netlify subdomain). Used for every canonical/absolute URL and auth email link. Redeploy after changing it |
| `NEXT_PUBLIC_SUPABASE_URL` | ✅ | Supabase → Project Settings → API |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | ✅ | Supabase → Project Settings → API (publishable / anon key) |
| `SUPABASE_SERVICE_ROLE_KEY` | ✅ | Supabase → Project Settings → API (secret key, **server only**) |
| `REVALIDATE_SECRET` | ✅ | Any long random string |
| `FORM_RATE_LIMIT_SALT` | ✅ | Any long random string |
| `SUPABASE_DB_URL` | For `db:apply` | Supabase → Connect → Session pooler |
| `RESEND_API_KEY` | For emails | [resend.com](https://resend.com) → API Keys |
| `LEADS_NOTIFY_EMAIL` | For emails | Staff email(s) that receive leads, comma-separated |
| `RESEND_FROM` | For emails | Sender on a domain verified in Resend |

Make a random string with:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

---

## Database setup

Do this **once** per Supabase project. Pick one option:

**Option A: SQL Editor (no setup needed)**
Open Supabase → **SQL Editor**, paste the contents of [supabase/setup.sql](supabase/setup.sql) and click **Run**.

**Option B: from your terminal**
Add `SUPABASE_DB_URL` to `.env.local`, then run:

```bash
npm run db:apply
```

**Updating an existing database?** Run only the files in [supabase/migrations/](supabase/migrations/) that you haven't applied yet, oldest first. `supabase/pending-*.sql` are the same files, ready to paste.

**Demo data:**

- [supabase/seed.sql](supabase/seed.sql): 12 real listings and 3 demo vehicles (paste into SQL Editor)
- `npm run db:demo-vehicles`: only the 3 demo vehicles (`npm run db:demo-vehicles -- --remove` deletes them)

---

## Importing products from eBay

1. Export your active listings from eBay Seller Hub as CSV.
2. Put the file in `data/imports/`. Git ignores this folder, so the business data stays private.
3. Run a **dry run** first. It changes nothing and prints a report:

   ```bash
   npm run import:ebay -- data/imports/your-file.csv
   ```

4. If the report looks right, **write it to the database**:

   ```bash
   npm run import:ebay -- data/imports/your-file.csv --commit
   ```

5. For later imports, also mark parts that are no longer listed as sold:

   ```bash
   npm run import:ebay -- data/imports/your-file.csv --commit --mark-missing-sold
   ```

After a commit, the importer refreshes catalog counts and tells the live site to update (when `REVALIDATE_SECRET` and `NEXT_PUBLIC_SITE_URL` are set). Otherwise pages update within an hour.

Run `npm run import:warnings` to export rows that had problems to a CSV.

### Product photos from eBay

eBay CSV exports don't include photos. `npm run images:ebay` pulls every photo of every listing through eBay's free Browse API:

1. Sign up at [developer.ebay.com](https://developer.ebay.com) (free), open **Application Keys** and create a **Production** keyset.
2. Add it to `.env.local`: `EBAY_CLIENT_ID=` (App ID) and `EBAY_CLIENT_SECRET=` (Cert ID).
3. Test with `npm run images:ebay -- --dry-run --limit 5`, then run `npm run images:ebay`.

The free quota is 5,000 listings a day, so a full catalog of about 6,500 parts takes two runs on two days. Each run continues where the last one stopped. It skips products that already have photos and listings that have ended on eBay (`--retry-missing` tries those again). Run it again after each CSV import to pick up new listings.

Photos are linked from eBay's image server (`i.ebayimg.com`) at full size, so they use no storage. To keep your own copies, for example before old listings expire, use **Admin → Imports → Copy photos into storage**. Supabase's free plan has 1 GB of storage; the full set is several GB.

---

## Admin panel

1. Create the user (or promote an existing account):

   ```bash
   npm run admin:create -- you@example.com          # admin
   npm run admin:create -- you@example.com staff    # limited access
   ```

   It asks for a password when the email has no account yet, and the account is confirmed straight away. It uses `SUPABASE_SERVICE_ROLE_KEY` from `.env.local`.

   Or do it by hand: Supabase → **Authentication → Users → Add user** (tick auto-confirm), then in the **SQL Editor** run
   `update public.profiles set role = 'admin' where email = 'you@example.com';`
2. Sign in at **`/admin/login`**.

| Page | Purpose |
| --- | --- |
| `/admin` | Dashboard overview |
| `/admin/products` | View and edit products |
| `/admin/vehicles` | Donor vehicles being dismantled |
| `/admin/leads` | Part requests, order requests and form submissions |
| `/admin/orders` | Customer orders |
| `/admin/customers` | Customer accounts |
| `/admin/imports` | eBay import history |
| `/admin/content` | Site content |
| `/admin/settings` | Store settings |
| `/admin/activity` | Activity log |

To email staff about new leads, set `RESEND_API_KEY`, `LEADS_NOTIFY_EMAIL` and `RESEND_FROM`.

---

## Customer accounts and email

Set these in the Supabase dashboard so sign-up and password-reset links work.

**1. URL configuration** (Authentication → URL Configuration)

- **Site URL:** your live domain
- **Redirect URLs:** add `http://localhost:3000/**` and any preview domains

**2. Email templates** (Authentication → Email Templates). With these links, a customer can open the email on a different device and it still works.

| Template | Link |
| --- | --- |
| Confirm signup | `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email&next=/account` |
| Reset password | `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery` |

**3. Email delivery** (Authentication → SMTP Settings)
Supabase's built-in mailer is rate-limited and only meant for testing. Before launch, use custom SMTP. With Resend:

| Setting | Value |
| --- | --- |
| Host | `smtp.resend.com` |
| Port | `465` |
| User | `resend` |
| Password | your Resend API key |

---

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Start the dev server |
| `npm run build` | Production build |
| `npm run start` | Run the production build |
| `npm run lint` | Check code with ESLint |
| `npm run typecheck` | Check TypeScript types |
| `npm run import:ebay -- <csv>` | Import an eBay CSV (dry run unless `--commit`) |
| `npm run images:ebay` | Pull listing photos from eBay (needs `EBAY_CLIENT_ID`/`EBAY_CLIENT_SECRET`) |
| `npm run import:warnings` | Export warning rows from the last import to CSV |
| `npm run db:apply` | Apply database migrations (needs `SUPABASE_DB_URL`) |
| `npm run db:verify` | Test all migrations in an in-memory database |
| `npm run db:demo-vehicles` | Add or remove the 3 demo vehicles |
| `npm run db:seed:generate -- <csv>` | Rebuild `supabase/seed.sql` from an eBay export |
| `npm run db:types` | Regenerate Supabase TypeScript types |
| `npm run db:bench` | Time catalog database queries |
| `npm run test:smoke` | Quick account and cart test against a running server |
| `npm run test:e2e` | Full admin browser tests (Playwright) |

---

## Testing

Start the app first (`npm run dev`), then in a second terminal:

```bash
# Quick account + cart check (default server http://localhost:3104)
SMOKE_BASE_URL=http://localhost:3000 npm run test:smoke

# Full admin tests in Google Chrome
E2E_BASE_URL=http://localhost:3000 npm run test:e2e
```

Both create temporary test users and delete them afterwards. They need `SUPABASE_SERVICE_ROLE_KEY` in `.env.local`. They don't send real emails.

> On Windows PowerShell, set the variable first: `$env:E2E_BASE_URL="http://localhost:3000"; npm run test:e2e`

---

## Project structure

```
src/
  app/
    (site)/        Public pages: home, parts, vehicles, cart, account, contact, policies…
    admin/         Admin panel
    api/           API routes (fitment, VIN lookup, revalidate)
    actions/       Server actions for forms
  components/      UI components (layout, catalog, search, home, ui…)
  config/
    site-config.ts ONE file for business details, hours, Google Place ID, warranty & shipping prices
  content/         Page copy (business.ts / shipping.ts read from site-config.ts)
  lib/             Supabase clients, search, cart, warranty, import, email, SEO helpers
scripts/           Command-line tools (import, migrations, tests)
supabase/
  migrations/      Database schema changes, in order
  setup.sql        Full schema in one file for a new project
  seed.sql         Demo data
tests/e2e/         Playwright tests
data/imports/      Put eBay CSVs here (not committed)
```

---

## Before launch checklist

- [ ] Fill in every `TODO: confirm with client` in [src/config/site-config.ts](src/config/site-config.ts): address, phone, email, hours, Google Place ID, warranty prices, shipping rates
- [ ] Run [supabase/pending-2026-11-20-admin.sql](supabase/pending-2026-11-20-admin.sql) (0600), then [supabase/pending-2026-11-23-warranty.sql](supabase/pending-2026-11-23-warranty.sql) (0700) in the SQL Editor
- [ ] Set `NEXT_PUBLIC_SITE_URL` to the live domain
- [ ] Set up Supabase URL configuration, email templates and custom SMTP ([see above](#customer-accounts-and-email))
- [ ] Verify your sending domain in Resend and set `RESEND_FROM`
- [ ] Create the first admin user
- [ ] Import the real eBay listings with `--commit`
- [ ] Have the owner review the policy pages (`/policies/*`)
