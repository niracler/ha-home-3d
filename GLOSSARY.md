# Hakoniwa

A personal open-source 3D/2D miniature home model for Home Assistant dashboards and read-only public showcases.

## Language

**Diorama（景箱）**:
A self-contained 3D/2D miniature representation of a living space that includes only the physical architecture, objects, and ambient states belonging to that space (excluding non-spatial dashboard widgets such as remote office metrics, calendars, or global alert banners).
_Avoid_: Scene, Home, Floorplan, Dashboard

**Sample Diorama（示例景箱）**:
A fictional **Diorama** committed to the public repository with no real residential layout, personal media, or private identifiers, used for demos, previews, and verification.
_Avoid_: Mock, Fixture, Test data

**Personal Diorama（私人景箱）**:
The author's real **Diorama** and personal assets kept strictly on local machines or private environments, never committed to public version control.
_Avoid_: Local Override, Local patch

**Hakoniwa Card（箱庭卡片）**:
The interactive Home Assistant dashboard host that presents a **Diorama** and connects its in-space devices to live Home Assistant state and control.
_Avoid_: Card bundle, Bundle, HA plugin

**Model Asset（模型资产）**:
An external 3D architectural and furnishing model file that provides the physical geometry and appearance of a **Diorama**.
_Avoid_: Scene file, Floorplan JSON, Mesh config

**Device Binding（设备绑定）**:
A mapping that connects one named spatial node in a **Model Asset** to a Home Assistant entity (plus optional companion telemetry entities) so the node reflects live state and accepts control.
_Avoid_: Device kind, Device role, Widget

**Environment（景箱环境）**:
The global external inputs—sun position, weather, and resident presence—that drive lighting, atmosphere, and occupancy across an entire **Diorama**.
_Avoid_: Weather widget, Status bar

**Viewport Mode（视图模式）**:
The two viewing projections of a **Diorama**: an interactive `3D` perspective orbit view and a top-down `2D` orthographic floorplan view.
_Avoid_: Camera mode, Perspective/Ortho

**Wall Cutaway（外墙剖切）**:
The mechanism that slices camera-facing exterior walls down to baseboard height with solid cross-section caps in low-angle `3D` views while restoring full walls in high overview and `2D` views.
_Avoid_: Wall hide, Clip plane

**Room（房间）**:
A named spatial zone within a **Diorama** whose physical bounds come from a named node in the **Model Asset**, allowing focused framing and spatial grouping of **Device Bindings**.
_Avoid_: Area, Floor, Camera preset, Viewpoint

**Control Dock（悬浮控制坞）**:
The compact floating bar at the bottom of a **Hakoniwa Card** for switching between the full **Diorama** overview, individual **Rooms**, and **Viewport Mode** (`3D` / `2D`) without adding permanent vertical chrome.
_Avoid_: Toolbar, Bottom bar, Nav bar

**Status Drawer（实时状态抽屉）**:
The on-demand side panel opened from the live status trigger in a **Hakoniwa Card**, summarizing **Environment** readings and all **Device Bindings** with touch-friendly access.
_Avoid_: Sidebar, Device list, Info modal

**Device Marker（设备标点）**:
The spatial visual cue attached to a bound node inside a **Diorama**—an anchored hover label on pointer devices or a subtle status dot on touch devices—that indicates interactive state without obscuring the miniature space.
_Avoid_: Pin, Hotspot, Badge, Tooltip
