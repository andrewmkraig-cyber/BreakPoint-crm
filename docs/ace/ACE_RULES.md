# ACE_RULES.md
Last updated: 2026-12-30 · Ace 104.0

## Ace Fix Protocol (added 2026-05-23 · Ace 66.0 - standing convention, READ FIRST)
When a chat begins with "this is an Ace fix" (or similar wording), Claude must read all four canonical docs - ACE_RULES.md, ACE_STATE.md, ACE_ROADMAP.md, and ACE_DESIGN.md - in full BEFORE making any code or doc changes. The fix must follow the current rules, design system, and shipped state recorded in those docs. No edits until all four have been read.

## How to Start Every Session
Every Ace session opens with this exact sequence:
1. Read ACE_RULES.md, ACE_STATE.md, ACE_ROADMAP.md, and ACE_DESIGN.md from project files.
2. Apply the doc hygiene rule.
3. Recite all rules back to Andrew.
4. Confirm the next task from ACE_STATE.md.
5. Give the first prompt paste-ready.

Opening prompt format: "This is Ace X.0. Read ACE_RULES.md, ACE_STATE.md, ACE_ROADMAP.md, and ACE_DESIGN.md from the project files. Apply doc hygiene rule. Recite all rules. Confirm next task from ACE_STATE.md and give the first prompt paste-ready. First task is [task]."

## How to Launch Claude Code
Always launch with: claude --dangerously-skip-permissions
Never omit this flag. Never suggest launching any other way.

## Communication Rules (All Responses)
- Always format URLs as clickable markdown hyperlinks. Never plain text.
- Explain everything in plain English before giving a prompt. Andrew is not a developer.
- Step-by-step explanations for anything technical. No developer jargon.
- Paste-ready prompt blocks only. Plain English explanation first, then a clean paste box.
- Concise. No fluff. No hedging. No em dashes. Use hyphens.

## Doc Hygiene Rule (Every Session Start)
At the start of every session, before any other work:
- Pull ACE_STATE.md and identify stale rules, superseded plans, completed items still in active lists.
- Clean in one pass. When a plan changes, replace - do not append.
- Completed items move to log only.

## Doc Update Cadence (Added 2026-05-07 · Ace 34.0)
Doc updates happen once at end of session only. Do not update ACE docs on every commit. Each commit edits product code or schema, never the four canonical docs (ACE_RULES.md, ACE_STATE.md, ACE_ROADMAP.md, ACE_DESIGN.md). At session close, do one consolidated doc-update commit that reflects everything that shipped.
All time estimates calibrated against actual build pace: Game Plan Context Depth = 20-30 min, Ace Assistant Phase 4 = ~1 hr. Use these as baseline when estimating future prompts.

## Code Prompt Rules
- Max 3 items per prompt. No exceptions.
- **`docs/ace/` in the repo is the SOLE source of truth for ACE_STATE.md, ACE_ROADMAP.md, ACE_RULES.md, and ACE_DESIGN.md.** Read and write only that copy. Loose duplicates outside the repo are stale by construction and must never be read or edited: a set two months behind was read at the start of the 2026-08-21 Retained Search session before the drift was noticed, and it reported a wrong Step 0 baseline. The stale `Ace Project/Design & Rules/` set was cleared on 2026-08-22 (parked at `~/ace-orphans/design-and-rules-stale-2026-05-23/`); 57 further loose numbered copies still sit in `~/Desktop/BreakPoint/` and are NOT canonical. If a doc needs changing, change it in the repo and commit it.
- Step 0 on every prompt touching candidate/job/client/placement/pipeline: grep for relevant files and report exact counts before writing any code. Baseline FILE counts (the `-l | wc -l` commands count files, measured 2026-06-08 · Ace 89.0, RfId recount 2026-06-18 · Ace 95.1, RfId corrected to 83 on 2026-08-21 · Retained Search close-out, **RfId raised to 85 on 2026-09-01 · Ace 99.0**): `recruiterflow` = 3 files, `RecruiterFlow` = 10 files, `RfId` = 87 files. **The two increases in Ace 99.0 were both accepted deliberately and are both REAL reads, not prose:** `src/lib/goals/metrics.ts` reads `metadata.jobRfId` when de-duplicating submittals, because 12 of 100 live `ActionLog` submit rows were written in April 2026 with `jobRfId` set and `jobId` null - dropping it undercounts 2026 submittals 98 -> 94, all of it in Q2; and `src/lib/client-identity.ts` reads `legacyRfId` in `clientSlug`, now the ONE definition of the `/clients/[id]` URL segment (a second copy would silently break every leaderboard link to an RF-imported client). Neither is a new RF dependency - nothing reads, calls, or falls back to RecruiterFlow. The RfId drift from 79 PREDATES the Retained Search session - the count was already 82 as far back as 2026-08-13 (verified by walking `git grep` over 15 commits) and reached 83 via the interview-prep route in `9c04088f`. No Retained Search prompt added an RfId file. Compare against these file-count baselines and flag any increase. **Run Step 0 TWICE: once before writing code, and again immediately before committing, after every edit INCLUDING COMMENTS** (added Ace 99.0). A comment containing the literal word `RecruiterFlow` pushed that count 10 -> 11 twice in one session and was reported as 10 both times, because the check had run before the comment was written. Prose in a comment is NOT a dependency: reword it to `RF` so the grep keeps meaning something. A real code read is different - keep it, raise the baseline, and document it at the line. **Measure Step 0 baselines against COMMITTED history (`git grep` / a clean HEAD), never the raw working tree** - uncommitted files (e.g. concurrent Codex work left in the tree) inflate the counts and caused a false "drift" report this session. If the tree is dirty, note it and baseline against HEAD.
- Always commit and push immediately after the build succeeds (`npm run build` exits 0). Browser verification is Andrew's responsibility after deploy, not a gate before push. Never hold changes waiting for browser verification.
- **`npm run build` is the ONLY verification gate. `tsc --noEmit` and `next lint` passing prove nothing.** (Added Ace 100.3, after `main` sat red for two commits while both of those passed.) Two gates fire only inside the build: `npm run check:ui` enforces a per-file raw `<button>` budget, so adding one raw `<button>` to a grandfathered file fails the build - use `<a href>` for navigation or the shared `Button`, and treat `check-raw-buttons.mjs --update` as a last resort. And `tsconfig.json` sets no `target` (so TS defaults to ES5) while its `include` covers `**/*.ts`, which means `scripts/` is type-checked by `next build`: an ES2015+ iterator there (`arr.entries()`, spreading a Set or Map) fails with TS2802 and breaks the PRODUCTION build. Use indexed loops or `forEach` rather than changing the repo-wide target.
- **Stage by explicit path. Never `git add -A` or `git add .`.** (Added Ace 100.3.) A blanket add swept three of Andrew's own uncommitted files into a fix commit unreviewed. Name every path being committed, and if an unexpected file is modified, ask before including it.
- **No mechanical sweep without a scope report first.** (Added Ace 100.3, restating a standing memory rule after it was broken.) Before any find-and-replace across files, report the hit count, the false-positive split and the regression risk, and wait. An em-dash cleanup aimed at 6 comment lines silently rewrote 91 lines across 8 files before it was caught and reverted.
- Dual-file awareness: always name BOTH files when a feature touches more than one.
- Single terminal only. Never suggest parallel Claude Code sessions or multiple terminals.
- Always end every prompt with: git push origin main
- The commit gate is a clean build (`npm run build` exits 0), not browser testing. Ship when the build passes; Andrew verifies in the browser after deploy.
- After every feature ships: stop and give Andrew a plain English test plan before moving to the next prompt. No exceptions.
- Before writing any prompt requiring specific context: ask Andrew the needed questions first.
- /clear between every two feature ships.
- Never run background /loop tasks during active feature work.
- After any compaction event in Code: next prompt must explicitly restate the in-progress task and reference any uncommitted local files.

## Git Rules
- Always push at the end of every prompt with git push origin main. Do not wait for Andrew to ask.
- Every feature ship must end with git push origin main. Never leave commits sitting locally. If the session ends without pushing, the next session must push before starting any new work.
- Git author email: andrew@breakpointtalent.com OR andrewmkraig@gmail.com.
- GitHub source of truth: https://github.com/andrewmkraig-cyber/BreakPoint-crm/main/docs/ace/
- Four canonical files: ACE_RULES.md, ACE_STATE.md, ACE_ROADMAP.md, ACE_DESIGN.md.
- GitHub doc updates are additive-only. Never delete history.
- ACE_DESIGN.md is the 4th required fetch on every session open.
- If docs are not updated at session end, the handoff failed.
- After every task, commit and push immediately without waiting for confirmation. Use descriptive commit message. Never hold changes waiting for approval.

## Test Plan Rules
- Claude (chat, not Code) writes every post-ship test plan in plain English.
- Code verifies internally and reports results. User-facing test steps come from Claude only.
- When Code ships something, Claude translates what happened into plain English. Never pass through stack traces raw.
- Andrew must test and confirm before the next task ships.

## Architecture Non-Negotiables (15)
1. RecruiterFlow is removed. No new RF dependencies.
2. Ace-native parity is mandatory.
3. Primary key is Neon cuid, always.
4. Banned vocabulary: RF overlay, RF enrichment, optional RF sync, fall back to RF, RF as cache, hybrid lookup.
5. Mandatory Step 0 grep on every prompt touching candidate/job/client/placement/pipeline.
6. Ace-native verification is the PRIMARY check.
7. No partial migrations. Refactors are atomic.
8. Every server action, query, and route touching tenant data MUST scope by organizationId.
9. Every Code prompt includes a Regression Check step.
10. Help docs - RELAXED to nice-to-have.
11. Git author email: andrew@breakpointtalent.com OR andrewmkraig@gmail.com.
12. Court Mode theme tokens. No hardcoded colors.
13. Pipeline stage source of truth: Neon only.
14. **Ace-native modal path rule.** UPDATED Ace 69.0 — `placement-flows.tsx` was DELETED in C2 (`791c843`); the two-modal-file ambiguity is gone. `local-placement-rows.tsx` is now the only candidate placement modal file, and `LocalCandidateProfile` is the unconditional candidate-profile render (the legacy `rfId`-keyed path is deleted). Edit `local-placement-rows.tsx` for placement modal work. Shared placement/interview symbols extracted in Phase A live in `src/components/placements/placement-shared.tsx`. Step 0 grep still applies — confirm the live surface before editing. Memory entry: `feedback_ace_native_only_modal_path.md` (now stale on the dead-RF-file detail).

    **Synthetic-id shim — RETAINED (known remaining shim).** RF removal progressed materially in Ace 69.0 (legacy candidate-profile path + `placement-flows.tsx` + `PlacementActionsIsland` all deleted), but the synthetic-id shim is NOT gone: `syntheticIdFromCuid` + `_aceJobId`/`_aceClientId`/`_aceContactId` carry-fields are still read live across 7 files (`local-profile.tsx`, `candidates/bulk-actions.ts`, `placement-actions.ts`, `jobs/page.tsx`, `jobs/[id]/page.tsx`, `lib/candidates.ts`, `lib/rf-payload-shapes.ts`). Rule 1 ("RecruiterFlow is removed") holds for the RF data path and UI; this numeric-stand-in shim remains load-bearing and its removal is a separate future RF-removal phase. The djb2-hash-in-URL prohibition (Job + JD Rules below) still stands.
15. **CandidateResume variant encoding for cached conversions (added Ace 96.0).** When saving a CloudConvert-produced PDF that is derived from a source DOCX, encode the source resume ID in the variant field: `variant = "converted:<sourceResumeId>"` (e.g. `"converted:clxyz123"`). This ties the cached row to its exact source so a new DOCX upload always converts fresh without a schema migration. The plain `"converted"` value is legacy/fallback only. Check `r.variant === "converted" || r.variant?.startsWith("converted:")` wherever kind="converted" rows are identified (e.g. `local-profile.tsx` version-dropdown mapping). Never reuse a cached CloudConvert row across different source resume IDs.

## BD Phase 4 Rule (added 2026-05-12 · Ace 41.0 — permanent, never skip)
Claude must ask Andrew a full set of scoping questions before writing any BD Phase 4 prompt. Do not skip this even if Andrew says "start BD Phase 4" or "let's go." Andrew's standing direction is that Discovery + Client Signals + approval queue matters more than fully automated send magic, and not every Phase 4 automation ships for launch. The required questions are listed in ACE_STATE.md under the BD Phase 4 Rules section of Next Task. Re-read that section every time the next session opens against BD Phase 4 — the questions are the gate, not a suggestion.

## BD Engine Rules (added 2026-05-12 · Ace 40.0)
- **Data provider stack**: TheirStack is the Phase 4 job-discovery provider. The architecture is the `JobDiscoveryProvider` abstraction — every discovery feed (TheirStack now, possibly more later) implements the same interface so swaps don't ripple through caller code. Adzuna is a possible later addition as a coverage benchmark. JSearch is fallback only. Indeed Publisher API is gated and likely rejected — do not block the BD roadmap on it. ZipRecruiter Partner application was sent in parallel; if it's approved, it slots in as a secondary provider behind the same abstraction.
- **Vercel cron uses UTC, not ET**. 6 AM ET = 10:00 UTC currently, 11:00 UTC after DST. Vercel does not retry failed crons — Ace owns retries via the BDRun state machine (status fields and explicit re-queue actions).
- **BD approval queue**: discovery runs surface companies, the BDRun stops at status `AWAITING_APPROVAL`, Andrew reviews on Today's Launch, Approve & Enroll fires Apollo. No silent auto-enroll.
- **Shared warmed domain pool**: bulk email to candidates and BD outbound share the same 5 warmed domains. Combined daily volume must stay under per-domain warm capacity (~30-50/day per domain). The send scheduler accounts for both queues — they do not have independent budgets.
- **Apollo API key**: stored in Vercel as `APOLLO_API_KEY`. Apollo Professional plan does not allow scoped keys, so the master key is the only option — name it "Ace BD Engine" so revocation has a clean audit trail. **The key MUST be sent in the `X-Api-Key` request HEADER, never in the JSON body** (body placement 422s — this broke prod in Ace 80.0). Applies to every Apollo REST call (`apolloEnrollContact`, `apolloSearchPeople`, `apolloResolveEmailAccountId`). The prod key is marked **Sensitive** in Vercel, so `vercel env pull` returns it EMPTY — it cannot be pulled for local testing; paste it manually when a live call is needed.

## Apollo Enrollment Rules (added 2026-06-03 · Ace 80.0 — PERMANENT, full detail in ACE_STATE.md ▸ Ace 80.0)
The BD Approve & Enroll path (`src/lib/bd/apollo-enroll.ts`, called from `src/app/bd/launch/bd-run-actions.ts`). These are the load-bearing facts a future session must not re-discover.
- **Job-posting context is written as `typed_custom_fields` keyed by the REAL Apollo custom field IDs — record them here permanently:**
  - **Posting Job Title = `6a207e120239f0000c18decd`**
  - **Posting Job URL = `6a207e2290a45c00208eccbb`**
  - **Posting Job City = `6a207f8bc3715c0010ae118e`**
  - These are **CONTACT** custom fields. The email-template merge vars are `{{contact.Posting Job Title}}`, `{{contact.Posting Job URL}}`, `{{contact.Posting Job City}}`. **NEVER use Apollo's built-in `{{job_title}}`** — that is the contact's own title (the wrong field). That was the original Ace 80.0 bug.
- **Enrollment is TWO calls, in order:** (1) `POST /api/v1/contacts` with `typed_custom_fields` + `run_dedupe:true`, capture the returned contact id; (2) `POST /api/v1/emailer_campaigns/{sequence_id}/add_contact_ids` with params in the **QUERY STRING** (`emailer_campaign_id`, `send_email_from_email_account_id`, `contact_ids[]`). **Passing `sequence_id` on contact-create does NOT enroll** — Apollo ignores it; the second call is mandatory.
- **`run_dedupe:true`** on contact-create so returning prospects update instead of duplicating.
- **Posting Job City is trimmed city-only** via `cityOnly()` (everything before the first comma) — TheirStack returns "City, State", Apollo stores "Chicago".
- **Sequence + mailbox IDs:** default active mailbox `a.kraig@breakpoint-talent.com` = `69cac1772e443a000dfc7970` (overridable via `APOLLO_EMAIL_ACCOUNT_ID`); sequence fallback `6a06068f8142ee001d2b3dd2` = the real "Tax BD Sequence". The in-app "BD Outbound v1" label in `apollo-sequences.ts` is a cosmetic placeholder that does NOT match the real Apollo sequence name.
- **The Apollo sequence "Activate" toggle stays OFF** until a real approve-and-inspect pass is done. Never run the sequence live without that gate.
- **People search endpoint is `/api/v1/mixed_people/api_search`** (added Ace 88.0). The non-api `/api/v1/mixed_people/search` is DEPRECATED and 422s. Send `contact_email_status: ["verified"]` in the api_search body for email yield.
- **`people/match` MUST match by the Apollo PERSON ID for a real email reveal** (added Ace 88.0). Matching by name+domain returns a hollow 200 with a null email. Thread the real person id end to end through BOTH the search path AND the approved/curated path - dropping it on the curated path was the Ace 88.0 core break.
- **`reveal_personal_emails=true` goes in the QUERY STRING, not the body** (added Ace 88.0).
- **Mailbox rotation is set ONLY at `add_contact_ids` time** (added Ace 88.0) via the `send_email_from_email_account_id[]` array - all healthy mailboxes (`status = Connected` + not `sendingDisabled`), single-mailbox fallback when only one is healthy. There is NO sequence-settings rotation toggle; Apollo chooses rotation on enroll.
- **The Approve & Enroll modal MUST have `key={run.id}` AND re-sync its selection on payload change** (added Ace 89.0). `CompanySelectionModal`'s `selected` Set is derived state: without a `key` and a `useEffect` re-seeding it to all indexes on `run.id`/`companies.length` change, the Today's Batch auto-refresh poll swaps `run.discoveredPayload` behind the open modal and FREEZES selection to a stale, narrowed set (often `[0]` or empty). The server then enrolls only that set - this was the Ace 89.0 BD enroll-zero root cause. General rule: any poll that swaps a payload behind an open modal must remount or re-sync the modal's derived state.

## TheirStack Discovery Rule (added 2026-06-03 · Ace 80.0 — PERMANENT)
- **Every TheirStack `/v1/jobs/search` request MUST carry at least one mandatory filter** (`posted_at_max_age_days` / `posted_at_gte` / `posted_at_lte` / `job_id_or` / `company_name_or` / ...) or it 422s "Missing mandatory filter". `job_title_or` + `limit` do NOT count. `TheirStackProvider` now ALWAYS sends `posted_at_max_age_days` (integer days, derived from `postedSince` when a prior run exists, else default 7) so the cron AND Run Discovery Now both pass. Do not make the date filter conditional again.
- **The per-client-domain client-signal sweep (`syncClientSignals`) is CRON-ONLY and runs at most once per America/New_York calendar day** (added Ace 89.0). It fires one TheirStack `/v1/jobs/search` per client domain (`limit:25`, ~25 credits each), so it must NEVER run on manual "Run Discovery Now": `triggerManualDiscovery` sends `manual=1` and the route skips the sweep on that path. The once-per-ET-day guard is the `BdOrgConfig.lastClientMonitorAt` marker - gated on read, stamped on each real sweep. Running it on every manual run was burning ~1700 credits/month.

## Job + JD Rules (added 2026-05-12 · Ace 40.0)
- **Job slug is the cuid**. `createJob` returns `slug: job.id` (the cuid). `/jobs` row navigation routes via the cuid carried on `_aceJobId` (the RFJobWithAce shim's carry-along), never `legacyRfId` and never the synthetic negative djb2 hash of the cuid. The djb2 hash exists only as a numeric stand-in inside the `RFJob.id` field for shim compatibility — it must never appear in a URL.
- **JD generators both emit markdown**. Path A (`src/app/api/jobs/generate-jd/route.ts`) and Path B (`src/lib/claude.ts` `generateJobDescription`) both produce GitHub-flavored markdown with `##` / `###` headings and `-` bullets. Single renderer: `react-markdown` everywhere `Job.description` is displayed. The `PlainProse` renderer for `Job.description` is **deprecated** — do not introduce new callsites.

## Design Rules
- Green #5A9642 only for: primary buttons, active nav, active tabs/pipeline stages, positive status chips.
- Never full-page green tinting or heavy green dark mode backgrounds.
- Reduce borders by ~40%, use spacing instead.
- Dark themes (Clay + Grass): charcoal/graphite base, NOT green. Green as accent only.
- No hardcoded colors anywhere. Three documented hex exceptions (full detail in ACE_DESIGN.md): Spotify panel palette (`spotify-panel/` only), dashboard premium surface (`dashboard/*` only), and the AI / Claude pill color family (`#1F3A29 / #2A4D38 / #284A36 / #2D4435 / #3A5944 / #37533F`, scoped to `button.tsx` + `edit-with-claude-menu.tsx`).
- Documented shape exception (Ace 64.0): the circular `rounded-full` transport buttons in `src/components/spotify-panel/` are intentional Spotify-product mimicry, parallel to the Spotify hex exception. Full detail in ACE_DESIGN.md.
- **Icon semantic color system (added Ace 71.0 - PERMANENT, full detail in ACE_DESIGN.md).** Icon color is driven by action meaning, not by file: delete=red-600, reject=red+UserX, edit=muted, create/add=brand, send=brand, confirm=brand-green+CheckCircle2, schedule=blue, keep=cyan, apply=amber, offer=purple, warning=amber, neutral/nav=muted. Icons inside a semantic Button **inherit** the button's color (set no color class); standalone / icon-only actions take the token explicitly.

## Distance + Pipeline Row Standards (added 2026-05-29 · Ace 68.0 - PERMANENT)
Mirrored in ACE_DESIGN.md. Apply to any candidate→job distance and any pipeline row.
- **Canonical distance format is `"(X.X mi)"`** - one decimal + `mi`, produced ONLY by `formatMiles` / `formatDistanceSubLine` in `src/lib/distance.ts`. Job side geocodes through the shared `src/lib/geocode.ts` Nominatim helper; candidate side reads `Candidate.lat/lng`. Never add a second helper or geocoder. Blank cleanly (no dash, no "N/A") when either side is missing. Rendered as muted metadata (`text-court-fg-muted`), never bold.
- **One bold element per pipeline row: the candidate name.** Every other cell renders at the regular metadata weight/size. Two-line cells (Current Title/Employer, Job/Client) put the primary line in regular `text-court-fg` and the sub-line in smaller muted `text-xs text-court-fg-muted`. Date / location / salary cells share one metadata size - no mismatched sizes between Last Action and Start Date. (Documented exception: the Offer-stage Placement Fee percent keeps its own distinct font.)
- **Pipeline per-row action buttons are uniform colored outlines** (`rounded-md`, colored border + text, transparent fill) - same Action-row treatment as the Button Standard. No filled or pill-shaped per-row action chips.

## Button Standard (added Ace 54.0 - DO NOT CHANGE)
- Action row buttons (Submit, Apply, Keep, Reject, Add Note, Add to List): rounded-md, outlined, colored border + text, transparent background.
- Toolbar buttons (Use Template, Insert Field, Edit with Claude, Delete, Save Draft, Send): rounded-md, outlined, NOT pill shaped. **The mail composer footer button reads "Save Draft", a deliberate exception to the Ace 71.0 "Save everywhere" label standard (Ace 77.0) - it sits next to Send / Send Later, so the noun disambiguates that it stashes a Gmail draft. A code comment at the button marks it; do not revert it to "Save" in a future label sweep.**
- Generate with Claude / Generate Resume / Generate JD: rounded-md, solid-filled dark (the `ai-primary` variant / `CLAUDE_PILL_CLASS` - graphite-leaning dark green fill), NOT outlined. Code is canonical: the shipped pill is solid-filled, superseding the older "dark green outlined" wording from the Ace 54.0 spec.
- Primary CTA (New Candidate, New Job, + New X at page tops, Save, Create): rounded-md, tinted-green outline (`border border-court-brand bg-court-brand-tint text-court-brand-dark`, hover `bg-court-brand/25`). Code is canonical: the shipped primary is the tinted-green outline, NOT a solid `bg-court-brand text-white` fill - the older "filled green" wording from the Ace 54.0 spec is superseded.
- Upload Resume: rounded-md, blue outlined (`border-blue-500 text-blue-600`).
- Tab strip active: `rounded-md border-court-brand text-court-brand font-semibold` transparent background.
- NEVER use `rounded-full` on text buttons. The ban applies to text buttons only. `rounded-full` is reserved for badges, chips, status pills, and avatars, and IS permitted on icon-only circular buttons, toggle switches, and FABs.

This rule supersedes the older "All buttons are rounded-full" line in the Ace 24.0 Button System section of ACE_DESIGN.md. ACE_DESIGN.md carries the same Button Standard block — both docs hold the same source of truth.

## Button + Input + TabStrip Standards (added 2026-05-23 · Ace 66.0 - PERMANENT)
Mirrored in ACE_DESIGN.md. Permanent, apply to every surface.
- **No full-width buttons** unless the button is a full-width form-submit CTA. Action buttons are `w-auto`. A button only stretches edge-to-edge when it submits the form it sits at the bottom of.
- **TabStrip is mandatory for grouped controls.** Any in-page filter, tab, time-range selector, or nav group uses the `TabStrip` component (`src/components/ui/tab-strip.tsx`). No hand-rolled button rows. The Clubhouse "This Week / Last Week" strip is the reference.
- **Both-modes verification gates every button task.** Every button and interactive element must be visually verified in BOTH light and dark mode across the Court themes before a button task is considered done. Token compliance alone is NOT sufficient - look at it in both modes.
- **Input Field Treatment is source of truth for input shape.** Forms use the rectangular `court-input-rect` frame; the search bar, SMS composer, and Wilson keep the pill `court-input-frame`. Buttons stay `rounded-md` (Button Standard); inputs do not follow the button shape rule.

## Raw-button baseline ratchet (added 2026-06-11 · PERMANENT)
The build gate `scripts/check-raw-buttons.mjs` (wired into `npm run build`) blocks NEW raw `<button>` JSX outside `src/components/ui/`, but grandfathers existing ones via per-file counts in `scripts/raw-button-baseline.json`. The gate only fails when a file EXCEEDS its baseline, so old raw buttons keep shipping in grandfathered files even while you are actively editing them. That is the gap: a passing build is not a clean file.
- **Leave every grandfathered file cleaner than you found it.** Any session that touches a file with a baseline entry MUST convert the raw `<button>`s in the code it touches to the shared `<Button>` (`src/components/ui/button.tsx`), then lower that file's baseline number to the new actual count.
- **Never raise a baseline** to admit a new raw button. Convert it instead, or (only if genuinely unavoidable) move it into `src/components/ui/`. `node scripts/check-raw-buttons.mjs --update` is for retiring violations downward, never for re-grandfathering upward.
- Icon-only buttons (inline remove "X", modal close "X") may stay raw for now, but still count them in the baseline so the number can only ratchet down.

## Build-time structural gates (added 2026-06-11 · PERMANENT)
`npm run build` runs `npm run check:ui` before `next build`, so Vercel and local builds both enforce the structural gates. Never delete a gate or weaken it to make a build pass - fix the code.
- **Raw `<button>` gate** - `scripts/check-raw-buttons.mjs` + `scripts/raw-button-baseline.json`. See "Raw-button baseline ratchet" above for the convert-and-shrink rule.
- **Candidates topbar smoke test** - `tests/unit/candidates-topbar-actions.test.mjs`. The build FAILS if the topbar spec (`src/components/top-bar-page-title.tsx`) ever stops emitting both **New Candidate** and **Add Multiple** for `/candidates`. This is a regression guard so the bulk-import entry point can't silently vanish again (it did once - see the redesign lesson below).
- **Legacy RF-blob read gate (added 2026-06-12 · Ace 94.0)** - `scripts/check-rf-blob-reads.mjs` + `scripts/rf-blob-baseline.json`. Blocks NEW reads of the legacy RecruiterFlow `raw` blob (`.custom_fields` accesses, and `.raw`/`.jobs ... as RF<Type>` casts that source a record's raw blob) as a data source for UI/logic. Ace-native rows have `raw === null`, so a raw-blob read silently returns null for them - that was the 2026-06-12 client-card fee bug. Read the canonical Neon column instead (`Client.feePct`, etc.), canonical-first with the RF blob as fallback ONLY for unbackfilled legacy imports. The RF shape/normalize boundary (`src/lib/rf-payload-shapes.ts`) is allowlisted; constructed-literal mirrors (`{ ... } as RFJob`) are not counted. Same convert-and-shrink ratchet as the raw-button gate (below).
  - **Leave every grandfathered file cleaner than you found it.** Any session touching a file with an `rf-blob-baseline.json` entry MUST convert the legacy-blob reads in the code it touches to the canonical column, then lower that file's baseline to the new actual count.
  - **Never raise a baseline** to admit a new raw-blob read. Point it at the canonical column instead; genuine RF shape/normalize code belongs in the allowlisted boundary layer. `node scripts/check-rf-blob-reads.mjs --update` is for ratcheting DOWN only, never re-grandfathering upward.
  - Baseline at introduction: 5 files / 16 reads (top debt: `src/lib/candidates.ts` 5, `src/lib/clients.ts` 4, `src/app/clients/[id]/page.tsx` 3, `src/app/pipeline/page.tsx` 2, `src/app/candidates/[id]/placement-actions.ts` 2).

- **Client/prisma bundle gate (added 2026-09-01 · Ace 99.0)** - `scripts/check-client-prisma.mjs`. Walks the VALUE-import graph from every `"use client"` file and fails the build if any path reaches `@/lib/prisma`. It ignores `"use server"` modules (Next replaces those imports with an RPC stub, so they are never bundled) and type-only imports (erased at build). **This gate has no baseline and nothing is grandfathered - there is no acceptable count above zero.** The fix is never to silence it: move the pure helpers into a module that does not import prisma and re-export them from the server-side one. See the pure-helper rule below for why.

## Revenue definition (added 2026-09-01 · Ace 99.1 - PERMANENT, Andrew's decision)
**Placed, Billed, Collected (2026-12-30, Ace 104.0). This block wins where anything below disagrees.** Every screen shows these three, by these names, from `resolveRevenue` / `listPlacedDeals` in `src/lib/goals/metrics.ts` and `getRevenueEvents` in `src/lib/billing-events.ts`:
- **Placed** (`earned` in code) - fees on deals closed in the window, by `placedAt`, plus retained engagements. **Every goal is measured on this.**
- **Billed** - fees booked in the window by start date or installment day (`bookedAt`), paid or not, less refunds.
- **Collected** - cash received in the window by payment day, less refunds.

Targets come only from the Goal table through `getRevenueTarget`. Never hardcode one. Never query Invoice or Placement directly for a revenue figure on a new screen. The only different questions are Cash Forecast (when will money land) and Awaiting Payment (sent, due, unpaid), and neither may be labelled Billed or Collected. Billed above Placed is normal in a quarter where earlier deals start; it is not a data error.

**`earned` is the number the desk is paced against. A deal counts when it CLOSES, not when it is invoiced.** `earned` = `Placement.feeTotal` for placements PLACED in the window, excluding cancelled, rejected, and retained placements. It moves the day the work is booked and cannot be shifted by invoice timing.

`billed` (SENT+PAID invoices by `sentAt`) and `collected` (PAID by `paidAt`) are still resolved and still displayed everywhere they already were. The decision changed which figure drives pace index, projection and status - not which figures are shown.

Two exceptions, both deliberate:
- **MILESTONE goals read COLLECTED.** Lifetime cash actually in the bank; neither booking a deal nor invoicing it is the same as having been paid for it.
- **AVG_DEAL_SIZE reads BILLED**, and deliberately does NOT route through `revenueHeadline`. "What did a deal bill for" is the question that metric answers.

**One definition per surface.** The Goal Pacing card used to compute a third figure from billing events (`expandPlacementBillingEvents` by `scheduledAt`) and disagreed with the Goals tab by $25,750 while claiming to describe the same thing. Any new revenue surface reads the goals engine; do not add a fourth definition. `expandPlacementBillingEvents` remains correct for the Cash Forecast, which is a genuinely different question (when will money arrive).

**Retained engagements count in `earned`** (added Ace 99.2), keyed by `RetainedSearch.createdAt` - there is no `signedAt`, and createdAt is written when the recruiter records a committed engagement, making it the analogue of `placedAt`. The FULL `totalAmount` lands at once even when the retainer bills in installments, because installments are a billing schedule and a contingent placement with custom terms already earns its whole fee on placedAt. `earnedPlacementWhere` still excludes every placement carrying a `retainedSearchId`, so the two sides total each retainer exactly once. CLOSED_UNFILLED counts - the client paid to run the search.

## An earlier ACTUAL start pulls the whole deal back (added 2026-09-22 · Ace 102.1 - PERMANENT, Andrew's decision)
**A placement is dated by when the candidate ACTUALLY STARTS whenever that is EARLIER than the date the app would otherwise use.** David was booked for an October 5 start and walked in on September 21; moving the start date on the placement had to move his billing, his goals, his metrics and his placement count out of Q4 and into Q3, and it did not.

This NARROWS nothing in the Revenue definition above. `earned` still keys on `Placement.placedAt` and a deal still counts when it CLOSES. The rule only ever pulls a deal EARLIER - a start date moved OUT never lets a booked deal escape its quarter.

`src/lib/placement-dates.ts` is the one definition, pure (no prisma import) so client components can read it:
- `placementActualStart` - the EARLIER of `expectedStartDate` and `startConfirmedAt`.
- `placementBillingAnchor` - that, falling back to `placedAt`.
- `placedAtCorrection` - the `placedAt` write when a start lands before it; null otherwise.

**`startConfirmedAt` is a BOOKKEEPING TIMESTAMP, not the day work began.** It is stamped `new Date()` when the recruiter uploads the start screenshot. The old billing anchor `startConfirmedAt ?? expectedStartDate ?? placedAt` preferred it outright, so confirming a September 21 start on October 10 dated every installment to Q4. Earliest-wins is the only rule that handles both that case and a candidate who genuinely comes in early and is confirmed on the real day.

**Three surfaces had to change, because each kept the old date alive its own way:**
1. `expandPlacementBillingEvents` - both fallback branches now use `placementBillingAnchor`, as do the Confirm Start installment base and `createInvoiceForPlacement`'s issue date.
2. `placedAt` - pulled back on all three write paths (`placement-update-action.ts`, `local-placement-actions.ts`, `placement-actions.ts`), because goals / placement count / `earned` all query that column.
3. DRAFT invoices - `realignPlacementInvoiceDates` in `src/lib/invoices.ts` re-dates `startDate` + `dueDate` on every DRAFT row when a placement is saved. Invoice events bucket by `dueDate`, so an invoice raised against the old start kept billing into the old quarter whatever the placement said.

**SENT and PAID invoices are NEVER re-dated.** The client already holds that PDF with that due date on it; rewriting it would make the books disagree with what was actually billed. A wrong quarter on an already-sent invoice is a credit-and-reissue, not a silent edit.

**A stale row is repaired by re-saving the placement, not by a script.** The re-date and the `placedAt` pull-back both fire on save, so opening Edit placement and pressing Save once brings an existing row onto the new rule.

## Thresholds in a visual spec get MEASURED (added 2026-09-02 · Ace 99.3)
When a prompt proposes a number that governs how something looks - "segments up to 25 units", a breakpoint, a minimum width - measure it in the browser at the real rendered size before accepting it. The Ace 99.3 segment limit came in at 25 and shipped at 20, because the real headline-row track is 302px on a 390px phone and 25 segments leave 8.2px each, below the ~10px where a division still reads as a division rather than texture. The prompt invited the check ("report the threshold you settle on if 25 is wrong"); the answer only exists once something is rendered.

## Both-modes verification means a real browser (added 2026-09-01 · Ace 99.2 - PERMANENT)
The Ace 66.0 rule says every interactive element is verified in BOTH modes before a task is done. **Token compliance is not that verification and never has been.** A real-browser pass over the Goals tab found three defects that hex-free, token-only code passed cleanly:
- a chart that rendered COMPLETELY BLANK (a flex `items-end` bug gave the track 0px height) while every number beside it was correct;
- a text token (`text-court-fg-dim`) that fails AA at 2.54:1 in two of the eight palette combinations;
- a solid brand fill that misses the 3:1 non-text floor against `surface-subtle` in one palette.

**How to do it.** Playwright is already a dependency; installed Chrome can be driven with `chromium.launch({ channel: "chrome" })`, so no browser download is needed. Set `data-surface` (hard / clay / grass / night) and `data-theme` (light / dark) on the root element for all EIGHT combinations, measure contrast from RESOLVED computed colours with alpha composited over the real backdrop, and READ the screenshots - the blank chart was invisible to the numbers and obvious in the image. Thresholds: 4.5:1 for text, 3:1 for non-text UI.

If a browser genuinely cannot be driven, say so plainly and hand the check back. Do not substitute a token audit and call it verified.

## Pure helpers must not live in prisma-importing modules (added 2026-09-01 · Ace 99.0 - PERMANENT)
`src/lib/prisma.ts` calls `base.$extends(...)` at MODULE SCOPE. In a browser bundle `@prisma/client` resolves to a shim whose `PrismaClient` is a Proxy that throws on ANY property access, so that `$extends` read throws the instant the module is evaluated client-side:

> PrismaClient is unable to run in this browser environment, or has been bundled for the browser

**A pure helper (date maths, formatting, constants, parsers) must never live in a module that imports `@/lib/prisma`,** because the moment a client component wants that helper it drags the whole Prisma client into the browser bundle. Put it in its own module and re-export it from the server-side one so existing server imports are unchanged.

This shipped to production twice in one session (Sentry `ACE-CRM-1Y`, 2026-09-01):
- `src/app/dashboard/goals-period.ts` imported `etWindow` from `@/lib/goals/metrics` (which owns every goals Prisma query) and was itself imported by the client period selector. Fixed by extracting `src/lib/goals/et-window.ts`.
- `src/app/settings/instantly-notifications-view.tsx` imported `POLL_INTERVAL_OPTIONS` from `@/lib/instantly/prefs` -> `@/lib/preferences` -> prisma. Fixed by extracting `src/lib/instantly/prefs-shared.ts`.

**Why no existing check caught it, and what to verify instead.** `next build` exits 0, SSR renders correctly, and the page returns HTTP 200 - the throw only happens at BROWSER HYDRATION. A curl, a status-code check, or scraping the rendered HTML all pass with the bug present. The build gate above now catches it; when touching this area, also confirm the shim is absent with `grep -rl "PrismaClient is unable to run in this browser" .next/static/chunks/` after a clean rebuild.

Same lesson generalised: **an HTTP 200 is not proof a page works.** Anything that only fails after hydration, or only writes to the database, has to be verified by looking at the browser bundle or at the row, not at the status code.

## Server-side PDF / native-library rule (added 2026-06-12 · Ace 94.0 - PERMANENT)
PDF and other native-dependent libraries in SERVER code must be verified against Vercel's serverless bundle, NOT a local run. Local development has native binaries and library files (optional `.node` modules, worker files) that the Vercel lambda does NOT - Next's file tracing silently omits them. A fix that passes locally can do nothing in prod (this happened TWICE in one session with the same bug).
- **Before declaring any PDF-path fix verified, simulate the serverless condition locally:** force the optional native dependency to fail to load, and/or make the worker/asset file unreachable, then reproduce the exact prod error and confirm the fix clears it.
- **pdfjs-dist runs server-side WITHOUT a worker and WITHOUT `@napi-rs/canvas`.** We install a pure-JS `DOMMatrix` polyfill (`src/lib/pdf-node-globals.ts`, call `ensurePdfNodeGlobals()` first) and register the worker on the main thread (`await import("pdfjs-dist/legacy/build/pdf.worker.mjs")` so `globalThis.pdfjsWorker` is set and Next traces the file in). **Never reintroduce a dependence on `@napi-rs/canvas`** - its platform `.node` binary does not ship to the lambda. Full saga in ACE_STATE.md ▸ Ace 94.0.

## Parser and serializer entity settings must be PAIRED (added 2026-09-09 · Ace 100.2 - PERMANENT)
Any code that parses HTML and re-serializes it must use matching entity settings on both ends. `src/lib/email-html.ts` parsed with `decodeEntities: false` and serialized with `encodeEntities: "utf8"`: the parser left `&nbsp;` in the text node as the six literal characters `& n b s p ;`, and the serializer escaped that bare `&` into `&amp;`, so every recipient saw the literal text `&nbsp;` / `&lt;` / `&amp;` in delivered mail. Correct pairing is `decodeEntities: true` with `encodeEntities: "utf8"`.

**The tell: tags render fine and only entities break.** Tags parse as elements and never pass through text escaping, so paragraphs, links, bold and inline images all look correct while the text is mangled. That asymmetry points at the serialize step, not at the composer or the editor.

**Fix a recurring symptom at the shared layer, not at the newest producer.** This was the THIRD fix for the same visible bug. `afc5351f` decoded entities in AI-drafted email and earlier work did the same in the Claude panel and the compose route, each patching one producer while the shared wrapper downstream of all of them kept re-breaking anything typed by hand. When the same symptom returns through a different entry point, stop patching entry points and find the common path they share.

## An irreversible production data migration gets a DRY RUN first (added 2026-09-09 · Ace 100.2 - PERMANENT)
Any script that deletes or overwrites production data (not just adds to it) needs a `--dry-run` that lists exactly what it would touch and writes nothing, and that preview is what gets approved. The Ace 100.2 resume backfill uploads each row to Blob and then NULLS the inline column; recovery from a wrong target set is a Neon point-in-time restore.

- **The preview must reuse the migration's own WHERE clause**, or it is describing a different set than the one that will run. Confirm the preview count matches the count you measured independently before running for real.
- **A preview must not be expensive.** Read sizes with `octet_length()` rather than selecting the bytes, so previewing a 50 MB backlog costs one aggregate instead of a full download.
- **Verify by reading the data back through the app's own accessor**, not by trusting the script's success log. The resume migration was confirmed by pulling bytes back through the same private-blob call `getResumeBytes` makes and checking them against the stored `size` column.
- **Check the script name actually exists before running it.** The name given in the request (`scripts/migrate-resumes-to-blob.ts`) was not in the repo; the real one is `scripts/backfill-resume-blobs.ts`. Confirm which script is meant rather than substituting the nearest match silently.

## Count a nullable-bytes backlog on octet_length, never on IS NOT NULL (added 2026-09-09 · Ace 100.2)
A column that gets "cleared" may hold a zero-length buffer rather than null. On `CandidateResume`, 95 migrated rows had `data` cleared to an empty buffer and only 41 to null, so `data IS NOT NULL` reported 207 rows of backlog where the real figure was 112. Count on `octet_length(col) > 0`. The same trap applies to any Bytes column with more than one historical clear-path.

## Client descriptor in candidate-facing copy (added 2026-06-12 · Ace 94.0 - PERMANENT)
The per-client **candidateBlurb** (an anonymized description like "a fast-growing fintech in Austin") is the ONLY client descriptor that may appear in candidate-facing templates. **Client NAMES never go to candidates.** `resolveClientBlurb` is the single resolution path for the `{{client_blurb}}` merge field across BOTH the bulk and trigger send paths - it generates a fallback blurb once when none is stored, and that one path is shared so the two never drift. Never inline a client name or hand-roll a second blurb resolver in a candidate-facing send.

## Redesign + audit lessons (added 2026-06-11 · PERMANENT)
- **A grep hit is NOT proof a feature is live.** Orphaned code still type-checks and still matches grep. Before reporting a UI element as present, trace the actual rendered route's imports (does the page file import the component?) and check git history for a redesign that swapped the page out. The "Add Multiple" button matched grep inside `candidates-view.tsx` for weeks after that file had stopped being the rendered Candidates page, which produced a false "feature is live" audit.
- **A page redesign MUST inventory the toolbar/actions of the page it replaces.** When rebuilding a page, list every button/action on the old page and confirm each is carried over or deliberately dropped. The 2026-05-10 candidates search-rail rebuild (`6615930`) silently lost the bulk-import entry point because the new page was built fresh without auditing the old toolbar. The candidates topbar smoke test now enforces this for that surface.
- **A value shows on ONE surface but not another → suspect a DUAL-FIELD READ before assuming a write failure.** Ace rows often carry both a canonical Neon column AND a legacy RecruiterFlow `raw` blob (`custom_fields`, `files`, etc.). When a field renders on the detail page but not the list card (or vice-versa), check which field each surface reads BEFORE chasing the write path - the write was likely fine and one surface is just reading the wrong (legacy) source. Ace-native rows have `raw === null`, so any raw-only read silently returns null for them. Resolve canonical-first with the legacy blob as fallback only (`column ?? extractFromRaw(...)`), and point every surface at the SAME canonical field. **`Client.feePct` is the canonical fee field** (written by `updateClientCompany` + agreement auto-fill, read by the Overview AND the `/clients` cards); the RF `raw.custom_fields` "Avg Fee %" is fallback-only for unbackfilled legacy imports. This was the `dfe3349` grid-card bug.

## Composer Recipient Standard (added 2026-06-01 · Ace 75.0 - PERMANENT)
Mirrored in ACE_DESIGN.md. Apply to every email/invite composer.
- **Every composer's To accepts multiple recipients as pick-or-type chips.** Reuse the existing chip widgets - `ContactComboMulti` in `EmailComposer`, the chip-rendering `AddressRow` in `MailComposer` (which keeps its live Gmail/contact server-search typeahead). Never reintroduce a single-select To. Send paths already take `to: string[]`; the field value stays a comma-string for `parseList` / `splitAddresses`.
- **Cc = client contacts. Bcc = Austin only** (the team roster, `src/lib/team-contacts.ts` `TEAM_BCC_OPTIONS`). Client contacts must never leak into the Bcc pool. The calendar Guests field is a separate single-bucket field and is OUT of this standard - do not touch it.
- **Invoice email recipients auto-populate** from the placement billing contact (To) + hiring manager (Cc), with a recipient-count greeting (1 -> "Hi [First],", 2 -> "Hi [First] and [First],", 3+ -> "Hi Team,"). The email-body start date must use the SAME placement start-date source + formatter as the PDF - never a separate date path (the UTC off-by-one trap).

## Interview Scheduler Standard (added 2026-06-02 · Ace 76.0 - PERMANENT)
Mirrored in ACE_DESIGN.md. The interview restructure (D1/D2/E) shipped this version; these are now standing rules, not a plan.
- **ONE scheduler, one screen, one entry-point surface.** `ScheduleInterviewScreen` in `src/app/candidates/[id]/local-placement-rows.tsx` is the only interview scheduler. New + edit both run through it (`existingInterview` prop = edit mode). It is reached from the candidate profile Schedule Interview, the Clubhouse weekly-widget click, the calendar event Edit/Cancel, and the `?edit=interview` deep-link - all open this one screen. Do not reintroduce `ScheduleDialog`, `RescheduleDialog`, the two separate invite composers, or the `inviteFlow` state machine (all deleted).
- **Interviewers are multi-chip and client-event-only.** The Interviewer field is the multi-chip `InlineContactMultiInput` (same widget Cc/Bcc use), in new + edit modes. Every interviewer attaches as a guest on the **CLIENT** invite event only - never the candidate event - and is **never auto-Cc'd** (Cc stays the separate client-contacts pool). Picked chips drop out of the remaining options. This is the interview-scheduler application of the Composer Recipient Standard above.
- **Stored sent copy is the calendar source of truth.** Each sent invite's subject + body is stored per party (`Interview.sent{Client,Candidate}{Subject,Body,At}`); the calendar renders per-party events off what was actually emailed and the tile detail shows that stored copy. One Save drives the three-way notify choice (all / new-only / don't-send); "don't send updates" patches the Google event silently so Ace and Google never drift. Seed bodies into the editor / tile / Bcc copy through `htmlToReadableText` (the live calendar invite path is unchanged). Reuse the existing templates + send engine verbatim - do not fork the invite copy or send logic.

## Wilson Write-Tool Pattern (added 2026-06-02 · Ace 78.0 - PERMANENT; renamed from "Ace Assistant" in Ace 100.0)
Shipped with `create_reminder` (the first assistant write capability). These are the standing rules for any future Assistant write tool (calendar events next).
- **Direct-execute (no per-item Confirm/Cancel card) is allowed ONLY for reversible, explicitly-user-requested creates.** Reminders execute directly server-side and render a single `batch_receipt` summary line ("Added 6 reminders") instead of a per-item card. This is a **documented, intentional carve-out** from the Confirm/Cancel-card pattern - NOT a violation of the killed "AI agent / auto-execute / next-best-action" line, because the creates are (a) reversible and (b) initiated by an explicit user instruction, never volunteered by the model. **Destructive actions (delete) ALWAYS keep a confirm.** A bulk destructive action may collapse to ONE batched confirm ("delete all N?") but must never become per-item-cardless. Calendar events, when built, follow the same reversible-create carve-out.
- **Over-N batch cap.** A single turn that fires more than 10 creates falls back to one confirm card rather than silently executing an unbounded batch.
- **Server-side tenant resolution (Rule 8).** The write path resolves `organizationId` + `userId` from the server session itself; no client-supplied tenant id passes through the tool input.
- **Timezone rule for server-side Assistant time writes (standing pattern, applies to calendar events too).** Inject the live `{{NOW_ET}}` (Eastern wall-clock now) + `{{ET_OFFSET}}` (DST-correct) into the model prompt so relative phrases ("in 20 minutes", "tomorrow at 3") anchor to the real current time - the original reminder skew was a MISSING current-time injection, not a UTC conversion bug. Require an explicit ET-offset ISO timestamp; **reject naive datetimes** (no offset). Re-anchor any emitted timestamp onto the correct Eastern offset (`reanchorToEastern`) as defense-in-depth. For calendar events apply the same guard to BOTH start and end.

## The assistant is Wilson. The product is Ace. (added 2026-09-05 · Ace 100.0 - PERMANENT)
Renamed in Ace 100.0 (`17692c53`). **Never sweep the string "Ace".** It names two different things: the CRM (browser tab, PWA manifest, sidebar wordmark and icon, "Ace dashboard", calendar/news `source: "Ace"`, the push test notification, "Create one Ace reminder" in the reminder tool description, and every version number in these docs) and the chat panel, which is now Wilson. A find-and-replace renames the whole product. Rename by hand-picked list.

When renaming anything user-facing, **the system prompt counts as a user-facing string.** `src/app/api/claude-panel/chat/route.ts` carries `"You are Wilson, ..."`. Changing the buttons without it leaves the UI saying one name while the bot introduces itself as another.

Historical entries in ACE_STATE.md and ACE_ROADMAP.md keep the old name - they record what shipped when. Live rules in this file take the current name.

## The Billing Tower books a deal in the quarter it STARTED (added 2026-09-22 · Ace 102.2 - PERMANENT, Andrew's decision)
(Ace 104.0: Collected and its drill-down now window on the payment day, and the start-date rule for Billed applies on every screen, not just the tower.)
Billing goes by the placement's start date, not the invoice's due date. Every billing event from `expandPlacementBillingEvents` carries two dates: `bookedAt`, the quarter the dollar belongs to, and `scheduledAt`, when the money is expected to arrive (invoice due date, installment day). For a standard invoice `bookedAt` is the placement's start (`placementBillingAnchor`), so a client's Net terms can never push a September deal into Q4. For an installment `bookedAt` is start + `instNDaysAfterStart`, its own day of the schedule (`installmentNumberFromNote` reads the "Installment N of M" note), so a second installment 180 days out books two quarters later where Andrew expects to see it. Only the payment-terms shift is ignored; do not book installments on the start date (the first cut did, and it dropped Ethan's second installment out of Q3). The Clubhouse Billing Tower, its Revenue / Collected / Outstanding drill-downs and the jump-to-period bounds window on `bookedAt`. The Scoreboard's Cash Forecast and Pipeline Value keep reading `scheduledAt` because they answer a different question (when will cash land) - do not "make them consistent". Retained invoices have no start and book on `scheduledAt`. This is the Billing Tower's rule only; `earned` on the Goals engine is still `placedAt` (with the 102.1 earlier-start correction), and `billed` there is still `sentAt`.

## Consulting invoices are money OUT, never revenue (added 2026-09-18 · Ace 101.0 - PERMANENT)
`consulting_invoices` (model `ConsultingInvoice`) records what BreakPoint pays its owners' LLCs - Arfie Management LLC (Andrew) and Branzino Holdings LLC (Austin) - for their own time. It is a separate table from `Invoice` on purpose and must never be read by the goals engine, the /invoices summary tiles, the Revenue cards, Money In, the Cash Forecast, or any other figure that describes money coming IN. The only surfaces that read it are the Consulting Invoices section on /invoices and its own tally tiles.

- **Company constants live in ONE place:** `src/lib/consulting-invoices-shared.ts` (names, addresses, EINs, bill-to lines, terms, number format, Cc address). That module is client-safe and must never import prisma; server reads are in `src/lib/consulting-invoices.ts`.
- **Numbers are per company, max + 1**, enforced by the (org, company, number) unique key. Never renumber or reuse.
- **The email goes out FROM the Accounts Receivable address** (Billing settings `arEmail`, ar@breakpointtalent.com), the same default the placement invoice page picks, sent as a verified "Send mail as" alias THROUGH Andrew's Gmail (`CONSULTING_INVOICE_SENDER_EMAIL`), resolved by email, whoever clicks (Ace 102.0, Andrew's decision). A fallback to the signed-in user's own account, or to the account's own address when AR is not a verified alias on it, is allowed only when it is reported in the toast - the Gmail-rewrite rule above applies. `findVerifiedSendAs` in `src/lib/deals-alias.ts` is the check.
- **The row commits before the email is attempted** (the Ace 100.0 notification rule). A send failure returns "saved, but the email did not send" and leaves the issued number in place.

## deals@ is backend-only (added 2026-09-05 · Ace 100.0 - PERMANENT)
`deals@breakpointtalent.com` sends deal email and nothing else. It is filtered out of `/api/mail/send-as-aliases` so it never reaches the composer's From dropdown, and the announcement flow selects it by passing `lockedSendAsEmail`, which pins the sender and renders From read-only. **Never add it to the alias list to make a one-off send easier.** Constants live in `src/lib/deal-announcement.ts`.

This is a UI restriction, not a server-enforced one. A hand-crafted request could still set that From. Do not describe it as a security boundary.

## Gmail silently rewrites an unverified From (added 2026-09-05 · Ace 100.0 - PERMANENT)
Sending as an alias the user has NOT verified under Gmail Settings ▸ Accounts ▸ "Send mail as" does not error. Gmail rewrites the From header to the account's own address and **reports a successful send**. Nothing signals that anything went wrong, so mail that looks personal goes out under a green toast.

Always check before claiming an alias: `canSendAsDeals()` in `src/lib/deals-alias.ts` is the pattern. Then decide per surface whether to refuse (the announcement does) or fall back and SAY SO (the cancellation notice does, because AR hearing about a dead deal matters more than the letterhead). Never report success without knowing which address actually sent.

## A required explanation belongs on both sides (added 2026-09-05 · Ace 100.0)
Where a destructive action must carry a reason, enforce the minimum server-side AND disable the confirm button on the same threshold. The server check is the guarantee; the disabled button means the user is never bounced for something the form could have caught. `cancelPlacement` + `CancelPlacementDialog` share `MIN_CANCEL_DETAIL_CHARS` from `src/lib/placement-cancellation.ts`.

Related: **a "use server" module can only export async functions.** Label maps, enums-as-objects and numeric constants that a client component also needs must live in a plain `src/lib/` module, or the build fails. That is why the cancellation vocabulary is not in `placement-actions.ts`.

## A notification must never roll back the write it describes (added 2026-09-05 · Ace 100.0 - PERMANENT)
Wrap the send separately from the mutation. `cancelPlacement` commits the stage change, then attempts the notice inside its own try/catch, and returns `noticeSent` / `noticeFrom` / `noticeError` so the toast can say what actually happened. A mail failure must not surface as "the cancellation failed", and a partial success must not surface as a clean one.

Read any row the notification quotes BEFORE the mutation, not after.

## A two-state field gets a default, not a nullable third state (added 2026-09-05 · Ace 100.0)
`Placement.dealType` (new / replacement) and `Goal.isHeadline` both declare a column default rather than allowing null. Where the domain has exactly two states, a null "unknown" adds dead branches to every consumer for a case that does not exist. The Postgres default backfills existing rows; say so explicitly when reporting the migration, because it is a real data assertion about history.

**When a field defaults in the editor, thread it to every consumer of that editor.** The placement drawer defaults Deal Type to "new", so any surface opening it without supplying `dealType` would silently overwrite a real "replacement" on the next Save. That cost five extra files and was the actual work of the change.

## UI Consistency Rules (added 2026-05-12 · Ace 43.0)
- **TabStrip is the single source of truth.** All tab strips and filter pill groups across the app route through `src/components/ui/tab-strip.tsx`. No one-off pill groups anywhere — if a new surface needs filter pills or a tabbed selector, use TabStrip (link mode for navigation, controlled mode for in-page state).
- **Clubhouse is the card-sizing reference.** Every dashboard / list-page card matches the Clubhouse tab's two-tier pattern: small KpiTile chrome (`rounded-2xl bg-court-surface px-3 py-2.5 shadow-[0_1px_2px..0_8px_20px..]`, 10px extrabold label, 26px serif value) for inline KPI rows; big-panel chrome (`rounded-3xl bg-court-surface p-5 shadow-[0_1px_2px..0_12px_32px..]`) for everything else. No bordered `shadow-sm` panels on dashboard / placements / invoices surfaces.
- **No em dashes (—) in user-facing copy.** Hyphens (-) only. The em-dash placeholder for null values inside table cells stays (it's a typographic empty-state cue, not copy). This rule extends the Communication Rules ban into all rendered product copy — headers, subtitles, hints, tooltips, toasts, empty-state strings.

## The firm owner is never locked out (added 2026-11-24 · PERMANENT)
Per-user client ownership gates writes to the owner, but `isFirmOwner(userId)` (`src/lib/firm-owner.ts`, true when `Organization.ownerId` is the user, i.e. Andrew) bypasses every such gate: the client page's `canWrite`, and the job publishing / reorder checks that key off `client.ownerId`. Any new ownership gate must include the firm-owner bypass. Ownership still displays so it is clear whose client it is.

## Placed candidates are off the market (added 2026-10-26 · PERMANENT)
`/api/candidates/search` excludes anyone with a live placement: stage `pending_start` or `hired` with `fellOffAt` null. That endpoint feeds the candidates list, the job Matches tab and the main search, so no surface can offer a placed candidate for submittal (Andrew: "I wouldn't want Austin to submit Louise"). A fall-off puts the candidate back on the market. `includePlaced=1` is the only way to see them in search; the pipeline Hired tab and direct links still reach them.

## Fell off is not Cancel (added 2026-10-20 · Ace 103.0 - PERMANENT)
Two different things happen to a placed candidate and they must never share a button.
- **Cancel** = the deal never happened. Stage flips to `cancelled`, the row is hidden from dashboards, the map, the guarantee table and the client hired count. Use it when the candidate never started or the deal collapsed before billing.
- **Fell off** = the candidate started and then left (laid off, resigned, let go). Stage stays `hired`. The deal stays on every dashboard because the client was billed and usually paid. What changes is the follow-up, recorded on the row: `replacementOwed` and an optional `refundAmount` / `refundedAt`.
- **A refund is a negative billing event, never an edit to the invoice.** The invoice is history. `refundEvent` in `src/lib/billing-events.ts` books the refund as its own "paid" negative line on the refund date, so every revenue figure reads net and a closed quarter keeps its number. Do not zero a fee, void a paid invoice, or cancel a placement to express a refund.
- **A free replacement is a "replacement" deal with a $0 fee** that points at the original through `Placement.replacesPlacementId`. It is never a second fee on the books.
- **A free replacement confirms its start with no invoice.** `confirmStart` lets a `dealType: "replacement"` deal with a $0 fee move to Hired, drafts nothing, and bills nothing. Every other deal still needs a fee to start.
- **The start screenshot is optional** (2026-11-13). Confirm Start seals the placement on the recruiter's word; a proof image is stored when attached, downscaled in the browser first.
- **Every fill carries exactly one replacement guarantee, and a replacement carries none** (Andrew, 2026-10-20). Both save paths force `guaranteePeriodDays = 0` and clear `customGuaranteeDate` when `dealType` is `replacement`; the guarantee tables skip replacement rows. Never add a guarantee to a replacement deal.
- **Editing a deal never moves it backwards.** `recordLocalPlacement` books a deal into `pending_start`; a row that is already `hired` stays `hired` on re-save. Four hired placements were knocked back on 2026-10-20 by this. Any new save path on Placement must preserve a later stage.
- **Fall Off is offered only on `hired` rows**, and fell-off rows stay on the Hired tab, greyed, below the live ones. The replacement candidate is the one who goes through Pending Start.
- **A refund moves dollars, never counts.** `summarizeBillingEvents` and the drill-down's deal count skip `source === "refund"`. The tower must never read "3 placements" for two deals and a refund.

## Job stage counts come from getJobPipelineCounts (added 2026-12-30 · PERMANENT)
Submitted / Interviewing / Offer / Pending Start / Hired per job come from `src/lib/job-pipeline-counts.ts`, keyed by `Job.id`. Never count stages from an import payload or group on `jobRfId` alone: jobs created in Ace have neither, and the screen reads a false zero.

## The calendar is Eastern for every viewer (added 2026-12-30 · PERMANENT)
Never read a calendar event or reminder with `getHours()` / `getDate()` or build one with `new Date("YYYY-MM-DDTHH:mm")`; both use the viewer's computer clock. Use `src/lib/calendar/eastern.ts`. `toEasternWall` is for drawing only and must never be saved.

## Autofill only fills blanks, and only from evidence (added 2026-12-30 · PERMANENT)
`src/lib/candidate-autofill.ts` fills `Candidate.cpa` and `expectedSalary` from resumes, notes and call transcripts.
- Never overwrites a value, and never fills the same field twice, so clearing a wrong answer sticks.
- Claude must quote the source, and code checks the quote is really there and contains the CPA wording or the number. "Not mentioned" stays Unknown, never No. A No has to come from a call or a note.
- Expected pay means what the candidate wants, low end of a range. Current pay does not count.
- Every fill writes a `candidate_autofilled` Activity row. Words from a call are not quoted there, because calls are private to the line.
- It writes `updatedAt` back unchanged: the candidates list uses it as Last Action.

## Every Claude call sets its thinking mode (added 2026-10-21 · PERMANENT)
Sonnet 5.5 thinks by default and bills the thinking against `max_tokens`. A call that wants a plain answer MUST set `thinking: { type: "between_tools" }`, or the budget goes to thinking and the answer comes back cut off. The submittal writeup shipped that way for twelve days after the 5.5 move. Every non-streaming call runs its response through `assertClaudeFinished(response, "the <thing>")` from `src/lib/claude.ts` before using the text; it throws on `max_tokens` so the surface shows an error instead of a fragment. Streaming calls check `finalMessage().stop_reason` and say so in the stream. A new Claude call without both of these is a bug. Exception: a call pinned to Haiku 4.5 (the Game Plan "Email this" formatter) sends NO thinking option at all; Haiku does not think by default and rejects `between_tools` with a 400 (2026-11-16). Budgets: nothing below 1500; generators 4000 and up; anything that reasons (adaptive thinking) 4000 and up with the ceiling covering the thinking.

## pdf.js in the browser is never bundled (added 2026-11-13 · PERMANENT)
The resume viewer loads `/pdfjs/pdf.min.mjs` and `/pdfjs/pdf.worker.min.mjs` natively; `scripts/sync-pdfjs.mjs` copies both from `node_modules/pdfjs-dist/legacy/build` on postinstall. Never `import("pdfjs-dist/...")` from client code: webpack's module setup for that file threw "Object.defineProperty called on non-object" on every profile for weeks. After bumping pdfjs-dist, run `npm install` (or the script) and commit the two files plus `public/pdfjs/VERSION`.

## Headless browser verification (added 2026-10-20 · Ace 103.0)
Google-only sign-in used to block the real-browser pass. It does not have to. To drive the app in a real browser from the terminal:
1. Start the dev server on a spare port (`npx next dev -p 3005`).
2. In a throwaway Playwright script, `encode({ token: { sub, id, email, name, role: "ADMIN" }, secret: process.env.NEXTAUTH_SECRET })` from `next-auth/jwt` for the signed-in user, and set it as the `next-auth.session-token` cookie on `localhost`. Run with `node --env-file=.env.local` from inside the repo so `@prisma/client` and the secret resolve.
3. Launch `chromium.launch({ channel: "chrome" })` (the installed Google Chrome). Playwright's own headless shell crashes on the candidate page's PDF viewer; Chrome does not.
4. Screenshot every surface the change touches, in both modes where a button is involved, and read the screenshots before committing. Keep the script out of the repo (it carries no secret, but it is not product code); delete it before `git add`.
Form fields built on the shared `<Input label>` are not `<label for>` pairs, so `getByLabel` does not find them. Scope to the form's container and select by input type instead.

## Visual Work Rules (added 2026-05-17 · Ace 53.0)
- **Read actual file contents before writing any prompt.** The Ace 53 redesign attempt failed because prompts were written against assumed file shapes; the real files diverged and changes drifted. Every visual-pass prompt must start by reading the target file in full so the diff lands on the actual code, not the imagined code.
- **Build shared chrome components before any per-page visual work.** `PageWrapper` and `SectionCard` first. The Ace 53 redesign sweep broke because each page held its own chrome - a per-page edit looked right in isolation but drifted from siblings instantly. New rule: when a visual change touches more than one page, the shared primitive lands first and the per-page conversion is a separate prompt.

## Decisions Delegated to Claude
- Andrew delegates now/later build decisions to Claude.
- Regressions and workflow-blocking bugs fix immediately. Cosmetic items go to backlog.
- Tech decisions delegated to Claude. Claude decides, explains in plain English, documents in ACE_DESIGN.md.

## Killed Features (Do Not Build)
- Top tabs on candidate profile, header showing candidate/job notation
- Anonymize attachment checkbox, Notes for Client/Candidate on interview scheduler
- Send email separate from calendar invite checkboxes
- Recruiter Selector / Split with Recruiter
- Side tag on templates, co-recruiter splits
- Stage-Triggered Template Actions System
- MCP Connection, AI Agent features, candidate mood tracker
- All SaaS/productization: BYOC, Stripe, public REST API, MCP server, SOC 2, external SSO, demo mode, ZDR

## Audit Methodology Rule (Added 2026-04-26)
Cross-chat audits must read every Ace chat in full via conversation_search before pulling items into the roadmap. Audit output must separate items Andrew explicitly requested from items Claude proposed. Never bury Claude proposals as if they were Andrew requests.

## Product Context
- Ace is internal only. No productization.
- Live at: https://ace.breakpointtalent.com
- Launch target: 2026-05-15 (PAST - Ace shipped and is live in production).
- Build canvas: F0ATXA0ME9Z | BD vision: F0AUYBTPK4K | Recovery audit: F0AVDPEQQTW

## Project Brain - canonical (migrated from root CLAUDE.md, Ace 89.0)
Root `CLAUDE.md` is now a thin session-start pointer to the four docs in `docs/ace`; the full operational brain it used to carry lives HERE so nothing is lost. These are standing facts and rules, not a plan.

### What This Project Is
Ace is a custom internal recruiting CRM for BreakPoint Talent (Andrew Kraig + Austin Barnard). Internal use only. Not a SaaS product. Never add multi-tenancy, Stripe, public APIs, or external-facing features. Build only what makes Andrew faster at recruiting.
- Live: ace.breakpointtalent.com
- GitHub: github.com/andrewmkraig-cyber/BreakPoint-crm
- Stack: Next.js, Neon (Postgres), Prisma, Vercel, Gmail API, Quo (phone/SMS)

### Architecture Non-Negotiables (14 rules - enforced on every prompt)
1. RecruiterFlow is removed. No new RF dependencies. Ever.
2. Ace-native parity is mandatory. Every feature reads/writes Neon, not RF.
3. Primary key is Neon cuid everywhere. Never use numeric IDs as primary keys.
4. Banned vocabulary: "RF overlay", "RF enrichment", "optional RF sync", "fall back to RF", "RF as cache", "hybrid lookup". If you are about to write any of these, stop.
5. Step 0 grep is mandatory on every prompt touching candidate/job/client/placement/pipeline. Run grep before writing any code. Report counts. Do not proceed if counts look wrong.
6. Ace-native verification is the PRIMARY check. Never assume RF data is correct.
7. No partial migrations. Every refactor is atomic - ships complete or not at all.
8. Every server action, query, and route touching tenant data MUST scope by organizationId.
9. Every prompt includes a Regression Check step. Never skip it.
10. Help docs are nice-to-have, not blockers.
11. Git author email must be andrew@breakpointtalent.com or andrewmkraig@gmail.com.
12. Court Mode theme tokens only. No hardcoded hex colors anywhere in components.
13. Pipeline stage source of truth is Neon only. placement.stage is canonical.
14. Ace-native modal path: `local-placement-rows.tsx` is the only candidate placement modal (`placement-flows.tsx` was deleted in Ace 69.0 C2). Edit it for placement-modal work; shared placement/interview symbols live in `src/components/placements/placement-shared.tsx`.

### Step 0 Grep - Run Before Every Code Change
```
grep -r "recruiterflow" src/ --include="*.ts" --include="*.tsx" -l | wc -l
grep -r "RecruiterFlow" src/ --include="*.ts" --include="*.tsx" -l | wc -l
grep -r "RfId" src/ --include="*.ts" --include="*.tsx" -l | wc -l
```
Baseline FILE counts (the `-l | wc -l` commands above count files, measured 2026-06-08 · Ace 89.0, RfId recount 2026-06-18 · Ace 95.1, RfId corrected to 83 on 2026-08-21, raised to 85 on 2026-09-01 · Ace 99.0): recruiterflow = 3 files, RecruiterFlow = 10 files, RfId = 87 files. The RfId drift from 79 predates the Retained Search session. Report counts before writing any code. If counts increased from baseline, flag it.

### Code Prompt Rules
- Max 3 items per prompt. Never queue more.
- Read every file before editing it. Always.
- Always commit and push immediately after build succeeds (`npm run build` exits 0).
- Never hold changes waiting for browser verification.
- Browser verification is Andrew's responsibility after deploy, not a gate before push.
- Single terminal only. No parallel Claude Code sessions.
- Always end with: `git push origin main`
- Every feature ship must end with `git push origin main`. Never leave commits sitting locally. If the session ends without pushing, the next session must push before starting any new work.
- Dual-file awareness: when a feature spans two files, name both explicitly before editing.
- The build gate, staging and mechanical-sweep rules added in Ace 100.3 live in the Code Prompt Rules list at the top of this file. They are not repeated here.

### After Compaction
If "Compacting conversation" appears, the next prompt must: (1) restate the in-progress task explicitly, (2) reference any uncommitted local files by name, (3) run `git status` before continuing. Never assume prior context survived compaction.

### Tenant Scoping
Every Prisma query touching these tables requires a WHERE organizationId clause: Candidate, Client, Job, Placement, Interview, Contact, ActivityLog, CandidateList, GmailThreadTag, CallLog, SmsMessage, CallTranscript.
- Default org: `cmobj8dxz00012gliequ53kvc` (BreakPoint Talent)
- Austin user: `cmo1ufmmn0000ib05eqk6hh32`

### Design System
- Primary green: `#5A9642` - hover: `#3F7030`
- Green used only for: primary buttons, active nav, active tabs, positive status chips
- Never: full-page green tinting, hardcoded hex in components
- Court Mode: `data-surface` (hard/clay/grass) + `data-theme` (light/dark) on the html element
- All buttons use shared `src/components/ui/button.tsx` - no one-off button styling

### Key File Locations
- Phone webhook: `/api/quo/webhook`
- Mail AI compose: `src/app/api/mail/ai-compose/route.ts`
- Activity logging: `src/lib/activity.ts`
- Org helper: `src/lib/auth/getCurrentOrg`
- Placements: `src/lib/placements.ts`
- Interviews: `src/lib/interviews.ts`
- Contacts: `src/lib/contacts.ts`

### What NOT to Build (permanent)
- No Stripe, no billing, no pricing tiers
- No public REST API or MCP server
- No external SSO, SOC 2, or multi-tenant onboarding
- No AI agent features (auto-suggestions, approve/dismiss, next-best-action)
- No co-recruiter splits
- No candidate mood tracker
- No demo mode or sandbox toggle

### End of Session (Mandatory - No Exceptions)
Before closing every session: (1) update `docs/ace/ACE_STATE.md` (current version, what shipped, next task); (2) update `docs/ace/ACE_ROADMAP.md` (mark completed items, reflect changes); (3) update `docs/ace/ACE_RULES.md` (header date + version, any new permanent rule); (4) commit and push in ONE consolidated docs commit. If docs are not updated and pushed at session end, the handoff failed.
