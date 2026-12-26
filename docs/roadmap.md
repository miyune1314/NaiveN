# Roadmap

NaiveN is in v0.x development. The roadmap is milestone-based so each release can ship a usable slice without forcing the whole low-code platform to exist at once.

## v0.1

Status: mostly built.

- Project structure
- Schema types and helpers
- Component registry
- Automatic Naive UI component discovery
- Component panel
- Drag-and-drop canvas
- Recursive renderer
- Basic demo page

## v0.2

Status: built.

- Property panel from component metadata
- Runtime prop inference for unconfigured components
- Common page layout presets
- Light and dark theme support
- Window-style component resizing
- Undo and redo history

## v0.3

Status: built.

- Vue 3 SFC generator
- Automatic Naive UI imports
- Tailwind class output
- Prettier formatting
- Monaco code preview
- Copy or export generated code

## v0.4

Status: built.

- Plugin API (`definePlugin` / `installPlugin` / `uninstallPlugin`)
- Third-party component registration with palette categories
- Custom property editor hooks (plus a built-in color editor)
- Component package metadata (`importSource`, `importKind`, `tagName`)
- Generator extension hooks (import/tag resolution, node and source transforms)
- Bundled example plugin and an online demo deployment

## v1.0

Status: planned.

- Stable schema contract
- Documented plugin API
- Reliable code generation
- Strong test coverage for schema, registry, renderer, and generator
- Release process with changelog and migration notes

