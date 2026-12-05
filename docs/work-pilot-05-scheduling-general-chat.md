# Work pilot 05 — scheduling kernel and general AI chat only

## User-requested interface changes

* Employee invitation: create-role is separated from create-link with a 14px gap and a secondary style.
* Project task rows are compact clickable cards: title, status, assignee, deadline, priority and a separate authorized delete button. Editing is inside the task detail window. No task-specific AI or permanent AI controls.
* General Work chat is mounted at the organization shell, across tabs, with a single expanded thread and no project/task chat navigation. Each employee retains their own conversation and organization credit account. There is no dispatcher tab. Platform admin can enable chat independently of Projects, both at company creation and in the organization settings; company owner/authorized leader can turn the launcher on/off. Server checks both switches and AI permission. Existing company chat and project/task data, credits, and previous history remain stored. Existing and new companies default to chat disabled. Old task and dispatcher endpoints respond 410, pending monitoring jobs are cancelled and task monitoring is switched off. No monitoring provider calls are made. General chat may reference permitted project data and propose changes with explicit approval only when Projects is enabled and user has relevant project rights; no direct access to other task threads. Already-running external requests cannot be recalled.
* Service admin creation requires an existing registered owner, selected in the admin panel; atomic owner membership and configuration. Existing Work allowlisted creation flow remains available.

## Scheduling kernel

Enable Schedule in service admin module configuration. The actual calendar tab is intentionally not displayed until PR 06. API prefix /api/business/organizations/:organizationId/schedule:
- GET/POST /resources, PATCH /resources/:resourceId. Optional exclusive room/resource, venue dictionary link and capacity.
- GET /events?from=...&to=...&venueItemId=..., GET /events/:eventId, POST /events.
- PATCH /events/:eventId requires revision. POST /events/:eventId/move creates replacement and marks original MOVED. POST /events/:eventId/cancel accepts single/future/series scope; completed events remain intact.
- One event holds excursion or service note, start/end timestamps and IANA time zone, optional venue/type/payment/source IDs, contact name/phone, planned/actual participants, guides, notes and typed custom field values. Contacts are stored on event for now; standalone customer database and links in PR 08.
- Daily/weekly recurrence, interval 1–4, 2–60 occurrences in at most 366 days. Wall time retained across DST; nonexistent local times rejected. No implicit completion after elapsed time.
- Parallel groups are allowed on a venue if they do not share an exclusive resource or assigned guide. Explicit capacity and overlap validation, serializable writes, optimistic revision, tenant checks on dictionary/resource/employee references, administrative audit. Cancellation and move preserve history; no physical event deletion.
- Schedule read/manage permission keys, built-in leaders manage, member/viewer read; tenant custom roles default deny for new permission. This API returns full event data to schedule readers, including contact details; future field-level access/privacy policy is not implemented. Shift/availability integration follows PR 07.
- List limit 2000 per max 93-day range (hasMore flag). No UI yet. Typed API methods available to PR 06.

## Verification

Migration adds only corporate tables/columns and disables old Work AI monitoring. Apply standard Prisma deploy migration. Regression checks cover permission gates, DST, overlap boundaries, revision and route scoping, chat flags and UI wiring. Run build, database integration and two-theme manual acceptance. No Android/iOS release.
