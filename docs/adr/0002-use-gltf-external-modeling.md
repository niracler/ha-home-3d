# Use External glTF 2.0 Modeling Instead of Procedural Geometry

Maintaining procedural Three.js furniture geometry, synthetic textures, and an in-card layout editor recreates mature 3D authoring software poorly and created ~10,000 lines of maintenance debt in early prototypes. We instead author **Model Assets** externally in Blender or Sweet Home 3D, export them as glTF 2.0 (`.glb`), and keep `hakoniwa` configuration focused on **Device Bindings** that map named 3D nodes to Home Assistant entities.

## Consequences

- Floorplan and furniture changes are edited in Blender/Sweet Home 3D and re-exported as `.glb` rather than dragged inside the Lovelace card.
- Visual features that target specific architectural parts (such as dynamic exterior wall cutaway) rely on explicit node naming conventions in the `.glb` asset.
