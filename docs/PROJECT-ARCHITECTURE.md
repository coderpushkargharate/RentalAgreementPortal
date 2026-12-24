# Project architecture

## Independence from Mappingg

RentSetu is a **separate application** in its own folder (`RentalAgreementPortal/`). It has its own:
- `package.json`;
- MongoDB database;
- `AUTH_SECRET` and session cookie (`ra_session`);
- environment variables and deployment.

The existing Mappingg project was only read for reference. Nothing in it was changed, and no code, database, API or credential is shared.

## Stack

| Layer | Choice |
|---|---|
| Framework | Next.js 16 (App Router, Turbopack), React 19, TypeScript (strict) |
| UI | Tailwind CSS 4 (`@theme` tokens in `src/app/globals.css`), lucide-react icons, custom component kit in `src/components/ui.tsx` |
| Data | MongoDB with Mongoose 9 (2dsphere geo indexes) |
| Validation | zod 4 (shared between API and seed scripts) |
| Auth | Own implementation: bcrypt (cost 12) password hashes, HS256 JWT (jose) in an HttpOnly cookie, DB re-validation on every request |
| PDF | pdf-lib (server-side, standard fonts) |
| Files | Local disk outside `public/`, or S3-compatible storage (`@aws-sdk/client-s3`) |
| Notifications | WhatsApp Cloud API, MSG91 / Twilio SMS, SMTP (nodemailer), in-app |
| Maps | Google Maps JavaScript API (browser); Places API (New), Geocoding and Routes API (server) |
| Tests | Vitest + mongodb-memory-server (unit and integration), Node HTTP E2E against the production build |

## Folder structure

```
RentalAgreementPortal/
├─ src/
│  ├─ proxy.ts                 # CSRF origin check, page gating by role
│  ├─ app/
│  │  ├─ (site)/               # public site + customer panel (header/footer layout)
│  │  │  ├─ page.tsx           #   home: hero, how it works, pricing, FAQ
│  │  │  ├─ login, register/
│  │  │  ├─ enquiry/new/       #   4-step booking form with map picker and uploads
│  │  │  └─ account/           #   my enquiries, live tracking page, profile
│  │  ├─ agent/
│  │  │  ├─ (public)/          #   agent login, registration
│  │  │  └─ (portal)/          #   mobile-first dashboard, jobs, job detail, profile
│  │  ├─ admin/
│  │  │  ├─ login/
│  │  │  └─ (portal)/          #   dashboard, enquiries, agents, customers, pricing, templates,
│  │  │                        #   documents, notifications, reports, users, content, settings, audit
│  │  └─ api/                  # 63 route handlers (see API-DOCUMENTATION.md)
│  ├─ components/
│  │  ├─ ui.tsx                # Button, Field, Modal, toasts, confirm dialog, skeletons, states…
│  │  ├─ maps/                 # MapView (graceful fallback), LocationPicker (search/GPS/pin/manual)
│  │  ├─ enquiry/              # progress tracker, timeline, documents, agreement stages, tracking
│  │  ├─ agent/                # offer card, live-location consent, profile fields
│  │  ├─ admin/                # AdminContext (permissions), charts, URL filters
│  │  ├─ auth/, layout/
│  ├─ lib/
│  │  ├─ env.ts                # the only place env vars are read
│  │  ├─ db.ts                 # cached Mongoose connection
│  │  ├─ auth/                 # session (JWT), guard (requireUser/requireAdmin), permissions (RBAC)
│  │  ├─ assignment/engine.ts  # nearest-agent engine (geo query, ranking, rounds, atomic accept)
│  │  ├─ enquiry/              # status machine, service (transitions), views (privacy shaping), activity
│  │  ├─ agreements/           # template rendering, PDF, service
│  │  ├─ documents/            # upload validation (magic bytes), storage drivers, access control
│  │  ├─ notifications/        # provider adapters + dispatch service with honest status
│  │  ├─ maps/google.ts        # server-side Google calls with caching and timeouts
│  │  ├─ rate-limit.ts, otp.ts, tracking.ts, audit.ts, settings.ts, validation.ts, http.ts
│  │  └─ client/               # browser fetch wrapper and hooks
│  └─ models/                  # User, AgentProfile, Enquiry, misc (Agreement, Document, …)
├─ scripts/                    # seed-base, seed-admin, seed-demo, sync-indexes, dev-memory, e2e
├─ tests/                      # unit, assignment and workflow integration tests
├─ storage/                    # local uploads (git-ignored)
└─ docs/
```

## Request flow

```
Browser ──► proxy.ts
             ├─ mutation with foreign Origin? → 403 csrf
             ├─ /admin, /agent, /account without a matching role cookie → redirect to sign-in
             (security headers — CSP, HSTS, X-Frame-Options DENY, nosniff, Referrer-Policy,
              Permissions-Policy — are set for every response in next.config.ts)
        ──► page (server layout re-checks the session) or API route
             route() wrapper → requireUser / requireAdmin(permission) → zod parse
             → service in lib/ → Mongoose → { ok, data } | { ok:false, error }
```

- **Server layouts** of each panel verify the session again and redirect when needed. The UI hides actions the admin's role lacks, but **the API is the real enforcement**.
- **Services** hold all business rules: status transitions, privacy views, assignment, document rules. Routes stay thin, so the rules are testable without HTTP.

## Key design decisions

| Concern | Decision |
|---|---|
| Concurrency | First-accept is a single conditional update. Offer rounds use an optimistic `rev` field. Enquiry creation is idempotent per customer key. |
| Privacy | `lib/enquiry/views.ts` builds a different JSON shape for customer, offered agent, assigned agent and admin; private fields are never sent and then hidden in the UI. Unauthorised access returns 404. |
| Location | Tracking only by explicit agent consent, only during the visit. Only the latest point is kept, and it is cleared on stop, completion or cancellation. |
| Legal honesty | Agreement stages `prepared → signed → e_stamped → registered` are distinct. E-stamp and registration need uploaded proof. Templates carry `pending_legal_review` until a super admin records a named reviewer. The PDF prints a draft notice. |
| Notifications | A single `notify()` dispatcher writes one row per channel. External channels are `sent` only on provider confirmation; a missing configuration gives `skipped`, an error gives `failed` (retryable). In-app delivery always works. |
| Costs | Maps responses are cached in Mongo with a TTL. Autocomplete uses session tokens. The route matrix is limited to 10 origins. Public maps endpoints are rate-limited. |
| Files | Type detected from the bytes, size limit from settings, random keys, served only through an authorised route with `nosniff` and `no-store`. |
| Settings | Admin-editable settings are one validated document; defaults live in code, so a fresh DB works immediately. |
| Demo data | Separate scripts; records flagged `isDemo` with obvious names; refused in production. |

## Client data

- `useApi(url, {pollMs})` handles fetching and polling. The tracking page polls every 15 s; notifications poll every 30 s.
- `useFormInit` initialises edit forms once, so background polling never overwrites what a user is typing.
- Admin list filters live in the URL, so they can be shared and bookmarked.
