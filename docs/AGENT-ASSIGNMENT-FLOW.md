# Agent assignment flow

Source: `src/lib/assignment/engine.ts`. Settings: Admin → Settings → *Assignment* (stored in the `settings` document).

## Settings

| Setting | Default | Meaning |
|---|---|---|
| `autoAssign` | on | When off, every new enquiry goes straight to the **manual queue**. |
| `radiusKm` | 15 | Search radius around the property. |
| `maxAgentsPerRound` | 3 | How many nearest agents receive the offer at the same time. |
| `acceptTimeoutMinutes` | 10 | How long an offer round stays open. |
| `maxRounds` | 3 | Rounds before falling back to the manual queue. |
| `requireAreaMatch` | off | When on, only agents who list the property's PIN code or area are eligible. When off, area match only ranks agents higher. |
| `useDrivingDistance` | on | Use the Google Routes API (Compute Route Matrix) for driving ETA when a server key exists. Otherwise a labelled estimate is used. |
| `respectWorkingHours` | off | Skip agents outside their configured working hours and days (IST). |

The admin can also set, per agent:
- **priority** (0–10): each point counts as 3 minutes closer when ranking;
- **service areas / PIN codes**;
- **commission rate**;
- an **availability override**.

## Who is eligible

All of these must be true:
1. `verificationStatus = approved` — pending, rejected and suspended agents are never offered work.
2. `availability = available` — agents who are busy or offline are skipped.
3. The agent is not deleted, and their login is active.
4. The agent's base location is within `radiusKm` of the property, found with a MongoDB `$geoNear` query on the `2dsphere` index.
5. The agent has not already been offered this enquiry (`assignment.excludedAgentIds`).
6. Optionally: area match, and working hours.

## Ranking

1. Agents with an area match (PIN code or service area) come first.
2. Then the **score** = driving minutes − 3 × priority. Driving minutes come from the Routes API matrix, which is called once for at most the 10 nearest agents to control cost. Without it the app uses an estimate: straight-line distance × 1.35 at 22 km/h, labelled `estimate`.
3. Ties are broken by straight-line distance.

## Lifecycle

```
customer submits ──► pending_assignment
                          │ runAssignmentRound()
          candidates? ────┤
              no ─────────┴──► manual_queue  (admin assigns)
              yes
               ▼
           offered  (top N agents notified: in-app + configured channels)
               │
   ┌───────────┼─────────────────────────┬──────────────────────┐
 accept     all reject            round timeout            admin assigns
   │           │                        │                       │
   ▼           ▼                        ▼                       ▼
accepted   next round  ◄────────  sweep (cron / lazy)        accepted
           (excludes everyone offered so far)
           after maxRounds ──► manual_queue
```

### Atomic first accept

`acceptOffer` is a **single conditional `findOneAndUpdate`** on the enquiry. It matches only when all of these hold:
- the enquiry status is `offered`;
- `assignedAgentId` is null;
- this agent has a `pending`, unexpired offer.

In the same write it sets `assignedAgentId`, status `accepted`, marks this offer `accepted` and the other offers `withdrawn`. Because MongoDB applies one document update atomically, two agents tapping *Accept* at the same moment cannot both win:
- the second agent gets `409 Another agent has already accepted this enquiry`;
- the same agent tapping twice gets the enquiry back unchanged (idempotent);
- the losing agent immediately loses access to the enquiry details.

Both cases are tested in `tests/assignment.test.ts` and `scripts/e2e.mjs`.

### Rounds and concurrency

`assignment.rev` is bumped on every offers change. Round changes are conditional on the `rev` the process read, so a cron sweep, a lazy sweep and a rejection running together never start two rounds or overwrite each other (optimistic concurrency).

### Rejection

The agent must give a reason; it is stored on the offer and in the activity log. When every offer in the round is rejected or expired, the next round starts immediately — there is no need to wait for the timeout.

### Timeouts (sweep)

`sweepAssignments()` finds `offered` enquiries whose `roundExpiresAt` has passed:
- it marks their pending offers `expired`;
- then it runs the next round, or moves the enquiry to the manual queue after `maxRounds`.

It runs from:
- **`/api/cron/assignment`**, with the `Authorization: Bearer $CRON_SECRET` header. Schedule this every 1–2 minutes.
- **lazy sweeps** on admin/agent dashboard loads and enquiry creation, at most every 20 seconds per server process. This is a safety net for hosts without cron.

### Manual queue and admin control

Admin → Enquiries → *Manual queue* filter, then open the enquiry:
- **Assign agent** lists every approved or pending agent with distance and availability, nearest first, and can be searched by name. Any approved agent can be assigned, also when far away or offline. A pending agent needs **Approve & assign** (permission `agents.manage`).
- **Reassign** replaces the current agent. The previous agent is notified and loses access. A reason is required.
- **Restart auto-assign** clears the exclusions and runs a fresh round.
- **Cancel** requires a reason; the customer and the assigned agent are notified.

### Agent release

An assigned agent may *release* a job before the visit starts (accepted / on the way), giving a reason. The agent is then excluded and the enquiry goes back to auto-assignment, or to the manual queue when auto-assign is off.

## Customer's choice

The customer can choose an approved, available agent within 50 km while booking, or later from the booking page until someone accepts. That agent is offered the job alone. If they decline or do not answer in time, the normal rounds continue.

## Privacy during assignment

| Viewer | Sees |
|---|---|
| Offered agent (not yet accepted) | Enquiry id, area / city / PIN, property type, an **approximate** location (rounded, shown as a circle), distance / ETA, rent, duration, visit slot, services. **Not** the exact address, customer name, mobile, instructions or documents. |
| Agent chosen by the customer (not yet accepted) | Also the customer's name, mobile, exact address, map and instructions. **Not** documents. Access ends if they decline or the offer expires. |
| Assigned agent | Full details needed for the visit, plus documents. |
| Customer | Agent name, photo and verified badge after acceptance. The agent's mobile follows `privacy.agentMobileVisibility` (`after_accept` / `on_the_way` / `hidden`). The live location appears only while the agent is sharing. |
| Other agents / customers | Nothing (`404`). |

## Live location (consent-based)

- Tracking is **off** by default. It can only be started by the assigned agent, for an enquiry in `on_the_way`, `arrived` or `in_progress`.
- Accepting an offer starts sharing (the offer says so, and the browser asks for permission; refusing turns it off). For jobs assigned by an admin, tapping **I'm on the way** starts it if the box *Share my live location* is ticked (it is by default; the agent can untick it, and the browser asks for permission).
- The customer sees the distance, the approximate time and the live map at the top of the booking page. After 2 minutes without an update it says so. The agent's page must stay open.
- Maps use Google. When Google has no key or refuses it (quota, billing), all maps switch to OpenStreetMap (`src/components/maps/OsmMap.tsx`).
- Updates are refused unless tracking is active, and are rate-limited (`privacy.trackingMinIntervalSeconds`).
- Only the latest point is stored. There is no location history.
- Tracking stops — and the stored point is cleared — when:
  - the agent taps *Stop sharing*;
  - the enquiry is completed or cancelled;
  - the agent is reassigned or releases the job.
- Admins with the `agents.location` permission can see an agent's last consented location only while it is shared for an active job.
