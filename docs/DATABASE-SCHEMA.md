# Database schema

MongoDB via Mongoose 9. Models live in `src/models/`. The database is **dedicated to this project**; it has no shared collections with Mappingg.

Create the indexes with `npm run db:indexes` (they are also created on first use).

## users (`User`)

One collection for all roles. A person can hold separate customer and agent accounts with the same mobile number, because uniqueness is per role.

| Field | Type | Notes |
|---|---|---|
| role | `customer` \| `agent` \| `admin` | indexed |
| adminRole | `super_admin` \| `manager` \| `support` | admins only |
| name, mobile, email, address | string | mobile is a normalised 10-digit Indian number |
| passwordHash | string | bcrypt, cost 12; `select: false` |
| mobileVerified | bool | set when the OTP was verified |
| status | `active` \| `disabled` | disabled users cannot sign in |
| tokenVersion | number | bumped on password change or disable → old sessions are rejected |
| lastLoginAt, isDemo, deletedAt | | soft delete |

Indexes:
- unique `(role, mobile)`;
- unique `(role, email)`, partial (only where an email exists).

## agentprofiles (`AgentProfile`)

| Field | Notes |
|---|---|
| userId | unique → users |
| photoDocId | → documents (kind `agent_photo`) |
| address, city, serviceAreas[], pinCodes[] | coverage |
| baseLocation | GeoJSON Point `[lng, lat]`, **2dsphere index** |
| workingHours {start, end, days[]} | IST |
| availability | `available` \| `busy` \| `offline` |
| verificationStatus | `pending` \| `approved` \| `rejected` \| `suspended`, with verificationNote / verifiedAt / verifiedBy |
| priority | 0–10 ranking boost |
| commissionRatePercent | unset = use the global default |
| lastLiveLocation, lastLiveAt | only while consented tracking is active |
| employeeId | `LW-EX-1001` …, given on first use |
| hr, kyc, bank, assets[] | personnel record; ID and account numbers are kept as the last 4 characters only |
| isDemo, deletedAt | soft delete |

## enquiries (`Enquiry`)

| Group | Fields |
|---|---|
| Identity | `enquiryId` (unique, `RAyymmdd-NNNN`), `customerId`, `idempotencyKey` (unique per customer → a double submit never creates two) |
| People | `customer`, `owner`, `tenant` ({name, mobile, email, address}), `customerRole` |
| Property | address, area, city, pinCode, type (`room` `flat` `1bhk` `2bhk` `3bhk` `other`), `location` (Point, 2dsphere), `locationSource` |
| Terms | durationMonths, monthlyRent, securityDeposit, startDate |
| Request | requiredServices[] (pricing codes), preferredVisit {date, slot}, instructions |
| Status | `status` (see the state machine below), `assignedAgentId`, `assignedAt` |
| Assignment | `rev` (optimistic lock), `round`, `roundExpiresAt`, `offers[]` {agentId, round, distanceKm, drivingDistanceKm, etaMinutes, notifiedAt, expiresAt, response, respondedAt, reason}, `excludedAgentIds[]`, `mode`, `note` |
| Tracking | `eta` {minutes, distanceKm, source}, `tracking` {active, startedAt, stoppedAt, location, accuracyM, updatedAt} — latest point only |
| Money | `pricing` {items[], total} — a snapshot of prices at booking; `payment` {status unpaid/paid/waived, amount, method, reference}; `commission` {ratePercent, amount} |
| Visit type | `visitType` my_agreement / instant / second_visit / nri; `draftId` |
| Final bill | `pricing.sharedAt`, `gst`, `gstPercent`, `mrp`; `gateway` {orderId, amount, paymentId} for online payment |
| Field steps | `field` {clientCalledAt, arrivalGps {distanceM, verified}, portalAt, portalReference, biometricAt} |
| Registration | `backOffice` {stage, submittedAt, checks, GRN / challan / DSC, governmentReference, queries[], followUps[], nextFollowUpAt} |
| Outcome | `feedback` {rating, comment, byRole, at}, `cancellation` {by, reason, at}, `timeline` {acceptedAt … cancelledAt} |

Indexes:
- `property.location` (2dsphere);
- `(property.pinCode, status)`;
- `(assignment.offers.agentId, status)`;
- `customer.mobile`;
- `createdAt`.

### Status machine (`src/lib/enquiry/status.ts`)

```
pending_assignment → offered → accepted → on_the_way → arrived → in_progress
                   ↘ manual_queue ↗                                  ↓
                                         agreement_prepared → signed → completed
any non-final state → cancelled
```

Who sets each status:

| Status | Set by | Requirement |
|---|---|---|
| on_the_way → arrived → in_progress | the agent | — |
| agreement_prepared | PDF generation | — |
| signed | the agent | uploads the signed agreement |
| completed | the agent | only after `signed` |
| any status | an admin, with a note | `agreement_prepared`, `signed` and `completed` still require the matching document |

## agreements (`Agreement`) — one per enquiry

| Field | Notes |
|---|---|
| templateId, templateVersion, templateLegalStatus | snapshot of the template used for the PDF |
| stage | `draft` → `prepared` → `signed` → `e_stamped` → `registered` (separate, never blurred) |
| details | owner/tenant names, ages, addresses, ID type, **masked** ID number (at most the last 4 digits), property, rent, deposit, duration, start date, due day, notice period, lock-in, escalation, maintenance, permitted use, additional terms, witnesses |
| preparedDocId, signedDocId, eStampDocId, registrationDocId | → documents |
| eStampReference, registrationReference | can only be recorded once the proof document is uploaded |
| history[] | stage changes with actor and time |

## agreementtemplates (`AgreementTemplate`)

Fields:
- `name`, `description`, `state`, `agreementType`;
- `body`: text with `{{placeholders}}`;
- `version`: bumped when the body changes;
- `legalReviewStatus`: `pending_legal_review` | `approved`, with `reviewedBy` / `reviewedAt`;
- `active`, `isDefault`, `deletedAt`.

Editing an approved template's body resets it to *pending legal review*. The PDF prints a "pending legal review" notice while the template is not approved.

## documents (`Document`, model `DocumentFile`)

| Field | Notes |
|---|---|
| enquiryId / ownerUserId | ownership |
| kind | `owner_id_proof`, `tenant_id_proof`, `property_proof`, `prepared_agreement`, `signed_agreement`, `e_stamp_certificate`, `registration_receipt`, `police_verification`, `other`, `agent_photo` |
| originalName (sanitised), mimeType (sniffed from the bytes), sizeBytes, sha256 | |
| storageDriver `local`/`s3`, storageKey | random UUID key; never a public URL |
| uploadedBy, uploadedByRole, note, deletedAt | soft delete |

## Other collections

| Collection | Purpose |
|---|---|
| `activities` | Per-enquiry timeline: actor, action, from/to status, note. `internal: true` entries are hidden from customers. |
| `auditlogs` | Admin and security actions (login, verify agent, settings change, assign, delete …) with actor, entity, metadata and IP. |
| `notifications` | One row per channel per message: `channel` in_app/email/sms/whatsapp; `status` queued / sent / delivered / failed / skipped; `providerMessageId`, `error`, `attempts`, `readAt`. |
| `payouts` | Agent commission payout requests: agentId, amount, upiId, status requested / paid / rejected, reference, note. One open request per agent. |
| `drafts` | Saved drafts: userId, source image / voice / manual, fields, transcript, documentId, enquiryId once booked. |
| `attendances` | One row per agent and day (India time): status present / leave, firstInAt, lastOutAt, openSince, minutes. Filled by the Online switch. |
| `expenses` | day, category, amount, note, agentId, createdBy, deletedAt. |
| `servicepricings` | code, name, description, price, priceNote, active, sortOrder. |
| `otpcodes` | Hashed OTP codes, attempts, expiry (TTL index). |
| `ratelimits` | Fixed-window counters (TTL index). Shared across server instances. |
| `apicaches` | Cached Google Maps responses (TTL index). |
| `counters` | Daily sequence for enquiry ids. |
| `settings` | Single document `_id: "system"` with the admin-editable settings (validated with zod in `src/lib/settings.ts`). |

## Demo data

`npm run seed:demo` creates records flagged `isDemo: true`, with names starting "Demo …" and `@example.invalid` emails. `npm run seed:demo:clear` removes exactly those records. Real data is never flagged.
