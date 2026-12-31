<p align="center">
  <img src="./docs/hero-en.svg" alt="Hakoniwa · A 3D/2D miniature diorama of your home for Home Assistant and blogs." width="100%">
</p>

<p align="center">
  <a href="https://niracler.github.io/hakoniwa/">Live Demo</a> ·
  <a href="./README.zh-CN.md">简体中文</a> ·
  <a href="./GLOSSARY.md">Glossary</a> ·
  <a href="./docs/adr/">ADRs</a>
</p>

## Quick Start

```bash
# Explore the built-in public sample diorama locally with simulated Home Assistant states
pnpm install
pnpm dev

# Build the single-file Home Assistant Lovelace card bundle (dist/hakoniwa-card.js)
pnpm build
```

Copy `dist/hakoniwa-card.js` and your `.glb` model into Home Assistant `/config/www/hakoniwa/`, register `/local/hakoniwa/hakoniwa-card.js` as a Dashboard JavaScript Module, and add the card:

```yaml
type: custom:hakoniwa-card
title: Studio Diorama
height: 560px
diorama:
  model: /local/hakoniwa/studio.glb
  north_angle: 180
  environment:
    sun_entity: sun.sun
  rooms:
    - id: lounge
      name: Lounge
      object: Room_Lounge
  bindings:
    - id: floor_lamp
      object: Lamp_Floor
      entity: light.living_floor_lamp
      name: Floor Lamp
      room: lounge
```

Requires Node.js 22+ and `pnpm` for local builds. Everything runs client-side in your browser — no external cloud relay.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./docs/preview-dark.webp">
    <source media="(prefers-color-scheme: light)" srcset="./docs/preview-light.webp">
    <img src="./docs/preview-light.webp" alt="Hakoniwa public sample diorama: daytime living room with cutaway walls, AC airflow, air purifier updraft, and a non-blocking Inspector Sheet in light mode; nighttime illuminated miniature with 3D selection brackets and light controls in dark mode" width="100%">
  </picture>
</p>

## Inspiration & Credits

Hakoniwa was directly inspired by [**pseudoyu**](https://www.pseudoyu.com/)'s interactive 3D apartment page [**pseudoyu.com/house**](https://www.pseudoyu.com/house) — seeing a real living space turned into an explorable miniature right on a personal site sparked the idea to build an open, reusable Home Assistant card and blog embed around the same concept.

Special thanks as well to [**heyanpo (へやんぽ)**](https://heyanpo.com), whose interactive 3D room design and warm matte craft inspired both `pseudoyu.com/house` and Hakoniwa's interface direction.

## Capabilities

Hakoniwa renders a single glTF 2.0 `.glb` miniature in both **3D perspective** (with dynamic camera-facing cutaway walls) and **2D orthographic floorplan** views, driven by live Home Assistant sun/weather lighting, **8 smart-device domains**, and non-IoT **Exhibits** with personal notes and 3D easter eggs.

<details>
<summary>Compare gestures, domains, and 3D feedback</summary>

| Domain / Target | Single Tap | Long Press / Right Click | Double Tap | Live 3D Visuals |
| --- | --- | --- | --- | --- |
| `light` | Toggle with 260 ms disambiguation & pending status | Brightness, color temperature (`K`), RGB swatches | Safe-area close-up | Zero-recompile warm/cool glow & 3D brackets |
| `climate` | Toggle or play micro-animation | Power, target temperature stepper, HVAC & fan modes | Safe-area close-up | Louver tilt & BVH wall-clamped cool/warm airflow |
| `fan` / `humidifier` | Toggle power | Power, speed/humidity slider, oscillation & presets | Safe-area close-up | Spinning 3D blades, forward breeze & mint/amber updraft |
| `media_player` | Play micro-animation & 3D bubble | Turntable transport, volume & Music Assistant cover wall | Safe-area close-up | Floating musical notes synced to active player |
| `switch` / `cover` / `vacuum` | Explicit power (`<dialog>` confirm for switches) or quick action | Companion light, cover slider, or room-clean scripts | Safe-area close-up | Diffuser golden mist, companion LED, status sync |
| `binary_sensor` / `sensor` | Micro-animation & 3D bubble (e.g. door knock) | Live reading, unit telemetry & relative timestamp | Safe-area close-up | Magnetic door angle decoupled from knock offset |
| **Exhibit** (non-IoT) | 3D easter egg & floating note bubble | Consumed cleanly (never fires surprise tap) | Safe-area close-up | Custom micro-animations & cross-room linked props |

</details>

## How it works

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./docs/architecture-en-dark.webp">
    <source media="(prefers-color-scheme: light)" srcset="./docs/architecture-en-light.webp">
    <img src="./docs/architecture-en-light.webp" alt="Hakoniwa architecture pipeline: from Blender glTF 2.0 .glb Model Assets and Zod-validated Diorama Config (with gitignored Personal Diorama isolation), through the Three.js + three-mesh-bvh + camera-controls engine and Lit 3 + Floating UI card layer, to live Home Assistant dashboards and read-only blog embeds" width="100%">
  </picture>
</p>

## FAQ

<details>
<summary>Does this repository expose my real apartment layout or private Home Assistant entities?</summary>

No. All personal floorplans, coordinates, photos, and private Home Assistant domains live strictly inside `*.local.ts` and `public/local-assets/`, both excluded by `.gitignore` and `tsconfig.json`. Every public commit, screenshot, and test runs exclusively against the bundled **Sample Diorama** (`public/sample/studio.glb` and `src/sample/studio.ts`).

</details>

<details>
<summary>How do I embed a read-only diorama in a blog or portfolio without Home Assistant?</summary>

Set `read_only: true` in the card configuration and load `dist/hakoniwa-card.js` on any static page. All hardware controls and HA service calls are disabled automatically while keeping 3D/2D camera navigation, room switching, hover cues, personal notes, and Exhibit animations active:

```html
<script type="module" src="./hakoniwa-card.js"></script>
<hakoniwa-card id="home"></hakoniwa-card>
<script>
  document.getElementById('home').setConfig({
    title: 'My Studio',
    read_only: true,
    diorama: { model: './studio.glb', rooms: [], bindings: [], exhibits: [] },
  });
</script>
```

</details>

<details>
<summary>How do I prepare my own .glb model and bind nodes?</summary>

Export a single glTF 2.0 binary (`.glb`) from Blender or Sweet Home 3D with clear node names for exterior cutaway walls (`Wall_North`, `Wall_South`, `Wall_East`, `Wall_West`), rooms, smart devices, and non-IoT exhibits. Validate your config against [diorama.schema.json](./schema/diorama.schema.json) and [hakoniwa-card.schema.json](./schema/hakoniwa-card.schema.json), and see [docs/adr/](./docs/adr/) for naming, cutaway, and interaction contracts.

</details>

[Glossary](./GLOSSARY.md) · [ADRs](./docs/adr/) · [Contributing](./AGENTS.md) · [MIT](./LICENSE)
