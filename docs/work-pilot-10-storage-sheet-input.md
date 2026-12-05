# Work pilot 10 — S3 storage and typed spreadsheet inputs

## Spreadsheet
All editable rows use a text input. Dictionary/member rows show matching existing options as the user types. Unmatched/ambiguous values are highlighted and cannot be submitted; no automatic dictionary creation. Several guide names can be separated with semicolons. Duplicate employee names include a username or ID suffix in suggestions. Existing archived values may remain unchanged. The monthly table fetches records for the selected venue, and creation checks occupancy within that venue. Other filters (search, guide, status) dim rather than hide occupied cells, retaining editable records and avoiding accidental overwrite. In All venues, existing records remain visible; new unassigned records use the full scope. Existing sheet formatting is preserved by position.

## Configure Timeweb Cloud
Create a private standard S3 bucket dedicated to Work. Start with 100 GB for the pilot if storing the original archive. Create an additional S3 user restricted to this bucket with Read and Write (GET, PUT, DELETE). Use the actual bucket endpoint/region from its dashboard. Set the following five variables on the **backend runtime** (not frontend Vite, repository or browser) and redeploy after merging:

```dotenv
WORK_S3_ENDPOINT=https://s3.twcstorage.ru
WORK_S3_REGION=ru-1
WORK_S3_BUCKET=your-private-bucket
WORK_S3_ACCESS_KEY=your-additional-user-access-key
WORK_S3_SECRET_KEY=your-additional-user-secret-key
```

The example endpoint and region are for Timeweb's Russian S3; use the actual region/endpoint. No credentials in Git, logs, screenshots or chat. The app uses AWS Signature V4 path-style HTTPS requests, no CORS configuration needed. Credentials must remain private. Do not change the bucket/endpoint after uploading production files without moving and verifying the existing objects.

## Acceptance
Deploy and allow the standard Prisma migration to run. In platform Admin > Organizations, enable Files and show in menu; set quota (default 25 GiB). The owner can hide the tab. Built-in OWNER/ADMIN/MANAGER have storage.read/manage; other roles require a custom role with explicit storage.read (download) and optionally storage.manage (upload/rename/delete). Files tab shows whether environment variables are configured (not a live connection test). Create a folder, upload a small PDF or text file, verify usage, refresh, download and compare hash/content. Confirm object exists in Timeweb object manager under work/v1/<organizationId>/<uuid>; file names and folders live in PostgreSQL. Rename it; object key remains unchanged. Delete and check object is gone and quota released. Try accessing a file from another organization or read-only user; must be denied. Temporarily use a small test quota and verify uploads exceeding it are blocked. Restore quota.

## Limits and failure recovery
Max file 25 MiB, max four concurrent transfers per backend instance, max 500 files and 500 child folders per folder, max 20 levels. Multiple files may be uploaded sequentially. Binary transfer through the backend with SHA-256 integrity verification; no public links. Usage includes pending/deleting reservations; serializable DB writes protect quota. An ambiguous failed upload remains PENDING; after 10 minutes a manager can delete it and release quota. Failed deletes remain DELETING and can be retried. Reducing quota does not remove existing files. Folder deletion is allowed only if empty. No multipart uploads, previews, external sharing, or automatic import.

## Backup and operations
Provider redundancy is not backup. Before pilot data is imported, configure separate scheduled PostgreSQL backups and a separate private backup bucket/backup account or destination, using a restricted backup identity; copy objects with rclone copy (not sync/delete) and retain dated DB snapshots/manifests. Periodically verify a restore to a separate environment. Versioning/lifecycle settings may affect actual billed bytes; the in-app quota counts current metadata and reservations, not provider-retained historical versions. There is no automated backup or orphan reconciliation in this PR. Do not delete a company or change bucket configuration outside the app without an export and an explicit cleanup plan. The file manager does not replace existing personal task attachments.

No S3 keys were supplied and no live bucket operations were performed while authoring. CI tests cover permission/quota/signing and sheet choice logic; integration and browser acceptance remain required.
