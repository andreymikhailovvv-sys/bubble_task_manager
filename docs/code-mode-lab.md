# Code Mode Lab — PR 1

Disabled by default. No migration. No production AI architecture or normal credits are switched.

## Enable on the test deployment (or existing single-instance deployment)
- CODE_MODE_LAB_ENABLED=true
- CODE_MODE_LAB_USER_IDS=<exact authenticated user ID, comma-separated>
- Optional CODE_MODE_LAB_OPENAI_API_KEY (otherwise existing OPENAI_API_KEY).
- CODE_MODE_LAB_RUN_BUDGET_USD=0.25 and CODE_MODE_LAB_DAILY_BUDGET_USD=5 (optional).
- Sign in to the allowed account and open /code-mode.

The experiment reuses the actual owner-scoped planner tools and the same function loop, with a different explicit lab prompt, no history, no web search, no regular credit charging, no proposal persistence or auto-apply. The full baseline advertises the regular schema array; the allowlist denies unsupported tools in both modes. Actual DB records (including tasks available through collaboration under existing permissions) are read live. Changes are held only in memory. Do not edit records during a paired test: no immutable snapshot yet. No habits in PR1, since normal habit serialization may write auto-completion. No mail, Telegram, finance, files or generated code execution.

Catalog mode exposes compact names/descriptions in discover_tools, then includes only selected full schemas in subsequent rounds. Discovery consumes an ordinary tool/provider round. This tests schema economics separately from Code Mode execution. The first round estimates schema token overhead via provider input token count with and without tools. Usage counts reasoning as a subset of output and cached input as a subset of input, not additional tokens. Pricing is estimated with the existing rate table; no claim of provider invoice accuracy. Diagnostic preflight time is included in wall-clock time; the two modes are sequential; pairing alternates order. Not identical to end-to-end production chat: no streaming, memory, or production system prompt.

Budget estimate is process-local, reset at UTC day boundary or server restart; single active run per process. Configure a separate provider project with spending limits for a durable operational ceiling; ambiguous failed provider requests retain their estimated reservation. HTTP retry attempts internal to openAiFetch are not individually counted and may create unreported provider cost. Not an account-level or distributed hard cap. No regular credit wallet operations in the experiment. Disable with CODE_MODE_LAB_ENABLED=false.

## Manual acceptance
1. Before enabling, verify /api/code-mode/status is denied, ordinary chat unchanged.
2. Enable for exact user ID; unauthorized account and cross-origin POST must be denied.
3. Compare a greeting, task search, task list, and a proposed reschedule using each mode, first Terra, then Luna/Sol. Verify actual task titles and proposed changes. Check production records, proposal list, credits and general chat history remain unchanged, including with auto-apply enabled.
4. Verify catalog first-round schema is smaller, selection loads full schemas, and all failed runs are clearly marked. Both results may differ due to model nondeterminism, cache or live DB updates.
5. Export JSON and CSV before refreshing. Rate responses. Default JSON excludes prompt, answer, preview, and comment. Enable private export only with explicit consent and review before sharing. Logs use run IDs, metadata and tool names, not raw request/result contents.
6. Verify normal site, task chat and mobile clients separately; no code mode execution yet.

PR2: isolated runtime, immutable test snapshots, stronger durable budget and wider tool adapters. PR3: integrations and hybrid only after validation.
