# Work pilot 03 — modular configuration and creation dialogs

## Tenant configuration

The existing service administrator (password-protected admin panel, Organizations) manages `enabledModules` and `hiddenTabs` for each organization. Organization OWNER, ADMIN and MANAGER may update only `hiddenTabs` under Settings. MEMBER and VIEWER cannot update this policy. Overview and Settings always remain available; if Team is hidden, an authorized administrator can still open Team from Settings.

The existing registry has two optional functional modules: projects and corporate AI. Team is part of the core and its navigation can be hidden. Hiding navigation is not an authorization change and does not erase existing data. The current AI implementation depends on projects, so switching projects off also disables corporate AI. API entry points, task AI proposal application and monitoring workers check module availability; disabling AI cancels pending monitoring jobs and turns off monitoring on existing tasks. Already executing provider requests cannot be retroactively canceled by this policy. Re-enabling a module does not automatically re-enable monitoring. Existing tenants retain both modules by default. Future scheduling, shifts, reporting and storage features will extend this registry as they are implemented; no unavailable module is shown.

## Unified creation interaction

The reusable native WorkCreateDialog opens from a primary button. Organization, project, task, subtask, department, invitation and AI trigger creation use this pattern. The organization button is available to allowlisted service administrators even with existing organizations. In Team, Add employee is in Employees; role selection and link generation are inside the dialog. Invitations below are the active link list and revocation controls. New feature PRs should use the same dialog, including role creation.

## Next dedicated PR (03A, before the original dictionaries PR 04)

Custom organization roles and permissions, requested after approval of the original roadmap:
- tenant-scoped role definitions, name, permission catalog, role editor and assignment to memberships/invitations;
- system OWNER protected against removal/escalation, preserve existing built-in roles and migrate without loss of access;
- service administrator controls module availability, company leader controls role grants within that ceiling;
- explicit permission checks in existing server APIs and matching UI, default deny for new permission keys; never infer authority from a role's name;
- prevent cross-tenant assignment and self-escalation, protect the last owner, audit role creation, update, assignment and deletion; define safe deletion semantics and update/invalidate outstanding invitations;
- expose create role in Add employee (and separate role management), using WorkCreateDialog, with permission groups for team, projects, AI and later modules;
- integration tests for privilege boundaries, invitations and role changes.

Custom roles are intentionally not implemented in PR 03; introducing arbitrary roles safely requires an authorization migration, not merely a new role name in a dropdown. This adds one dedicated step before the previously planned PR 04.

## Deployment and verification

Run the standard Prisma migration and build. Test existing and newly created organizations, both themes, admin/service configuration, leader navigation, blocked direct project/AI endpoints, monitoring cancellation, tenant isolation, and keyboard focus/validation/error handling in every creation dialog. Android/iOS applications do not require new versions for this Work web change.
