# Changelog

All notable changes to NaiveN will be documented in this file.

This project follows Conventional Commits. Release entries should group changes by user impact.

## Unreleased

### Added

- Schema-first page model for components, props, children, styles, and events.
- Automatic Naive UI component registration with lazy loading.
- Drag-and-drop component palette and sortable canvas.
- Recursive renderer for schema nodes.
- Inspector for editing text nodes, component props, scale, and node size.
- Light and dark theme switching.
- Page structure presets for layout, top bar, tabs, menu, and page header.
- Vue 3 SFC code generation with automatic Naive UI imports and Tailwind class output.
- Monaco-based code preview with Prettier formatting.
- Unit tests for the schema helpers and Vue SFC generator (Vitest), run in CI.
- Dependabot configuration for npm and GitHub Actions updates.
- Plugin API: third-party component registration, custom property editors,
  generator hooks, and a bundled example plugin (see `docs/plugin-api.md`).
- Online demo deployment on Cloudflare Workers (static assets).
- Autosave to `localStorage`, node duplication, and keyboard shortcuts
  (Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z, Ctrl/Cmd+D, Delete).

### Fixed

- Plugin `transformNode` generator hooks now run on nested nodes, and
  dropped or rewritten nodes no longer leave stale imports or
  event-handler stubs in generated code.
- Persisted page validation now checks style, events, JSON-safe prop
  values, and duplicate node ids, so a corrupt saved page falls back to a
  fresh page instead of reaching the canvas.
- Naive UI component registration is now idempotent: re-running it no
  longer replaces configured metadata overrides (default props, property
  schema, starter children) with raw discovered metadata, and custom
  components are grouped under "Custom" in the palette instead of
  "Naive UI". Registry behavior is covered by unit tests.
- Schema validation and prop/style updates now reject `__proto__` keys,
  which dynamic assignment and exported object literals would otherwise
  treat as a prototype setter and silently drop.

### Changed

- Builder UI redesign: glass top bar, two-column component cards, device
  preview widths (desktop / tablet / mobile), browser-chrome canvas frame,
  panel slide transitions, and an editable page name.
