import { css } from 'lit';

export const hakoniwaCardStyles = css`
  @layer base, theme, layout, components;

  @layer base {
    :host {
      display: block;
      width: 100%;
      height: var(--_host-height, auto);
      --_target-size: 28px;
      container-type: inline-size;
      font-family: -apple-system, BlinkMacSystemFont, 'SF Pro Text', 'PingFang SC',
        'Hiragino Sans GB', 'Noto Sans SC', system-ui, sans-serif;
      -webkit-font-smoothing: antialiased;
      box-sizing: border-box;
    }

    @media (pointer: coarse) {
      :host {
        --_target-size: 44px;
      }
    }

    *,
    *::before,
    *::after {
      box-sizing: border-box;
    }

    button {
      font: inherit;
      color: inherit;
      background: none;
      border: 0;
      margin: 0;
      padding: 0;
      cursor: pointer;
    }

    button:focus-visible {
      outline: 2px solid var(--_focus);
      outline-offset: 2px;
    }

    .stage:focus-visible[data-kbd-focus='true'] {
      outline: 2px solid color-mix(in oklab, var(--_ink) 36%, transparent);
      outline-offset: -3px;
    }

    .stage:focus:not([data-kbd-focus='true']),
    .drawer:focus,
    .drawer:focus-visible {
      outline: none;
    }

    .sr-only {
      position: absolute;
      width: 1px;
      height: 1px;
      padding: 0;
      margin: -1px;
      overflow: hidden;
      clip-path: inset(50%);
      white-space: nowrap;
      border: 0;
    }

    [hidden] {
      display: none !important;
    }
  }

  @layer theme {
    .shell {
      --_bg: var(--hakoniwa-bg, #d9d0c3);
      --_surface: var(--hakoniwa-surface, rgba(253, 251, 247, 0.90));
      --_surface-solid: var(--hakoniwa-surface-solid, #fdfbf7);
      --_ink: var(--hakoniwa-ink, #1f1d1a);
      --_ink-muted: var(--hakoniwa-ink-muted, #4a443c);
      --_ink-subtle: var(--hakoniwa-ink-subtle, #635c52);
      --_hairline: var(--hakoniwa-hairline, rgba(31, 29, 26, 0.12));
      --_hairline-strong: var(--hakoniwa-hairline-strong, rgba(31, 29, 26, 0.24));
      --_hover-bg: rgba(31, 29, 26, 0.06);
      --_active-bg: rgba(31, 29, 26, 0.10);
      --_shadow-dock: 0 8px 26px rgba(38, 31, 22, 0.09), 0 1px 2px rgba(38, 31, 22, 0.05);
      --_shadow-drawer: 0 18px 42px rgba(38, 31, 22, 0.14), 0 2px 6px rgba(38, 31, 22, 0.06);
      --_accent: var(--hakoniwa-accent, #3d6652);
      --_accent-soft: color-mix(in oklab, var(--_accent) 13%, transparent);
      --_warm: #c27236;
      --_cool: #336d85;
      --_alert: #9d2933;
      --_alert-bg: #9d2933;
      --_alert-ink: #ffffff;
      --_focus: #1d4ed8;
      --_halo: rgba(217, 208, 195, 0.78);
      --_mono: 'SF Mono', 'JetBrains Mono', ui-monospace, Menlo, Consolas, monospace;

      color-scheme: light;
      color: var(--_ink);
      background: var(--_bg);
      transition: background-color 0.35s ease, color 0.35s ease;
    }

    .shell[data-surface='night'] {
      --_bg: var(--hakoniwa-night-bg, #22201d);
      --_surface: var(--hakoniwa-night-surface, rgba(31, 30, 28, 0.90));
      --_surface-solid: var(--hakoniwa-night-surface-solid, #22211f);
      --_ink: var(--hakoniwa-night-ink, #f4f1ec);
      --_ink-muted: var(--hakoniwa-night-ink-muted, #bfb8ae);
      --_ink-subtle: var(--hakoniwa-night-ink-subtle, #979086);
      --_hairline: var(--hakoniwa-night-hairline, rgba(244, 241, 236, 0.12));
      --_hairline-strong: var(--hakoniwa-night-hairline-strong, rgba(244, 241, 236, 0.24));
      --_hover-bg: rgba(244, 241, 236, 0.08);
      --_active-bg: rgba(244, 241, 236, 0.14);
      --_shadow-dock: 0 10px 32px rgba(0, 0, 0, 0.44), 0 1px 3px rgba(0, 0, 0, 0.28);
      --_shadow-drawer: 0 24px 56px rgba(0, 0, 0, 0.56), 0 2px 10px rgba(0, 0, 0, 0.30);
      --_accent: var(--hakoniwa-night-accent, #74ba94);
      --_accent-soft: color-mix(in oklab, var(--_accent) 18%, transparent);
      --_warm: #dfa163;
      --_cool: #6bb5d4;
      --_alert: #f4848d;
      --_alert-bg: #b8333f;
      --_alert-ink: #ffffff;
      --_focus: #80b8ff;
      --_halo: rgba(34, 32, 29, 0.82);

      color-scheme: dark;
    }
  }

  @layer layout {
    ha-card.card-frame {
      display: block;
      position: relative;
      width: 100%;
      height: 100%;
      overflow: hidden;
      border-radius: var(--ha-card-border-radius, 12px);
      border: var(--ha-card-border-width, 1px) solid
        var(--ha-card-border-color, var(--divider-color, rgba(31, 29, 26, 0.12)));
      box-shadow: var(--ha-card-box-shadow, none);
      background: transparent;
    }

    .shell {
      position: relative;
      width: 100%;
      height: var(--_card-height, 520px);
      min-height: 360px;
      overflow: hidden;
      user-select: none;
      -webkit-user-select: none;
    }

    .stage {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      touch-action: none;
    }

    /* Top edge veil keeps frameless HUD typography legible even over bright night-lamp close-ups */
    .top-veil {
      position: absolute;
      inset: 0 0 auto 0;
      height: 118px;
      pointer-events: none;
      background: linear-gradient(
        to bottom,
        color-mix(in oklab, var(--_bg) 88%, transparent) 0%,
        color-mix(in oklab, var(--_bg) 48%, transparent) 58%,
        transparent 100%
      );
      opacity: 0.92;
      z-index: 2;
    }

    .shell[data-surface='night'] .top-veil {
      background: linear-gradient(
        to bottom,
        rgba(18, 17, 15, 0.88) 0%,
        rgba(18, 17, 15, 0.56) 56%,
        transparent 100%
      );
      opacity: 1;
    }

    .shell[data-surface='night'] .title,
    .shell[data-surface='night'] .subtitle,
    .shell[data-surface='night'] .live-trigger,
    .shell[data-surface='night'] .env-line {
      text-shadow: 0 1px 6px rgba(0, 0, 0, 0.52);
    }

    .hud-header {
      position: absolute;
      inset: 20px 24px auto 24px;
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 16px;
      pointer-events: none;
      z-index: 5;
    }
  }

  @layer components {
    .title-block {
      min-width: 0;
      max-width: 56%;
    }

    .title {
      margin: 0;
      font-size: 21px;
      font-weight: 600;
      letter-spacing: -0.02em;
      line-height: 1.2;
      color: var(--_ink);
      text-wrap: balance;
    }

    .subtitle {
      margin: 4px 0 0;
      font-size: 12px;
      line-height: 1.4;
      color: var(--_ink-muted);
      font-variant-numeric: tabular-nums;
    }

    .telemetry-corner {
      display: flex;
      flex-direction: column;
      align-items: flex-end;
      gap: 4px;
      pointer-events: auto;
      margin-inline-start: auto;
    }

    .live-trigger {
      display: inline-flex;
      align-items: center;
      gap: 7px;
      min-block-size: max(34px, var(--_target-size));
      min-inline-size: max(34px, var(--_target-size));
      padding: 4px 10px;
      margin-inline-end: -10px;
      border-radius: 999px;
      font-size: 12.5px;
      font-weight: 500;
      line-height: 1.3;
      color: var(--_ink);
      font-variant-numeric: tabular-nums;
      transition: background-color 0.18s ease;
    }

    .live-trigger:hover {
      background: var(--_hover-bg);
    }

    .live-trigger[aria-expanded='true'] {
      background: var(--_active-bg);
    }

    .live-dot {
      width: 7px;
      height: 7px;
      border-radius: 999px;
      background: var(--_accent);
      box-shadow: 0 0 0 3px color-mix(in oklab, var(--_accent) 22%, transparent);
      flex: none;
    }

    .live-dot[data-offline='true'] {
      background: var(--_ink-subtle);
      box-shadow: none;
    }

    .live-chevron {
      font-size: 13px;
      color: var(--_ink-muted);
      transition: transform 0.2s ease;
    }

    .live-trigger[aria-expanded='true'] .live-chevron {
      transform: rotate(90deg);
    }

    .env-line {
      margin: 0;
      font-size: 12px;
      line-height: 1.35;
      color: var(--_ink-muted);
      font-variant-numeric: tabular-nums;
      pointer-events: none;
    }

    .stage-kbd-hint {
      position: absolute;
      left: 50%;
      top: 16px;
      transform: translateX(-50%);
      padding: 5px 12px;
      border-radius: 999px;
      background: var(--_surface);
      border: 1px solid var(--_hairline-strong);
      box-shadow: var(--_shadow-dock);
      font-size: 11.5px;
      color: var(--_ink);
      white-space: nowrap;
      pointer-events: none;
      opacity: 0;
      transition: opacity 0.14s ease;
      z-index: 7;
    }

    .stage-kbd-hint[data-visible='true'] {
      opacity: 1;
    }

    /* Device Markers layer (Dual-Tree DOM controls: keyboard-focusable on desktop, visible dots on touch) */
    .markers-layer {
      position: absolute;
      inset: 0;
      pointer-events: none;
      overflow: hidden;
      z-index: 4;
    }

    .hover-tag {
      position: absolute;
      top: 0;
      left: 0;
      transform: translate3d(-9999px, -9999px, 0);
      pointer-events: none;
      opacity: 0;
      transition: opacity 0.14s ease;
      will-change: transform;
      z-index: 5;
    }

    .hover-tag[data-visible='true'] {
      opacity: 1;
      pointer-events: none;
    }

    .hover-tag-card {
      background: var(--_surface);
      backdrop-filter: blur(14px) saturate(1.1);
      -webkit-backdrop-filter: blur(14px) saturate(1.1);
      border: 1px solid var(--_hairline);
      border-radius: 12px;
      padding: 8px 12px;
      box-shadow: var(--_shadow-dock);
      max-width: min(360px, calc(100cqi - 24px));
      width: max-content;
      box-sizing: border-box;
      white-space: normal;
      position: relative;
    }

    .floating-arrow {
      position: absolute;
      pointer-events: none;
    }

    .hover-tag-arrow {
      width: 1px;
      height: 11px;
      background: var(--_hairline-strong);
      top: 100%;
    }

    .hover-tag[data-placement='bottom'] .hover-tag-arrow {
      top: auto;
      bottom: 100%;
    }

    .hover-tag-row {
      display: flex;
      align-items: center;
      gap: 7px;
      min-width: 0;
      max-width: 100%;
      font-size: 12.5px;
      line-height: 1.3;
      white-space: nowrap;
    }

    .hover-tag-name {
      font-weight: 500;
      color: var(--_ink);
      min-width: 0;
      flex: 0 1 auto;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .hover-tag-state {
      color: var(--_ink-muted);
      font-family: var(--_mono);
      font-size: 11.5px;
      font-variant-numeric: tabular-nums;
      flex: none;
    }

    .gesture-hint-pill {
      position: absolute;
      left: 50%;
      bottom: calc(70px + env(safe-area-inset-bottom, 0px));
      transform: translateX(-50%);
      display: inline-flex;
      align-items: center;
      gap: 8px;
      padding: 5px 8px 5px 14px;
      max-width: calc(100% - 28px);
      border-radius: 999px;
      background: var(--_surface);
      backdrop-filter: blur(14px) saturate(1.1);
      -webkit-backdrop-filter: blur(14px) saturate(1.1);
      border: 1px solid var(--_hairline);
      box-shadow: var(--_shadow-dock);
      font-size: 11.5px;
      line-height: 1.35;
      color: var(--_ink-muted);
      z-index: 6;
    }

    .gesture-hint-text {
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .gesture-hint-close {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 22px;
      height: 22px;
      border-radius: 999px;
      color: var(--_ink-subtle);
      font-size: 13px;
      line-height: 1;
      flex: none;
      transition: background-color 0.14s ease, color 0.14s ease;
    }

    .gesture-hint-close:hover {
      background: var(--_hover-bg);
      color: var(--_ink);
    }

    .marker-dot-btn {
      position: absolute;
      top: 0;
      left: 0;
      width: 28px;
      height: 28px;
      margin: -14px 0 0 -14px;
      display: flex;
      align-items: center;
      justify-content: center;
      border-radius: 999px;
      opacity: 0;
      pointer-events: none;
      will-change: transform;
      touch-action: none;
      transition: opacity 0.14s ease;
    }

    .marker-dot-btn:focus-visible {
      opacity: 1;
      pointer-events: auto;
    }

    /* Visual device dots stay non-intercepting so 1-finger orbits and 2-finger pinch/pan always
       reach CameraControls natively; canvas hit-testing matches closest decluttered dot center. */
    .shell[data-show-markers='true'] .marker-dot-btn {
      opacity: 1;
      pointer-events: none;
    }

    @media (pointer: coarse) {
      .marker-dot-btn {
        width: 44px;
        height: 44px;
        margin: -22px 0 0 -22px;
        opacity: 1;
        pointer-events: none;
      }
    }

    /* Exhibits stay keyboard-focusable without cluttering touch screens with persistent dots. */
    .shell .exhibit-marker-btn,
    .shell[data-show-markers='true'] .exhibit-marker-btn {
      opacity: 0;
      pointer-events: none;
    }

    .shell .exhibit-marker-btn:focus-visible {
      opacity: 1;
      pointer-events: auto;
    }

    .marker-dot-btn[data-visible='false'] {
      visibility: hidden;
      pointer-events: none;
    }

    .marker-dot-core {
      width: 11px;
      height: 11px;
      border-radius: 999px;
      border: 2px solid var(--_surface-solid);
      background: var(--_ink-subtle);
      box-shadow: 0 2px 6px rgba(0, 0, 0, 0.22);
      transition: transform 0.16s ease, background-color 0.2s ease, box-shadow 0.2s ease;
    }

    .marker-dot-btn:active .marker-dot-core {
      transform: scale(1.25);
    }

    .marker-dot-btn[data-tone='warm'] .marker-dot-core {
      background: var(--_warm);
      box-shadow: 0 0 0 4px color-mix(in oklab, var(--_warm) 28%, transparent), 0 2px 6px rgba(0, 0, 0, 0.2);
    }

    .marker-dot-btn[data-tone='active'] .marker-dot-core {
      background: var(--_accent);
      box-shadow: 0 0 0 4px color-mix(in oklab, var(--_accent) 26%, transparent), 0 2px 6px rgba(0, 0, 0, 0.2);
    }

    .marker-dot-btn[data-tone='cool'] .marker-dot-core {
      background: var(--_cool);
      box-shadow: 0 0 0 4px color-mix(in oklab, var(--_cool) 26%, transparent), 0 2px 6px rgba(0, 0, 0, 0.2);
    }

    .marker-dot-btn[data-tone='alert'] .marker-dot-core {
      background: var(--_alert);
      box-shadow: 0 0 0 4px color-mix(in oklab, var(--_alert) 26%, transparent), 0 2px 6px rgba(0, 0, 0, 0.2);
    }

    .marker-dot-btn[data-tone='offline'] .marker-dot-core {
      background: transparent;
      border: 1.5px dashed var(--_ink-subtle);
      box-shadow: none;
    }

    /* Status Indicator dot shared by hover tag & drawer */
    .status-dot {
      width: 7px;
      height: 7px;
      border-radius: 999px;
      flex: none;
      background: transparent;
      border: 1.5px solid var(--_ink-subtle);
    }

    .status-dot[data-tone='active'] {
      background: var(--_accent);
      border-color: var(--_accent);
    }

    .status-dot[data-tone='warm'] {
      background: var(--_warm);
      border-color: var(--_warm);
    }

    .status-dot[data-tone='cool'] {
      background: var(--_cool);
      border-color: var(--_cool);
    }

    .status-dot[data-tone='alert'] {
      background: var(--_alert);
      border-color: var(--_alert);
    }

    .status-dot[data-tone='offline'] {
      background: transparent;
      border: 1.5px dashed var(--_ink-subtle);
      opacity: 0.65;
    }

    /* Bottom Floating Control Dock (rooms + 2D / 3D two-segment pill) */
    .control-dock {
      position: absolute;
      left: 50%;
      bottom: calc(18px + env(safe-area-inset-bottom, 0px));
      transform: translateX(-50%) translateY(0);
      display: inline-flex;
      align-items: center;
      min-block-size: 40px;
      padding: 4px 12px;
      border-radius: 999px;
      background: var(--_surface);
      backdrop-filter: blur(16px) saturate(1.1);
      -webkit-backdrop-filter: blur(16px) saturate(1.1);
      border: 1px solid var(--_hairline);
      box-shadow: var(--_shadow-dock);
      z-index: 6;
      max-width: calc(100% - 24px);
      opacity: 1;
      transition: transform 0.22s ease-out, opacity 0.18s ease;
    }

    .view-menu {
      position: absolute;
      top: 0;
      left: 0;
      display: flex;
      flex-direction: column;
      align-items: stretch;
      gap: 6px;
      padding: 6px 8px 8px;
      max-width: calc(100% - 24px);
      border-radius: 14px;
      background: var(--_surface-solid);
      border: 1px solid var(--_hairline-strong);
      box-shadow: var(--_shadow-drawer);
      z-index: 9;
      opacity: 0;
      transition: opacity 0.14s ease;
    }

    .view-menu-mode-row {
      display: none;
      grid-template-columns: 1fr 1fr;
      gap: 4px;
      padding: 3px;
      border-radius: 10px;
      background: var(--_hover-bg);
    }

    .view-menu-mode-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-block-size: max(32px, var(--_target-size));
      padding: 0 10px;
      border-radius: 7px;
      font-size: 12px;
      font-weight: 500;
      color: var(--_ink-muted);
      transition: background-color 0.14s ease, color 0.14s ease;
    }

    .view-menu-mode-btn[aria-pressed='true'] {
      background: var(--_surface-solid);
      color: var(--_ink);
      box-shadow: 0 1px 3px rgba(0, 0, 0, 0.12);
    }

    .view-menu-actions {
      display: inline-flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: center;
      gap: 4px;
    }

    .view-menu-legend {
      padding: 6px 8px 2px;
      border-top: 1px solid var(--_hairline);
      font-size: 11px;
      line-height: 1.4;
      color: var(--_ink-subtle);
      text-align: center;
      white-space: nowrap;
    }

    .view-menu[data-positioned='true'] {
      opacity: 1;
    }

    .view-menu-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 4px;
      min-block-size: max(38px, var(--_target-size));
      min-inline-size: max(38px, var(--_target-size));
      padding: 0 9px;
      border-radius: 8px;
      font-size: 12px;
      font-weight: 500;
      color: var(--_ink);
      white-space: nowrap;
      transition: background-color 0.14s ease;
    }

    .view-menu-btn:hover {
      background: var(--_hover-bg);
    }

    .dock-group {
      display: inline-flex;
      align-items: center;
      gap: 2px;
      flex: none;
    }

    .dock-group.dock-rooms {
      flex: 0 1 auto;
      min-inline-size: 0;
      overflow-x: auto;
      scrollbar-width: none;
    }

    .dock-group.dock-rooms::-webkit-scrollbar {
      display: none;
    }

    .dock-divider {
      width: 1px;
      height: 16px;
      background: var(--_hairline-strong);
      margin: 0 10px;
      flex: none;
    }

    .dock-tab {
      position: relative;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-block-size: max(34px, var(--_target-size));
      min-inline-size: max(36px, var(--_target-size));
      padding: 0 10px;
      border-radius: 6px;
      font-size: 12.5px;
      font-weight: 500;
      color: var(--_ink-muted);
      white-space: nowrap;
      flex: none;
      transition: color 0.16s ease, background-color 0.16s ease;
    }

    .dock-tab:hover {
      color: var(--_ink);
      background: var(--_hover-bg);
    }

    .dock-tab[aria-pressed='true'] {
      color: var(--_ink);
    }

    .dock-tab[aria-pressed='true']::after {
      content: '';
      position: absolute;
      left: 9px;
      right: 9px;
      bottom: 4px;
      height: 1.5px;
      border-radius: 1px;
      background: var(--_ink);
    }

    .dock-tab.mode-tab {
      font-family: var(--_mono);
      font-size: 12px;
      letter-spacing: 0.02em;
    }

    @media (pointer: coarse) {
      .control-dock {
        min-block-size: 48px;
        padding: 2px 10px;
      }

      .dock-tab[aria-pressed='true']::after {
        bottom: 6px;
      }
    }

    /* Pause live backdrop blur during touch camera gestures so mobile WebGL stays 60fps. */
    .shell.is-interacting .control-dock,
    .shell.is-interacting .hover-tag-card,
    .shell.is-interacting .inspector-sheet,
    .shell.is-interacting .speech-bubble-card {
      backdrop-filter: none;
      -webkit-backdrop-filter: none;
      background: var(--_surface-solid);
    }

    /* 3D-anchored transient speech / status bubble */
    .speech-bubble {
      position: absolute;
      top: 0;
      left: 0;
      transform: translate3d(-9999px, -9999px, 0);
      pointer-events: none;
      opacity: 0;
      transition: opacity 0.18s ease-out;
      will-change: transform;
      z-index: 5;
    }

    .speech-bubble[data-visible='true'] {
      opacity: 1;
    }

    .speech-bubble[data-visible='true'] .speech-bubble-card {
      pointer-events: auto;
    }

    .speech-bubble-card {
      display: flex;
      align-items: center;
      gap: 10px;
      background: var(--_surface);
      backdrop-filter: blur(16px) saturate(1.18);
      -webkit-backdrop-filter: blur(16px) saturate(1.18);
      border: 1px solid var(--_hairline-strong);
      border-radius: 14px;
      padding: 8px 9px 8px 14px;
      box-shadow: var(--_shadow-dock);
      font-size: 12.5px;
      line-height: 1.45;
      color: var(--_ink);
      width: max-content;
      max-width: min(304px, calc(100cqi - 24px));
      box-sizing: border-box;
      white-space: normal;
      overflow-wrap: anywhere;
      text-wrap: pretty;
      position: relative;
    }

    .speech-bubble-card[data-titled='true'] {
      flex-direction: column;
      align-items: stretch;
      gap: 5px;
      padding: 10px 12px 11px 14px;
    }

    .speech-bubble-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
    }

    .speech-bubble-focus-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-block-size: max(26px, var(--_target-size));
      padding: 0 9px;
      border-radius: 999px;
      background: var(--_hover-bg);
      color: var(--_ink-muted);
      font-size: 11.5px;
      font-weight: 500;
      line-height: 1;
      white-space: nowrap;
      flex: none;
      transition: background-color 0.14s ease, color 0.14s ease, scale 0.12s ease;
    }

    .speech-bubble-focus-btn:hover {
      background: var(--_active-bg);
      color: var(--_ink);
    }

    .speech-bubble-focus-btn[data-active='true'] {
      background: var(--_accent-soft);
      color: var(--_accent);
    }

    .speech-bubble-focus-btn:active {
      scale: 0.96;
    }

    .speech-bubble-title {
      font-size: 12.5px;
      font-weight: 600;
      line-height: 1.3;
      color: var(--_ink);
      min-width: 0;
    }

    .speech-bubble-body {
      font-size: 12.5px;
      line-height: 1.45;
      color: var(--_ink-muted);
      min-width: 0;
      flex: 1;
    }

    .speech-bubble-card[data-titled='false'] .speech-bubble-body {
      font-weight: 500;
      color: var(--_ink);
    }

    /* CRAP-aligned non-blocking Inspector Sheet: strong 20px left/right axes, clear primary vs secondary hierarchy */
    .inspector-sheet {
      position: absolute;
      top: 86px;
      right: 20px;
      width: min(320px, calc(100% - 40px));
      max-height: calc(100% - 164px);
      display: flex;
      flex-direction: column;
      background: var(--_surface);
      backdrop-filter: blur(24px) saturate(1.25);
      -webkit-backdrop-filter: blur(24px) saturate(1.25);
      border: 1px solid var(--_hairline);
      border-radius: 16px;
      box-shadow: var(--_shadow-drawer), inset 0 1px 0 rgba(255, 255, 255, 0.08);
      overflow: hidden;
      opacity: 0;
      transform: translateY(-6px) scale(0.985);
      pointer-events: none;
      z-index: 8;
      transition: transform 0.24s ease-out, opacity 0.18s ease-out;
      transition-timing-function: linear(0, 0.38, 0.78, 0.96, 1.015, 1.005, 1), ease-out;
    }

    .shell:not([data-surface='night']) .inspector-sheet {
      box-shadow: var(--_shadow-drawer), inset 0 1px 0 rgba(255, 255, 255, 0.72);
    }

    .inspector-sheet[data-open='true'] {
      opacity: 1;
      transform: translateY(0) scale(1);
      pointer-events: auto;
    }

    .inspector-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 16px 20px 0;
    }

    .inspector-title {
      margin: 0;
      font-size: 15px;
      font-weight: 600;
      letter-spacing: -0.01em;
      color: var(--_ink);
      line-height: 1.3;
      min-width: 0;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .focus-back-btn {
      pointer-events: auto;
      display: inline-flex;
      align-items: center;
      gap: 4px;
      margin-top: 6px;
      padding: 4px 10px;
      min-block-size: max(28px, var(--_target-size));
      border-radius: 999px;
      background: var(--_surface);
      border: 1px solid var(--_hairline-strong);
      box-shadow: var(--_shadow-dock);
      font-size: 12px;
      font-weight: 500;
      color: var(--_ink);
      backdrop-filter: blur(12px);
      -webkit-backdrop-filter: blur(12px);
      transition: background-color 0.14s ease, border-color 0.14s ease;
    }

    .focus-back-btn:hover {
      background: var(--_surface-solid);
    }

    .inspector-header-actions {
      display: flex;
      align-items: center;
      gap: 2px;
      margin-inline-end: -9px;
      flex: none;
    }

    .inspector-icon-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-block-size: max(32px, var(--_target-size));
      min-inline-size: max(32px, var(--_target-size));
      border-radius: 8px;
      font-size: 15px;
      color: var(--_ink-subtle);
      flex: none;
      transition: background-color 0.14s ease, color 0.14s ease, scale 0.12s ease;
    }

    .inspector-icon-btn[data-active='true'] {
      background: var(--_accent-soft);
      color: var(--_accent);
    }

    .ha-ctrl-icon {
      --mdc-icon-size: 16px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      line-height: 1;
    }

    ha-control-slider.hakoniwa-ha-slider {
      display: block;
      inline-size: 100%;
      margin-top: 6px;
      --control-slider-thickness: 28px;
      --control-slider-border-radius: 9px;
      --control-slider-color: var(--_accent);
      --control-slider-background: var(--_hairline-strong);
      --control-slider-background-opacity: 0.42;
    }

    .slider-bare ha-control-slider.hakoniwa-ha-slider {
      margin-top: 0;
    }

    ha-control-slider.hakoniwa-ha-slider[data-variant='brightness'] {
      --control-slider-color: var(--_warm);
    }

    .slider-compact ha-control-slider.hakoniwa-ha-slider {
      --control-slider-thickness: 24px;
      --control-slider-border-radius: 8px;
    }

    .inspector-icon-btn:hover {
      background: var(--_hover-bg);
      color: var(--_ink);
    }

    .inspector-icon-btn:active,
    .insp-switch:active,
    .insp-pill:active,
    .stepper-btn:active,
    .transport-btn:active,
    .rgb-swatch:active,
    .cover-tile:active {
      scale: 0.97;
    }

    .inspector-body {
      overflow-y: auto;
      overscroll-behavior: contain;
      padding: 14px 20px 20px;
      display: flex;
      flex-direction: column;
      gap: 18px;
    }

    .inspector-controls {
      display: flex;
      flex-direction: column;
      gap: 18px;
    }

    .insp-group {
      display: flex;
      flex-direction: column;
      gap: 10px;
    }

    .insp-secondary {
      gap: 8px;
    }

    .hero-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
    }

    .hero-status {
      display: flex;
      align-items: baseline;
      flex-wrap: wrap;
      gap: 8px;
      min-width: 0;
    }

    .hero-readout {
      font-size: 26px;
      font-weight: 600;
      letter-spacing: -0.025em;
      line-height: 1.1;
      font-family: var(--_mono);
      font-variant-numeric: tabular-nums;
      color: var(--_ink);
    }

    .hero-readout[data-muted='true'] {
      color: var(--_ink-subtle);
      font-family: inherit;
      font-size: 20px;
      font-weight: 500;
      letter-spacing: -0.01em;
    }

    .hero-readout[data-pending='true'] {
      color: var(--_warm);
      font-family: inherit;
      font-size: 16px;
      font-weight: 500;
    }

    .hero-sub {
      font-size: 12px;
      color: var(--_ink-subtle);
      font-family: var(--_mono);
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }

    .insp-switch {
      display: inline-flex;
      align-items: center;
      justify-content: flex-end;
      min-block-size: max(32px, var(--_target-size));
      min-inline-size: max(44px, var(--_target-size));
      padding: 0;
      flex: none;
    }

    .insp-switch-track {
      position: relative;
      display: inline-flex;
      align-items: center;
      width: 44px;
      height: 26px;
      padding: 3px;
      border-radius: 999px;
      background: var(--_active-bg);
      border: 1px solid var(--_hairline-strong);
      transition: background-color 0.18s ease, border-color 0.18s ease;
    }

    .insp-switch-thumb {
      width: 18px;
      height: 18px;
      border-radius: 999px;
      background: #ffffff;
      box-shadow: 0 1px 3px rgba(0, 0, 0, 0.28);
      transform: translateX(0);
      transition: transform 0.18s cubic-bezier(0.22, 1, 0.36, 1);
    }

    .insp-switch[aria-checked='true'] .insp-switch-track {
      border-color: transparent;
    }

    .insp-switch[aria-checked='true'][data-tone='warm'] .insp-switch-track {
      background: var(--_warm);
    }

    .insp-switch[aria-checked='true'][data-tone='cool'] .insp-switch-track {
      background: var(--_cool);
    }

    .insp-switch[aria-checked='true'][data-tone='active'] .insp-switch-track {
      background: var(--_accent);
    }

    .insp-switch[aria-checked='true'] .insp-switch-thumb {
      transform: translateX(18px);
    }

    .inspector-row {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 8px;
    }

    .power-icon {
      width: 14px;
      height: 14px;
      flex: none;
    }

    .rail-label {
      font-size: 11.5px;
      color: var(--_ink-subtle);
      white-space: nowrap;
      flex: none;
      margin-inline-end: 2px;
    }

    .telemetry-chip {
      display: inline-flex;
      align-items: center;
      min-block-size: 28px;
      padding: 0 9px;
      border-radius: 999px;
      background: var(--_hover-bg);
      font-size: 11.5px;
      font-family: var(--_mono);
      font-variant-numeric: tabular-nums;
      color: var(--_ink-muted);
      white-space: nowrap;
      flex: none;
    }

    /* Native accessible range slider (Modern Web Guidance compliant: generous touch area, separate WebKit/Firefox pseudo-elements) */
    .slider-field {
      flex: 1;
      min-width: 0;
      width: 100%;
      display: flex;
      flex-direction: column;
      gap: 4px;
      transition: opacity 0.18s ease;
    }

    .slider-field[data-dimmed='true'] {
      opacity: 0.62;
    }

    .slider-field[data-dimmed='true'] input.hakoniwa-slider:not([data-variant='kelvin']) {
      --_track-fill: color-mix(in oklab, var(--_ink-subtle) 42%, transparent);
    }

    .slider-field[data-dimmed='true'] ha-control-slider.hakoniwa-ha-slider {
      --control-slider-color: var(--_ink-subtle);
    }

    .slider-label-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      font-size: 12px;
      color: var(--_ink-muted);
    }

    .slider-value {
      font-family: var(--_mono);
      font-variant-numeric: tabular-nums;
      color: var(--_ink);
      font-weight: 500;
    }

    input.hakoniwa-slider {
      --slider-track-size: 8px;
      --slider-thumb-size: 18px;
      --_track-fill: var(--_accent);
      --_track-bg: var(--_hairline-strong);
      --_progress: calc(progress(var(--control-value), var(--attr-min), var(--attr-max)) * 100%);

      appearance: none;
      -webkit-appearance: none;
      inline-size: 100%;
      block-size: 36px;
      margin: -4px 0;
      padding: 0;
      border: 0;
      background: transparent;
      cursor: pointer;
      touch-action: pan-y;
    }

    @media (pointer: coarse) {
      input.hakoniwa-slider {
        block-size: 44px;
      }
    }

    input.hakoniwa-slider[data-prominence='hero'] {
      --slider-track-size: 24px;
      --slider-thumb-size: 24px;
      block-size: 32px;
      margin: 0;
    }

    @media (pointer: coarse) {
      input.hakoniwa-slider[data-prominence='hero'] {
        block-size: 44px;
      }
    }

    input.hakoniwa-slider[data-variant='brightness'] {
      --_track-fill: var(--_warm);
    }

    @supports not (opacity: progress(1, 0, 100)) {
      input.hakoniwa-slider {
        --_progress: var(--_slider-pct, 50%);
      }
    }

    input.hakoniwa-slider:focus-visible {
      outline: 2px solid var(--_focus);
      outline-offset: 2px;
      border-radius: 8px;
    }

    input.hakoniwa-slider::-webkit-slider-runnable-track {
      block-size: var(--slider-track-size);
      border: 0;
      border-radius: 999px;
      background: linear-gradient(
        to right,
        var(--_track-fill) 0%,
        var(--_track-fill) var(--_progress),
        var(--_track-bg) var(--_progress),
        var(--_track-bg) 100%
      );
    }

    input.hakoniwa-slider[data-prominence='hero']::-webkit-slider-runnable-track {
      border-radius: 9px;
    }

    input.hakoniwa-slider[data-variant='kelvin']::-webkit-slider-runnable-track {
      background: linear-gradient(to right, #e5a365 0%, #f3e6cf 52%, #9dc1e6 100%);
    }

    input.hakoniwa-slider::-webkit-slider-thumb {
      -webkit-appearance: none;
      appearance: none;
      inline-size: var(--slider-thumb-size);
      block-size: var(--slider-thumb-size);
      margin-block-start: calc((var(--slider-track-size) - var(--slider-thumb-size)) / 2);
      border-radius: 999px;
      background: #ffffff;
      border: 1.5px solid rgba(31, 29, 26, 0.28);
      box-shadow: 0 2px 6px rgba(0, 0, 0, 0.26);
      transition: transform 0.14s ease;
    }

    input.hakoniwa-slider[data-prominence='hero']::-webkit-slider-thumb {
      inline-size: 10px;
      block-size: 16px;
      margin-block-start: 4px;
      border-radius: 999px;
      border: 0;
      background: rgba(255, 255, 255, 0.94);
      box-shadow: 0 1px 4px rgba(0, 0, 0, 0.28);
    }

    input.hakoniwa-slider:active::-webkit-slider-thumb {
      transform: scale(1.1);
    }

    input.hakoniwa-slider::-moz-range-track {
      block-size: var(--slider-track-size);
      border: 0;
      border-radius: 999px;
      background: var(--_track-bg);
    }

    input.hakoniwa-slider[data-prominence='hero']::-moz-range-track {
      border-radius: 9px;
    }

    input.hakoniwa-slider[data-variant='kelvin']::-moz-range-track {
      background: linear-gradient(to right, #e5a365 0%, #f3e6cf 52%, #9dc1e6 100%);
    }

    input.hakoniwa-slider::-moz-range-progress {
      block-size: var(--slider-track-size);
      border-radius: 999px;
      background: var(--_track-fill);
    }

    input.hakoniwa-slider[data-prominence='hero']::-moz-range-progress {
      border-radius: 9px;
    }

    input.hakoniwa-slider[data-variant='kelvin']::-moz-range-progress {
      background: transparent;
    }

    input.hakoniwa-slider::-moz-range-thumb {
      inline-size: var(--slider-thumb-size);
      block-size: var(--slider-thumb-size);
      border-radius: 999px;
      background: #ffffff;
      border: 1.5px solid rgba(31, 29, 26, 0.28);
      box-shadow: 0 2px 6px rgba(0, 0, 0, 0.26);
    }

    input.hakoniwa-slider[data-prominence='hero']::-moz-range-thumb {
      inline-size: 10px;
      block-size: 16px;
      border-radius: 999px;
      border: 0;
      background: rgba(255, 255, 255, 0.94);
    }

    /* Pill rails & steppers */
    .pill-rail {
      display: flex;
      align-items: center;
      gap: 6px;
      overflow-x: auto;
      scroll-snap-type: x mandatory;
      scrollbar-width: none;
      padding-bottom: 1px;
    }

    .pill-rail::-webkit-scrollbar {
      display: none;
    }

    .insp-pill {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-block-size: max(34px, var(--_target-size));
      padding: 0 11px;
      border-radius: 999px;
      border: 1px solid var(--_hairline);
      background: transparent;
      font-size: 12px;
      font-weight: 500;
      color: var(--_ink-muted);
      white-space: nowrap;
      flex: none;
      scroll-snap-align: start;
      transition: background-color 0.14s ease, color 0.14s ease, border-color 0.14s ease, scale 0.12s ease;
    }

    .insp-pill:hover {
      background: var(--_hover-bg);
      color: var(--_ink);
    }

    .insp-pill[aria-pressed='true'] {
      background: var(--_ink);
      color: var(--_surface-solid);
      border-color: var(--_ink);
    }

    .shell[data-surface='night'] .insp-pill[aria-pressed='true'] {
      background: rgba(244, 241, 236, 0.16);
      color: var(--_ink);
      border-color: rgba(244, 241, 236, 0.36);
    }

    .climate-stepper-hero {
      display: grid;
      grid-template-columns: auto minmax(0, 1fr) auto;
      align-items: center;
      gap: 8px;
      width: 100%;
      padding: 6px;
      border-radius: 12px;
      border: 1px solid var(--_hairline);
      background: var(--_hover-bg);
      transition: opacity 0.16s ease;
    }

    .climate-stepper-hero[data-muted='true'] {
      opacity: 0.65;
    }

    .climate-stepper-center {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      min-width: 0;
      padding: 2px 0;
    }

    .climate-target-value {
      font-size: 22px;
      font-weight: 600;
      letter-spacing: -0.02em;
      line-height: 1.15;
      font-family: var(--_mono);
      font-variant-numeric: tabular-nums;
      color: var(--_ink);
    }

    .climate-current-sub {
      margin-top: 2px;
      font-size: 11.5px;
      color: var(--_ink-subtle);
      font-family: var(--_mono);
      font-variant-numeric: tabular-nums;
    }

    .insp-telemetry-row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px;
    }

    .vacuum-actions {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }

    .insp-btn-primary {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-block-size: max(36px, var(--_target-size));
      padding: 0 16px;
      border-radius: 999px;
      background: var(--_accent);
      color: #ffffff;
      font-size: 12.5px;
      font-weight: 600;
      white-space: nowrap;
      transition: opacity 0.14s ease, scale 0.12s ease;
    }

    .shell[data-surface='night'] .insp-btn-primary {
      color: #161513;
    }

    .insp-btn-primary:hover {
      opacity: 0.92;
    }

    .insp-btn-primary:active {
      scale: 0.97;
    }

    .stepper-btn {
      min-inline-size: max(40px, var(--_target-size));
      min-block-size: max(40px, var(--_target-size));
      border-radius: 9px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      font-size: 16px;
      font-weight: 600;
      color: var(--_ink);
      transition: background-color 0.14s ease, scale 0.12s ease;
    }

    .stepper-btn:hover:not(:disabled) {
      background: var(--_active-bg);
    }

    .stepper-btn:disabled {
      opacity: 0.35;
      cursor: not-allowed;
    }

    .swatch-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-inline: -7px;
      width: calc(100% + 14px);
    }

    .rgb-swatch {
      width: max(34px, var(--_target-size));
      height: max(34px, var(--_target-size));
      border-radius: 999px;
      position: relative;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      transition: scale 0.12s ease;
    }

    .rgb-swatch::before {
      content: '';
      width: 20px;
      height: 20px;
      border-radius: 999px;
      background: var(--_swatch);
      border: 1px solid rgba(255, 255, 255, 0.22);
      box-shadow: inset 0 1px 2px rgba(255, 255, 255, 0.32), 0 1px 3px rgba(0, 0, 0, 0.18);
      forced-color-adjust: none;
    }

    .rgb-swatch[aria-pressed='true']::before {
      border: 1.5px solid var(--_ink);
      box-shadow: 0 0 0 2px var(--_surface-solid), 0 0 0 3.5px var(--_ink);
    }

    /* Music Assistant Turntable & Album Cover Wall (heyanpo.com-inspired) */
    .turntable-bar {
      display: flex;
      align-items: center;
      gap: 11px;
    }

    .vinyl-disc {
      position: relative;
      width: 44px;
      height: 44px;
      border-radius: 999px;
      flex: none;
      background:
        radial-gradient(circle at center, #262320 0%, #262320 26%, #181614 27%, #2a2724 38%, #151311 50%, #25221f 64%, #141210 100%);
      border: 1px solid rgba(255, 255, 255, 0.14);
      box-shadow: 0 3px 10px rgba(0, 0, 0, 0.25);
      display: flex;
      align-items: center;
      justify-content: center;
      overflow: hidden;
    }

    @media (prefers-reduced-motion: no-preference) {
      .vinyl-disc[data-playing='true'] {
        animation: hakoniwa-vinyl-spin 6.5s linear infinite;
      }
    }

    @keyframes hakoniwa-vinyl-spin {
      from {
        transform: rotate(0deg);
      }
      to {
        transform: rotate(360deg);
      }
    }

    .vinyl-art {
      position: absolute;
      width: 22px;
      height: 22px;
      border-radius: 999px;
      object-fit: cover;
      z-index: 1;
    }

    .vinyl-label {
      width: 18px;
      height: 18px;
      border-radius: 999px;
      background: linear-gradient(135deg, #d99b66, #a35e36);
    }

    .vinyl-spindle {
      position: absolute;
      width: 5px;
      height: 5px;
      border-radius: 999px;
      background: var(--_surface-solid);
      z-index: 2;
    }

    .turntable-track {
      min-width: 0;
      flex: 1;
    }

    .turntable-title {
      font-size: 13px;
      font-weight: 600;
      color: var(--_ink);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .turntable-artist {
      margin-top: 1px;
      font-size: 11.5px;
      color: var(--_ink-muted);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .transport-group {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      flex: none;
    }

    .transport-btn {
      min-inline-size: max(36px, var(--_target-size));
      min-block-size: max(36px, var(--_target-size));
      border-radius: 999px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      font-size: 13px;
      color: var(--_ink);
      transition: background-color 0.14s ease, scale 0.12s ease;
    }

    .transport-btn:hover {
      background: var(--_hover-bg);
    }

    .transport-primary {
      background: var(--_ink);
      color: var(--_surface-solid);
    }

    .transport-primary:hover {
      background: var(--_ink);
      opacity: 0.9;
    }

    .playlist-status {
      font-size: 12px;
      color: var(--_ink-muted);
    }

    .cover-wall {
      display: flex;
      align-items: flex-start;
      gap: 9px;
      overflow-x: auto;
      scroll-snap-type: x mandatory;
      scrollbar-width: none;
      padding: 2px 1px;
    }

    .cover-wall::-webkit-scrollbar {
      display: none;
    }

    .cover-tile {
      width: 62px;
      flex: none;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 4px;
      scroll-snap-align: start;
      text-align: center;
      transition: scale 0.14s ease;
    }

    .cover-art {
      position: relative;
      width: 56px;
      height: 56px;
      border-radius: 10px;
      overflow: hidden;
      background: linear-gradient(135deg, var(--_cover-a), var(--_cover-b));
      border: 1px solid var(--_hairline);
      box-shadow: 0 3px 10px rgba(0, 0, 0, 0.14);
      display: flex;
      align-items: center;
      justify-content: center;
    }

    .cover-art img {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      object-fit: cover;
      z-index: 1;
    }

    .cover-monogram {
      font-size: 14px;
      font-weight: 600;
      color: rgba(255, 255, 255, 0.88);
      letter-spacing: 0.04em;
    }

    .cover-name {
      width: 100%;
      font-size: 11px;
      line-height: 1.25;
      color: var(--_ink-muted);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .cover-tile:hover .cover-name {
      color: var(--_ink);
    }

    .inspector-note {
      margin: 0;
      font-size: 12px;
      line-height: 1.6;
      color: var(--_ink-subtle);
      text-wrap: pretty;
    }

    /* Transient non-blocking feedback toast */
    .toast {
      position: absolute;
      left: 50%;
      bottom: calc(70px + env(safe-area-inset-bottom, 0px));
      transform: translateX(-50%) translateY(6px);
      display: inline-flex;
      align-items: center;
      gap: 8px;
      padding: 6px 14px;
      border-radius: 999px;
      background: var(--_surface-solid);
      border: 1px solid var(--_hairline);
      box-shadow: var(--_shadow-dock);
      font-size: 12.5px;
      color: var(--_ink);
      white-space: nowrap;
      max-width: calc(100% - 32px);
      opacity: 0;
      pointer-events: none;
      transition: opacity 0.18s ease, transform 0.18s ease;
      z-index: 12;
    }

    .toast[data-lifted='true'] {
      top: 68px;
      bottom: auto;
    }

    .toast[data-open='true'] {
      opacity: 1;
      transform: translateX(-50%) translateY(0);
      pointer-events: auto;
    }

    .toast[data-error='true'] {
      border-color: color-mix(in oklab, var(--_alert) 50%, transparent);
      color: var(--_alert);
    }

    .toast-icon {
      flex: none;
      font-size: 13px;
      line-height: 1;
    }

    .drawer-backdrop {
      position: absolute;
      inset: 0;
      z-index: 8;
      background: transparent;
      pointer-events: auto;
    }

    /* On-demand Status Drawer (heyanpo.com "At home now" paper card) */
    .drawer {
      position: absolute;
      top: 78px;
      right: 20px;
      width: min(326px, calc(100% - 40px));
      max-height: calc(100% - 150px);
      display: flex;
      flex-direction: column;
      background: var(--_surface-solid);
      border: 1px solid var(--_hairline);
      border-radius: 14px;
      box-shadow: var(--_shadow-drawer);
      overflow: hidden;
      z-index: 9;
      opacity: 0;
      transform: translateY(-6px) scale(0.985);
      pointer-events: none;
      transition: opacity 0.18s ease, transform 0.18s ease;
    }

    .drawer[data-open='true'] {
      opacity: 1;
      transform: translateY(0) scale(1);
      pointer-events: auto;
    }

    .drawer-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 14px 18px 10px;
    }

    .drawer-title {
      margin: 0;
      font-size: 14px;
      font-weight: 600;
      color: var(--_ink);
      text-wrap: balance;
    }

    .drawer-close {
      min-inline-size: max(32px, var(--_target-size));
      min-block-size: max(32px, var(--_target-size));
      margin-inline-end: -6px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      border-radius: 8px;
      font-size: 17px;
      color: var(--_ink-muted);
      transition: background-color 0.15s ease, color 0.15s ease;
    }

    .drawer-close:hover {
      background: var(--_hover-bg);
      color: var(--_ink);
    }

    .drawer-tabs {
      display: grid;
      grid-template-columns: 1fr 1fr;
      padding: 0 18px;
      border-bottom: 1px solid var(--_hairline);
      gap: 4px;
    }

    .drawer-tab {
      position: relative;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      min-block-size: max(36px, var(--_target-size));
      padding: 0 8px;
      font-size: 12.5px;
      font-weight: 500;
      color: var(--_ink-subtle);
      transition: color 0.15s ease;
    }

    .drawer-tab:hover {
      color: var(--_ink);
    }

    .drawer-tab[aria-selected='true'] {
      color: var(--_ink);
    }

    .drawer-tab[aria-selected='true']::after {
      content: '';
      position: absolute;
      inset: auto 10px 0 10px;
      border-block-end: 2px solid var(--_ink);
    }

    .drawer-tab-count {
      font-size: 11px;
      font-family: var(--_mono);
      font-variant-numeric: tabular-nums;
      color: var(--_ink-subtle);
    }

    .drawer-body {
      overflow-y: auto;
      overscroll-behavior: contain;
      padding: 0 18px 16px;
    }

    .drawer-env-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 12px;
      padding: 14px 0 12px;
      border-bottom: 1px solid var(--_hairline);
    }

    .env-col-label {
      display: flex;
      align-items: center;
      gap: 5px;
      font-size: 11px;
      color: var(--_ink-muted);
    }

    .env-col-value {
      margin-top: 5px;
      font-size: 20px;
      font-weight: 500;
      letter-spacing: -0.02em;
      font-family: var(--_mono);
      font-variant-numeric: tabular-nums;
      color: var(--_ink);
      line-height: 1.2;
    }

    .env-col-sub {
      margin-top: 3px;
      font-size: 11.5px;
      color: var(--_ink-muted);
      font-variant-numeric: tabular-nums;
    }

    .drawer-section-title {
      margin: 16px 0 6px;
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 8px;
      font-size: 11px;
      font-weight: 500;
      color: var(--_ink-subtle);
      letter-spacing: 0.04em;
    }

    .drawer-section-lux {
      font-size: 11px;
      font-weight: 450;
      letter-spacing: 0;
      font-variant-numeric: tabular-nums;
      color: var(--_ink-muted);
    }

    .device-list {
      list-style: none;
      margin: 0;
      padding: 0;
      display: flex;
      flex-direction: column;
      gap: 2px;
    }

    .device-row {
      display: grid;
      grid-template-columns: minmax(0, 1fr) 40px;
      align-items: center;
      gap: 6px;
    }

    .device-list[data-readonly='true'] .device-row {
      grid-template-columns: minmax(0, 1fr);
    }

    .device-main-btn {
      flex: 1;
      min-width: 0;
      min-block-size: 42px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 7px 6px 7px 4px;
      margin-inline-start: -4px;
      text-align: left;
      border-radius: 9px;
      transition: background-color 0.15s ease;
    }

    .device-main-btn:hover {
      background: var(--_hover-bg);
    }

    .device-main-btn[data-busy='true'] {
      opacity: 0.86;
    }

    .device-left {
      display: flex;
      align-items: center;
      gap: 9px;
      min-width: 0;
    }

    .device-text {
      min-width: 0;
    }

    .device-name {
      font-size: 13px;
      font-weight: 500;
      color: var(--_ink);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .device-sub {
      margin-top: 2px;
      font-size: 11px;
      color: var(--_ink-subtle);
      font-family: var(--_mono);
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .device-state {
      font-size: 12px;
      color: var(--_ink-muted);
      font-family: var(--_mono);
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
      text-align: right;
      flex: none;
    }

    .device-state[data-active='true'] {
      color: var(--_ink);
      font-weight: 500;
    }

    .device-power-btn {
      width: 36px;
      height: 36px;
      justify-self: center;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      border-radius: 999px;
      border: 1px solid var(--_hairline-strong);
      background: transparent;
      color: var(--_ink-muted);
      flex: none;
      transition: background-color 0.14s ease, color 0.14s ease, border-color 0.14s ease;
    }

    @media (pointer: coarse) {
      .device-row {
        grid-template-columns: minmax(0, 1fr) 44px;
      }

      .device-power-btn {
        width: 40px;
        height: 40px;
      }
    }

    .device-row-chevron {
      justify-self: center;
      font-size: 14px;
      line-height: 1;
      color: var(--_ink-subtle);
      opacity: 0.45;
      pointer-events: none;
      transition: opacity 0.14s ease, color 0.14s ease;
    }

    .device-row:hover .device-row-chevron {
      opacity: 0.9;
      color: var(--_ink);
    }

    .device-power-btn:hover {
      background: var(--_hover-bg);
      color: var(--_ink);
    }

    .device-power-btn[aria-pressed='true'] {
      background: color-mix(in srgb, var(--_warm) 16%, transparent);
      border-color: color-mix(in srgb, var(--_warm) 48%, transparent);
      color: var(--_warm);
    }

    .device-power-btn[data-tone='cool'][aria-pressed='true'] {
      background: color-mix(in srgb, var(--_cool) 16%, transparent);
      border-color: color-mix(in srgb, var(--_cool) 48%, transparent);
      color: var(--_cool);
    }

    .device-power-btn[data-tone='active'][aria-pressed='true'] {
      background: color-mix(in srgb, var(--_accent) 16%, transparent);
      border-color: color-mix(in srgb, var(--_accent) 48%, transparent);
      color: var(--_accent);
    }

    .device-power-btn[data-pending='true'] {
      opacity: 0.72;
    }

    .device-power-btn .power-icon {
      width: 15px;
      height: 15px;
    }

    .exhibit-row {
      display: block;
    }

    .exhibit-row-btn {
      width: calc(100% + 12px);
      margin-inline: -6px;
      min-block-size: 40px;
      padding: 7px 6px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      border-radius: 9px;
      text-align: left;
      transition: background-color 0.14s ease;
    }

    .exhibit-row-btn:hover {
      background: var(--_hover-bg);
    }

    .exhibit-row-room {
      font-size: 11.5px;
      color: var(--_ink-subtle);
      white-space: nowrap;
      flex: none;
    }

    .drawer-empty {
      padding: 18px 0;
      font-size: 12.5px;
      color: var(--_ink-muted);
      text-align: center;
    }

    /* Loading & Error overlays */
    .state-overlay {
      position: absolute;
      inset: 0;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 24px;
      background: var(--_bg);
      z-index: 10;
    }

    .state-card {
      max-width: 400px;
      width: 100%;
      background: var(--_surface-solid);
      border: 1px solid var(--_hairline);
      border-radius: 14px;
      padding: 20px 22px;
      box-shadow: var(--_shadow-drawer);
    }

    .state-card-title {
      margin: 0 0 8px;
      font-size: 15px;
      font-weight: 600;
      color: var(--_ink);
      text-wrap: balance;
    }

    .state-card-title[data-error='true'] {
      color: var(--_alert);
    }

    .state-card-msg {
      margin: 0;
      font-size: 12.5px;
      line-height: 1.55;
      color: var(--_ink-muted);
      word-break: break-word;
      text-wrap: pretty;
    }

    .state-card-code {
      margin: 10px 0 0;
      padding: 10px 12px;
      border-radius: 8px;
      background: var(--_hover-bg);
      border: 1px solid var(--_hairline);
      font-family: var(--_mono);
      font-size: 11.5px;
      line-height: 1.5;
      color: var(--_ink);
      white-space: pre-wrap;
      word-break: break-word;
      max-height: 160px;
      overflow-y: auto;
    }

    .state-card-actions {
      margin-top: 14px;
      display: flex;
      justify-content: flex-end;
    }

    .loading-pill {
      display: inline-flex;
      align-items: center;
      gap: 9px;
      padding: 9px 16px;
      border-radius: 999px;
      background: var(--_surface);
      border: 1px solid var(--_hairline);
      box-shadow: var(--_shadow-dock);
      font-size: 12.5px;
      color: var(--_ink-muted);
    }

    .loading-dot {
      width: 7px;
      height: 7px;
      border-radius: 999px;
      background: var(--_accent);
    }

    @media (prefers-reduced-motion: no-preference) {
      .loading-dot {
        animation: hakoniwa-pulse 1.2s ease-in-out infinite;
      }
    }

    @keyframes hakoniwa-pulse {
      0%,
      100% {
        opacity: 0.35;
        transform: scale(0.85);
      }
      50% {
        opacity: 1;
        transform: scale(1.1);
      }
    }

    /* Native modal <dialog> for switch.* / high-risk confirmations */
    dialog.confirm-dialog {
      border: 1px solid var(--_hairline);
      border-radius: 14px;
      background: var(--_surface-solid);
      color: var(--_ink);
      padding: 20px 22px 18px;
      max-width: min(384px, calc(100vw - 32px));
      width: 100%;
      box-shadow: var(--_shadow-drawer);
    }

    dialog.confirm-dialog:modal {
      overscroll-behavior: contain;
    }

    dialog.confirm-dialog::backdrop {
      background: rgba(20, 18, 15, 0.42);
      backdrop-filter: blur(4px);
      -webkit-backdrop-filter: blur(4px);
      overflow: hidden;
      overscroll-behavior: contain;
    }

    .confirm-heading {
      margin: 0 0 8px;
      font-size: 16px;
      font-weight: 600;
      line-height: 1.3;
      color: var(--_ink);
      text-wrap: balance;
    }

    .confirm-desc {
      margin: 0 0 18px;
      font-size: 13px;
      line-height: 1.5;
      color: var(--_ink-muted);
      text-wrap: pretty;
    }

    .confirm-actions {
      display: flex;
      justify-content: flex-end;
      gap: 8px;
    }

    .btn-secondary,
    .btn-danger {
      min-block-size: max(36px, var(--_target-size));
      min-inline-size: var(--_target-size);
      padding: 0 14px;
      border-radius: 8px;
      font-size: 13px;
      font-weight: 500;
      transition: background-color 0.15s ease, opacity 0.15s ease;
    }

    .btn-secondary {
      border: 1px solid var(--_hairline-strong);
      color: var(--_ink);
      background: transparent;
    }

    .btn-secondary:hover {
      background: var(--_hover-bg);
    }

    .btn-danger {
      background: var(--_alert-bg);
      color: var(--_alert-ink);
    }

    .btn-danger:hover {
      opacity: 0.9;
    }

    /* Container-query adaptation for narrow mobile / sidebar columns */
    @container (max-width: 560px) {
      .hud-header {
        inset: 14px 16px auto 16px;
        gap: 10px;
      }

      .title {
        font-size: 17px;
      }

      .subtitle,
      .env-line {
        font-size: 11px;
      }

      .control-dock {
        bottom: calc(14px + env(safe-area-inset-bottom, 0px));
        padding: 3px 8px;
      }

      .dock-mode-group,
      .dock-mode-divider {
        display: none;
      }

      .view-menu-mode-row {
        display: grid;
      }

      .dock-tab {
        min-inline-size: 40px;
        padding: 0 7px;
        font-size: 12px;
      }

      .dock-divider {
        margin: 0 6px;
      }

      .drawer {
        top: auto;
        left: 12px;
        right: 12px;
        bottom: calc(68px + env(safe-area-inset-bottom, 0px));
        width: auto;
        max-height: 58%;
        transform: translateY(8px) scale(0.99);
      }

      .drawer[data-open='true'] {
        transform: translateY(0) scale(1);
      }

      .toast {
        bottom: calc(68px + env(safe-area-inset-bottom, 0px));
        font-size: 12px;
        padding: 6px 12px;
      }

      .toast[data-lifted='true'] {
        top: 62px;
        bottom: auto;
      }

      .shell[data-inspected='true'] .control-dock {
        opacity: 0;
        visibility: hidden;
        transform: translateX(-50%) translateY(14px);
        pointer-events: none;
      }

      .speech-bubble-card {
        max-width: min(248px, calc(100cqi - 24px));
      }

      .speech-bubble-body {
        display: -webkit-box;
        -webkit-line-clamp: 3;
        -webkit-box-orient: vertical;
        overflow: hidden;
      }

      .inspector-sheet {
        top: auto;
        left: 12px;
        right: 12px;
        bottom: calc(12px + env(safe-area-inset-bottom, 0px));
        width: auto;
        max-height: min(460px, 64%);
        transform: translateY(14px) scale(0.985);
      }

      .inspector-sheet[data-open='true'] {
        transform: translateY(0) scale(1);
      }
    }

    @media (prefers-reduced-motion: reduce) {
      .shell,
      .hover-tag,
      .speech-bubble,
      .inspector-sheet,
      .view-menu,
      .control-dock,
      .drawer,
      .toast,
      .dock-tab,
      .live-trigger,
      .live-chevron,
      .marker-dot-btn,
      .marker-dot-core,
      .stage-kbd-hint {
        transition-duration: 0.01ms !important;
      }
    }

    @media (forced-colors: active) {
      .view-menu,
      .control-dock,
      .inspector-sheet,
      .speech-bubble-card,
      .drawer,
      .hover-tag-card,
      .toast,
      .state-card,
      .loading-pill,
      .stage-kbd-hint,
      dialog.confirm-dialog {
        border: 1px solid CanvasText;
        box-shadow: none;
      }

      .insp-pill[aria-pressed='true'],
      .insp-btn-primary,
      .transport-primary {
        background: Highlight;
        color: HighlightText;
        border-color: Highlight;
      }

      .drawer-tab[aria-selected='true']::after {
        border-block-end-color: Highlight;
      }

      .insp-switch-track {
        border: 1px solid ButtonText;
        background: Canvas;
      }

      .insp-switch[aria-checked='true'] .insp-switch-track {
        background: Highlight;
        border-color: Highlight;
      }

      .insp-switch-thumb {
        background: ButtonText;
        box-shadow: none;
      }

      .insp-switch[aria-checked='true'] .insp-switch-thumb {
        background: HighlightText;
      }

      input.hakoniwa-slider:focus-visible {
        outline: 2px solid Highlight;
      }

      .dock-tab[aria-pressed='true']::after {
        background: Highlight;
        height: 2px;
      }

      .marker-dot-core {
        border: 2px solid ButtonText;
        background: Canvas;
        box-shadow: none;
      }

      .marker-dot-btn[data-tone='active'] .marker-dot-core,
      .marker-dot-btn[data-tone='warm'] .marker-dot-core,
      .marker-dot-btn[data-tone='cool'] .marker-dot-core,
      .marker-dot-btn[data-tone='alert'] .marker-dot-core {
        background: Highlight;
      }

      button:focus-visible,
      .stage:focus-visible,
      .drawer:focus-visible {
        outline: 2px solid Highlight;
      }
    }
  }
`;
