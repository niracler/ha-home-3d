# Hakoniwa

面向 Home Assistant 仪表盘与只读公开展示的个人开源 3D / 2D 微缩家居模型。

## 领域词表

**箱庭（Diorama）**：
一个自包含的 3D / 2D 居住空间微缩模型，只包含归属于该空间的物理建筑、物品与环境状态（不包含远程工位指标、日历、全局告警横幅等非空间仪表盘组件）。
_避免使用_：景箱、Scene、Home、Floorplan、Dashboard

**示例箱庭（Sample Diorama）**：
提交到公开仓库中的虚构**箱庭**，不含任何真实住宅户型、个人照片或私密标识，用于演示、预览与验证。
_避免使用_：示例景箱、Mock、Fixture、Test data

**自用箱庭（Personal Diorama）**：
作者本人的真实**箱庭**及个人资产，仅保留在本地设备或私有环境中，绝不提交到公开版本控制。
_避免使用_：私人景箱、Local Override、Local patch

**箱庭卡片（Hakoniwa Card）**：
Home Assistant 仪表盘中的交互宿主卡片，负责呈现**箱庭**并将空间内的设备连接到 Home Assistant 实时状态与控制能力。
_避免使用_：Card bundle、Bundle、HA plugin

**模型资产（Model Asset）**：
外部制作的 3D 建筑与家居模型文件，为**箱庭**提供物理几何形态与外观材质。
_避免使用_：Scene file、Floorplan JSON、Mesh config

**设备绑定（Device Binding）**：
将**模型资产**中的一个命名空间节点映射到 Home Assistant 实体（及可选的伴随遥测实体、快捷脚本、个人点评与微动效）的对应关系，使该节点能实时呈现状态并响应三手势交互。
_避免使用_：Device kind、Device role、Widget

**空间展品（Exhibit）**：
**箱庭**中不绑定 Home Assistant 实体的非物联网可点击物件（如收藏玩偶、挂轴、桌搭外设或日常家电），锚定在**模型资产**的命名节点上，用于承载悬停个人点评、单击 3D 互动彩蛋与特写推进。
_避免使用_：Prop、Furniture item、Museum item

**箱庭环境（Environment）**：
驱动整个**箱庭**光照、氛围与在住状态的全局外部输入，包括太阳位置、天气与住户在家状态。
_避免使用_：景箱环境、Weather widget、Status bar

**视图模式（Viewport Mode）**：
**箱庭**的两种投影观察方式：可交互的 `3D` 透视环绕视图与俯视 `2D` 正交平面视图。
_避免使用_：Camera mode、Perspective/Ortho

**外墙剖切（Wall Cutaway）**：
在低角度 `3D` 视图中将朝向镜头的近侧外墙平滑切低至踢脚线高度并封出实心截面，在高俯视和 `2D` 视图中自动还原完整墙体的机制。
_避免使用_：Wall hide、Clip plane

**房间（Room）**：
**箱庭**内按**模型资产**命名节点确定物理边界的空间分区，用于聚焦构图与对**设备绑定**进行空间分组。
_避免使用_：Area、Floor、Camera preset、Viewpoint

**悬浮控制坞（Control Dock）**：
位于**箱庭卡片**底部的紧凑悬浮控制条，用于在全屋全景、各**房间**与**视图模式**（`3D` / `2D`）之间切换，不增加常驻竖向占空界面。
_避免使用_：Toolbar、Bottom bar、Nav bar

**聚焦控制条（Inspector Sheet）**：
长按或右键物联网**设备绑定**时展开的非遮挡极简浮卡（桌面端浮于右上角不替换**悬浮控制坞**，窄屏自动回落到底部），只保留高频微调控件与个人点评，同时保持 3D 箱庭视野可实时观察与旋转。
_避免使用_：Modal、Popup、More-info dialog

**实时状态抽屉（Status Drawer）**：
点击**箱庭卡片**实时状态入口后按需展开的面板，汇总**箱庭环境**读数与全部**设备绑定**清单，并兼顾触屏便捷操作。
_避免使用_：Sidebar、Device list、Info modal

**设备标点（Device Marker）**：
附着在**箱庭**绑定节点上的空间视觉提示——在指针设备上为锚定悬停展签，在触屏设备上为精致微光圆点——在不遮挡微缩空间的前提下传达交互状态。
_避免使用_：Pin、Hotspot、Badge、Tooltip
