<p align="center">
  <img src="./docs/hero-zh.svg" alt="Hakoniwa · 把你的家做成一座实时交互的 3D / 2D 微缩箱庭。" width="100%">
</p>

<p align="center">
  <a href="https://niracler.github.io/hakoniwa/">在线试玩</a> ·
  <a href="./README.md">English</a> ·
  <a href="./GLOSSARY.md">术语表</a> ·
  <a href="./docs/adr/">架构决策</a>
</p>

## 快速开始

```bash
# 本地启动公开示例箱庭与模拟 Home Assistant 状态
pnpm install
pnpm dev

# 构建单文件 Home Assistant 卡片产物（dist/hakoniwa-card.js）
pnpm build
```

将 `dist/hakoniwa-card.js` 与你的 `.glb` 模型放入 Home Assistant 的 `/config/www/hakoniwa/`，在仪表盘资源中注册 `/local/hakoniwa/hakoniwa-card.js`（JavaScript 模块），再添加卡片配置：

```yaml
type: custom:hakoniwa-card
title: 示例工作室
height: 560px
diorama:
  model: /local/hakoniwa/studio.glb
  north_angle: 180
  environment:
    sun_entity: sun.sun
  rooms:
    - id: lounge
      name: 客厅
      object: Room_Lounge
  bindings:
    - id: floor_lamp
      object: Lamp_Floor
      entity: light.living_floor_lamp
      name: 沙发落地灯
      room: lounge
```

本地开发需要 Node.js 22+ 与 `pnpm`。全部渲染与状态绑定均在浏览器端完成，不经过任何外部中转服务。

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./docs/preview-dark.webp">
    <source media="(prefers-color-scheme: light)" srcset="./docs/preview-light.webp">
    <img src="./docs/preview-light.webp" alt="Hakoniwa 公开示例箱庭预览：浅色主题展示日间动态剖切客厅、空调与空净气流特效及非遮挡控制条；深色主题展示夜间柔和室内光影、3D 选中角标框与灯光调色控制条" width="100%">
  </picture>
</p>

## 灵感与致谢

Hakoniwa 的核心创意直接来自好友 [**pseudoyu**](https://www.pseudoyu.com/) 的交互式 3D 小屋 [**pseudoyu.com/house**](https://www.pseudoyu.com/house) —— 看到他把自己的真实房间搬进个人网站、做成可以旋转漫游与互动的微缩空间，直接启发了本项目：把这一想法做成可复用、可联动真实 Home Assistant 的开源卡片与博客嵌入方案。

同时一并致谢 [**heyanpo（へやんぽ）**](https://heyanpo.com)，其 3D 房间交互设计与温润哑光的界面质感不仅启发了 `pseudoyu.com/house`，也深深影响了 Hakoniwa 的视觉语言。

## 核心能力

Hakoniwa 用同一份 glTF 2.0 `.glb` 模型同时承载 **3D 透视箱庭**（随视角动态剖切遮挡外墙）与 **2D 正交平面图**，由 Home Assistant 实时太阳与天气驱动光影，覆盖 **8 类智能设备域** 与可互动的非物联网 **空间展品（Exhibit）**。

<details>
<summary>查看设备域、三手势与 3D 反馈对照</summary>

| 设备域 / 对象 | 单击 | 长按 / 右键 | 双击 | 3D 实时视觉反馈 |
| --- | --- | --- | --- | --- |
| `light` | 经 260 ms 消歧开关，显示等待中与真实回执 | 亮度、色温（K）原生滑块与氛围色预设 | 安全区特写 | 零着色器重编译室内暖冷光 + 3D 角标框 |
| `climate` | 通断或微动效 | 电源、温度步进、运行模式与风速档位 | 安全区特写 | 导风板偏转 + BVH 防穿墙冷暖气流 |
| `fan` / `humidifier` | 开关电源 | 电源、风速/目标湿度滑块、摇头与预设 | 安全区特写 | 3D 扇叶旋转、水平柔风与薄荷/琥珀上行气流 |
| `media_player` | 播微动效与 3D 气泡 | 唱片机切歌、音量与 Music Assistant 歌单封面墙 | 安全区特写 | 跟随真实播放状态漂浮暖色音符 |
| `switch` / `cover` / `vacuum` | 显式开/关（插座默认 `<dialog>` 二次确认）或快捷动作 | 伴随氛围灯、窗帘开合滑块或分区清扫脚本 | 安全区特写 | 香氛金雾、伴随灯带与状态同步 |
| `binary_sensor` / `sensor` | 微动效与 3D 气泡（如敲门） | 实时读数、单位遥测与上次变化时间 | 安全区特写 | 门磁真实开合角度与敲门动画解耦 |
| **空间展品（Exhibit）** | 3D 互动彩蛋 + 个人点评气泡 | 消费手势（不误触底卡或单击） | 安全区特写 | 定制微动效与跨房间物件呼应 |

</details>

## 工作原理

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./docs/architecture-zh-dark.webp">
    <source media="(prefers-color-scheme: light)" srcset="./docs/architecture-zh-light.webp">
    <img src="./docs/architecture-zh-light.webp" alt="Hakoniwa 处理流水线：从 Blender glTF 2.0 .glb 模型资产与 Zod 校验配置（含本地隐私隔离边界），经由 Three.js + three-mesh-bvh + camera-controls 渲染交互引擎与 Lit 3 + Floating UI 卡片层，输出至 Home Assistant 实时仪表盘或博客只读展示" width="100%">
  </picture>
</p>

## 常见问题

<details>
<summary>仓库会暴露我的真实户型、照片或私有 Home Assistant 域名吗？</summary>

不会。**自用箱庭（Personal Diorama）**的真实户型、坐标、个人照片与私有 HA 域名只存放在 `*.local.ts` 与 `public/local-assets/`，已由 `.gitignore` 忽略且被 `tsconfig.json` 排除。仓库中的所有公开提交、截图与测试均只使用内置的 **示例箱庭（Sample Diorama）**（`public/sample/studio.glb` 与 `src/sample/studio.ts`）。

</details>

<details>
<summary>怎么在没有 Home Assistant 的博客或个人主页里只读嵌入？</summary>

在配置中开启 `read_only: true`，并在任意静态页面加载 `dist/hakoniwa-card.js` 即可。只读模式会自动屏蔽全部设备控制与服务下发，同时完整保留 3D / 2D 视角切换、房间漫游、悬停短签、个人点评与展品彩蛋：

```html
<script type="module" src="./hakoniwa-card.js"></script>
<hakoniwa-card id="home"></hakoniwa-card>
<script>
  document.getElementById('home').setConfig({
    title: '示例工作室',
    read_only: true,
    diorama: { model: './studio.glb', rooms: [], bindings: [], exhibits: [] },
  });
</script>
```

</details>

<details>
<summary>如何准备自己的 `.glb` 模型资产并完成节点绑定？</summary>

使用 Blender 或 Sweet Home 3D 导出单个 glTF 2.0 二进制文件（`.glb`），按约定为外墙（`Wall_North` / `Wall_South` / `Wall_East` / `Wall_West`）、房间、智能设备与空间展品命名节点。配置字段可对照 [diorama.schema.json](./schema/diorama.schema.json) 与 [hakoniwa-card.schema.json](./schema/hakoniwa-card.schema.json) 校验，完整契约与设计取舍见 [docs/adr/](./docs/adr/)。

</details>

[术语表](./GLOSSARY.md) · [架构决策](./docs/adr/) · [开发说明](./AGENTS.md) · [MIT](./LICENSE)
