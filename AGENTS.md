# AGENTS.md

Repository guidelines for AI coding agents working on `ha-home-3d`.

## 1. Layered Architecture

`ha-home-3d` separates pure state/domain logic, Three.js rendering, HUD/editor UI, and the standalone blog embed:

1. **Domain & State Layer (`src/types.ts`, `src/state/`)**:
   - `src/state/entity-state.ts`: Home Assistant entity availability, unit-aware numeric parsing, device summaries, and explicit service resolution (`turn_on` / `turn_off`, never blind `toggle`).
   - `src/state/copy-dedupe.ts`: Single authoritative field-aware copy deduplication and 4-category normalization (`藏品`, `数码`, `家电`, `家居`) shared across all three card states.
   - Zero DOM or Three.js dependencies in `src/state/` so every rule is unit-testable with `node --test`.
2. **3D/2D Scene & Model Layer (`src/scene/`)**:
   - `models/`: Procedural architectural furniture (`furniture.ts`), smart devices (`devices.ts`), and geometry helpers (`primitives.ts`).
   - `lighting.ts`, `textures.ts`, `pixel-sprites.ts`, `builder.ts`, `engine.ts`: Real astronomical sun lighting, baked floor AO, Sims-style dynamic wall cutaway, and `camera-controls` 3D/2D navigation.
   - `museum-viewer.ts`: Lazy-loaded, self-disposing 3D turntable studio for single-item inspection and catalog browsing.
3. **UI & Card Controller (`src/ui/`, `src/index.ts`)**:
   - `hud.ts`, `editor.ts`, `styles.ts`: One-Card Three-States interaction (Hover → In-Place Anchored Card → 3D Postcard), native `<dialog>` and `<input type="checkbox" switch>` controls, and strict view-scoped Lovelace layout editing.
   - `src/index.ts`: `<home-3d-card>` custom element with watched-entity WebSocket filtering and per-entity serialized optimistic command coalescing.
4. **Read-Only Blog Embed (`src/embed.ts`, `embed.html`)**:
   - `<home-3d-viewer>` permanently locks `readonly`, supports both 3D and 2D switching, 3D Museum browsing, sanitized `snapshot_url` polling, and local-only visitor sandbox mode.

## 2. Privacy Boundary

- Never commit real home floorplans, personal coordinates, HA domains, or private photos into Git.
- Local personal overrides belong exclusively in gitignored `src/dev/personal.local.ts` and `public/local-assets/`.
- Public demos, screenshots, and `src/demo-layout.ts` must always use generic sample data.

## 3. Verification Commands

```bash
pnpm typecheck      # TypeScript strict check
pnpm test           # Native Node 26 unit tests (node --test)
pnpm build          # Standalone HA Lovelace module -> dist/ha-home-3d-card.js
pnpm run build:embed # Static read-only 3D/2D blog bundle -> dist-embed/
```

## 4. Git & PR Conventions

- Use Conventional Commits (`feat(ui): ...`, `fix(scene): ...`, `docs: ...`, `test: ...`).
- Keep `main` green via Pull Requests (squash or rebase merge only; no direct pushes to `main`).
- Do not run `git push`, merge PRs, or publish releases unless explicitly requested by the user.
