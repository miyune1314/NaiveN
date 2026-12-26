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

### Changed

- Builder UI redesign: glass top bar, two-column component cards, device
  preview widths (desktop / tablet / mobile), browser-chrome canvas frame,
  panel slide transitions, and an editable page name.
