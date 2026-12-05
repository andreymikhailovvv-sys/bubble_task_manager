# Work pilot 02/12 — access, onboarding and administrative audit

- A new employee may register directly on the invitation page using the existing username/password/email registration and consent flow. No new authentication system, shared passwords or manual password storage. Account creation and membership acceptance remain distinct. Email verification and trial-credit policies remain unchanged. If an account already exists, use sign-in.
- The allowlisted platform admin creates the organization. Invite the company's actual leader as ADMIN or MANAGER as appropriate. For a transfer of ownership, the current OWNER promotes the registered member to OWNER; only then may the original OWNER leave or be demoted.
- Removing the final OWNER through personal account deletion is blocked inside a serializable transaction. Role changes and member removals retain their existing last-owner checks.
- Current actor rights are rechecked transactionally when changing company settings, departments and invitations. Invitation rate-limit checks are inside the transaction. Unused invitations issued by a removed/demoted administrator are revoked; invitation acceptance also checks the issuer's current role.
- Audit covers company creation/rename, departments, members, invitations, account removal. Audit is persisted atomically with its action, restricted to OWNER/ADMIN, and displays the latest 100 events under Settings. Historical events before the migration are not fabricated. No passwords, raw invitation tokens or email addresses are logged. This is administrative audit, not a full log of all project or AI operations.

## Deployment and manual acceptance

Use the usual backup and Prisma migrate deploy before serving the new code. Migration only adds the audit table/index. Test invited new and existing accounts, expired/revoked links, demotion, concurrent invitation creation, cross-company audit access, and attempts to remove the last owner through both the Work UI and personal account deletion. Test both Work themes and existing personal signup/login. No new environment variables, native app release or S3 needed. Existing registration requires configured account email delivery.

## PR 03/12 — agreed addition: configurable organization tabs

Implement two independent layers on the server:
1. Platform admin, via the existing service admin panel, enables/disables available modules for each organization (including existing Projects and AI dispatcher).
2. Organization OWNER/ADMIN/MANAGER (configuration permission only; not permission to change members) may hide/show navigation tabs within the platform's allowed set.

Keep Overview and Settings as recovery anchors; Team access remains subject to permissions, with a way for authorized company administrators to manage employees even if its navigation is hidden. Hiding a tab never deletes records. Platform-disabled features must be enforced server-side, including direct routes, not only CSS. Organization-hidden tabs are presentation preferences, not revocation of existing role permissions. The same module registry should support later scheduling, shifts, records and reports. Store both layers per tenant; preserve defaults for existing companies, audit configuration changes, and filter dashboard shortcuts so hidden tabs are not advertised. Do not mix module implementation into PR 02.
