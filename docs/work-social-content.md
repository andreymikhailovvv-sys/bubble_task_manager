# Social content / Work

The editorial core is opt-in per organization (`social`); existing companies remain unchanged. No separate identity, Render service, or personal Task proxy. The old helper's weekly plans, month calendar, post review and anchored comment threads are reimplemented using Work membership and permissions. Staff may collaborate on organization posts; viewers read; reviewers approve, request fixes or reject. Published is a manual marker, not network publishing. Editing a non-published post invalidates approval and resets the week. Comments retain their original quotation and content revision.

## Next extension: media layout packages

Keep the editor and calendar independent of any organization's branding. A future tenant-scoped package registry should identify rubric, template version, structured input schema, asset requirements and output dimensions. A post may optionally reference a pinned template version with validated typed values, references to organization-owned media, and an output manifest. The common generator should use an allowlisted declarative renderer (never tenant-provided executable code), check text limits and required assets, preview and batch render, store outputs in Work object storage, and invalidate generated output when inputs change. Do not hard-code rubrics into the shared core or store credentials with templates. Organizations without a package can use ordinary posts. Source fields and date/time are generic; multiple posts per day are supported.

Notifications, AI-assisted text editing, actual media templates and publication connectors are separate follow-up work. Old records and accounts are not automatically imported.


## Editorial roles and weekly document

The organization owner is always an editor and is the only actor who may assign editorial roles to existing members through the Social team panel. Author and editor assignments are independent of corporate roles. After migration, existing non-owner members initially have viewer status; owners explicitly assign authors/editors. Previous read permissions remain relevant to viewers only. Legacy social write/review flags in general custom roles do not grant editorial rights. The weekly document loads full post text in a single request; comment threads load on demand, with revision-checked text selection. Calendar counts include comments and replies. A reviewer can directly approve, request fixes or reject a non-empty unpublished post; authors can submit individually or by week. Editing invalidates prior review. Concurrent changes use the revision captured at the start of editing.
