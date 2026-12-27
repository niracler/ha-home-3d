# Home 3D Dollhouse Card (`ha-home-3d`)

<p align="center">
  <a href="https://niracler.github.io/ha-home-3d/"><strong>在线 3D / 2D 演示</strong></a> ·
  <a href="./README.md">English</a>
</p>

基于 Three.js 打造的 Home Assistant 交互式 **3D / 2D 室内布局卡片**——支持真实天文日夜光影、室内外墙体自动避让、「**一面三体**」连贯卡片交互（悬停预览 → 原位轻控 → 单件 3D 展台）、五分类 **3D 博物志**、内置可视化布局编辑器，以及可独立嵌入博客的 **只读 3D + 2D 视图与沙盒试玩**（`<home-3d-viewer>`）。

![Home 3D 立体全景预览](./docs/preview-3d.webp)

## 快速开始

### 1. 通过 HACS 安装到 Home Assistant

1. 打开 **HACS → 前端 → 自定义仓库**，添加 `https://github.com/niracler/ha-home-3d`（类别选 **Dashboard**）。
2. 下载 **Home 3D Dollhouse Card** 并重载 Home Assistant。
3. 新建 `panel: true` 视图，添加卡片 `type: custom:home-3d-card`。

<details>
<summary>从源码手动构建与部署</summary>

环境要求：Node.js 26 LTS 与 `pnpm`。

```bash
pnpm install --frozen-lockfile
pnpm build
# 将 dist/ha-home-3d-card.js 复制到 /config/www/home-3d/ha-home-3d-card.js
# 在 Lovelace 资源中添加：/local/home-3d/ha-home-3d-card.js（类型：JavaScript 模块）
```

</details>

### 2. 嵌入个人博客（同时支持 3D 与 2D 切换）

构建静态嵌入包（输出到 `dist-embed/`）：

```bash
pnpm run build:embed
```

将 `dist-embed/` 部署到任意静态站点（Astro、Next.js、Hugo、Hexo、GitHub Pages），通过 `<iframe>` 或 `<home-3d-viewer>` 引入。访客可随时在 **3D 立体** 与 **2D 平面图** 间切换，打开 **3D 博物志** 旋转品鉴物件，或开启 **本地试玩** 拨动灯光与时间轴（只读锁死，零真实 HA 写操作）。

```html
<iframe
  src="/home-3d/embed.html?config=/home-3d/floorplan.json&mode=3d&gate=auto"
  loading="lazy"
  style="width: 100%; height: 560px; border: 0; border-radius: 16px;"
></iframe>
```

支持的 URL 参数：`config`、`snapshot`、`mode`（`3d|2d`）、`theme`（`auto|day|night`）、`drawer`（`1|0`）、`scrubber`（`1|0`）、`poll`（毫秒，默认 `60000`）、`gate`（`1|0|auto`，防滚动劫持）。

## 视图与展台预览

| 2D 俯视平面图 | 3D 博物志明信片 |
| --- | --- |
| ![2D 俯视平面图](./docs/preview-2d.webp) | ![3D 博物志明信片](./docs/preview-museum.webp) |

## 核心特性

- **3D 建筑模型与纯垂直 2D 平面图**：室外与室内视线隔墙自动压低避让、按 `north_angle` 对齐 `sun.sun` 实时日照、烘焙地面接触阴影、经典 3D/2D 手势与快捷键指南（按 `?` 呼出）。
- **一面三体交互与 3D 博物志**：悬停卡与点击轻控卡像素级同源，点击原地保留碎碎念与底部锚针；全屋任意可悬停物件均支持进入懒加载、关闭即销毁上下文的单件 3D 旋转展台，公共博物志采用 `全部 · 藏品 · 数码 · 家电 · 家居` 五分类平铺。
- **可信赖的 HA 设备控制**：仅订阅相关实体的 WebSocket 差量过滤、每实体单在途串行乐观指令合并（免疫延迟乱序回执）、显式 `turn_on`/`turn_off`、离线拦截及高风险开关/主机 `<dialog>` 二次确认。
- **内置可视化布局编辑器**：拖拽家具与设备、防穿墙约束、撤销/重做，以及基于 `layout_id` 严格限定当前视图的「保存到 HA 仪表盘」。

<details>
<summary>最小 Lovelace YAML 配置示例</summary>

```yaml
type: custom:home-3d-card
layout_id: tablet-home
title: 我的家
default_mode: 3d
theme_mode: auto
north_angle: 0
weather_entity: weather.home
sun_entity: sun.sun
rooms:
  - id: living
    name: 客厅
    area_sqm: 18.5
    bounds: { x: 0, z: 0, width: 4.2, depth: 4.4 }
    floor: oak
    temperature_entity: sensor.living_temperature
    humidity_entity: sensor.living_humidity
walls:
  - id: north
    x1: 0
    z1: 0
    x2: 4.2
    z2: 0
    openings:
      - type: window
        offset: 2.1
        width: 1.6
furniture:
  - id: bed_1
    kind: bed
    name: 双人床
    x: 2.1
    z: 1.2
    width: 1.8
    depth: 2.0
    height: 0.52
devices:
  - id: lamp_1
    entity: light.bedside_donut
    name: 卧室甜甜圈壁灯
    kind: donut_lamp
    x: 0.8
    z: 0.7
    y: 0.52
```

</details>

<details>
<summary>本地开发与隐私边界说明</summary>

```bash
pnpm dev        # 本地预览（默认使用脱敏 Demo 户型）
pnpm typecheck  # TypeScript 严格类型检查
pnpm test       # Node.js 原生单元测试
```

如需在本地预览自己的真实户型，可新建已被 `.gitignore` 排除的 `src/dev/personal.local.ts`（以及可选的 `public/local-assets/` 图片目录），`src/dev/main.ts` 会自动加载且绝不会被提交到 Git。

</details>

[贡献指南](./AGENTS.md) · [更新日志](./CHANGELOG.md) · [MIT 协议](./LICENSE)
