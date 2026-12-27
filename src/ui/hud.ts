import type {
  DeviceConfig,
  Home3DCardConfig,
  HomeAssistant,
  RoomConfig,
} from '../types';
import type { AtmosphereState } from '../scene/lighting';
import type { InteractiveRef, ViewMode } from '../scene/engine';
import {
  MuseumViewerEngine,
  type MuseumDeviceVisualState,
  type MuseumSpecimen,
} from '../scene/museum-viewer';
import {
  formatUniqueSubtitle,
  MUSEUM_CANONICAL_CATEGORIES,
} from '../state/copy-dedupe';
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
  interactive?: boolean;
  x: number;
  y: number;
}

export interface PopoverPayload {
  id: string;
  category: 'device' | 'furniture' | 'sprite' | 'door_poster';
  title: string;
  stateLabel?: string;
  stateTone?: StatusTone;
  subtitle?: string;
  note?: string;
  url?: string;
  canSwitch?: boolean;
  switchChecked?: boolean;
  switchDisabled?: boolean;
  primaryActionLabel?: string;
  primaryDisabled?: boolean;
  primaryBusy?: boolean;
  showMoreInfo?: boolean;
  canInspect3D?: boolean;
  x: number;
  y: number;
}

export type MuseumOpenMode = 'single' | 'catalog';

export interface MuseumDeviceLiveState {
  isOn: boolean;
  available: boolean;
  stateLabel?: string;
  stateTone?: StatusTone;
  canSwitch: boolean;
  switchDisabled: boolean;
  busy: boolean;
  showMoreInfo: boolean;
  room?: string;
  visual?: MuseumDeviceVisualState;
}

export interface SpeechBubblePayload {
  id: string;
  speaker: string;
  text: string;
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
  onRainOverrideChange?: (override: boolean | null) => void;
  onToggleEditMode: () => void;
  onOpenMuseum?: () => void;
  onMuseumClose?: () => void;
  onGetMuseumDeviceState?: (deviceId: string) => MuseumDeviceLiveState | null;
  onMuseumDeviceControl?: (deviceId: string) => void;
  onMuseumDeviceMoreInfo?: (deviceId: string) => void;
  onToggleHeatmap?: (enabled: boolean) => void;
  onSelectPreset?: (presetId: string) => void;
  onToggleSandbox?: (enabled: boolean) => void;
  onDrawerToggle?: (open: boolean) => void;
  onResetCamera: () => void;
  onDeviceControl: (device: DeviceConfig) => void;
  onDeviceMoreInfo: (entityId: string) => void;
  onInspectDevice?: (device: DeviceConfig) => void;
  onPopoverPrimaryAction?: (id: string) => void;
  onPopoverMoreInfo?: (id: string) => void;
  onPopoverInspect3D?: () => void;
  onLocateInRoom?: (ref: InteractiveRef) => void;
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

function isSafeHref(raw: string | undefined | null): boolean {
  if (!raw) return false;
  const trimmed = raw.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return true;
  if (trimmed.startsWith('./') || trimmed.startsWith('../')) return true;
  try {
    const base = typeof window !== 'undefined' ? window.location.href : 'https://example.invalid/';
    const u = new URL(trimmed, base);
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

function isCoarsePointer(): boolean {
  return (
    typeof window !== 'undefined' &&
    Boolean(window.matchMedia?.('(pointer: coarse)').matches)
  );
}

function installBackdropDismiss(dialog: HTMLDialogElement, onDismiss: () => void): void {
  let pressedOutside = false;
  const isOutside = (e: PointerEvent): boolean => {
    const r = dialog.getBoundingClientRect();
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
  };
  dialog.addEventListener('pointerdown', (e) => {
    pressedOutside = e.target === dialog && isOutside(e);
  });
  dialog.addEventListener('pointerup', (e) => {
    if (pressedOutside && isOutside(e)) {
      onDismiss();
    }
    pressedOutside = false;
  });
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
  private haEmbedded = false;
  private cameraMoved = false;
  private viewMode: ViewMode = '3d';
  private drawerOpen = false;
  private editMode = false;
  private heatmapEnabled = false;
  private sandboxMode = false;
  private manualHour: number | null = null;
  private rainOverride: boolean | null = null;
  private hasDraft = false;
  private snapshotStale = false;
  private tooltipVisible = false;
  private lastAtmo: AtmosphereState | null = null;

  private readonly elRain: HTMLElement;
  private readonly elTopBar: HTMLElement;
  private readonly elTopLeft: HTMLElement;
  private readonly elTitleBlock: HTMLElement;
  private readonly elTitleHeading: HTMLElement;
  private readonly elSubtitle: HTMLElement;
  private readonly elAlerts: HTMLElement;
  private readonly elTopRight: HTMLElement;
  private readonly elTopActions: HTMLElement;
  private readonly elSimPill: HTMLButtonElement;
  private readonly elMuseumBtn: HTMLButtonElement;
  private readonly elEditBtn: HTMLButtonElement;
  private readonly elSandboxBtn: HTMLButtonElement;
  private readonly elDrawerBtn: HTMLButtonElement;
  private readonly elLiveDot: HTMLElement;
  private readonly elStatusText: HTMLElement;
  private readonly elDrawerChevron: HTMLElement;
  private readonly elConflictBanner: HTMLElement;
  private readonly elDrawer: HTMLElement;
  private readonly elNowPlaying: HTMLButtonElement;
  private readonly elNpArt: HTMLImageElement;
  private readonly elNpTitle: HTMLElement;
  private readonly elNpArtist: HTMLElement;
  private nowPlayingDevice: DeviceConfig | null = null;
  private readonly elResetOverviewBtn: HTMLButtonElement;
  private readonly elDock: HTMLElement;
  private readonly elTooltip: HTMLElement;
  private readonly elSpeechBubble: HTMLElement;
  private speechBubbleTimer: number | null = null;
  private readonly elPopover: HTMLElement;
  private readonly elShortcutsModal: HTMLDialogElement;
  private readonly elMuseumModal: HTMLDialogElement;
  private readonly elConfirmDialog: HTMLDialogElement;
  private readonly elToast: HTMLElement;
  private shortcutsHelpOpen = false;

  // Lazy-loaded 3D Museum Postcard state & DOM refs
  private museumOpen = false;
  private museumMode: MuseumOpenMode = 'catalog';
  private museumEngine: MuseumViewerEngine | null = null;
  private museumAllSpecimens: MuseumSpecimen[] = [];
  private museumFilteredSpecimens: MuseumSpecimen[] = [];
  private museumActiveCategory = '全部';
  private museumActiveIndex = 0;
  private museumPreviouslyFocusedEl: HTMLElement | null = null;
  private readonly elMuseumHeader: HTMLElement;
  private readonly elMuseumCatTabs: HTMLElement;
  private readonly elMuseumStage: HTMLElement;
  private readonly elMuseumStageHint: HTMLElement;
  private readonly elMuseumSpinBtn: HTMLButtonElement;
  private readonly elMuseumResetBtn: HTMLButtonElement;
  private readonly elMuseumStageCloseBtn: HTMLButtonElement;
  private readonly elMuseumBody: HTMLElement;
  private readonly elMuseumTitle: HTMLElement;
  private readonly elMuseumStateText: HTMLElement;
  private readonly elMuseumSwitchWrap: HTMLElement;
  private readonly elMuseumSwitchInput: HTMLInputElement;
  private readonly elMuseumMeta: HTMLElement;
  private readonly elMuseumComment: HTMLElement;
  private readonly elMuseumFeedback: HTMLElement;
  private readonly elMuseumLinks: HTMLElement;
  private readonly elMuseumInfoBtn: HTMLButtonElement;
  private readonly elMuseumLocateBtn: HTMLButtonElement;
  private readonly elMuseumLink: HTMLAnchorElement;
  private readonly elMuseumFooter: HTMLElement;
  private readonly elMuseumPrevBtn: HTMLButtonElement;
  private readonly elMuseumNextBtn: HTMLButtonElement;
  private readonly elMuseumCounter: HTMLElement;
  private readonly elMuseumLiveAnnounce: HTMLElement;
  private readonly museumCatBtns = new Map<string, HTMLButtonElement>();
  private tooltipHovered = false;
  private tooltipHideTimer: number | null = null;
  private readonly scrollFadeCleanup: Array<() => void> = [];

  // Unified State 2 Card DOM nodes (pixel-identical continuation of State 1 hover card!)
  private readonly popDot: HTMLElement;
  private readonly popTitle: HTMLElement;
  private readonly popStateText: HTMLElement;
  private readonly popSwitchWrap: HTMLElement;
  private readonly popSwitchInput: HTMLInputElement;
  private readonly popCloseBtn: HTMLButtonElement;
  private readonly popSubtitle: HTMLElement;
  private readonly popNote: HTMLElement;
  private readonly popLinks: HTMLElement;
  private readonly popFooterLeft: HTMLElement;
  private readonly popActionLink: HTMLButtonElement;
  private readonly popInfoLink: HTMLButtonElement;
  private readonly popInspectLink: HTMLButtonElement;
  private readonly popExtLink: HTMLAnchorElement;
  private readonly popStem: HTMLElement;
  private currentPopoverId: string | null = null;
  private currentPopoverChecked = false;
  private popoverOpen = false;
  private previouslyFocusedEl: HTMLElement | null = null;
  private drawerHeatmapBtn: HTMLButtonElement | null = null;
  private drawerEditLink: HTMLButtonElement | null = null;

  // Incremental drawer node caches (keyed so scrolling & touch targets stay intact across hass ticks!)
  private readonly drawerEnvCards = new Map<
    string,
    { valEl: HTMLElement; subEl: HTMLElement }
  >();
  private drawerOutdoorWrap: HTMLElement | null = null;
  private readonly drawerRemoteSummaries = new Map<string, HTMLElement>();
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
  private ignoredConfirmCloses = 0;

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
    this.elTitleBlock = document.createElement('div');
    this.elTitleBlock.className = 'title-block';
    this.elTitleHeading = document.createElement('h1');
    this.elTitleHeading.className = 'title';
    this.elSubtitle = document.createElement('p');
    this.elSubtitle.className = 'subtitle';
    this.elTitleBlock.append(this.elTitleHeading, this.elSubtitle);

    this.elAlerts = document.createElement('div');
    this.elAlerts.className = 'alerts';
    this.elTopLeft.append(this.elTitleBlock);

    // Top Right Controls (minimal, truthful, persistent simulated & unsynced state badges)
    this.elTopRight = document.createElement('div');
    this.elTopRight.className = 'hud-top-right';
    this.elTopActions = document.createElement('div');
    this.elTopActions.className = 'top-actions';

    this.elSimPill = document.createElement('button');
    this.elSimPill.type = 'button';
    this.elSimPill.className = 'top-nav-btn top-nav-sim';
    this.elSimPill.dataset.simPill = 'true';
    this.elSimPill.hidden = true;
    this.elSimPill.title = '点击退出模拟并恢复实时光照';
    this.elSimPill.addEventListener('click', () => {
      this.manualHour = null;
      this.rainOverride = null;
      this.callbacks.onScrubHour(null);
      this.callbacks.onRainOverrideChange?.(null);
      this.updateRainOverlay();
      this.renderDock();
      this.patchTopRight();
      this.showToast('已恢复实时光照与天气');
    });

    this.elMuseumBtn = document.createElement('button');
    this.elMuseumBtn.type = 'button';
    this.elMuseumBtn.className = 'top-nav-btn top-nav-museum';
    this.elMuseumBtn.dataset.btnMuseum = 'true';
    this.elMuseumBtn.textContent = '博物志';
    this.elMuseumBtn.title = '打开 3D 博物志品鉴馆';
    this.elMuseumBtn.addEventListener('click', () => {
      if (this.editMode) return;
      this.callbacks.onOpenMuseum?.();
    });

    this.elEditBtn = document.createElement('button');
    this.elEditBtn.type = 'button';
    this.elEditBtn.className = 'top-nav-btn';
    this.elEditBtn.dataset.btnEdit = 'true';
    this.elEditBtn.hidden = true;
    this.elEditBtn.addEventListener('click', () => {
      if (this.isReadOnly()) return;
      this.callbacks.onToggleEditMode();
    });

    this.elSandboxBtn = document.createElement('button');
    this.elSandboxBtn.type = 'button';
    this.elSandboxBtn.className = 'top-nav-btn';
    this.elSandboxBtn.dataset.btnSandbox = 'true';
    this.elSandboxBtn.setAttribute('aria-pressed', 'false');
    this.elSandboxBtn.hidden = true;
    this.elSandboxBtn.textContent = '试玩灯光';
    this.elSandboxBtn.addEventListener('click', () => {
      if (!this.isReadOnly() || !this.isSandboxAllowed()) return;
      this.callbacks.onToggleSandbox?.(!this.sandboxMode);
    });

    this.elDrawerBtn = document.createElement('button');
    this.elDrawerBtn.type = 'button';
    this.elDrawerBtn.className = 'top-nav-btn top-nav-status';
    this.elDrawerBtn.dataset.btnDrawer = 'true';
    this.elDrawerBtn.setAttribute('aria-expanded', 'false');
    this.elDrawerBtn.setAttribute('aria-controls', 'home3d-status-drawer');
    this.elLiveDot = document.createElement('span');
    this.elLiveDot.className = 'live-dot';
    this.elLiveDot.hidden = true;
    this.elStatusText = document.createElement('span');
    this.elDrawerChevron = document.createElement('span');
    this.elDrawerChevron.className = 'top-nav-chevron';
    this.elDrawerChevron.setAttribute('aria-hidden', 'true');
    this.elDrawerChevron.textContent = '∨';
    this.elDrawerBtn.append(this.elLiveDot, this.elStatusText, this.elDrawerChevron);
    this.elDrawerBtn.addEventListener('click', () => {
      if (!this.isDrawerAllowed() || this.editMode) return;
      this.setDrawerOpen(!this.drawerOpen);
    });

    this.elTopActions.append(
      this.elSimPill,
      this.elEditBtn,
      this.elSandboxBtn,
      this.elMuseumBtn,
      this.elDrawerBtn,
    );
    this.elTopRight.append(this.elTopActions);

    this.elTopBar.append(this.elTopLeft, this.elTopRight, this.elAlerts);

    this.elConflictBanner = document.createElement('div');
    this.elConflictBanner.className = 'conflict-banner';
    this.elConflictBanner.setAttribute('role', 'status');

    this.elDrawer = document.createElement('aside');
    this.elDrawer.id = 'home3d-status-drawer';
    this.elDrawer.className = 'drawer';
    this.elDrawer.setAttribute('aria-label', '家庭状态面板');

    // Bottom-left Now-Playing floating music badge (hidden when nothing plays)
    this.elNowPlaying = document.createElement('button');
    this.elNowPlaying.type = 'button';
    this.elNowPlaying.className = 'now-playing-pill';
    this.elNowPlaying.dataset.nowPlaying = 'true';
    this.elNowPlaying.hidden = true;
    this.elNpArt = document.createElement('img');
    this.elNpArt.className = 'np-art';
    this.elNpArt.alt = '';
    this.elNpArt.hidden = true;
    const npEq = document.createElement('span');
    npEq.className = 'np-eq';
    npEq.setAttribute('aria-hidden', 'true');
    npEq.innerHTML = '<i></i><i></i><i></i>';
    const npText = document.createElement('span');
    npText.className = 'np-text';
    this.elNpTitle = document.createElement('span');
    this.elNpTitle.className = 'np-title';
    this.elNpArtist = document.createElement('span');
    this.elNpArtist.className = 'np-artist';
    npText.append(this.elNpTitle, this.elNpArtist);
    this.elNowPlaying.append(this.elNpArt, npEq, npText);
    this.elNowPlaying.addEventListener('click', () => {
      const dev = this.nowPlayingDevice;
      if (!dev) return;
      if (this.isReadOnly()) {
        this.callbacks.onInspectDevice?.(dev);
      } else {
        this.callbacks.onDeviceMoreInfo(dev.entity);
      }
    });

    // Floating Reset-to-Overview pill (appears cleanly when user orbits/zooms away from Overview)
    this.elResetOverviewBtn = document.createElement('button');
    this.elResetOverviewBtn.type = 'button';
    this.elResetOverviewBtn.className = 'reset-overview-pill';
    this.elResetOverviewBtn.dataset.resetOverview = 'true';
    this.elResetOverviewBtn.hidden = true;
    this.elResetOverviewBtn.textContent = '回到全景';
    this.elResetOverviewBtn.addEventListener('click', () => {
      this.callbacks.onResetCamera();
    });

    this.elDock = document.createElement('nav');
    this.elDock.className = 'dock';
    this.elDock.setAttribute('aria-label', '房间与视角切换');

    this.elTooltip = document.createElement('div');
    this.elTooltip.className = 'arch-tooltip';
    this.elTooltip.setAttribute('role', 'tooltip');
    this.elTooltip.addEventListener('pointerenter', () => {
      this.tooltipHovered = true;
      if (this.tooltipHideTimer !== null) {
        clearTimeout(this.tooltipHideTimer);
        this.tooltipHideTimer = null;
      }
    });
    this.elTooltip.addEventListener('pointerleave', () => {
      this.tooltipHovered = false;
      this.scheduleTooltipHide();
    });

    this.elSpeechBubble = document.createElement('div');
    this.elSpeechBubble.className = 'sprite-bubble';
    this.elSpeechBubble.dataset.speechBubble = 'true';
    this.elSpeechBubble.setAttribute('role', 'status');

    // Unified State 2 Anchored Item Card (exact visual & spatial continuation of State 1!)
    this.elPopover = document.createElement('div');
    this.elPopover.className = 'device-popover';
    this.elPopover.setAttribute('role', 'dialog');
    this.elPopover.setAttribute('aria-label', '物品详情与操作');
    this.elPopover.tabIndex = -1;
    if (SUPPORTS_NATIVE_POPOVER) {
      this.elPopover.setAttribute('popover', 'manual');
    }

    const popInner = document.createElement('div');
    popInner.className = 'pop-inner';

    const popHead = document.createElement('div');
    popHead.className = 'item-card-head';

    this.popDot = document.createElement('span');
    this.popDot.className = 'tt-dot';
    this.popDot.setAttribute('aria-hidden', 'true');
    this.popDot.hidden = true;

    this.popTitle = document.createElement('h2');
    this.popTitle.className = 'item-card-title';

    const popHeadRight = document.createElement('div');
    popHeadRight.className = 'item-card-head-right';

    this.popStateText = document.createElement('span');
    this.popStateText.className = 'item-card-state';
    this.popStateText.hidden = true;

    this.popSwitchWrap = document.createElement('label');
    this.popSwitchWrap.className = 'switch-hit compact';
    this.popSwitchWrap.hidden = true;
    this.popSwitchInput = document.createElement('input');
    this.popSwitchInput.type = 'checkbox';
    this.popSwitchInput.setAttribute('switch', '');
    this.popSwitchInput.setAttribute('role', 'switch');
    this.popSwitchInput.addEventListener('change', (ev) => {
      ev.stopPropagation();
      // Keep visual switch synced with authoritative state until optimistic/HA update reflects back
      this.popSwitchInput.checked = this.currentPopoverChecked;
      if ((this.isReadOnly() && !this.sandboxMode) || !this.currentPopoverId) return;
      this.callbacks.onPopoverPrimaryAction?.(this.currentPopoverId);
    });
    this.popSwitchWrap.appendChild(this.popSwitchInput);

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

    popHeadRight.append(this.popStateText, this.popSwitchWrap, this.popCloseBtn);
    popHead.append(this.popDot, this.popTitle, popHeadRight);

    this.popNote = document.createElement('p');
    this.popNote.className = 'item-card-note';
    this.popNote.hidden = true;

    this.popLinks = document.createElement('div');
    this.popLinks.className = 'item-card-footer';

    this.popFooterLeft = document.createElement('div');
    this.popFooterLeft.className = 'item-card-footer-left';

    this.popSubtitle = document.createElement('span');
    this.popSubtitle.className = 'item-card-meta-inline';
    this.popSubtitle.hidden = true;

    this.popActionLink = document.createElement('button');
    this.popActionLink.type = 'button';
    this.popActionLink.className = 'item-card-link accent';
    this.popActionLink.hidden = true;
    this.popActionLink.addEventListener('click', (ev) => {
      ev.stopPropagation();
      if (!this.currentPopoverId) return;
      this.callbacks.onPopoverPrimaryAction?.(this.currentPopoverId);
    });

    this.popInfoLink = document.createElement('button');
    this.popInfoLink.type = 'button';
    this.popInfoLink.className = 'item-card-link';
    this.popInfoLink.textContent = 'HA 详情';
    this.popInfoLink.hidden = true;
    this.popInfoLink.addEventListener('click', (ev) => {
      ev.stopPropagation();
      if (this.isReadOnly() || !this.currentPopoverId) return;
      const id = this.currentPopoverId;
      this.setPopover(null);
      this.callbacks.onPopoverMoreInfo?.(id);
    });

    this.popInspectLink = document.createElement('button');
    this.popInspectLink.type = 'button';
    this.popInspectLink.className = 'item-card-link primary';
    this.popInspectLink.dataset.popInspect3d = 'true';
    this.popInspectLink.textContent = '3D 展台 ↗';
    this.popInspectLink.hidden = true;
    this.popInspectLink.addEventListener('click', (ev) => {
      ev.stopPropagation();
      this.callbacks.onPopoverInspect3D?.();
    });

    this.popExtLink = document.createElement('a');
    this.popExtLink.className = 'item-card-link';
    this.popExtLink.target = '_blank';
    this.popExtLink.rel = 'noopener noreferrer';
    this.popExtLink.textContent = '好物 ↗';
    this.popExtLink.hidden = true;

    this.popFooterLeft.append(this.popSubtitle, this.popActionLink, this.popInfoLink, this.popExtLink);
    this.popLinks.append(this.popFooterLeft, this.popInspectLink);
    popInner.append(popHead, this.popNote, this.popLinks);

    this.popStem = document.createElement('span');
    this.popStem.className = 'pop-stem';
    this.popStem.setAttribute('aria-hidden', 'true');

    this.elPopover.append(popInner, this.popStem);

    // Native <dialog> Shortcuts & Gestures Cheat-Sheet (`?` to toggle, Esc or click outside to close)
    this.elShortcutsModal = document.createElement('dialog');
    this.elShortcutsModal.className = 'shortcuts-dialog';
    this.elShortcutsModal.dataset.shortcutsModal = 'true';
    this.elShortcutsModal.setAttribute('aria-label', '快捷键与手势指南');
    this.elShortcutsModal.innerHTML = `
      <div class="shortcuts-card">
        <div class="shortcuts-head">
          <h2 class="shortcuts-title">操作手势与快捷键</h2>
          <button type="button" class="icon-btn" data-shortcuts-close aria-label="关闭指南">×</button>
        </div>
        <div class="shortcuts-grid">
          <section class="shortcuts-sec">
            <h3 class="sec-title">鼠标与触控</h3>
            <dl class="shortcuts-list">
              <div class="sc-row"><dt><kbd>左键</kbd> / <kbd>单指</kbd></dt><dd>3D 环绕旋转</dd></div>
              <div class="sc-row"><dt><kbd>右键</kbd> / <kbd>Space</kbd>+左键</dt><dd>水平平移视角</dd></div>
              <div class="sc-row"><dt><kbd>双指拖动</kbd> / <kbd>捏合</kbd></dt><dd>平移与指向缩放</dd></div>
              <div class="sc-row"><dt><kbd>滚轮</kbd></dt><dd>指向光标缩放</dd></div>
              <div class="sc-row"><dt><kbd>双击</kbd></dt><dd>聚焦物品 / 空白复位</dd></div>
            </dl>
          </section>
          <section class="shortcuts-sec">
            <h3 class="sec-title">键盘快捷键</h3>
            <dl class="shortcuts-list">
              <div class="sc-row"><dt><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> / <kbd>↑↓←→</kbd></dt><dd>水平平移漫游</dd></div>
              <div class="sc-row"><dt><kbd>Q</kbd> / <kbd>E</kbd></dt><dd>左右环绕旋转</dd></div>
              <div class="sc-row"><dt><kbd>+</kbd> / <kbd>-</kbd></dt><dd>缩放视野</dd></div>
              <div class="sc-row"><dt><kbd>1</kbd>–<kbd>9</kbd></dt><dd>快速切换房间</dd></div>
              <div class="sc-row"><dt><kbd>R</kbd> / <kbd>0</kbd></dt><dd>复位全景视角</dd></div>
              <div class="sc-row"><dt><kbd>V</kbd></dt><dd>切换 3D / 2D</dd></div>
              <div class="sc-row"><dt><kbd>F</kbd></dt><dd>聚焦悬停或选中物品</dd></div>
              <div class="sc-row"><dt><kbd>?</kbd> / <kbd>Esc</kbd></dt><dd>开关指南 / 关闭弹窗</dd></div>
            </dl>
          </section>
        </div>
      </div>
    `;
    this.elShortcutsModal.addEventListener('cancel', (ev) => {
      ev.preventDefault();
      this.setShortcutsHelpOpen(false);
    });
    installBackdropDismiss(this.elShortcutsModal, () => this.setShortcutsHelpOpen(false));
    this.elShortcutsModal.querySelector('[data-shortcuts-close]')?.addEventListener('click', () => {
      this.setShortcutsHelpOpen(false);
    });

    // Native <dialog> State 3 Vertical 3D Postcard (compact, unified card language, 5 flat category tabs)
    this.elMuseumModal = document.createElement('dialog');
    this.elMuseumModal.className = 'museum-dialog';
    this.elMuseumModal.dataset.museumModal = 'true';
    this.elMuseumModal.dataset.museumMode = 'catalog';
    this.elMuseumModal.setAttribute('aria-label', '3D 藏品展台');
    this.elMuseumModal.innerHTML = `
      <div class="museum-shell" tabindex="-1">
        <header class="museum-header" data-museum-header>
          <div class="museum-cat-tabs" data-museum-cat-tabs role="group" aria-label="藏品分类"></div>
          <button type="button" class="icon-btn museum-close-btn" data-museum-close aria-label="关闭展台">×</button>
        </header>
        <div class="museum-stage-wrap">
          <div class="museum-stage" data-museum-stage></div>
          <div class="museum-stage-controls">
            <button type="button" class="museum-ctrl-btn" data-museum-spin aria-pressed="false" title="自动旋转 (Space)">自转</button>
            <button type="button" class="museum-ctrl-btn" data-museum-reset hidden title="复位视角">复位</button>
            <button type="button" class="museum-ctrl-btn museum-stage-close" data-museum-stage-close hidden aria-label="关闭展台">×</button>
          </div>
          <div class="museum-stage-hint" data-museum-stage-hint>拖拽旋转 · 滚轮缩放</div>
        </div>
        <div class="museum-side">
          <div class="museum-body" data-museum-body>
            <div class="item-card-head">
              <h3 class="museum-title" data-museum-title></h3>
              <div class="item-card-head-right">
                <span class="item-card-state" data-museum-state hidden></span>
                <label class="switch-hit compact" data-museum-switch-wrap hidden>
                  <input type="checkbox" switch role="switch" data-museum-switch />
                </label>
              </div>
            </div>
            <p class="item-card-meta" data-museum-meta hidden></p>
            <p class="museum-quote" data-museum-comment hidden></p>
            <p class="museum-feedback" data-museum-feedback role="alert" hidden></p>
            <div class="item-card-links" data-museum-links hidden>
              <button type="button" class="item-card-link" data-museum-info hidden>HA 详情</button>
              <button type="button" class="item-card-link primary" data-museum-locate hidden>在房间中定位</button>
              <a class="item-card-link" data-museum-link target="_blank" rel="noopener noreferrer" hidden>好物记录 ↗</a>
            </div>
          </div>
          <footer class="museum-footer" data-museum-footer aria-label="切换藏品">
            <button type="button" class="museum-nav-btn" data-museum-prev aria-label="上一件藏品" title="上一件 (←)">←</button>
            <span class="museum-counter" data-museum-counter></span>
            <button type="button" class="museum-nav-btn" data-museum-next aria-label="下一件藏品" title="下一件 (→)">→</button>
          </footer>
        </div>
        <span class="visually-hidden" data-museum-live aria-live="polite"></span>
      </div>
    `;
    this.elMuseumHeader = this.elMuseumModal.querySelector<HTMLElement>('[data-museum-header]')!;
    this.elMuseumCatTabs = this.elMuseumModal.querySelector<HTMLElement>('[data-museum-cat-tabs]')!;
    this.elMuseumStage = this.elMuseumModal.querySelector<HTMLElement>('[data-museum-stage]')!;
    this.elMuseumStageHint = this.elMuseumModal.querySelector<HTMLElement>('[data-museum-stage-hint]')!;
    this.elMuseumSpinBtn = this.elMuseumModal.querySelector<HTMLButtonElement>('[data-museum-spin]')!;
    this.elMuseumResetBtn = this.elMuseumModal.querySelector<HTMLButtonElement>('[data-museum-reset]')!;
    this.elMuseumStageCloseBtn = this.elMuseumModal.querySelector<HTMLButtonElement>('[data-museum-stage-close]')!;
    this.elMuseumBody = this.elMuseumModal.querySelector<HTMLElement>('[data-museum-body]')!;
    this.elMuseumTitle = this.elMuseumModal.querySelector<HTMLElement>('[data-museum-title]')!;
    this.elMuseumStateText = this.elMuseumModal.querySelector<HTMLElement>('[data-museum-state]')!;
    this.elMuseumSwitchWrap = this.elMuseumModal.querySelector<HTMLElement>('[data-museum-switch-wrap]')!;
    this.elMuseumSwitchInput = this.elMuseumModal.querySelector<HTMLInputElement>('[data-museum-switch]')!;
    this.elMuseumMeta = this.elMuseumModal.querySelector<HTMLElement>('[data-museum-meta]')!;
    this.elMuseumComment = this.elMuseumModal.querySelector<HTMLElement>('[data-museum-comment]')!;
    this.elMuseumFeedback = this.elMuseumModal.querySelector<HTMLElement>('[data-museum-feedback]')!;
    this.elMuseumLinks = this.elMuseumModal.querySelector<HTMLElement>('[data-museum-links]')!;
    this.elMuseumInfoBtn = this.elMuseumModal.querySelector<HTMLButtonElement>('[data-museum-info]')!;
    this.elMuseumLocateBtn = this.elMuseumModal.querySelector<HTMLButtonElement>('[data-museum-locate]')!;
    this.elMuseumLink = this.elMuseumModal.querySelector<HTMLAnchorElement>('[data-museum-link]')!;
    this.elMuseumFooter = this.elMuseumModal.querySelector<HTMLElement>('[data-museum-footer]')!;
    this.elMuseumPrevBtn = this.elMuseumModal.querySelector<HTMLButtonElement>('[data-museum-prev]')!;
    this.elMuseumNextBtn = this.elMuseumModal.querySelector<HTMLButtonElement>('[data-museum-next]')!;
    this.elMuseumCounter = this.elMuseumModal.querySelector<HTMLElement>('[data-museum-counter]')!;
    this.elMuseumLiveAnnounce = this.elMuseumModal.querySelector<HTMLElement>('[data-museum-live]')!;

    this.attachHorizontalFade(this.elDock);

    this.elMuseumModal.addEventListener('cancel', (ev) => {
      ev.preventDefault();
      this.closeMuseumModal(true);
    });
    this.elMuseumModal.addEventListener('close', () => {
      if (this.museumOpen && !this.elMuseumModal.open) {
        this.closeMuseumModal(true);
      }
    });
    installBackdropDismiss(this.elMuseumModal, () => this.closeMuseumModal(true));
    this.elMuseumModal.querySelector('[data-museum-close]')?.addEventListener('click', () => {
      this.closeMuseumModal(true);
    });
    this.elMuseumStageCloseBtn.addEventListener('click', () => {
      this.closeMuseumModal(true);
    });
    this.elMuseumSwitchInput.addEventListener('change', () => {
      const cur = this.museumFilteredSpecimens[this.museumActiveIndex];
      if (!cur || cur.kind !== 'device') return;
      const live = this.callbacks.onGetMuseumDeviceState?.(cur.id);
      if (live) {
        this.elMuseumSwitchInput.checked = live.isOn;
      }
      this.callbacks.onMuseumDeviceControl?.(cur.id);
    });
    this.elMuseumInfoBtn.addEventListener('click', () => {
      const cur = this.museumFilteredSpecimens[this.museumActiveIndex];
      if (!cur || cur.kind !== 'device') return;
      this.callbacks.onMuseumDeviceMoreInfo?.(cur.id);
    });
    this.elMuseumSpinBtn.addEventListener('click', () => {
      this.toggleMuseumAutoRotate();
    });
    this.elMuseumResetBtn.addEventListener('click', () => {
      this.museumEngine?.resetView(true);
    });
    this.elMuseumPrevBtn.addEventListener('click', () => {
      this.stepMuseumSpecimen(-1);
    });
    this.elMuseumNextBtn.addEventListener('click', () => {
      this.stepMuseumSpecimen(1);
    });
    this.elMuseumLocateBtn.addEventListener('click', () => {
      const cur = this.museumFilteredSpecimens[this.museumActiveIndex];
      if (!cur) return;
      this.callbacks.onLocateInRoom?.(cur.ref);
    });

    // Native <dialog> Confirmation Modal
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

    if (typeof HTMLDialogElement !== 'undefined' && !('closedBy' in HTMLDialogElement.prototype)) {
      installBackdropDismiss(this.elConfirmDialog, () => this.elConfirmDialog.close('cancel'));
    }

    this.elConfirmDialog.addEventListener('close', () => {
      if (this.ignoredConfirmCloses > 0) {
        this.ignoredConfirmCloses--;
        return;
      }
      if (this.elConfirmDialog.open) return;
      const rv = this.elConfirmDialog.returnValue;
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
      this.elNowPlaying,
      this.elResetOverviewBtn,
      this.elDock,
      this.elTooltip,
      this.elSpeechBubble,
      this.elPopover,
      this.elShortcutsModal,
      this.elMuseumModal,
      this.elConfirmDialog,
      this.elToast,
    );
  }

  private isReadOnly(): boolean {
    return Boolean(this.config?.readonly);
  }

  private isSandboxAllowed(): boolean {
    return this.isReadOnly() && this.config?.allow_sandbox !== false;
  }

  private isDrawerAllowed(): boolean {
    return this.config?.show_drawer !== false;
  }

  setHaEmbedded(embedded: boolean): void {
    if (this.haEmbedded === embedded) return;
    this.haEmbedded = embedded;
    this.patchTopLeft();
  }

  setCameraMoved(moved: boolean): void {
    if (this.cameraMoved === moved) return;
    this.cameraMoved = moved;
    this.syncCameraMovedUi();
  }

  private syncCameraMovedUi(): void {
    const nearView = this.cameraMoved && !this.activeRoomId && !this.editMode;
    this.root.classList.toggle('near-view', nearView);
    // Never overlap open mobile bottom-sheet card or drawer with floating "回到全景" pill!
    this.elResetOverviewBtn.hidden = !nearView || this.popoverOpen || this.drawerOpen;
    this.patchDockActiveRoom();
  }

  isDrawerOpen(): boolean {
    return this.drawerOpen;
  }

  closeDrawer(): void {
    this.setDrawerOpen(false);
  }

  isTooltipVisible(): boolean {
    return this.tooltipVisible;
  }

  isConfirmDialogOpen(): boolean {
    return this.elConfirmDialog.open;
  }

  private setDrawerOpen(open: boolean): void {
    const next = this.isDrawerAllowed() && !this.editMode ? open : false;
    if (this.drawerOpen === next) return;
    this.drawerOpen = next;
    this.root.classList.toggle('drawer-open', next);
    this.elDrawer.classList.toggle('open', next);
    this.elDrawerBtn.classList.toggle('active', next);
    this.elDrawerBtn.setAttribute('aria-expanded', String(next));
    this.elDrawerChevron.textContent = next ? '×' : '∨';
    if (this.popoverOpen) {
      this.setPopover(null);
      this.callbacks.onPopoverClose?.();
    }
    this.callbacks.onDrawerToggle?.(next);
    this.syncCameraMovedUi();
    if (next) {
      this.patchDrawerStates();
    }
  }

  /** Opens a native modal `<dialog>` for high-risk confirmations. */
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
      if (this.elConfirmDialog.open) {
        this.ignoredConfirmCloses++;
        this.elConfirmDialog.close('cancel');
      }
      this.elConfirmDialog.returnValue = '';
      this.pendingConfirmResolve = resolve;
      this.elConfirmDialog.showModal();
      cancelBtn?.focus();
    });
  }

  setConfig(config: Home3DCardConfig): void {
    this.config = config;
    if (!this.isDrawerAllowed()) {
      this.setDrawerOpen(false);
    }
    if (!this.isSandboxAllowed() && this.sandboxMode) {
      this.sandboxMode = false;
    }
    this.rebuildDrawerSkeleton();
    this.renderDock();
    this.patchTopLeft();
    this.patchTopRight();
    this.patchNowPlaying();
    this.patchDrawerStates();
    this.updateRainOverlay();
  }

  setHass(hass: HomeAssistant | undefined): void {
    this.hass = hass;
    this.patchTopLeft();
    this.patchTopRight();
    this.patchNowPlaying();
    this.updateRainOverlay();
    if (this.lastAtmo) {
      this.syncClockElements(this.lastAtmo);
    }
    if (this.drawerOpen) {
      this.patchDrawerStates();
    }
  }

  setSandboxMode(enabled: boolean): void {
    const next = this.isSandboxAllowed() ? enabled : false;
    if (this.sandboxMode === next) return;
    this.sandboxMode = next;
    if (!next) {
      this.manualHour = null;
      this.rainOverride = null;
    }
    this.rebuildDrawerSkeleton();
    this.renderDock();
    this.patchTopRight();
    this.patchDrawerStates();
    this.updateRainOverlay();
  }

  resetRainOverride(): void {
    this.rainOverride = null;
    this.updateRainOverlay();
    this.renderDock();
    this.patchTopRight();
  }

  setHeatmapEnabled(enabled: boolean): void {
    this.heatmapEnabled = enabled;
    if (this.drawerHeatmapBtn) {
      this.drawerHeatmapBtn.classList.toggle('active', enabled);
      this.drawerHeatmapBtn.setAttribute('aria-pressed', String(enabled));
      this.drawerHeatmapBtn.textContent = enabled ? '关闭热力图' : '温湿热力图';
    }
  }

  isShortcutsHelpOpen(): boolean {
    return this.shortcutsHelpOpen;
  }

  setShortcutsHelpOpen(open: boolean): void {
    if (this.shortcutsHelpOpen === open) return;
    this.shortcutsHelpOpen = open;
    if (open) {
      if (!this.elShortcutsModal.open) {
        this.elShortcutsModal.showModal();
      }
    } else if (this.elShortcutsModal.open) {
      this.elShortcutsModal.close();
    }
    const btn = this.elDock.querySelector<HTMLButtonElement>('[data-shortcuts-toggle]');
    if (btn) {
      btn.classList.toggle('active', open);
      btn.setAttribute('aria-pressed', String(open));
    }
  }

  toggleShortcutsHelp(): void {
    this.setShortcutsHelpOpen(!this.shortcutsHelpOpen);
  }

  isMuseumOpen(): boolean {
    return this.museumOpen;
  }

  getMuseumMode(): MuseumOpenMode {
    return this.museumMode;
  }

  showMuseumFeedback(message: string | null): void {
    this.elMuseumFeedback.hidden = !message;
    this.elMuseumFeedback.textContent = message ?? '';
  }

  openMuseumModal(
    specimens: MuseumSpecimen[],
    initialKey?: string,
    mode: MuseumOpenMode = 'catalog',
  ): void {
    if (specimens.length === 0) return;
    if (!this.museumOpen) {
      const active = (this.root.getRootNode() as ShadowRoot | Document).activeElement;
      this.museumPreviouslyFocusedEl = active instanceof HTMLElement ? active : null;
    }

    this.setShortcutsHelpOpen(false);
    this.setPopover(null);
    this.setTooltip(null);
    this.showSpeechBubble(null);
    this.showMuseumFeedback(null);

    this.museumMode = mode;
    this.elMuseumModal.dataset.museumMode = mode;
    this.elMuseumHeader.hidden = mode === 'single';
    this.elMuseumFooter.hidden = mode === 'single';
    this.elMuseumStageCloseBtn.hidden = mode !== 'single';

    this.museumAllSpecimens = specimens.slice();
    this.museumActiveCategory = '全部';
    this.museumFilteredSpecimens = this.museumAllSpecimens.slice();

    const idx = initialKey
      ? this.museumFilteredSpecimens.findIndex((s) => s.key === initialKey || s.id === initialKey)
      : 0;
    this.museumActiveIndex = idx >= 0 ? idx : 0;

    this.museumOpen = true;
    this.elMuseumStageHint.textContent = isCoarsePointer()
      ? '单指旋转 · 双指缩放'
      : '拖拽旋转 · 滚轮缩放';
    this.elMuseumResetBtn.hidden = true;

    if (!this.elMuseumModal.open) {
      this.elMuseumModal.showModal();
    }

    const isNight = (this.lastAtmo?.nightFactor ?? 0) >= 0.48;
    if (!this.museumEngine) {
      this.museumEngine = new MuseumViewerEngine(this.elMuseumStage, {
        isNight,
        onAutoRotateChange: (rot) => this.syncMuseumSpinButton(rot),
        onUserInteracted: (dirty) => {
          this.elMuseumResetBtn.hidden = !dirty;
        },
      });
    } else {
      this.museumEngine.setTheme(isNight);
    }

    if (mode === 'catalog') {
      this.buildMuseumCategoryTabs();
    }
    this.applyActiveMuseumSpecimen();
    requestAnimationFrame(() => {
      this.museumEngine?.resize();
    });
    if (mode === 'catalog') {
      const activeTab = this.museumCatBtns.get(this.museumActiveCategory);
      (activeTab ?? this.elMuseumModal.querySelector<HTMLElement>('.museum-shell'))?.focus({
        preventScroll: true,
      });
    } else {
      this.elMuseumModal.querySelector<HTMLElement>('.museum-shell')?.focus({ preventScroll: true });
    }
  }

  private attachHorizontalFade(el: HTMLElement): void {
    const update = () => this.syncHorizontalFade(el);
    el.addEventListener('scroll', update, { passive: true });
    const ro = new ResizeObserver(update);
    ro.observe(el);
    this.scrollFadeCleanup.push(() => {
      el.removeEventListener('scroll', update);
      ro.disconnect();
    });
  }

  private syncHorizontalFade(el: HTMLElement): void {
    const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
    el.classList.toggle('more-start', el.scrollLeft > 4);
    el.classList.toggle('more-end', maxScroll - el.scrollLeft > 4);
  }

  closeMuseumModal(notifyClose = false): void {
    const wasOpen = this.museumOpen;
    this.museumOpen = false;
    if (this.elMuseumModal.open) {
      this.elMuseumModal.close();
    }
    if (this.museumEngine) {
      this.museumEngine.dispose();
      this.museumEngine = null;
    }
    this.museumAllSpecimens = [];
    this.museumFilteredSpecimens = [];
    this.museumActiveIndex = 0;
    if (wasOpen && this.museumPreviouslyFocusedEl && this.museumPreviouslyFocusedEl.isConnected) {
      this.museumPreviouslyFocusedEl.focus({ preventScroll: true });
    }
    this.museumPreviouslyFocusedEl = null;
    if (wasOpen && notifyClose) {
      this.callbacks.onMuseumClose?.();
    }
  }

  stepMuseumSpecimen(delta: number): void {
    const total = this.museumFilteredSpecimens.length;
    if (!this.museumOpen || this.museumMode === 'single' || total <= 1) return;
    this.museumActiveIndex = (this.museumActiveIndex + delta + total) % total;
    this.applyActiveMuseumSpecimen();
  }

  toggleMuseumAutoRotate(): void {
    if (!this.museumEngine) return;
    const next = this.museumEngine.toggleAutoRotate();
    this.syncMuseumSpinButton(next);
  }

  private syncMuseumSpinButton(rotating: boolean): void {
    this.elMuseumSpinBtn.classList.toggle('active', rotating);
    this.elMuseumSpinBtn.setAttribute('aria-pressed', String(rotating));
    this.elMuseumSpinBtn.textContent = rotating ? '暂停' : '自转';
  }

  /** Builds the 5 flat category buttons ONCE per modal open; switching updates state in place to preserve focus! */
  private buildMuseumCategoryTabs(): void {
    const counts = new Map<string, number>();
    counts.set('全部', this.museumAllSpecimens.length);
    for (const s of this.museumAllSpecimens) {
      if (s.category) counts.set(s.category, (counts.get(s.category) ?? 0) + 1);
    }
    const ordered: string[] = [
      '全部',
      ...MUSEUM_CANONICAL_CATEGORIES.filter((c) => counts.has(c)),
      ...Array.from(counts.keys()).filter(
        (c) => c !== '全部' && !(MUSEUM_CANONICAL_CATEGORIES as readonly string[]).includes(c),
      ),
    ];

    this.museumCatBtns.clear();
    this.elMuseumCatTabs.innerHTML = '';

    for (const cat of ordered) {
      const count = counts.get(cat) ?? 0;
      const btn = document.createElement('button');
      btn.type = 'button';
      const active = cat === this.museumActiveCategory;
      btn.className = `museum-cat-tab ${active ? 'active' : ''}`;
      btn.setAttribute('aria-pressed', String(active));
      btn.setAttribute('aria-label', `${cat}，${count} 件`);
      btn.dataset.museumCat = cat;
      btn.textContent = cat;
      btn.addEventListener('click', () => {
        if (this.museumActiveCategory === cat) return;
        const prevKey = this.museumFilteredSpecimens[this.museumActiveIndex]?.key;
        this.museumActiveCategory = cat;
        this.museumFilteredSpecimens =
          cat === '全部'
            ? this.museumAllSpecimens.slice()
            : this.museumAllSpecimens.filter((s) => s.category === cat);
        const keptIdx = prevKey
          ? this.museumFilteredSpecimens.findIndex((s) => s.key === prevKey)
          : -1;
        this.museumActiveIndex = keptIdx >= 0 ? keptIdx : 0;
        this.syncMuseumCategoryTabStates();
        this.applyActiveMuseumSpecimen();
      });
      this.museumCatBtns.set(cat, btn);
      this.elMuseumCatTabs.appendChild(btn);
    }
  }

  private syncMuseumCategoryTabStates(): void {
    for (const [cat, btn] of this.museumCatBtns.entries()) {
      const active = cat === this.museumActiveCategory;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', String(active));
    }
  }

  /** Refreshes live HA device toggle/status + 3D specimen materials while State 3 postcard is open. */
  refreshMuseumDeviceState(): void {
    if (!this.museumOpen) return;
    const item = this.museumFilteredSpecimens[this.museumActiveIndex];
    if (!item) return;

    const live =
      item.kind === 'device' ? this.callbacks.onGetMuseumDeviceState?.(item.id) ?? null : null;

    if (live) {
      this.elMuseumStateText.hidden = !live.stateLabel;
      this.elMuseumStateText.textContent = live.stateLabel ?? '';
      this.elMuseumStateText.className = `item-card-state ${live.stateTone ?? ''}`;

      this.elMuseumSwitchWrap.hidden = !live.canSwitch;
      if (live.canSwitch) {
        this.elMuseumSwitchInput.checked = live.isOn;
        this.elMuseumSwitchInput.disabled = live.switchDisabled;
        this.elMuseumSwitchInput.setAttribute('aria-label', `切换 ${item.title}`);
        this.elMuseumSwitchInput.setAttribute('aria-busy', live.busy ? 'true' : 'false');
      }

      this.elMuseumInfoBtn.hidden = !live.showMoreInfo;
      if (live.visual) {
        this.museumEngine?.syncDeviceVisualState(live.visual);
      }
    } else {
      this.elMuseumStateText.hidden = true;
      this.elMuseumSwitchWrap.hidden = true;
      this.elMuseumInfoBtn.hidden = true;
    }

    const showLocate = this.museumMode === 'catalog';
    this.elMuseumLocateBtn.hidden = !showLocate;

    const validUrl = Boolean(item.url && isSafeHref(item.url));
    this.elMuseumLink.hidden = !validUrl;
    if (validUrl && item.url) {
      this.elMuseumLink.href = item.url;
    } else {
      this.elMuseumLink.removeAttribute('href');
    }

    const hasAnyLink = !this.elMuseumInfoBtn.hidden || showLocate || validUrl;
    this.elMuseumLinks.hidden = !hasAnyLink;
  }

  private applyActiveMuseumSpecimen(): void {
    const total = this.museumFilteredSpecimens.length;
    if (total === 0) return;
    if (this.museumActiveIndex >= total) this.museumActiveIndex = 0;
    const item = this.museumFilteredSpecimens[this.museumActiveIndex];
    const live =
      item.kind === 'device' ? this.callbacks.onGetMuseumDeviceState?.(item.id) ?? null : null;

    this.showMuseumFeedback(null);
    this.elMuseumBody.scrollTop = 0;
    this.elMuseumTitle.textContent = item.title;
    const counterText =
      this.museumActiveCategory === '全部'
        ? `${this.museumActiveIndex + 1} / ${total}`
        : `${this.museumActiveCategory} · ${this.museumActiveIndex + 1} / ${total}`;
    this.elMuseumCounter.textContent = counterText;
    this.elMuseumLiveAnnounce.textContent = `${item.title}，第 ${this.museumActiveIndex + 1} 件，共 ${total} 件`;

    const metaStr = formatUniqueSubtitle(item.title, item.brand, item.model, live?.room ?? item.room);
    this.elMuseumMeta.hidden = !metaStr;
    this.elMuseumMeta.textContent = metaStr ?? '';

    const comment = item.comment?.trim() ?? '';
    this.elMuseumComment.hidden = !comment;
    this.elMuseumComment.textContent = comment;

    const multi = total > 1;
    this.elMuseumPrevBtn.disabled = !multi;
    this.elMuseumNextBtn.disabled = !multi;
    this.elMuseumResetBtn.hidden = true;

    this.museumEngine?.setSpecimen(item, live?.visual);
    this.refreshMuseumDeviceState();
    this.syncMuseumSpinButton(this.museumEngine?.isAutoRotating() ?? false);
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
    this.museumEngine?.setTheme(isNight);
    this.syncClockElements(atmo);
    this.patchSimPill();
  }

  private syncClockElements(atmo: AtmosphereState): void {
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

  private patchSimPill(): void {
    const simTime = this.lastAtmo?.mode === 'simulated' || this.manualHour !== null;
    const simRain = this.rainOverride !== null;
    const active = !this.editMode && (simTime || simRain);
    this.elSimPill.hidden = !active;
    if (!active) return;

    const parts: string[] = [];
    if (simTime) {
      const h = this.lastAtmo?.hour ?? this.manualHour ?? 12;
      parts.push(`模拟 ${fmtHour(h)}`);
    }
    if (simRain) {
      parts.push(this.rainOverride ? '雨景' : '晴空');
    }
    this.elSimPill.textContent = `${parts.join(' · ')} · 恢复`;
  }

  private getSolarIcon(atmo: AtmosphereState | null): string {
    if (atmo ? atmo.isRaining : this.isRainActive()) return '🌧';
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
    this.syncCameraMovedUi();
  }

  setEditMode(enabled: boolean): void {
    this.editMode = this.isReadOnly() ? false : enabled;
    this.elTopLeft.style.display = this.editMode ? 'none' : '';
    if (this.editMode) {
      this.closeMuseumModal(false);
      this.setDrawerOpen(false);
      this.setTooltip(null);
      this.setPopover(null);
    }
    this.patchTopRight();
    this.syncCameraMovedUi();
  }

  setHasDraft(hasDraft: boolean): void {
    this.hasDraft = hasDraft;
    this.patchTopRight();
    if (this.drawerEditLink) {
      this.drawerEditLink.textContent = hasDraft ? '编辑布局 · 未同步' : '编辑布局';
    }
  }

  toggleRain(): void {
    const currentlyRaining = this.isRainActive();
    this.rainOverride = !currentlyRaining;
    this.callbacks.onRainOverrideChange?.(this.rainOverride);
    this.updateRainOverlay();
    this.renderDock();
    this.patchSimPill();
  }

  showSpeechBubble(payload: SpeechBubblePayload | null): void {
    if (this.speechBubbleTimer !== null) {
      clearTimeout(this.speechBubbleTimer);
      this.speechBubbleTimer = null;
    }
    if (!payload || this.editMode) {
      this.elSpeechBubble.classList.remove('visible');
      return;
    }

    const rootW = this.root.clientWidth || 320;
    const rootH = this.root.clientHeight || 320;
    if (payload.x < 0 || payload.x > rootW || payload.y < 0 || payload.y > rootH) {
      this.elSpeechBubble.classList.remove('visible');
      return;
    }

    this.elSpeechBubble.innerHTML = `
      <div class="sb-speaker">${esc(payload.speaker)}</div>
      <div class="sb-text">${esc(payload.text)}</div>
      <span class="sb-tail" aria-hidden="true"></span>
    `;
    this.elSpeechBubble.classList.add('visible');

    const bw = this.elSpeechBubble.offsetWidth || 180;
    const bh = this.elSpeechBubble.offsetHeight || 54;
    const pad = 14;
    const safeTop = 92;
    const safeBottom = Math.max(safeTop + bh, rootH - 84);
    const tx = Math.max(pad, Math.min(rootW - bw - pad, payload.x - bw / 2));
    let ty = payload.y - bh - 20;
    const below = ty < safeTop;
    if (below) {
      ty = Math.min(safeBottom - bh, payload.y + 18);
    }
    ty = Math.max(safeTop, Math.min(safeBottom - bh, ty));
    this.elSpeechBubble.classList.toggle('below', below);
    this.elSpeechBubble.style.transform = `translate3d(${Math.round(tx)}px, ${Math.round(ty)}px, 0)`;

    this.speechBubbleTimer = window.setTimeout(() => {
      this.speechBubbleTimer = null;
      this.elSpeechBubble.classList.remove('visible');
    }, 4200);
  }

  private scheduleTooltipHide(): void {
    if (this.tooltipHideTimer !== null) clearTimeout(this.tooltipHideTimer);
    this.tooltipHideTimer = window.setTimeout(() => {
      this.tooltipHideTimer = null;
      if (!this.tooltipHovered) {
        this.tooltipVisible = false;
        this.elTooltip.classList.remove('visible');
      }
    }, 120);
  }

  setTooltip(payload: TooltipPayload | null, immediate = false): void {
    if (!payload || this.editMode || this.popoverOpen) {
      if (!immediate && !this.editMode && !this.popoverOpen) {
        if (this.tooltipHovered) return;
        if (this.tooltipVisible) {
          this.scheduleTooltipHide();
          return;
        }
      }
      if (this.tooltipHideTimer !== null) {
        clearTimeout(this.tooltipHideTimer);
        this.tooltipHideTimer = null;
      }
      this.tooltipHovered = false;
      this.tooltipVisible = false;
      this.elTooltip.classList.remove('visible');
      return;
    }
    if (this.tooltipHovered) return;
    if (this.tooltipHideTimer !== null) {
      clearTimeout(this.tooltipHideTimer);
      this.tooltipHideTimer = null;
    }

    const tone = payload.badgeTone ?? 'muted';
    const showBadge = Boolean(payload.badge && payload.badge !== payload.title);
    const showDot = showBadge && tone !== 'muted';
    const isStructural = payload.interactive === false;
    const html = `
      <div class="tt-head">
        ${showDot ? `<span class="tt-dot ${esc(tone)}"></span>` : ''}
        <span class="tt-title">${esc(payload.title)}</span>
        ${showBadge ? `<span class="tt-badge ${esc(tone)}">${esc(payload.badge!)}</span>` : ''}
      </div>
      ${payload.note ? `<div class="tt-note">${esc(payload.note)}</div>` : ''}
      <span class="tt-stem ${isStructural ? 'structural' : ''}"></span>
    `;

    if (html !== this.lastTooltipHtml) {
      this.elTooltip.innerHTML = html;
      this.lastTooltipHtml = html;
    }

    this.tooltipVisible = true;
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
    const stemX = Math.max(18, Math.min(ttW - 18, payload.x - tx));
    this.elTooltip.style.setProperty('--stem-x', `${Math.round(stemX)}px`);
    this.elTooltip.classList.toggle('below', flippedBelow);
    this.elTooltip.style.transform = `translate3d(${Math.round(tx)}px, ${Math.round(ty)}px, 0)`;
  }

  /**
   * Opens or incrementally updates the streamlined Floating Action Popover without destroying button nodes.
   */
  setPopover(payload: PopoverPayload | null, focusInspectTrigger = false): void {
    if (!payload || this.editMode) {
      const wasOpen = this.popoverOpen;
      this.popoverOpen = false;
      this.currentPopoverId = null;
      this.elPopover.classList.remove('open', 'sheet-mode');
      this.elPopover.style.width = '';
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
      this.syncCameraMovedUi();
      return;
    }

    const openingFresh = !this.popoverOpen || this.currentPopoverId !== payload.id;
    if (!this.popoverOpen) {
      const active = (this.root.getRootNode() as ShadowRoot | Document).activeElement;
      this.previouslyFocusedEl = active instanceof HTMLElement ? active : null;
    }

    this.popoverOpen = true;
    this.currentPopoverId = payload.id;
    this.currentPopoverChecked = Boolean(payload.switchChecked);
    this.tooltipVisible = false;
    this.elTooltip.classList.remove('visible');

    const readOnly = this.isReadOnly();
    const isDevice = payload.category === 'device';
    const tone = payload.stateTone ?? 'muted';

    this.popTitle.textContent = payload.title;
    this.elPopover.setAttribute('aria-label', `${payload.title} 详情与操作`);

    this.popStateText.hidden = !payload.stateLabel;
    this.popStateText.textContent = payload.stateLabel ?? '';
    this.popStateText.className = `item-card-state ${tone}`;

    const showSwitch = Boolean(payload.canSwitch) && (!readOnly || this.sandboxMode);
    this.popSwitchWrap.hidden = !showSwitch;
    if (showSwitch) {
      this.popSwitchInput.checked = Boolean(payload.switchChecked);
      this.popSwitchInput.disabled = Boolean(payload.switchDisabled);
      this.popSwitchInput.setAttribute('aria-label', `切换 ${payload.title}`);
      this.popSwitchInput.setAttribute('aria-busy', payload.primaryBusy ? 'true' : 'false');
    }

    // Mirror State 1's status dot on non-switch live devices so the header silhouette stays identical
    const showDot = isDevice && !showSwitch && Boolean(payload.stateLabel) && tone !== 'muted';
    this.popDot.hidden = !showDot;
    this.popDot.className = `tt-dot ${tone}`;

    const hasMeta = Boolean(payload.subtitle);
    this.popSubtitle.hidden = !hasMeta;
    this.popSubtitle.textContent = payload.subtitle ?? '';

    this.popNote.hidden = !payload.note;
    this.popNote.textContent = payload.note ?? '';

    const canControl = !readOnly || this.sandboxMode;
    const isSprite = payload.category === 'sprite';
    const showActionLink =
      !showSwitch &&
      Boolean(payload.primaryActionLabel) &&
      (isSprite || (canControl && isDevice));
    this.popActionLink.hidden = !showActionLink;
    if (showActionLink) {
      this.popActionLink.textContent = payload.primaryActionLabel!;
      this.popActionLink.disabled = Boolean(payload.primaryDisabled || payload.primaryBusy);
      this.popActionLink.setAttribute('aria-busy', payload.primaryBusy ? 'true' : 'false');
    }

    const showInfo = !readOnly && isDevice && Boolean(payload.showMoreInfo);
    this.popInfoLink.hidden = !showInfo;

    const showInspect = Boolean(payload.canInspect3D);
    this.popInspectLink.hidden = !showInspect;

    const validUrl = Boolean(payload.url && isSafeHref(payload.url));
    this.popExtLink.hidden = !validUrl;
    if (validUrl && payload.url) {
      this.popExtLink.href = payload.url;
    } else {
      this.popExtLink.removeAttribute('href');
    }

    const hasLeftFooter = hasMeta || showActionLink || showInfo || validUrl;
    this.popFooterLeft.hidden = !hasLeftFooter;
    this.popLinks.hidden = !hasLeftFooter && !showInspect;
    this.popLinks.classList.toggle('only-right', !hasLeftFooter && showInspect);
    const compactSingle =
      !payload.note && !hasLeftFooter && !showSwitch && !payload.stateLabel && showInspect;
    this.elPopover.classList.toggle('compact-single', compactSingle);
    this.syncCameraMovedUi();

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

    const rootRect = this.root.getBoundingClientRect();
    const rootW = this.root.clientWidth || 320;
    const rootH = this.root.clientHeight || 320;
    const useViewportCoords = SUPPORTS_NATIVE_POPOVER && this.elPopover.matches(':popover-open');
    const isSheet = rootW <= 600;
    this.elPopover.classList.toggle('sheet-mode', isSheet);
    this.elPopover.classList.remove('below');

    if (isSheet) {
      const sheetW = Math.max(240, rootW - 24);
      this.elPopover.style.width = `${Math.round(sheetW)}px`;
      const popH = this.elPopover.offsetHeight || 120;
      const dockRect = this.elDock.getBoundingClientRect();
      const dockTopLocal = dockRect.height > 0 ? dockRect.top - rootRect.top : rootH - 64;
      const safeTop = 64;
      const txLocal = 12;
      const tyLocal = Math.max(safeTop, dockTopLocal - popH - 10);
      const tx = useViewportCoords ? rootRect.left + txLocal : txLocal;
      const ty = useViewportCoords ? rootRect.top + tyLocal : tyLocal;
      this.elPopover.style.transform = `translate3d(${Math.round(tx)}px, ${Math.round(ty)}px, 0)`;
    } else {
      this.elPopover.style.width = '';
      const popW = this.elPopover.offsetWidth || 240;
      const popH = this.elPopover.offsetHeight || 96;

      const safeLeft = 14;
      const safeTop = 74;
      const safeBottom = Math.max(safeTop + popH, rootH - 80);
      const safeRight = this.drawerOpen && rootW >= 720 ? Math.max(safeLeft + popW, rootW - 350) : rootW - 14;

      // Exact same coordinate & stem-offset math as State 1 Hover Tooltip so clicking feels 100% in-place!
      const txLocal = Math.max(safeLeft, Math.min(safeRight - popW, payload.x - popW / 2));
      let tyLocal = payload.y - popH - 22;
      const flippedBelow = tyLocal < safeTop;
      if (flippedBelow) {
        tyLocal = Math.min(safeBottom - popH, payload.y + 18);
      }
      tyLocal = Math.max(safeTop, Math.min(safeBottom - popH, tyLocal));

      const stemX = Math.max(18, Math.min(popW - 18, payload.x - txLocal));
      this.elPopover.style.setProperty('--stem-x', `${Math.round(stemX)}px`);
      this.elPopover.classList.toggle('below', flippedBelow);

      const tx = useViewportCoords ? rootRect.left + txLocal : txLocal;
      const ty = useViewportCoords ? rootRect.top + tyLocal : tyLocal;
      this.elPopover.style.transform = `translate3d(${Math.round(tx)}px, ${Math.round(ty)}px, 0)`;
    }

    if (focusInspectTrigger && !this.popInspectLink.hidden) {
      this.popInspectLink.focus({ preventScroll: true });
    } else if (openingFresh) {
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

    // In live HA dashboard overview, HA's own top header already locates "Home" — keep canvas clean!
    const showTitleBlock = Boolean(activeRoom) || !this.haEmbedded;
    this.elTitleBlock.hidden = !showTitleBlock;

    if (showTitleBlock) {
      const title = activeRoom ? activeRoom.name : this.config.title;
      let subtitle = '';
      if (activeRoom) {
        const parts: string[] = [];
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
      }
      this.elTitleHeading.textContent = title;
      this.elSubtitle.textContent = subtitle;
      this.elSubtitle.hidden = !subtitle;
    }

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

    this.elAlerts.hidden = activeAlerts.length === 0;
    this.elTopLeft.hidden = !showTitleBlock;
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
    let lightsOn = 0;
    let lightsUnavailable = 0;
    for (const d of lights) {
      const st = describeDeviceState(d, states);
      if (!st.available) lightsUnavailable++;
      else if (st.isOn) lightsOn++;
    }

    let statusText = '家庭状态';
    let showWarnDot = false;
    if (this.snapshotStale) {
      statusText = '状态已过期';
      showWarnDot = true;
    } else if (lights.length > 0) {
      if (lightsOn > 0 && lightsUnavailable > 0) {
        statusText = `${lightsOn} 盏灯亮 · ${lightsUnavailable} 离线`;
        showWarnDot = true;
      } else if (lightsOn > 0) {
        statusText = `${lightsOn} 盏灯亮`;
      } else if (lightsUnavailable > 0) {
        statusText = `${lightsUnavailable} 盏灯未知`;
        showWarnDot = true;
      } else {
        statusText = '灯已全关';
      }
    }

    this.patchSimPill();
    this.elMuseumBtn.hidden = this.editMode;

    // Keep primary homepage clean: edit button appears while editing ("退出编辑"),
    // when an unsynced local draft exists ("未同步"), or when the status drawer is disabled
    // (because the drawer otherwise hosts the only edit-mode entry link).
    const showEditBtn = !readOnly && (this.editMode || this.hasDraft || !allowDrawer);
    this.elEditBtn.hidden = !showEditBtn;
    if (showEditBtn) {
      this.elEditBtn.classList.toggle('active', this.editMode);
      this.elEditBtn.classList.toggle('draft-badge', !this.editMode && this.hasDraft);
      this.elEditBtn.textContent = this.editMode ? '退出编辑' : this.hasDraft ? '未同步' : '编辑布局';
      this.elEditBtn.title = this.editMode
        ? '退出布局编辑'
        : this.hasDraft
          ? '本机有未同步到 HA 的布局草稿，点击继续编辑或保存'
          : '进入可视化布局编辑器';
    }

    const showSandbox = this.isSandboxAllowed() && !this.editMode;
    this.elSandboxBtn.hidden = !showSandbox;
    if (showSandbox) {
      this.elSandboxBtn.classList.toggle('active', this.sandboxMode);
      this.elSandboxBtn.classList.toggle('sandbox-active', this.sandboxMode);
      this.elSandboxBtn.setAttribute('aria-pressed', String(this.sandboxMode));
      this.elSandboxBtn.textContent = this.sandboxMode ? '试玩中 · 退出' : '试玩灯光';
    }

    this.elDrawerBtn.hidden = !allowDrawer;
    if (allowDrawer) {
      this.elDrawerBtn.classList.toggle('active', this.drawerOpen);
      this.elDrawerBtn.setAttribute('aria-expanded', String(this.drawerOpen));
      this.elLiveDot.hidden = !showWarnDot;
      this.elLiveDot.classList.toggle('stale', showWarnDot);
      this.elStatusText.textContent = statusText;
      this.elDrawerChevron.textContent = this.drawerOpen ? '×' : '∨';
    }
  }

  private patchNowPlaying(): void {
    if (!this.config || !this.hass) {
      this.nowPlayingDevice = null;
      this.elNowPlaying.hidden = true;
      return;
    }
    const states = this.hass.states;
    const activeDev = this.config.devices.find((d) => {
      if (d.kind !== 'speaker' && d.kind !== 'media_box') return false;
      const ent = states[d.entity];
      if (!isEntityAvailable(ent)) return false;
      const st = String(ent.state).trim().toLowerCase();
      return st === 'playing' || st === 'buffering';
    });

    if (!activeDev) {
      this.nowPlayingDevice = null;
      this.elNowPlaying.hidden = true;
      return;
    }

    this.nowPlayingDevice = activeDev;
    const ent = states[activeDev.entity];
    const attrs = ent?.attributes ?? {};
    const title =
      typeof attrs.media_title === 'string' && attrs.media_title.trim().length > 0
        ? attrs.media_title.trim()
        : activeDev.name;
    const artist =
      typeof attrs.media_artist === 'string' && attrs.media_artist.trim().length > 0
        ? attrs.media_artist.trim()
        : typeof attrs.app_name === 'string' && attrs.app_name.trim().length > 0
          ? attrs.app_name.trim()
          : activeDev.name;

    this.elNpTitle.textContent = title;
    this.elNpArtist.textContent = artist;
    this.elNpArtist.hidden = artist === title;

    const rawPic = typeof attrs.entity_picture === 'string' ? attrs.entity_picture.trim() : '';
    const resolvedPic = rawPic ? (this.hass.hassUrl ? this.hass.hassUrl(rawPic) : rawPic) : '';
    if (resolvedPic && isSafeHref(resolvedPic)) {
      if (this.elNpArt.src !== resolvedPic) {
        this.elNpArt.src = resolvedPic;
      }
      this.elNpArt.hidden = false;
    } else {
      this.elNpArt.hidden = true;
      this.elNpArt.removeAttribute('src');
    }
    this.elNowPlaying.hidden = false;
  }

  /** Builds drawer structure ONCE per config change; `patchDrawerStates` updates text/switches in place! */
  private rebuildDrawerSkeleton(): void {
    this.drawerEnvCards.clear();
    this.drawerRemoteSummaries.clear();
    this.drawerRemoteRows.clear();
    this.drawerDeviceRows.clear();
    this.drawerMachineRows.clear();
    this.drawerQuickBtns.clear();
    this.drawerOutdoorWrap = null;
    this.drawerHeatmapBtn = null;
    this.drawerEditLink = null;
    this.elDrawer.innerHTML = '';

    if (!this.config || !this.isDrawerAllowed()) return;
    const readOnly = this.isReadOnly();
    const canControl = !readOnly || this.sandboxMode;

    const head = document.createElement('div');
    head.className = 'drawer-head';
    const heading = document.createElement('h2');
    heading.className = 'drawer-title';
    heading.textContent = '家庭状态';
    if (readOnly) {
      const badge = document.createElement('span');
      badge.className = 'drawer-badge';
      badge.textContent = this.sandboxMode ? '本地试玩' : '只读展示';
      heading.appendChild(badge);
    }

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'icon-btn';
    closeBtn.setAttribute('aria-label', '关闭状态面板');
    closeBtn.textContent = '×';
    closeBtn.addEventListener('click', () => this.setDrawerOpen(false));
    head.append(heading, closeBtn);

    const body = document.createElement('div');
    body.className = 'drawer-body';

    // 1. Indoor climate summary (zero decorative green dots, zero placeholder text)
    const climateRooms = this.config.rooms
      .filter((r) => r.temperature_entity || r.humidity_entity)
      .slice(0, 2);
    if (climateRooms.length > 0) {
      const envBlock = document.createElement('div');
      envBlock.className = 'env-section';

      const envGrid = document.createElement('div');
      envGrid.className = 'env-grid';
      for (const r of climateRooms) {
        const card = document.createElement('div');
        card.className = 'env-card';
        const label = document.createElement('div');
        label.className = 'env-label';
        label.textContent = r.name;
        const valEl = document.createElement('div');
        valEl.className = 'env-val';
        valEl.textContent = '—';
        const subEl = document.createElement('div');
        subEl.className = 'env-sub';
        subEl.hidden = true;
        card.append(label, valEl, subEl);
        envGrid.appendChild(card);
        this.drawerEnvCards.set(r.id, { valEl, subEl });
      }
      envBlock.appendChild(envGrid);

      // Single crisp outdoor weather & temperature delta line (replaces 5-layer rainbow track)
      this.drawerOutdoorWrap = document.createElement('div');
      this.drawerOutdoorWrap.className = 'env-outdoor-line';
      this.drawerOutdoorWrap.hidden = true;
      envBlock.appendChild(this.drawerOutdoorWrap);

      body.appendChild(envBlock);
    }

    // 2. Home Lights & Appliances FIRST on Screen 1!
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
          canControl &&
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

    // 3. Remote sections (e.g. Office Air Lab) — collapsed by default with live summary headline!
    for (const sec of this.config.remote_sections ?? []) {
      const rDetails = document.createElement('details');
      rDetails.className = 'drawer-details';
      const rSummary = document.createElement('summary');
      rSummary.className = 'drawer-summary';
      const titleSpan = document.createElement('span');
      titleSpan.textContent = sec.subtitle ? `${sec.title} · ${sec.subtitle}` : sec.title;
      const metricSpan = document.createElement('span');
      metricSpan.className = 'drawer-summary-count';
      metricSpan.textContent = `${sec.entities.length}`;
      rSummary.append(titleSpan, metricSpan);
      this.drawerRemoteSummaries.set(sec.title, metricSpan);

      const rBody = document.createElement('div');
      rBody.className = 'drawer-details-body';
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
        dotEl.hidden = true;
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
      rBody.appendChild(list);
      rDetails.append(rSummary, rBody);
      body.appendChild(rDetails);
    }

    // 4. Secondary collapsible sections (native <details>)
    if ((this.config.presets?.length ?? 0) > 0) {
      const pDetails = document.createElement('details');
      pDetails.className = 'drawer-details';
      const pSummary = document.createElement('summary');
      pSummary.className = 'drawer-summary';
      pSummary.innerHTML = `<span>视角明信片</span><span class="drawer-summary-count">${this.config.presets!.length}</span>`;
      const pBody = document.createElement('div');
      pBody.className = 'drawer-details-body';
      const pChips = document.createElement('div');
      pChips.className = 'drawer-tool-row';
      for (const preset of this.config.presets!) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'drawer-tool-btn';
        btn.dataset.presetId = preset.id;
        btn.textContent = preset.name;
        btn.addEventListener('click', () => {
          this.callbacks.onSelectPreset?.(preset.id);
          if ((this.root.clientWidth || 1000) <= 720) {
            this.setDrawerOpen(false);
          }
        });
        pChips.appendChild(btn);
      }
      pBody.appendChild(pChips);
      pDetails.append(pSummary, pBody);
      body.appendChild(pDetails);
    }

    if ((this.config.machines?.length ?? 0) > 0) {
      const mDetails = document.createElement('details');
      mDetails.className = 'drawer-details';
      const mSummary = document.createElement('summary');
      mSummary.className = 'drawer-summary';
      mSummary.innerHTML = `<span>主机与设备</span><span class="drawer-summary-count">${this.config.machines!.length}</span>`;
      const mBody = document.createElement('div');
      mBody.className = 'drawer-details-body';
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

      mBody.appendChild(list);
      mDetails.append(mSummary, mBody);
      body.appendChild(mDetails);
    }

    if (!readOnly && (this.config.quick_actions?.length ?? 0) > 0) {
      const qDetails = document.createElement('details');
      qDetails.className = 'drawer-details';
      const qSummary = document.createElement('summary');
      qSummary.className = 'drawer-summary';
      qSummary.innerHTML = `<span>快捷指令</span><span class="drawer-summary-count">${this.config.quick_actions!.length}</span>`;
      const qBody = document.createElement('div');
      qBody.className = 'drawer-details-body';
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
      qBody.appendChild(chips);
      qDetails.append(qSummary, qBody);
      body.appendChild(qDetails);
    }

    // 5. Footer tools (low-frequency utilities tucked cleanly here instead of cluttering homepage!)
    const links = document.createElement('div');
    links.className = 'drawer-links';

    const heatmapBtn = document.createElement('button');
    heatmapBtn.type = 'button';
    heatmapBtn.className = `text-link ${this.heatmapEnabled ? 'active' : ''}`;
    heatmapBtn.dataset.btnHeatmap = 'true';
    heatmapBtn.setAttribute('aria-pressed', String(this.heatmapEnabled));
    heatmapBtn.textContent = this.heatmapEnabled ? '关闭热力图' : '温湿热力图';
    heatmapBtn.addEventListener('click', () => {
      const next = !this.heatmapEnabled;
      this.setHeatmapEnabled(next);
      this.callbacks.onToggleHeatmap?.(next);
      // On narrow/phone screens, close drawer when turning heatmap ON so user sees the canvas immediately!
      if (next && (this.root.clientWidth || 1000) <= 720) {
        this.setDrawerOpen(false);
      }
    });
    this.drawerHeatmapBtn = heatmapBtn;
    links.appendChild(heatmapBtn);

    if (!readOnly) {
      const editLink = document.createElement('button');
      editLink.type = 'button';
      editLink.className = 'text-link';
      editLink.dataset.drawerEdit = 'true';
      editLink.textContent = this.hasDraft ? '编辑布局 · 未同步' : '编辑布局';
      editLink.addEventListener('click', () => this.callbacks.onToggleEditMode());
      this.drawerEditLink = editLink;
      links.appendChild(editLink);
    }

    const resetLink = document.createElement('button');
    resetLink.type = 'button';
    resetLink.className = 'text-link';
    resetLink.textContent = '重置视角';
    resetLink.addEventListener('click', () => {
      this.callbacks.onResetCamera();
      if ((this.root.clientWidth || 1000) <= 720) {
        this.setDrawerOpen(false);
      }
    });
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
      refs.subEl.hidden = subs.length === 0;
      refs.subEl.textContent = subs.join(' · ');
    }

    this.patchOutdoorSummaryLine();

    for (const sec of this.config.remote_sections ?? []) {
      let headlineText = '';
      let sectionWarn = false;
      for (const item of sec.entities) {
        const refs = this.drawerRemoteRows.get(`${sec.title}:${item.entity}`);
        if (!refs) continue;
        const st = states?.[item.entity];
        if (!isEntityAvailable(st)) {
          refs.dotEl.hidden = false;
          refs.dotEl.className = 'row-dot warn';
          refs.rightEl.textContent = '离线';
          refs.rightEl.className = 'row-right is-warn';
          continue;
        }
        const num = parseFiniteNumber(st.state);
        const warn =
          item.warn_above !== undefined &&
          num !== null &&
          isAboveOrEqualThreshold(num, item.warn_above);
        const unit =
          item.unit ??
          (typeof st.attributes?.unit_of_measurement === 'string' ? st.attributes.unit_of_measurement : '');
        const valStr = `${st.state}${unit ? ' ' + unit : ''}`;

        // Only display indicator dot + explicit text on anomaly (zero decorative green dots!)
        refs.dotEl.hidden = !warn;
        refs.dotEl.className = warn ? 'row-dot alert' : 'row-dot';
        refs.rightEl.textContent = warn ? `${valStr} · 偏高` : valStr;
        refs.rightEl.className = warn ? 'row-right is-alert' : 'row-right';

        if (warn) sectionWarn = true;
        if (!headlineText || (warn && !headlineText.includes('偏高'))) {
          headlineText = warn ? `${item.label} ${valStr} · 偏高` : `${item.label} ${valStr}`;
        }
      }

      const summaryEl = this.drawerRemoteSummaries.get(sec.title);
      if (summaryEl) {
        summaryEl.textContent = headlineText || `${sec.entities.length}`;
        summaryEl.classList.toggle('is-alert', sectionWarn);
      }
    }

    for (const d of this.config.devices) {
      const refs = this.drawerDeviceRows.get(d.id);
      if (!refs) continue;
      const summary = describeDeviceState(d, states);
      const action = resolveDeviceAction(d, states);
      const isBusy = this.busyEntities.has(d.entity);

      if (refs.switchEl) {
        // Switch already conveys ON/OFF clearly: omit decorative dot & redundant "开启"/"关闭" prefix!
        refs.dotEl.hidden = summary.available;
        refs.dotEl.className = summary.available ? 'row-dot' : 'row-dot warn';

        let label = '';
        if (isBusy) {
          label = '执行中…';
        } else if (summary.label !== '开启' && summary.label !== '关闭') {
          label = summary.label.replace(/^开启\s*·\s*/, '');
        }
        refs.stateEl.hidden = !label;
        refs.stateEl.textContent = label;

        refs.switchEl.checked = summary.isOn;
        refs.switchEl.disabled = !summary.available || action.kind === 'disabled' || isBusy;
        refs.switchEl.setAttribute('aria-busy', isBusy ? 'true' : 'false');
      } else {
        const showDot = summary.tone === 'on' || summary.tone === 'warn' || summary.tone === 'alert';
        refs.dotEl.hidden = !showDot;
        refs.dotEl.className = `row-dot ${showDot ? summary.tone : ''}`;
        refs.stateEl.hidden = false;
        refs.stateEl.textContent = isBusy ? '执行中…' : summary.label;
      }
    }

    (this.config.machines ?? []).forEach((m, idx) => {
      const refs = this.drawerMachineRows.get(String(idx));
      if (!refs) return;
      const summary = describeMachineState(m, states);
      const showDot = summary.dotClass === 'warn' || summary.dotClass === 'alert';
      refs.dotEl.hidden = !showDot;
      refs.dotEl.className = `row-dot ${showDot ? summary.dotClass : ''}`;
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

  private patchOutdoorSummaryLine(): void {
    if (!this.drawerOutdoorWrap || !this.config || !this.hass || !this.config.weather_entity) {
      if (this.drawerOutdoorWrap) this.drawerOutdoorWrap.hidden = true;
      return;
    }
    const wEntity = this.hass.states[this.config.weather_entity];
    if (!isEntityAvailable(wEntity)) {
      this.drawerOutdoorWrap.hidden = true;
      return;
    }

    const cond = WEATHER_LABELS[wEntity.state] ?? wEntity.state;
    const outdoorRaw = parseFiniteNumber(wEntity.attributes?.temperature);
    const outUnit = getEntityTempUnit(wEntity);
    const leftText =
      outdoorRaw !== null ? `室外 ${outdoorRaw.toFixed(1)}${outUnit} · ${cond}` : `室外 ${cond}`;

    let rightText = '';
    if (outdoorRaw !== null) {
      const outdoorC = normalizeTempToCelsius(outdoorRaw, outUnit);
      const indoorCs: number[] = [];
      for (const r of this.config.rooms) {
        if (!r.temperature_entity) continue;
        const e = this.hass.states[r.temperature_entity];
        if (!isEntityAvailable(e)) continue;
        const val = parseFiniteNumber(e.state);
        if (val !== null) indoorCs.push(normalizeTempToCelsius(val, getEntityTempUnit(e)));
      }
      if (indoorCs.length > 0) {
        const indoorC = indoorCs.reduce((a, b) => a + b, 0) / indoorCs.length;
        const diff = indoorC - outdoorC;
        const absDiff = Math.abs(diff);
        rightText =
          absDiff < 0.5
            ? '室内外接近'
            : diff > 0
              ? `室内高 ${absDiff.toFixed(1)}°C`
              : `室内低 ${absDiff.toFixed(1)}°C`;
      }
    }

    this.drawerOutdoorWrap.hidden = false;
    this.drawerOutdoorWrap.innerHTML = `
      <span>${esc(leftText)}</span>
      ${rightText ? `<span class="env-outdoor-delta">${esc(rightText)}</span>` : ''}
    `;
  }

  private patchDockActiveRoom(): void {
    const customOverview = this.cameraMoved && !this.activeRoomId;
    this.elDock.querySelectorAll<HTMLButtonElement>('[role="tab"]').forEach((tab) => {
      const rid = tab.dataset.room || null;
      const selected = !customOverview && rid === this.activeRoomId;
      tab.classList.toggle('active', selected);
      tab.setAttribute('aria-selected', String(selected));
      // Keep Overview tab focusable when no tab is selected so keyboard Tab still enters the tablist cleanly
      tab.tabIndex = selected || (customOverview && rid === null) ? 0 : -1;
    });
  }

  private renderDock(): void {
    if (!this.config) return;
    const customOverview = this.cameraMoved && !this.activeRoomId;
    const roomTabs = [
      `<button type="button" role="tab" aria-selected="${!customOverview && this.activeRoomId === null}" tabindex="${this.activeRoomId === null ? 0 : -1}" class="dock-tab ${!customOverview && this.activeRoomId === null ? 'active' : ''}" data-room="">全景</button>`,
      ...this.config.rooms.map((r) => {
        const sel = this.activeRoomId === r.id;
        return `<button type="button" role="tab" aria-selected="${sel}" tabindex="${sel ? 0 : -1}" class="dock-tab ${sel ? 'active' : ''}" data-room="${esc(r.id)}">${esc(r.name)}</button>`;
      }),
    ].join('');

    const curHour =
      this.lastAtmo?.hour ?? this.manualHour ?? new Date().getHours() + new Date().getMinutes() / 60;
    const rainActive = this.isRainActive();
    const showScrubber = Boolean(this.config.show_time_scrubber) || this.sandboxMode;
    const nextModeLabel = this.viewMode === '2d' ? '3D' : '2D';
    const nextModeTitle = this.viewMode === '2d' ? '切换回 3D 透视视图 (V)' : '切换到 2D 俯视平面图 (V)';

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
        <div class="dock-sep dock-clock-sep" aria-hidden="true"></div>
        <div class="live-clock" data-live-clock title="${esc(this.formatSolarTooltip(this.lastAtmo))}">
          ${esc(this.formatClockLabel(this.lastAtmo))}
        </div>
      `;

    this.elDock.innerHTML = `
      <div class="dock-group" role="tablist" aria-label="切换房间视角">${roomTabs}</div>
      <div class="dock-sep" aria-hidden="true"></div>
      <div class="dock-group" role="group" aria-label="视角切换">
        <button type="button" class="dock-tab ${this.viewMode === '2d' ? 'active' : ''}" aria-pressed="${this.viewMode === '2d'}" data-mode-toggle title="${nextModeTitle}">${nextModeLabel}</button>
        ${this.viewMode === '3d' ? `<button type="button" class="dock-tab dock-rotate-btn" data-rotate-view aria-label="顺时针旋转视角 90 度" title="旋转 90° 查看另一侧墙面">↻</button>` : ''}
        <button type="button" class="dock-tab dock-help-btn ${this.shortcutsHelpOpen ? 'active' : ''}" aria-pressed="${this.shortcutsHelpOpen}" data-shortcuts-toggle aria-label="快捷键与手势指南" title="快捷键与手势指南 (?)">?</button>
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

    this.elDock.querySelector('[data-mode-toggle]')?.addEventListener('click', () => {
      const next: ViewMode = this.viewMode === '2d' ? '3d' : '2d';
      this.callbacks.onToggleViewMode(next);
    });

    this.elDock.querySelector('[data-rotate-view]')?.addEventListener('click', () => {
      this.callbacks.onRotateView();
    });

    this.elDock.querySelector('[data-shortcuts-toggle]')?.addEventListener('click', () => {
      this.toggleShortcutsHelp();
    });

    const slider = this.elDock.querySelector<HTMLInputElement>('[data-time-slider]');
    slider?.addEventListener('input', () => {
      const h = Number(slider.value);
      this.manualHour = h;
      this.callbacks.onScrubHour(h);
      this.patchSimPill();
    });

    this.elDock.querySelector('[data-time-readout]')?.addEventListener('click', () => {
      this.manualHour = null;
      this.callbacks.onScrubHour(null);
      this.patchSimPill();
      this.showToast('已恢复实时光照');
    });

    this.elDock.querySelector('[data-rain-toggle]')?.addEventListener('click', () => {
      this.callbacks.onToggleRain();
    });

    requestAnimationFrame(() => this.syncHorizontalFade(this.elDock));
  }

  dispose(): void {
    if (this.toastTimer !== null) {
      clearTimeout(this.toastTimer);
      this.toastTimer = null;
    }
    if (this.tooltipHideTimer !== null) {
      clearTimeout(this.tooltipHideTimer);
      this.tooltipHideTimer = null;
    }
    if (this.speechBubbleTimer !== null) {
      clearTimeout(this.speechBubbleTimer);
      this.speechBubbleTimer = null;
    }
    this.closeMuseumModal(false);
    for (const fn of this.scrollFadeCleanup) fn();
    this.scrollFadeCleanup.length = 0;
    if (this.pendingConfirmResolve) {
      this.pendingConfirmResolve(false);
      this.pendingConfirmResolve = null;
    }
    if (this.elShortcutsModal.open) {
      this.elShortcutsModal.close();
    }
    if (this.elConfirmDialog.open) {
      this.elConfirmDialog.close('cancel');
    }
    this.elRain.remove();
    this.elTopBar.remove();
    this.elConflictBanner.remove();
    this.elDrawer.remove();
    this.elNowPlaying.remove();
    this.elResetOverviewBtn.remove();
    this.elDock.remove();
    this.elTooltip.remove();
    this.elSpeechBubble.remove();
    this.elPopover.remove();
    this.elShortcutsModal.remove();
    this.elMuseumModal.remove();
    this.elConfirmDialog.remove();
    this.elToast.remove();
  }
}
