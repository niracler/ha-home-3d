# Blender 景箱的 glTF 2.0 资产契约

为避免 `hakoniwa` 的 YAML 配置里混入几何坐标与灯光偏移量，空间几何与物理绑定关系全部沉淀在由 Blender（或 Sweet Home 3D → Blender）导出的 glTF 2.0（`.glb`）**模型资产（Model Asset）**中，遵循以下 7 项约定：

1. **单位与地平面**：在 Blender 中按米建模（`1 unit = 1 m`），室内地面位于 Blender 的 `Z = 0`；导出时启用标准 glTF `+Y Up`，使场景在 Three.js 中自然落于 `Y = 0`。
2. **原生光源（`KHR_lights_punctual`）**：在绑定灯具节点下放置 Blender `Point` / `Spot` 光源，并在导出时开启 Punctual Lights。渲染引擎根据 Home Assistant 状态按感知曲线分别调节灯罩自发光与室内漫射光强（使 `0% / 4% / 50% / 100%` 均清晰可辨），仅在绑定了 `light.*` 的节点缺少内嵌光源时自动补建点光源作为回退。
3. **用于外墙剖切（Wall Cutaway）的外墙节点**：外墙使用封闭流形网格，命名为 `Wall_North` / `Wall_South` / `Wall_East` / `Wall_West`（或在 Blender 中添加自定义属性 `hakoniwa_cutaway = true` 并随 glTF `extras` 导出）。引擎采用 Three.js 局部裁剪面配合模板缓冲实心截面封盖（`webgl_clipping_stencil` 模式），并将挂在墙节点下的壁灯、空调等子对象随墙体同步剖切。
4. **铰链门**：在 Blender 中把门扇原点（Origin）置于合页轴线上（可选自定义属性 `hakoniwa_open_angle` 指定开合角度，单位为度），使绑定的 `binary_sensor.*`（`device_class: door`）实体能沿门轴自然摆动。
5. **内嵌互动动画（`AnimationClip`）**：对于骨骼形变（如毛绒摆尾）或形态键局部凹陷（如床垫按压），在 Blender 中通过 NLA 轨道导出名为 `interact:<id>`、`interact:<object>` 或 `interact_<interaction>` 的 glTF 动画片段。运行时引擎优先经 `THREE.AnimationMixer` 播放内嵌片段（遵守 `prefers-reduced-motion`），缺失时再回退到程序化刚体动效。
6. **接触阴影贴片（`ContactAO_*`）**：贴合地面或织物承托面的柔和接触阴影网格统一命名为 `ContactAO_*`；引擎加载时自动关闭其深度写入与阴影投射，并将其排除在射线拾取、悬停发光与角框包围盒之外。
7. **标准压缩与校验流水线**：导出的 `.glb` 优先经 `@gltf-transform/cli` 执行 `dedup` → `prune --keep-leaves` → `webp` → `meshopt` 压缩，并经 Khronos glTF Validator 验证 0 Error；引擎内置 `MeshoptDecoder`（`EXT_meshopt_compression`）直接解码加载。

## 备选方案

- **把墙体坐标、开门方向和灯光偏移量写进 YAML**：否决。每次在 Blender 里微调布局都要人工同步修改 YAML，极易漂移。
- **仅靠背面剔除隐藏外墙、不渲染实心截面**：实现更简单，但会失去实体建筑微缩模型的踢脚线剖面质感。
