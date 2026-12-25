import type {
  DeviceConfig,
  Home3DCardConfig,
  HomeAssistant,
  RoomConfig,
} from '../types';
import type { AtmosphereState } from '../scene/lighting';
import type { ViewMode } from '../scene/engine';
import {
  describeDeviceState,
  describeMachineState,
  evaluateAlertRule,
  formatPercent,
  formatTemperature,
  getEntityTempUnit,
  isAboveOrEqualThreshold,
  isEntityAvailable,
  normalizeTempToCelsius,
  parseFiniteNumber,
  resolveDeviceAction,
  type StatusTone,
} from '../state/entity-state';

export interface TooltipPayload {
  title: string;
  badge?: string;
  badgeTone?: StatusTone;
  note?: string;
  hint?: string;
  x: number;
  y: number;
}

export interface PopoverPayload {
  id: string;
  category: 'device' | 'furniture' | 'sprite';
  title: string;
  stateLabel?: string;
  stateTone?: StatusTone;
  subtitle?: string;
  note?: string;
  primaryActionLabel?: string;
  primaryActionActive?: boolean;
  primaryDisabled?: boolean;
  primaryBusy?: boolean;
  showMoreInfo?: boolean;
  x: number;
  y: number;
}

export interface ConfirmDialogOptions {
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel?: string;
  danger?: boolean;
}

export interface HudCallbacks {
  onSelectRoom: (roomId: string | null) => void;
  onToggleViewMode: (mode: ViewMode) => void;
  onRotateView: () => void;
  onScrubHour: (hour: number | null) => void;
  onToggleRain: () => void;
  onToggleEditMode: () => void;
  onDrawerToggle?: (open: boolean) => void;
  onResetCamera: () => void;
  onDeviceControl: (device: DeviceConfig) => void;
  onDeviceMoreInfo: (entityId: string) => void;
  onInspectDevice?: (device: DeviceConfig) => void;
  onPopoverPrimaryAction?: (id: string) => void;
  onPopoverMoreInfo?: (id: string) => void;
  onPopoverClose?: () => void;
  onRunQuickAction: (index: number) => void;
}

const WEATHER_LABELS: Record<string, string> = {
  sunny: '晴',
  'clear-night': '晴夜',
  partlycloudy: '多云',
  cloudy: '阴',
  rainy: '小雨',
  pouring: '大雨',
  snowy: '雪',
  fog: '雾',
  windy: '大风',
  lightning: '雷阵雨',
};

function esc(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function fmtHour(h: number): string {
  const totalMins = Math.round((((h % 24) + 24) % 24) * 60) % 1440;
  const hh = Math.floor(totalMins / 60);
  const mm = totalMins % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

const SUPPORTS_NATIVE_POPOVER =
  typeof HTMLElement !== 'undefined' && Object.hasOwn(HTMLElement.prototype, 'popover');

export class HudController {
  private readonly root: HTMLElement;
  private readonly callbacks: HudCallbacks;
  private config: Home3DCardConfig | null = null;
  private hass: HomeAssistant | undefined;
  private busyEntities = new Set<string>();

  private activeRoomId: string | null = null;
  private viewMode: ViewMode = '3d';
  private drawerOpen = false;
  private editMode = false;
  private manualHour: number | null = null;
  private rainOverride: boolean | null = null;
  private hasDraft = false;
  private snapshotStale = false;
  private lastAtmo: AtmosphereState | null = null;

  private readonly elRain: HTMLElement;
  private readonly elTopBar: HTMLElement;
  private readonly elTopLeft: HTMLElement;
  private readonly elTitleHeading: HTMLElement;
  private readonly elSubtitle: HTMLElement;
  private readonly elAlerts: HTMLElement;
  private readonly elTopRight: HTMLElement;
  private readonly elTopActions: HTMLElement;
  private readonly elEditBtn: HTMLButtonElement;
  private readonly elDrawerBtn: HTMLButtonElement;
  private readonly elLiveDot: HTMLElement;
  private readonly elStatusText: HTMLElement;
  private readonly elDrawerChevron: HTMLElement;
  private readonly elWeatherLine: HTMLElement;
  private readonly elConflictBanner: HTMLElement;
  private readonly elDrawer: HTMLElement;
  private readonly elDock: HTMLElement;
  private readonly elTooltip: HTMLElement;
  private readonly elPopover: HTMLElement;
  private readonly elConfirmDialog: HTMLDialogElement;
  private readonly elToast: HTMLElement;

  // Stable Popover DOM nodes (updated incrementally without destroying active buttons!)
  private readonly popDot: HTMLElement;
  private readonly popTitle: HTMLElement;
  private readonly popCloseBtn: HTMLButtonElement;
  private readonly popMeta: HTMLElement;
  private readonly popSubtitle: HTMLElement;
  private readonly popBadge: HTMLElement;
  private readonly popNote: HTMLElement;
  private readonly popActions: HTMLElement;
  private readonly popPrimaryBtn: HTMLButtonElement;
  private readonly popInfoBtn: HTMLButtonElement;
  private currentPopoverId: string | null = null;
  private popoverOpen = false;
  private previouslyFocusedEl: HTMLElement | null = null;

  // Incremental drawer node caches (keyed so scrolling & touch targets stay intact across hass ticks!)
  private readonly drawerEnvCards = new Map<
    string,
    { valEl: HTMLElement; subEl: HTMLElement }
  >();
  private drawerTempCompareWrap: HTMLElement | null = null;
  private readonly drawerRemoteRows = new Map<
    string,
    { dotEl: HTMLElement; rightEl: HTMLElement }
  >();
  private readonly drawerDeviceRows = new Map<
    string,
    {
      dotEl: HTMLElement;
      stateEl: HTMLElement;
      switchEl?: HTMLInputElement;
      rowBtn: HTMLButtonElement;
    }
  >();
  private readonly drawerMachineRows = new Map<
    string,
    { dotEl: HTMLElement; rightEl: HTMLElement }
  >();
  private readonly drawerQuickBtns = new Map<number, HTMLButtonElement>();
  private lastAlertSignature = '';
  private lastTooltipHtml = '';
  private toastTimer: number | null = null;
  private pendingConfirmResolve: ((accepted: boolean) => void) | null = null;

  constructor(root: HTMLElement, callbacks: HudCallbacks) {
    this.root = root;
    this.callbacks = callbacks;

    // Feature-detect native HTML `<input type="checkbox" switch>` (Safari 17.4+); CSS fallback elsewhere
    if (typeof HTMLInputElement !== 'undefined' && !('switch' in HTMLInputElement.prototype)) {
      this.root.classList.add('mwg-switch-fallback');
    }

    this.elRain = document.createElement('div');
    this.elRain.className = 'rain-overlay';
    this.elRain.setAttribute('aria-hidden', 'true');

    // Unified Top Bar
    this.elTopBar = document.createElement('header');
    this.elTopBar.className = 'hud-top-bar';

    this.elTopLeft = document.createElement('div');
    this.elTopLeft.className = 'hud-top-left';
    const titleBlock = document.createElement('div');
    titleBlock.className = 'title-block';
    this.elTitleHeading = document.createElement('h1');
    this.elTitleHeading.className = 'title';
    this.elSubtitle = document.createElement('p');
    this.elSubtitle.className = 'subtitle';
    titleBlock.append(this.elTitleHeading, this.elSubtitle);

    this.elAlerts = document.createElement('div');
    this.elAlerts.className = 'alerts';
    this.elTopLeft.append(titleBlock, this.elAlerts);

    // Top Right Controls (stable buttons patched in place!)
    this.elTopRight = document.createElement('div');
    this.elTopRight.className = 'hud-top-right';
    this.elTopActions = document.createElement('div');
    this.elTopActions.className = 'top-actions';

    this.elEditBtn = document.createElement('button');
    this.elEditBtn.type = 'button';
    this.elEditBtn.className = 'pill-btn';
    this.elEditBtn.dataset.btnEdit = 'true';
    this.elEditBtn.addEventListener('click', () => {
      if (this.isReadOnly()) return;
      this.callbacks.onToggleEditMode();
    });

    this.elDrawerBtn = document.createElement('button');
    this.elDrawerBtn.type = 'button';
    this.elDrawerBtn.className = 'pill-btn';
    this.elDrawerBtn.dataset.btnDrawer = 'true';
    this.elDrawerBtn.setAttribute('aria-expanded', 'false');
    this.elDrawerBtn.setAttribute('aria-controls', 'home3d-status-drawer');
    this.elLiveDot = document.createElement('span');
    this.elLiveDot.className = 'live-dot';
    this.elStatusText = document.createElement('span');
    this.elDrawerChevron = document.createElement('span');
    this.elDrawerChevron.setAttribute('aria-hidden', 'true');
    this.elDrawerChevron.textContent = '›';
    this.elDrawerBtn.append(this.elLiveDot, this.elStatusText, this.elDrawerChevron);
    this.elDrawerBtn.addEventListener('click', () => {
      if (!this.isDrawerAllowed() || this.editMode) return;
      this.setDrawerOpen(!this.drawerOpen);
    });

    this.elTopActions.append(this.elEditBtn, this.elDrawerBtn);
    this.elWeatherLine = document.createElement('div');
    this.elWeatherLine.className = 'weather-line';
    this.elWeatherLine.hidden = true;
    this.elTopRight.append(this.elTopActions, this.elWeatherLine);

    this.elTopBar.append(this.elTopLeft, this.elTopRight);

    this.elConflictBanner = document.createElement('div');
    this.elConflictBanner.className = 'conflict-banner';
    this.elConflictBanner.setAttribute('role', 'status');

    this.elDrawer = document.createElement('aside');
    this.elDrawer.id = 'home3d-status-drawer';
    this.elDrawer.className = 'drawer';
    this.elDrawer.setAttribute('aria-label', '此刻在家状态面板');

    this.elDock = document.createElement('nav');
    this.elDock.className = 'dock';
    this.elDock.setAttribute('aria-label', '房间与视角切换');

    this.elTooltip = document.createElement('div');
    this.elTooltip.className = 'arch-tooltip';
    this.elTooltip.setAttribute('role', 'tooltip');

    // Stable Device Action Popover (native popover="manual" when supported)
    this.elPopover = document.createElement('div');
    this.elPopover.className = 'device-popover';
    this.elPopover.setAttribute('role', 'dialog');
    this.elPopover.setAttribute('aria-label', '设备状态与操作');
    this.elPopover.tabIndex = -1;
    if (SUPPORTS_NATIVE_POPOVER) {
      this.elPopover.setAttribute('popover', 'manual');
    }

    const popHead = document.createElement('div');
    popHead.className = 'pop-head';
    this.popDot = document.createElement('span');
    this.popDot.className = 'tt-dot';
    this.popTitle = document.createElement('h2');
    this.popTitle.className = 'pop-title';
    this.popCloseBtn = document.createElement('button');
    this.popCloseBtn.type = 'button';
    this.popCloseBtn.className = 'pop-close';
    this.popCloseBtn.setAttribute('aria-label', '关闭浮卡');
    this.popCloseBtn.textContent = '×';
    this.popCloseBtn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      this.setPopover(null);
      this.callbacks.onPopoverClose?.();
    });
    popHead.append(this.popDot, this.popTitle, this.popCloseBtn);

    this.popMeta = document.createElement('div');
    this.popMeta.className = 'pop-meta';
    this.popSubtitle = document.createElement('span');
    this.popBadge = document.createElement('span');
    this.popBadge.className = 'tt-badge';
    this.popMeta.append(this.popSubtitle, this.popBadge);

    this.popNote = document.createElement('div');
    this.popNote.className = 'pop-note';
    this.popNote.hidden = true;

    this.popActions = document.createElement('div');
    this.popActions.className = 'pop-actions';
    this.popPrimaryBtn = document.createElement('button');
    this.popPrimaryBtn.type = 'button';
    this.popPrimaryBtn.className = 'pop-btn';
    this.popPrimaryBtn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      if (this.isReadOnly() || !this.currentPopoverId) return;
      this.callbacks.onPopoverPrimaryAction?.(this.currentPopoverId);
    });
    this.popInfoBtn = document.createElement('button');
    this.popInfoBtn.type = 'button';
    this.popInfoBtn.className = 'pop-btn';
    this.popInfoBtn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      if (this.isReadOnly() || !this.currentPopoverId) return;
      const id = this.currentPopoverId;
      this.setPopover(null);
      this.callbacks.onPopoverMoreInfo?.(id);
    });
    this.popActions.append(this.popPrimaryBtn, this.popInfoBtn);

    this.elPopover.append(popHead, this.popMeta, this.popNote, this.popActions);

    // Native <dialog> Confirmation Modal (Modern Web Guidance `dialog` + `light-dismiss-a-dialog`)
    this.elConfirmDialog = document.createElement('dialog');
    this.elConfirmDialog.className = 'confirm-dialog';
    this.elConfirmDialog.setAttribute('closedby', 'any');
    this.elConfirmDialog.setAttribute('aria-labelledby', 'home3d-confirm-title');
    this.elConfirmDialog.setAttribute('aria-describedby', 'home3d-confirm-msg');
    this.elConfirmDialog.innerHTML = `
      <form method="dialog">
        <h1 class="confirm-title" id="home3d-confirm-title"></h1>
        <p class="confirm-msg" id="home3d-confirm-msg"></p>
        <div class="confirm-actions">
          <button type="submit" value="cancel" class="confirm-btn" data-confirm-cancel autofocus>取消</button>
          <button type="submit" value="confirm" class="confirm-btn primary" data-confirm-ok>确认</button>
        </div>
      </form>
    `;

    // Safari fallback for `closedby="any"` (per `dialog` & `light-dismiss-a-dialog` guides)
    if (typeof HTMLDialogElement !== 'undefined' && !('closedBy' in HTMLDialogElement.prototype)) {
      let pressedOutside = false;
      const isOutside = (e: PointerEvent): boolean => {
        const r = this.elConfirmDialog.getBoundingClientRect();
        return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
      };
      this.elConfirmDialog.addEventListener('pointerdown', (e) => {
        pressedOutside = isOutside(e);
      });
      this.elConfirmDialog.addEventListener('pointerup', (e) => {
        if (pressedOutside && isOutside(e)) {
          this.elConfirmDialog.close('cancel');
        }
        pressedOutside = false;
      });
    }

    this.elConfirmDialog.addEventListener('close', () => {
      const rv = this.elConfirmDialog.returnValue;
      // MANDATORY per dialog guide: reset returnValue so stale values never leak on Esc!
      this.elConfirmDialog.returnValue = '';
      const resolver = this.pendingConfirmResolve;
      this.pendingConfirmResolve = null;
      resolver?.(rv === 'confirm');
    });

    this.elToast = document.createElement('div');
    this.elToast.className = 'toast';
    this.elToast.setAttribute('role', 'status');
    this.elToast.setAttribute('aria-live', 'polite');

    this.root.append(
      this.elRain,
      this.elTopBar,
      this.elConflictBanner,
      this.elDrawer,
      this.elDock,
      this.elTooltip,
      this.elPopover,
      this.elConfirmDialog,
      this.elToast,
    );
  }

  private isReadOnly(): boolean {
    return Boolean(this.config?.readonly);
  }

  private isDrawerAllowed(): boolean {
    return this.config?.show_drawer !== false;
  }

  private setDrawerOpen(open: boolean): void {
    const next = this.isDrawerAllowed() && !this.editMode ? open : false;
    if (this.drawerOpen === next) return;
    this.drawerOpen = next;
    this.elDrawer.classList.toggle('open', next);
    this.elDrawerBtn.classList.toggle('active', next);
    this.elDrawerBtn.setAttribute('aria-expanded', String(next));
    this.elDrawerChevron.textContent = next ? '×' : '›';
    // Close floating popover when drawer opens/closes so coordinates never drift out of sync
    if (this.popoverOpen) {
      this.setPopover(null);
      this.callbacks.onPopoverClose?.();
    }
    this.callbacks.onDrawerToggle?.(next);
    if (next) {
      this.patchDrawerStates();
    }
  }

  /** Opens a Modern Web Guidance native modal `<dialog>` for high-risk confirmations. */
  confirmAction(opts: ConfirmDialogOptions): Promise<boolean> {
    if (this.pendingConfirmResolve) {
      this.pendingConfirmResolve(false);
      this.pendingConfirmResolve = null;
    }
    const titleEl = this.elConfirmDialog.querySelector<HTMLElement>('#home3d-confirm-title');
    const msgEl = this.elConfirmDialog.querySelector<HTMLElement>('#home3d-confirm-msg');
    const cancelBtn = this.elConfirmDialog.querySelector<HTMLButtonElement>('[data-confirm-cancel]');
    const okBtn = this.elConfirmDialog.querySelector<HTMLButtonElement>('[data-confirm-ok]');

    if (titleEl) titleEl.textContent = opts.title;
    if (msgEl) msgEl.textContent = opts.message;
    if (cancelBtn) cancelBtn.textContent = opts.cancelLabel ?? '取消';
    if (okBtn) {
      okBtn.textContent = opts.confirmLabel;
      okBtn.className = `confirm-btn ${opts.danger ? 'danger' : 'primary'}`;
    }

    return new Promise<boolean>((resolve) => {
      this.pendingConfirmResolve = resolve;
      if (this.elConfirmDialog.open) {
        this.elConfirmDialog.close('cancel');
      }
      this.elConfirmDialog.showModal();
      // Place initial focus on the SAFE cancel action per `dialog` guide
      cancelBtn?.focus();
    });
  }

  setConfig(config: Home3DCardConfig): void {
    this.config = config;
    if (!this.isDrawerAllowed()) {
      this.setDrawerOpen(false);
    }
    this.rebuildDrawerSkeleton();
    this.renderDock();
    this.patchTopLeft();
    this.patchTopRight();
    this.patchDrawerStates();
    this.updateRainOverlay();
  }

  setHass(hass: HomeAssistant | undefined): void {
    this.hass = hass;
    this.patchTopLeft();
    this.patchTopRight();
    this.updateRainOverlay();
    if (this.drawerOpen) {
      this.patchDrawerStates();
    }
  }

  setBusyEntities(busy: Set<string>): void {
    this.busyEntities = busy;
    if (this.drawerOpen) {
      this.patchDrawerStates();
    }
  }

  setSnapshotStale(stale: boolean): void {
    if (this.snapshotStale === stale) return;
    this.snapshotStale = stale;
    this.patchTopRight();
  }

  setDraftConflict(
    message: string | null,
    onRestore?: () => void,
    onDiscard?: () => void,
  ): void {
    if (!message) {
      this.elConflictBanner.classList.remove('show');
      this.elConflictBanner.innerHTML = '';
      return;
    }
    this.elConflictBanner.innerHTML = `
      <span>${esc(message)}</span>
      <div class="conflict-banner-actions">
        <button type="button" class="ed-btn" data-conflict-discard>忽略旧草稿</button>
        <button type="button" class="ed-btn primary" data-conflict-restore>恢复本机草稿</button>
      </div>
    `;
    this.elConflictBanner.classList.add('show');
    this.elConflictBanner.querySelector('[data-conflict-restore]')?.addEventListener('click', () => {
      this.setDraftConflict(null);
      onRestore?.();
    });
    this.elConflictBanner.querySelector('[data-conflict-discard]')?.addEventListener('click', () => {
      this.setDraftConflict(null);
      onDiscard?.();
    });
  }

  setAtmosphere(atmo: AtmosphereState): void {
    this.lastAtmo = atmo;
    const isNight = atmo.nightFactor >= 0.48;
    this.root.classList.toggle('night', isNight);
    const readout = this.elDock.querySelector<HTMLElement>('[data-time-readout]');
    const slider = this.elDock.querySelector<HTMLInputElement>('[data-time-slider]');
    if (readout) {
      readout.textContent = this.formatClockLabel(atmo);
    }
    if (slider && document.activeElement !== slider) {
      slider.value = String(Math.round(atmo.hour * 2) / 2);
    }
    const liveClock = this.elDock.querySelector<HTMLElement>('[data-live-clock]');
    if (liveClock) {
      liveClock.textContent = this.formatClockLabel(atmo);
      liveClock.title = this.formatSolarTooltip(atmo);
    }
  }

  private getSolarIcon(atmo: AtmosphereState | null): string {
    if (this.isRainActive()) return '🌧';
    if (!atmo) return '☀';
    if (atmo.nightFactor >= 0.55) return '🌙';
    if (atmo.nightFactor > 0.08) return '🌅';
    return '☀';
  }

  private formatClockLabel(atmo: AtmosphereState | null): string {
    if (!atmo) return `☀ ${fmtHour(new Date().getHours() + new Date().getMinutes() / 60)}`;
    if (atmo.mode === 'fixed_day') return '☀ 固定日间';
    if (atmo.mode === 'fixed_night') return '🌙 固定夜间';
    if (atmo.mode === 'simulated') return `模拟 ${fmtHour(atmo.hour)}`;
    return `${this.getSolarIcon(atmo)} ${fmtHour(atmo.hour)}`;
  }

  private formatSolarTooltip(atmo: AtmosphereState | null): string {
    if (!atmo) return '实时日照';
    if (atmo.mode === 'fixed_day') return '已配置固定日间主题';
    if (atmo.mode === 'fixed_night') return '已配置固定夜间主题';
    if (atmo.mode === 'simulated') return `模拟光照时间 ${fmtHour(atmo.hour)}`;
    const src = atmo.source === 'ha_sun' ? 'HA 实时太阳位置' : '本地实时时间';
    return `${src} · 高度角 ${atmo.elevationDeg.toFixed(1)}° · 方位角 ${Math.round(atmo.azimuthDeg)}°`;
  }

  setViewMode(mode: ViewMode): void {
    if (this.viewMode === mode) return;
    this.viewMode = mode;
    this.renderDock();
  }

  setActiveRoom(roomId: string | null): void {
    this.activeRoomId = roomId;
    this.patchTopLeft();
    this.patchDockActiveRoom();
  }

  setEditMode(enabled: boolean): void {
    this.editMode = this.isReadOnly() ? false : enabled;
    this.elTopLeft.style.display = this.editMode ? 'none' : '';
    if (this.editMode) {
      this.setDrawerOpen(false);
      this.setTooltip(null);
      this.setPopover(null);
    }
    this.patchTopRight();
  }

  setHasDraft(hasDraft: boolean): void {
    this.hasDraft = hasDraft;
    this.patchTopRight();
  }

  toggleRain(): void {
    const currentlyRaining = this.isRainActive();
    this.rainOverride = !currentlyRaining;
    this.updateRainOverlay();
    this.renderDock();
  }

  setTooltip(payload: TooltipPayload | null): void {
    if (!payload || this.editMode || this.popoverOpen) {
      this.elTooltip.classList.remove('visible');
      return;
    }

    const tone = payload.badgeTone ?? 'muted';
    const showBadge = Boolean(payload.badge && payload.badge !== payload.title);
    const html = `
      <div class="tt-head">
        <span class="tt-dot ${esc(tone)}"></span>
        <span class="tt-title">${esc(payload.title)}</span>
        ${showBadge ? `<span class="tt-badge ${esc(tone)}">${esc(payload.badge!)}</span>` : ''}
      </div>
      ${payload.note ? `<div class="tt-note">${esc(payload.note)}</div>` : ''}
      ${payload.hint ? `<div class="tt-hint">${esc(payload.hint)}</div>` : ''}
      <span class="tt-stem"></span>
    `;

    if (html !== this.lastTooltipHtml) {
      this.elTooltip.innerHTML = html;
      this.lastTooltipHtml = html;
    }

    this.elTooltip.classList.add('visible');

    const rootW = this.root.clientWidth || 320;
    const rootH = this.root.clientHeight || 320;
    const ttW = this.elTooltip.offsetWidth || 160;
    const ttH = this.elTooltip.offsetHeight || 44;

    const pad = 12;
    const tx = Math.max(pad, Math.min(rootW - ttW - pad, payload.x - ttW / 2));
    let ty = payload.y - ttH - 22;
    const flippedBelow = ty < pad;
    if (flippedBelow) {
      ty = Math.min(rootH - ttH - pad, payload.y + 18);
    }
    this.elTooltip.classList.toggle('below', flippedBelow);
    this.elTooltip.style.transform = `translate3d(${Math.round(tx)}px, ${Math.round(ty)}px, 0)`;
  }

  /**
   * Opens or incrementally updates the Floating Glass Device Popover without destroying button nodes.
   */
  setPopover(payload: PopoverPayload | null): void {
    if (!payload || this.editMode) {
      const wasOpen = this.popoverOpen;
      this.popoverOpen = false;
      this.currentPopoverId = null;
      this.elPopover.classList.remove('open');
      if (SUPPORTS_NATIVE_POPOVER && this.elPopover.matches(':popover-open')) {
        try {
          this.elPopover.hidePopover();
        } catch {
          // Ignore if already hidden
        }
      }
      if (wasOpen && this.previouslyFocusedEl && this.previouslyFocusedEl.isConnected) {
        this.previouslyFocusedEl.focus({ preventScroll: true });
      }
      this.previouslyFocusedEl = null;
      return;
    }

    const openingFresh = !this.popoverOpen || this.currentPopoverId !== payload.id;
    if (!this.popoverOpen) {
      const active = (this.root.getRootNode() as ShadowRoot | Document).activeElement;
      this.previouslyFocusedEl = active instanceof HTMLElement ? active : null;
    }

    this.popoverOpen = true;
    this.currentPopoverId = payload.id;
    this.elTooltip.classList.remove('visible');

    const readOnly = this.isReadOnly();
    const tone = payload.stateTone ?? 'muted';
    this.popDot.className = `tt-dot ${tone}`;
    this.popTitle.textContent = payload.title;
    this.elPopover.setAttribute('aria-label', `${payload.title} 状态与操作`);

    const hasMeta = Boolean(payload.stateLabel || payload.subtitle);
    this.popMeta.hidden = !hasMeta;
    this.popSubtitle.textContent = payload.subtitle ?? '';
    this.popBadge.hidden = !payload.stateLabel;
    this.popBadge.className = `tt-badge ${tone}`;
    this.popBadge.textContent = payload.stateLabel ?? '';

    this.popNote.hidden = !payload.note;
    this.popNote.textContent = payload.note ?? '';

    const showPrimary = !readOnly && payload.category === 'device' && Boolean(payload.primaryActionLabel);
    const showInfo = !readOnly && payload.category === 'device' && Boolean(payload.showMoreInfo);
    this.popActions.hidden = !showPrimary && !showInfo;

    this.popPrimaryBtn.hidden = !showPrimary;
    if (showPrimary) {
      this.popPrimaryBtn.textContent = payload.primaryActionLabel!;
      this.popPrimaryBtn.className = `pop-btn ${payload.primaryActionActive ? 'primary' : ''}`;
      this.popPrimaryBtn.disabled = Boolean(payload.primaryDisabled || payload.primaryBusy);
      this.popPrimaryBtn.setAttribute('aria-busy', payload.primaryBusy ? 'true' : 'false');
    }

    this.popInfoBtn.hidden = !showInfo;
    if (showInfo) {
      this.popInfoBtn.textContent = showPrimary ? '详情' : '查看详情';
      this.popInfoBtn.className = `pop-btn ${!showPrimary ? 'primary' : ''}`;
    }

    if (SUPPORTS_NATIVE_POPOVER) {
      if (!this.elPopover.matches(':popover-open')) {
        try {
          this.elPopover.showPopover();
        } catch {
          // Fall back to class visibility
        }
      }
    }
    this.elPopover.classList.add('open');

    // Position inside safe viewport rect avoiding top HUD bar, bottom dock, and open drawer!
    const rootRect = this.root.getBoundingClientRect();
    const rootW = this.root.clientWidth || 320;
    const rootH = this.root.clientHeight || 320;
    const popW = this.elPopover.offsetWidth || 224;
    const popH = this.elPopover.offsetHeight || 110;

    const safeLeft = 14;
    const safeTop = 74;
    const safeBottom = Math.max(safeTop + popH, rootH - 80);
    const safeRight = this.drawerOpen && rootW >= 720 ? Math.max(safeLeft + popW, rootW - 350) : rootW - 14;

    const txLocal = Math.max(safeLeft, Math.min(safeRight - popW, payload.x - popW / 2));
    let tyLocal = payload.y - popH - 18;
    if (tyLocal < safeTop) {
      tyLocal = Math.min(safeBottom - popH, payload.y + 18);
    }
    tyLocal = Math.max(safeTop, Math.min(safeBottom - popH, tyLocal));

    // When promoted to native top-layer (`position: fixed`), offset by host rootRect in viewport space
    const useViewportCoords = SUPPORTS_NATIVE_POPOVER && this.elPopover.matches(':popover-open');
    const tx = useViewportCoords ? rootRect.left + txLocal : txLocal;
    const ty = useViewportCoords ? rootRect.top + tyLocal : tyLocal;
    this.elPopover.style.transform = `translate3d(${Math.round(tx)}px, ${Math.round(ty)}px, 0)`;

    if (openingFresh) {
      this.elPopover.focus({ preventScroll: true });
    }
  }

  showToast(text: string): void {
    this.elToast.textContent = text;
    this.elToast.classList.add('show');
    if (this.toastTimer !== null) clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => {
      this.elToast.classList.remove('show');
    }, 2600);
  }

  private isRainActive(): boolean {
    if (this.rainOverride !== null) return this.rainOverride;
    const w = this.config?.weather_entity
      ? this.hass?.states?.[this.config.weather_entity]
      : undefined;
    if (!isEntityAvailable(w)) return false;
    return w.state === 'rainy' || w.state === 'pouring' || w.state === 'lightning';
  }

  private updateRainOverlay(): void {
    this.elRain.classList.toggle('active', this.isRainActive());
  }

  private patchTopLeft(): void {
    if (!this.config) return;
    const activeRoom: RoomConfig | undefined = this.activeRoomId
      ? this.config.rooms.find((r) => r.id === this.activeRoomId)
      : undefined;

    const title = activeRoom ? activeRoom.name : this.config.title;
    let subtitle = '';
    if (activeRoom) {
      const parts: string[] = [];
      if (activeRoom.area_sqm) parts.push(`${activeRoom.area_sqm} ㎡`);
      const tEntity = activeRoom.temperature_entity
        ? this.hass?.states?.[activeRoom.temperature_entity]
        : undefined;
      const hEntity = activeRoom.humidity_entity
        ? this.hass?.states?.[activeRoom.humidity_entity]
        : undefined;
      const tVal = isEntityAvailable(tEntity) ? parseFiniteNumber(tEntity.state) : null;
      const hVal = isEntityAvailable(hEntity) ? parseFiniteNumber(hEntity.state) : null;
      if (tVal !== null) parts.push(formatTemperature(tVal, getEntityTempUnit(tEntity)));
      if (hVal !== null) parts.push(formatPercent(hVal));
      subtitle = parts.join(' · ');
    } else {
      const totalArea = this.config.rooms.reduce((acc, r) => acc + (r.area_sqm ?? 0), 0);
      subtitle =
        this.config.subtitle ??
        (totalArea > 0 ? `${this.config.rooms.length} 区域 · ${totalArea.toFixed(1)} ㎡` : '');
    }

    this.elTitleHeading.textContent = title;
    this.elSubtitle.textContent = subtitle;
    this.elSubtitle.hidden = !subtitle;

    const activeAlerts = this.collectAlerts();
    const sig = activeAlerts.map((a) => `${a.entity}|${a.severity}|${a.text}`).join(';;');
    if (sig !== this.lastAlertSignature) {
      this.lastAlertSignature = sig;
      this.elAlerts.innerHTML = '';
      const readOnly = this.isReadOnly();
      for (const a of activeAlerts) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `alert-pill ${a.severity ?? 'warn'}`;
        btn.disabled = readOnly;
        const dot = document.createElement('span');
        dot.className = 'alert-dot';
        dot.setAttribute('aria-hidden', 'true');
        const txt = document.createElement('span');
        txt.textContent = a.text;
        btn.append(dot, txt);
        if (!readOnly) {
          btn.addEventListener('click', () => this.callbacks.onDeviceMoreInfo(a.entity));
        }
        this.elAlerts.appendChild(btn);
      }
    }
  }

  private collectAlerts(): Array<{ entity: string; text: string; severity?: 'info' | 'warn' | 'alert' }> {
    const out: Array<{ entity: string; text: string; severity?: 'info' | 'warn' | 'alert' }> = [];
    if (!this.config || !this.hass) return out;
    const states = this.hass.states;

    for (const rule of this.config.alerts ?? []) {
      const res = evaluateAlertRule(rule, states);
      if (res.triggered) {
        out.push({ entity: rule.entity, text: res.text, severity: rule.severity });
      }
    }

    // P0-4: Surface critical door_sensor offline/unknown warning instead of silently hiding it!
    for (const dev of this.config.devices) {
      if (dev.kind !== 'door_sensor') continue;
      const entity = states[dev.entity];
      if (!isEntityAvailable(entity)) {
        out.push({
          entity: dev.entity,
          text: `${dev.name}离线或状态未知`,
          severity: 'warn',
        });
      }
    }

    return out;
  }

  private patchTopRight(): void {
    if (!this.config) return;
    const readOnly = this.isReadOnly();
    const allowDrawer = this.isDrawerAllowed() && !this.editMode;
    const states = this.hass?.states;

    const lights = this.config.devices.filter((d) =>
      ['donut_lamp', 'desk_lamp', 'monitor_bar', 'ambient_lamp', 'ceiling_light'].includes(d.kind),
    );
    const lightsOn = lights.filter((d) => describeDeviceState(d, states).isOn).length;

    const personEntity = this.config.person_entity ? states?.[this.config.person_entity] : undefined;
    const personState = isEntityAvailable(personEntity) ? personEntity.state : undefined;
    const personLabel =
      personState === 'home'
        ? '在家'
        : personState
          ? personState
          : readOnly
            ? '实时状态'
            : '实时';

    const statusText = this.snapshotStale
      ? '快照已过期'
      : lights.length > 0
        ? `${personLabel} · ${lightsOn}/${lights.length} 灯亮`
        : personLabel;

    this.elEditBtn.hidden = readOnly;
    if (!readOnly) {
      this.elEditBtn.classList.toggle('active', this.editMode);
      this.elEditBtn.textContent = this.editMode
        ? '完成微调'
        : this.hasDraft
          ? '微调布局 · 未同步'
          : '微调布局';
    }

    this.elDrawerBtn.hidden = !allowDrawer;
    if (allowDrawer) {
      this.elDrawerBtn.classList.toggle('active', this.drawerOpen);
      this.elDrawerBtn.setAttribute('aria-expanded', String(this.drawerOpen));
      this.elLiveDot.classList.toggle('stale', this.snapshotStale);
      this.elStatusText.textContent = statusText;
      this.elDrawerChevron.textContent = this.drawerOpen ? '×' : '›';
    }

    let weatherText = '';
    if (this.config.weather_entity) {
      const w = states?.[this.config.weather_entity];
      if (isEntityAvailable(w)) {
        const cond = WEATHER_LABELS[w.state] ?? w.state;
        const temp = parseFiniteNumber(w.attributes?.temperature);
        const unit = getEntityTempUnit(w);
        weatherText = temp !== null ? `${cond} ${temp.toFixed(1)}${unit}` : cond;
      }
    }
    if (this.config.lunar_entity) {
      const lunar = states?.[this.config.lunar_entity];
      if (isEntityAvailable(lunar)) {
        weatherText = weatherText ? `${weatherText} · ${lunar.state}` : lunar.state;
      }
    }
    this.elWeatherLine.hidden = !weatherText;
    this.elWeatherLine.textContent = weatherText;
  }

  /** Builds drawer structure ONCE per config change; `patchDrawerStates` updates text/switches in place! */
  private rebuildDrawerSkeleton(): void {
    this.drawerEnvCards.clear();
    this.drawerRemoteRows.clear();
    this.drawerDeviceRows.clear();
    this.drawerMachineRows.clear();
    this.drawerQuickBtns.clear();
    this.drawerTempCompareWrap = null;
    this.elDrawer.innerHTML = '';

    if (!this.config || !this.isDrawerAllowed()) return;
    const readOnly = this.isReadOnly();

    const head = document.createElement('div');
    head.className = 'drawer-head';
    const heading = document.createElement('h2');
    heading.className = 'drawer-title';
    heading.textContent = '此刻在家';
    if (readOnly) {
      const badge = document.createElement('span');
      badge.className = 'drawer-badge';
      badge.textContent = '只读展示';
      heading.appendChild(badge);
    }
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'icon-btn';
    closeBtn.setAttribute('aria-label', '关闭状态抽屉');
    closeBtn.textContent = '×';
    closeBtn.addEventListener('click', () => this.setDrawerOpen(false));
    head.append(heading, closeBtn);

    const body = document.createElement('div');
    body.className = 'drawer-body';

    // Indoor climate cards
    const climateRooms = this.config.rooms
      .filter((r) => r.temperature_entity || r.humidity_entity)
      .slice(0, 2);
    if (climateRooms.length > 0) {
      const envGrid = document.createElement('div');
      envGrid.className = 'env-grid';
      for (const r of climateRooms) {
        const card = document.createElement('div');
        card.className = 'env-card';
        const label = document.createElement('div');
        label.className = 'env-label';
        label.innerHTML = `<span aria-hidden="true">●</span><span>${esc(r.name)}</span>`;
        const valEl = document.createElement('div');
        valEl.className = 'env-val';
        valEl.textContent = '—';
        const subEl = document.createElement('div');
        subEl.className = 'env-sub';
        subEl.textContent = '实时传感';
        card.append(label, valEl, subEl);
        envGrid.appendChild(card);
        this.drawerEnvCards.set(r.id, { valEl, subEl });
      }
      body.appendChild(envGrid);
    }

    // Indoor-vs-outdoor temp compare container (updated incrementally)
    this.drawerTempCompareWrap = document.createElement('div');
    this.drawerTempCompareWrap.hidden = true;
    body.appendChild(this.drawerTempCompareWrap);

    // Remote sections
    for (const sec of this.config.remote_sections ?? []) {
      const secWrap = document.createElement('section');
      const secTitle = document.createElement('h3');
      secTitle.className = 'sec-title';
      secTitle.textContent = sec.subtitle ? `${sec.title} · ${sec.subtitle}` : sec.title;
      const list = document.createElement('div');
      list.className = 'row-list';
      for (const item of sec.entities) {
        const wrap = document.createElement('div');
        wrap.className = 'status-row-wrap';
        const rowBtn = document.createElement('button');
        rowBtn.type = 'button';
        rowBtn.className = 'status-row-btn';
        rowBtn.disabled = readOnly;
        const left = document.createElement('div');
        left.className = 'row-left';
        const dotEl = document.createElement('span');
        dotEl.className = 'row-dot';
        const nameEl = document.createElement('span');
        nameEl.className = 'row-name';
        nameEl.textContent = item.label;
        left.append(dotEl, nameEl);
        const rightEl = document.createElement('div');
        rightEl.className = 'row-right';
        rowBtn.append(left, rightEl);
        if (!readOnly) {
          rowBtn.addEventListener('click', () => this.callbacks.onDeviceMoreInfo(item.entity));
        }
        wrap.appendChild(rowBtn);
        list.appendChild(wrap);
        this.drawerRemoteRows.set(`${sec.title}:${item.entity}`, { dotEl, rightEl });
      }
      secWrap.append(secTitle, list);
      body.appendChild(secWrap);
    }

    // Devices section (uses unified `resolveDeviceAction` + native `<input type="checkbox" switch>`!)
    const visibleDevices = this.config.devices.filter((d) => d.kind !== 'sensor');
    if (visibleDevices.length > 0) {
      const devWrap = document.createElement('section');
      const devTitle = document.createElement('h3');
      devTitle.className = 'sec-title';
      devTitle.textContent = '灯光与家电';
      const list = document.createElement('div');
      list.className = 'row-list';

      for (const d of visibleDevices) {
        const wrap = document.createElement('div');
        wrap.className = 'status-row-wrap';

        const rowBtn = document.createElement('button');
        rowBtn.type = 'button';
        rowBtn.className = 'status-row-btn';
        const left = document.createElement('div');
        left.className = 'row-left';
        const dotEl = document.createElement('span');
        dotEl.className = 'row-dot';
        const nameEl = document.createElement('span');
        nameEl.className = 'row-name';
        nameEl.textContent = d.name;
        left.append(dotEl, nameEl);

        const stateEl = document.createElement('span');
        stateEl.className = 'row-right';
        rowBtn.append(left, stateEl);

        rowBtn.addEventListener('click', () => {
          if (readOnly) {
            this.callbacks.onInspectDevice?.(d);
          } else {
            this.callbacks.onDeviceMoreInfo(d.entity);
          }
        });
        wrap.appendChild(rowBtn);

        let switchEl: HTMLInputElement | undefined;
        const domain = d.entity.split('.')[0];
        const canSwitch =
          !readOnly &&
          (d.tap_action === 'toggle' ||
            (d.tap_action === undefined && ['light', 'switch', 'fan', 'humidifier'].includes(domain)));

        if (canSwitch) {
          const swLabel = document.createElement('label');
          swLabel.className = 'switch-hit';
          const input = document.createElement('input');
          input.type = 'checkbox';
          input.setAttribute('switch', '');
          input.setAttribute('role', 'switch');
          input.setAttribute('aria-label', `切换 ${d.name}`);
          input.addEventListener('change', () => {
            // Keep switch reflecting real HA state until async callService/confirmation completes
            const current = describeDeviceState(d, this.hass?.states);
            input.checked = current.isOn;
            this.callbacks.onDeviceControl(d);
          });
          swLabel.appendChild(input);
          wrap.appendChild(swLabel);
          switchEl = input;
        }

        list.appendChild(wrap);
        this.drawerDeviceRows.set(d.id, { dotEl, stateEl, switchEl, rowBtn });
      }
      devWrap.append(devTitle, list);
      body.appendChild(devWrap);
    }

    // Machines section
    if ((this.config.machines?.length ?? 0) > 0) {
      const mWrap = document.createElement('section');
      const mTitle = document.createElement('h3');
      mTitle.className = 'sec-title';
      mTitle.textContent = '主机与设备';
      const list = document.createElement('div');
      list.className = 'row-list';

      this.config.machines!.forEach((m, idx) => {
        const wrap = document.createElement('div');
        wrap.className = 'status-row-wrap';
        const rowBtn = document.createElement('button');
        rowBtn.type = 'button';
        rowBtn.className = 'status-row-btn';
        rowBtn.disabled = readOnly;
        const left = document.createElement('div');
        left.className = 'row-left';
        const dotEl = document.createElement('span');
        dotEl.className = 'row-dot';
        const nameBox = document.createElement('div');
        const nameEl = document.createElement('div');
        nameEl.className = 'row-name';
        nameEl.textContent = m.name;
        nameBox.appendChild(nameEl);
        if (m.subtitle) {
          const sub = document.createElement('div');
          sub.className = 'row-sub';
          sub.textContent = m.subtitle;
          nameBox.appendChild(sub);
        }
        left.append(dotEl, nameBox);
        const rightEl = document.createElement('div');
        rightEl.className = 'row-right';
        rowBtn.append(left, rightEl);
        if (!readOnly) {
          rowBtn.addEventListener('click', () =>
            this.callbacks.onDeviceMoreInfo(m.switch_entity ?? m.state_entity),
          );
        }
        wrap.appendChild(rowBtn);
        list.appendChild(wrap);
        this.drawerMachineRows.set(String(idx), { dotEl, rightEl });
      });

      mWrap.append(mTitle, list);
      body.appendChild(mWrap);
    }

    // Quick actions
    if (!readOnly && (this.config.quick_actions?.length ?? 0) > 0) {
      const qWrap = document.createElement('section');
      const qTitle = document.createElement('h3');
      qTitle.className = 'sec-title';
      qTitle.textContent = '快捷指令';
      const chips = document.createElement('div');
      chips.className = 'chip-wrap';
      this.config.quick_actions!.forEach((q, idx) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'action-chip';
        btn.textContent = q.label;
        btn.addEventListener('click', () => this.callbacks.onRunQuickAction(idx));
        chips.appendChild(btn);
        this.drawerQuickBtns.set(idx, btn);
      });
      qWrap.append(qTitle, chips);
      body.appendChild(qWrap);
    }

    // Footer links
    const links = document.createElement('div');
    links.className = 'drawer-links';
    if (!readOnly) {
      const editLink = document.createElement('button');
      editLink.type = 'button';
      editLink.className = 'text-link';
      editLink.textContent = '摆放家具与设备';
      editLink.addEventListener('click', () => this.callbacks.onToggleEditMode());
      links.appendChild(editLink);
    }
    const resetLink = document.createElement('button');
    resetLink.type = 'button';
    resetLink.className = 'text-link';
    resetLink.textContent = '重置视角';
    resetLink.addEventListener('click', () => this.callbacks.onResetCamera());
    links.appendChild(resetLink);
    body.appendChild(links);

    this.elDrawer.append(head, body);
  }

  /** Patches ONLY live values/classes/switches in place so drawer scrolling & touch targets stay uninterrupted! */
  private patchDrawerStates(): void {
    if (!this.config || !this.isDrawerAllowed()) return;
    const states = this.hass?.states;

    for (const r of this.config.rooms) {
      const refs = this.drawerEnvCards.get(r.id);
      if (!refs) continue;
      const tEntity = r.temperature_entity ? states?.[r.temperature_entity] : undefined;
      const hEntity = r.humidity_entity ? states?.[r.humidity_entity] : undefined;
      const pmEntity = r.pm25_entity ? states?.[r.pm25_entity] : undefined;

      const tNum = isEntityAvailable(tEntity) ? parseFiniteNumber(tEntity.state) : null;
      const hNum = isEntityAvailable(hEntity) ? parseFiniteNumber(hEntity.state) : null;
      const pmNum = isEntityAvailable(pmEntity) ? parseFiniteNumber(pmEntity.state) : null;

      refs.valEl.textContent = formatTemperature(tNum, getEntityTempUnit(tEntity));
      const subs: string[] = [];
      if (hNum !== null) subs.push(`湿度 ${formatPercent(hNum)}`);
      if (pmNum !== null) subs.push(`PM2.5 ${Math.round(pmNum)}`);
      refs.subEl.textContent = subs.join(' · ') || '实时传感';
    }

    this.patchIndoorOutdoorCompare();

    for (const sec of this.config.remote_sections ?? []) {
      for (const item of sec.entities) {
        const refs = this.drawerRemoteRows.get(`${sec.title}:${item.entity}`);
        if (!refs) continue;
        const st = states?.[item.entity];
        if (!isEntityAvailable(st)) {
          refs.dotEl.className = 'row-dot warn';
          refs.rightEl.textContent = '离线';
          continue;
        }
        const num = parseFiniteNumber(st.state);
        const warn =
          item.warn_above !== undefined &&
          num !== null &&
          isAboveOrEqualThreshold(num, item.warn_above);
        refs.dotEl.className = `row-dot ${warn ? 'alert' : 'green'}`;
        const unit =
          item.unit ??
          (typeof st.attributes?.unit_of_measurement === 'string' ? st.attributes.unit_of_measurement : '');
        refs.rightEl.textContent = `${st.state}${unit ? ' ' + unit : ''}`;
      }
    }

    for (const d of this.config.devices) {
      const refs = this.drawerDeviceRows.get(d.id);
      if (!refs) continue;
      const summary = describeDeviceState(d, states);
      const action = resolveDeviceAction(d, states);
      const isBusy = this.busyEntities.has(d.entity);

      refs.dotEl.className = `row-dot ${summary.tone === 'muted' ? '' : summary.tone}`;
      refs.stateEl.textContent = isBusy ? '执行中…' : summary.label;

      if (refs.switchEl) {
        refs.switchEl.checked = summary.isOn;
        refs.switchEl.disabled = !summary.available || action.kind === 'disabled' || isBusy;
        refs.switchEl.setAttribute('aria-busy', isBusy ? 'true' : 'false');
      }
    }

    (this.config.machines ?? []).forEach((m, idx) => {
      const refs = this.drawerMachineRows.get(String(idx));
      if (!refs) return;
      const summary = describeMachineState(m, states);
      refs.dotEl.className = `row-dot ${summary.dotClass}`;
      refs.rightEl.textContent = summary.rightText;
    });

    (this.config.quick_actions ?? []).forEach((q, idx) => {
      const btn = this.drawerQuickBtns.get(idx);
      if (!btn) return;
      const targetEntity = typeof q.target?.entity_id === 'string' ? q.target.entity_id : q.service;
      const busy = this.busyEntities.has(targetEntity);
      btn.disabled = busy;
      btn.setAttribute('aria-busy', busy ? 'true' : 'false');
    });
  }

  private patchIndoorOutdoorCompare(): void {
    if (!this.drawerTempCompareWrap || !this.config || !this.hass || !this.config.weather_entity) {
      if (this.drawerTempCompareWrap) this.drawerTempCompareWrap.hidden = true;
      return;
    }
    const wEntity = this.hass.states[this.config.weather_entity];
    const outdoorRaw = isEntityAvailable(wEntity) ? parseFiniteNumber(wEntity.attributes?.temperature) : null;
    if (outdoorRaw === null) {
      this.drawerTempCompareWrap.hidden = true;
      return;
    }
    const outUnit = getEntityTempUnit(wEntity);
    const outdoorC = normalizeTempToCelsius(outdoorRaw, outUnit);

    const indoorCs: number[] = [];
    for (const r of this.config.rooms) {
      if (!r.temperature_entity) continue;
      const e = this.hass.states[r.temperature_entity];
      if (!isEntityAvailable(e)) continue;
      const val = parseFiniteNumber(e.state);
      if (val !== null) indoorCs.push(normalizeTempToCelsius(val, getEntityTempUnit(e)));
    }
    if (indoorCs.length === 0) {
      this.drawerTempCompareWrap.hidden = true;
      return;
    }

    const indoorC = indoorCs.reduce((a, b) => a + b, 0) / indoorCs.length;
    const diff = indoorC - outdoorC;
    const absDiff = Math.abs(diff);
    const deltaSentence =
      absDiff < 0.5
        ? '室内外温度接近'
        : diff > 0
          ? `屋里比外面暖 ${absDiff.toFixed(1)} °C`
          : `屋里比外面凉 ${absDiff.toFixed(1)} °C`;

    const scaleMin = Math.min(0, Math.floor(Math.min(indoorC, outdoorC) - 4));
    const scaleMax = Math.max(36, Math.ceil(Math.max(indoorC, outdoorC) + 4));
    const span = Math.max(1, scaleMax - scaleMin);
    const pctIn = Math.max(3, Math.min(97, ((indoorC - scaleMin) / span) * 100));
    const pctOut = Math.max(3, Math.min(97, ((outdoorC - scaleMin) / span) * 100));
    const leftPct = Math.min(pctIn, pctOut);
    const widthPct = Math.max(2, Math.abs(pctIn - pctOut));

    this.drawerTempCompareWrap.hidden = false;
    this.drawerTempCompareWrap.innerHTML = `
      <div class="temp-compare">
        <div class="temp-compare-head">
          <span>${esc(deltaSentence)}</span>
          <span class="temp-delta">${indoorC.toFixed(1)}° / ${outdoorC.toFixed(1)}°</span>
        </div>
        <div class="temp-bar-track">
          <div class="temp-bar-fill" style="left:${leftPct.toFixed(1)}%;width:${widthPct.toFixed(1)}%;"></div>
          <span class="temp-bar-dot out" style="left:${pctOut.toFixed(1)}%;" title="室外 ${outdoorC.toFixed(1)}°C"></span>
          <span class="temp-bar-dot in" style="left:${pctIn.toFixed(1)}%;" title="室内 ${indoorC.toFixed(1)}°C"></span>
        </div>
        <div class="temp-compare-foot">
          <span>室外 ${outdoorC.toFixed(1)}°C</span>
          <span>室内均值 ${indoorC.toFixed(1)}°C</span>
        </div>
      </div>
    `;
  }

  private patchDockActiveRoom(): void {
    this.elDock.querySelectorAll<HTMLButtonElement>('[role="tab"]').forEach((tab) => {
      const rid = tab.dataset.room || null;
      const selected = rid === this.activeRoomId;
      tab.classList.toggle('active', selected);
      tab.setAttribute('aria-selected', String(selected));
      tab.tabIndex = selected ? 0 : -1;
    });
  }

  private renderDock(): void {
    if (!this.config) return;
    const roomTabs = [
      `<button type="button" role="tab" aria-selected="${this.activeRoomId === null}" tabindex="${this.activeRoomId === null ? 0 : -1}" class="dock-tab ${this.activeRoomId === null ? 'active' : ''}" data-room="">全景</button>`,
      ...this.config.rooms.map((r) => {
        const sel = this.activeRoomId === r.id;
        return `<button type="button" role="tab" aria-selected="${sel}" tabindex="${sel ? 0 : -1}" class="dock-tab ${sel ? 'active' : ''}" data-room="${esc(r.id)}">${esc(r.name)}</button>`;
      }),
    ].join('');

    const curHour =
      this.lastAtmo?.hour ?? this.manualHour ?? new Date().getHours() + new Date().getMinutes() / 60;
    const rainActive = this.isRainActive();
    const showScrubber = Boolean(this.config.show_time_scrubber);

    const timeAndWeatherHtml = showScrubber
      ? `
        <div class="dock-sep" aria-hidden="true"></div>
        <div class="time-control">
          <input class="time-slider" data-time-slider type="range" min="0" max="23.5" step="0.5" value="${Math.round(curHour * 2) / 2}" aria-label="拖动预览日夜光照时间" />
          <button type="button" class="time-readout" data-time-readout title="点击恢复实时时间">${esc(this.formatClockLabel(this.lastAtmo))}</button>
        </div>
        <div class="dock-sep" aria-hidden="true"></div>
        <div class="dock-group">
          <button type="button" class="dock-tab ${rainActive ? 'active' : ''}" aria-pressed="${rainActive}" data-rain-toggle title="切换雨景氛围">${rainActive ? '雨景' : '晴空'}</button>
        </div>
      `
      : `
        <div class="dock-sep" aria-hidden="true"></div>
        <div class="live-clock" data-live-clock title="${esc(this.formatSolarTooltip(this.lastAtmo))}">
          ${esc(this.formatClockLabel(this.lastAtmo))}
        </div>
      `;

    this.elDock.innerHTML = `
      <div class="dock-group" role="tablist" aria-label="切换房间视角">${roomTabs}</div>
      <div class="dock-sep" aria-hidden="true"></div>
      <div class="dock-group" role="group" aria-label="2D 与 3D 视角">
        <button type="button" class="dock-tab ${this.viewMode === '2d' ? 'active' : ''}" aria-pressed="${this.viewMode === '2d'}" data-mode="2d">2D</button>
        <button type="button" class="dock-tab ${this.viewMode === '3d' ? 'active' : ''}" aria-pressed="${this.viewMode === '3d'}" data-mode="3d">3D</button>
        ${this.viewMode === '3d' ? `<button type="button" class="dock-tab" data-rotate-view aria-label="顺时针旋转视角 90 度" title="旋转 90° 查看另一侧墙面">↻</button>` : ''}
      </div>
      ${timeAndWeatherHtml}
    `;

    const tabButtons = Array.from(this.elDock.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
    tabButtons.forEach((btn, idx) => {
      btn.addEventListener('click', () => {
        const rid = btn.dataset.room || null;
        this.callbacks.onSelectRoom(rid);
      });
      btn.addEventListener('keydown', (ev) => {
        if (ev.key === 'ArrowRight' || ev.key === 'ArrowLeft') {
          ev.preventDefault();
          const nextIdx = (idx + (ev.key === 'ArrowRight' ? 1 : -1) + tabButtons.length) % tabButtons.length;
          tabButtons[nextIdx].focus();
          const rid = tabButtons[nextIdx].dataset.room || null;
          this.callbacks.onSelectRoom(rid);
        }
      });
    });

    this.elDock.querySelectorAll<HTMLButtonElement>('[data-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const m = btn.dataset.mode as ViewMode;
        if (m) this.callbacks.onToggleViewMode(m);
      });
    });

    this.elDock.querySelector('[data-rotate-view]')?.addEventListener('click', () => {
      this.callbacks.onRotateView();
    });

    const slider = this.elDock.querySelector<HTMLInputElement>('[data-time-slider]');
    slider?.addEventListener('input', () => {
      const h = Number(slider.value);
      this.manualHour = h;
      this.callbacks.onScrubHour(h);
    });

    this.elDock.querySelector('[data-time-readout]')?.addEventListener('click', () => {
      this.manualHour = null;
      this.callbacks.onScrubHour(null);
      this.showToast('已恢复实时光照');
    });

    this.elDock.querySelector('[data-rain-toggle]')?.addEventListener('click', () => {
      this.callbacks.onToggleRain();
    });
  }

  dispose(): void {
    if (this.toastTimer !== null) {
      clearTimeout(this.toastTimer);
      this.toastTimer = null;
    }
    if (this.pendingConfirmResolve) {
      this.pendingConfirmResolve(false);
      this.pendingConfirmResolve = null;
    }
    if (this.elConfirmDialog.open) {
      this.elConfirmDialog.close('cancel');
    }
    this.elRain.remove();
    this.elTopBar.remove();
    this.elConflictBanner.remove();
    this.elDrawer.remove();
    this.elDock.remove();
    this.elTooltip.remove();
    this.elPopover.remove();
    this.elConfirmDialog.remove();
    this.elToast.remove();
  }
}
