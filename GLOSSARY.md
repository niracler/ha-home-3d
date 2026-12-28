# Hakoniwa

面向 Home Assistant 仪表盘与只读公开展示的个人开源 3D / 2D 微缩家居模型。

## 领域词表

**景箱（Diorama）**：
一个自包含的 3D / 2D 居住空间微缩模型，只包含归属于该空间的物理建筑、物品与环境状态（不包含远程工位指标、日历、全局告警横幅等非空间仪表盘组件）。
_避免使用_：Scene、Home、Floorplan、Dashboard

**示例景箱（Sample Diorama）**：
提交到公开仓库中的虚构**景箱**，不含任何真实住宅户型、个人照片或私密标识，用于演示、预览与验证。
_避免使用_：Mock、Fixture、Test data

**私人景箱（Personal Diorama）**：
作者本人的真实**景箱**及个人资产，仅保留在本地设备或私有环境中，绝不提交到公开版本控制。
_避免使用_：Local Override、Local patch

**箱庭卡片（Hakoniwa Card）**：
Home Assistant 仪表盘中的交互宿主卡片，负责呈现**景箱**并将空间内的设备连接到 Home Assistant 实时状态与控制能力。
_避免使用_：Card bundle、Bundle、HA plugin

**模型资产（Model Asset）**：
外部制作的 3D 建筑与家居模型文件，为**景箱**提供物理几何形态与外观材质。
_避免使用_：Scene file、Floorplan JSON、Mesh config

**设备绑定（Device Binding）**：
将**模型资产**中的一个命名空间节点映射到 Home Assistant 实体（及可选的伴随遥测实体、快捷脚本、个人点评与微动效）的对应关系，使该节点能实时呈现状态并响应三手势交互。
_避免使用_：Device kind、Device role、Widget

**空间展品（Exhibit）**：
**景箱**中不绑定 Home Assistant 实体的非物联网可点击物件（如收藏玩偶、挂轴、桌搭外设或日常家电），锚定在**模型资产**的命名节点上，用于承载单击 3D 互动彩蛋、双击特写与个人点评。
_避免使用_：Prop、Furniture item、Museum item

**景箱环境（Environment）**：
驱动整个**景箱**光照、氛围与在住状态的全局外部输入，包括太阳位置、天气与住户在家状态。
_避免使用_：Weather widget、Status bar

**视图模式（Viewport Mode）**：
**景箱**的两种投影观察方式：可交互的 `3D` 透视环绕视图与俯视 `2D` 正交平面视图。
_避免使用_：Camera mode、Perspective/Ortho

**外墙剖切（Wall Cutaway）**：
在低角度 `3D` 视图中将朝向镜头的近侧外墙平滑切低至踢脚线高度并封出实心截面，在高俯视和 `2D` 视图中自动还原完整墙体的机制。
_避免使用_：Wall hide、Clip plane

**房间（Room）**：
**景箱**内按**模型资产**命名节点确定物理边界的空间分区，用于聚焦构图与对**设备绑定**进行空间分组。
_避免使用_：Area、Floor、Camera preset、Viewpoint

**悬浮控制坞（Control Dock）**：
位于**箱庭卡片**底部的紧凑悬浮控制条，用于在全屋全景、各**房间**与**视图模式**（`3D` / `2D`）之间切换，不增加常驻竖向占空界面。
_避免使用_：Toolbar、Bottom bar、Nav bar

**聚焦控制条（Inspector Sheet）**：
长按或右键**设备绑定**（或单击**空间展品**）时在底部原地替换**悬浮控制坞**展开的非遮挡轻浮层，集中呈现高频微调控件、个人点评与可选的原生详情入口，同时保留上方 3D 景箱视野可实时观察与旋转。
_避免使用_：Modal、Popup、More-info dialog

**实时状态抽屉（Status Drawer）**：
点击**箱庭卡片**实时状态入口后按需展开的面板，汇总**景箱环境**读数与全部**设备绑定**清单，并兼顾触屏便捷操作。
_避免使用_：Sidebar、Device list、Info modal

**设备标点（Device Marker）**：
附着在**景箱**绑定节点上的空间视觉提示——在指针设备上为锚定悬停展签，在触屏设备上为精致微光圆点——在不遮挡微缩空间的前提下传达交互状态。
_避免使用_：Pin、Hotspot、Badge、Tooltip
