import type {
  DeviceConfig,
  DeviceKind,
  FurnitureConfig,
  FurnitureKind,
  Home3DCardConfig,
  PixelSpriteConfig,
  PixelSpritePreset,
  RoomConfig,
  SelectedItemRef,
  WallConfig,
} from '../types';
import { PIXEL_PRESET_LABELS } from '../scene/pixel-sprites';
import type { ConfirmDialogOptions } from './hud';

export interface EditorCallbacks {
  onBeforeMutate: () => void;
  onConfigMutated: (nextConfig: Home3DCardConfig, rebuildScene: boolean) => void;
  onSelect: (ref: SelectedItemRef | null) => void;
  onToggleTrace: (visible: boolean) => void;
  onTraceTransformChanged: () => void;
  onToggleSnap: (snap: boolean) => void;
  onToggleWallClip: (enabled: boolean) => void;
  onClampPosition?: (
    ref: SelectedItemRef,
    fromX: number,
    fromZ: number,
    toX: number,
    toZ: number,
  ) => { x: number; z: number };
  onConfirm?: (opts: ConfirmDialogOptions) => Promise<boolean>;
  getAvailableEntities?: () => string[];
  onUndo: () => void;
  onRedo: () => void;
  onSaveToHA?: () => Promise<boolean>;
  canSaveToHA?: boolean;
  onSaveDraft: () => void;
  onResetDraft: () => void;
  onClose: () => void;
  onToast: (msg: string) => void;
}

const FURNITURE_LABELS: Record<FurnitureKind, string> = {
  pillow: '抱枕 / 靠垫',
  dakimakura: '1:1 等身抱枕',
  blahaj: '宜家大鲨鱼 (BLÅHAJ)',
  plush: '3D 小玩偶',
  bed: '床',
  sofa: '沙发',
  coffee_table: '茶几',
  desk: '书桌',
  chair: '椅子',
  tv_console: '电视柜',
  wardrobe: '衣柜',
  open_wardrobe: '开放式衣架',
  display_cabinet: '手办玻璃展示柜',
  shoe_rack: '入户鞋架/置物架',
  shelf: '置物架 / 书柜',
  nightstand: '床头柜',
  rug: '地毯',
  plant: '绿植盆栽',
  storage_corner: '杂物收纳角 (箱/瑜伽垫)',
  towel_rack: '墙面挂毛巾',
  vacuum_dock: '扫地机基站',
  fridge: '冰箱',
  washer: '洗衣机',
  drying_rack: '晾衣架',
  toilet: '马桶',
  vanity: '洗手台与镜子',
  shower: '玻璃淋浴间',
  kitchen_counter: '料理台 (水槽/油烟机/炸锅)',
  curtain: '窗帘',
  wall_poster: '墙面挂画 / 挂轴',
  console_xbox: 'Xbox 主机',
  console_switch: 'Switch 主机底座',
  keyboard: '机械键盘',
  mouse: '人体工学鼠标',
  power_bank: '磁吸充电宝',
  charger: '氮化镓充电器',
  scale: '智能体脂秤',
  box: '自定义方体',
};

const FURNITURE_DEFAULTS: Record<FurnitureKind, { w: number; d: number; h: number; y: number; color: string }> = {
  pillow: { w: 0.42, d: 0.42, h: 0.16, y: 0.46, color: '#d98a6c' },
  dakimakura: { w: 0.5, d: 1.6, h: 0.18, y: 0.52, color: '#ede7f4' },
  blahaj: { w: 0.42, d: 1.0, h: 0.24, y: 0.52, color: '#5e7f9c' },
  plush: { w: 0.34, d: 0.32, h: 0.36, y: 0.45, color: '#5b8399' },
  bed: { w: 1.5, d: 2.0, h: 0.52, y: 0, color: '#c8b69b' },
  sofa: { w: 2.0, d: 0.88, h: 0.78, y: 0, color: '#6d706c' },
  coffee_table: { w: 1.0, d: 0.56, h: 0.42, y: 0, color: '#d5c1a3' },
  desk: { w: 1.6, d: 0.8, h: 0.75, y: 0, color: '#f2f0ec' },
  chair: { w: 0.56, d: 0.56, h: 0.92, y: 0, color: '#95bddc' },
  tv_console: { w: 1.6, d: 0.42, h: 0.46, y: 0, color: '#b99c7a' },
  wardrobe: { w: 1.5, d: 0.6, h: 1.72, y: 0, color: '#e6e1d7' },
  open_wardrobe: { w: 1.2, d: 0.5, h: 1.62, y: 0, color: '#f2f0eb' },
  display_cabinet: { w: 0.64, d: 0.36, h: 1.18, y: 0, color: '#f2f0ec' },
  shoe_rack: { w: 0.72, d: 0.32, h: 1.05, y: 0, color: '#f0eee9' },
  shelf: { w: 0.85, d: 0.36, h: 1.5, y: 0, color: '#ebe7df' },
  nightstand: { w: 0.46, d: 0.42, h: 0.52, y: 0, color: '#cfbda3' },
  rug: { w: 2.0, d: 1.4, h: 0.02, y: 0, color: '#e5dfd3' },
  plant: { w: 0.44, d: 0.44, h: 0.92, y: 0, color: '#c67d57' },
  storage_corner: { w: 0.85, d: 0.75, h: 1.2, y: 0, color: '#c8b08a' },
  towel_rack: { w: 0.46, d: 0.08, h: 0.65, y: 1.15, color: '#f4f2ec' },
  vacuum_dock: { w: 0.42, d: 0.44, h: 0.52, y: 0, color: '#efede8' },
  fridge: { w: 0.5, d: 0.54, h: 1.18, y: 0, color: '#dfe2e5' },
  washer: { w: 0.6, d: 0.58, h: 0.85, y: 0, color: '#f0efe9' },
  drying_rack: { w: 0.95, d: 0.45, h: 1.35, y: 0, color: '#e8e6e1' },
  toilet: { w: 0.4, d: 0.64, h: 0.74, y: 0, color: '#f6f5f0' },
  vanity: { w: 0.72, d: 0.46, h: 0.82, y: 0, color: '#ddd6c7' },
  shower: { w: 1.0, d: 0.9, h: 1.75, y: 0, color: '#e8e6df' },
  kitchen_counter: { w: 1.45, d: 0.55, h: 0.84, y: 0, color: '#e6e0d4' },
  curtain: { w: 1.8, d: 0.12, h: 1.72, y: 0, color: '#a4a9ae' },
  wall_poster: { w: 0.56, d: 0.03, h: 0.78, y: 1.25, color: '#d5cde0' },
  console_xbox: { w: 0.28, d: 0.16, h: 0.07, y: 0.46, color: '#f2f1ec' },
  console_switch: { w: 0.24, d: 0.06, h: 0.13, y: 0.75, color: '#2f333b' },
  keyboard: { w: 0.44, d: 0.135, h: 0.032, y: 0.75, color: '#1d2026' },
  mouse: { w: 0.084, d: 0.125, h: 0.051, y: 0.75, color: '#2a2e35' },
  power_bank: { w: 0.072, d: 0.106, h: 0.022, y: 0.75, color: '#e8ecef' },
  charger: { w: 0.068, d: 0.038, h: 0.068, y: 0.75, color: '#4d525b' },
  scale: { w: 0.32, d: 0.32, h: 0.025, y: 0, color: '#f5f4f0' },
  box: { w: 0.6, d: 0.6, h: 0.6, y: 0, color: '#d8d2c6' },
};

const DEVICE_LABELS: Record<DeviceKind, string> = {
  donut_lamp: '甜甜圈灯 (VARMBLIXT)',
  desk_lamp: '台灯',
  monitor_bar: '屏幕挂灯',
  ambient_lamp: '氛围灯 / 门口灯',
  ceiling_light: '吸顶灯',
  ac: '挂机空调',
  air_purifier: '空气净化器',
  fan: '落地风扇',
  humidifier: '除湿 / 加湿器',
  diffuser: '香氛机',
  pc: '双屏主机桌搭',
  raspberry_pi: '树莓派 4B (黑铝散热壳)',
  tv: '电视',
  media_box: 'Apple TV 4K 盒子',
  speaker: '智能音箱 / HomePod',
  vacuum: '扫地机器人',
  door_sensor: '门磁传感器',
  sensor: '环境传感器',
};

const DEFAULT_WALL_HEIGHT_SOLID = 1.85;
const DEFAULT_WALL_HEIGHT_RAILING = 0.95;

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function uid(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 7)}`;
}

function defaultWallHeight(style?: WallConfig['style']): number {
  return style === 'railing' ? DEFAULT_WALL_HEIGHT_RAILING : DEFAULT_WALL_HEIGHT_SOLID;
}

/**
 * Lossless YAML serializer (handles newlines, leading `-`/`?`/`~`, numeric/boolean strings cleanly via JSON.stringify).
 */
export function toYaml(value: unknown, indent = 0): string {
  const sp = '  '.repeat(indent);
  if (value === null || value === undefined) return 'null';
  if (typeof value === 'boolean' || typeof value === 'number') {
    return Number.isFinite(value as number) || typeof value === 'boolean' ? String(value) : 'null';
  }
  if (typeof value === 'string') {
    const unsafe =
      value === '' ||
      /[\r\n\t\0]/.test(value) ||
      /^\s|\s$/.test(value) ||
      /^[-?:,[\]{}#&*!|>'"%@`~]/.test(value) ||
      /[:#[\]{},&*!?|<>=%@`'"\\]/.test(value) ||
      /^(true|false|null|yes|no|on|off|y|n|~|[+-]?(\d+(\.\d+)?|\.\d+)([eE][+-]?\d+)?)$/i.test(value);
    if (unsafe) {
      return JSON.stringify(value);
    }
    return value;
  }
  if (Array.isArray(value)) {
    if (value.length === 0) return '[]';
    return value
      .map((item) => {
        if (item && typeof item === 'object' && !Array.isArray(item)) {
          const entries = Object.entries(item as Record<string, unknown>).filter(([, v]) => v !== undefined);
          if (entries.length === 0) return `${sp}- {}`;
          const [firstKey, firstVal] = entries[0];
          const firstLine = `${sp}- ${firstKey}: ${formatChild(firstVal, indent + 2)}`;
          const rest = entries
            .slice(1)
            .map(([k, v]) => `${sp}  ${k}: ${formatChild(v, indent + 2)}`)
            .join('\n');
          return rest ? `${firstLine}\n${rest}` : firstLine;
        }
        return `${sp}- ${toYaml(item, indent + 1)}`;
      })
      .join('\n');
  }
  const entries = Object.entries(value as Record<string, unknown>).filter(([, v]) => v !== undefined);
  if (entries.length === 0) return '{}';
  return entries.map(([k, v]) => `${sp}${k}: ${formatChild(v, indent + 1)}`).join('\n');
}

function formatChild(val: unknown, nextIndent: number): string {
  if (val && typeof val === 'object') {
    if (Array.isArray(val) && val.length === 0) return '[]';
    if (!Array.isArray(val) && Object.keys(val).length === 0) return '{}';
    return `\n${toYaml(val, nextIndent)}`;
  }
  return toYaml(val, nextIndent);
}

export class EditorController {
  private readonly panel: HTMLElement;
  private readonly callbacks: EditorCallbacks;
  private config: Home3DCardConfig | null = null;
  private selected: SelectedItemRef | null = null;
  private open = false;
  private collapsed = false;
  private traceOn = false;
  private snapOn = true;
  private wallClipOn = true;
  private canUndo = false;
  private canRedo = false;
  private canSaveToHA = false;
  private savingToHA = false;
  private hasUnsyncedDraft = false;
  private activeListTab: 'furniture' | 'sprite' | 'device' | 'room' | 'wall' = 'furniture';

  constructor(root: HTMLElement, callbacks: EditorCallbacks) {
    this.callbacks = callbacks;
    this.canSaveToHA = Boolean(callbacks.canSaveToHA);
    this.panel = document.createElement('aside');
    this.panel.className = 'editor-panel';
    this.panel.setAttribute('aria-label', '3D 布局微调编辑器');
    root.appendChild(this.panel);
  }

  setConfig(config: Home3DCardConfig): void {
    this.config = config;
    // Validate currently selected ref still exists after undo/redo/reset!
    if (this.selected && !this.getSelectedObject()) {
      this.selected = null;
      this.callbacks.onSelect(null);
    }
    if (this.open) this.render();
  }

  setOpen(open: boolean): void {
    this.open = open;
    if (!open) {
      // Sync trace toggle state with engine hiding trace underlay on edit exit
      this.traceOn = false;
    }
    this.panel.classList.toggle('open', open);
    if (open) this.render();
  }

  setSelected(ref: SelectedItemRef | null): void {
    this.selected = ref;
    if (ref) {
      this.activeListTab = ref.category;
    }
    if (this.open) this.render();
  }

  getSelected(): SelectedItemRef | null {
    return this.selected;
  }

  setCanSaveToHA(enabled: boolean): void {
    if (this.canSaveToHA === enabled) return;
    this.canSaveToHA = enabled;
    if (this.open) this.render();
  }

  setHasUnsyncedDraft(hasDraft: boolean): void {
    if (this.hasUnsyncedDraft === hasDraft) return;
    this.hasUnsyncedDraft = hasDraft;
    const hint = this.panel.querySelector<HTMLElement>('[data-draft-hint]');
    if (hint) {
      hint.textContent = this.draftHintText();
    }
  }

  setHistoryState(canUndo: boolean, canRedo: boolean): void {
    this.canUndo = canUndo;
    this.canRedo = canRedo;
    const u = this.panel.querySelector<HTMLButtonElement>('[data-ed-undo]');
    const r = this.panel.querySelector<HTMLButtonElement>('[data-ed-redo]');
    if (u) u.disabled = !canUndo;
    if (r) r.disabled = !canRedo;
  }

  updateLivePosition(ref: SelectedItemRef, x: number, z: number): void {
    if (!this.config) return;
    if (ref.category === 'furniture') {
      const f = this.config.furniture.find((i) => i.id === ref.id);
      if (f) {
        f.x = x;
        f.z = z;
      }
    } else if (ref.category === 'device') {
      const d = this.config.devices.find((i) => i.id === ref.id);
      if (d) {
        d.x = x;
        d.z = z;
      }
    } else if (ref.category === 'sprite') {
      const s = (this.config.sprites ?? []).find((i) => i.id === ref.id);
      if (s) {
        s.x = x;
        s.z = z;
      }
    }
    const ix = this.panel.querySelector<HTMLInputElement>('[data-prop="x"]');
    const iz = this.panel.querySelector<HTMLInputElement>('[data-prop="z"]');
    if (ix) ix.value = String(x);
    if (iz) iz.value = String(z);
  }

  private draftHintText(): string {
    return this.hasUnsyncedDraft
      ? '改动已自动暂存本机（未同步），点击上方保存到 HA 仪表盘同步多端。'
      : '每次拖拽或编辑都会自动暂存本机，保存后永久写回当前视图。';
  }

  private render(): void {
    if (!this.config) return;

    // Preserve scroll position across inspector re-renders!
    const prevBody = this.panel.querySelector<HTMLElement>('.editor-body');
    const prevBodyScroll = prevBody?.scrollTop ?? 0;
    const prevList = this.panel.querySelector<HTMLElement>('.ed-list');
    const prevListScroll = prevList?.scrollTop ?? 0;

    const tu = this.config.trace_underlay;
    const traceHtml = tu
      ? `
        <div class="ed-block">
          <div class="ed-row">
            <strong>扫地机底图参考</strong>
            <label class="ed-switch-label">
              <span>显示</span>
              <input type="checkbox" switch role="switch" data-trace-toggle ${this.traceOn ? 'checked' : ''} />
            </label>
          </div>
          ${
            this.traceOn
              ? `
            <div class="ed-grid-3">
              <div class="ed-field"><label for="ed-tu-x">中心 X</label><input id="ed-tu-x" class="ed-input" type="number" step="0.1" data-tu="x" value="${tu.x}"></div>
              <div class="ed-field"><label for="ed-tu-z">中心 Z</label><input id="ed-tu-z" class="ed-input" type="number" step="0.1" data-tu="z" value="${tu.z}"></div>
              <div class="ed-field"><label for="ed-tu-op">透明度</label><input id="ed-tu-op" class="ed-input" type="number" step="0.05" min="0.05" max="1" data-tu="opacity" value="${tu.opacity ?? 0.45}"></div>
            </div>
            <div class="ed-grid-2">
              <div class="ed-field"><label for="ed-tu-w">宽 (m)</label><input id="ed-tu-w" class="ed-input" type="number" step="0.1" min="0.5" data-tu="width" value="${tu.width}"></div>
              <div class="ed-field"><label for="ed-tu-d">深 (m)</label><input id="ed-tu-d" class="ed-input" type="number" step="0.1" min="0.5" data-tu="depth" value="${tu.depth}"></div>
            </div>
          `
              : ''
          }
        </div>
      `
      : '';

    const tabs: Array<{ id: 'furniture' | 'sprite' | 'device' | 'room' | 'wall'; label: string }> = [
      { id: 'furniture', label: '家具/抱枕' },
      { id: 'sprite', label: '像素贴纸' },
      { id: 'device', label: '设备' },
      { id: 'room', label: '房间' },
      { id: 'wall', label: '墙体' },
    ];

    const listItems = this.renderCategoryList();
    const inspectorHtml = this.renderInspector();

    this.panel.innerHTML = `
      <div class="drawer-head">
        <h2 class="drawer-title">编辑布局</h2>
        <div style="display:flex;align-items:center;gap:2px;">
          <button type="button" class="icon-btn" data-ed-undo ${this.canUndo ? '' : 'disabled'} aria-label="撤销" title="撤销 (Ctrl/Cmd+Z)">↶</button>
          <button type="button" class="icon-btn" data-ed-redo ${this.canRedo ? '' : 'disabled'} aria-label="重做" title="重做 (Ctrl/Cmd+Shift+Z)">↷</button>
          <button type="button" class="icon-btn" data-ed-collapse aria-label="${this.collapsed ? '展开面板' : '收起面板'}" title="${this.collapsed ? '展开面板' : '收起面板'}">${this.collapsed ? '+' : '−'}</button>
          <button type="button" class="icon-btn" data-ed-close aria-label="退出编辑" title="退出编辑">×</button>
        </div>
      </div>

      <div class="editor-body">
        <div class="ed-block">
          <div class="ed-row">
            <label class="ed-switch-label">
              <input type="checkbox" switch role="switch" data-snap-toggle ${this.snapOn ? 'checked' : ''} />
              <span>网格吸附</span>
            </label>
            <label class="ed-switch-label">
              <input type="checkbox" switch role="switch" data-clip-toggle ${this.wallClipOn ? 'checked' : ''} />
              <span>防穿墙</span>
            </label>
          </div>
        </div>
        ${traceHtml}

        <div class="ed-block">
          <div class="ed-row">
            <strong>快速添加</strong>
            <span class="ed-kbd-hint">Ctrl/Cmd+Z 撤销</span>
          </div>
          <div class="chip-wrap">
            <button type="button" class="ed-btn" data-quick-add="dakimakura">+ 等身抱枕</button>
            <button type="button" class="ed-btn" data-quick-add="blahaj">+ 大鲨鱼</button>
            <button type="button" class="ed-btn" data-quick-add="pillow">+ 抱枕</button>
            <button type="button" class="ed-btn" data-quick-add="device">+ HA 设备</button>
            <button type="button" class="ed-btn" data-quick-add="sprite">+ 贴纸</button>
            <button type="button" class="ed-btn" data-quick-add="wall_poster">+ 挂轴</button>
            <button type="button" class="ed-btn" data-quick-add="plant">+ 绿植</button>
            <button type="button" class="ed-btn" data-quick-add="furniture">+ 家具</button>
            <button type="button" class="ed-btn" data-quick-add="wall">+ 墙体</button>
            <button type="button" class="ed-btn" data-quick-add="room">+ 房间</button>
          </div>
        </div>

        <div class="ed-block">
          <div class="chip-wrap" role="group" aria-label="对象分类筛选">
            ${tabs
              .map(
                (t) =>
                  `<button type="button" aria-pressed="${this.activeListTab === t.id}" class="ed-btn ${this.activeListTab === t.id ? 'primary' : ''}" data-list-tab="${t.id}">${t.label}</button>`,
              )
              .join('')}
          </div>
          <div class="ed-list">${listItems}</div>
        </div>

        ${inspectorHtml}
      </div>

      <div class="editor-footer">
        <button
          type="button"
          class="ed-btn primary"
          data-save-ha
          ${!this.canSaveToHA || this.savingToHA ? 'disabled' : ''}
          title="${this.canSaveToHA ? '直接写回当前 Home Assistant 视图并跨设备同步' : '需在 Home Assistant 存储模式仪表盘中可用；本地预览请复制 YAML'}"
        >
          ${this.savingToHA ? '正在保存到 HA 仪表盘…' : '保存到 HA 仪表盘'}
        </button>
        <div class="ed-draft-hint" data-draft-hint>${esc(this.draftHintText())}</div>
        <div class="ed-grid-3">
          <button type="button" class="ed-btn" data-export-yaml>复制 YAML</button>
          <button type="button" class="ed-btn" data-export-json>复制 JSON</button>
          <button type="button" class="ed-btn danger" data-reset-draft>恢复原配置</button>
        </div>
      </div>
    `;

    const nextBody = this.panel.querySelector<HTMLElement>('.editor-body');
    if (nextBody) nextBody.scrollTop = prevBodyScroll;
    const nextList = this.panel.querySelector<HTMLElement>('.ed-list');
    if (nextList) nextList.scrollTop = prevListScroll;

    this.bindEditorEvents();
  }

  private renderCategoryList(): string {
    if (!this.config) return '';
    const isSel = (cat: SelectedItemRef['category'], id: string) =>
      this.selected?.category === cat && this.selected.id === id;

    if (this.activeListTab === 'furniture') {
      return this.config.furniture
        .map(
          (f) => `
          <button type="button" class="ed-list-item ${isSel('furniture', f.id) ? 'selected' : ''}" aria-pressed="${isSel('furniture', f.id)}" data-pick-cat="furniture" data-pick-id="${esc(f.id)}">
            <span>${esc(f.name || FURNITURE_LABELS[f.kind])}</span>
            <span style="font-size:11px;opacity:0.65;">${f.x.toFixed(1)}, ${f.z.toFixed(1)}</span>
          </button>`,
        )
        .join('');
    }
    if (this.activeListTab === 'sprite') {
      const list = this.config.sprites ?? [];
      if (list.length === 0) {
        return `<div style="font-size:11.5px;color:var(--ink-muted);padding:4px;">暂无像素贴纸，点上方「+ 贴纸」添加</div>`;
      }
      return list
        .map(
          (s) => `
          <button type="button" class="ed-list-item ${isSel('sprite', s.id) ? 'selected' : ''}" aria-pressed="${isSel('sprite', s.id)}" data-pick-cat="sprite" data-pick-id="${esc(s.id)}">
            <span>${esc(s.name)}</span>
            <span style="font-size:11px;opacity:0.65;">${s.x.toFixed(1)}, ${s.z.toFixed(1)}</span>
          </button>`,
        )
        .join('');
    }
    if (this.activeListTab === 'device') {
      return this.config.devices
        .map(
          (d) => `
          <button type="button" class="ed-list-item ${isSel('device', d.id) ? 'selected' : ''}" aria-pressed="${isSel('device', d.id)}" data-pick-cat="device" data-pick-id="${esc(d.id)}">
            <span>${esc(d.name)}</span>
            <span style="font-size:11px;opacity:0.65;">${d.x.toFixed(1)}, ${d.z.toFixed(1)}</span>
          </button>`,
        )
        .join('');
    }
    if (this.activeListTab === 'room') {
      return this.config.rooms
        .map(
          (r) => `
          <button type="button" class="ed-list-item ${isSel('room', r.id) ? 'selected' : ''}" aria-pressed="${isSel('room', r.id)}" data-pick-cat="room" data-pick-id="${esc(r.id)}">
            <span>${esc(r.name)}</span>
            <span style="font-size:11px;opacity:0.65;">${r.bounds.width}×${r.bounds.depth}m</span>
          </button>`,
        )
        .join('');
    }
    return this.config.walls
      .map(
        (w) => `
        <button type="button" class="ed-list-item ${isSel('wall', w.id) ? 'selected' : ''}" aria-pressed="${isSel('wall', w.id)}" data-pick-cat="wall" data-pick-id="${esc(w.id)}">
          <span>墙 ${esc(w.id)} (${w.style ?? 'solid'})</span>
          <span style="font-size:11px;opacity:0.65;">${w.x1.toFixed(1)},${w.z1.toFixed(1)}→${w.x2.toFixed(1)},${w.z2.toFixed(1)}</span>
        </button>`,
      )
      .join('');
  }

  private renderInspector(): string {
    if (!this.config || !this.selected) {
      return `<div class="ed-block" style="color:var(--ink-muted);">点击画布中的家具/抱枕/贴纸/设备，或从上方列表选一项来微调参数。</div>`;
    }

    if (this.selected.category === 'furniture') {
      const f = this.config.furniture.find((i) => i.id === this.selected!.id);
      if (!f) return '';
      return `
        <div class="ed-block">
          <div class="ed-row">
            <strong>家具参数</strong>
            <div style="display:flex;gap:5px;">
              <button type="button" class="ed-btn" data-dup-item>复制</button>
              <button type="button" class="ed-btn danger" data-del-item>删除</button>
            </div>
          </div>
          <div class="ed-grid-2">
            <div class="ed-field"><label for="ed-f-name">名称</label><input id="ed-f-name" class="ed-input" data-prop="name" value="${esc(f.name ?? '')}"></div>
            <div class="ed-field">
              <label for="ed-f-kind">类型</label>
              <select id="ed-f-kind" class="ed-select" data-prop="kind">
                ${(Object.keys(FURNITURE_LABELS) as FurnitureKind[])
                  .map((k) => `<option value="${k}" ${f.kind === k ? 'selected' : ''}>${FURNITURE_LABELS[k]}</option>`)
                  .join('')}
              </select>
            </div>
          </div>
          <div class="ed-grid-3">
            <div class="ed-field"><label for="ed-f-x">X (m)</label><input id="ed-f-x" class="ed-input" type="number" step="0.05" data-prop="x" value="${f.x}"></div>
            <div class="ed-field"><label for="ed-f-z">Z (m)</label><input id="ed-f-z" class="ed-input" type="number" step="0.05" data-prop="z" value="${f.z}"></div>
            <div class="ed-field"><label for="ed-f-y">离地 Y</label><input id="ed-f-y" class="ed-input" type="number" step="0.05" min="0" data-prop="y" value="${f.y ?? 0}"></div>
          </div>
          <div class="ed-grid-3">
            <div class="ed-field"><label for="ed-f-w">宽 W</label><input id="ed-f-w" class="ed-input" type="number" step="0.05" min="0.08" data-prop="width" value="${f.width}"></div>
            <div class="ed-field"><label for="ed-f-d">深 D</label><input id="ed-f-d" class="ed-input" type="number" step="0.05" min="0.08" data-prop="depth" value="${f.depth}"></div>
            <div class="ed-field"><label for="ed-f-h">高 H</label><input id="ed-f-h" class="ed-input" type="number" step="0.05" min="0.02" data-prop="height" value="${f.height}"></div>
          </div>
          <div class="ed-row">
            <div class="ed-field" style="flex:1;"><label for="ed-f-rot">旋转 (°)</label><input id="ed-f-rot" class="ed-input" type="number" step="15" data-prop="rotation" value="${f.rotation ?? 0}"></div>
            <button type="button" class="ed-btn" style="margin-top:14px;" data-rot-step="-90">-90°</button>
            <button type="button" class="ed-btn" style="margin-top:14px;" data-rot-step="90">+90°</button>
          </div>
          <div class="ed-grid-2">
            <div class="ed-field"><label for="ed-f-col">主色</label><input id="ed-f-col" class="ed-input" type="color" data-prop="color" value="${f.color ?? '#c8b69b'}"></div>
            <div class="ed-field"><label for="ed-f-acc">点缀色</label><input id="ed-f-acc" class="ed-input" type="color" data-prop="accent_color" value="${f.accent_color ?? '#9eae9e'}"></div>
          </div>
          <div class="ed-field"><label for="ed-f-note">悬停备注</label><input id="ed-f-note" class="ed-input" data-prop="note" value="${esc(f.note ?? '')}" placeholder="悬停或轻点时显示的简短标签"></div>
          ${
            f.kind === 'dakimakura' || f.kind === 'wall_poster'
              ? `<div class="ed-field"><label for="ed-f-img">自定义图案 URL</label><input id="ed-f-img" class="ed-input" data-prop="image_url" value="${esc(f.image_url ?? '')}" placeholder="/local/home-3d/custom.png"></div>`
              : ''
          }
        </div>
      `;
    }

    if (this.selected.category === 'sprite') {
      const s = (this.config.sprites ?? []).find((i) => i.id === this.selected!.id);
      if (!s) return '';
      return `
        <div class="ed-block">
          <div class="ed-row">
            <strong>像素小物 / 贴纸</strong>
            <button type="button" class="ed-btn danger" data-del-item>删除</button>
          </div>
          <div class="ed-grid-2">
            <div class="ed-field"><label for="ed-s-name">名称</label><input id="ed-s-name" class="ed-input" data-prop="name" value="${esc(s.name)}"></div>
            <div class="ed-field">
              <label for="ed-s-preset">预设像素图</label>
              <select id="ed-s-preset" class="ed-select" data-prop="preset">
                ${(Object.keys(PIXEL_PRESET_LABELS) as Exclude<PixelSpritePreset, 'custom'>[])
                  .map((k) => `<option value="${k}" ${(s.preset ?? 'cat_sleep') === k ? 'selected' : ''}>${PIXEL_PRESET_LABELS[k]}</option>`)
                  .join('')}
                <option value="custom" ${s.preset === 'custom' ? 'selected' : ''}>自定义图片 URL</option>
              </select>
            </div>
          </div>
          <div class="ed-field">
            <label for="ed-s-img">自定义透明贴纸 URL</label>
            <input id="ed-s-img" class="ed-input" data-prop="image_url" value="${esc(s.image_url ?? '')}" placeholder="/local/home-3d/my-sticker.png">
          </div>
          <div class="ed-grid-3">
            <div class="ed-field"><label for="ed-s-x">X (m)</label><input id="ed-s-x" class="ed-input" type="number" step="0.05" data-prop="x" value="${s.x}"></div>
            <div class="ed-field"><label for="ed-s-z">Z (m)</label><input id="ed-s-z" class="ed-input" type="number" step="0.05" data-prop="z" value="${s.z}"></div>
            <div class="ed-field"><label for="ed-s-y">离地 Y</label><input id="ed-s-y" class="ed-input" type="number" step="0.05" min="0" data-prop="y" value="${s.y ?? 0}"></div>
          </div>
          <div class="ed-grid-2">
            <div class="ed-field"><label for="ed-s-sc">尺寸 (m)</label><input id="ed-s-sc" class="ed-input" type="number" step="0.05" min="0.15" data-prop="scale" value="${s.scale ?? 0.52}"></div>
            <div class="ed-field"><label for="ed-s-note">气泡文案</label><input id="ed-s-note" class="ed-input" data-prop="note" value="${esc(s.note ?? '')}" placeholder="例如：再睡五分钟"></div>
          </div>
        </div>
      `;
    }

    if (this.selected.category === 'device') {
      const d = this.config.devices.find((i) => i.id === this.selected!.id);
      if (!d) return '';
      const entities = this.callbacks.getAvailableEntities?.() ?? [];
      return `
        <div class="ed-block">
          <div class="ed-row">
            <strong>HA 设备参数</strong>
            <button type="button" class="ed-btn danger" data-del-item>删除</button>
          </div>
          <div class="ed-grid-2">
            <div class="ed-field"><label for="ed-d-name">显示名</label><input id="ed-d-name" class="ed-input" data-prop="name" value="${esc(d.name)}"></div>
            <div class="ed-field">
              <label for="ed-d-kind">3D 造型</label>
              <select id="ed-d-kind" class="ed-select" data-prop="kind">
                ${(Object.keys(DEVICE_LABELS) as DeviceKind[])
                  .map((k) => `<option value="${k}" ${d.kind === k ? 'selected' : ''}>${DEVICE_LABELS[k]}</option>`)
                  .join('')}
              </select>
            </div>
          </div>
          <div class="ed-field">
            <label for="ed-d-ent">Entity ID</label>
            <input id="ed-d-ent" class="ed-input" list="home3d-ha-entities" autocorrect="off" autocapitalize="none" spellcheck="false" data-prop="entity" value="${esc(d.entity)}">
            ${
              entities.length > 0
                ? `<datalist id="home3d-ha-entities">${entities
                    .slice(0, 200)
                    .map((e) => `<option value="${esc(e)}"></option>`)
                    .join('')}</datalist>`
                : ''
            }
          </div>
          <div class="ed-grid-3">
            <div class="ed-field"><label for="ed-d-x">X (m)</label><input id="ed-d-x" class="ed-input" type="number" step="0.05" data-prop="x" value="${d.x}"></div>
            <div class="ed-field"><label for="ed-d-z">Z (m)</label><input id="ed-d-z" class="ed-input" type="number" step="0.05" data-prop="z" value="${d.z}"></div>
            <div class="ed-field"><label for="ed-d-y">离地 Y</label><input id="ed-d-y" class="ed-input" type="number" step="0.05" min="0" data-prop="y" value="${d.y ?? 0}"></div>
          </div>
          <div class="ed-row">
            <div class="ed-field" style="flex:1;"><label for="ed-d-rot">旋转 (°)</label><input id="ed-d-rot" class="ed-input" type="number" step="15" data-prop="rotation" value="${d.rotation ?? 0}"></div>
            <button type="button" class="ed-btn" style="margin-top:14px;" data-rot-step="-90">-90°</button>
            <button type="button" class="ed-btn" style="margin-top:14px;" data-rot-step="90">+90°</button>
          </div>
          <div class="ed-field"><label for="ed-d-note">悬停备注</label><input id="ed-d-note" class="ed-input" data-prop="note" value="${esc(d.note ?? '')}" placeholder="例如：IKEA VARMBLIXT 氛围壁灯"></div>
        </div>
      `;
    }

    if (this.selected.category === 'room') {
      const r = this.config.rooms.find((i) => i.id === this.selected!.id);
      if (!r) return '';
      return `
        <div class="ed-block">
          <div class="ed-row">
            <strong>房间尺寸与地板</strong>
            <button type="button" class="ed-btn danger" data-del-item>删除</button>
          </div>
          <div class="ed-grid-2">
            <div class="ed-field"><label for="ed-r-name">房间名</label><input id="ed-r-name" class="ed-input" data-prop="name" value="${esc(r.name)}"></div>
            <div class="ed-field">
              <label for="ed-r-floor">地板材质</label>
              <select id="ed-r-floor" class="ed-select" data-prop="floor">
                ${(['oak', 'walnut', 'tile', 'tatami', 'concrete', 'balcony_tile'] as const)
                  .map((m) => `<option value="${m}" ${r.floor === m ? 'selected' : ''}>${m}</option>`)
                  .join('')}
              </select>
            </div>
          </div>
          <div class="ed-grid-2">
            <div class="ed-field"><label for="ed-r-x">起点 X</label><input id="ed-r-x" class="ed-input" type="number" step="0.1" data-room-b="x" value="${r.bounds.x}"></div>
            <div class="ed-field"><label for="ed-r-z">起点 Z</label><input id="ed-r-z" class="ed-input" type="number" step="0.1" data-room-b="z" value="${r.bounds.z}"></div>
            <div class="ed-field"><label for="ed-r-w">宽 W (m)</label><input id="ed-r-w" class="ed-input" type="number" step="0.1" min="0.5" data-room-b="width" value="${r.bounds.width}"></div>
            <div class="ed-field"><label for="ed-r-d">深 D (m)</label><input id="ed-r-d" class="ed-input" type="number" step="0.1" min="0.5" data-room-b="depth" value="${r.bounds.depth}"></div>
          </div>
        </div>
      `;
    }

    const w = this.config.walls.find((i) => i.id === this.selected!.id);
    if (!w) return '';
    return `
      <div class="ed-block">
        <div class="ed-row">
          <strong>墙体端点 (${esc(w.id)})</strong>
          <button type="button" class="ed-btn danger" data-del-item>删除</button>
        </div>
        <div class="ed-grid-2">
          <div class="ed-field"><label for="ed-w-x1">X1</label><input id="ed-w-x1" class="ed-input" type="number" step="0.1" data-prop="x1" value="${w.x1}"></div>
          <div class="ed-field"><label for="ed-w-z1">Z1</label><input id="ed-w-z1" class="ed-input" type="number" step="0.1" data-prop="z1" value="${w.z1}"></div>
          <div class="ed-field"><label for="ed-w-x2">X2</label><input id="ed-w-x2" class="ed-input" type="number" step="0.1" data-prop="x2" value="${w.x2}"></div>
          <div class="ed-field"><label for="ed-w-z2">Z2</label><input id="ed-w-z2" class="ed-input" type="number" step="0.1" data-prop="z2" value="${w.z2}"></div>
        </div>
        <div class="ed-grid-2">
          <div class="ed-field"><label for="ed-w-h">墙高 (m)</label><input id="ed-w-h" class="ed-input" type="number" step="0.1" min="0.3" data-prop="height" value="${w.height ?? defaultWallHeight(w.style)}"></div>
          <div class="ed-field">
            <label for="ed-w-st">样式</label>
            <select id="ed-w-st" class="ed-select" data-prop="style">
              <option value="solid" ${(w.style ?? 'solid') === 'solid' ? 'selected' : ''}>实墙 (默认 1.85m)</option>
              <option value="glass" ${w.style === 'glass' ? 'selected' : ''}>玻璃隔断 (默认 1.85m)</option>
              <option value="railing" ${w.style === 'railing' ? 'selected' : ''}>阳台护栏 (默认 0.95m)</option>
            </select>
          </div>
        </div>
      </div>
    `;
  }

  private parseValidatedNumber(input: HTMLInputElement): number | null {
    const raw = input.value.trim();
    if (raw === '') {
      input.setAttribute('aria-invalid', 'true');
      this.callbacks.onToast('请输入有效数值');
      return null;
    }
    const num = Number(raw);
    if (!Number.isFinite(num)) {
      input.setAttribute('aria-invalid', 'true');
      this.callbacks.onToast('数值格式无效');
      return null;
    }
    if (input.min !== '' && num < Number(input.min)) {
      input.setAttribute('aria-invalid', 'true');
      this.callbacks.onToast(`数值不能小于 ${input.min}`);
      return null;
    }
    if (input.max !== '' && num > Number(input.max)) {
      input.setAttribute('aria-invalid', 'true');
      this.callbacks.onToast(`数值不能大于 ${input.max}`);
      return null;
    }
    input.removeAttribute('aria-invalid');
    return num;
  }

  private bindEditorEvents(): void {
    if (!this.config) return;

    this.panel.querySelector('[data-ed-close]')?.addEventListener('click', () => this.callbacks.onClose());
    this.panel.querySelector('[data-ed-undo]')?.addEventListener('click', () => this.callbacks.onUndo());
    this.panel.querySelector('[data-ed-redo]')?.addEventListener('click', () => this.callbacks.onRedo());
    this.panel.querySelector('[data-ed-collapse]')?.addEventListener('click', () => {
      this.collapsed = !this.collapsed;
      this.panel.classList.toggle('collapsed', this.collapsed);
      this.render();
    });

    this.panel.querySelector<HTMLInputElement>('[data-snap-toggle]')?.addEventListener('change', (ev) => {
      this.snapOn = (ev.target as HTMLInputElement).checked;
      this.callbacks.onToggleSnap(this.snapOn);
    });

    this.panel.querySelector<HTMLInputElement>('[data-clip-toggle]')?.addEventListener('change', (ev) => {
      this.wallClipOn = (ev.target as HTMLInputElement).checked;
      this.callbacks.onToggleWallClip(this.wallClipOn);
    });

    this.panel.querySelector<HTMLInputElement>('[data-trace-toggle]')?.addEventListener('change', (ev) => {
      this.traceOn = (ev.target as HTMLInputElement).checked;
      this.callbacks.onToggleTrace(this.traceOn);
      this.render();
    });

    this.panel.querySelectorAll<HTMLInputElement>('[data-tu]').forEach((input) => {
      input.addEventListener('change', () => {
        const num = this.parseValidatedNumber(input);
        if (num === null) return;
        const key = input.dataset.tu as 'x' | 'z' | 'width' | 'depth' | 'opacity';
        if (this.config?.trace_underlay) {
          this.callbacks.onBeforeMutate();
          this.config.trace_underlay[key] = num;
          this.callbacks.onTraceTransformChanged();
        }
      });
    });

    this.panel.querySelectorAll<HTMLButtonElement>('[data-list-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.activeListTab = btn.dataset.listTab as typeof this.activeListTab;
        this.render();
      });
    });

    this.panel.querySelectorAll<HTMLElement>('[data-pick-id]').forEach((el) => {
      el.addEventListener('click', () => {
        const ref: SelectedItemRef = {
          category: el.dataset.pickCat as SelectedItemRef['category'],
          id: el.dataset.pickId!,
        };
        this.selected = ref;
        this.callbacks.onSelect(ref);
        this.render();
      });
    });

    this.panel.querySelectorAll<HTMLButtonElement>('[data-quick-add]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.handleQuickAdd(btn.dataset.quickAdd!);
      });
    });

    this.panel.querySelectorAll<HTMLInputElement | HTMLSelectElement>('[data-prop]').forEach((input) => {
      input.addEventListener('input', () => {
        input.removeAttribute('aria-invalid');
      });
      input.addEventListener('change', () => {
        if (!this.config || !this.selected) return;
        const prop = input.dataset.prop!;
        let val: string | number = input.value;
        if (input instanceof HTMLInputElement && input.type === 'number') {
          const parsed = this.parseValidatedNumber(input);
          if (parsed === null) return;
          val = parsed;
        }
        const target = this.getSelectedObject();
        if (!target) return;
        this.callbacks.onBeforeMutate();

        const isSpatialCategory =
          this.selected.category === 'furniture' ||
          this.selected.category === 'device' ||
          this.selected.category === 'sprite';

        const metadataOnly = prop === 'name' || prop === 'note';

        if (this.wallClipOn && this.callbacks.onClampPosition && isSpatialCategory && (prop === 'x' || prop === 'z')) {
          const obj = target as { x: number; z: number };
          const nextX = prop === 'x' ? Number(val) : obj.x;
          const nextZ = prop === 'z' ? Number(val) : obj.z;
          const clamped = this.callbacks.onClampPosition(this.selected, obj.x, obj.z, nextX, nextZ);
          obj.x = clamped.x;
          obj.z = clamped.z;
          this.callbacks.onConfigMutated(this.config, true);
          this.render();
          return;
        }

        (target as unknown as Record<string, unknown>)[prop] = val;

        // Re-validate wall clearance after width/depth/rotation changes too!
        if (
          this.wallClipOn &&
          this.callbacks.onClampPosition &&
          isSpatialCategory &&
          (prop === 'width' || prop === 'depth' || prop === 'rotation')
        ) {
          const obj = target as { x: number; z: number };
          const clamped = this.callbacks.onClampPosition(this.selected, obj.x, obj.z, obj.x, obj.z);
          obj.x = clamped.x;
          obj.z = clamped.z;
        }

        this.callbacks.onConfigMutated(this.config, !metadataOnly);
        if (!metadataOnly) this.render();
      });
    });

    this.panel.querySelectorAll<HTMLInputElement>('[data-room-b]').forEach((input) => {
      input.addEventListener('change', () => {
        if (!this.config || this.selected?.category !== 'room') return;
        const num = this.parseValidatedNumber(input);
        if (num === null) return;
        const r = this.config.rooms.find((i) => i.id === this.selected!.id);
        if (!r) return;
        this.callbacks.onBeforeMutate();
        const key = input.dataset.roomB as keyof RoomConfig['bounds'];
        r.bounds[key] = num;
        // P1-2.2: Translating x/z never alters area; resizing sums bounds + all extra_bounds!
        if (key === 'width' || key === 'depth') {
          const zones = [r.bounds, ...(r.extra_bounds ?? [])];
          const total = zones.reduce((acc, b) => acc + b.width * b.depth, 0);
          r.area_sqm = Number(total.toFixed(1));
        }
        this.callbacks.onConfigMutated(this.config, true);
      });
    });

    this.panel.querySelectorAll<HTMLButtonElement>('[data-rot-step]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = this.getSelectedObject() as { rotation?: number; x?: number; z?: number } | null;
        if (!target || !this.config || !this.selected) return;
        this.callbacks.onBeforeMutate();
        target.rotation = (((target.rotation ?? 0) + Number(btn.dataset.rotStep)) % 360 + 360) % 360;
        if (
          this.wallClipOn &&
          this.callbacks.onClampPosition &&
          typeof target.x === 'number' &&
          typeof target.z === 'number'
        ) {
          const clamped = this.callbacks.onClampPosition(
            this.selected,
            target.x,
            target.z,
            target.x,
            target.z,
          );
          target.x = clamped.x;
          target.z = clamped.z;
        }
        this.callbacks.onConfigMutated(this.config, true);
        this.render();
      });
    });

    this.panel.querySelector('[data-dup-item]')?.addEventListener('click', () => {
      if (!this.config || this.selected?.category !== 'furniture') return;
      const src = this.config.furniture.find((i) => i.id === this.selected!.id);
      if (!src) return;
      this.callbacks.onBeforeMutate();
      const copy: FurnitureConfig = {
        ...src,
        id: uid(src.kind),
        x: Number((src.x + 0.35).toFixed(2)),
        z: Number((src.z + 0.25).toFixed(2)),
      };
      this.config.furniture.push(copy);
      const ref: SelectedItemRef = { category: 'furniture', id: copy.id };
      if (this.wallClipOn && this.callbacks.onClampPosition) {
        const clamped = this.callbacks.onClampPosition(ref, src.x, src.z, copy.x, copy.z);
        copy.x = clamped.x;
        copy.z = clamped.z;
      }
      this.selected = ref;
      this.callbacks.onConfigMutated(this.config, true);
      this.callbacks.onSelect(ref);
      this.render();
    });

    this.panel.querySelector('[data-del-item]')?.addEventListener('click', async () => {
      if (!this.config || !this.selected) return;
      const { category, id } = this.selected;

      if (category === 'room') {
        if (this.config.rooms.length <= 1) {
          this.callbacks.onToast('至少需要保留一个房间，不能删除最后一个房间');
          return;
        }
        const room = this.config.rooms.find((r) => r.id === id);
        const affectedDevices = this.config.devices.filter((d) => d.room === id);
        if (this.callbacks.onConfirm) {
          const ok = await this.callbacks.onConfirm({
            title: `删除房间「${room?.name ?? id}」？`,
            message:
              affectedDevices.length > 0
                ? `该房间关联了 ${affectedDevices.length} 台设备，删除后这些设备将解除房间归属（不会被删除）。`
                : '确认移除该房间地板区域？可通过撤销恢复。',
            confirmLabel: '确认删除',
            danger: true,
          });
          if (!ok) return;
        }
        this.callbacks.onBeforeMutate();
        this.config.rooms = this.config.rooms.filter((i) => i.id !== id);
        for (const d of this.config.devices) {
          if (d.room === id) delete d.room;
        }
        for (const f of this.config.furniture) {
          if (f.room === id) delete f.room;
        }
      } else {
        this.callbacks.onBeforeMutate();
        if (category === 'furniture') this.config.furniture = this.config.furniture.filter((i) => i.id !== id);
        if (category === 'sprite') this.config.sprites = (this.config.sprites ?? []).filter((i) => i.id !== id);
        if (category === 'device') this.config.devices = this.config.devices.filter((i) => i.id !== id);
        if (category === 'wall') this.config.walls = this.config.walls.filter((i) => i.id !== id);
      }

      this.selected = null;
      this.callbacks.onSelect(null);
      this.callbacks.onConfigMutated(this.config, true);
      this.render();
    });

    this.panel.querySelector('[data-save-ha]')?.addEventListener('click', async () => {
      if (!this.callbacks.onSaveToHA || this.savingToHA) return;
      this.savingToHA = true;
      this.render();
      try {
        await this.callbacks.onSaveToHA();
      } finally {
        this.savingToHA = false;
        if (this.open) this.render();
      }
    });

    this.panel.querySelector('[data-export-yaml]')?.addEventListener('click', async () => {
      if (!this.config) return;
      const yaml = toYaml({ type: 'custom:home-3d-card', ...this.config });
      await navigator.clipboard.writeText(yaml);
      this.callbacks.onToast('已复制完整 HA YAML 配置到剪贴板');
    });

    this.panel.querySelector('[data-export-json]')?.addEventListener('click', async () => {
      if (!this.config) return;
      await navigator.clipboard.writeText(JSON.stringify(this.config, null, 2));
      this.callbacks.onToast('已复制布局 JSON 到剪贴板');
    });

    this.panel.querySelector('[data-reset-draft]')?.addEventListener('click', async () => {
      if (this.callbacks.onConfirm) {
        const ok = await this.callbacks.onConfirm({
          title: '恢复原始 HA 配置？',
          message: '将丢弃当前本机所有未同步的拖拽和编辑改动，恢复到最后一次同步的 HA 布局。',
          confirmLabel: '恢复原配置',
          danger: true,
        });
        if (!ok) return;
      }
      this.callbacks.onResetDraft();
    });
  }

  private getSelectedObject():
    | FurnitureConfig
    | PixelSpriteConfig
    | DeviceConfig
    | RoomConfig
    | WallConfig
    | null {
    if (!this.config || !this.selected) return null;
    if (this.selected.category === 'furniture') {
      return this.config.furniture.find((i) => i.id === this.selected!.id) ?? null;
    }
    if (this.selected.category === 'sprite') {
      return (this.config.sprites ?? []).find((i) => i.id === this.selected!.id) ?? null;
    }
    if (this.selected.category === 'device') {
      return this.config.devices.find((i) => i.id === this.selected!.id) ?? null;
    }
    if (this.selected.category === 'room') {
      return this.config.rooms.find((i) => i.id === this.selected!.id) ?? null;
    }
    return this.config.walls.find((i) => i.id === this.selected!.id) ?? null;
  }

  private handleQuickAdd(what: string): void {
    if (!this.config) return;
    this.callbacks.onBeforeMutate();
    const firstRoom = this.config.rooms[0];
    const cx = firstRoom
      ? Number((firstRoom.bounds.x + firstRoom.bounds.width / 2).toFixed(2))
      : 3;
    const cz = firstRoom
      ? Number((firstRoom.bounds.z + firstRoom.bounds.depth / 2).toFixed(2))
      : 3;

    if (what === 'device') {
      const available = this.callbacks.getAvailableEntities?.() ?? [];
      const existing = new Set(this.config.devices.map((d) => d.entity));
      const suggested =
        available.find((e) => !existing.has(e) && /^(light|fan|switch|climate|humidifier|media_player)\./.test(e)) ??
        'light.new_lamp';
      const domain = suggested.split('.')[0];
      const kind: DeviceKind =
        domain === 'climate'
          ? 'ac'
          : domain === 'fan'
            ? 'fan'
            : domain === 'humidifier'
              ? 'humidifier'
              : domain === 'media_player'
                ? 'speaker'
                : 'desk_lamp';
      const dev: DeviceConfig = {
        id: uid('dev'),
        entity: suggested,
        name: DEVICE_LABELS[kind],
        kind,
        room: firstRoom?.id,
        x: cx,
        z: cz,
        y: kind === 'ac' ? 1.6 : 0,
      };
      this.config.devices.push(dev);
      const ref: SelectedItemRef = { category: 'device', id: dev.id };
      this.selected = ref;
      this.activeListTab = 'device';
      this.callbacks.onConfigMutated(this.config, true);
      this.callbacks.onSelect(ref);
      this.render();
      return;
    }

    if (what === 'sprite') {
      const sp: PixelSpriteConfig = {
        id: uid('sprite'),
        name: '新像素贴纸',
        preset: 'pillow_cat',
        x: cx,
        z: cz,
        y: 0.45,
        scale: 0.5,
        note: '软软的抱枕',
      };
      this.config.sprites = [...(this.config.sprites ?? []), sp];
      const ref: SelectedItemRef = { category: 'sprite', id: sp.id };
      this.selected = ref;
      this.activeListTab = 'sprite';
      this.callbacks.onConfigMutated(this.config, true);
      this.callbacks.onSelect(ref);
      this.render();
      return;
    }

    if (what === 'wall') {
      const wall: WallConfig = {
        id: uid('wall'),
        x1: cx - 1,
        z1: cz,
        x2: cx + 1,
        z2: cz,
        height: DEFAULT_WALL_HEIGHT_SOLID,
        style: 'solid',
      };
      this.config.walls.push(wall);
      const ref: SelectedItemRef = { category: 'wall', id: wall.id };
      this.selected = ref;
      this.activeListTab = 'wall';
      this.callbacks.onConfigMutated(this.config, true);
      this.callbacks.onSelect(ref);
      this.render();
      return;
    }

    if (what === 'room') {
      const room: RoomConfig = {
        id: uid('room'),
        name: '新区域',
        area_sqm: 6,
        bounds: { x: cx - 1, z: cz - 1, width: 2.5, depth: 2.4 },
        floor: 'oak',
      };
      this.config.rooms.push(room);
      const ref: SelectedItemRef = { category: 'room', id: room.id };
      this.selected = ref;
      this.activeListTab = 'room';
      this.callbacks.onConfigMutated(this.config, true);
      this.callbacks.onSelect(ref);
      this.render();
      return;
    }

    const kind: FurnitureKind =
      what === 'pillow' ||
      what === 'dakimakura' ||
      what === 'blahaj' ||
      what === 'wall_poster' ||
      what === 'plush' ||
      what === 'plant'
        ? what
        : 'coffee_table';
    const def = FURNITURE_DEFAULTS[kind];

    // Smart support-surface placement so soft items never float in empty floor space!
    let px = cx;
    let pz = cz;
    let py = def.y;
    let rot = 0;

    if (kind === 'pillow' || kind === 'dakimakura' || kind === 'blahaj' || kind === 'plush') {
      const support = this.config.furniture.find((f) => f.kind === 'bed' || f.kind === 'sofa');
      if (support) {
        px = support.x;
        pz = support.z;
        py = Number((support.height - 0.03).toFixed(2));
        rot = support.rotation ?? 0;
      } else {
        py = 0;
      }
    } else if (kind === 'wall_poster') {
      const solidWall = this.config.walls.find((w) => (w.style ?? 'solid') === 'solid');
      if (solidWall) {
        px = Number(((solidWall.x1 + solidWall.x2) / 2).toFixed(2));
        pz = Number(((solidWall.z1 + solidWall.z2) / 2).toFixed(2));
        rot = Math.round((Math.atan2(solidWall.z2 - solidWall.z1, solidWall.x2 - solidWall.x1) * 180) / Math.PI);
      }
    }

    const item: FurnitureConfig = {
      id: uid(kind),
      kind,
      name: FURNITURE_LABELS[kind],
      x: px,
      z: pz,
      y: py,
      width: def.w,
      depth: def.d,
      height: def.h,
      rotation: rot,
      color: def.color,
    };
    this.config.furniture.push(item);
    const ref: SelectedItemRef = { category: 'furniture', id: item.id };
    if (this.wallClipOn && this.callbacks.onClampPosition && kind !== 'wall_poster') {
      const clamped = this.callbacks.onClampPosition(ref, px, pz, px, pz);
      item.x = clamped.x;
      item.z = clamped.z;
    }
    this.selected = ref;
    this.activeListTab = 'furniture';
    this.callbacks.onConfigMutated(this.config, true);
    this.callbacks.onSelect(ref);
    this.render();
  }

  dispose(): void {
    this.panel.remove();
  }
}
