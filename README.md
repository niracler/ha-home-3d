# Home 3D Dollhouse Card (`ha-home-3d`)

<p align="center">
  <a href="https://niracler.github.io/ha-home-3d/"><strong>Live 3D / 2D Demo</strong></a> ·
  <a href="./README.zh-CN.md">简体中文</a>
</p>

An interactive **3D / 2D dollhouse floorplan card** for Home Assistant built with Three.js — featuring real astronomical lighting, Sims-style wall cutaway, a unified **One-Card Three-States** interaction (Hover → In-Place Control → 3D Postcard), a 3D Museum turntable, a built-in layout editor, and a standalone **read-only 3D + 2D blog embed** (`<home-3d-viewer>`).

![Home 3D Dollhouse overview](./docs/preview-3d.webp)

## Quick Start

### 1. Install in Home Assistant (HACS)

1. Open **HACS → Frontend → Custom repositories** and add `https://github.com/niracler/ha-home-3d` (category: **Dashboard**).
2. Download **Home 3D Dollhouse Card** and reload Home Assistant.
3. Create a `panel: true` view and add `type: custom:home-3d-card` (see minimal config below).

<details>
<summary>Build & install manually from source</summary>

Requires Node.js 26 LTS and `pnpm`.

```bash
pnpm install --frozen-lockfile
pnpm build
# Copy dist/ha-home-3d-card.js to /config/www/home-3d/ha-home-3d-card.js
# Register Lovelace resource: /local/home-3d/ha-home-3d-card.js (JavaScript Module)
```

</details>

### 2. Standalone Read-Only Blog Embed (3D + 2D + Sandbox)

Build the static embed bundle (`dist-embed/`):

```bash
pnpm run build:embed
```

Drop `dist-embed/` into any static host (Astro, Next.js, Hugo, Hexo, GitHub Pages) and embed via `<iframe>` or `<home-3d-viewer>`. Visitors can switch freely between **3D perspective** and **top-down 2D floorplan**, inspect every item in the **3D Museum**, and toggle lights locally in **Sandbox mode** without touching your Home Assistant instance.

```html
<iframe
  src="/home-3d/embed.html?config=/home-3d/floorplan.json&mode=3d&gate=auto"
  loading="lazy"
  style="width: 100%; height: 560px; border: 0; border-radius: 16px;"
></iframe>
```

Query parameters: `config`, `snapshot`, `mode` (`3d|2d`), `theme` (`auto|day|night`), `drawer` (`1|0`), `scrubber` (`1|0`), `poll` (ms, default `60000`), `gate` (`1|0|auto`).

## Key Views

| Top-Down 2D Floorplan | 3D Museum Postcard |
| --- | --- |
| ![2D top-down floorplan](./docs/preview-2d.webp) | ![3D museum postcard](./docs/preview-museum.webp) |

## Highlights

- **3D Dollhouse & True Top-Down 2D Plan**: Dynamic sightline wall cutaway, real `sun.sun` astronomical lighting aligned to `north_angle`, baked floor AO, and smooth `camera-controls` gestures + Sketchfab shortcuts (`?` for cheat-sheet).
- **One-Card Three-States**: Hover previews seamlessly expand in place on click (keeping personal notes and anchor pin intact) and open a lazy-loaded, self-disposing **3D turntable postcard** for every hoverable object.
- **Safe, Responsive HA Control**: Watched-entity WebSocket filtering, per-entity serialized optimistic command coalescing (immune to delayed out-of-order echoes), explicit `turn_on`/`turn_off`, offline blocking, and native `<dialog>` confirmations for power switches and PCs.
- **Built-In Visual Layout Editor**: Drag furniture and devices with anti-wall-clipping, undo/redo, and strict view-scoped `lovelace/config/save` via `layout_id`.

<details>
<summary>Minimal Lovelace YAML configuration</summary>

```yaml
type: custom:home-3d-card
layout_id: tablet-home
title: My Home
default_mode: 3d
theme_mode: auto
north_angle: 0
weather_entity: weather.home
sun_entity: sun.sun
rooms:
  - id: living
    name: Living Room
    area_sqm: 18.5
    bounds: { x: 0, z: 0, width: 4.2, depth: 4.4 }
    floor: oak
    temperature_entity: sensor.living_temperature
    humidity_entity: sensor.living_humidity
walls:
  - id: north
    x1: 0
    z1: 0
    x2: 4.2
    z2: 0
    openings:
      - type: window
        offset: 2.1
        width: 1.6
furniture:
  - id: bed_1
    kind: bed
    name: Bed
    x: 2.1
    z: 1.2
    width: 1.8
    depth: 2.0
    height: 0.52
devices:
  - id: lamp_1
    entity: light.bedside_donut
    name: Donut Lamp
    kind: donut_lamp
    x: 0.8
    z: 0.7
    y: 0.52
```

</details>

<details>
<summary>Local development & privacy boundary</summary>

```bash
pnpm dev        # Local preview with demo layout
pnpm typecheck  # Strict TypeScript check
pnpm test       # Native Node.js unit tests
```

To preview your private home layout locally without committing it, create a gitignored `src/dev/personal.local.ts` (and optional images under `public/local-assets/`). `src/dev/main.ts` loads it automatically when present.

</details>

[Contributing](./AGENTS.md) · [Changelog](./CHANGELOG.md) · [MIT](./LICENSE)
