# Home 3D Dollhouse Card (`ha-home-3d`)

An interactive **3D/2D dollhouse floorplan card** for Home Assistant built with Three.js — inspired by [Heyanpo](https://heyanpo.com/), with a standalone **read-only blog embed** bundle (`<home-3d-viewer>`).

## Features

- **3D Architectural Maquette & True Top-Down 2D Floorplan**: Telephoto 26°→34° adaptive dollhouse and strictly vertical 0°-tilt 2D plan with **Sims-style dynamic camera-facing wall cutaway** (auto-lowering front walls + attached wall fixtures while keeping back walls tall), adaptive close-up focus height, silky exponential damping, studio PMREM reflections, cached 2048² PCF soft shadows, and hinged doors driven by `binary_sensor` contacts.
- **Classic 3D Showcase Controls & Touch/iPad 60fps Engine**: 1-finger / left-drag orbit, 2-finger / right-drag floor-locked pan, midpoint/cursor-anchored zoom with 180 ms 2→1 release anti-snap protection, merged architectural & furniture draw calls (`~250` calls), opaque WebGL2 canvas (`alpha: false`), native Retina idle quality with adaptive gesture DPR/blur bypass, **watched-entity WebSocket filtering** (ignoring unrelated HA entities), and **0 ms optimistic control updates** with automatic error/timeout rollback.
- **Real Astronomical Sun & Live Lighting**: Syncs sunlight direction with `sun.sun` azimuth/elevation rotated by `north_angle` while displaying true local clock time, plus warm `PointLight` pools (IKEA VARMBLIXT donut lamp, desk & screen bars, ambient lamps), 270° dual-glass panoramic PC case, glowing screens, frame-rate-independent spinning fan blades, `hvac_action`-aware AC airflow, and diffuser mist.
- **Anti-Misclick Control Popover & Modal Confirmations**: Hovering over devices, furniture, or collectibles (`dakimakura`, `blahaj`, posters) shows a floating hairline tooltip. Tapping a 3D device opens an explicit `turn_on`/`turn_off` confirmation popover (never blind `toggle`), gates high-risk `switch`/`pc` controls behind a native `<dialog>` confirmation modal, disables offline entities, and flags offline door sensors clearly.
- **Visual Layout Editor with Strict View-Scoped HA Save**: Drag furniture, pillows, `blahaj`, pixel stickers, and HA devices with single-pointer drag ownership, anti-wall-clipping, and sticky **保存到 HA 仪表盘** footer (`lovelace/config/save` strictly scoped to the active view via `layout_id`, with remote conflict detection and undo-to-baseline draft cleanup).
- **Standalone Read-Only Blog Embed**: Drop `dist-embed/` into Astro, Hexo, Hugo, Next.js, or GitHub Pages as an `<iframe>` or `<home-3d-viewer>` custom element with an immutable `readonly` lock, optional click-to-interact scroll protection (`interaction-gate`), and sanitized live `snapshot_url` polling.

## Installation (Home Assistant)

1. Build the standalone Lovelace ES module:
   ```bash
   pnpm install
   pnpm build
   ```
2. Copy `dist/ha-home-3d-card.js` to `/config/www/home-3d/ha-home-3d-card.js`.
3. Add a Lovelace Dashboard Resource (`/local/home-3d/ha-home-3d-card.js?v=0.10.0`, Type: `JavaScript Module`).
4. Add a `panel: true` view with card type `custom:home-3d-card` (recommended: set a unique `layout_id` for strict view-scoped HA saves).

## Key Configuration Options

```yaml
type: custom:home-3d-card
layout_id: tablet-home    # Stable ID for strict current-view HA save & draft isolation
title: My Home
default_mode: 3d
theme_mode: auto
north_angle: 0            # True North heading in degrees clockwise from top (-Z): 0=N, 90=E, 180=S, 270=W
show_time_scrubber: false # Keep real-time sun/clock; set true to show manual 24h slider
readonly: false           # Set true to hide editor & disable all HA service mutations
show_drawer: true         # Show "At Home Now" status drawer (works read-only too)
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
  - id: shark_1
    kind: blahaj          # 3D IKEA BLÅHAJ 100cm shark plushie
    name: BLÅHAJ 100cm
    x: 2.4
    z: 1.35
    y: 0.52
    width: 0.42
    depth: 1.0
    height: 0.24
    rotation: -14
    note: Desk & nap companion
devices:
  - id: lamp_1
    entity: light.bedside_donut
    name: Donut Lamp
    kind: donut_lamp
    x: 0.8
    z: 0.7
    y: 0.52
    note: IKEA VARMBLIXT amber glass lamp
```

## Standalone Read-Only Blog Embed

Build the static blog embed bundle (`dist-embed/`, keeping `dist/ha-home-3d-card.js` untouched):

```bash
pnpm run build:embed
```

Deploy `dist-embed/` to any static site folder (e.g. `public/home-3d/` on Astro/Next.js/Hexo/Hugo/GitHub Pages).

### Option A: Responsive `<iframe>`

```html
<iframe
  src="/home-3d/embed.html?config=/home-3d/floorplan.json&snapshot=https://status.example.com/home-snapshot.json"
  loading="lazy"
  style="width: 100%; height: 560px; border: 0; border-radius: 16px;"
></iframe>
```

Supported query params: `config`, `snapshot`, `mode` (`3d|2d`), `theme` (`auto|day|night`), `drawer` (`1|0`), `scrubber` (`1|0`), `poll` (ms, default `60000`), `gate` (`1|0|auto` for click-to-interact scroll protection).

### Option B: `<home-3d-viewer>` Custom Element or JS Mount

```html
<home-3d-viewer
  config-url="/home-3d/floorplan.json"
  snapshot-url="https://status.example.com/home-snapshot.json"
  poll-interval-ms="60000"
  mode="3d"
  theme="auto"
  drawer="true"
  style="width: 100%; height: 560px; border-radius: 16px;"
></home-3d-viewer>
```

Or mount programmatically via `window.mountHome3DViewer(el, config, initialStates?)`. `<home-3d-viewer>` unconditionally enforces `readonly: true` (zero editor controls, zero service calls) and pauses polling automatically while the browser tab is hidden.

### Sanitized Live Snapshot JSON Recipe (No HA Auth Exposed)

Never expose a Home Assistant Long-Lived Access Token in client-side blog code. Instead, publish a tiny allowlisted JSON file (via an HA automation + `rest_command` to a Cloudflare Worker / KV / S3, or a small backend proxy) with generic alias keys matching your public floorplan config:

```json
{
  "updated_at": "2026-01-01T12:00:00Z",
  "sun": { "elevation": 36.4, "azimuth": 198.0, "state": "above_horizon" },
  "weather": { "state": "partlycloudy", "temperature": 19.5 },
  "states": {
    "living_temp": { "state": "22.6", "attributes": { "unit_of_measurement": "°C" } },
    "living_humidity": { "state": "52", "attributes": { "unit_of_measurement": "%" } },
    "donut_lamp": { "state": "on", "attributes": { "brightness": 220 } },
    "desk_pc": "on"
  }
}
```

Example Home Assistant `rest_command` payload (triggered every few minutes by an automation):

```yaml
rest_command:
  publish_blog_home_snapshot:
    url: "https://your-worker.example.com/home-snapshot"
    method: POST
    headers:
      Authorization: "Bearer !secret blog_snapshot_push_token"
      Content-Type: "application/json"
    payload: >-
      {{
        {
          "updated_at": now().isoformat(),
          "sun": {
            "state": states("sun.sun"),
            "elevation": state_attr("sun.sun", "elevation"),
            "azimuth": state_attr("sun.sun", "azimuth")
          },
          "weather": {
            "state": states("weather.home"),
            "temperature": state_attr("weather.home", "temperature")
          },
          "states": {
            "living_temp": { "state": states("sensor.living_temperature"), "attributes": { "unit_of_measurement": "°C" } },
            "donut_lamp": { "state": states("light.bedside_donut"), "attributes": { "brightness": state_attr("light.bedside_donut", "brightness") } }
          }
        } | to_json
      }}
```

If `snapshot_url` is unreachable or omitted, `<home-3d-viewer>` falls back cleanly to embedded static states without errors.

## Local Development

```bash
pnpm dev
```

For personal home layouts during local development, create a gitignored `src/dev/personal.local.ts` (automatically loaded by `src/dev/main.ts` and excluded from Git).

## License

MIT
