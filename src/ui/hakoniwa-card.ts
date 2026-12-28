import { LitElement, html, nothing, type PropertyValues } from 'lit';
import { ZodError } from 'zod';
import {
  parseCardConfig,
  type DeviceBindingConfig,
  type HakoniwaCardConfig,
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
import type { SunLightingPlan } from '../scene/lighting.ts';
import { HakoniwaSceneEngine, type ProjectedBindingMarker } from '../scene/engine.ts';
import {
  formatActionFeedback,
  formatBindingStatus,
  formatConfirmPrompt,
  formatEnvironmentSummary,
  groupBindingsByRoom,
  isNightSurface,
  summarizeLiveBindings,
} from './format.ts';
import { EntityServiceQueue } from './service-queue.ts';
import { hakoniwaCardStyles } from './styles.ts';

export const HAKONIWA_CARD_TAG = 'hakoniwa-card';

export interface HomeAssistantLike {
  states: EntityStateMap;
  callService: (
    domain: string,
    service: string,
    serviceData?: Record<string, unknown>,
  ) => Promise<void>;
}

interface ToastState {
  text: string;
  entityId?: string;
  isError: boolean;
  open: boolean;
}

interface PendingConfirm {
  binding: DeviceBindingConfig;
  action: Extract<BindingAction, { kind: 'call-service' }>;
}

const TOAST_DURATION_MS = 2600;
const OPTIMISTIC_TIMEOUT_MS = 6000;
const MARKER_LONG_PRESS_MS = 420;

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
    _drawerOpen: { state: true },
    _hoveredBindingId: { state: true },
    _loading: { state: true },
    _configError: { state: true },
    _loadError: { state: true },
    _toast: { state: true },
    _politeAnnouncement: { state: true },
    _assertiveAnnouncement: { state: true },
    _pendingConfirm: { state: true },
    _busyEntities: { state: true },
  };

  declare showMarkers: boolean;
  declare private _viewMode: ViewportMode;
  declare private _activeRoomId: string | null;
  declare private _nightSurface: boolean;
  declare private _drawerOpen: boolean;
  declare private _hoveredBindingId: string | null;
  declare private _loading: boolean;
  declare private _configError: string | null;
  declare private _loadError: string | null;
  declare private _toast: ToastState;
  declare private _politeAnnouncement: string;
  declare private _assertiveAnnouncement: string;
  declare private _pendingConfirm: PendingConfirm | null;
  declare private _busyEntities: ReadonlySet<string>;

  private _config: HakoniwaCardConfig | null = null;
  private _hass: HomeAssistantLike | undefined;
  private watchedEntityIds = new Set<string>();
  private loadedModelUrl: string | null = null;
  private loadedDioramaSignature: string | null = null;
  private requestedDioramaSignature: string | null = null;
  private cardLoadGeneration = 0;
  private engine: HakoniwaSceneEngine | null = null;
  private latestMarkers = new Map<string, ProjectedBindingMarker>();

  private toastTimer: number | null = null;
  private announceRaf: number | null = null;
  private markerLongPressTimer: number | null = null;
  private markerSuppressCleanupTimer: number | null = null;
  private markerPressStartPos: { x: number; y: number } | null = null;
  private markerTapCanceled = false;
  private suppressNextMarkerClick = false;
  private dialogPressedOutside = false;

  private readonly serviceQueue = new EntityServiceQueue((busy) => {
    if (!this.isConnected) return;
    this._busyEntities = new Set(busy);
  });
  private readonly optimisticOverrides = new Map<
    string,
    { snapshot: EntityStateSnapshot; token: number; timer: number; settled: boolean }
  >();
  private readonly latestIntentTokenByEntity = new Map<string, number>();
  private optimisticSeq = 0;

  constructor() {
    super();
    this.showMarkers = false;
    this._viewMode = '3d';
    this._activeRoomId = null;
    this._nightSurface = false;
    this._drawerOpen = false;
    this._hoveredBindingId = null;
    this._loading = false;
    this._configError = null;
    this._loadError = null;
    this._toast = { text: '', isError: false, open: false };
    this._politeAnnouncement = '';
    this._assertiveAnnouncement = '';
    this._pendingConfirm = null;
    this._busyEntities = new Set();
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

  get hass(): HomeAssistantLike | undefined {
    return this._hass;
  }

  set hass(next: HomeAssistantLike | undefined) {
    const prev = this._hass;
    this._hass = next;
    if (!this._config) return;

    const reconciled = this.reconcileOptimisticOverrides(next?.states);
    if (!reconciled && !this.hasWatchedStateChanged(prev?.states, next?.states)) {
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

      if (!this.engine) {
        this._viewMode = parsed.default_mode;
      } else {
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
    if (changed.has('_hoveredBindingId') || changed.has('_drawerOpen') || changed.has('showMarkers')) {
      this.syncMarkerDomTransforms();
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
          this.showToast(`${room.name} · 模型中未找到节点 ${room.object}`, undefined, true);
        }
      }
      return;
    }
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
    if (announce) {
      this.announce(mode === '2d' ? '已切换到 2D 平面图' : '已切换到 3D 视图', false);
    }
  }

  /** Programmatic helper for dev preview & testing harnesses. */
  setDrawerOpen(open: boolean): void {
    this._drawerOpen = open;
  }

  private async toggleDrawer(open: boolean, manageFocus = true): Promise<void> {
    if (this._drawerOpen === open) return;
    this._drawerOpen = open;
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
    this._hoveredBindingId = bindingId;
    this.engine?.setHoveredBinding(bindingId);
    this.syncMarkerDomTransforms();
  }

  /** Programmatic helper for dev preview & testing harnesses. */
  triggerBindingAction(bindingId: string): void {
    const binding = this._config?.diorama.bindings.find((b) => b.id === bindingId);
    if (binding) {
      this.handleBindingActivate(binding);
    }
  }

  private rebuildWatchedEntities(config: HakoniwaCardConfig): void {
    this.watchedEntityIds.clear();
    const env = config.diorama.environment;
    if (env?.sun_entity) this.watchedEntityIds.add(env.sun_entity);
    if (env?.weather_entity) this.watchedEntityIds.add(env.weather_entity);
    if (env?.person_entity) this.watchedEntityIds.add(env.person_entity);
    for (const binding of config.diorama.bindings) {
      this.watchedEntityIds.add(binding.entity);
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
      callbacks: {
        onHoverBinding: (bindingId) => {
          this._hoveredBindingId = bindingId;
          this.syncMarkerDomTransforms();
        },
        onSelectBinding: (bindingId) => {
          const binding = this._config?.diorama.bindings.find((b) => b.id === bindingId);
          if (binding) {
            this.handleBindingActivate(binding);
          }
        },
        onLongPressBinding: (bindingId) => {
          const binding = this._config?.diorama.bindings.find((b) => b.id === bindingId);
          if (binding) {
            this.dispatchMoreInfo(binding.entity);
          }
        },
        onLightingChange: (plan: SunLightingPlan) => {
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
          this.syncMarkerDomTransforms();
        },
      },
    });

    this._nightSurface = isNightSurface(this.engine.getLightingPlan());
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
    this._loadError = null;
    try {
      await targetEngine.loadDiorama(targetDiorama, this.getEffectiveStates());
      if (gen !== this.cardLoadGeneration || this.engine !== targetEngine) return;
      this.loadedModelUrl = targetDiorama.model;
      this.loadedDioramaSignature = targetSignature;
      this._loading = false;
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
      if (entry.settled && doesRealStateMatchOptimistic(real, entry.snapshot)) {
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

    // Update touch marker dots directly for 60fps orbit tracking without Lit re-renders.
    const dotNodes = this.renderRoot.querySelectorAll<HTMLElement>('.marker-dot-btn[data-binding-id]');
    for (const dot of dotNodes) {
      const id = dot.dataset.bindingId;
      if (!id) continue;
      const m = this.latestMarkers.get(id);
      if (m && m.visible) {
        dot.style.transform = `translate3d(${m.x.toFixed(1)}px, ${m.y.toFixed(1)}px, 0)`;
        dot.dataset.visible = 'true';
      } else {
        dot.dataset.visible = 'false';
      }
    }

    // Update desktop hover tag position with safe edge clamping.
    const hoverTag = this.renderRoot.querySelector<HTMLElement>('.hover-tag');
    if (hoverTag) {
      const m = this._hoveredBindingId ? this.latestMarkers.get(this._hoveredBindingId) : undefined;
      if (m && m.visible && stageWidth > 0 && stageHeight > 0) {
        const clampedX = Math.max(88, Math.min(stageWidth - 88, m.x));
        const clampedY = Math.max(76, Math.min(stageHeight - 76, m.y));
        hoverTag.style.transform = `translate3d(${clampedX.toFixed(1)}px, ${clampedY.toFixed(1)}px, 0)`;
        hoverTag.dataset.visible = 'true';
      } else {
        hoverTag.dataset.visible = 'false';
      }
    }
  }

  private handleBindingActivate(binding: DeviceBindingConfig): void {
    const states = this.getEffectiveStates();
    const action = resolveBindingAction(binding, states);

    if (action.kind === 'disabled') {
      const reasonText = action.reason === 'missing' ? '未找到实体' : '当前离线';
      this.showToast(`${binding.name} · ${reasonText}`, binding.entity, true);
      return;
    }

    if (action.kind === 'more-info') {
      this.dispatchMoreInfo(action.entityId);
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
    const currentEffective = this.getEffectiveStates()[binding.entity];
    const optimistic = createOptimisticSnapshot(currentEffective, action);
    const token = ++this.optimisticSeq;
    this.latestIntentTokenByEntity.set(binding.entity, token);

    // Apply optimistic 3D + UI state and feedback immediately without waiting on network roundtrips.
    if (optimistic) {
      this.clearOptimisticOverride(binding.entity);
      const timer = window.setTimeout(() => {
        const active = this.optimisticOverrides.get(binding.entity);
        if (!active || active.token !== token) return;
        this.clearOptimisticOverride(binding.entity);
        this.syncEffectiveStates();
      }, OPTIMISTIC_TIMEOUT_MS);
      this.optimisticOverrides.set(binding.entity, {
        snapshot: optimistic,
        token,
        timer,
        settled: false,
      });
      this.syncEffectiveStates();
    }
    this.showToast(formatActionFeedback(binding.name, action), binding.entity, false);

    try {
      await this.serviceQueue.enqueue(
        {
          entityId: binding.entity,
          domain: action.domain,
          service: action.service,
          serviceData: { ...action.serviceData, ...action.target },
          coalesce: action.intent === 'turn_on' || action.intent === 'turn_off',
        },
        (domain, service, data) => hass.callService(domain, service, data),
      );
      const current = this.optimisticOverrides.get(binding.entity);
      if (current && current.token === token) {
        current.settled = true;
        const real = this._hass?.states?.[binding.entity];
        if (!real || !isEntityAvailable(real) || doesRealStateMatchOptimistic(real, current.snapshot)) {
          this.clearOptimisticOverride(binding.entity);
          this.syncEffectiveStates();
        }
      }
    } catch (err) {
      const current = this.optimisticOverrides.get(binding.entity);
      const isLatestIntent = this.latestIntentTokenByEntity.get(binding.entity) === token;
      if (current && current.token === token) {
        this.clearOptimisticOverride(binding.entity);
        this.syncEffectiveStates();
      }
      if (this.isConnected && isLatestIntent) {
        const reason = err instanceof Error ? err.message : '指令发送失败';
        this.showToast(`${binding.name} · ${reason}`, binding.entity, true);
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

  private showToast(text: string, entityId: string | undefined, isError: boolean): void {
    if (this.toastTimer !== null) {
      window.clearTimeout(this.toastTimer);
    }
    this._toast = { text, entityId, isError, open: true };
    this.announce(text, isError);
    this.toastTimer = window.setTimeout(() => {
      this.toastTimer = null;
      const toastEl = this.renderRoot.querySelector<HTMLElement>('.toast');
      if (toastEl && this.shadowRoot?.activeElement && toastEl.contains(this.shadowRoot.activeElement)) {
        (this.shadowRoot.activeElement as HTMLElement).blur();
      }
      this._toast = { text: '', entityId: undefined, isError: false, open: false };
    }, TOAST_DURATION_MS);
  }

  private onKeyDown = (ev: KeyboardEvent): void => {
    if (ev.key === 'Escape' && this._drawerOpen && !this._pendingConfirm) {
      void this.toggleDrawer(false, true);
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
    this._hoveredBindingId = bindingId;
    this.engine?.setHoveredBinding(bindingId);
    this.syncMarkerDomTransforms();
  }

  private onMarkerBlur(bindingId: string): void {
    if (this._hoveredBindingId === bindingId) {
      this._hoveredBindingId = null;
      this.engine?.setHoveredBinding(null);
      this.syncMarkerDomTransforms();
    }
  }

  private onMarkerKeyDown(binding: DeviceBindingConfig, ev: KeyboardEvent): void {
    if (
      ev.key === 'i' ||
      ev.key === 'I' ||
      ev.key === 'ContextMenu' ||
      (ev.shiftKey && ev.key === 'F10')
    ) {
      ev.preventDefault();
      ev.stopPropagation();
      this.dispatchMoreInfo(binding.entity);
    }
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
    this.markerPressStartPos = { x: ev.clientX, y: ev.clientY };
    this.markerLongPressTimer = window.setTimeout(() => {
      this.markerLongPressTimer = null;
      this.markerPressStartPos = null;
      this.markerTapCanceled = true;
      this.suppressNextMarkerClick = true;
      this.dispatchMoreInfo(binding.entity);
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
    if (this.markerTapCanceled) {
      this.markerTapCanceled = false;
      this.scheduleSuppressClickReset();
    }
  }

  private onMarkerClick(binding: DeviceBindingConfig, ev: MouseEvent): void {
    ev.stopPropagation();
    const pointerType = 'pointerType' in ev ? String((ev as PointerEvent).pointerType ?? '') : '';
    const isPointerClick = pointerType !== '' || ev.detail > 0;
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
    this.handleBindingActivate(binding);
  }

  private renderHoverTag(states: EntityStateMap) {
    const binding = this._hoveredBindingId
      ? this._config?.diorama.bindings.find((b) => b.id === this._hoveredBindingId)
      : undefined;
    const formatted = binding ? formatBindingStatus(describeBindingState(binding, states)) : null;

    return html`
      <div class="hover-tag" data-visible="false" aria-hidden="true">
        ${binding && formatted
          ? html`
              <div class="hover-tag-card">
                <div class="hover-tag-row">
                  <span class="status-dot" data-tone=${formatted.tone}></span>
                  <span class="hover-tag-name">${binding.name}</span>
                  <span class="hover-tag-state">${formatted.label}</span>
                </div>
                ${formatted.detail
                  ? html`<div class="hover-tag-detail">${formatted.detail}</div>`
                  : nothing}
              </div>
            `
          : nothing}
      </div>
    `;
  }

  private renderStatusDrawer(
    config: HakoniwaCardConfig,
    states: EntityStateMap,
    envSummary: ReturnType<typeof formatEnvironmentSummary>,
    overview: ReturnType<typeof summarizeLiveBindings>,
  ) {
    const hasEnv = Boolean(
      envSummary.presenceText || envSummary.temperatureText || envSummary.weatherLabel,
    );
    const bindingGroups = groupBindingsByRoom(config.diorama.rooms, config.diorama.bindings);

    return html`
      <aside
        id="hakoniwa-status-drawer"
        class="drawer"
        part="drawer"
        role="region"
        aria-labelledby="hakoniwa-drawer-title"
        tabindex="-1"
        data-open=${this._drawerOpen ? 'true' : 'false'}
        ?inert=${!this._drawerOpen}
      >
        <div class="drawer-header">
          <h3 id="hakoniwa-drawer-title" class="drawer-title">此刻家中</h3>
          <button
            type="button"
            class="drawer-close"
            aria-label="关闭实时状态抽屉"
            @click=${() => {
              void this.toggleDrawer(false, true);
            }}
          >
            <span aria-hidden="true">×</span>
          </button>
        </div>

        <div class="drawer-body">
          ${hasEnv
            ? html`
                <div class="drawer-env-grid">
                  <div>
                    <div class="env-col-label">
                      <span class="status-dot" data-tone="active" aria-hidden="true"></span>
                      <span>住户</span>
                    </div>
                    <div class="env-col-value">${envSummary.presenceText ?? '—'}</div>
                    <div class="env-col-sub">${overview.summaryText}</div>
                  </div>
                  <div>
                    <div class="env-col-label">
                      <span class="status-dot" data-tone="idle" aria-hidden="true"></span>
                      <span>室外</span>
                    </div>
                    <div class="env-col-value">${envSummary.temperatureText ?? '—'}</div>
                    <div class="env-col-sub">
                      ${[envSummary.humidityText, envSummary.weatherLabel].filter(Boolean).join(' · ') || '暂无天气数据'}
                    </div>
                  </div>
                </div>
              `
            : nothing}

          ${bindingGroups.length === 0
            ? html`<div class="drawer-empty">尚未绑定 Home Assistant 设备</div>`
            : bindingGroups.map(
                (group) => html`
                  <h4 class="drawer-section-title">${group.roomName}</h4>
                  <ul class="device-list" role="list">
                    ${group.bindings.map((binding) => {
                      const state = describeBindingState(binding, states);
                      const formatted = formatBindingStatus(state);
                      const busy = this._busyEntities.has(binding.entity);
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
                            @focus=${(ev: FocusEvent) => {
                              if (
                                ev.currentTarget instanceof HTMLElement &&
                                ev.currentTarget.matches(':focus-visible')
                              ) {
                                this.engine?.setHoveredBinding(binding.id);
                              }
                            }}
                            @blur=${() => this.engine?.setHoveredBinding(null)}
                            @click=${() => this.handleBindingActivate(binding)}
                          >
                            <span class="device-left">
                              <span class="status-dot" data-tone=${formatted.tone} aria-hidden="true"></span>
                              <span class="device-text">
                                <span class="device-name">${binding.name}</span>
                                ${formatted.detail
                                  ? html`<div class="device-sub">${formatted.detail}</div>`
                                  : nothing}
                              </span>
                            </span>
                            <span class="device-state" data-active=${formatted.active ? 'true' : 'false'}>
                              ${formatted.label}
                            </span>
                          </button>
                          <button
                            type="button"
                            class="device-info-btn"
                            aria-label=${`查看 ${binding.name} 详情`}
                            @click=${() => this.dispatchMoreInfo(binding.entity)}
                          >
                            <span aria-hidden="true">›</span>
                          </button>
                        </li>
                      `;
                    })}
                  </ul>
                `,
              )}
        </div>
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

    return html`
      <ha-card class="card-frame" part="card">
        <div
          class="shell"
          data-surface=${surface}
          data-show-markers=${this.showMarkers ? 'true' : 'false'}
          style=${heightStyle}
        >
          <div
            class="stage"
            tabindex="0"
            role="region"
            aria-roledescription="交互式景箱视图"
            aria-label=${config.title ?? 'Hakoniwa 3D/2D 景箱'}
            aria-describedby="hakoniwa-stage-help"
            @keydown=${this.onStageKeyDown}
          ></div>
          <div class="stage-kbd-hint" aria-hidden="true">
            ${this._viewMode === '2d'
              ? '方向键平移 · +/- 缩放 · 0 全景'
              : '方向键旋转 · +/- 缩放 · 0 全景'}
          </div>
          <span id="hakoniwa-stage-help" class="sr-only">
            使用方向键旋转或平移视角，按加号或减号缩放，按 0 回到全景。
          </span>
          <span id="hakoniwa-marker-help" class="sr-only">
            按回车或空格操作设备，按 i 或 Shift 加 F10 查看详情。
          </span>
          <div class="top-veil" aria-hidden="true"></div>

          <header class="hud-header">
            <div class="title-block">
              ${config.title ? html`<h2 class="title">${config.title}</h2>` : nothing}
              ${config.subtitle ? html`<p class="subtitle">${config.subtitle}</p>` : nothing}
            </div>

            <div class="telemetry-corner">
              <button
                type="button"
                class="live-trigger"
                aria-controls="hakoniwa-status-drawer"
                aria-expanded=${this._drawerOpen ? 'true' : 'false'}
                @click=${() => {
                  void this.toggleDrawer(!this._drawerOpen, true);
                }}
              >
                <span class="live-dot" data-offline=${allOffline ? 'true' : 'false'} aria-hidden="true"></span>
                <span>实时 · ${overview.summaryText}</span>
                <span class="live-chevron" aria-hidden="true">›</span>
              </button>
              ${envSummary.compactLine
                ? html`<p class="env-line">${envSummary.compactLine}</p>`
                : nothing}
            </div>
          </header>

          <div class="markers-layer" role="group" aria-label="场景中的设备">
            ${this.renderHoverTag(states)}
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
                  @contextmenu=${(ev: MouseEvent) => ev.preventDefault()}
                >
                  <span class="marker-dot-core" aria-hidden="true"></span>
                </button>
              `;
            })}
          </div>

          <nav class="control-dock" part="dock" aria-label="房间与视图模式">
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
            <span class="dock-divider" aria-hidden="true"></span>
            <div class="dock-group" role="group" aria-label="视图模式">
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
          </nav>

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
                  ${this._toast.entityId
                    ? html`
                        <button
                          type="button"
                          class="toast-link"
                          @click=${() => {
                            if (this._toast.entityId) this.dispatchMoreInfo(this._toast.entityId);
                          }}
                        >
                          详情
                        </button>
                      `
                    : nothing}
                `
              : nothing}
          </div>

          <div class="sr-only" role="status" aria-live="polite" aria-atomic="true">
            ${this._politeAnnouncement}
          </div>
          <div class="sr-only" role="alert" aria-live="assertive" aria-atomic="true">
            ${this._assertiveAnnouncement}
          </div>

          ${this.renderStatusDrawer(config, states, envSummary, overview)}
          ${this.renderConfirmDialog()}

          ${this._loading && !this.loadedModelUrl
            ? html`
                <div class="state-overlay">
                  <div class="loading-pill" role="progressbar" aria-label="正在加载景箱模型">
                    <span class="loading-dot" aria-hidden="true"></span>
                    <span>正在加载景箱模型…</span>
                  </div>
                </div>
              `
            : nothing}

          ${this._loadError
            ? html`
                <div class="state-overlay">
                  <div class="state-card">
                    <h2 class="state-card-title" data-error="true">无法加载景箱模型</h2>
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
