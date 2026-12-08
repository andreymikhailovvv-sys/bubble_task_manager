# Social content / Work

The editorial core is opt-in per organization (`social`); existing companies remain unchanged. No separate identity, Render service, or personal Task proxy. The old helper's weekly plans, month calendar, post review and anchored comment threads are reimplemented using Work membership and permissions. Staff may collaborate on organization posts; viewers read; reviewers approve, request fixes or reject. Published is a manual marker, not network publishing. Editing a non-published post invalidates approval and resets the week. Comments retain their original quotation and content revision.

## Next extension: media layout packages

Keep the editor and calendar independent of any organization's branding. A future tenant-scoped package registry should identify rubric, template version, structured input schema, asset requirements and output dimensions. A post may optionally reference a pinned template version with validated typed values, references to organization-owned media, and an output manifest. The common generator should use an allowlisted declarative renderer (never tenant-provided executable code), check text limits and required assets, preview and batch render, store outputs in Work object storage, and invalidate generated output when inputs change. Do not hard-code rubrics into the shared core or store credentials with templates. Organizations without a package can use ordinary posts. Source fields and date/time are generic; multiple posts per day are supported.

Notifications, AI-assisted text editing, actual media templates and publication connectors are separate follow-up work. Old records and accounts are not automatically imported.


## Editorial roles and weekly document

The organization owner is always an editor and is the only actor who may assign editorial roles to existing members through the Social team panel. Author and editor assignments are independent of corporate roles. After migration, existing non-owner members initially have viewer status; owners explicitly assign authors/editors. Previous read permissions remain relevant to viewers only. Legacy social write/review flags in general custom roles do not grant editorial rights. The weekly document loads full post text in a single request; comment threads load on demand, with revision-checked text selection. Calendar counts include comments and replies. A reviewer can directly approve, request fixes or reject a non-empty unpublished post; authors can submit individually or by week. Editing invalidates prior review. Concurrent changes use the revision captured at the start of editing.


## First visual package

The owner can explicitly enable or disable `space-v1` from Social. Select the rubric Космос в цифрах on a post to open the visual editor. The first fixed template is `space-number-v1` (Космос в цифрах), a 1080×1080 graphic with number, unit, short explanation and optional brand label. The browser canvas uses a single drawing routine for preview and PNG download. Saved validated input is stored with the post and version identifier; no external image service, AI generation, or separate binary storage is required. Existing saved layouts remain readable when the package is disabled. Other tenants do not receive the package unless their owner enables it. The draft template is a functional example, not a verified corporate brand asset. Text review status is independent of visual layout changes.

Rubric suggestions persist per tenant, even after deleting a post. Authors may finish a week without assigning per-post editorial decisions; only editors can approve, reject or request rework. A rework status persists after text edits and is changed to in_review only by an explicit repeat-review action. Historical published posts remain read-only.


## Seasonal templates and unified post editor

The create/edit form exposes the appropriate visual fields as soon as the rubric matches an enabled template. A changed, valid visual is saved in the same post create/update transaction. An untouched template is optional; existing saved visuals remain unchanged unless replaced. The separate post visual panel remains available for download and editing. The package now contains space-number-v1 and space-three-v1 (three text details with a heading), both square PNG 1080×1080 with a shared winter overlay. The optional season field defaults to normal for legacy visual records. For the organization whose normalized name is exactly ВДНХ, new visuals use the default footer Центр «Космонавтика и авиация»; other organizations receive an empty footer. No schema migration is necessary. The visual design is illustrative, not verified against a corporate brandbook.
