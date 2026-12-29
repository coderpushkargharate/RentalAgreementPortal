# API documentation

All endpoints are Next.js route handlers under `src/app/api/`.

## Conventions

- **Response shape:**
  - success: `{ "ok": true, "data": … }`;
  - error: `{ "ok": false, "error": { "code", "message", "fields"? } }`.
- **Validation:** every input is validated with zod. A validation error returns `400` with `code: "validation"` and per-field messages.
- **Authentication:** the HttpOnly `ra_session` cookie, a signed JWT. Each request re-checks the user in the database: account active, not deleted, and `tokenVersion` matches.
- **CSRF:** for `POST`/`PUT`/`PATCH`/`DELETE`, `src/proxy.ts` rejects a request with `403 csrf` when its `Origin` (or `Referer`) is not `APP_URL`. Cookies are also `SameSite=Lax`.
- **Rate limits:** stored in MongoDB, so they are shared across instances. When exceeded: `429 rate_limited` with a `Retry-After` header.
- **Status codes:**

  | Code | Meaning |
  |---|---|
  | 400 | invalid input |
  | 401 | not signed in |
  | 403 | wrong role or permission |
  | 404 | not found — also returned for resources you may not see, so their existence is not revealed |
  | 409 | conflict or invalid state transition |
  | 413 | file too large |
  | 415 | unsupported file type |
  | 503 | database unavailable |

### Who can call

| Label | Meaning |
|---|---|
| public | Anyone, no sign-in needed. |
| signed in | Any role. |
| customer / agent / admin | That role only. |
| `perm` | An admin with that permission (see `src/lib/auth/permissions.ts`): **super_admin** has all permissions; **manager** has all except `users.manage` and `settings.manage`; **back_office** runs the registration queue only (`backoffice.manage`, plus viewing bookings, customers and documents); **support** is read-only (dashboard, enquiries, agents, customers, documents, notifications). |
| *relation* | Decided per enquiry: the owning customer, the assigned agent, an offered agent (limited view only), or an admin. |

## Public & system

| Method | Path | Access | Notes |
|---|---|---|---|
| GET | `/api/health` | public | `{status, db, time}`; returns 503 when the DB is down |
| GET | `/api/public/config` | public | Brand content, **active** pricing, OTP requirement, maps availability. Contains no secrets. |
| GET | `/api/maps/autocomplete?q=&session=` | public, 60/min/IP | Proxies the Places API (New); query of 3+ characters; India only; cached |
| GET | `/api/maps/place?id=&session=` | public, 30/min/IP | Place details → lat/lng, address, PIN code |
| GET | `/api/maps/reverse?lat=&lng=` | public, 30/min/IP | Reverse geocoding (coordinates rounded for caching) |
| GET/POST | `/api/cron/assignment` | `Authorization: Bearer CRON_SECRET` | Expires timed-out offers and runs the next rounds |

## Auth

| Method | Path | Access | Body / notes |
|---|---|---|---|
| POST | `/api/auth/register` | public, 10/h/IP | `{name, mobile, password, email?, otpToken?}`. Creates a customer and signs in. `otpToken` is required only when OTP is enforced and configured. |
| POST | `/api/auth/otp/send` | public, 3/10 min and 10/day per mobile | `{mobile, purpose}` → returns `sent: false` with the reason when no provider is configured; it never pretends the OTP was sent |
| POST | `/api/auth/otp/verify` | public, 10/10 min | `{mobile, code, purpose}` → a short-lived `otpToken` |
| POST | `/api/auth/login` | public, 8/15 min per identifier and 40/15 min per IP | `{portal: customer\|agent\|admin, identifier (mobile or email), password}`. Generic error message; a constant-time compare is used even for unknown users. |
| POST | `/api/auth/logout` | any | Clears the cookie |
| GET / PATCH | `/api/auth/me` | signed in | Profile; PATCH `{name?, email?, address?}` |
| POST | `/api/auth/password` | signed in, 5/h | `{currentPassword, newPassword}`. Signs out other sessions. |

## Agents (self-service)

| Method | Path | Access | Notes |
|---|---|---|---|
| POST | `/api/agents/register` | public, 5/h/IP | multipart: `data` (JSON: name, mobile, email, password, address, city, serviceAreas, pinCodes, baseLat/baseLng, workingHours) + optional `photo` (JPG/PNG/WEBP). Starts as **pending**. |
| GET / PATCH | `/api/agent/me` | agent | Profile, coverage and working hours; `availability` can only become `available` once **approved** |
| GET | `/api/agent/dashboard` | agent | Stats (today / active / completed, rating, earnings and commission), open offers, active jobs |

## Enquiries

| Method | Path | Access | Notes |
|---|---|---|---|
| POST | `/api/enquiries` | customer; 10/h per user, 30/h per IP | Full enquiry with `idempotencyKey`. Triggers assignment and returns the enquiry (status `offered` or `manual_queue`). |
| GET | `/api/enquiries` | signed in | Customer: own enquiries. Agent: assigned and offered. Admin: all, with `q, status, city, pin, agentId, from, to, page, pageSize, sort`, plus `format=csv` (formula-safe). |
| GET | `/api/enquiries/{id}` | *relation* | The view is shaped by relation: an offered agent gets the limited view; customers see public activity only |
| POST | `/{id}/accept` | approved and available agent holding a pending offer | **Atomic first accept**. A double tap by the same agent is idempotent; another agent gets `409`. |
| POST | `/{id}/reject` | offered agent | `{reason}` (required) |
| POST | `/{id}/release` | assigned agent, before arrival | `{reason}` → back to assignment |
| POST | `/{id}/status` | assigned agent / admin (`enquiries.manage`) | Agent: `{status}`, allowed next step only. Admin: `{status, note}`, any valid transition, but document-backed statuses still need their document. |
| POST | `/{id}/cancel` | owning customer (before the visit starts) / admin | `{reason}`. Stops tracking and notifies the parties. |
| POST | `/{id}/assign` | admin `enquiries.manage` | `{agentId, note?}` assigns or reassigns, any approved agent (offline ones too); `{restart: true}` re-runs auto-assignment |
| POST | `/{id}/choose-agent` | customer (owner) | `{agentId}` asks this agent first, while nobody has accepted yet. `GET /api/agents/nearby?lat=&lng=` lists the choices without contact details |
| GET | `/{id}/nearby-agents?radiusKm=&all=1` | admin `enquiries.view` | Candidates with distance, ETA, area match, availability and active jobs |
| POST | `/{id}/tracking` | assigned agent | `{action: start\|stop}` or `{action: update, lat, lng, accuracy?}`. Update only while consented tracking is active and the status is on_the_way / arrived / in_progress. |
| GET | `/{id}/route-info` | customer / assigned agent / admin | Driving ETA, distance and polyline from the agent's live point (Routes API, or a labelled estimate); 30/min |
| POST | `/{id}/feedback` | customer / assigned agent, once signed or completed | `{rating 1–5, comment?}`. The customer rates once; the agent may record feedback only if none exists. |
| POST | `/{id}/payment` | assigned agent / admin | `{status: paid\|waived\|unpaid, method?, reference?, amount?}` — offline payment record (no gateway) |

## Agreement

| Method | Path | Access | Notes |
|---|---|---|---|
| GET | `/{id}/agreement` | *relation* | Stage, details, available templates (with legal status), placeholders, missing required fields |
| PUT | `/{id}/agreement` | assigned agent / admin | Details; ID numbers must be **masked** (at most the last 4 digits) |
| POST | `/{id}/agreement/generate` | assigned agent / admin, 20/h | `{templateId?}` → renders the PDF, stores a `prepared_agreement` document, stage `prepared`, status `agreement_prepared`. `409 incomplete` lists missing fields. |
| POST | `/{id}/agreement/statutory` | assigned agent / admin | `{step: e_stamped\|registered, reference}`. Requires the e-stamp certificate or registration receipt to be uploaded first. |

## Documents

| Method | Path | Access | Notes |
|---|---|---|---|
| POST | `/api/enquiries/{id}/documents` | customer (own enquiry, ID / property / other) / assigned agent / admin; 40/h | multipart `kind`, `file`, `note?`. Size limit from settings; **type detected from the file bytes** (PDF / JPG / PNG / WEBP). Uploading `signed_agreement` moves the enquiry to `signed`. |
| GET | `/api/documents/{id}` | uploader, owning customer, assigned agent, admin `documents.view` | Streams the file with `Content-Disposition`, `nosniff`, `private, no-store` |
| DELETE | `/api/documents/{id}` | uploader or admin | Soft delete; agreement documents are protected once used |

## Notifications

| Method | Path | Access | Notes |
|---|---|---|---|
| GET | `/api/notifications` | signed in | In-app inbox and unread count |
| POST | `/api/notifications` | signed in | `{ids?: [], all?: true}` → mark as read |

## Admin

All endpoints below require an admin with the listed permission.

| Method | Path | Permission |
|---|---|---|
| GET | `/api/admin/dashboard` | dashboard.view — counts by status, revenue, agents, trends, provider status |
| GET, POST | `/api/admin/agents` | view / manage. POST creates an agent (optionally pre-approved). |
| GET, PATCH, DELETE | `/api/admin/agents/{id}` | view / manage. GET includes performance and the consented live location (needs `agents.location`). DELETE is a soft delete and is refused while the agent has active jobs. |
| POST | `/api/admin/agents/{id}/verify` | agents.manage — `{action: approve\|reject\|suspend\|reinstate, note}` |
| GET | `/api/admin/customers` | customers.view |
| GET, PATCH | `/api/admin/customers/{id}` | view / manage — enable or disable |
| GET, POST | `/api/admin/pricing` | pricing.manage |
| PATCH, DELETE | `/api/admin/pricing/{id}` | pricing.manage |
| GET, POST | `/api/admin/templates` | templates.manage |
| GET, PATCH, DELETE | `/api/admin/templates/{id}` | templates.manage. Changing the body bumps the version and resets approval. `legalReview` can be set by **super_admin only**. |
| GET | `/api/admin/documents` | documents.view |
| GET | `/api/admin/notifications` | notifications.view — filter by channel / status |
| POST | `/api/admin/notifications/{id}/retry` | notifications.manage — retries a failed external message |
| GET | `/api/admin/reports?from=&to=&format=csv` | reports.view |
| GET, POST | `/api/admin/users` | users.manage — admin staff |
| PATCH | `/api/admin/users/{id}` | users.manage — role, status, password reset (ends their sessions). You cannot disable or demote yourself. |
| GET, PUT | `/api/admin/content` | content.manage — homepage text, FAQ, support contacts |
| GET, PUT | `/api/admin/settings` | settings.manage — assignment, privacy, commission, channels, OTP, uploads |
| GET | `/api/admin/audit` | audit.view |
| POST | `/api/admin/bookings` | enquiries.manage — book for a customer by mobile; returns a one-time temporary password if the account is new |
| GET | `/api/admin/payments?status=&page=` | recorded customer payments and totals |
| GET, PATCH | `/api/admin/payouts`, `/api/admin/payouts/{id}` | agents.manage — `{status: paid, reference}` or `{status: rejected, note}`. Records a payout; no money is moved. |
| GET, POST | `/api/admin/renewals?window=7\|15\|30\|90\|expired`, `/api/admin/renewals/{id}/remind` | expiring agreements / send reminder |
| GET | `/api/admin/areas` | bookings and agent coverage by PIN code |

## Drafts, charges, registration queue and staff records

| Method | Path | Access | Notes |
|---|---|---|---|
| GET, POST | `/api/drafts` | signed in (own drafts) | POST multipart: `data` {source: image\|voice\|manual, fields, transcript?, read?} + `file` for images. 30/h |
| GET, PATCH, DELETE | `/api/drafts/{id}` | owner | Not editable once it is part of a booking (`draftId` on `POST /api/enquiries`) |
| POST | `/api/drafts/parse` | signed in | `{text, smart}` → fields from a spoken sentence |
| POST | `/api/enquiries/{id}/field` | assigned agent | `{action: client_called\|portal_done\|biometric_done, reference?}`. `portal_done` needs the portal's application number |
| POST | `/api/enquiries/{id}/charges` | assigned agent | `{items: [{name, price}], gstPercent}`. Totals are computed on the server and shown to the customer; refused once paid |
| POST | `/api/enquiries/{id}/submit` | assigned agent | Signed job with a shared amount → completed, in the registration queue |
| POST | `/api/enquiries/{id}/pay`, `/pay/verify` | owning customer | Razorpay order / confirmation. `409` when not configured |
| POST | `/api/enquiries/{id}/back-office` | `backoffice.manage` | `{action}`: save_checks, forward_to_challan, save_challan, submit_government, raise_query, resolve_query, follow_up, complete. In order only; `complete` needs both documents |
| GET | `/api/admin/back-office?stage=&q=&due=1` | `backoffice.manage` | Queue and counts per stage |
| GET | `/api/admin/overview?period=today\|week\|month\|last_month&city=&agentId=` | `dashboard.view` | Dashboard cards, visit types, pipeline, team |
| GET, POST, DELETE | `/api/admin/expenses?month=`, `/{id}` | `expenses.manage` | Expense book |
| GET, PUT | `/api/admin/agents/{id}/hr` | `agents.manage` | Employment, KYC (last 4 only), bank (last 4 only), assets, performance, history |
| POST | `/api/admin/agents/{id}/files` | `agents.manage` | Personnel document, replaces the earlier one of that kind |
| GET, POST | `/api/admin/agents/{id}/attendance` | `agents.manage` | Month view / `{day, leave, note?}` |
| GET | `/api/agent/attendance?month=` | agent | Own hours |
| GET | `/api/account/overview?period=`, `/api/account/documents` | customer | Customer dashboard |

`POST /{id}/status` also accepts `lat, lng` with `arrived`: the distance to the property is stored and marked *verified* when close enough. Arrival without GPS is still accepted, unmarked.

## Back office and agent app

| Method | Path | Notes |
|---|---|---|
| POST | `/api/enquiries/{id}/delivery` | `{action}`: admin `send`; assigned agent `acknowledge` → `out_for_delivery` → `delivered`, in order. `send` needs both `government_challan` and `registered_agreement`, which only admins can upload and nobody else sees until sent. |
| GET, POST | `/api/agent/payouts` | balance and history / request the available commission `{upiId}` (one open request at a time) |
| GET | `/api/agent/performance` | earnings and quality figures |
