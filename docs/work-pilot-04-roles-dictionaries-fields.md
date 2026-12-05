# Work pilot 04 (combined 03A + 04)

## Roles and permissions

Built-in OWNER/ADMIN/MANAGER/MEMBER/VIEWER remain. Built-in OWNER, ADMIN and MANAGER can define named custom roles and assign them when inviting a new employee or changing an existing employee. MANAGER cannot promote someone to MANAGER, ADMIN or OWNER or edit their membership. Custom roles are stored with a safe VIEWER baseline; permissions are resolved server-side from the current tenant role, then projected into separate project and AI capability profiles. No custom role grants member administration, ownership, or platform rights. The directory remains readable by organization members, with emails limited to built-in OWNER/ADMIN. A custom role can control access to projects, own project work, all project management, own AI use, company dispatcher/monitoring, catalogs, and tab configuration. Required prerequisites are validated server-side; module availability remains the upper bound. New modules add permissions when implemented. No permission is inferred from a name.

Editing permissions immediately changes the next authorization check for assigned employees and revokes unused invitations for the role. Archiving requires reassigning members, revokes unused invitations and preserves historical role records. All lookups and writes are tenant-scoped and logged. Limit: 200 custom roles per organization. Existing users and invitations are not rewritten.

## Dictionaries and fields

Settings has a catalog manager (create/rename/archive dictionaries and values, sort values, optional color). The optional excursion template adds venues, types, payment and booking sources without overwriting existing codes. The field builder defines excursion fields: text, number, dictionary list and employee reference; visibility, required flag, ordering and dictionary association. Field kind and dictionary association are immutable after creation to preserve future stored values; archive and recreate to change type. Definitions are stored now, event values and the actual excursion form will be implemented in PR 05/06. Limits: 100 active dictionaries, 500 active entries per dictionary and 100 active fields.

## Unified windows

Work task focus uses one central simple-planner dialog, with heading/actions, description, status/priority/deadline, subtasks, expandable settings and separate AI dialog opened on demand. Subtask detail uses the same modal design and explicit save, with color-coded importance. Existing comments adapter receives Work-scoped theme styles. No personal planner code is changed.

## Deployment and verification

Run the standard Prisma migration and build. Exercise role assignment and invitation acceptance, changes and revoked invites, rejected cross-tenant IDs, last owner protection, disabled modules, empty/readonly roles, catalog archive restrictions, field creation and editing, template idempotence, task/subtask editing and AI in both themes and on narrow screens. No mobile release. The prior 03A and 04 are intentionally one PR. Next: 05 scheduling backend.
