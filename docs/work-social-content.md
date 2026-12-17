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


## Photo-based layouts

The package now offers Interesting Details (space-details-v1, rubric Интересные детали) and Then/Now (space-then-now-v1, rubric Тогда/сейчас). Existing Три детали rubric names in enabled package organizations are renamed by migration; old text-only layout records retain their original template and remain available in read-only visual preview. In the post edit form they can be replaced with a new photo layout.

Details uses one uploaded image and 1–5 numbered points, with coordinates relative to the original photo. Each has a name; an additional caption is permitted only for 1–3 points. Adding a fourth clears the captions, with a warning in the editor. Comparison uses two independent image/title/caption groups and two explanation cards. Both use the shared seasonal layer, and the same 1080×1080 canvas renderer for preview and PNG. The default brand remains scoped to the organization named ВДНХ.

Images are resized and re-encoded as JPEG on the client (maximum source 25 MB, longest edge at most 1440 px, data URL up to 600,000 characters per image). They are stored in the separate tenant-owned post JSON column visualPhotos, atomically with layout metadata. The weekly API selects only layout metadata, while the authorized detail endpoint hydrates photos on demand. They are deleted automatically with their post. Original full-resolution files are not retained, and this storage is not part of the Files/S3 module quota. No external URL or SVG is accepted as a stored photo.


## Visual workspace refinement

Both photo templates use the same star/orbit gradient background as the numeric template. Photos use a fixed rounded clipping frame and cover fit by default, with independent 1–2.5× zoom and normalized horizontal/vertical position. Markers stay in source-photo coordinates, are draggable directly on the large canvas with pointer capture, and support dark/light high-contrast variants. Cropped-out markers are reported and block apply/export until repositioned. Legacy records without crop/style fields use centered cover and dark markers. Existing source points are retained. The renderer uses shared rounded cards and a revised winter layer with soft corner snow, curved cables, varied luminous bulbs and sparse flakes. A full-size modal provides the preview on the left and settings on the right, and stacks on narrow screens. Draft visuals are applied to the unsaved post; existing visuals use revision-checked save. Rubric colors are deterministic, with dedicated colors for the three built-in types and a five-color palette for custom rubrics. No database migration or changes to editorial permissions.


## Archive layout and fixed visual workspace

The visual modal uses a bounded grid with a non-scrolling header and footer, a fit-to-viewport canvas and an independently scrolling settings column. Background wheel events are blocked outside the settings column; the backdrop is blurred. The weekly document uses separate raised day surfaces and distinct post cards. The details template adds an optional title chip inside the photo, flat white light markers, selection/removal controls and horizontal cards (up to three columns). The comparison template uses title and year chips inside each photo and larger explanatory panels. Legacy captions remain stored but are no longer rendered. The archive template accepts one photo, a title, year, up to three free-positioned annotation boxes with independently draggable line endpoints, and a description. Photo metadata remains in the same JSON storage, images are loaded on demand, and no schema migration is necessary. All four templates use the shared seasonal layer.


## Editorial, role and passport refinements

Partial weeks can be submitted by authors (or owner) with any number of draft posts, including textless posts. Editors complete the week only when every existing post has a decision or is already published; no requirement to fill all dates. Rework and rejection count as decisions. Re-submission is available for posts needing changes, independent of body text. The exhibit passport uses a single image, title, zero to six icon/label/value rows and one to three facts. The image is stored separately using the existing photo payload. Detail captions are retained for all one to five points and rendered with adaptive text sizing. Winter garlands now consist of three short corner accents. No schema change is required. Custom roles can hide individual tabs using stored permission flags; hidden modules' capabilities are filtered at runtime, with team visibility remaining a navigation setting. System roles and owner access are unchanged.


## Branding and passport typography

The common visual editor can upload transparent PNG logos, apply a saved organization logo or remember the current one. The organization setting is tenant-scoped and writable by social authors/editors; each post stores a separate logo snapshot in visualPhotos, so replacing a preset does not alter previous posts. The header has a reserved 218×76 logo area. The venue suggestion is available in every template, saved names prefill new drafts and the default recognizes organization names containing the VDNH token. Branding uses a new additive Organization JSON column; no external image URLs are accepted. Passport drafts start with three rows, allow 3–6 on save, pad legacy short drafts without losing data and retain read-only preview of old records. Row typography is vertically centered, word-aware and sized by available space. Facts use numbered light markers. Archive callout heights follow measured text lines and share geometry between canvas and pointer dragging.

### Guess the Detail (Угадай по детали)
The space package includes a sixth publication template, `space-guess-v1`: a rounded photo crop at 200% by default (reset restores that crop), an editable question and exactly three short answer labels with selectable vector space icons. The image and logo use the existing split/hydrate pipeline. Preview and PNG export share the canvas renderer. Interesting Details stores optional independent normalized marker coordinates; existing x/y remain the detail target. Cards in Interesting Details, Then/Now and Exhibit Passport are white, with a divider between passport labels and values. All templates share the enlarged top-right logo slot.

## S3 for B2B social content (December 2026)
The existing organization S3 bucket stores new publication payload snapshots under **Контент-планы** and photographic media, reusable logos and per-rubric layout presets under **Визуальный контент**. Each organization has isolated managed folders; only database file references and operational indexes are used to locate those objects. Publication status, revisions, text for fast moderation and anchored comments continue to be held in PostgreSQL as operational data; the S3 post JSON is a durable copy, not yet the only source of editable text.

Folder sizes are computed from the tracked S3 objects. A storage manager who also has social review privileges can independently clear either folder after an irreversible-action confirmation. Clearing plans deletes publication records and their comments; clearing visuals removes photo references, saved logos and saved rubric templates. Neither action modifies other organizations. The system uses the existing WORK_S3 settings; organizations with Social enabled and an unset storage quota receive a 100 MiB quota. No additional environment variables are required. Older pre-feature inline JSON remains readable until manually cleaned.
