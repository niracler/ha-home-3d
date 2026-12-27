# Changelog

All notable changes to `ha-home-3d` are documented here.

## [0.21.0] - 2026-12-27

### Added
- **Unified One-Card Three-States (`一面三体`)**: Click-to-expand cards share identical geometry, typography, personal comments (`碎碎念`), and bottom anchor pins with hover previews, adding a balanced inline footer bar and compact single-row pills for minimal items.
- **Universal 3D Single Inspection**: Every hoverable object in the house — including appliances, sensors, door contacts, furniture, and pixel sprites (rendered as 3D acrylic standees) — can be clicked and opened in a single-item 3D turntable postcard.
- **Per-Entity Serialized Command Coalescing**: Enforces a single in-flight service call per entity and coalesces rapid toggles so delayed Home Assistant state echoes never revert user intent.
- **Repository Standards**: Bilingual `README.md` / `README.zh-CN.md`, `AGENTS.md`, Issue & PR templates, native Node 26 unit tests, HACS auto-release workflow, and GitHub Pages live 3D/2D demo deployment.

### Fixed
- Resolved catalog height drift during continuous pagination, model clipping across all 32 curated specimens (including resize+reset and 90° auto-rotate), phone landscape 2-column overflow, WCAG AA contrast gaps, and `Escape` / `Arrow` keyboard ergonomics with native `<input type="checkbox" switch>` and `<dialog>`.

## [0.20.0] - 2026-12-26

### Added
- Redesigned vertical 3D Museum Postcard with 5 flat category tabs (`全部 · 藏品 · 数码 · 家电 · 家居`), field-aware copy deduplication (`src/state/copy-dedupe.ts`), OBB-corner safe camera framing, and non-compounding gentle camera lean-in.

## [0.19.0] - 2026-12-26

### Added
- Native `<dialog>` Museum and Shortcuts modals, truthful offline device counts, mobile-first layout polish, and accessibility hardening aligned with Modern Web Guidance.

## [0.15.0 - 0.18.0] - 2026-12-26

### Added
- Lazy-loaded 3D Museum Turntable viewer, sightline interior wall cutaway, pixel-art wall/door scrolls, desktop & living-room 3D model library (BLÅHAJ, dakimakura, Switch dock, mechanical keyboard, ergonomic chairs, CNC Raspberry Pi 4B, top-load washer).

## [0.11.0 - 0.14.0] - 2026-12-25

### Added
- 4-stage astronomical solar/weather lighting, baked floor ambient occlusion, `camera-controls` Sketchfab gestures & keyboard navigation, camera presets, and read-only visitor sandbox mode.

## [0.10.0] - 2026-12-25

### Added
- Initial open-source release of `<home-3d-card>`, 3D/2D dollhouse renderer, built-in Lovelace layout editor, and standalone `<home-3d-viewer>` read-only blog embed.
