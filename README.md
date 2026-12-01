ZELVO 🌐
### Your World. Within Reach.

> The application source, workflows and migrations live at the repository root;
> no archive extraction is required. The outdated ZIP has been removed from the
> working tree (its original version remains in Git history). Do not deploy that
> historical snapshot—it lacks the security fixes.
> Start with the [database security rollout and tests](tests/database/README.md).
> This is still a work in progress: passing repository/database checks does not
> mean payments, deployment or the full application test suite are production-ready.

**ZELVO** is an AI-powered hyperlocal commerce and location discovery platform designed to connect customers with nearby local businesses in Jaipur, Rajasthan, India.

Discover local stores, explore nearby businesses, interact with an AI assistant, place orders, make secure payments, and track deliveries through one unified platform.

---

## ✨ Key Features

### 🏪 Hyperlocal Store Discovery
- Discover nearby shops and merchants.
- Location-based business discovery.
- Explore stores by category.
- Jaipur-focused launch zones.
- Interactive maps and location selection.

### 🤖 AI-Powered Assistant
- Google Gemini-powered AI assistant.
- Natural language conversations.
- English, Hindi and Hinglish support.
- Trusted backend tools for platform interactions.
- Merchant insights.

### 🛒 Shopping & Orders
- Browse merchant products.
- Shopping cart management.
- Checkout and order placement.
- Coupon validation.
- Order status and timeline tracking.

### 💳 Secure Payments
- Razorpay integration.
- UPI, cards and net banking support.
- Cash on Delivery support.
- Server-side payment verification.
- Webhook signature verification.

### 🚚 Delivery Management
- Delivery partner interface.
- Delivery location updates.
- Order status management.
- Location-based serviceability.

### 🎁 Rewards & Community
- Rewards ledger.
- Referral functionality.
- Product questions and answers.
- Customer reviews and merchant replies.

### 🔐 Security
- Supabase authentication.
- Role-Based Access Control (RBAC).
- PostgreSQL Row-Level Security (RLS).
- API rate limiting.
- Secure payment verification.
- Account deletion and anonymization workflow.

---

## 🛠️ Tech Stack

| Category | Technologies |
|---|---|
| Frontend | Next.js 16, React 19 |
| Language | TypeScript |
| Styling | Tailwind CSS 4 |
| Animations | Motion, GSAP |
| Icons | Lucide React |
| Backend | Next.js Route Handlers |
| Database | PostgreSQL, Supabase |
| Geospatial | PostGIS |
| Authentication | Supabase Auth |
| Maps | Google Maps Platform |
| AI | Google Gemini API |
| Payments | Razorpay |
| Rate Limiting | Redis, Upstash |
| Validation | Zod |
| Testing | Vitest, Playwright |
| Deployment | Vercel |

---

## 📁 Project Structure

```text
Zelvo/                         # repository root, not a nested application
│
├── .github/
│   └── workflows/
│       ├── ci.yml
│       ├── database-security.yml
│       └── repository-layout.yml
│
├── src/
│   ├── app/
│   │   ├── (auth)/
│   │   ├── (marketplace)/
│   │   ├── admin/
│   │   ├── api/
│   │   ├── auth/
│   │   ├── delivery/
│   │   └── merchant/
│   │
│   ├── components/
│   │   ├── admin/
│   │   ├── ai/
│   │   ├── cart/
│   │   ├── home/
│   │   ├── layout/
│   │   ├── map/
│   │   ├── merchant/
│   │   ├── orders/
│   │   ├── store/
│   │   └── ui/
│   │
│   ├── lib/
│   │   ├── ai/
│   │   ├── i18n/
│   │   ├── maps/
│   │   ├── orders/
│   │   ├── payments/
│   │   ├── security/
│   │   └── supabase/
│   │
│   ├── types/
│   └── middleware.ts
│
├── supabase/
│   ├── migrations/
│   └── seed.sql
│
├── tests/
│   ├── database/               # isolated dependency manifest and lockfile
│   ├── repository/             # dependency-free checkout checks
│   ├── e2e/
│   └── unit/
│
├── .nvmrc
├── .gitignore
├── .env.example
├── ARCHITECTURE.md
├── DEPLOYMENT.md
├── PRODUCTION_CHECKLIST.md
├── SECURITY.md
├── package.json
├── package-lock.json
└── README.md
```

---

## ⚙️ Getting Started

Follow these steps to run ZELVO locally.

### 1. Prerequisites

Make sure you have:

- Node.js 22 (`.nvmrc` and `package.json` define the supported major)
- npm 10 or later (lockfiles generated with npm 10.9.8)
- Git
- A Supabase project with PostGIS enabled
- Google Maps Platform API credentials
- Razorpay account
- Google AI Studio API key
- Redis/Upstash (recommended for production)

### 2. Clone the Repository

```bash
git clone https://github.com/ujjwalmaurya890-ops/Zelvo.git
cd Zelvo
```

All commands below run at this repository root. There is no nested `zelvo/`
application to extract. With nvm installed, select the supported Node version:

```bash
nvm install
nvm use
```

Alternatively, install Node.js 22 directly.

### 3. Install Dependencies

```bash
npm ci
```

The root `package-lock.json` makes installs reproducible. Use `npm install` only
when intentionally changing dependencies, and include the resulting lockfile
changes in the same review. The database test project has its own lockfile and
must be installed separately (see below).

### 4. Configure Environment Variables

Create a `.env.local` file in the root directory.

Copy the example configuration:

```bash
cp .env.example .env.local
```

Add your API credentials and project configuration.

**Required environment variables:**

| Variable | Purpose |
|---|---|
| NEXT_PUBLIC_APP_URL | Application URL |
| NEXT_PUBLIC_SUPABASE_URL | Supabase project URL |
| NEXT_PUBLIC_SUPABASE_ANON_KEY | Supabase public key |
| SUPABASE_SERVICE_ROLE_KEY | Server-side Supabase access |
| DATABASE_URL | PostgreSQL connection |
| NEXT_PUBLIC_GOOGLE_MAPS_API_KEY | Google Maps browser key |
| GOOGLE_MAPS_SERVER_API_KEY | Google Maps server key |
| GEMINI_API_KEY | Gemini AI access |
| RAZORPAY_KEY_SECRET | Razorpay server secret |
| RAZORPAY_WEBHOOK_SECRET | Razorpay webhook verification |
| NEXT_PUBLIC_RAZORPAY_KEY_ID | Razorpay public key |

Refer to `.env.example` for the complete configuration.

**Important:** Never upload `.env.local` or expose secret API keys on GitHub.

### 5. Configure Supabase Database

Apply the SQL migrations in the following order:

```text
0001_initial_schema.sql
0002_rls_policies.sql
0003_atomic_checkout_and_auth_triggers.sql
0004_coupon_checkout_and_fixes.sql
0005_zelvo_rewards_and_community.sql
0006_sensitive_table_rls.sql
0007_restrict_privileged_rpc_execution.sql
0008_restrict_sensitive_row_updates.sql
0009_atomic_payment_events.sql
0010_validate_payment_capture.sql
```

Run the migrations using your Supabase SQL Editor or Supabase CLI.

Apply the Jaipur seed data from:

```text
supabase/seed.sql
```

### 6. Run the Development Server

```bash
npm run dev
```

Open your browser:

```text
http://localhost:3000
```

---

## 🧪 Testing

The repository-layout check needs only Node and Git; the database security
checks use a separate, locked dependency install:

```bash
npm run test:repository
npm ci --prefix tests/database
npm test --prefix tests/database
```

These checks run in dedicated CI workflows. See
[database test scope and staging checks](tests/database/README.md).

Payment route tests run separately after the root `npm ci` install:

```bash
npm run test:payments
```

See the [payment transaction rollout, failure tests and known limits](tests/payments/README.md).
Migration 0009 makes database effects atomic; 0010 requires captured gateway
state, matching IDs, INR currency and exact amounts before confirmation. Refund
business rules (issue 7) remain open; live gateway/staging verification is still
required before production.

**Known tooling gaps (review issue 14):** the application commands below are
retained, but their lint/test configuration is not fixed by the source-packaging
cleanup. `next lint` is unsupported by Next.js 16, unit/E2E discovery still needs
separation, and Playwright lacks base URL/server setup. The original application
CI is not yet expected to pass end-to-end. A successful `npm ci` is not proof of a
working production build.

**Linting**
```bash
npm run lint
```

**TypeScript checking**
```bash
npm run typecheck
```

**Unit tests**
```bash
npm test
```

**End-to-end tests**
```bash
npm run test:e2e
```

**Production build**
```bash
npm run build
```

---

## 🚀 Deployment

ZELVO is configured with Vercel deployment support.

Basic deployment workflow:

1. Push the project to GitHub.
2. Import the repository into Vercel.
3. Configure the required environment variables.
4. Set up Supabase production database migrations.
5. Configure Google Maps API restrictions.
6. Configure Razorpay production credentials and webhook.
7. Deploy the application.

For detailed instructions, see [DEPLOYMENT.md](DEPLOYMENT.md).

---

## 📍 Launch Location

**Jaipur, Rajasthan, India**

The project includes Jaipur-focused launch zones:

- C-Scheme
- Vaishali Nagar
- Malviya Nagar
- Mansarovar
- Jagatpura
- Raja Park
- MI Road
- Bapu Bazaar

---

## 🔒 Security

Security is an important part of ZELVO.

The project includes:

- Server-side authorization checks.
- Supabase Row-Level Security.
- Role-based access control.
- Payment signature verification.
- API rate limiting.
- Protected environment variables.
- Consent-based delivery location sharing.

Read [SECURITY.md](SECURITY.md) for more information.

---

## 🗺️ Project Documentation

| Document | Description |
|---|---|
| [Architecture](ARCHITECTURE.md) | System architecture and technical design |
| [Security](SECURITY.md) | Security implementation |
| [Deployment](DEPLOYMENT.md) | Deployment instructions |
| [Production Checklist](PRODUCTION_CHECKLIST.md) | Production readiness checklist |

---

## 🎯 Project Vision

ZELVO aims to make local commerce more accessible by bringing neighborhood businesses into the digital ecosystem.

The vision is simple:

**Help people discover what is around them, support local businesses, and make everyday shopping smarter through AI and technology.**

---

## Repository

Maintained at [ujjwalmaurya890-ops/Zelvo](https://github.com/ujjwalmaurya890-ops/Zelvo).
See Git history for contributors.

---

## ⭐ Support

If you find this project interesting, consider giving it a ⭐ on GitHub.

Contributions, suggestions, and feedback are welcome.

---

*Built with technology, powered by AI, and designed for local communities.*
