# Room Framing, Magnetic Picking, and Dual-Tree 3D Accessibility

To keep a **Hakoniwa Card** visually uncluttered while remaining effortless to operate on mice, touchscreens, keyboards, and assistive technology, room navigation and 3D interaction follow three architectural rules:

1. **Node-anchored Rooms for Control Dock framing**: Each **Room** in `diorama.rooms` references a named spatial node in the glTF **Model Asset** (with optional viewing-angle overrides) rather than duplicating raw camera coordinates in YAML. Selecting a **Room** smoothly frames its 3D bounding box in `3D` (preserving neighboring rooms and automatic **Wall Cutaway**) and pans/zooms to its footprint in `2D`, while grouping matching **Device Bindings** in the **Status Drawer**.
2. **Pure desktop canvas with occlusion-aware magnetic picking**: On fine pointers (`pointer: fine`), **Device Markers** remain visually hidden in both overview and room views so the miniature architecture stays clean. To prevent tiny 3D meshes (lamps, sconces, thin displays) from demanding pixel-accurate clicks, pointer picking tries exact raycast hits first and then falls back to the nearest unoccluded bound node within a forgiving screen-space radius—always verifying via raycast that no opaque wall blocks line-of-sight. On coarse pointers (`pointer: coarse`), glowing dots stay visible with `44×44 px` touch hit areas.
3. **Dual-Tree WebGL accessibility**: The WebGL `<canvas>` is marked `aria-hidden="true"` and paired with a live semantic HTML overlay of `<button>` **Device Markers** (visible on keyboard `:focus-visible`, with `Enter`/`Space` activation and `i`/`Shift+F10` for `hass-more-info`), a focusable stage viewport supporting arrow-key orbit/pan and zoom, focus transfer/return on the **Status Drawer**, separate polite/assertive live announcements, WCAG AA (`≥ 4.5:1`) contrast and `forced-colors` fallbacks, and full `prefers-reduced-motion` support (instant transitions and static active-state effects).

## Considered Options

- **Hardcoded camera coordinates per room in YAML**: Breaks whenever Blender room proportions change and cannot derive 2D floorplan framing bounds automatically.
- **Room isolation (hiding non-selected rooms)**: Loses spatial orientation between rooms and complicates shared interior walls in glTF models.
- **Always-on desktop markers (or room-only desktop markers)**: Improves zero-hover discovery, but adds floating dots across the miniature model and weakens the quiet architectural diorama aesthetic.
- **Canvas-only interaction without Dual-Tree DOM controls**: Leaves keyboard and screen-reader users unable to inspect or operate devices directly in the scene.
