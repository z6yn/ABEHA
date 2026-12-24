# ABEHA UI/UX refresh — report

Frontend-only refinement of the existing Next.js app. No migrations, SQL, schemas, RLS, API contracts, auth logic, encryption/IPFS code, blockchain config, AI scoring or OTP logic were changed. `ENABLE_EMERGENCY_ACCESS` was not touched. Nothing was staged or committed.

## 1. Audit summary (before)

- **Two competing title bars.** Almost every page rendered a title in the top bar *and* a different title in the content (e.g. "Clinical Diagnostic Records" over "Medical Records Repository"), often with duplicated action buttons.
- **Storage identifiers shown to ordinary users.** Patient dashboard, patient records, doctor records and staff records showed truncated IPFS CIDs; access-log rows showed transaction hashes.
- **Claims not backed by data.** Emergency hub showed "Break-Glass Ready", "EVM Ready", "< 350ms", "Demographic + Biometric Probabilistic", "notifies emergency contacts"; staff hospital page fell back to invented hospital details; landing page claimed client-side encryption (it is server-side).
- **Notification bell** on every role, always showing an unread dot, linking all roles to a patient-only route.
- **Colour drift.** Raw `amber/emerald/sky/indigo/slate` classes alongside brand tokens; many hand-written `dark:` overrides; status colours unreadable in dark mode.
- **Motion used as decoration.** Pulsing "emergency" badges, pinging dots, hover lifts, gradient headline.
- **Forms.** Labels not linked to inputs; native selects unstyled; no visible error association; destructive/consent actions without confirmation.
- **Lists.** No search, filter or sort on any list; empty states inconsistent; no loading or error boundaries for routes.
- **Mobile.** Sidebar drawer was a hand-built overlay without focus trap; some rows overflowed at 375 px.
- **System vs clinician.** The emergency queue mixed the AI score and the doctor's priority in one badge row with similar styling.

## 2. Design system

Tokens live in `app/globals.css` (CSS variables, light + dark) and are exposed through `tailwind.config.ts`.

| Area | Decision |
|---|---|
| Colour | Cool neutral surfaces; clinical teal (`--primary`) as the single brand accent. Status scales `success`, `warning`, `emergency`, `medical` (info) and `brand` have theme-aware steps 50/100/200 (surface, tint, border) and 600/700 (text), so one class works in both themes. |
| Contrast | All text/surface token pairs measured ≥ 4.5:1 in light and dark (lowest 5.27 after fixing dark `--destructive`). `success-500` is used only for dots/indicators (≥ 3:1 rule). |
| Typography | Inter + JetBrains Mono via `next/font`. Page title 22 px semibold; card title 15 px; body 13–14 px; `text-2xs` (11 px) floor for meta. Tabular numerals for counts and times. |
| Shape & elevation | Radius 8 px (cards), 6 px (controls). Shadows reduced to `xs/sm/md/lg` tokens; cards use a hairline border + `xs` shadow, no hover lift. |
| Spacing | Content max-width 1152 px (`narrow` 768 px for single forms); 16/24/32 px gutters by breakpoint; sections spaced 24 px by the shell. |
| Focus | Global 2 px `:focus-visible` outline in `--ring`; controls use ring + border change. |
| Motion | 120–220 ms, one easing curve; only for overlays and disclosure. Everything disabled under `prefers-reduced-motion`. No pulsing status badges. |
| Controls | `.control` class shared by input, textarea, select trigger and native select; 40 px tall on touch, 36 px on desktop; 16 px text on mobile (prevents iOS zoom). Buttons get a 40 px min height on coarse pointers. |

### Components (new or reworked)

- **Primitives:** Button, Badge (adds `neutral`, `info`; no animated variants), Card, Input, Textarea, Select, **NativeSelect** (new), Dialog (scrolls on small screens), ConfirmationDialog, Tabs (scrolls horizontally), Table, Skeleton, DropdownMenu, FormField (now links label ↔ control and sets `aria-invalid` / `aria-describedby`).
- **Shared:** Alert (variants incl. `neutral`, `experimental`; optional action), EmptyState (`page` / `inline`), **Timeline** (new), **DirectoryList** (new: search + filter + count + clear, read-only), **Provenance** (new: `ProvenanceTag` / `ProvenancePanel`).
- **Layout:** DashboardShell with `PageHeader`, `SectionHeader`, `StatCard` (tones), `NavTile` (new); Header (breadcrumb, actions, quick navigation, theme, role-aware bell, account menu); Sidebar (grouped, drawer below 1024 px); **CommandMenu** (new); **nav-config** (new); route **loading** and **error** boundaries.

**Provenance rule:** system output (similarity ranking, experimental scores, rule-based summaries) is always a dashed, sunken panel tagged "System-generated"; clinician decisions are a solid panel with a teal left rule tagged "Clinician decision". The two are never merged.

## 3. Pages and components improved

- **Shell & auth:** dashboard layout (skip link, unread count, command menu), sidebar, top bar, login, register, unauthorized, landing page (gradient and encryption wording corrected; mock card labelled illustrative).
- **Patient:** dashboard, health profile form, medical records (search, type filter, sort, expandable details, download through the authenticated route only), upload (keyboard-operable drop zone, size check on drop, progress and success states, no CID shown), consent (tabs, request cards, confirmation before approving), emergency information (disabled state stated plainly, contacts, history timeline), audit & activity (timelines), notifications.
- **Clinician:** dashboard (workflow steps, real counts only), emergency queue (summary counts, filters by review status and AI category, sort by AI order / doctor priority / arrival, AI suggestion and doctor decision in separate panels, override history timeline, inline save/error status), identity matching (candidate cards with similarity bars, matched/missing/conflict groups, separate confirmation assessment, explicit clinician-step note), risk assessment (score in a system panel with factor bars, input assessment separate), history highlights, contact verification, records, patient directory, consent requests (create dialog moved into the page header), clinical audit.
- **Staff:** dashboard, hospital profile (real fields only, "Not recorded" otherwise), patient directory, record metadata, emergency reviews.
- **Emergency personnel:** hub (honest disabled state, real counts, workflow steps, recent requests), emergency dashboard, emergency access, access history.
- **Admin:** dashboard, users, hospitals, emergency personnel, emergency reviews, audit trail (database log / staged outbox / confirmed on-chain labelled and badged separately), access log.

## 4. UX features added (all backed by existing data or routes)

- Quick navigation (Ctrl/⌘ K) over the signed-in role's existing pages.
- Search / filter / sort on records, patient directories, users, hospitals and the emergency queue (client-side over rows the server already returned).
- Reusable activity timeline for access logs, consent decisions, emergency history and queue notes/overrides.
- Responsive navigation: persistent rail ≥ 1024 px; focus-trapped drawer below, closes on Escape, backdrop and route change.
- Notification bell only for patients, with the real unread count.
- Confirmation dialog before a patient approves record access.
- Clearer form validation (linked messages, field-level errors, titled server errors).
- Route-level loading skeleton and recoverable error page.
- Empty states for every list, including "no results for these filters".

## 5. Verification performed

| Check | Result |
|---|---|
| Automated layout sweep, 33 dashboard routes × 375 / 768 / 1280 px (signed in as admin) | All pass: no horizontal overflow, exactly one `h1`, a `main` landmark. Some routes timed out on the first pass and passed on re-run. |
| Role access by HTTP | Hospital staff: all 5 staff pages + AI decision support return 200; `/admin`, `/patient`, `/doctor` redirect. |
| Signed in and browsed | Patient, doctor, hospital staff, admin. **Not** emergency personnel (no demo login exists for that role); those pages were checked as admin. |
| Mobile drawer (375 px) | Opens at left edge (320 px), focus moves inside, current page marked, closes on Escape and after navigating. Note: in the hidden browser pane CSS animations do not start, so the position was confirmed with animations disabled for that one check. |
| Dark mode | Reviewed at tablet width; token contrast computed (see §2). |
| Live data | Emergency queue (6 synthetic arrivals) and AI identity/risk results rendered from the local AI service. |
| Not checked | Real touch devices; screen readers; keyboard walkthrough of every page; browsers other than the app's built-in Chromium. |

## 6. Screenshots

All in `docs/ui-ux/screenshots/` (captured from the running dev app with seeded synthetic accounts). Resolution is limited by the browser pane size.

| File | View |
|---|---|
| 01-patient-dashboard-desktop.jpg | Patient dashboard |
| 02-patient-records-desktop.jpg | Patient records with search/filter |
| 03-patient-consent-desktop.jpg | Consent management |
| 04-doctor-dashboard-desktop.jpg | Doctor dashboard + workflow |
| 05-doctor-emergency-queue-desktop.jpg | Emergency queue, AI vs doctor panels |
| 06-ai-identity-matching-desktop.jpg | Candidate comparison + confirmation assessment |
| 07-staff-dashboard-desktop.jpg | Hospital staff dashboard |
| 08-admin-dashboard-desktop.jpg | Admin dashboard |
| 09-admin-audit-trail-desktop.jpg | Audit trail, three sources separated |
| 10-emergency-hub-desktop.jpg | Emergency hub, disabled state |
| 11-admin-dashboard-mobile.jpg | Admin dashboard at 375 px |
| 12-navigation-drawer-mobile.jpg | Navigation drawer at 375 px |
| 13-emergency-queue-tablet-dark.jpg | Emergency queue, 768 px, dark mode |
| 14-route-loading-skeleton.jpg | Route loading state |

## 7. Lint, type-check, tests, build

| Command | Result |
|---|---|
| `npm run type-check` | Pass |
| `npm run lint` | Pass; 3 warnings, all pre-existing (`RecordUploadForm` unused `uploaderRole`, `reset`; `avatar` `<img>`) |
| `jest tests/unit` | 30 suites, 560 tests pass (same as baseline) |
| `jest tests/integration` (excluding the two suites that write to the local database: `outbox-postgres-persistence`, `supabase-auth-flow`) | 7 suites, 229 tests pass |
| `next build` | Pass. Next loads `.env.local` for production builds, so the `.next` output was deleted afterwards and the dev server restarted on `.env.development.local`. |

## 8. Files

**New:** `app/(dashboard)/loading.tsx`, `app/(dashboard)/error.tsx`, `components/layout/CommandMenu.tsx`, `components/layout/nav-config.ts`, `components/records/RecordListView.tsx`, `components/shared/DirectoryList.tsx`, `components/shared/Provenance.tsx`, `components/shared/Timeline.tsx`, `components/ui/native-select.tsx`, this report and the screenshots.

**Modified:** `app/globals.css`, `tailwind.config.ts`, `app/layout.tsx`, `app/page.tsx`, `app/(auth)/layout.tsx`, `app/unauthorized/page.tsx`, `app/(dashboard)/layout.tsx`, every page under `app/(dashboard)/{patient,doctor,staff,emergency,admin,audit}` except the two re-export/redirect pages, `components/ui/*` (15 files), `components/layout/{DashboardShell,Header,Sidebar,MobileNavContext}.tsx`, `components/shared/{Alert,EmptyState,DemoModeBanner}.tsx`, `components/records/{RecordList,RecordUploadForm}.tsx`, `components/consent/*`, `components/patient/PatientProfileForm.tsx`, `components/auth/{LoginForm,RegisterForm}.tsx`, `components/ai/EmergencyIntelligenceDemo.tsx`, `components/emergency/*` (all 11; most only by the colour-token sweep), `lib/utils.ts` (added `formatTime`, `getInitials`, `humanize`; `formatDate` now uses short month names).

Many of these files already had uncommitted edits from earlier work; those edits were kept and built upon.

## 9. Proposed enhancements needing backend work

1. **Consent revoke from the patient UI.** `/api/consent/[id]/revoke` expects a `consents.id`; the consent screens only receive `consent_requests` rows. Needs the consent id joined into the request query (or a request-id based revoke).
2. **Real upload progress.** `/api/records` gives no progress; the bar is indeterminate. Would need a streamed or resumable upload endpoint.
3. **Mark notifications as read.** No endpoint exists; the unread count only changes if rows are updated elsewhere.
4. **Notifications for other roles.** Only patients have an inbox table usage; doctors would benefit from "consent approved/rejected" notices.
5. **Emergency-personnel demo login.** No seeded quick-login for that role, so its screens can only be viewed as admin in the demo.
6. **Server-side search and pagination** for audit logs and directories once data grows beyond the current limits (20–25 rows).
