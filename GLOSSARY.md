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
