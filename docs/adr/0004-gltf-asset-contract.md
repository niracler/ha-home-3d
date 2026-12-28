# glTF 2.0 Asset Contract for Blender-Authored Dioramas

To keep `hakoniwa` YAML configs free of geometric coordinates and lighting offsets, spatial geometry and physical rigging live exclusively in the glTF 2.0 (`.glb`) **Model Asset** exported from Blender (or Sweet Home 3D → Blender) under four conventions:

1. **Units and ground plane**: Author in meters (`1 unit = 1 m`) with the interior floor at `Z = 0` in Blender, exported with standard glTF `+Y Up` so the scene grounds at `Y = 0` in Three.js.
2. **Native lights (`KHR_lights_punctual`)**: Place Blender `Point` / `Spot` lights as children of bound lamp nodes and export with Punctual Lights enabled. The engine modulates each light's intensity and color from Home Assistant state and falls back to an automatic point light only when a bound `light.*` node contains no embedded light.
3. **Exterior walls for Wall Cutaway**: Author exterior walls as closed manifold meshes named `Wall_North` / `Wall_South` / `Wall_East` / `Wall_West` (or tagged with Blender custom property `hakoniwa_cutaway = true`, exported as glTF `extras`). The engine applies Three.js local clipping planes with stencil-buffer solid cross-section caps (`webgl_clipping_stencil` pattern) and clips wall-parented fixtures together with their wall.
4. **Hinged doors**: Place a door leaf's Blender origin at its hinge edge (with optional custom property `hakoniwa_open_angle` in degrees) so bound `binary_sensor.*` (`device_class: door`) entities swing cleanly around the hinge axis.

## Considered Options

- **Store wall coordinates, door swing directions, and light offsets in YAML**: Rejected because every edit in Blender would require manual synchronization in YAML.
- **Backface-only exterior walls without cutaway caps**: Simpler to render, but loses the solid baseboard silhouette of a physical architectural diorama.
