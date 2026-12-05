# Work pilot · PR 01 — Lavender Graphite

Design-only scope. Existing Work permissions, personal APIs, data models and the separate lazy login entry are unchanged.

- Work uses approved Lavender Graphite base colors, semantic action tokens and a single background.
- Theme preference is stored locally under a Work-specific key; default is light. The switch is on the entry, invitation and authenticated header.
- Shared task/AI components receive Work theme tokens through the provider; the previous body theme is restored on unmount. The quick chat no longer forces dark mode.
- Primary actions share the same background and text; destructive actions use separate danger tokens.

## Acceptance checks

Open the Work host and test login, invitation, overview, projects, team, settings, task focus, subtasks, quick AI and dispatcher in both themes. Reload after switching, switch between organizations and open a task dialog. Verify keyboard focus and readability on mobile, then verify the personal Planner theme is unaffected. No database migration or native app release required.

## Roadmap

Next PR: corporate permissions and onboarding. Modules, dictionaries, scheduling, shifts, collaboration, reports, storage, import and pilot acceptance are separate subsequent changes.
