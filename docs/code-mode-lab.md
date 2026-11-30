# Code Mode Lab — PR 2

Disabled by default, no migration, no change to ordinary AI routing or credit wallet. Existing PR1 configuration is unchanged:
- CODE_MODE_LAB_ENABLED=true
- CODE_MODE_LAB_USER_IDS=<exact authenticated IDs>
- Optional CODE_MODE_LAB_OPENAI_API_KEY (otherwise existing OPENAI_API_KEY).
- Optional CODE_MODE_LAB_RUN_BUDGET_USD=0.25, CODE_MODE_LAB_DAILY_BUDGET_USD=5.
- Sign in to the allowed account and open /code-mode.

## Four independent modes
- classic: original full Function Calling schema list and existing general tool loop.
- catalog: PR1 lazy schema discovery, now includes the safe habit snapshot.
- optimized: deterministic server-side Russian intent hints (no extra paid routing call), discovery fallback, compact calendar/type/field filters, grouping and server-generated bulk reschedule.
- code: one run_code function, model writes a bounded JS/TS subset executed by an explicit AST interpreter in a dedicated Worker. This is not arbitrary JavaScript or a general-purpose OS sandbox. Supported syntax: const, await, return, if, bounded for-of, JSON literals/property access, expression-only array map/filter/find/some/every/slice/includes/join, arithmetic. No eval/Function/import/require/new/ambient globals, assignment, arbitrary calls or prototype traversal. Worker receives source and empty env; no DB object, tokens, API key, network/filesystem capability or raw snapshot. Host validates every RPC and uses the frozen owner-scoped readers and existing proposal preparation/validation handlers. 12k chars, 25k AST steps, 16 RPC per script / 40 per request, 15s worker timeout, resource limits, bounded values/output. Failed script rolls back its staged changes and mutation markers; no silent classic fallback. No OS-level isolation claim.
- All modes share the same general loop limits (5 outer tool calls, 6 model rounds plus existing empty-response recovery). No streaming, production system prompt/history, live web search or production conversation changes.

## Snapshot and side effects
Each comparison ID + authenticated owner + prompt/model/timezone freezes real authorized tasks/subtasks, sectors, notes and active habits using SELECTs in a short repeatable-read transaction. Snapshot is held in memory (20 minutes, two snapshots per process, max 6000 tasks/1000 notes/500 habits/12 MiB; oversize fails, no silent truncation except the legacy note search limit of 500). Same ID with different prompt/model/zone is rejected; snapshot ID is exported to detect expiry/process changes. No DB transaction spans an AI call. Snapshot readers reuse existing ranking functions and recreate old list/detail semantics; accessible child rows only. Habit totals are SELECT/groupBy, no habitService.list automatic writes. All actions are previews only; there is no apply route. Ordinary task, note and habit proposal persistence and normal wallet charging are bypassed. Integrations/finance/files remain disabled. No real execution of proposed changes, and preview validation is not full apply-time validation.

Compact list filters exact local calendar dates including tomorrow and date ranges, active/completed/all, type, task/subtask, sector/IDs, with projected fields and explicit pagination. Bulk reschedule defaults to active ordinary TASK only, excludes EVENT/REMINDER even if the user says "all", rejects explicit non-task type in bulk, requires a selector, max 100 actions, preserves local clock by default and rejects nonexistent DST times. Events/reminders can be individually previewed via explicit existing action. Generated child tasks under an as-yet-uncreated parent are not supported by the existing proposal contract.

## Diagnostics and limits
Version 2 reports include snapshot ID/counts/time, technical outcome, review status (not automated correctness), error count, preview-type counts, duplicate actions, nested RPC and separate provider/preflight/tool timing. Timing comparison excludes one-time snapshot load, shows total separately. Default JSON/CSV are metadata only; optional private export includes prompts, answers, preview, source scripts and bounded tool arguments/results (review private content first). Raw contents are never printed by lab telemetry. Batch launch runs sequentially up to 20 prompts, rotates mode order, stops after current on request. History is still tab memory; export before reload. Estimates are based on existing pricing table, including cache write/read; not invoices. HTTP retry attempts internal to openAiFetch not counted individually.
Budget remains process-local UTC, resets on restart; use a separate provider key/project with durable external limit. No DB budget migration in this PR. Process-local snapshots may differ across server instances/restarts, shown in comparison. Disable via CODE_MODE_LAB_ENABLED=false.

## Acceptance
1. Ensure main planner/general/task chat, mobile and normal credits unchanged; lab denied unless exact allowed login.
2. On /code-mode choose Terra and compare all four on one prompt; check identical snapshot ID. Repeat with Luna/Sol. Use original report prompts (tomorrow list, overdue transfer, transfer excluding events/reminders, ambiguous meeting + note). Rate correctness, not just speed.
3. For overdue transfer check preview types: TASK only in optimized/code and same intended IDs/dates, including local time. No production record, chip, habit completion or note may be changed.
4. Test note search/read/append, habit list and preview completion. Test nonexistent task, ambiguous name, large list, no-op greeting, invalid/failed script, no unauthorized data. Review code and nested traces.
5. Export a single JSON after the batch. Enable private export if comfortable sharing bounded input/output and generated code. Compare model/token/cost/time per matched correct scenario. CSV optional.
6. Review CI compile and policy/PR2/normal loop tests before merging. PR3: finance/Telegram/mail/files and hybrid only if benchmark supports it.
