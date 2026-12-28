# 将景箱配置与卡片宿主配置分离

Home Assistant Lovelace 卡片习惯把宿主元数据和业务内容平铺在顶层配置中，这会让空间配置与 `type`、`height`、仪表盘展示项等宿主字段耦合。我们将 **Diorama（景箱）**嵌套在 `HakoniwaCardConfig.diorama` 字段下，使景箱配置保持独立可移植，能够被只读独立嵌入页和 Schema 工具直接复用，无需在代码里剔除宿主字段。

## 备选方案

- **平铺 Lovelace 卡片配置**：在 Home Assistant YAML 里少一层缩进，但要把 **Diorama（景箱）**导出或复用到 Home Assistant 之外时，必须在代码里额外剥离宿主专属键名。
