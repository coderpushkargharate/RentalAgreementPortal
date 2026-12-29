# Legalwing — Rental Agreement Service Portal

A doorstep rent / leave-and-license agreement service. Customers book a visit, the **nearest verified agent** accepts it, travels to the property (with consent-based live tracking), prepares the agreement from an admin-managed template, and uploads the signed copy. Admins run everything from a role-based console.

This is an **independent project**. It has its own codebase, MongoDB database, auth, environment variables and deployment. The existing Mappingg project was only read for reference and was not modified.

## The three panels

| Panel | URL | Highlights |
|---|---|---|
| **Customer** | `/`, `/enquiry/new`, `/draft`, `/account` | Drafts from an image or by voice. Dashboard with agreements, payments and documents; the final amount and *Pay Now*. Booking with map / GPS / search / manual location, owner/tenant and term details, services, visit slot, document upload. Live tracking page: progress, agent card, ETA, map and route, timeline, agreement stages, PDF downloads, feedback, history, profile. |
| **Agent / Field Executive** | `/agent/register`, `/agent` | Seven-step job process: accept, call, reach (GPS), draft, government portal & biometric, amount, back office. Attendance from the Online switch. Registration with photo, areas, PIN codes, base location and hours, then admin approval. Dashboard with earnings. Offers with a countdown; accept, or decline with a reason. Navigate / call. Status flow (on the way → arrived → start). Consent-based live location. Agreement editor and PDF. Signed, e-stamp and registration uploads. Payment record and completion. |
| **Super Admin** | `/admin` | Operations dashboard. **Back office queue** (verify → challan → submitted → query / follow-up → completed & sent). Executive records (KYC, bank, assets, documents, attendance). Expenses. Stats and trends. Enquiries: search, filters, CSV, map with nearby agents, assign / reassign / restart / cancel / status, history. Agents: verify / approve / suspend / soft delete, areas, priority, commission, availability, performance, consented location. Also: customers, pricing, agreement templates (with legal review), documents, notifications (with retry), reports, admin users and roles, website content, settings, audit log. |

## Quick start (local)

Requires Node.js 20.9+ (22 LTS recommended).

```bash
cd RentalAgreementPortal
npm install
```

**Option 1 — zero-setup local database** (MongoDB runs in-process; data is kept in `.mongodb-data/`):
```bash
# optional: create .env.local with ADMIN_SEED_* (and DEMO_SEED_PASSWORD for demo agents)
npm run dev:memory
```
This seeds the base data, plus the admin and demo data when their variables are set, then starts `next dev` on http://localhost:3000.

**Option 2 — your own MongoDB** (Atlas or local):
```bash
cp .env.example .env.local      # set MONGODB_URI and AUTH_SECRET at minimum
npm run db:indexes
npm run seed:base               # settings, starter template (pending legal review), inactive sample services
npm run seed:admin -- --email you@example.com --name "Your Name" --mobile 98XXXXXXXX --password '<your strong password>'
npm run seed:demo               # OPTIONAL, dev only: "Demo …" agents + customer (needs DEMO_SEED_PASSWORD)
npm run dev
```

Then:
1. Sign in at `/admin/login`.
2. Set prices and **activate** services in *Service pricing*.
3. Approve an agent: register one at `/agent/register`, or use the demo agents.
4. Book an enquiry at `/enquiry/new`.

Maps, OTP, WhatsApp, SMS, email and S3 are optional. Without them the app falls back honestly, for example with manual coordinates, estimated ETAs, in-app notifications only, and local storage. See **[docs/ENV-SETUP-GUIDE.md](docs/ENV-SETUP-GUIDE.md)** for every variable and where to get each key.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` / `dev:memory` | Dev server (own DB / in-memory DB) |
| `npm run build` / `start` | Production build / server |
| `npm run check` | typecheck + lint + tests + build |
| `npm test` | Unit + integration tests (Vitest, real MongoDB in memory) |
| `npm run test:e2e` | HTTP end-to-end tests against the production build (run `build` first) |
| `npm run seed:base` / `seed:admin` / `seed:demo` / `seed:demo:clear` | Seeding (all idempotent; demo data is flagged and removable) |
| `npm run db:indexes` | Create / sync all MongoDB indexes |

## Documentation

- [Project architecture](docs/PROJECT-ARCHITECTURE.md)
- [Database schema](docs/DATABASE-SCHEMA.md)
- [API documentation](docs/API-DOCUMENTATION.md)
- [Environment setup guide](docs/ENV-SETUP-GUIDE.md)
- [Agent assignment flow](docs/AGENT-ASSIGNMENT-FLOW.md)
- [Deployment guide](docs/DEPLOYMENT-GUIDE.md)
- [Testing report](docs/TESTING-REPORT.md)

## Legal and privacy notes

- Agreement templates are **configurable** and start as **pending legal review**. Only a super admin can record a legal review, and must name the reviewer. Have every template reviewed by a lawyer for your state before use.
- The portal keeps **prepared**, **signed**, **e-stamped** and **registered** as separate stages:
  - a generated PDF is only a prepared draft and says so on the document;
  - e-stamp and registration can only be recorded after uploading proof.
  The portal never claims a document is registered or notarised.
- Only masked ID numbers are stored (at most the last 4 digits).
- Customer data and documents are visible only to the customer, the **assigned** agent and authorised staff. Offered agents see an approximate area only.
- Live location is shared only after the agent explicitly starts it for an accepted job. It stops automatically on completion or cancellation, and no location history is kept.
- Notifications are marked *sent* only when the provider confirms.
