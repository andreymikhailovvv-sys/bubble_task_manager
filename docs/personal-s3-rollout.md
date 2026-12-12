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
