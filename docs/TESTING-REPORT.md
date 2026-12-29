# Testing report

**Date:** 29 Dec 2026
**Environment:** Windows 10, Node.js, MongoDB 7.0.14 (mongodb-memory-server), Next.js 16.5.3 production build.
**Scope:** everything below ran against a **real MongoDB** (in-memory, throwaway) — no mocked database. No external provider credentials were used, so no real message was sent.

## Summary

| Check | Command | Result |
|---|---|---|
| TypeScript (strict) | `npm run typecheck` | ✅ 0 errors |
| ESLint (Next + React Compiler hooks rules + a11y) | `npm run lint` | ✅ 0 errors, 0 warnings |
| Unit + integration tests | `npm test` | ✅ **52 / 52** passed (4 files) |
| Production build | `npm run build` | ✅ compiled; 85 API routes + all pages; no tracing warnings |
| HTTP end-to-end against `next start` | `npm run test:e2e` | ✅ **55 / 55** passed |
| Dependency audit | `npm audit --omit=dev` | ✅ 0 vulnerabilities |
| Seed scripts | in-memory DB smoke run | ✅ idempotent; weak admin password refused; demo seeding refused with `NODE_ENV=production`; `--clear` removes only demo records; indexes synced for 15 collections |
| Local dev mode | `npm run dev:memory` | ✅ boots, `/api/health` → db up, home renders |
| Visual QA (29 Dec) | headless Chrome, 390 px and 1440 px, 22 screens across all three panels, at every stage of a job | ✅ no horizontal overflow on any screen; layouts reviewed by screenshot |

## Unit tests (`tests/unit.test.ts`, 23)

| Area | What is verified |
|---|---|
| Geo | Haversine distance, drive estimates, Google polyline decoding, directions link |
| Status machine | Every status has rules; terminal states are final; the field flow is allowed in order only |
| Validation | Indian mobile normalisation; enquiry validation; MongoDB operator injection rejected; past dates and non-India coordinates rejected; agent password strength |
| Agreement rendering | Amounts in Indian words; 11-month end date; placeholder fill and unfilled report; missing required fields; valid PDF carrying the "not registered" banner |
| Masked IDs | Full or near-full Aadhaar numbers refused; `XXXX-XXXX-1234` accepted |
| Uploads | Type detected from the bytes (not the name); filename cleaning |
| Permissions | Support role limits |
| Working hours | IST day and time windows |
| Sessions | JWT round-trip; tampering rejected |
| CSV | Quoting and formula-injection neutralisation |

## Integration tests (service layer + real DB)

**`tests/assignment.test.ts`** (14):
- readable unique enquiry ids, and prices snapshotted from the catalogue;
- idempotent double submit;
- only approved, available, active agents within the radius are offered, nearest first;
- area allocation and priority;
- **race: exactly one winner when many agents accept at the same moment**;
- acceptance refused for agents who were not offered or went offline;
- rejection moves to the next round, then to the manual queue;
- the timeout sweep re-offers;
- manual queue when no agents are available or auto-assign is off;
- manual assignment refuses unapproved or unavailable agents, and handles reassignment;
- agent release re-enters assignment without that agent.

**`tests/workflow.test.ts`** (7):
- the full enquiry → accept → visit → agreement → signed → completed flow, with the privacy view checked at each stage;
- disguised and oversize uploads rejected;
- early customer cancel; concurrent status changes cannot both win;
- **external notifications are never recorded as sent without provider confirmation**;
- an admin cannot set prepared / signed / completed without the document.

**`tests/office.test.ts`** (8):
- bill totals and GST computed on the server; Razorpay signature check; limits of the back-office role;
- spoken drafts in English and Marathi; unknown fields such as ID numbers dropped;
- attendance: double taps, sessions past midnight, leave;
- the whole path visit → portal → biometric → amount → back office → government query → registered copy to the client, in order only, including two people pressing the same button.

## End-to-end HTTP tests (`scripts/e2e.mjs`, 55)

These run against the production build, with a throwaway database and random test credentials.

**Public site and security**
- Health check.
- Security headers: CSP, X-Frame-Options, nosniff, no `x-powered-by`.
- The public config leaks no secrets, and inactive prices are hidden.
- A cross-site POST is blocked (CSRF).
- 401 for unauthenticated calls; page redirects go to the right sign-in.
- The cron endpoint requires its secret.

**Accounts and RBAC**
- Registration and login; duplicate registration refused; generic login error.
- A customer is blocked from admin APIs; an agent is blocked from admin and customer-only APIs.
- A pending agent cannot go available.
- The support role is read-only: no settings access, no document deletion, no status changes.

**Core workflow**
- An enquiry is offered to the nearest agents.
- The offered agent sees no address, mobile or instructions, and cannot upload.
- Other customers get 404.
- **Two agents are offered and the first accept wins.** The same agent's double tap is idempotent; the other agent gets 409 and loses access.
- No step skipping.
- Tracking:
  - updates are refused before consent;
  - after consent the customer sees the live point and the route info;
  - another customer is denied.
- Full Aadhaar is refused.
- The PDF is generated with stage *prepared* (no e-stamp or registration claim). Anonymous and other-customer downloads are refused; the owner gets a valid `%PDF`.
- E-stamp cannot be recorded without a certificate.
- An admin cannot force completion without the signed agreement.
- An HTML file disguised as a PDF is rejected.
- Signed upload → status signed → payment → completed. Tracking is stopped and cleared, and later updates are refused.
- Feedback: the customer rates once; the agent cannot overwrite it.

**Admin and pages**
- Dashboard, revenue and agent performance are correct; the live location is hidden after completion.
- CSV export works.
- The notification log shows in-app messages *delivered*, and external ones never *sent* without providers.
- The audit log records admin actions.
- **Every page of all three panels renders for its role** (30 pages).
- A customer is redirected from admin pages.
- Logout ends the session.

## Defects found by testing and fixed

| Found by | Defect | Fix |
|---|---|---|
| E2E | The masked-ID check accepted a full 12-digit Aadhaar number (only the characters were checked). | It now allows at most 4 visible digits; unit test added. |
| E2E | Feedback could be overwritten repeatedly, including an agent replacing the customer's rating. | Write-once conditional update; the customer's own rating takes precedence. |
| Review during docs | Read-only **support** admins could delete documents. | Deletion now requires `enquiries.manage`; E2E check added. |
| Review | Admins could set *prepared / signed / completed* without the document. | Enforced in `adminSetStatus`; integration test added. |
| Build | Dynamic storage paths made Next trace the whole project, which risked bundling uploaded files into deployments. | Storage paths are excluded from tracing; one path-resolution function guards against traversal. |
| Build | A client-only helper (`cx`) was called from server components. | Moved to a shared module. |
| Lint | 13 React Compiler rule violations, including a real bug: polling pages overwrote in-progress form edits. | `useFormInit`, a rewritten `useApi`, and render-phase derivations. |
| Visual QA | Mobile: the tracking sidebar (agent card) sat below a long page; step labels were truncated. | Sidebar first on mobile; 2-column steps; labels wrap. |

## Not tested (requires real credentials or devices)

| Item | Status |
|---|---|
| Razorpay payment | Signature check and the *not configured* path are tested. No real or test-mode payment was made. **Pay once with test keys before going live.** |
| AI reading of images / PDFs | Not run against the real service (no key). The path without a key is tested. |
| Voice input | The parser is tested on text; the microphone was not tested on a device. Works in browsers with speech recognition (Chrome). |
| Google Maps (JS map, Places autocomplete, Geocoding, Routes API) | Code paths are implemented, with timeouts, caching and rate limits. Without keys the fallbacks were tested: manual coordinates, Google Maps links, labelled estimates. **Verify with real keys before launch.** |
| WhatsApp Cloud API, MSG91, Twilio, SMTP | The adapters were written against the providers' documented APIs. Tested: the *not configured → skipped* path, and the honest status recording. **Send a test from each configured channel and check Admin → Notifications.** |
| OTP delivery | The OTP logic is tested; real delivery depends on the provider. |
| S3 storage | The local driver was tested end-to-end; the S3 driver is untested without a bucket. |
| Real-device GPS / background tracking | The browser geolocation API was not exercised on a phone. Location updates pause while the agent's page is closed (there is no background service); the customer sees the "updated N min ago" time. |
| Load / performance testing | Not performed. |
| Legal content | The starter template is **not** legal advice; it is marked pending legal review. |
