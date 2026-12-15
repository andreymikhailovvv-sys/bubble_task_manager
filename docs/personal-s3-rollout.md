# Personal S3 — stage 1: foundation

The existing private Timeweb 100 GB bucket is shared with Work. Keep all existing WORK_S3_* variables unchanged. Use a separate additional S3 user with read/write on that same bucket. These credentials have bucket-wide access: application namespace guards are not provider-level isolation.

## Configure after merging and deploying this PR

In the backend runtime environment, not Vite, GitHub or chat:

```dotenv
PERSONAL_S3_ENDPOINT=<same value as WORK_S3_ENDPOINT>
PERSONAL_S3_BUCKET=<same value as WORK_S3_BUCKET>
PERSONAL_S3_REGION=<same value as WORK_S3_REGION>
PERSONAL_S3_ACCESS_KEY=<new additional user access key>
PERSONAL_S3_SECRET_KEY=<new additional user secret>
PERSONAL_STORAGE_WRITE_MODE=database
PERSONAL_S3_SHARED_CAPACITY_BYTES=100000000000
```

The capacity is an operator-entered estimate; use the actual capacity in bytes from Timeweb if different. The adapter rejects mismatched bucket, endpoint, region or reused access key. Do not copy real credentials into source control, screenshots or chat.

After redeploy: Admin > Хранилище > Обновить статистику, then Проверить S3. Successful probe means a small unique private personal/v1/health/ object was written, read with SHA-256 verification and deleted. A cleanup warning means an orphan test object may remain; review the health prefix only. Verify B2B upload/download still works. Compare accounted S3 usage against the Timeweb dashboard; unmanaged objects, versions and backups are not included. No quota enforcement across both segments or automatic provider usage synchronization in this stage.

## Rollout boundary

- Migration adds optional objectKey/objectSha256 to TaskAttachment, AiConversationAttachment and AiGeneratedDocument. Existing Base64 stays required and untouched. No user file migration.
- Shared low-level S3 functions retain Work defaults. Personal keys are generated UUIDs within personal/v1/attachments/, ai-uploads/, ai-generated/; probe has a separate health namespace. Never accept arbitrary keys from clients.
- Dual-source adapter is available but not connected to production file paths. Writes remain in PostgreSQL regardless of environment value. No direct uploads, presigned URLs or app changes.
- Next stage: connect task attachments to adapter, introduce pending reservations, shared capacity enforcement and durable deletion/outbox (including cascade and account deletion), canary enablement and rollback. Later connect AI paths, migrate with checksum verification, back up and validate restores before clearing Base64.
- No changes to existing Work keys, data or organization quotas. Do not migrate until backups, capacity and permission checks pass.

Database statistics report original logical file bytes, not actual PostgreSQL disk usage or provider billing. Before migration, confirm sufficient free capacity in Timeweb and separate backup destination.


## Stage 2: new task attachments

After CI succeeds, merge and deploy with `PERSONAL_STORAGE_WRITE_MODE=database` unchanged. The new migration creates a reservation/cleanup queue and an AFTER DELETE trigger; no legacy file is updated or moved. Confirm database backups and separate S3 backup destination before storing production files in S3.

1. Find your account ID in Admin > Users. Set `PERSONAL_STORAGE_CANARY_USER_IDS=<your-account-id>` and `PERSONAL_STORAGE_WRITE_MODE=canary` in the backend environment; redeploy. Other users continue to write to PostgreSQL. Empty canary list writes all uploads to PostgreSQL.
2. Open Admin > Хранилище > Обновить статистику. Check the mode, S3 probe and reserve/cleanup counts.
3. Upload a small PDF or image to a new task, subtask and event. Confirm that existing and new files download and preview in web, Telegram and installed mobile versions, and that AI can read the stored file. Check a collaboration with an authorized member and an excluded member. Verify a new upload from another account still goes to PostgreSQL. Test single and bulk deletion, task/account cascade on a disposable account, and the cleanup queue. Check the B2B upload/download and directory snapshot refresh.
4. Confirm new file bytes appear in S3 under personal/v1/attachments/ and in Admin statistics, not in the PostgreSQL file-content total. Compare actual provider usage. Observe errors/latency.
5. After successful acceptance, set `PERSONAL_STORAGE_WRITE_MODE=s3` and redeploy; no mobile release required. Keep backups. To stop new S3 writes set mode to `database` (or `paused` to block new task uploads). Do not roll back to binaries from stage 1: they cannot read new S3-only attachments. Keep personal credentials configured for reads and cleanup. S3 outages do not silently fall back to DB.

The original 20 MiB per-file and 50/100/150/250 MiB plan quotas remain; the trusted bot retains its original file type support and now also obeys the plan quota. The app reserves user and shared capacity before PUT, verifies the read-back SHA-256, then atomically publishes metadata with empty Base64. On ambiguous failure the reservation remains for at least 15 minutes; the worker retries cleanup. Deletes enqueue work even for DB cascades; a worker checks every minute, retries failed deletes after a five-minute lease, and retains capacity reservations until successful. Do not remove pending reservations manually without checking the object.

The shared capacity check covers application-accounted B2B/ B2C metadata, pending uploads and personal cleanup reservations in serializable transactions. Manual Work uploads and directory snapshots participate when shared storage is configured. It is not a provider-side byte limit: unmanaged objects, versions, failed legacy Work cleanup and transient snapshot replacement bytes can differ from metadata; keep headroom and monitor Timeweb. Existing B2B storage quotas are unchanged.

Stage 2 does not move the 93 historical task attachments or any AI chat/generated file. Direct client uploads and migration remain separate stages.


## Stage 3: new AI files

Deploy after CI with `PERSONAL_AI_STORAGE_WRITE_MODE=database` (default when absent). Task attachment mode is independent. The migration adds only deletion triggers to both AI file tables. Existing files are not moved.

Set `PERSONAL_AI_STORAGE_WRITE_MODE=canary` on the backend, retaining the existing personal S3 credentials. By default the AI canary uses `PERSONAL_STORAGE_CANARY_USER_IDS`; optionally set `PERSONAL_AI_STORAGE_CANARY_USER_IDS` to a separate comma-separated list. Confirm both effective modes in Admin > Хранилище. No client releases or new Timeweb configuration are needed.

Test with the canary account:
- upload an image and a document to a persistent general chat and a task chat, reopen history, download the retained file, ask AI to read it again;
- generate PNG, Word and Excel files; download/open them, edit previously generated images and Office documents via explicit file selection;
- verify old generated and uploaded files still work, and that non-canary uploads remain in PostgreSQL;
- compare the two AI rows in admin statistics and real provider usage; verify deletion/retention using disposable data and verify B2B still works.

Once accepted and independent backups are confirmed, set AI mode to `s3` and redeploy. Rollback new writes via `database`, not older binaries. Keep S3 credentials to read existing objects and finish cleanup. `paused` rejects persistence of new durable AI files; it does not prevent all model requests or all model costs. Quick unscoped chat uploads remain non-durable as before. AI chat retention remains 160 MiB per account; pending uploads are reserved against shared storage capacity, not the permanent task quota. Existing generation size limits remain. Old files stay in PostgreSQL until stage 4. Provider outages can fail file persistence, and the existing AI request/billing flow still applies; no silent DB fallback.


## Stage 4: copy historical files (non-destructive)

Before starting: verify retained chat uploads (not only generated AI files) increase the AI-upload S3 counter and can be reopened/downloaded; verify B2B. Enable both `PERSONAL_STORAGE_WRITE_MODE=s3` and `PERSONAL_AI_STORAGE_WRITE_MODE=s3`. Confirm actual available capacity in Timeweb. Make and verify a restorable PostgreSQL backup and an independent S3 backup process; account for ongoing new objects. The admin checkbox records an operator assertion, not an automated backup verification.

Merge and deploy after CI. The additive SQL migration creates a control row/table and a reservation purpose field; the worker is idle unless explicitly started. Admin > Хранилище > Обновить статистику > Проверить S3, then confirm backups and press Начать копирование. The backend processes one file per tick (5 seconds minimum between tick starts), in task, retained chat upload, generated file order. It reads back each uploaded object and verifies size and SHA-256 before atomically attaching the key/checksum to the existing row. Existing Base64, IDs, timestamps, owners, links and quota accounting are preserved. No need to keep the browser open.

Progress refreshes every 15 seconds while active. Pause finishes an in-flight file; no next file starts. State survives restarts; a crashed worker's lease expires after at most ten minutes. A failure stops the job and shows the last category/ID; resolve the problem and resume. Ambiguous writes are reserved for at least 20 minutes and cleaned by the existing queue; shared capacity counts these reservations, but the per-user task quota does not double-count the copy. A deleted or changed source is not resurrected; the abandoned object is queued for cleanup. Invalid originals are reported, not silently skipped or altered.

During this stage copied files are served from S3, with a fallback to the original only if its size and SHA-256 still match. Direct read-back verification passes no fallback bytes. Files originally written to S3 have no DB copy. If the S3 service is unavailable, those files still require S3 recovery. Normal user deletion and AI retention continue to apply to both copies.

When status is COMPLETE and remaining count is zero, verify old files from every category across web and installed apps, compare provider usage, check cleanup/reservation queue and backup restoration. The DB logical byte total will remain largely unchanged by design. Stage 5 must independently audit every copied object without fallback and require explicit authorization before clearing original Base64. Never run manual blanket SQL to clear content or VACUUM FULL during normal traffic. The migration is not a backup for objects written directly to S3. No new Timeweb credentials or mobile release needed.


## Stage 5.1: independent S3 backup (before any database cleanup)

Deploy only after CI. The backup worker is disabled by default; no source files or legacy Base64 are deleted. Create a private separate S3 destination, preferably in a separate account/provider and in an approved data region, with independent credentials restricted to the backup bucket. Same-account storage is a weaker failure domain; the app can reject identical buckets/credentials but cannot prove account isolation, privacy, encryption or lifecycle configuration. Consider provider-level immutability and restrict who can delete backups. Do not send access keys in chat or commit them.

Set lifecycle expiration on the **backup** bucket for prefix `bubble-backups/v1/` after 14 days (including incomplete runs); if versioning is enabled, configure expiration of noncurrent versions too. Never apply this rule to the production bucket. Align this policy with data deletion obligations and DB backup retention; review actual storage consumption. The app does not set provider lifecycle rules, delete backup objects, or provision storage.

Set backend runtime variables:

```dotenv
BACKUP_S3_ENDPOINT=<backup provider endpoint>
BACKUP_S3_BUCKET=<different private backup bucket>
BACKUP_S3_REGION=<backup region>
BACKUP_S3_ACCESS_KEY=<independent backup key>
BACKUP_S3_SECRET_KEY=<independent backup secret>
STORAGE_BACKUP_RETENTION_CONFIRMED=true
STORAGE_BACKUP_ENABLED=true
STORAGE_BACKUP_DAILY=false
```

Only set the retention confirmation after configuring lifecycle. Deploy, open Admin > Хранилище > Резервное копирование S3, press Создать резервную копию and inspect the result. It inventories committed application-referenced S3 files (three personal categories and READY Work objects), not arbitrary unmanaged bucket objects or pending uploads. It copies one file at a time, verifies source hash and size directly from S3 without DB fallback, copies to a unique run prefix and verifies the target. It writes and reads back manifest.json last. The manifest contains original keys, backup keys, size and SHA-256, not names or file content. A failed/incomplete run is not a valid recovery snapshot. The last successful run is shown separately. Pause/resume works across restarts; abandoned runs expire via provider lifecycle. A source file deleted while copying may fail the job; retry with a fresh inventory. No silent skipping. Current limits: 10,000 files per run, 25 MiB per file, run deadline 24 h, one object per 5-second worker tick (network operations may take longer).

After successful manual backup and restore drill, set `STORAGE_BACKUP_DAILY=true`. The worker starts a fresh snapshot when the previous start is at least 24 h old; paused jobs require operator intervention. Failures are shown in admin; external monitoring/alerts are not implemented. Full daily snapshots use roughly 14 times current referenced bytes at steady state, plus manifest/versions/incomplete snapshots and provider overhead. A run can include objects created after the last database backup or omit objects deleted before inventory; it is not an atomic PostgreSQL+S3 snapshot. Keep coordinated DB copies and manifest(s), and validate coverage of the specific restored database before serving it.

Restore drill (never overwrite production): download the manifest and verify its SHA-256 against the recorded digest; use restricted recovery credentials and a separate temporary private restore location. Copy each backup object to its original key in that temporary bucket, verify size and SHA-256 against the manifest. Restore PostgreSQL to an isolated instance, ensure every S3 reference in the chosen DB backup has a matching restored object (key, size, hash), and test file reads via an isolated service; reconcile missing objects before considering recovery successful. Test database-only recovery separately. Do not expose backup contents publicly. The stage 5.2 cleanup must independently confirm coverage and reverify the selected backup objects and source objects; a status flag alone is insufficient. No automated restore to production is provided in this PR.


## Stage 5.2: audit and separately approved legacy PostgreSQL cleanup

Nothing is cleared on deploy. Keep both personal write modes at `s3`, daily independent backup enabled and legacy migration COMPLETE. Take a fresh PostgreSQL backup and perform the isolated DB + S3 restore drill described above. Keep that pre-cleanup DB backup available for at least the validation period. Do not restore or overwrite the production database to test recovery.

In Admin > Хранилище > Аудит и очистка PostgreSQL:

1. Press Начать независимый аудит. The service selects a completed backup started within 48 hours for the configured source and independent target, reads its manifest from the backup bucket and verifies its recorded checksum. Every remaining original must match a verified backup inventory item and the manifest. The exact candidate list is stored; missing/malformed objects stop the job. The audit reads the original DB content, production S3 and independent backup S3 and checks size + SHA-256, with no DB fallback for S3.
2. Wait for Аудит пройден and all files audited. No legacy bytes have been cleared. Confirm that the actual DB backup and joint restore drill are completed. These operator confirmations are not automated DB restore validation. Type ОЧИСТИТЬ POSTGRESQL and explicitly start cleanup. Approval is tied to the audited job ID, unchanged candidate inventory and same still-fresh backup. Audit approval expires after 24 hours.
3. Before clearing each file, re-read all three copies, verify hashes and size, then use a fenced conditional update of that exact row's contentBase64 to the empty string. Preserve IDs, names, timestamps, size, keys, hashes, relations and S3 objects. One file per worker tick, with no network calls inside the update transaction. New or modified candidates are not silently included. A pause or failure stops further clearance; start a fresh audit of remaining originals. Already cleared rows stay cleared; the independent backup and pre-cleanup DB backup remain the recovery paths. The selected backup must stay within its 48-hour freshness window throughout both phases; an interrupted run may need a fresh backup.
4. Confirm status Завершено, remaining originals count/bytes zero, and repeat download/read checks for old task attachments, chat uploads, generated images/documents on web and mobile. Verify the backup worker continues successfully. The cleared byte count is decoded logical bytes, not measured PostgreSQL disk release. Base64 may be compressed or stored in TOAST; normal vacuum can reclaim space for reuse but may not shrink the disk file. Do not run VACUUM FULL or change database volume as part of this rollout; analyze physical size and maintenance separately.

Current inventory limit 10,000 candidates, one file at a time, max 25 MiB per object. External storage lifecycle, privacy, credentials and actual restore readiness still require operator verification. The worker does not delete database rows or objects in either S3 bucket and never starts a new audit/cleanup automatically. Active explicitly authorized jobs persist across restarts. Stop in admin if needed before further deployment. No client mobile update required for this server-side maintenance.

## Stage 5.3: incremental snapshots, bounded weekly deduplication

Default remains full v1 backups. No new environment variables. Existing v1 manifests and jobs are unchanged; both formats are accepted by the independent cleanup audit. Enable v2 only in Admin > Хранилище > Резервное копирование S3 after setting lifecycle rules on the independent private destination: retain `bubble-backups/v1/` 14 days; `bubble-backups/v2/manifests/` 14 days; `bubble-backups/v2/objects/` 23 days. Verify there is no broader overlapping expiration rule that expires v2 objects earlier. With versioning, configure noncurrent versions appropriately. Review data retention obligations (deleted user content may remain up to 23 days) before enabling. The checkbox records operator attestation, not automatic provider verification. Do not change production-bucket lifecycle. Credentials must permit GET and PUT on v2 and return definitive 404 for absent objects (restricted ListBucket may be necessary); no delete permission needed for the app. No provider configuration is changed by deployment.

Each v2 run pins its version and UTC epoch at creation (floor Unix timestamp / 7 days). Objects are content-addressed by SHA-256 and size within that epoch. Source content is still read and checked against metadata on every run. Existing backup bytes are read and hash-checked; only a definitive 404 allows a new upload and readback. Corruption or permission/network errors fail the run rather than overwrite shared objects. Daily manifests are complete standalone inventories (version 2), with explicit backupKey per entry. A generation may start a new full set every seven days, intentionally avoiding indefinite references and unsafe application-side garbage collection. 23-day expiry exceeds 7 days + 1-day maximum run duration + 14-day manifest retention with a margin. Retain all referenced objects until their last manifest expires; never apply v1's 14-day rule to v2 blobs. No application deletes or rewrites old v1 snapshots. Old full snapshots expire naturally. Reverting the admin toggle changes future runs only; do not remove v2 lifecycle rules or downgrade code until v2 manifests expire. Restore by manifest backupKey, not by guessing a v1 path. Do a v2 isolated restore drill before relying on v2. The current audit and cleanup retain their exact freshness and triple-read checks.

Capacity: at constant 410 MB, up to 4 weekly generations (~1.64 GB) in steady state, plus manifests, growth, incomplete runs, versions and overlapping legacy copies during transition. Verify real bucket usage; no guarantee of fitting a given quota. Daily verification still reads source and backup bytes, so this optimizes writes and storage, not read traffic. Admin shows newly written/reused logical bytes for each run, not billing or physical bucket usage.
