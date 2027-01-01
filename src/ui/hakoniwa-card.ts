import { LitElement, html, nothing, type PropertyValues } from 'lit';
import { ZodError } from 'zod';
import {
  parseCardConfig,
  type DeviceBindingConfig,
  type HakoniwaCardConfig,
  type JournalConfig,
  type JournalLinkConfig,
  type QuickActionConfig,
} from '../schema/diorama.ts';
import {
  createOptimisticSnapshot,
  describeBindingState,
  doesRealStateMatchOptimistic,
  isEntityAvailable,
  resolveBindingAction,
  type BindingAction,
  type EntityStateMap,
  type EntityStateSnapshot,
} from '../state/entity-state.ts';
import type { ViewportMode } from '../scene/cutaway-math.ts';
import {
  resolveClosestMarkerHit,
  type ScreenMarkerPoint,
} from '../scene/gestures.ts';
import type { SunLightingPlan } from '../scene/lighting.ts';
import {
  HakoniwaSceneEngine,
  type InteractiveTargetRef,
  type ProjectedBindingMarker,
  type SafeAreaInsets,
} from '../scene/engine.ts';
import {
  createPointVirtualElement,
  positionFloatingElement,
} from './floating.ts';
import {
  formatActionFeedback,
  formatAnimateBubble,
  formatBindingStatus,
  formatConfirmPrompt,
  formatEnvironmentSummary,
  formatModelLoadProgress,
  formatPendingStatusLabel,
  formatUnconfirmedTimeoutMessage,
  groupBindingsByRoom,
  groupExhibitsByCategory,
  isNightSurface,
  resolveInitialNightSurface,
  summarizeLiveBindings,
  type FormattedLoadProgress,
} from './format.ts';
import {
  canShowHoverTag,
  formatGestureHintText,
  formatHoverCue,
  isDrawerControllablePowerBinding,
  resolveCanvasTapOutcome,
  resolveEscapeKeyOutcome,
  resolveQuickAction,
  type ForegroundOverlay,
  type PendingIntent,
} from './foreground-state.ts';
import {
  renderControlIcon,
  renderDomainGlyph,
  renderFocusZoomGlyph,
  renderInspectorSheet,
  renderPowerGlyph,
  type InspectedTarget,
} from './inspector.ts';
import {
  fetchMusicAssistantPlaylists,
  resolveTurntablePlayRequest,
  type MusicAssistantPlaylist,
  type TurntableMediaItem,
} from './music-assistant.ts';
import { EntityServiceQueue } from './service-queue.ts';
import { hakoniwaCardStyles } from './styles.ts';

export const HAKONIWA_CARD_TAG = 'hakoniwa-card';

export interface HomeAssistantLike {
  states: EntityStateMap;
  themes?: {
    darkMode?: boolean;
  };
  callService: (
    domain: string,
    service: string,
    serviceData?: Record<string, unknown>,
  ) => Promise<void>;
  callWS?: <T = unknown>(message: Record<string, unknown>) => Promise<T>;
}

interface ToastState {
  text: string;
  entityId?: string;
  bindingId?: string;
  isError: boolean;
  open: boolean;
}

interface SpeechBubbleState {
  targetId: string;
  title?: string;
  text: string;
  open: boolean;
}

interface PendingConfirm {
  binding: DeviceBindingConfig;
  action: Extract<BindingAction, { kind: 'call-service' }>;
}

interface SliderThrottleEntry {
  timer: number | null;
  lastSentMs: number;
  pendingArgs: {
    domain: string;
    service: string;
    payload: Record<string, unknown>;
  } | null;
}

const TOAST_DURATION_MS = 2400;
const BUBBLE_DURATION_MS = 4500;
const SLIDER_THROTTLE_MS = 120;
const OPTIMISTIC_TIMEOUT_MS = 6000;
const MARKER_LONG_PRESS_MS = 420;
const GESTURE_HINT_STORAGE_KEY = 'hakoniwa:gesture-hint-learned-v2';

function readGestureHintLearned(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(GESTURE_HINT_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function writeGestureHintLearned(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(GESTURE_HINT_STORAGE_KEY, '1');
  } catch {
    // Ignore storage quota / privacy mode restrictions; in-memory state still hides hints.
  }
}

function formatZodIssues(err: ZodError): string {
  return err.issues
    .map((issue) => {
      const path = issue.path.length > 0 ? issue.path.join('.') : 'config';
      return `${path}: ${issue.message}`;
    })
    .join('\n');
}

export class HakoniwaCardElement extends LitElement {
  static override styles = hakoniwaCardStyles;

  static override properties = {
    showMarkers: { type: Boolean, attribute: 'show-markers' },
    _viewMode: { state: true },
    _activeRoomId: { state: true },
    _nightSurface: { state: true },
    _foreground: { state: true },
    _hoveredTarget: { state: true },
    _maPlaylists: { state: true },
    _maLoading: { state: true },
    _maError: { state: true },
    _loading: { state: true },
    _loadProgress: { state: true },
    _configError: { state: true },
    _loadError: { state: true },
    _toast: { state: true },
    _politeAnnouncement: { state: true },
    _assertiveAnnouncement: { state: true },
    _pendingConfirm: { state: true },
    _busyEntities: { state: true },
    _gestureHintLearned: { state: true },
    _drawerTab: { state: true },
    _journalPage: { state: true },
    _journalIndexOpen: { state: true },
    _stageKbdFocus: { state: true },
  };

  declare showMarkers: boolean;
  declare private _viewMode: ViewportMode;
  declare private _activeRoomId: string | null;
  declare private _nightSurface: boolean;
  declare private _foreground: ForegroundOverlay;
  declare private _hoveredTarget: InteractiveTargetRef | null;
  declare private _maPlaylists: readonly MusicAssistantPlaylist[];
  declare private _maLoading: boolean;
  declare private _maError: string | null;
  declare private _loading: boolean;
  declare private _loadProgress: FormattedLoadProgress | null;
  declare private _configError: string | null;
  declare private _loadError: string | null;
  declare private _toast: ToastState;
  declare private _politeAnnouncement: string;
  declare private _assertiveAnnouncement: string;
  declare private _pendingConfirm: PendingConfirm | null;
  declare private _busyEntities: ReadonlySet<string>;
  declare private _gestureHintLearned: boolean;
  declare private _drawerTab: 'devices' | 'exhibits';
  declare private _journalPage: number;
  declare private _journalIndexOpen: boolean;
  declare private _stageKbdFocus: boolean;

  private get _drawerOpen(): boolean {
    return this._foreground.kind === 'drawer';
  }

  private get _viewMenuOpen(): boolean {
    return this._foreground.kind === 'view_menu';
  }

  private get _journalOpen(): boolean {
    return this._foreground.kind === 'journal';
  }

  private get _inspectedTarget(): InspectedTarget | null {
    return this._foreground.kind === 'inspector' ? this._foreground.target : null;
  }

  private get _speechBubble(): SpeechBubbleState {
    if (this._foreground.kind === 'bubble') {
      return {
        targetId: this._foreground.targetId,
        title: this._foreground.title,
        text: this._foreground.text,
        open: true,
      };
    }
    return { targetId: '', text: '', open: false };
  }

  private _config: HakoniwaCardConfig | null = null;
  private _hass: HomeAssistantLike | undefined;
  private watchedEntityIds = new Set<string>();
  private loadedModelUrl: string | null = null;
  private loadedDioramaSignature: string | null = null;
  private requestedDioramaSignature: string | null = null;
  private cardLoadGeneration = 0;
  private engine: HakoniwaSceneEngine | null = null;
  private latestMarkers = new Map<string, ProjectedBindingMarker>();
  private displayedMarkers = new Map<string, ScreenMarkerPoint>();

  private toastTimer: number | null = null;
  private bubbleTimer: number | null = null;
  private bubbleSeq = 0;
  private hoverPosSeq = 0;
  private bubblePosSeq = 0;
  private viewMenuPosSeq = 0;
  private announceRaf: number | null = null;
  private markerLongPressTimer: number | null = null;
  private markerSuppressCleanupTimer: number | null = null;
  private markerPressStartPos: { x: number; y: number } | null = null;
  private markerPressedBindingId: string | null = null;
  private markerTapCanceled = false;
  private suppressNextMarkerClick = false;
  private hoveringTooltip = false;
  private bubblePointerHovered = false;
  private bubbleFocusWithin = false;
  private inspectorReturnFocusEl: HTMLElement | null = null;
  private inspectorReturnFromDrawer = false;
  private dialogPressedOutside = false;
  private stagePointerDownAt = 0;

  private readonly serviceQueue = new EntityServiceQueue((busy) => {
    if (!this.isConnected) return;
    this._busyEntities = new Set(busy);
  });
  private readonly optimisticOverrides = new Map<
    string,
    {
      snapshot: EntityStateSnapshot;
      token: number;
      timer: number;
      settled: boolean;
      exactState: boolean;
      pendingIntent: PendingIntent;
      bindingName: string;
      patchedAttributes?: Record<string, unknown>;
    }
  >();
  private readonly latestIntentTokenByEntity = new Map<string, number>();
  private readonly sliderThrottles = new Map<string, SliderThrottleEntry>();
  private readonly playlistCache = new Map<string, MusicAssistantPlaylist[]>();
  private playlistFetchSeq = 0;
  private _maPlaylistsBindingId: string | null = null;
  private optimisticSeq = 0;

  constructor() {
    super();
    this.showMarkers = false;
    this._viewMode = '3d';
    this._activeRoomId = null;
    this._nightSurface = this.resolvePendingNightSurface();
    this._foreground = { kind: 'none' };
    this._hoveredTarget = null;
    this._maPlaylists = [];
    this._maLoading = false;
    this._maError = null;
    this._loading = false;
    this._loadProgress = null;
    this._configError = null;
    this._loadError = null;
    this._toast = { text: '', isError: false, open: false };
    this._politeAnnouncement = '';
    this._assertiveAnnouncement = '';
    this._pendingConfirm = null;
    this._busyEntities = new Set();
    this._gestureHintLearned = readGestureHintLearned();
    this._drawerTab = 'devices';
    this._journalPage = 0;
    this._journalIndexOpen = false;
    this._stageKbdFocus = false;
  }

  static getStubConfig(): Record<string, unknown> {
    return {
      type: `custom:${HAKONIWA_CARD_TAG}`,
      title: '我的小屋',
      height: '520px',
      diorama: {
        model: '/local/hakoniwa/studio.glb',
        north_angle: 180,
        environment: {
          sun_entity: 'sun.sun',
        },
        bindings: [],
      },
    };
  }

  private resolvePendingNightSurface(): boolean {
    const sunEntityId = this._config?.diorama.environment?.sun_entity;
    const sunEntity = sunEntityId ? this._hass?.states?.[sunEntityId] : undefined;
    const prefersDark =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches;
    return resolveInitialNightSurface({
      themeMode: this._config?.theme_mode,
      hassDarkMode: this._hass?.themes?.darkMode,
      sunEntity,
      northAngleDeg: this._config?.diorama.north_angle,
      prefersDark,
    });
  }

  get hass(): HomeAssistantLike | undefined {
    return this._hass;
  }

  set hass(next: HomeAssistantLike | undefined) {
    const prev = this._hass;
    this._hass = next;
    let initialSurfaceChanged = false;
    if (!this.loadedModelUrl) {
      const nextNight = this.resolvePendingNightSurface();
      if (this._nightSurface !== nextNight) {
        this._nightSurface = nextNight;
        initialSurfaceChanged = true;
      }
    }
    if (!this._config) {
      if (initialSurfaceChanged) this.requestUpdate();
      return;
    }

    const reconciled = this.reconcileOptimisticOverrides(next?.states);
    if (!reconciled && !initialSurfaceChanged && !this.hasWatchedStateChanged(prev?.states, next?.states)) {
      return;
    }

    if (this.engine && next?.states) {
      this.engine.updateStates(this.getEffectiveStates());
    }
    this.requestUpdate();
  }

  setConfig(rawConfig: unknown): void {
    try {
      const parsed = parseCardConfig(rawConfig);
      const nextSignature = JSON.stringify(parsed.diorama);
      const prevTheme = this._config?.theme_mode;
      const dioramaChanged = this.loadedDioramaSignature !== nextSignature;
      this._config = parsed;
      this._configError = null;
      this._loadError = null;
      if (parsed.height?.trim() === '100%') {
        this.style.setProperty('--_host-height', '100%');
      } else {
        this.style.removeProperty('--_host-height');
      }
      this.rebuildWatchedEntities(parsed);
      if (!this.loadedModelUrl) {
        this._nightSurface = this.resolvePendingNightSurface();
      }

      if (!this.engine) {
        this._viewMode = parsed.default_mode;
      } else {
        this.engine.setReadOnly(parsed.read_only);
        if (prevTheme !== parsed.theme_mode) {
          this.engine.setThemeMode(parsed.theme_mode);
        }
        const pendingDiffers = this.requestedDioramaSignature !== nextSignature;
        if (dioramaChanged) {
          this.clearAllOptimisticOverrides();
          void this.loadConfiguredDiorama();
        } else if (pendingDiffers) {
          // Reverting back to the currently rendered Diorama while another load is still in flight:
          // cancel the superseded load so it cannot overwrite the active model once it resolves.
          this.cardLoadGeneration += 1;
          this.engine.cancelPendingLoad();
          this.requestedDioramaSignature = nextSignature;
          this._loading = false;
          this._loadError = null;
          if (this._hass?.states) {
            this.engine.updateStates(this.getEffectiveStates());
          }
        } else if (this._hass?.states) {
          this.engine.updateStates(this.getEffectiveStates());
        }
      }
      this.requestUpdate();
    } catch (err) {
      this._config = null;
      this.watchedEntityIds.clear();
      this._configError = err instanceof ZodError
        ? formatZodIssues(err)
        : err instanceof Error
          ? err.message
          : String(err);
      this.disposeEngine();
      this._nightSurface = this.resolvePendingNightSurface();
      this.requestUpdate();
    }
  }

  getCardSize(): number {
    const height = this._config?.height ?? '520px';
    const parsedPx = Number.parseFloat(height);
    if (Number.isFinite(parsedPx) && height.trim().endsWith('px')) {
      return Math.max(4, Math.round(parsedPx / 50));
    }
    return 10;
  }

  getGridOptions(): { columns: number; min_columns: number; rows: number; min_rows: number } {
    return {
      columns: 12,
      min_columns: 6,
      rows: 8,
      min_rows: 5,
    };
  }

  override connectedCallback(): void {
    super.connectedCallback();
    window.addEventListener('keydown', this.onKeyDown);
    this._busyEntities = this.serviceQueue.getBusyEntities();
    if (this._config && !this._configError && !this.engine && this.hasUpdated) {
      this.mountEngine();
    }
  }

  override disconnectedCallback(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    this.clearTimers();
    this.disposeEngine();
    super.disconnectedCallback();
  }

  protected override firstUpdated(): void {
    if (this.isConnected && this._config && !this._configError) {
      this.mountEngine();
    }
  }

  protected override updated(changed: PropertyValues): void {
    if (this.isConnected && this._config && !this._configError && !this.engine) {
      this.mountEngine();
    }
    if (changed.has('showMarkers')) {
      this.engine?.setShowMarkers(this.showMarkers);
    }
    if (changed.has('_foreground')) {
      this.engine?.setInspectedTarget(
        this._foreground.kind === 'inspector' ? this._foreground.target.id : null,
      );
      if (this._foreground.kind === 'view_menu') {
        void this.positionViewMenu();
      }
    }
    if (
      changed.has('_hoveredTarget') ||
      changed.has('_foreground') ||
      changed.has('showMarkers')
    ) {
      this.syncMarkerDomTransforms();
    }
  }

  private clearBubbleTimer(): void {
    if (this.bubbleTimer !== null) {
      window.clearTimeout(this.bubbleTimer);
      this.bubbleTimer = null;
    }
  }

  private clearHover(): void {
    this.hoveringTooltip = false;
    if (this._hoveredTarget !== null) {
      this._hoveredTarget = null;
      this.engine?.setHoveredTarget(null);
      this.syncMarkerDomTransforms();
    }
  }

  private dismissForeground(options?: { restoreFocus?: boolean }): void {
    const prev = this._foreground;
    if (prev.kind === 'none') return;
    const focusWasInBubble =
      prev.kind === 'bubble' && (this.bubbleFocusWithin || this.isFocusInsideSpeechBubble());
    this.bubblePointerHovered = false;
    this.bubbleFocusWithin = false;
    this.clearBubbleTimer();
    this._journalIndexOpen = false;
    this._foreground = { kind: 'none' };
    this.engine?.setInspectedTarget(null);
    if (prev.kind === 'inspector') {
      if (options?.restoreFocus) {
        void this.restoreInspectorFocus();
      } else {
        this.inspectorReturnFocusEl = null;
        this.inspectorReturnFromDrawer = false;
      }
    } else if (prev.kind === 'bubble' && options?.restoreFocus && focusWasInBubble) {
      const bubbleTargetId = prev.targetId;
      void this.updateComplete.then(() => {
        if (!this.isConnected || this._foreground.kind !== 'none') return;
        const marker = this.renderRoot.querySelector<HTMLElement>(
          `.marker-dot-btn[data-binding-id="${bubbleTargetId}"]:not([data-visible="false"]), .exhibit-marker-btn[data-exhibit-id="${bubbleTargetId}"]:not([data-visible="false"])`,
        );
        if (marker) {
          marker.focus({ preventScroll: true });
          if (this.shadowRoot?.activeElement === marker) return;
        }
        this.renderRoot.querySelector<HTMLElement>('.live-trigger')?.focus({ preventScroll: true });
      });
    } else if (prev.kind === 'drawer' && options?.restoreFocus) {
      void this.updateComplete.then(() => {
        if (this.isConnected && this._foreground.kind === 'none') {
          this.renderRoot.querySelector<HTMLButtonElement>('.live-trigger')?.focus();
        }
      });
    } else if (prev.kind === 'view_menu' && options?.restoreFocus) {
      void this.updateComplete.then(() => {
        if (this.isConnected && this._foreground.kind === 'none') {
          this.renderRoot.querySelector<HTMLButtonElement>('.view-menu-trigger')?.focus();
        }
      });
    } else if (prev.kind === 'journal' && options?.restoreFocus) {
      void this.updateComplete.then(() => {
        if (this.isConnected && this._foreground.kind === 'none') {
          const trigger = this.renderRoot.querySelector<HTMLButtonElement>('.journal-trigger');
          if (trigger && trigger.offsetParent !== null) {
            trigger.focus();
          } else {
            this.renderRoot.querySelector<HTMLButtonElement>('.view-menu-trigger')?.focus();
          }
        }
      });
    }
  }

  private async toggleViewMenu(open: boolean, manageFocus = true): Promise<void> {
    if (this._viewMenuOpen === open) return;
    if (open) {
      this.clearBubbleTimer();
      this.clearHover();
      this._foreground = { kind: 'view_menu' };
    } else if (this._foreground.kind === 'view_menu') {
      this._foreground = { kind: 'none' };
    }
    if (!manageFocus) return;
    await this.updateComplete;
    if (!this.isConnected) return;
    if (open && this._viewMenuOpen) {
      await this.positionViewMenu();
      this.renderRoot.querySelector<HTMLButtonElement>('.view-menu-btn')?.focus();
    } else if (!open && !this._viewMenuOpen) {
      this.renderRoot.querySelector<HTMLButtonElement>('.view-menu-trigger')?.focus();
    }
  }

  private measureBaseSafeArea(): SafeAreaInsets {
    const stage = this.renderRoot.querySelector<HTMLElement>('.stage');
    const header = this.renderRoot.querySelector<HTMLElement>('.hud-header');
    const dock = this.renderRoot.querySelector<HTMLElement>('.control-dock');
    if (!stage) {
      return { top: 72, right: 20, bottom: 72, left: 20 };
    }
    const stageRect = stage.getBoundingClientRect();
    const headerBottom = header ? Math.max(0, header.getBoundingClientRect().bottom - stageRect.top) : 64;
    const dockTop = dock ? Math.max(0, stageRect.bottom - dock.getBoundingClientRect().top) : 64;
    const padX = stage.clientWidth <= 560 ? 12 : 20;
    return {
      top: Math.round(headerBottom + 10),
      right: padX,
      bottom: Math.round(dockTop + 12),
      left: padX,
    };
  }

  private syncBaseSafeArea(): void {
    this.engine?.setBaseSafeArea(this.measureBaseSafeArea());
  }

  private async positionViewMenu(): Promise<void> {
    await this.updateComplete;
    if (!this.isConnected || !this._viewMenuOpen) return;
    const stage = this.renderRoot.querySelector<HTMLElement>('.stage');
    const trigger = this.renderRoot.querySelector<HTMLElement>('.view-menu-trigger');
    const menu = this.renderRoot.querySelector<HTMLElement>('#hakoniwa-view-menu');
    if (!stage || !trigger || !menu) return;
    const seq = ++this.viewMenuPosSeq;
    await positionFloatingElement(trigger, menu, stage, {
      placement: 'top-end',
      offsetPx: 10,
      padding: 12,
    });
    if (seq === this.viewMenuPosSeq && this._viewMenuOpen) {
      menu.dataset.positioned = 'true';
    }
  }

  /** Focuses a configured Room (or `null` for full overview) in the current 3D/2D mode. */
  focusRoom(roomId: string | null, animate = true, announce = false): void {
    if (!this.engine) return;
    const focused = this.engine.focusRoom(roomId, animate);
    if (!focused) {
      if (announce && roomId) {
        const room = this._config?.diorama.rooms.find((r) => r.id === roomId);
        if (room) {
          this.showToast(`${room.name}：模型中未找到节点 ${room.object}`, undefined, true);
        }
      }
      return;
    }
    // Switching rooms always clears stale overlays & hover (keeping independent service toasts).
    this.dismissForeground({ restoreFocus: false });
    this.clearHover();
    this._activeRoomId = roomId;
    if (announce) {
      const room = roomId ? this._config?.diorama.rooms.find((r) => r.id === roomId) : null;
      this.announce(room ? `已切换到${room.name}` : '已切换到全景', false);
    }
  }

  /** Programmatic helper for dev preview & testing harnesses. */
  setViewMode(mode: ViewportMode, animate = true, announce = false): void {
    if (!this.engine) return;
    this._viewMode = mode;
    this.engine.setViewMode(mode, animate);
    // Keep an open Inspector only when its target remains visible in the new projection.
    if (this._foreground.kind === 'inspector') {
      const targetId = this._foreground.target.id;
      if (!this.engine.isTargetVisibleOnScreen(targetId)) {
        this.dismissForeground({ restoreFocus: false });
      }
    } else if (this._foreground.kind === 'bubble') {
      this.dismissForeground({ restoreFocus: false });
    }
    this.clearHover();
    if (announce) {
      this.announce(mode === '2d' ? '已切换到 2D 平面图' : '已切换到 3D 视图', false);
    }
  }

  /** Programmatic helper for dev preview & testing harnesses. */
  setDrawerOpen(open: boolean): void {
    if (open) {
      this.clearBubbleTimer();
      this.clearHover();
      this._foreground = { kind: 'drawer' };
    } else if (this._foreground.kind === 'drawer') {
      this._foreground = { kind: 'none' };
    }
  }

  private async toggleDrawer(open: boolean, manageFocus = true): Promise<void> {
    if (this._drawerOpen === open) return;
    if (open) {
      this.clearBubbleTimer();
      this.clearHover();
      this._foreground = { kind: 'drawer' };
    } else if (this._foreground.kind === 'drawer') {
      this._foreground = { kind: 'none' };
    }
    if (!manageFocus) return;
    await this.updateComplete;
    if (!this.isConnected || this._drawerOpen !== open) return;
    if (open) {
      this.renderRoot.querySelector<HTMLElement>('#hakoniwa-status-drawer')?.focus();
    } else {
      this.renderRoot.querySelector<HTMLButtonElement>('.live-trigger')?.focus();
    }
  }

  /** Programmatic helper for dev preview & testing harnesses. */
  setHoveredBinding(bindingId: string | null): void {
    this._hoveredTarget =
      bindingId && canShowHoverTag(this._foreground) ? { kind: 'binding', id: bindingId } : null;
    this.engine?.setHoveredTarget(bindingId);
    this.syncMarkerDomTransforms();
  }

  /** Programmatic helper for dev preview & testing harnesses (supports Bindings and Exhibits). */
  setHoveredTarget(targetId: string | null): void {
    if (!targetId || !canShowHoverTag(this._foreground)) {
      this._hoveredTarget = null;
      this.engine?.setHoveredTarget(null);
      this.syncMarkerDomTransforms();
      return;
    }
    const isExhibit = Boolean(this._config?.diorama.exhibits.some((e) => e.id === targetId));
    this._hoveredTarget = { kind: isExhibit ? 'exhibit' : 'binding', id: targetId };
    this.engine?.setHoveredTarget(targetId);
    this.syncMarkerDomTransforms();
  }

  /** Programmatic helper for dev preview & testing harnesses. */
  inspectTarget(
    target: InspectedTarget | null,
    options?: { manageFocus?: boolean; restoreFocus?: boolean; fromUser?: boolean },
  ): void {
    const prevTarget = this._inspectedTarget;
    if (target) {
      const sheetEl = this.renderRoot.querySelector<HTMLElement>('.inspector-sheet');
      const activeEl = this.shadowRoot?.activeElement;
      if (!prevTarget) {
        const usableActiveEl =
          activeEl instanceof HTMLElement &&
          !activeEl.classList.contains('stage') &&
          (!sheetEl || !sheetEl.contains(activeEl))
            ? activeEl
            : null;
        const openedFromDrawer = Boolean(
          this._foreground.kind === 'drawer' || usableActiveEl?.closest('#hakoniwa-status-drawer'),
        );
        this.inspectorReturnFromDrawer = Boolean(options?.manageFocus && openedFromDrawer);
        if (usableActiveEl && !openedFromDrawer) {
          this.inspectorReturnFocusEl = usableActiveEl;
        } else if (options?.manageFocus) {
          this.inspectorReturnFocusEl =
            this.renderRoot.querySelector<HTMLElement>(
              `.marker-dot-btn[data-binding-id="${target.id}"]`,
            ) ?? usableActiveEl;
        } else {
          this.inspectorReturnFocusEl = null;
        }
      }

      this.clearBubbleTimer();
      this._foreground = { kind: 'inspector', target };
      this.engine?.setInspectedTarget(target.id);
      this.clearHover();
      if (options?.fromUser) {
        this.markGestureHintLearned();
      }
      if (target.kind === 'binding') {
        const binding = this._config?.diorama.bindings.find((b) => b.id === target.id);
        if (binding?.music_assistant && !this._config?.read_only) {
          void this.ensurePlaylistsLoaded(binding);
        } else {
          this.playlistFetchSeq += 1;
          this._maPlaylistsBindingId = null;
          this._maPlaylists = [];
          this._maLoading = false;
          this._maError = null;
        }
      }
      if (options?.manageFocus) {
        void this.focusInspectorControl(target);
      }
      return;
    }

    if (this._foreground.kind === 'inspector') {
      this._foreground = { kind: 'none' };
      this.engine?.setInspectedTarget(null);
    }
    if (prevTarget && options?.restoreFocus) {
      void this.restoreInspectorFocus();
    } else if (!prevTarget || options?.restoreFocus === false) {
      this.inspectorReturnFocusEl = null;
      this.inspectorReturnFromDrawer = false;
    }
  }

  private async focusInspectorControl(target: InspectedTarget): Promise<void> {
    await this.updateComplete;
    if (!this.isConnected || this._inspectedTarget?.id !== target.id) return;
    const sheet = this.renderRoot.querySelector<HTMLElement>('.inspector-sheet');
    if (sheet) {
      const firstControl =
        sheet.querySelector<HTMLElement>(
          '.inspector-controls button:not(:disabled), .inspector-controls input:not(:disabled), .inspector-controls ha-control-slider',
        ) ?? sheet.querySelector<HTMLElement>('.inspector-icon-btn');
      firstControl?.focus({ preventScroll: true });
    }
  }

  private async restoreInspectorFocus(): Promise<void> {
    const returnEl = this.inspectorReturnFocusEl;
    const fromDrawer = this.inspectorReturnFromDrawer;
    this.inspectorReturnFocusEl = null;
    this.inspectorReturnFromDrawer = false;
    await this.updateComplete;
    if (!this.isConnected || this._inspectedTarget) return;
    if (
      returnEl &&
      returnEl.isConnected &&
      returnEl.dataset.visible !== 'false' &&
      !returnEl.closest('[inert]') &&
      !returnEl.classList.contains('stage')
    ) {
      returnEl.focus({ preventScroll: true });
      if (this.shadowRoot?.activeElement === returnEl) {
        return;
      }
    }
    if (fromDrawer || returnEl?.closest('#hakoniwa-status-drawer')) {
      this.renderRoot.querySelector<HTMLElement>('.live-trigger')?.focus({ preventScroll: true });
    }
  }

  private async focusExhibitAfterDrawer(exhibitId: string): Promise<void> {
    await this.updateComplete;
    if (!this.isConnected) return;
    const candidates = [
      this.renderRoot.querySelector<HTMLElement>('.speech-bubble-focus-btn'),
      this.renderRoot.querySelector<HTMLElement>(
        `.exhibit-marker-btn[data-exhibit-id="${exhibitId}"]:not([data-visible="false"])`,
      ),
      this.renderRoot.querySelector<HTMLElement>('.live-trigger'),
    ];
    for (const candidate of candidates) {
      if (!candidate || !candidate.isConnected || candidate.closest('[inert]')) continue;
      candidate.focus({ preventScroll: true });
      if (this.shadowRoot?.activeElement === candidate) {
        if (candidate.closest('.speech-bubble-card')) {
          this.bubbleFocusWithin = true;
          this.clearBubbleTimer();
        }
        return;
      }
    }
  }

  private markGestureHintLearned(): void {
    if (this._gestureHintLearned) return;
    this._gestureHintLearned = true;
    writeGestureHintLearned();
  }

  private isTouchInput(): boolean {
    return (
      this.showMarkers ||
      (typeof window !== 'undefined' &&
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(pointer: coarse)').matches)
    );
  }

  /** Programmatic helper for dev preview & testing harnesses. */
  focusObject(targetId: string, animate = true): void {
    this.engine?.focusObject(targetId, animate);
  }

  /** Programmatic helper for dev preview & testing harnesses. */
  triggerBindingAction(bindingId: string): void {
    const binding = this._config?.diorama.bindings.find((b) => b.id === bindingId);
    if (binding) {
      this.handleBindingActivate(binding);
    }
  }

  /** Programmatic helper for dev preview & testing harnesses. */
  triggerExhibit(exhibitId: string): void {
    if (!this.engine) return;
    const result = this.engine.triggerInteraction(exhibitId);
    this.handleExhibitSelected(exhibitId, result.bubbleText);
  }

  /** Opens the built-in Rhodia flip-page Journal (Page 0 = Preface, Page 1..N = newest-first entries). */
  openJournal(
    pageIndex = 0,
    options?: { focusExhibit?: boolean; animate?: boolean; manageFocus?: boolean },
  ): void {
    const journal = this._config?.journal;
    if (!journal) return;
    const totalPages = 1 + journal.entries.length;
    const clampedPage = Math.max(0, Math.min(totalPages - 1, Math.trunc(pageIndex)));
    this.clearBubbleTimer();
    this.clearHover();
    this._journalPage = clampedPage;
    this._journalIndexOpen = false;
    this._foreground = { kind: 'journal' };

    const triggerExhibitId = journal.trigger_exhibit;
    if (triggerExhibitId && options?.focusExhibit) {
      this.focusObject(triggerExhibitId, options.animate !== false);
      this.engine?.triggerInteraction(triggerExhibitId);
    }

    void this.updateComplete.then(() => {
      if (!this.isConnected || !this._journalOpen) return;
      const paper = this.renderRoot.querySelector<HTMLElement>('.journal-paper');
      if (paper) {
        paper.scrollTop = 0;
      }
      if (options?.manageFocus) {
        this.renderRoot.querySelector<HTMLElement>('#hakoniwa-journal-sheet')?.focus({
          preventScroll: true,
        });
      }
    });
  }

  private focusJournalSheet(): void {
    void this.updateComplete.then(() => {
      if (!this.isConnected || !this._journalOpen) return;
      this.renderRoot.querySelector<HTMLElement>('#hakoniwa-journal-sheet')?.focus({
        preventScroll: true,
      });
    });
  }

  private navigateJournalPage(pageIndex: number, focusSheet = false): void {
    this._journalIndexOpen = false;
    this._journalPage = pageIndex;
    void this.updateComplete.then(() => {
      if (!this.isConnected || !this._journalOpen) return;
      const paper = this.renderRoot.querySelector<HTMLElement>('.journal-paper');
      if (paper) {
        paper.scrollTop = 0;
      }
      if (focusSheet) {
        this.renderRoot.querySelector<HTMLElement>('#hakoniwa-journal-sheet')?.focus({
          preventScroll: true,
        });
      }
    });
  }

  private getJournalPages(journal: JournalConfig): Array<{
    badge: string;
    title: string;
    note: string;
    target?: string;
    actionLabel?: string;
    links?: readonly JournalLinkConfig[];
  }> {
    return [
      {
        badge: journal.preface.label,
        title: journal.preface.title,
        note: journal.preface.note,
        links: journal.preface.links,
      },
      ...journal.entries.map((entry) => ({
        badge: entry.date,
        title: entry.title,
        note: entry.note,
        target: entry.target,
        actionLabel: entry.action_label,
        links: entry.links,
      })),
    ];
  }

  private visitJournalTarget(targetId: string): void {
    this.dismissForeground({ restoreFocus: false });
    this.focusObject(targetId, true);
    const isExhibit = Boolean(this._config?.diorama.exhibits.some((e) => e.id === targetId));
    if (isExhibit) {
      this.triggerExhibit(targetId);
    } else {
      this.engine?.setHoveredTarget(targetId);
    }
  }

  private rebuildWatchedEntities(config: HakoniwaCardConfig): void {
    this.watchedEntityIds.clear();
    const env = config.diorama.environment;
    if (env?.sun_entity) this.watchedEntityIds.add(env.sun_entity);
    if (env?.weather_entity) this.watchedEntityIds.add(env.weather_entity);
    if (env?.person_entity) this.watchedEntityIds.add(env.person_entity);
    for (const room of config.diorama.rooms) {
      if (room.illuminance_entity) this.watchedEntityIds.add(room.illuminance_entity);
    }
    for (const binding of config.diorama.bindings) {
      this.watchedEntityIds.add(binding.entity);
      if (binding.companion_light) {
        this.watchedEntityIds.add(binding.companion_light);
      }
      if (binding.music_assistant?.player_entity) {
        this.watchedEntityIds.add(binding.music_assistant.player_entity);
      }
      if (binding.telemetry_entities) {
        for (const te of binding.telemetry_entities) {
          this.watchedEntityIds.add(te);
        }
      }
    }
  }

  private hasWatchedStateChanged(
    prev: EntityStateMap | undefined,
    next: EntityStateMap | undefined,
  ): boolean {
    if (!prev || !next) return prev !== next;
    for (const id of this.watchedEntityIds) {
      if (prev[id] !== next[id]) return true;
    }
    return false;
  }

  private mountEngine(): void {
    if (!this.isConnected || !this._config || this.engine) return;
    const stage = this.renderRoot.querySelector<HTMLElement>('.stage');
    if (!stage) return;

    this.engine = new HakoniwaSceneEngine(stage, {
      initialMode: this._viewMode,
      themeMode: this._config.theme_mode,
      readOnly: this._config.read_only,
      callbacks: {
        onHoverTarget: (target) => {
          if (!target && this.hoveringTooltip) return;
          if (!canShowHoverTag(this._foreground)) {
            this._hoveredTarget = null;
            this.syncMarkerDomTransforms();
            return;
          }
          this._hoveredTarget = target;
          this.syncMarkerDomTransforms();
        },
        onCameraDragStart: () => {
          this.clearHover();
          if (this._foreground.kind === 'bubble') {
            this.dismissForeground({ restoreFocus: false });
          }
        },
        onSelectBinding: (bindingId) => {
          const outcome = resolveCanvasTapOutcome(this._foreground, {
            kind: 'binding',
            id: bindingId,
          });
          if (outcome.type === 'dismiss') {
            this.dismissForeground({ restoreFocus: false });
            return;
          }
          if (outcome.type === 'switch_inspector') {
            this.inspectTarget({ kind: 'binding', id: outcome.bindingId }, { fromUser: true });
            return;
          }
          if (outcome.type === 'activate_binding') {
            this.dismissForeground({ restoreFocus: false });
            const binding = this._config?.diorama.bindings.find((b) => b.id === outcome.bindingId);
            if (binding) {
              this.handleBindingActivate(binding, { alreadyAnimated: true });
            }
          }
        },
        onSelectExhibit: (exhibitId, result) => {
          const outcome = resolveCanvasTapOutcome(this._foreground, {
            kind: 'exhibit',
            id: exhibitId,
          });
          if (outcome.type === 'dismiss') {
            this.dismissForeground({ restoreFocus: false });
            return;
          }
          if (outcome.type === 'activate_exhibit') {
            this.handleExhibitSelected(outcome.exhibitId, result.bubbleText);
          }
        },
        onInspectBinding: (bindingId) => {
          const binding = this._config?.diorama.bindings.find((b) => b.id === bindingId);
          if (binding) {
            this.inspectTarget({ kind: 'binding', id: binding.id }, { fromUser: true });
          }
        },
        onEmptyCanvasTap: () => {
          const outcome = resolveCanvasTapOutcome(this._foreground, { kind: 'empty' });
          if (outcome.type === 'dismiss') {
            this.dismissForeground({ restoreFocus: false });
          }
        },
        onLightingChange: (plan: SunLightingPlan) => {
          if (!this.loadedModelUrl) return;
          const nextNight = isNightSurface(plan);
          if (this._nightSurface !== nextNight) {
            this._nightSurface = nextNight;
          }
        },
        onViewModeChange: (mode: ViewportMode) => {
          this._viewMode = mode;
        },
        onRoomChange: (roomId: string | null) => {
          this._activeRoomId = roomId;
        },
        onInteractionChange: (interacting: boolean) => {
          const shell = this.renderRoot.querySelector<HTMLElement>('.shell');
          shell?.classList.toggle('is-interacting', interacting);
        },
        onFrameRendered: (markers) => {
          this.latestMarkers.clear();
          for (const m of markers) {
            this.latestMarkers.set(m.bindingId, m);
          }
          this.syncBaseSafeArea();
          this.syncMarkerDomTransforms();
        },
      },
    });

    this.engine.setShowMarkers(this.showMarkers);
    if (!this.loadedModelUrl) {
      this._nightSurface = this.resolvePendingNightSurface();
    }
    void this.loadConfiguredDiorama();
  }

  private async loadConfiguredDiorama(): Promise<void> {
    if (!this.engine || !this._config) return;
    const gen = ++this.cardLoadGeneration;
    const targetEngine = this.engine;
    const targetDiorama = this._config.diorama;
    const targetSignature = JSON.stringify(targetDiorama);
    this.requestedDioramaSignature = targetSignature;
    this._loading = true;
    this._loadProgress = null;
    this._loadError = null;
    try {
      await targetEngine.loadDiorama(targetDiorama, this.getEffectiveStates(), (progress) => {
        if (gen !== this.cardLoadGeneration || this.engine !== targetEngine) return;
        const formatted = formatModelLoadProgress(progress);
        if (
          this._loadProgress?.label !== formatted.label ||
          this._loadProgress?.percent !== formatted.percent
        ) {
          this._loadProgress = formatted;
        }
      });
      if (gen !== this.cardLoadGeneration || this.engine !== targetEngine) return;
      this.loadedModelUrl = targetDiorama.model;
      this.loadedDioramaSignature = targetSignature;
      this._nightSurface = isNightSurface(targetEngine.getLightingPlan());
      this._loading = false;
      this._loadProgress = null;
      this._loadError = null;
      this.dispatchEvent(
        new CustomEvent('hakoniwa-ready', {
          bubbles: true,
          composed: true,
          detail: { model: targetDiorama.model },
        }),
      );
    } catch (err) {
      if (gen !== this.cardLoadGeneration || this.engine !== targetEngine) return;
      this._loading = false;
      this._loadProgress = null;
      this._loadError = err instanceof Error ? err.message : String(err);
    }
  }

  private disposeEngine(): void {
    this.cardLoadGeneration += 1;
    if (this.engine) {
      this.engine.dispose();
      this.engine = null;
    }
    this.loadedModelUrl = null;
    this.loadedDioramaSignature = null;
    this.requestedDioramaSignature = null;
    this._activeRoomId = null;
    this.latestMarkers.clear();
  }

  private clearTimers(): void {
    if (this.toastTimer !== null) {
      window.clearTimeout(this.toastTimer);
      this.toastTimer = null;
    }
    if (this.bubbleTimer !== null) {
      window.clearTimeout(this.bubbleTimer);
      this.bubbleTimer = null;
    }
    if (this.announceRaf !== null) {
      window.cancelAnimationFrame(this.announceRaf);
      this.announceRaf = null;
    }
    if (this.markerLongPressTimer !== null) {
      window.clearTimeout(this.markerLongPressTimer);
      this.markerLongPressTimer = null;
    }
    if (this.markerSuppressCleanupTimer !== null) {
      window.clearTimeout(this.markerSuppressCleanupTimer);
      this.markerSuppressCleanupTimer = null;
    }
    for (const entry of this.sliderThrottles.values()) {
      if (entry.timer !== null) {
        window.clearTimeout(entry.timer);
      }
    }
    this.sliderThrottles.clear();
    this.markerTapCanceled = false;
    this.suppressNextMarkerClick = false;
    this.clearAllOptimisticOverrides();
  }

  private getEffectiveStates(): EntityStateMap {
    const base = this._hass?.states ?? {};
    if (this.optimisticOverrides.size === 0) return base;
    const merged: Record<string, EntityStateSnapshot | undefined> = { ...base };
    for (const [entityId, entry] of this.optimisticOverrides) {
      merged[entityId] = entry.snapshot;
    }
    return merged;
  }

  private syncEffectiveStates(): void {
    if (!this.isConnected) return;
    if (this.engine) {
      this.engine.updateStates(this.getEffectiveStates());
    }
    this.requestUpdate();
  }

  private clearOptimisticOverride(entityId: string): boolean {
    const existing = this.optimisticOverrides.get(entityId);
    if (!existing) return false;
    window.clearTimeout(existing.timer);
    this.optimisticOverrides.delete(entityId);
    return true;
  }

  private clearAllOptimisticOverrides(): void {
    for (const entry of this.optimisticOverrides.values()) {
      window.clearTimeout(entry.timer);
    }
    this.optimisticOverrides.clear();
    this.latestIntentTokenByEntity.clear();
  }

  private reconcileOptimisticOverrides(realStates: EntityStateMap | undefined): boolean {
    if (this.optimisticOverrides.size === 0) return false;
    let changed = false;
    for (const [entityId, entry] of [...this.optimisticOverrides.entries()]) {
      const real = realStates?.[entityId];
      // Always honor authoritative missing/unavailable/unknown states immediately, even while in flight.
      if (!real || !isEntityAvailable(real)) {
        this.clearOptimisticOverride(entityId);
        changed = true;
        continue;
      }
      if (
        entry.settled &&
        doesRealStateMatchOptimistic(real, entry.snapshot, {
          exactState: entry.exactState,
          patchedAttributes: entry.patchedAttributes,
        })
      ) {
        this.clearOptimisticOverride(entityId);
        changed = true;
      }
    }
    return changed;
  }

  private syncMarkerDomTransforms(): void {
    const stage = this.renderRoot.querySelector<HTMLElement>('.stage');
    const stageWidth = stage?.clientWidth ?? 0;
    const stageHeight = stage?.clientHeight ?? 0;

    // Position already-decluttered binding dots directly from the engine's projected coordinates
    // so visual dots and touch hit-testing stay in exact sync at 60fps.
    this.displayedMarkers.clear();
    const dotNodes = this.renderRoot.querySelectorAll<HTMLElement>('.marker-dot-btn[data-binding-id]');
    for (const dot of dotNodes) {
      const id = dot.dataset.bindingId;
      if (!id) continue;
      const m = this.latestMarkers.get(id);
      if (m && m.visible) {
        this.displayedMarkers.set(id, { id, x: m.x, y: m.y, visible: true });
        dot.style.transform = `translate3d(${m.x.toFixed(1)}px, ${m.y.toFixed(1)}px, 0)`;
        dot.dataset.visible = 'true';
      } else {
        dot.dataset.visible = 'false';
      }
    }

    // Position keyboard-only semantic Exhibit markers (never shown as persistent touch dots).
    const exhibitNodes = this.renderRoot.querySelectorAll<HTMLElement>('.exhibit-marker-btn[data-exhibit-id]');
    for (const node of exhibitNodes) {
      const id = node.dataset.exhibitId;
      if (!id) continue;
      const anchor = this.engine?.getTargetScreenAnchor(id);
      if (anchor && anchor.visible) {
        node.style.transform = `translate3d(${anchor.x.toFixed(1)}px, ${anchor.y.toFixed(1)}px, 0)`;
        node.dataset.visible = 'true';
      } else {
        node.dataset.visible = 'false';
      }
    }

    this.syncBaseSafeArea();
    // Update desktop hover tag position via @floating-ui/dom Virtual Element (flip/shift/arrow).
    const hoverTag = this.renderRoot.querySelector<HTMLElement>('.hover-tag');
    if (hoverTag) {
      const hoveredId = canShowHoverTag(this._foreground) ? this._hoveredTarget?.id : undefined;
      const m = hoveredId
        ? (this.engine?.getTargetScreenAnchor(hoveredId) ?? this.latestMarkers.get(hoveredId))
        : undefined;
      if (stage && m && m.visible && stageWidth > 0 && stageHeight > 0) {
        const seq = ++this.hoverPosSeq;
        const arrowEl = hoverTag.querySelector<HTMLElement>('.floating-arrow');
        void positionFloatingElement(createPointVirtualElement(stage, m), hoverTag, stage, {
          placement: 'top',
          offsetPx: 14,
          padding: this.measureBaseSafeArea(),
          arrowEl,
        }).then(() => {
          if (seq === this.hoverPosSeq && canShowHoverTag(this._foreground) && this._hoveredTarget?.id === hoveredId) {
            hoverTag.dataset.visible = 'true';
          }
        });
      } else {
        this.hoverPosSeq += 1;
        hoverTag.dataset.visible = 'false';
      }
    }

    // Track active 3D speech / status bubble via @floating-ui/dom Virtual Element (flip/shift/arrow).
    const bubbleEl = this.renderRoot.querySelector<HTMLElement>('.speech-bubble');
    if (bubbleEl) {
      const bubbleId = this._foreground.kind === 'bubble' ? this._foreground.targetId : '';
      const anchor = bubbleId ? this.engine?.getTargetScreenAnchor(bubbleId) : null;
      if (stage && anchor && anchor.visible && stageWidth > 0 && stageHeight > 0) {
        const seq = ++this.bubblePosSeq;
        const arrowEl = bubbleEl.querySelector<HTMLElement>('.floating-arrow');
        void positionFloatingElement(createPointVirtualElement(stage, anchor), bubbleEl, stage, {
          placement: 'top',
          offsetPx: 14,
          padding: this.measureBaseSafeArea(),
          arrowEl,
        }).then(() => {
          if (seq === this.bubblePosSeq && this._foreground.kind === 'bubble' && this._foreground.targetId === bubbleId) {
            bubbleEl.dataset.visible = 'true';
          }
        });
      } else {
        this.bubblePosSeq += 1;
        bubbleEl.dataset.visible = 'false';
      }
    }
  }

  private flyToTarget(targetId: string): void {
    if (
      this._foreground.kind === 'drawer' ||
      this._foreground.kind === 'view_menu' ||
      this._foreground.kind === 'journal'
    ) {
      this.dismissForeground({ restoreFocus: false });
    }
    this.focusObject(targetId, true);
  }

  private isFocusInsideSpeechBubble(): boolean {
    const active = this.shadowRoot?.activeElement;
    return active instanceof HTMLElement && Boolean(active.closest('.speech-bubble-card'));
  }

  private scheduleBubbleAutoDismiss(token: number): void {
    this.clearBubbleTimer();
    if (this.bubblePointerHovered || this.bubbleFocusWithin) return;
    this.bubbleTimer = window.setTimeout(() => {
      this.bubbleTimer = null;
      if (this._foreground.kind !== 'bubble' || this._foreground.token !== token) return;
      if (this.bubblePointerHovered || this.bubbleFocusWithin || this.isFocusInsideSpeechBubble()) return;
      this.dismissForeground({ restoreFocus: true });
    }, BUBBLE_DURATION_MS);
  }

  private showSpeechBubble(targetId: string, text: string, title?: string): void {
    this.bubblePointerHovered = false;
    this.bubbleFocusWithin = false;
    this.clearBubbleTimer();
    this.clearHover();
    const token = ++this.bubbleSeq;
    this._foreground = { kind: 'bubble', targetId, title, text, token };
    this.announce(title ? `${title}，${text}` : text, false);
    this.syncMarkerDomTransforms();
    this.scheduleBubbleAutoDismiss(token);
  }

  private handleExhibitSelected(exhibitId: string, bubbleText: string | null): void {
    const exhibit = this._config?.diorama.exhibits.find((e) => e.id === exhibitId);
    if (!exhibit) return;
    if (this._config?.journal?.trigger_exhibit === exhibitId) {
      this.openJournal(0, { focusExhibit: false, manageFocus: false });
      return;
    }
    // Single tap never pops up a bottom card: play the 3D micro-animation and show an anchored
    // 3D bubble (quote line if present; otherwise title + note, or exhibit name with focus action).
    if (bubbleText) {
      this.showSpeechBubble(exhibitId, bubbleText);
    } else if (exhibit.note) {
      this.showSpeechBubble(exhibitId, exhibit.note, exhibit.name);
    } else {
      this.showSpeechBubble(exhibitId, exhibit.name);
    }
  }

  private async ensurePlaylistsLoaded(binding: DeviceBindingConfig): Promise<void> {
    const ma = binding.music_assistant;
    if (!ma) return;
    // Always advance sequence before checking cache so any in-flight fetch for a different
    // binding is invalidated immediately and can never overwrite this binding's playlist state.
    const seq = ++this.playlistFetchSeq;
    this._maPlaylistsBindingId = binding.id;
    const cached = this.playlistCache.get(binding.id);
    if (cached) {
      this._maPlaylists = cached;
      this._maLoading = false;
      this._maError = cached.length === 0 ? '暂未获取到 Music Assistant 歌单' : null;
      return;
    }

    this._maPlaylists = [];
    this._maLoading = true;
    this._maError = null;
    try {
      const playlists = await fetchMusicAssistantPlaylists(this._hass, ma);
      if (
        seq !== this.playlistFetchSeq ||
        !this.isConnected ||
        this._inspectedTarget?.kind !== 'binding' ||
        this._inspectedTarget.id !== binding.id
      ) {
        return;
      }
      this.playlistCache.set(binding.id, playlists);
      this._maPlaylistsBindingId = binding.id;
      this._maPlaylists = playlists;
      this._maLoading = false;
      this._maError = playlists.length === 0 ? '暂未获取到 Music Assistant 歌单' : null;
    } catch {
      if (
        seq !== this.playlistFetchSeq ||
        !this.isConnected ||
        this._inspectedTarget?.kind !== 'binding' ||
        this._inspectedTarget.id !== binding.id
      ) {
        return;
      }
      this._maPlaylists = [];
      this._maLoading = false;
      this._maError = '歌单加载失败，请稍后重试';
    }
  }

  private applyOptimisticPatch(
    entityId: string,
    patch: {
      state?: string;
      attributes?: Record<string, unknown>;
      reconcileAttributes?: boolean;
    },
  ): number {
    const prevEntry = this.optimisticOverrides.get(entityId);
    const prev = this.getEffectiveStates()[entityId];
    const nextSnapshot: EntityStateSnapshot = {
      entity_id: entityId,
      state: patch.state ?? prev?.state ?? 'on',
      attributes: {
        ...(prev?.attributes ?? {}),
        ...(patch.attributes ?? {}),
      },
      ...(prev?.last_changed ? { last_changed: prev.last_changed } : {}),
    };

    // Track concrete patched attributes so unrelated hass updates do not clear the optimistic
    // slider state prematurely. When turning off, or when previewing metadata whose real values
    // come from the player (such as `play_media` resolving an album/playlist into a track title),
    // skip attribute matching and reconcile on playback state alone.
    const shouldReconcileAttributes = patch.reconcileAttributes !== false;
    const mergedPatched: Record<string, unknown> =
      patch.state === 'off' || !shouldReconcileAttributes
        ? {}
        : { ...(prevEntry?.patchedAttributes ?? {}) };
    if (shouldReconcileAttributes && patch.attributes) {
      for (const [k, v] of Object.entries(patch.attributes)) {
        if (k === 'rgb_color' && v === null) {
          delete mergedPatched.rgb_color;
          continue;
        }
        if (k === 'color_temp_kelvin' && v !== null) {
          delete mergedPatched.rgb_color;
        }
        if (k === 'rgb_color' && Array.isArray(v)) {
          delete mergedPatched.color_temp_kelvin;
        }
        mergedPatched[k] = v;
      }
    }
    const patchedAttributes = Object.keys(mergedPatched).length > 0 ? mergedPatched : undefined;
    const exactState = Boolean(prevEntry?.exactState || patch.state !== undefined);

    const bindingName =
      this._config?.diorama.bindings.find((b) => b.entity === entityId)?.name ?? entityId;
    const pendingIntent: PendingIntent =
      patch.state === 'on' ? 'turn_on' : patch.state === 'off' ? 'turn_off' : 'update';
    const token = ++this.optimisticSeq;
    this.latestIntentTokenByEntity.set(entityId, token);
    this.clearOptimisticOverride(entityId);
    const timer = window.setTimeout(() => {
      const active = this.optimisticOverrides.get(entityId);
      if (!active || active.token !== token) return;
      this.clearOptimisticOverride(entityId);
      this.syncEffectiveStates();
      const binding = this._config?.diorama.bindings.find((b) => b.entity === entityId);
      if (this.isConnected && binding) {
        const realState = describeBindingState(binding, this._hass?.states ?? {});
        this.showToast(formatUnconfirmedTimeoutMessage(binding.name, realState), entityId, true, binding.id);
      }
    }, OPTIMISTIC_TIMEOUT_MS);
    this.optimisticOverrides.set(entityId, {
      snapshot: nextSnapshot,
      token,
      timer,
      settled: false,
      exactState,
      pendingIntent,
      bindingName,
      patchedAttributes,
    });
    this.syncEffectiveStates();
    return token;
  }

  private handleInspectorSliderInput = (
    entityId: string,
    domain: string,
    service: string,
    payload: Record<string, unknown>,
    optimisticPatch: { state?: string; attributes?: Record<string, unknown> },
    commit: boolean,
    controlGroup?: string,
  ): void => {
    const token = this.applyOptimisticPatch(entityId, optimisticPatch);
    if (!this._hass) return;

    const attrKey = Object.keys(payload)
      .filter((k) => k !== 'entity_id')
      .sort()
      .join(',');
    const controlKey = controlGroup
      ? `${entityId}:${controlGroup}`
      : `${entityId}:${domain}.${service}:${attrKey}`;

    const dispatchNow = (d: string, s: string, data: Record<string, unknown>, intentToken: number) => {
      const hass = this._hass;
      if (!hass) return;
      void this.serviceQueue
        .enqueue(
          {
            entityId,
            domain: d,
            service: s,
            serviceData: data,
            coalesce: true,
            coalesceKey: controlKey,
          },
          (dom, svc, svcData) => hass.callService(dom, svc, svcData),
        )
        .then(() => {
          const current = this.optimisticOverrides.get(entityId);
          if (current && current.token === intentToken) {
            current.settled = true;
            const real = this._hass?.states?.[entityId];
            if (
              !real ||
              !isEntityAvailable(real) ||
              doesRealStateMatchOptimistic(real, current.snapshot, {
                exactState: current.exactState,
                patchedAttributes: current.patchedAttributes,
              })
            ) {
              this.clearOptimisticOverride(entityId);
              this.syncEffectiveStates();
            }
          }
        })
        .catch((err) => {
          const isLatest = this.latestIntentTokenByEntity.get(entityId) === intentToken;
          const current = this.optimisticOverrides.get(entityId);
          if (current && current.token === intentToken) {
            this.clearOptimisticOverride(entityId);
            this.syncEffectiveStates();
          }
          if (this.isConnected && isLatest) {
            const msg = err instanceof Error ? err.message : '调节失败';
            this.showToast(msg, entityId, true);
          }
        });
    };

    const existing = this.sliderThrottles.get(controlKey) ?? {
      timer: null,
      lastSentMs: 0,
      pendingArgs: null,
    };
    this.sliderThrottles.set(controlKey, existing);

    if (commit) {
      if (existing.timer !== null) {
        window.clearTimeout(existing.timer);
        existing.timer = null;
      }
      existing.pendingArgs = null;
      existing.lastSentMs = performance.now();
      dispatchNow(domain, service, payload, token);
      return;
    }

    const now = performance.now();
    const elapsed = now - existing.lastSentMs;
    if (elapsed >= SLIDER_THROTTLE_MS) {
      existing.lastSentMs = now;
      existing.pendingArgs = null;
      dispatchNow(domain, service, payload, token);
    } else {
      existing.pendingArgs = { domain, service, payload };
      if (existing.timer === null) {
        existing.timer = window.setTimeout(() => {
          existing.timer = null;
          if (!this.isConnected || !existing.pendingArgs) return;
          const args = existing.pendingArgs;
          existing.pendingArgs = null;
          existing.lastSentMs = performance.now();
          dispatchNow(args.domain, args.service, args.payload, this.latestIntentTokenByEntity.get(entityId) ?? token);
        }, SLIDER_THROTTLE_MS - elapsed);
      }
    }
  };

  private handleInspectorInvokeService = (
    entityId: string,
    domain: string,
    service: string,
    payload: Record<string, unknown>,
    feedbackText: string,
    optimisticPatch?: {
      state?: string;
      attributes?: Record<string, unknown>;
      reconcileAttributes?: boolean;
    },
  ): void => {
    if (!this._hass) {
      this.showToast('未连接到 Home Assistant', entityId, true);
      return;
    }
    const hass = this._hass;
    const token = optimisticPatch
      ? this.applyOptimisticPatch(entityId, optimisticPatch)
      : ++this.optimisticSeq;
    this.latestIntentTokenByEntity.set(entityId, token);
    this.showToast(feedbackText, entityId, false);

    void this.serviceQueue
      .enqueue(
        {
          entityId,
          domain,
          service,
          serviceData: payload,
          coalesce: false,
        },
        (d, s, data) => hass.callService(d, s, data),
      )
      .then(() => {
        const current = this.optimisticOverrides.get(entityId);
        if (current && current.token === token) {
          current.settled = true;
          const real = this._hass?.states?.[entityId];
          if (
            !real ||
            !isEntityAvailable(real) ||
            doesRealStateMatchOptimistic(real, current.snapshot, {
              exactState: current.exactState,
              patchedAttributes: current.patchedAttributes,
            })
          ) {
            this.clearOptimisticOverride(entityId);
            this.syncEffectiveStates();
          }
        }
      })
      .catch((err) => {
        const isLatest = this.latestIntentTokenByEntity.get(entityId) === token;
        const current = this.optimisticOverrides.get(entityId);
        if (current && current.token === token) {
          this.clearOptimisticOverride(entityId);
          this.syncEffectiveStates();
        }
        if (this.isConnected && isLatest) {
          const msg = err instanceof Error ? err.message : '指令发送失败';
          this.showToast(`${feedbackText}：${msg}`, entityId, true);
        }
      });
  };

  private handleRunQuickAction = (binding: DeviceBindingConfig, qa: QuickActionConfig): void => {
    const states = this.getEffectiveStates();
    const action = resolveQuickAction(binding, qa, states);
    if (action.kind === 'disabled') {
      const reasonText = action.reason === 'missing' ? '未找到实体' : '当前离线';
      this.showToast(`${binding.name} ${qa.label}：${reasonText}`, qa.entity_id ?? binding.entity, true, binding.id);
      return;
    }
    if (action.kind !== 'call-service') return;
    if (action.confirm) {
      void this.openConfirmDialog(binding, action);
      return;
    }
    void this.executeServiceAction(binding, action);
  };

  private handlePlayPlaylist = (binding: DeviceBindingConfig, item: TurntableMediaItem): void => {
    const req = resolveTurntablePlayRequest(binding, item);
    this.handleInspectorInvokeService(
      req.entityId,
      req.domain,
      req.service,
      req.payload,
      `开始播放 ${item.name}`,
      {
        state: 'playing',
        attributes: {
          media_title: item.name,
          ...(req.artist ? { media_artist: req.artist } : {}),
          ...(item.imageUrl ? { entity_picture: item.imageUrl } : {}),
        },
        reconcileAttributes: false,
      },
    );
  };

  private handleInspectorTogglePower = (binding: DeviceBindingConfig): void => {
    const states = this.getEffectiveStates();
    // Temporarily force toggle semantics so switch/light/climate/fan/humidifier power buttons always toggle cleanly.
    const toggleBinding: DeviceBindingConfig = { ...binding, tap_action: 'toggle' };
    const action = resolveBindingAction(toggleBinding, states);
    if (action.kind === 'disabled') {
      const reasonText = action.reason === 'missing' ? '未找到实体' : '当前离线';
      this.showToast(`${binding.name}：${reasonText}`, binding.entity, true, binding.id);
      return;
    }
    if (action.kind !== 'call-service') {
      this.dispatchMoreInfo(binding.entity);
      return;
    }
    if (action.confirm) {
      void this.openConfirmDialog(binding, action);
      return;
    }
    void this.executeServiceAction(binding, action);
  };

  private handleBindingActivate(
    binding: DeviceBindingConfig,
    options?: { alreadyAnimated?: boolean },
  ): void {
    const states = this.getEffectiveStates();
    const state = describeBindingState(binding, states);

    // Single tap never pops up a bottom card: in read-only mode, play 3D interaction and show bubble.
    if (this._config?.read_only) {
      if (!options?.alreadyAnimated) {
        this.engine?.triggerInteraction(binding.id);
      }
      const bubble = binding.note ?? formatAnimateBubble(binding, state);
      this.showSpeechBubble(binding.id, bubble, binding.note ? formatAnimateBubble(binding, state) : undefined);
      return;
    }

    const action = resolveBindingAction(binding, states);

    if (action.kind === 'disabled') {
      const reasonText = action.reason === 'missing' ? '未找到实体' : '当前离线';
      this.showToast(`${binding.name}：${reasonText}`, binding.entity, true, binding.id);
      return;
    }

    if (action.kind === 'more-info' && binding.tap_action === 'more-info') {
      this.dispatchMoreInfo(binding.entity);
      return;
    }

    if (action.kind === 'animate' || action.kind === 'more-info') {
      if (!options?.alreadyAnimated && action.kind === 'animate') {
        this.engine?.triggerInteraction(binding.id);
      }
      const statusHeader = formatAnimateBubble(binding, state);
      if (binding.note) {
        this.showSpeechBubble(binding.id, binding.note, statusHeader);
      } else {
        this.showSpeechBubble(binding.id, statusHeader);
      }
      return;
    }

    if (action.confirm) {
      void this.openConfirmDialog(binding, action);
      return;
    }

    void this.executeServiceAction(binding, action);
  }

  private async openConfirmDialog(
    binding: DeviceBindingConfig,
    action: Extract<BindingAction, { kind: 'call-service' }>,
  ): Promise<void> {
    this._pendingConfirm = { binding, action };
    await this.updateComplete;
    if (!this.isConnected || this._pendingConfirm?.binding.id !== binding.id) return;
    const dialog = this.renderRoot.querySelector<HTMLDialogElement>('dialog.confirm-dialog');
    if (dialog && !dialog.open) {
      dialog.showModal();
    }
  }

  private onConfirmClose = (ev: Event): void => {
    const dialog = ev.currentTarget as HTMLDialogElement;
    const accepted = dialog.returnValue === 'confirm';
    dialog.returnValue = '';
    const pending = this._pendingConfirm;
    this._pendingConfirm = null;

    if (accepted && pending) {
      void this.executeServiceAction(pending.binding, pending.action);
    }
  };

  // Fallback light-dismiss for Safari where `<dialog closedby="any">` is unsupported.
  private isOutsideDialogRect(ev: PointerEvent, dialog: HTMLDialogElement): boolean {
    const r = dialog.getBoundingClientRect();
    return ev.clientX < r.left || ev.clientX > r.right || ev.clientY < r.top || ev.clientY > r.bottom;
  }

  private onConfirmPointerDown = (ev: PointerEvent): void => {
    if ('closedBy' in HTMLDialogElement.prototype) return;
    const dialog = ev.currentTarget as HTMLDialogElement;
    this.dialogPressedOutside = this.isOutsideDialogRect(ev, dialog);
  };

  private onConfirmPointerUp = (ev: PointerEvent): void => {
    if ('closedBy' in HTMLDialogElement.prototype) return;
    const dialog = ev.currentTarget as HTMLDialogElement;
    const outside = this.dialogPressedOutside && this.isOutsideDialogRect(ev, dialog);
    this.dialogPressedOutside = false;
    if (outside && dialog.open) {
      dialog.close('cancel');
    }
  };

  private async executeServiceAction(
    binding: DeviceBindingConfig,
    action: Extract<BindingAction, { kind: 'call-service' }>,
  ): Promise<void> {
    if (!this._hass) {
      this.showToast('未连接到 Home Assistant', binding.entity, true);
      return;
    }
    const hass = this._hass;
    const targetEntityId =
      typeof action.target?.entity_id === 'string' ? action.target.entity_id : binding.entity;
    const currentEffective = this.getEffectiveStates()[targetEntityId];
    const optimistic = createOptimisticSnapshot(currentEffective, action);
    const token = ++this.optimisticSeq;
    const pendingIntent: PendingIntent =
      action.intent === 'turn_on'
        ? 'turn_on'
        : action.intent === 'turn_off'
          ? 'turn_off'
          : 'update';
    this.latestIntentTokenByEntity.set(targetEntityId, token);

    // Apply immediate 3D visual preview while clearly marking UI status as pending ("正在开启/关闭")
    // until matching real Home Assistant state arrives, and surface explicit timeout warnings.
    if (optimistic) {
      this.clearOptimisticOverride(targetEntityId);
      const timer = window.setTimeout(() => {
        const active = this.optimisticOverrides.get(targetEntityId);
        if (!active || active.token !== token) return;
        this.clearOptimisticOverride(targetEntityId);
        this.syncEffectiveStates();
        if (this.isConnected) {
          const realState = describeBindingState(binding, this._hass?.states ?? {});
          this.showToast(
            formatUnconfirmedTimeoutMessage(binding.name, realState),
            targetEntityId,
            true,
            binding.id,
          );
        }
      }, OPTIMISTIC_TIMEOUT_MS);
      this.optimisticOverrides.set(targetEntityId, {
        snapshot: optimistic,
        token,
        timer,
        settled: false,
        exactState: false,
        pendingIntent,
        bindingName: binding.name,
      });
      this.syncEffectiveStates();
    }
    this.showToast(formatActionFeedback(binding.name, action), targetEntityId, false, binding.id);

    try {
      await this.serviceQueue.enqueue(
        {
          entityId: targetEntityId,
          domain: action.domain,
          service: action.service,
          serviceData: { ...action.serviceData, ...action.target },
          coalesce: action.intent === 'turn_on' || action.intent === 'turn_off',
        },
        (domain, service, data) => hass.callService(domain, service, data),
      );
      const current = this.optimisticOverrides.get(targetEntityId);
      if (current && current.token === token) {
        current.settled = true;
        const real = this._hass?.states?.[targetEntityId];
        if (!real || !isEntityAvailable(real) || doesRealStateMatchOptimistic(real, current.snapshot)) {
          this.clearOptimisticOverride(targetEntityId);
          this.syncEffectiveStates();
        }
      }
    } catch (err) {
      const current = this.optimisticOverrides.get(targetEntityId);
      const isLatestIntent = this.latestIntentTokenByEntity.get(targetEntityId) === token;
      if (current && current.token === token) {
        this.clearOptimisticOverride(targetEntityId);
        this.syncEffectiveStates();
      }
      if (this.isConnected && isLatestIntent) {
        const reason = err instanceof Error ? err.message : '指令发送失败';
        this.showToast(`${binding.name}：${reason}`, targetEntityId, true);
      }
    }
  }

  private dispatchMoreInfo(entityId: string): void {
    this.dispatchEvent(
      new CustomEvent('hass-more-info', {
        bubbles: true,
        composed: true,
        detail: { entityId },
      }),
    );
  }

  private announce(message: string, assertive: boolean): void {
    if (this.announceRaf !== null) {
      window.cancelAnimationFrame(this.announceRaf);
      this.announceRaf = null;
    }
    if (assertive) {
      this._assertiveAnnouncement = '';
    } else {
      this._politeAnnouncement = '';
    }
    this.announceRaf = window.requestAnimationFrame(() => {
      this.announceRaf = null;
      if (!this.isConnected) return;
      if (assertive) {
        this._assertiveAnnouncement = message;
      } else {
        this._politeAnnouncement = message;
      }
    });
  }

  private showToast(
    text: string,
    entityId: string | undefined,
    isError: boolean,
    bindingId?: string,
  ): void {
    if (this.toastTimer !== null) {
      window.clearTimeout(this.toastTimer);
    }
    this._toast = { text, entityId, bindingId, isError, open: true };
    this.announce(text, isError);
    this.toastTimer = window.setTimeout(() => {
      this.toastTimer = null;
      const toastEl = this.renderRoot.querySelector<HTMLElement>('.toast');
      if (toastEl && this.shadowRoot?.activeElement && toastEl.contains(this.shadowRoot.activeElement)) {
        (this.shadowRoot.activeElement as HTMLElement).blur();
      }
      this._toast = { text: '', entityId: undefined, bindingId: undefined, isError: false, open: false };
    }, TOAST_DURATION_MS);
  }

  private onKeyDown = (ev: KeyboardEvent): void => {
    if (ev.key !== 'Escape') return;
    if (this._journalOpen && this._journalIndexOpen) {
      ev.preventDefault();
      this._journalIndexOpen = false;
      this.focusJournalSheet();
      return;
    }
    const outcome = resolveEscapeKeyOutcome({
      hasConfirmDialog: Boolean(this._pendingConfirm),
      foreground: this._foreground,
      hasHover: Boolean(this._hoveredTarget),
    });
    if (outcome === 'dismiss_foreground') {
      this.dismissForeground({ restoreFocus: true });
    } else if (outcome === 'clear_hover') {
      this.clearHover();
    }
    if (outcome !== 'native_dialog') {
      this._stageKbdFocus = false;
      const active = this.shadowRoot?.activeElement;
      if (active instanceof HTMLElement && active.classList.contains('stage')) {
        active.blur();
      }
    }
  };

  private onStageKeyDown = (ev: KeyboardEvent): void => {
    if (ev.target !== ev.currentTarget || !this.engine) return;
    switch (ev.key) {
      case 'ArrowLeft':
        ev.preventDefault();
        this.engine.nudgeView(-1, 0);
        break;
      case 'ArrowRight':
        ev.preventDefault();
        this.engine.nudgeView(1, 0);
        break;
      case 'ArrowUp':
        ev.preventDefault();
        this.engine.nudgeView(0, -1);
        break;
      case 'ArrowDown':
        ev.preventDefault();
        this.engine.nudgeView(0, 1);
        break;
      case '+':
      case '=':
        ev.preventDefault();
        this.engine.zoomView('in');
        break;
      case '-':
      case '_':
        ev.preventDefault();
        this.engine.zoomView('out');
        break;
      case '0':
      case 'Home':
        ev.preventDefault();
        this.focusRoom(null, true, true);
        break;
      default:
        break;
    }
  };

  private onMarkerFocus(bindingId: string, ev: FocusEvent): void {
    if (!(ev.currentTarget instanceof HTMLElement) || !ev.currentTarget.matches(':focus-visible')) {
      return;
    }
    this._hoveredTarget = { kind: 'binding', id: bindingId };
    this.engine?.setHoveredTarget(bindingId);
    this.syncMarkerDomTransforms();
  }

  private onMarkerBlur(bindingId: string): void {
    if (this._hoveredTarget?.id === bindingId) {
      this._hoveredTarget = null;
      this.engine?.setHoveredTarget(null);
      this.syncMarkerDomTransforms();
    }
  }

  private onExhibitMarkerFocus(exhibitId: string, ev: FocusEvent): void {
    if (!(ev.currentTarget instanceof HTMLElement) || !ev.currentTarget.matches(':focus-visible')) {
      return;
    }
    this._hoveredTarget = { kind: 'exhibit', id: exhibitId };
    this.engine?.setHoveredTarget(exhibitId);
    this.syncMarkerDomTransforms();
  }

  private onExhibitMarkerBlur(exhibitId: string): void {
    if (this._hoveredTarget?.kind === 'exhibit' && this._hoveredTarget.id === exhibitId) {
      this._hoveredTarget = null;
      this.engine?.setHoveredTarget(null);
      this.syncMarkerDomTransforms();
    }
  }

  private onExhibitMarkerKeyDown(exhibitId: string, ev: KeyboardEvent): void {
    if (ev.key === 'f' || ev.key === 'F') {
      ev.preventDefault();
      ev.stopPropagation();
      this.focusObject(exhibitId, true);
    }
  }

  private onMarkerKeyDown(binding: DeviceBindingConfig, ev: KeyboardEvent): void {
    if (ev.key === 'f' || ev.key === 'F') {
      ev.preventDefault();
      ev.stopPropagation();
      this.focusObject(binding.id, true);
      return;
    }
    if (
      ev.key === 'i' ||
      ev.key === 'I' ||
      ev.key === 'ContextMenu' ||
      (ev.shiftKey && ev.key === 'F10')
    ) {
      ev.preventDefault();
      ev.stopPropagation();
      this.inspectTarget({ kind: 'binding', id: binding.id }, { manageFocus: true, fromUser: true });
    }
  }

  private resolveClosestBindingForPointer(
    clientX: number,
    clientY: number,
    fallback: DeviceBindingConfig,
  ): DeviceBindingConfig {
    const stage = this.renderRoot.querySelector<HTMLElement>('.stage');
    if (!stage || this.displayedMarkers.size === 0) return fallback;
    const rect = stage.getBoundingClientRect();
    const localX = clientX - rect.left;
    const localY = clientY - rect.top;
    const closestId = resolveClosestMarkerHit(
      localX,
      localY,
      this.displayedMarkers.values(),
      fallback.id,
      28,
    );
    return this._config?.diorama.bindings.find((b) => b.id === closestId) ?? fallback;
  }

  private clearMarkerLongPress(): void {
    if (this.markerLongPressTimer !== null) {
      window.clearTimeout(this.markerLongPressTimer);
      this.markerLongPressTimer = null;
    }
    this.markerPressStartPos = null;
  }

  private scheduleSuppressClickReset(): void {
    if (this.markerSuppressCleanupTimer !== null) {
      window.clearTimeout(this.markerSuppressCleanupTimer);
    }
    this.markerSuppressCleanupTimer = window.setTimeout(() => {
      this.markerSuppressCleanupTimer = null;
      this.suppressNextMarkerClick = false;
    }, 400);
  }

  private onMarkerPointerDown(binding: DeviceBindingConfig, ev: PointerEvent): void {
    ev.stopPropagation();
    this.clearMarkerLongPress();
    if (this.markerSuppressCleanupTimer !== null) {
      window.clearTimeout(this.markerSuppressCleanupTimer);
      this.markerSuppressCleanupTimer = null;
    }
    this.markerTapCanceled = false;
    this.suppressNextMarkerClick = false;
    const resolved = this.resolveClosestBindingForPointer(ev.clientX, ev.clientY, binding);
    this.markerPressedBindingId = resolved.id;
    this.markerPressStartPos = { x: ev.clientX, y: ev.clientY };
    this.markerLongPressTimer = window.setTimeout(() => {
      this.markerLongPressTimer = null;
      this.markerPressStartPos = null;
      this.markerTapCanceled = true;
      this.suppressNextMarkerClick = true;
      this.inspectTarget({ kind: 'binding', id: resolved.id }, { fromUser: true });
    }, MARKER_LONG_PRESS_MS);
  }

  private onMarkerPointerMove(ev: PointerEvent): void {
    if (!this.markerPressStartPos) return;
    const dist = Math.hypot(
      ev.clientX - this.markerPressStartPos.x,
      ev.clientY - this.markerPressStartPos.y,
    );
    if (dist > 6) {
      this.clearMarkerLongPress();
      this.markerTapCanceled = true;
      this.suppressNextMarkerClick = true;
    }
  }

  private onMarkerPointerUp(ev: PointerEvent): void {
    ev.stopPropagation();
    if (this.markerPressStartPos) {
      const dist = Math.hypot(
        ev.clientX - this.markerPressStartPos.x,
        ev.clientY - this.markerPressStartPos.y,
      );
      if (dist > 6) {
        this.markerTapCanceled = true;
        this.suppressNextMarkerClick = true;
      }
    }
    this.clearMarkerLongPress();
    if (this.markerTapCanceled) {
      this.markerTapCanceled = false;
      this.scheduleSuppressClickReset();
    }
  }

  private onMarkerPointerCancel(ev: PointerEvent): void {
    ev.stopPropagation();
    this.clearMarkerLongPress();
    this.markerPressedBindingId = null;
    if (this.markerTapCanceled) {
      this.markerTapCanceled = false;
      this.scheduleSuppressClickReset();
    }
  }

  private onMarkerClick(binding: DeviceBindingConfig, ev: MouseEvent): void {
    ev.stopPropagation();
    const pointerType = 'pointerType' in ev ? String((ev as PointerEvent).pointerType ?? '') : '';
    const isPointerClick = pointerType !== '' || ev.detail > 0;
    const resolvedId = isPointerClick
      ? (this.markerPressedBindingId ??
          this.resolveClosestBindingForPointer(ev.clientX, ev.clientY, binding).id)
      : binding.id;
    this.markerPressedBindingId = null;
    if (this.suppressNextMarkerClick) {
      this.suppressNextMarkerClick = false;
      if (this.markerSuppressCleanupTimer !== null) {
        window.clearTimeout(this.markerSuppressCleanupTimer);
        this.markerSuppressCleanupTimer = null;
      }
      if (isPointerClick) {
        return;
      }
    }
    // Route touch/mouse marker clicks straight into the engine's 0ms single-tap handler so
    // pointer interaction shares the exact same path as direct 3D canvas taps.
    if (isPointerClick && this.engine) {
      this.engine.handlePointerTapOnTarget(resolvedId, ev.clientX, ev.clientY);
      return;
    }
    this.handleBindingActivate(binding);
  }

  private renderHoverTag(states: EntityStateMap) {
    const hovered = canShowHoverTag(this._foreground) ? this._hoveredTarget : null;
    if (!hovered) {
      return html`<div class="hover-tag" data-visible="false" aria-hidden="true"></div>`;
    }
    const binding =
      hovered.kind === 'binding'
        ? this._config?.diorama.bindings.find((b) => b.id === hovered.id)
        : undefined;
    const exhibit =
      hovered.kind === 'exhibit'
        ? this._config?.diorama.exhibits.find((e) => e.id === hovered.id)
        : undefined;
    const pendingIntent = binding ? this.optimisticOverrides.get(binding.entity)?.pendingIntent : undefined;
    const cue = formatHoverCue(
      hovered,
      { binding, exhibit },
      states,
      Boolean(this._config?.read_only),
      pendingIntent,
      !this._gestureHintLearned,
    );

    return html`
      <div
        class="hover-tag"
        role="tooltip"
        data-visible="false"
        @pointerenter=${() => {
          this.hoveringTooltip = true;
        }}
        @pointerleave=${() => {
          this.hoveringTooltip = false;
          this.clearHover();
        }}
      >
        ${cue
          ? html`
              <div class="hover-tag-card">
                <div class="hover-tag-row">
                  ${hovered.kind === 'binding'
                    ? html`<span class="status-dot" data-tone=${cue.tone} aria-hidden="true"></span>`
                    : nothing}
                  <span class="hover-tag-name">${cue.title}</span>
                  ${cue.cue ? html`<span class="hover-tag-state">${cue.cue}</span>` : nothing}
                </div>
              </div>
              <span class="floating-arrow hover-tag-arrow" aria-hidden="true"></span>
            `
          : nothing}
      </div>
    `;
  }

  private renderSpeechBubble() {
    const bubble = this._speechBubble;
    const activeToken = this._foreground.kind === 'bubble' ? this._foreground.token : null;
    const focusButton = html`
      <button
        type="button"
        class="speech-bubble-focus-btn"
        aria-label="拉近特写"
        title="拉近特写"
        @pointerdown=${(ev: PointerEvent) => ev.stopPropagation()}
        @click=${(ev: MouseEvent) => {
          ev.stopPropagation();
          this.flyToTarget(bubble.targetId);
        }}
      >
        ${renderFocusZoomGlyph()}
      </button>
    `;

    return html`
      <div
        class="speech-bubble"
        data-visible="false"
        aria-hidden=${bubble.open ? 'false' : 'true'}
        ?inert=${!bubble.open}
      >
        ${bubble.open
          ? html`
              <div
                class="speech-bubble-card"
                data-titled=${bubble.title ? 'true' : 'false'}
                @pointerenter=${() => {
                  this.bubblePointerHovered = true;
                  this.clearBubbleTimer();
                }}
                @pointerleave=${() => {
                  this.bubblePointerHovered = false;
                  if (activeToken !== null) {
                    this.scheduleBubbleAutoDismiss(activeToken);
                  }
                }}
                @focusin=${() => {
                  this.bubbleFocusWithin = true;
                  this.clearBubbleTimer();
                }}
                @focusout=${(ev: FocusEvent) => {
                  const next = ev.relatedTarget;
                  if (next instanceof Node && (ev.currentTarget as HTMLElement).contains(next)) {
                    return;
                  }
                  this.bubbleFocusWithin = false;
                  if (activeToken !== null) {
                    this.scheduleBubbleAutoDismiss(activeToken);
                  }
                }}
              >
                ${bubble.title
                  ? html`
                      <div class="speech-bubble-head">
                        <div class="speech-bubble-title">${bubble.title}</div>
                        ${focusButton}
                      </div>
                      <div class="speech-bubble-body">${bubble.text}</div>
                    `
                  : html`
                      <div class="speech-bubble-body">${bubble.text}</div>
                      ${focusButton}
                    `}
              </div>
              <span class="floating-arrow speech-bubble-arrow" aria-hidden="true"></span>
            `
          : nothing}
      </div>
    `;
  }

  private renderStatusDrawer(
    config: HakoniwaCardConfig,
    states: EntityStateMap,
    envSummary: ReturnType<typeof formatEnvironmentSummary>,
  ) {
    const hasEnv = Boolean(
      envSummary.presenceText || envSummary.temperatureText || envSummary.weatherLabel,
    );
    const bindingGroups = groupBindingsByRoom(config.diorama.rooms, config.diorama.bindings, states);
    const exhibitGroups = groupExhibitsByCategory(config.diorama.exhibits, config.diorama.rooms);
    const hasExhibits = exhibitGroups.length > 0;
    const activeTab = hasExhibits ? this._drawerTab : 'devices';

    const envParts = [
      envSummary.presenceText,
      envSummary.temperatureText ? `室外 ${envSummary.temperatureText}` : null,
      envSummary.humidityText,
      envSummary.weatherLabel,
    ].filter((part): part is string => Boolean(part));

    return html`
      <aside
        id="hakoniwa-status-drawer"
        class="drawer"
        part="drawer"
        role="region"
        aria-label="此刻家中实时状态"
        tabindex="-1"
        data-open=${this._drawerOpen ? 'true' : 'false'}
        ?inert=${!this._drawerOpen}
      >
        <div class="drawer-header">
          ${hasExhibits
            ? html`
                <div class="drawer-tabs" role="tablist" aria-label="抽屉内容分类">
                  <button
                    type="button"
                    id="hakoniwa-drawer-tab-devices"
                    role="tab"
                    class="drawer-tab"
                    aria-selected=${activeTab === 'devices' ? 'true' : 'false'}
                    @click=${() => {
                      this._drawerTab = 'devices';
                    }}
                  >
                    <span>设备</span>
                    <span class="drawer-tab-count">${config.diorama.bindings.length}</span>
                  </button>
                  <button
                    type="button"
                    id="hakoniwa-drawer-tab-exhibits"
                    role="tab"
                    class="drawer-tab"
                    aria-selected=${activeTab === 'exhibits' ? 'true' : 'false'}
                    @click=${() => {
                      this._drawerTab = 'exhibits';
                    }}
                  >
                    <span>收藏</span>
                    <span class="drawer-tab-count">${config.diorama.exhibits.length}</span>
                  </button>
                </div>
              `
            : html`<h3 class="drawer-title">设备 ${config.diorama.bindings.length}</h3>`}
          <button
            type="button"
            class="drawer-close"
            aria-label="关闭实时状态抽屉"
            @click=${(ev: MouseEvent) => {
              void this.toggleDrawer(false, ev.detail === 0);
            }}
          >
            ${renderControlIcon('mdi:close', html`<span aria-hidden="true">×</span>`)}
          </button>
        </div>

        <div class="drawer-body">
          <div
            role="tabpanel"
            aria-labelledby="hakoniwa-drawer-tab-devices"
            ?hidden=${activeTab !== 'devices'}
          >
            ${hasEnv && envParts.length > 0
              ? html`
                  <div class="drawer-env-strip">
                    ${envParts.map((part) => html`<span class="drawer-env-item">${part}</span>`)}
                  </div>
                `
              : nothing}

            ${bindingGroups.length === 0
              ? html`<div class="drawer-empty">尚未绑定 Home Assistant 设备</div>`
              : bindingGroups.map(
                  (group) => html`
                    <section class="drawer-group">
                      <h4 class="drawer-section-title">
                        <span>${group.roomName}</span>
                        ${group.illuminanceLabel
                          ? html`<span class="drawer-section-lux">${group.illuminanceLabel}</span>`
                          : nothing}
                      </h4>
                      <ul
                        class="device-list"
                        data-readonly=${config.read_only ? 'true' : 'false'}
                        role="list"
                      >
                        ${group.bindings.map((binding) => {
                          const state = describeBindingState(binding, states);
                          const formatted = formatBindingStatus(state);
                          const pendingIntent = this.optimisticOverrides.get(binding.entity)?.pendingIntent;
                          const busy = this._busyEntities.has(binding.entity) || Boolean(pendingIntent);
                          const showPowerBtn = isDrawerControllablePowerBinding(binding, state, config.read_only);
                          const isOn = 'on' in state ? state.on : false;
                          const powerTone: 'warm' | 'cool' | 'active' =
                            formatted.tone === 'warm' || formatted.tone === 'cool' ? formatted.tone : 'active';
                          return html`
                            <li
                              class="device-row"
                              @pointerenter=${() => this.engine?.setHoveredBinding(binding.id)}
                              @pointerleave=${() => this.engine?.setHoveredBinding(null)}
                            >
                              <button
                                type="button"
                                class="device-main-btn"
                                data-busy=${busy ? 'true' : 'false'}
                                aria-busy=${busy ? 'true' : 'false'}
                                aria-label=${`查看 ${binding.name} 详情，${pendingIntent ? formatPendingStatusLabel(pendingIntent) : formatted.label}`}
                                @focus=${(ev: FocusEvent) => {
                                  if (
                                    ev.currentTarget instanceof HTMLElement &&
                                    ev.currentTarget.matches(':focus-visible')
                                  ) {
                                    this.engine?.setHoveredBinding(binding.id);
                                  }
                                }}
                                @blur=${() => this.engine?.setHoveredBinding(null)}
                                @click=${(ev: MouseEvent) =>
                                  this.inspectTarget(
                                    { kind: 'binding', id: binding.id },
                                    { manageFocus: ev.detail === 0, fromUser: true },
                                  )}
                              >
                                <span class="device-left">
                                  <span class="domain-badge" data-tone=${formatted.active ? formatted.tone : 'idle'} aria-hidden="true">
                                    ${renderDomainGlyph(state.kind, binding.entity)}
                                  </span>
                                  <span class="device-text">
                                    <span class="device-name">${binding.name}</span>
                                    ${formatted.detail
                                      ? html`<div class="device-sub">${formatted.detail}</div>`
                                      : nothing}
                                  </span>
                                </span>
                                <span class="device-state" data-active=${formatted.active ? 'true' : 'false'}>
                                  ${pendingIntent ? formatPendingStatusLabel(pendingIntent) : formatted.label}
                                </span>
                              </button>
                              ${!config.read_only
                                ? showPowerBtn
                                  ? html`
                                      <button
                                        type="button"
                                        class="device-power-btn"
                                        data-tone=${powerTone}
                                        data-pending=${pendingIntent ? 'true' : 'false'}
                                        aria-pressed=${isOn ? 'true' : 'false'}
                                        aria-label=${`${isOn ? '关闭' : '开启'} ${binding.name}`}
                                        @click=${(ev: MouseEvent) => {
                                          ev.stopPropagation();
                                          const drawerBody = this.renderRoot.querySelector<HTMLElement>('.drawer-body');
                                          const savedScrollTop = drawerBody?.scrollTop ?? 0;
                                          this.handleInspectorTogglePower(binding);
                                          void this.updateComplete.then(() => {
                                            if (drawerBody && drawerBody.isConnected) {
                                              drawerBody.scrollTop = savedScrollTop;
                                            }
                                          });
                                        }}
                                      >
                                        ${renderPowerGlyph()}
                                      </button>
                                    `
                                  : html`<span class="device-row-chevron" aria-hidden="true">›</span>`
                                : nothing}
                            </li>
                          `;
                        })}
                      </ul>
                    </section>
                  `,
                )}
          </div>

          ${hasExhibits
            ? html`
                <div
                  role="tabpanel"
                  aria-labelledby="hakoniwa-drawer-tab-exhibits"
                  ?hidden=${activeTab !== 'exhibits'}
                >
                  ${exhibitGroups.map(
                    (group) => html`
                      <section class="drawer-group">
                        <h4 class="drawer-section-title">
                          <span>${group.category}</span>
                        </h4>
                        <ul class="device-list exhibit-list" role="list">
                          ${group.items.map(
                            ({ exhibit, roomName }) => html`
                              <li
                                class="exhibit-row"
                                @pointerenter=${() => this.engine?.setHoveredTarget(exhibit.id)}
                                @pointerleave=${() => this.engine?.setHoveredTarget(null)}
                              >
                                <button
                                  type="button"
                                  class="exhibit-row-btn"
                                  @focus=${(ev: FocusEvent) => {
                                    if (
                                      ev.currentTarget instanceof HTMLElement &&
                                      ev.currentTarget.matches(':focus-visible')
                                    ) {
                                      this.engine?.setHoveredTarget(exhibit.id);
                                    }
                                  }}
                                  @blur=${() => this.engine?.setHoveredTarget(null)}
                                  @click=${(ev: MouseEvent) => {
                                    const fromKeyboard = ev.detail === 0;
                                    this.dismissForeground({ restoreFocus: false });
                                    this.focusObject(exhibit.id, true);
                                    this.triggerExhibit(exhibit.id);
                                    if (fromKeyboard) {
                                      void this.focusExhibitAfterDrawer(exhibit.id);
                                    }
                                  }}
                                >
                                  <span class="device-name">${exhibit.name}</span>
                                  ${roomName
                                    ? html`<span class="exhibit-row-room">${roomName}</span>`
                                    : nothing}
                                </button>
                              </li>
                            `,
                          )}
                        </ul>
                      </section>
                    `,
                  )}
                </div>
              `
            : nothing}
        </div>
      </aside>
    `;
  }

  private renderJournalSheet(config: HakoniwaCardConfig) {
    const journal = config.journal;
    if (!journal) return nothing;
    const pages = this.getJournalPages(journal);
    const totalPages = pages.length;
    const safeIdx = Math.max(0, Math.min(totalPages - 1, this._journalPage));
    const page = pages[safeIdx]!;
    const triggerExhibitId = journal.trigger_exhibit;

    return html`
      <aside
        id="hakoniwa-journal-sheet"
        class="journal-sheet"
        part="journal"
        role="region"
        aria-labelledby="hakoniwa-journal-title"
        data-open=${this._journalOpen ? 'true' : 'false'}
        ?inert=${!this._journalOpen}
        tabindex="-1"
        @keydown=${(ev: KeyboardEvent) => {
          if (totalPages <= 1 || this._journalIndexOpen) return;
          if (ev.key === 'ArrowLeft' && safeIdx > 0) {
            ev.preventDefault();
            this.navigateJournalPage(safeIdx - 1);
          } else if (ev.key === 'ArrowRight' && safeIdx < totalPages - 1) {
            ev.preventDefault();
            this.navigateJournalPage(safeIdx + 1);
          }
        }}
      >
        <div class="journal-binding">
          <span class="journal-staples" aria-hidden="true">
            <span class="journal-staple"></span>
            <span class="journal-staple"></span>
          </span>
          <div class="journal-binding-row">
            <h3 id="hakoniwa-journal-title" class="journal-pad-title">${journal.title}</h3>
            <div class="journal-binding-actions">
              ${triggerExhibitId
                ? html`
                    <button
                      type="button"
                      class="journal-icon-btn"
                      aria-label="拉近查看便笺本"
                      title="拉近查看便笺本"
                      @click=${() => {
                        this.focusObject(triggerExhibitId, true);
                        this.engine?.triggerInteraction(triggerExhibitId);
                      }}
                    >
                      ${renderFocusZoomGlyph()}
                    </button>
                  `
                : nothing}
              <button
                type="button"
                class="journal-icon-btn"
                aria-label="关闭手账"
                @click=${() => this.dismissForeground({ restoreFocus: true })}
              >
                ${renderControlIcon('mdi:close', '×')}
              </button>
            </div>
          </div>
        </div>

        <div class="journal-perforation" aria-hidden="true"></div>

        <div class="journal-paper">
          ${this._journalIndexOpen && totalPages > 1
            ? html`
                <div class="journal-index" role="list" aria-label="手账目录">
                  ${pages.map(
                    (item, idx) => html`
                      <button
                        type="button"
                        class="journal-index-row"
                        aria-current=${idx === safeIdx ? 'page' : nothing}
                        @click=${() => {
                          this.navigateJournalPage(idx, true);
                        }}
                      >
                        <span class="journal-index-dot" aria-hidden="true"></span>
                        <span class="journal-index-badge">${item.badge}</span>
                        <span class="journal-index-title">${item.title}</span>
                      </button>
                    `,
                  )}
                </div>
              `
            : html`
                <article class="journal-page">
                  <div class="journal-page-stamp">
                    <span class="journal-stamp-dot" aria-hidden="true"></span>
                    <span>${page.badge}</span>
                  </div>
                  <h4 class="journal-page-title">${page.title}</h4>
                  <p class="journal-page-note">${page.note}</p>

                  ${page.target
                    ? html`
                        <div class="journal-page-actions">
                          <button
                            type="button"
                            class="journal-jump-btn"
                            @click=${() => this.visitJournalTarget(page.target!)}
                          >
                            ${renderFocusZoomGlyph()}
                            <span>${page.actionLabel ?? '去看看'}</span>
                          </button>
                        </div>
                      `
                    : nothing}

                  ${page.links && page.links.length > 0
                    ? html`
                        <div class="journal-page-links">
                          ${page.links.map(
                            (link) => html`
                              <a
                                href=${link.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                class="journal-link"
                                >${link.label}<span class="sr-only">（在新标签页打开）</span></a
                              >
                            `,
                          )}
                        </div>
                      `
                    : nothing}
                </article>
              `}
        </div>

        ${totalPages > 1
          ? html`
              <footer class="journal-footer">
                <button
                  type="button"
                  class="journal-nav-btn"
                  ?disabled=${safeIdx <= 0}
                  @click=${() => {
                    const nextIdx = Math.max(0, safeIdx - 1);
                    this.navigateJournalPage(nextIdx, nextIdx === 0);
                  }}
                >
                  上一页
                </button>
                <button
                  type="button"
                  class="journal-counter-btn"
                  aria-expanded=${this._journalIndexOpen ? 'true' : 'false'}
                  aria-label=${this._journalIndexOpen ? '返回当前页' : '展开手账目录'}
                  @click=${() => {
                    this._journalIndexOpen = !this._journalIndexOpen;
                  }}
                >
                  ${this._journalIndexOpen ? '返回正文' : `${safeIdx + 1} / ${totalPages}`}
                </button>
                <button
                  type="button"
                  class="journal-nav-btn"
                  ?disabled=${safeIdx >= totalPages - 1}
                  @click=${() => {
                    const nextIdx = Math.min(totalPages - 1, safeIdx + 1);
                    this.navigateJournalPage(nextIdx, nextIdx === totalPages - 1);
                  }}
                >
                  下一页
                </button>
              </footer>
            `
          : nothing}
      </aside>
    `;
  }

  private renderConfirmDialog() {
    const prompt = this._pendingConfirm
      ? formatConfirmPrompt(this._pendingConfirm.binding.name, this._pendingConfirm.action)
      : null;

    return html`
      <dialog
        class="confirm-dialog"
        part="dialog"
        closedby="any"
        aria-labelledby="hakoniwa-confirm-title"
        @close=${this.onConfirmClose}
        @pointerdown=${this.onConfirmPointerDown}
        @pointerup=${this.onConfirmPointerUp}
      >
        ${prompt
          ? html`
              <h1 id="hakoniwa-confirm-title" class="confirm-heading">${prompt.heading}</h1>
              <p class="confirm-desc">${prompt.description}</p>
              <form method="dialog" class="confirm-actions">
                <button type="submit" value="cancel" class="btn-secondary" autofocus>取消</button>
                <button type="submit" value="confirm" class="btn-danger">${prompt.confirmLabel}</button>
              </form>
            `
          : nothing}
      </dialog>
    `;
  }

  override render() {
    const heightStyle = this._config?.height ? `--_card-height: ${this._config.height}` : '';
    const surface = this._nightSurface ? 'night' : 'day';

    if (this._configError) {
      return html`
        <ha-card class="card-frame" part="card">
          <div class="shell" data-surface=${surface} style=${heightStyle}>
            <div class="state-overlay">
              <div class="state-card">
                <h2 class="state-card-title" data-error="true">箱庭卡片配置有误</h2>
                <p class="state-card-msg">请检查以下字段后刷新卡片：</p>
                <pre class="state-card-code">${this._configError}</pre>
              </div>
            </div>
          </div>
        </ha-card>
      `;
    }

    if (!this._config) {
      return html`
        <ha-card class="card-frame" part="card">
          <div class="shell" data-surface=${surface}>
            <div class="state-overlay">
              <div class="loading-backdrop" aria-hidden="true">
                <slot name="loading-backdrop"></slot>
              </div>
              <div class="loading-pill" role="progressbar" aria-label="等待卡片配置">
                <span class="loading-dot" aria-hidden="true"></span>
                <span>等待卡片配置</span>
              </div>
            </div>
          </div>
        </ha-card>
      `;
    }

    const config = this._config;
    const states = this.getEffectiveStates();
    const envSummary = formatEnvironmentSummary(config.diorama.environment, states);
    const overview = summarizeLiveBindings(config.diorama.bindings, states);
    const allOffline =
      overview.totalCount > 0 && overview.offlineCount === overview.totalCount;

    const activeRoom = this._activeRoomId
      ? config.diorama.rooms.find((r) => r.id === this._activeRoomId) ?? null
      : null;
    const headerTitle = activeRoom ? activeRoom.name : config.title;
    const inspectedBinding =
      this._inspectedTarget?.kind === 'binding'
        ? (config.diorama.bindings.find((b) => b.id === this._inspectedTarget?.id) ?? null)
        : null;
    const inspectedPendingIntent = inspectedBinding
      ? (this.optimisticOverrides.get(inspectedBinding.entity)?.pendingIntent ??
          (inspectedBinding.music_assistant?.player_entity
            ? this.optimisticOverrides.get(inspectedBinding.music_assistant.player_entity)?.pendingIntent
            : undefined))
      : undefined;

    return html`
      <ha-card class="card-frame" part="card">
        <div
          class="shell"
          data-surface=${surface}
          data-show-markers=${this.showMarkers ? 'true' : 'false'}
          data-inspected=${this._inspectedTarget ? 'true' : 'false'}
          style=${heightStyle}
        >
          <div
            class="stage"
            tabindex="0"
            role="region"
            aria-roledescription="交互式箱庭视图"
            aria-label=${config.title ?? 'Hakoniwa 3D/2D 箱庭'}
            aria-describedby="hakoniwa-stage-help"
            data-kbd-focus=${this._stageKbdFocus ? 'true' : 'false'}
            @pointerdown=${() => {
              this.stagePointerDownAt = performance.now();
              this._stageKbdFocus = false;
            }}
            @focus=${(ev: FocusEvent) => {
              const fromPointer = performance.now() - this.stagePointerDownAt < 400;
              this._stageKbdFocus =
                !fromPointer &&
                ev.currentTarget instanceof HTMLElement &&
                ev.currentTarget.matches(':focus-visible');
            }}
            @blur=${() => {
              this._stageKbdFocus = false;
            }}
            @keydown=${this.onStageKeyDown}
          ></div>
          <div class="stage-kbd-hint" data-visible=${this._stageKbdFocus ? 'true' : 'false'} aria-hidden="true">
            ${this._viewMode === '2d'
              ? '方向键平移，+/- 缩放，0 全景'
              : '方向键旋转，+/- 缩放，0 全景'}
          </div>
          <span id="hakoniwa-stage-help" class="sr-only">
            使用方向键旋转或平移视角，按加号或减号缩放，按 0 回到全景。
          </span>
          <span id="hakoniwa-marker-help" class="sr-only">
            按回车或空格操作设备，按 i 或 Shift 加 F10 展开控制条，按 f 聚焦特写。
          </span>
          <span id="hakoniwa-exhibit-help" class="sr-only">
            按回车或空格触发空间展品互动并查看点评，按 f 聚焦特写。
          </span>

          <header class="hud-header">
            <div class="title-block">
              ${headerTitle ? html`<h2 class="title">${headerTitle}</h2>` : nothing}
              ${!activeRoom && config.subtitle
                ? html`<p class="subtitle">${config.subtitle}</p>`
                : nothing}
            </div>

            <div class="telemetry-corner">
              <button
                type="button"
                class="live-trigger"
                aria-label=${`实时状态，${overview.summaryText}`}
                aria-controls="hakoniwa-status-drawer"
                aria-expanded=${this._drawerOpen ? 'true' : 'false'}
                @click=${(ev: MouseEvent) => {
                  void this.toggleDrawer(!this._drawerOpen, ev.detail === 0);
                }}
              >
                <span class="live-dot" data-offline=${allOffline ? 'true' : 'false'} aria-hidden="true"></span>
                <span>${overview.summaryText}</span>
                <span class="live-chevron" aria-hidden="true">›</span>
              </button>
              ${envSummary.compactLine
                ? html`<p class="env-line">${envSummary.compactLine}</p>`
                : nothing}
            </div>
          </header>

          <div class="markers-layer" role="group" aria-label="场景中的设备与展品">
            ${this.renderHoverTag(states)}
            ${this.renderSpeechBubble()}
            ${config.diorama.bindings.map((binding) => {
              const formatted = formatBindingStatus(describeBindingState(binding, states));
              return html`
                <button
                  type="button"
                  class="marker-dot-btn"
                  data-binding-id=${binding.id}
                  data-tone=${formatted.tone}
                  data-visible="false"
                  aria-label=${`${binding.name}，${formatted.label}`}
                  aria-describedby="hakoniwa-marker-help"
                  @focus=${(ev: FocusEvent) => this.onMarkerFocus(binding.id, ev)}
                  @blur=${() => this.onMarkerBlur(binding.id)}
                  @keydown=${(ev: KeyboardEvent) => this.onMarkerKeyDown(binding, ev)}
                  @pointerdown=${(ev: PointerEvent) => this.onMarkerPointerDown(binding, ev)}
                  @pointermove=${(ev: PointerEvent) => this.onMarkerPointerMove(ev)}
                  @pointerup=${(ev: PointerEvent) => this.onMarkerPointerUp(ev)}
                  @pointercancel=${(ev: PointerEvent) => this.onMarkerPointerCancel(ev)}
                  @click=${(ev: MouseEvent) => this.onMarkerClick(binding, ev)}
                  @contextmenu=${(ev: MouseEvent) => {
                    ev.preventDefault();
                    ev.stopPropagation();
                    const resolved = this.resolveClosestBindingForPointer(ev.clientX, ev.clientY, binding);
                    this.inspectTarget({ kind: 'binding', id: resolved.id }, { fromUser: true });
                  }}
                >
                  <span class="marker-dot-core" aria-hidden="true"></span>
                </button>
              `;
            })}
            ${config.diorama.exhibits.map(
              (exhibit) => html`
                <button
                  type="button"
                  class="marker-dot-btn exhibit-marker-btn"
                  data-exhibit-id=${exhibit.id}
                  data-tone="idle"
                  data-visible="false"
                  aria-label=${`${exhibit.name}${exhibit.category ? `，${exhibit.category}` : '，空间展品'}`}
                  aria-describedby="hakoniwa-exhibit-help"
                  @focus=${(ev: FocusEvent) => this.onExhibitMarkerFocus(exhibit.id, ev)}
                  @blur=${() => this.onExhibitMarkerBlur(exhibit.id)}
                  @keydown=${(ev: KeyboardEvent) => this.onExhibitMarkerKeyDown(exhibit.id, ev)}
                  @click=${(ev: MouseEvent) => {
                    ev.stopPropagation();
                    this.triggerExhibit(exhibit.id);
                  }}
                >
                  <span class="marker-dot-core" aria-hidden="true"></span>
                </button>
              `,
            )}
          </div>

          <nav
            class="control-dock"
            part="dock"
            aria-label="房间与视图模式"
          >
            <div class="dock-group dock-rooms" role="group" aria-label="房间与全景">
              <button
                type="button"
                class="dock-tab"
                data-room-id="overview"
                aria-pressed=${this._activeRoomId === null ? 'true' : 'false'}
                @click=${() => this.focusRoom(null, true, true)}
              >
                全景
              </button>
              ${config.diorama.rooms.map(
                (room) => html`
                  <button
                    type="button"
                    class="dock-tab"
                    data-room-id=${room.id}
                    aria-pressed=${this._activeRoomId === room.id ? 'true' : 'false'}
                    @click=${() => this.focusRoom(room.id, true, true)}
                  >
                    ${room.name}
                  </button>
                `,
              )}
            </div>
            <span class="dock-divider dock-mode-divider" aria-hidden="true"></span>
            <div class="dock-group dock-mode-group" role="group" aria-label="视图模式">
              <button
                type="button"
                class="dock-tab mode-tab"
                data-mode="2d"
                aria-pressed=${this._viewMode === '2d' ? 'true' : 'false'}
                @click=${() => this.setViewMode('2d', true, true)}
              >
                2D
              </button>
              <button
                type="button"
                class="dock-tab mode-tab"
                data-mode="3d"
                aria-pressed=${this._viewMode === '3d' ? 'true' : 'false'}
                @click=${() => this.setViewMode('3d', true, true)}
              >
                3D
              </button>
            </div>
            <span class="dock-divider" aria-hidden="true"></span>
            <button
              type="button"
              class="dock-tab view-menu-trigger"
              aria-label="视角控制"
              aria-controls="hakoniwa-view-menu"
              aria-expanded=${this._viewMenuOpen ? 'true' : 'false'}
              @click=${(ev: MouseEvent) => {
                void this.toggleViewMenu(!this._viewMenuOpen, ev.detail === 0);
              }}
            >
              视角
            </button>
          </nav>

          ${this._viewMenuOpen
            ? html`
                <div
                  id="hakoniwa-view-menu"
                  class="view-menu"
                  role="group"
                  aria-label="单指视角控制"
                  data-positioned="false"
                >
                  <div class="view-menu-mode-row" role="group" aria-label="视图模式">
                    <button
                      type="button"
                      class="view-menu-mode-btn"
                      data-mode="2d"
                      aria-pressed=${this._viewMode === '2d' ? 'true' : 'false'}
                      @click=${() => this.setViewMode('2d', true, true)}
                    >
                      2D 平面
                    </button>
                    <button
                      type="button"
                      class="view-menu-mode-btn"
                      data-mode="3d"
                      aria-pressed=${this._viewMode === '3d' ? 'true' : 'false'}
                      @click=${() => this.setViewMode('3d', true, true)}
                    >
                      3D 立体
                    </button>
                  </div>
                  <div class="view-menu-actions">
                    <button
                      type="button"
                      class="view-menu-btn"
                      aria-label="放大视角"
                      @click=${() => this.engine?.zoomView('in')}
                    >
                      ${renderControlIcon('mdi:plus', '+')}
                      <span>放大</span>
                    </button>
                    <button
                      type="button"
                      class="view-menu-btn"
                      aria-label="缩小视角"
                      @click=${() => this.engine?.zoomView('out')}
                    >
                      ${renderControlIcon('mdi:minus', '−')}
                      <span>缩小</span>
                    </button>
                    <button
                      type="button"
                      class="view-menu-btn"
                      aria-label=${this._viewMode === '2d' ? '向左平移' : '向左旋转'}
                      @click=${() => this.engine?.nudgeView(-1, 0)}
                    >
                      ${renderControlIcon(this._viewMode === '2d' ? 'mdi:arrow-left' : 'mdi:rotate-left', '↺')}
                      <span>${this._viewMode === '2d' ? '左移' : '左转'}</span>
                    </button>
                    <button
                      type="button"
                      class="view-menu-btn"
                      aria-label=${this._viewMode === '2d' ? '向右平移' : '向右旋转'}
                      @click=${() => this.engine?.nudgeView(1, 0)}
                    >
                      ${renderControlIcon(this._viewMode === '2d' ? 'mdi:arrow-right' : 'mdi:rotate-right', '↻')}
                      <span>${this._viewMode === '2d' ? '右移' : '右转'}</span>
                    </button>
                    <button
                      type="button"
                      class="view-menu-btn"
                      aria-label="复位全景"
                      @click=${() => {
                        this.engine?.resetView(true);
                        this.dismissForeground({ restoreFocus: false });
                      }}
                    >
                      ${renderControlIcon('mdi:home-outline', '⌂')}
                      <span>复位</span>
                    </button>
                  </div>
                  ${config.journal
                    ? html`
                        <button
                          type="button"
                          class="view-menu-journal-btn"
                          @click=${(ev: MouseEvent) => {
                            this.openJournal(0, {
                              focusExhibit: true,
                              manageFocus: ev.detail === 0,
                            });
                          }}
                        >
                          <span class="journal-trigger-dot" aria-hidden="true"></span>
                          <span>${config.journal.label}</span>
                        </button>
                      `
                    : nothing}
                  <div class="view-menu-legend">
                    ${formatGestureHintText({
                      isTouch: this.isTouchInput(),
                      readOnly: config.read_only,
                      viewMode: this._viewMode,
                    })}
                  </div>
                </div>
              `
            : nothing}

          ${renderInspectorSheet({
            target: this._inspectedTarget,
            binding: inspectedBinding,
            pendingIntent: inspectedPendingIntent,
            states,
            readOnly: config.read_only,
            playlists:
              inspectedBinding && this._maPlaylistsBindingId === inspectedBinding.id
                ? this._maPlaylists
                : [],
            playlistsLoading: Boolean(
              inspectedBinding &&
                this._maPlaylistsBindingId === inspectedBinding.id &&
                this._maLoading,
            ),
            playlistsError:
              inspectedBinding && this._maPlaylistsBindingId === inspectedBinding.id
                ? this._maError
                : null,
            callbacks: {
              onClose: () => this.inspectTarget(null, { restoreFocus: true }),
              onFocus: (binding) => this.flyToTarget(binding.id),
              onTogglePower: this.handleInspectorTogglePower,
              onSliderInput: this.handleInspectorSliderInput,
              onInvokeService: this.handleInspectorInvokeService,
              onRunQuickAction: this.handleRunQuickAction,
              onPlayPlaylist: this.handlePlayPlaylist,
            },
          })}

          <div
            class="toast"
            data-open=${this._toast.open ? 'true' : 'false'}
            data-error=${this._toast.isError ? 'true' : 'false'}
            ?inert=${!this._toast.open}
          >
            ${this._toast.open
              ? html`
                  ${this._toast.isError
                    ? html`<span class="toast-icon" aria-hidden="true">⚠</span>`
                    : nothing}
                  <span>${this._toast.text}</span>
                `
              : nothing}
          </div>

          <div class="sr-only" role="status" aria-live="polite" aria-atomic="true">
            ${this._politeAnnouncement}
          </div>
          <div class="sr-only" role="alert" aria-live="assertive" aria-atomic="true">
            ${this._assertiveAnnouncement}
          </div>

          ${config.journal
            ? html`
                <button
                  type="button"
                  class="journal-trigger"
                  part="journal-trigger"
                  aria-controls="hakoniwa-journal-sheet"
                  aria-expanded=${this._journalOpen ? 'true' : 'false'}
                  aria-hidden=${this._foreground.kind !== 'none' ? 'true' : nothing}
                  ?inert=${this._foreground.kind !== 'none'}
                  data-quiet=${this._foreground.kind !== 'none' ? 'true' : 'false'}
                  @click=${(ev: MouseEvent) => {
                    if (this._journalOpen) {
                      this.dismissForeground({ restoreFocus: ev.detail === 0 });
                    } else {
                      this.openJournal(0, {
                        focusExhibit: true,
                        manageFocus: ev.detail === 0,
                      });
                    }
                  }}
                >
                  <span class="journal-trigger-dot" aria-hidden="true"></span>
                  <span>${config.journal.label}</span>
                </button>
              `
            : nothing}

          ${this._drawerOpen || this._viewMenuOpen || this._journalOpen
            ? html`
                <div
                  class="drawer-backdrop"
                  aria-hidden="true"
                  @pointerdown=${(ev: PointerEvent) => {
                    ev.stopPropagation();
                    ev.preventDefault();
                    this.dismissForeground({ restoreFocus: false });
                  }}
                  @click=${(ev: MouseEvent) => {
                    ev.stopPropagation();
                    ev.preventDefault();
                  }}
                ></div>
              `
            : nothing}
          ${this.renderStatusDrawer(config, states, envSummary)}
          ${this.renderJournalSheet(config)}
          ${this.renderConfirmDialog()}

          ${this._loading && !this.loadedModelUrl
            ? (() => {
                const progress = this._loadProgress ?? formatModelLoadProgress(null);
                return html`
                  <div class="state-overlay">
                    <div class="loading-backdrop" aria-hidden="true">
                      <slot name="loading-backdrop"></slot>
                    </div>
                    <div
                      class="loading-pill"
                      role="progressbar"
                      aria-label="正在加载箱庭模型"
                      aria-valuemin=${progress.percent !== null ? '0' : nothing}
                      aria-valuemax=${progress.percent !== null ? '100' : nothing}
                      aria-valuenow=${progress.percent !== null ? String(progress.percent) : nothing}
                      aria-valuetext=${progress.label}
                    >
                      <span class="loading-dot" aria-hidden="true"></span>
                      <span>${progress.label}</span>
                      ${progress.percent !== null
                        ? html`<span
                            class="loading-progress-bar"
                            aria-hidden="true"
                            style="width:${progress.percent}%"
                          ></span>`
                        : nothing}
                    </div>
                  </div>
                `;
              })()
            : nothing}

          ${this._loadError
            ? html`
                <div class="state-overlay">
                  <div class="state-card">
                    <h2 class="state-card-title" data-error="true">无法加载箱庭模型</h2>
                    <p class="state-card-msg">模型地址：${config.diorama.model}</p>
                    <pre class="state-card-code">${this._loadError}</pre>
                    <div class="state-card-actions">
                      <button
                        type="button"
                        class="btn-secondary"
                        @click=${() => void this.loadConfiguredDiorama()}
                      >
                        重试加载
                      </button>
                    </div>
                  </div>
                </div>
              `
            : nothing}
        </div>
      </ha-card>
    `;
  }
}

interface CustomCardRegistryEntry {
  type: string;
  name: string;
  description: string;
  preview?: boolean;
}

declare global {
  interface Window {
    customCards?: CustomCardRegistryEntry[];
  }
}

export function registerHakoniwaCard(): void {
  if (typeof customElements !== 'undefined' && !customElements.get(HAKONIWA_CARD_TAG)) {
    customElements.define(HAKONIWA_CARD_TAG, HakoniwaCardElement);
  }
  if (typeof window !== 'undefined') {
    window.customCards = window.customCards ?? [];
    if (!window.customCards.some((card) => card.type === HAKONIWA_CARD_TAG)) {
      window.customCards.push({
        type: HAKONIWA_CARD_TAG,
        name: 'Hakoniwa Card',
        description: 'Interactive 3D/2D miniature diorama card for Home Assistant.',
        preview: false,
      });
    }
  }
}
