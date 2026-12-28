# Blender 景箱的 glTF 2.0 资产契约

为避免 `hakoniwa` 的 YAML 配置里混入几何坐标与灯光偏移量，空间几何与物理绑定关系全部沉淀在由 Blender（或 Sweet Home 3D → Blender）导出的 glTF 2.0（`.glb`）**Model Asset（模型资产）**中，遵循以下 4 项约定：

1. **单位与地平面**：在 Blender 中按米建模（`1 unit = 1 m`），室内地面位于 Blender 的 `Z = 0`；导出时启用标准 glTF `+Y Up`，使场景在 Three.js 中自然落于 `Y = 0`。
2. **原生光源（`KHR_lights_punctual`）**：在绑定灯具节点下放置 Blender `Point` / `Spot` 光源，并在导出时开启 Punctual Lights。渲染引擎根据 Home Assistant 状态动态调节光强与色温，仅在绑定了 `light.*` 的节点缺少内嵌光源时自动补建点光源作为回退。
3. **用于 Wall Cutaway（外墙剖切）的外墙节点**：外墙使用封闭流形网格，命名为 `Wall_North` / `Wall_South` / `Wall_East` / `Wall_West`（或在 Blender 中添加自定义属性 `hakoniwa_cutaway = true` 并随 glTF `extras` 导出）。引擎采用 Three.js 局部裁剪面配合模板缓冲实心截面封盖（`webgl_clipping_stencil` 模式），并将挂在墙节点下的壁灯、空调等子对象随墙体同步剖切。
4. **铰链门**：在 Blender 中把门扇原点（Origin）置于合页轴线上（可选自定义属性 `hakoniwa_open_angle` 指定开合角度，单位为度），使绑定的 `binary_sensor.*`（`device_class: door`）实体能沿门轴自然摆动。

## 备选方案

- **把墙体坐标、开门方向和灯光偏移量写进 YAML**：否决。每次在 Blender 里微调布局都要人工同步修改 YAML，极易漂移。
- **仅靠背面剔除隐藏外墙、不渲染实心截面**：实现更简单，但会失去实体建筑微缩模型的踢脚线剖面质感。
