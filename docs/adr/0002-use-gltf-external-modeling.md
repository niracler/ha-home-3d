# 采用外部 glTF 2.0 建模替代程序化几何拼装

在 Three.js 里手写程序化家具几何体、合成贴图与卡片内拖拽编辑器，既难以比肩成熟的 3D 建模软件，也在早期原型阶段累积了约 10,000 行维护债。因此我们改为在 Blender 或 Sweet Home 3D 中制作 **Model Asset（模型资产）**并导出为 glTF 2.0（`.glb`），让 `hakoniwa` 配置只聚焦于将命名 3D 节点映射到 Home Assistant 实体的 **Device Binding（设备绑定）**。

## 影响

- 户型与家具摆设调整在 Blender / Sweet Home 3D 中完成并重新导出 `.glb`，不在 Lovelace 卡片内提供拖拽编辑。
- 需要定位特定建筑构件的视觉能力（例如动态 **Wall Cutaway（外墙剖切）**）依赖 `.glb` 资产中的显式节点命名约定。
