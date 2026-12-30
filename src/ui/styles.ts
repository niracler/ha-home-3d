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
      font-family: var(
        --hakoniwa-font,
        inherit
      );
      letter-spacing: 0.01em;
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
      outline: 2px solid var(--_focus);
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
    /* Bokushi-aligned Japanese stationery palette (Day: warm paper; Night: warm coffee slate) */
    .shell {
      --_radius-sm: 6px;
      --_radius-md: 10px;
      --_radius-lg: 16px;
      --_radius-full: 9999px;

      --_bg: var(--hakoniwa-bg, #f5ece0);
      --_surface: var(--hakoniwa-surface, #ffffff);
      --_surface-solid: var(--hakoniwa-surface-solid, #ffffff);
      --_surface-muted: var(--hakoniwa-surface-muted, #f8efe4);
      --_ink: var(--hakoniwa-ink, #2a1c17);
      --_ink-muted: var(--hakoniwa-ink-muted, #46342a);
      --_ink-subtle: var(--hakoniwa-ink-subtle, #5f4d42);
      --_hairline: var(--hakoniwa-hairline, #e6d7c8);
      --_hairline-strong: var(--hakoniwa-hairline-strong, #cbb69d);
      --_hover-bg: rgba(42, 28, 23, 0.05);
      --_active-bg: rgba(42, 28, 23, 0.09);
      --_shadow-dock: 0 6px 18px rgba(47, 37, 25, 0.10), 0 1px 2px rgba(47, 37, 25, 0.06);
      --_shadow-drawer: 0 16px 36px rgba(47, 37, 25, 0.15), 0 2px 6px rgba(47, 37, 25, 0.07);

      /* Signature Bokushi terracotta accent (#fb8f68) across both Day & Night, paired with dark coffee ink for AAA contrast */
      --_brand: var(--hakoniwa-brand, #fb8f68);
      --_brand-ink: var(--hakoniwa-brand-ink, #2a1c17);
      --_brand-text: var(--hakoniwa-brand-text, #9a472f);
      --_brand-soft: var(--hakoniwa-brand-soft, #ffe7dc);
      --_brand-border: #e07b55;

      /* Plant green reserved strictly for live / online / active states */
      --_accent: var(--hakoniwa-accent, #3c7350);
      --_accent-soft: color-mix(in srgb, var(--_accent) 14%, transparent);
      --_warm: var(--_brand);
      --_cool: #2e6b85;
      --_alert: #b03a2a;
      --_alert-bg: #b83a2a;
      --_alert-ink: #ffffff;
      --_focus: #c05c3e;
      --_text-halo: rgba(255, 250, 244, 0.88);
      --_mono: 'Fira Code', 'SF Mono', ui-monospace, Menlo, Consolas, monospace;

      color-scheme: light;
      color: var(--_ink);
      background: var(--_bg);
      transition: background-color 0.3s ease, color 0.3s ease;
    }

    .shell[data-surface='night'] {
      --_bg: var(--hakoniwa-night-bg, #140e0b);
      --_surface: var(--hakoniwa-night-surface, #1b140f);
      --_surface-solid: var(--hakoniwa-night-surface-solid, #1b140f);
      --_surface-muted: var(--hakoniwa-night-surface-muted, #241914);
      --_ink: var(--hakoniwa-night-ink, #f8ede1);
      --_ink-muted: var(--hakoniwa-night-ink-muted, #d7c6b8);
      --_ink-subtle: var(--hakoniwa-night-ink-subtle, #b8a090);
      --_hairline: var(--hakoniwa-night-hairline, #3b2b22);
      --_hairline-strong: var(--hakoniwa-night-hairline-strong, #533e32);
      --_hover-bg: rgba(248, 237, 225, 0.07);
      --_active-bg: rgba(248, 237, 225, 0.12);
      --_shadow-dock: 0 10px 28px rgba(0, 0, 0, 0.38), 0 1px 3px rgba(0, 0, 0, 0.28);
      --_shadow-drawer: 0 24px 44px rgba(0, 0, 0, 0.50), 0 2px 10px rgba(0, 0, 0, 0.30);

      --_brand: var(--hakoniwa-night-brand, #fb8f68);
      --_brand-ink: var(--hakoniwa-night-brand-ink, #1b120c);
      --_brand-text: var(--hakoniwa-night-brand-text, #fb8f68);
      --_brand-soft: var(--hakoniwa-night-brand-soft, rgba(251, 143, 104, 0.18));
      --_brand-border: rgba(251, 143, 104, 0.55);

      --_accent: var(--hakoniwa-night-accent, #8bcaa0);
      --_accent-soft: color-mix(in srgb, var(--_accent) 18%, transparent);
      --_warm: var(--_brand);
      --_cool: #7cc0dc;
      --_alert: #f18879;
      --_alert-bg: #c84c3a;
      --_alert-ink: #ffffff;
      --_focus: #fb8f68;
      --_text-halo: rgba(20, 14, 11, 0.82);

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
      border-radius: var(--ha-card-border-radius, var(--_radius-lg, 16px));
      border: var(--ha-card-border-width, 1px) solid
        var(--ha-card-border-color, var(--divider-color, rgba(42, 28, 23, 0.12)));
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

    .hud-header {
      position: absolute;
      inset: max(18px, env(safe-area-inset-top, 0px)) 20px auto 20px;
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
      max-width: 58%;
    }

    .title {
      margin: 0;
      font-size: 22px;
      font-weight: 700;
      letter-spacing: -0.015em;
      line-height: 1.22;
      color: var(--_ink);
      text-wrap: balance;
      text-shadow: 0 1px 10px var(--_text-halo), 0 0 2px var(--_text-halo);
    }

    .subtitle {
      margin: 4px 0 0;
      font-size: 13px;
      font-weight: 500;
      line-height: 1.4;
      color: var(--_ink-muted);
      font-variant-numeric: tabular-nums;
      text-shadow: 0 1px 8px var(--_text-halo), 0 0 2px var(--_text-halo);
    }

    .telemetry-corner {
      display: flex;
      flex-direction: column;
      align-items: flex-end;
      gap: 6px;
      pointer-events: auto;
      margin-inline-start: auto;
    }

    /* Crisp solid stationery button for live home status */
    .live-trigger {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      min-block-size: max(36px, var(--_target-size));
      min-inline-size: max(36px, var(--_target-size));
      padding: 6px 12px;
      border-radius: var(--_radius-md);
      background: var(--_surface);
      border: 1px solid var(--_hairline-strong);
      box-shadow: var(--_shadow-dock);
      font-size: 13.5px;
      font-weight: 600;
      line-height: 1.3;
      color: var(--_ink);
      font-variant-numeric: tabular-nums;
      transition: background-color 0.18s ease, border-color 0.18s ease;
    }

    .live-trigger:hover {
      background: var(--_surface-muted);
      border-color: var(--_brand-border);
    }

    .live-trigger[aria-expanded='true'] {
      background: var(--_brand-soft);
      border-color: var(--_brand-border);
      color: var(--_brand-text);
    }

    .live-dot {
      width: 8px;
      height: 8px;
      border-radius: var(--_radius-full);
      background: var(--_accent);
      box-shadow: 0 0 0 3px var(--_accent-soft);
      flex: none;
    }

    .live-dot[data-offline='true'] {
      background: var(--_ink-subtle);
      box-shadow: none;
    }

    .live-chevron {
      font-size: 14px;
      color: var(--_ink-subtle);
      transition: transform 0.2s ease;
    }

    .live-trigger[aria-expanded='true'] .live-chevron {
      transform: rotate(90deg);
      color: currentColor;
    }

    .env-line {
      margin: 0;
      padding-inline-end: 2px;
      font-size: 13px;
      font-weight: 500;
      line-height: 1.35;
      color: var(--_ink-muted);
      font-variant-numeric: tabular-nums;
      pointer-events: none;
      text-shadow: 0 1px 8px var(--_text-halo), 0 0 2px var(--_text-halo);
    }

    .stage-kbd-hint {
      position: absolute;
      left: 50%;
      top: 18px;
      transform: translateX(-50%);
      padding: 6px 14px;
      border-radius: var(--_radius-md);
      background: var(--_surface);
      border: 1px solid var(--_hairline-strong);
      box-shadow: var(--_shadow-dock);
      font-size: 13px;
      font-weight: 500;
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
      border: 1px solid var(--_hairline-strong);
      border-radius: var(--_radius-md);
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
      height: 10px;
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
      gap: 8px;
      min-width: 0;
      max-width: 100%;
      font-size: 13.5px;
      line-height: 1.35;
      white-space: nowrap;
    }

    .hover-tag-name {
      font-weight: 600;
      color: var(--_ink);
      min-width: 0;
      flex: 0 1 auto;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .hover-tag-state {
      color: var(--_ink-subtle);
      font-size: 13px;
      font-variant-numeric: tabular-nums;
      flex: none;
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
      border-radius: var(--_radius-full);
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
      width: 12px;
      height: 12px;
      border-radius: var(--_radius-full);
      border: 2px solid var(--_surface-solid);
      background: var(--_ink-subtle);
      box-shadow: 0 2px 6px rgba(0, 0, 0, 0.24);
      transition: transform 0.16s ease, background-color 0.2s ease, box-shadow 0.2s ease;
    }

    .marker-dot-btn:active .marker-dot-core {
      transform: scale(1.2);
    }

    .marker-dot-btn[data-tone='warm'] .marker-dot-core {
      background: var(--_warm);
      box-shadow: 0 0 0 4px color-mix(in srgb, var(--_warm) 30%, transparent), 0 2px 6px rgba(0, 0, 0, 0.2);
    }

    .marker-dot-btn[data-tone='active'] .marker-dot-core {
      background: var(--_accent);
      box-shadow: 0 0 0 4px var(--_accent-soft), 0 2px 6px rgba(0, 0, 0, 0.2);
    }

    .marker-dot-btn[data-tone='cool'] .marker-dot-core {
      background: var(--_cool);
      box-shadow: 0 0 0 4px color-mix(in srgb, var(--_cool) 26%, transparent), 0 2px 6px rgba(0, 0, 0, 0.2);
    }

    .marker-dot-btn[data-tone='alert'] .marker-dot-core {
      background: var(--_alert);
      box-shadow: 0 0 0 4px color-mix(in srgb, var(--_alert) 26%, transparent), 0 2px 6px rgba(0, 0, 0, 0.2);
    }

    .marker-dot-btn[data-tone='offline'] .marker-dot-core {
      background: transparent;
      border: 1.5px dashed var(--_ink-subtle);
      box-shadow: none;
    }

    /* Status Indicator dot shared by hover tag & drawer */
    .status-dot {
      width: 8px;
      height: 8px;
      border-radius: var(--_radius-full);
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
      border-color: var(--_brand-border);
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
      opacity: 0.7;
    }

    /* Bottom Solid Stationery Control Dock (10px paper bar, terracotta active underline) */
    .control-dock {
      position: absolute;
      left: 50%;
      bottom: calc(18px + env(safe-area-inset-bottom, 0px));
      transform: translateX(-50%) translateY(0);
      display: inline-flex;
      align-items: center;
      min-block-size: 46px;
      padding: 4px 8px;
      border-radius: var(--_radius-md);
      background: var(--_surface);
      border: 1px solid var(--_hairline-strong);
      box-shadow: var(--_shadow-dock);
      z-index: 6;
      max-width: calc(100% - 24px);
      opacity: 1;
      transition: transform 0.2s ease-out, opacity 0.18s ease;
    }

    .view-menu {
      position: absolute;
      top: 0;
      left: 0;
      display: flex;
      flex-direction: column;
      align-items: stretch;
      gap: 8px;
      padding: 8px 10px 10px;
      max-width: calc(100% - 24px);
      border-radius: var(--_radius-md);
      background: var(--_surface);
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
      border-radius: var(--_radius-md);
      background: var(--_surface-muted);
      border: 1px solid var(--_hairline);
    }

    .view-menu-mode-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-block-size: max(36px, var(--_target-size));
      padding: 0 12px;
      border-radius: var(--_radius-sm);
      border: 1px solid transparent;
      font-size: 14px;
      font-weight: 500;
      color: var(--_ink-muted);
      transition: background-color 0.14s ease, color 0.14s ease, border-color 0.14s ease;
    }

    .view-menu-mode-btn[aria-pressed='true'] {
      background: var(--_brand-soft);
      border-color: var(--_brand-border);
      color: var(--_brand-text);
      font-weight: 600;
    }

    .view-menu-actions {
      display: inline-flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: center;
      gap: 4px;
    }

    .view-menu-legend {
      padding: 8px 8px 2px;
      border-top: 1px solid var(--_hairline);
      font-size: 13px;
      line-height: 1.45;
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
      gap: 5px;
      min-block-size: max(38px, var(--_target-size));
      min-inline-size: max(40px, var(--_target-size));
      padding: 0 10px;
      border-radius: var(--_radius-sm);
      font-size: 13.5px;
      font-weight: 500;
      color: var(--_ink);
      white-space: nowrap;
      transition: background-color 0.14s ease;
    }

    .view-menu-btn:hover {
      background: var(--_surface-muted);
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
      height: 18px;
      background: var(--_hairline-strong);
      margin: 0 8px;
      flex: none;
    }

    .dock-tab {
      position: relative;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-block-size: max(36px, var(--_target-size));
      min-inline-size: max(40px, var(--_target-size));
      padding: 0 11px;
      border-radius: var(--_radius-sm);
      font-size: 14px;
      font-weight: 500;
      color: var(--_ink-muted);
      white-space: nowrap;
      flex: none;
      transition: color 0.16s ease, background-color 0.16s ease;
    }

    .dock-tab:hover {
      color: var(--_ink);
      background: var(--_surface-muted);
    }

    .dock-tab[aria-pressed='true'] {
      color: var(--_ink);
      font-weight: 600;
    }

    .dock-tab[aria-pressed='true']::after {
      content: '';
      position: absolute;
      left: 10px;
      right: 10px;
      bottom: 3px;
      height: 2.5px;
      border-radius: 2px;
      background: var(--_brand);
    }

    .dock-tab.mode-tab {
      font-size: 13.5px;
      font-weight: 600;
      letter-spacing: 0.02em;
    }

    @media (pointer: coarse) {
      .control-dock {
        min-block-size: 50px;
        padding: 3px 8px;
      }

      .dock-tab[aria-pressed='true']::after {
        bottom: 5px;
      }
    }

    /* 3D-anchored solid stationery speech bubble */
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
      gap: 12px;
      background: var(--_surface);
      border: 1px solid var(--_hairline-strong);
      border-radius: var(--_radius-lg);
      padding: 12px 14px;
      box-shadow: var(--_shadow-drawer);
      font-size: 14px;
      line-height: 1.55;
      color: var(--_ink);
      width: max-content;
      max-width: min(340px, calc(100cqi - 24px));
      box-sizing: border-box;
      white-space: normal;
      overflow-wrap: break-word;
      text-wrap: pretty;
      position: relative;
    }

    .speech-bubble-card[data-titled='true'] {
      flex-direction: column;
      align-items: stretch;
      gap: 8px;
      padding: 14px 16px;
    }

    .speech-bubble-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
    }

    .speech-bubble-focus-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-inline-size: max(44px, var(--_target-size));
      min-block-size: max(30px, var(--_target-size));
      padding: 0 10px;
      border-radius: var(--_radius-sm);
      background: var(--_surface-muted);
      border: 1px solid var(--_hairline-strong);
      color: var(--_ink);
      font-size: 13px;
      font-weight: 600;
      line-height: 1;
      white-space: nowrap;
      flex: none;
      transition: background-color 0.14s ease, border-color 0.14s ease, color 0.14s ease;
    }

    .speech-bubble-focus-btn:hover {
      background: var(--_brand-soft);
      border-color: var(--_brand-border);
      color: var(--_brand-text);
    }

    .speech-bubble-focus-btn[data-active='true'] {
      background: var(--_brand);
      border-color: var(--_brand);
      color: var(--_brand-ink);
    }

    .speech-bubble-title {
      font-size: 15px;
      font-weight: 700;
      line-height: 1.3;
      color: var(--_ink);
      min-width: 0;
    }

    .speech-bubble-body {
      font-size: 14px;
      line-height: 1.6;
      color: var(--_ink-muted);
      min-width: 0;
      flex: 1;
    }

    .speech-bubble-card[data-titled='false'] .speech-bubble-body {
      font-weight: 500;
      color: var(--_ink);
    }

    /* Non-blocking solid stationery Inspector Sheet (360px wide on desktop, full-width bottom sheet on mobile) */
    .inspector-sheet {
      position: absolute;
      top: 94px;
      right: 20px;
      width: min(360px, calc(100% - 40px));
      max-height: calc(100% - 174px);
      display: flex;
      flex-direction: column;
      background: var(--_surface);
      border: 1px solid var(--_hairline-strong);
      border-radius: var(--_radius-lg);
      box-shadow: var(--_shadow-drawer);
      overflow: hidden;
      opacity: 0;
      transform: translateY(-4px) scale(0.99);
      pointer-events: none;
      z-index: 8;
      transition: transform 0.2s ease-out, opacity 0.18s ease-out;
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
      padding: 18px 20px 12px;
      border-bottom: 1px solid var(--_hairline);
    }

    .inspector-title {
      margin: 0;
      font-size: 17px;
      font-weight: 700;
      letter-spacing: -0.01em;
      color: var(--_ink);
      line-height: 1.3;
      min-width: 0;
      text-wrap: balance;
    }

    .inspector-header-actions {
      display: flex;
      align-items: center;
      gap: 4px;
      margin-inline-end: -6px;
      flex: none;
    }

    .inspector-icon-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-block-size: max(36px, var(--_target-size));
      min-inline-size: max(36px, var(--_target-size));
      border-radius: var(--_radius-sm);
      font-size: 17px;
      color: var(--_ink-subtle);
      flex: none;
      transition: background-color 0.14s ease, color 0.14s ease;
    }

    .inspector-icon-btn[data-active='true'] {
      background: var(--_brand-soft);
      color: var(--_brand-text);
    }

    .inspector-icon-btn:hover {
      background: var(--_surface-muted);
      color: var(--_ink);
    }

    .ha-ctrl-icon {
      --mdc-icon-size: 18px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      line-height: 1;
    }

    ha-control-slider.hakoniwa-ha-slider {
      display: block;
      inline-size: 100%;
      margin-top: 6px;
      --control-slider-thickness: 30px;
      --control-slider-border-radius: var(--_radius-md);
      --control-slider-color: var(--_brand);
      --control-slider-background: var(--_hairline-strong);
      --control-slider-background-opacity: 0.45;
    }

    .slider-bare ha-control-slider.hakoniwa-ha-slider {
      margin-top: 0;
    }

    ha-control-slider.hakoniwa-ha-slider[data-variant='brightness'] {
      --control-slider-color: var(--_brand);
    }

    .slider-compact ha-control-slider.hakoniwa-ha-slider {
      --control-slider-thickness: 26px;
      --control-slider-border-radius: var(--_radius-sm);
    }

    .inspector-body {
      overflow-y: auto;
      overscroll-behavior: contain;
      padding: 16px 20px 20px;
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
      gap: 12px;
    }

    .insp-secondary {
      gap: 10px;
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
      gap: 10px;
      min-width: 0;
    }

    .hero-readout {
      font-size: 28px;
      font-weight: 700;
      letter-spacing: -0.02em;
      line-height: 1.15;
      font-variant-numeric: tabular-nums;
      color: var(--_ink);
    }

    .hero-readout[data-muted='true'] {
      color: var(--_ink-subtle);
      font-size: 22px;
      font-weight: 600;
      letter-spacing: -0.01em;
    }

    .hero-readout[data-pending='true'] {
      color: var(--_brand-text);
      font-size: 18px;
      font-weight: 600;
    }

    .hero-sub {
      font-size: 13.5px;
      font-weight: 500;
      color: var(--_ink-subtle);
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }

    .insp-switch {
      display: inline-flex;
      align-items: center;
      justify-content: flex-end;
      min-block-size: max(36px, var(--_target-size));
      min-inline-size: max(48px, var(--_target-size));
      padding: 0;
      flex: none;
    }

    .insp-switch-track {
      position: relative;
      display: inline-flex;
      align-items: center;
      width: 48px;
      height: 28px;
      padding: 3px;
      border-radius: var(--_radius-full);
      background: var(--_surface-muted);
      border: 1px solid var(--_hairline-strong);
      transition: background-color 0.18s ease, border-color 0.18s ease;
    }

    .insp-switch-thumb {
      width: 20px;
      height: 20px;
      border-radius: var(--_radius-full);
      background: #ffffff;
      border: 1px solid rgba(42, 28, 23, 0.22);
      box-shadow: 0 1px 3px rgba(0, 0, 0, 0.24);
      transform: translateX(0);
      transition: transform 0.18s cubic-bezier(0.22, 1, 0.36, 1);
    }

    .insp-switch[aria-checked='true'] .insp-switch-track {
      border-color: transparent;
    }

    .insp-switch[aria-checked='true'][data-tone='warm'] .insp-switch-track {
      background: var(--_brand);
      border-color: var(--_brand-border);
    }

    .insp-switch[aria-checked='true'][data-tone='cool'] .insp-switch-track {
      background: var(--_cool);
    }

    .insp-switch[aria-checked='true'][data-tone='active'] .insp-switch-track {
      background: var(--_accent);
    }

    .insp-switch[aria-checked='true'] .insp-switch-thumb {
      transform: translateX(20px);
    }

    .inspector-row {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 8px;
    }

    .power-icon {
      width: 16px;
      height: 16px;
      flex: none;
    }

    .rail-field {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .rail-label {
      font-size: 13px;
      font-weight: 500;
      color: var(--_ink-subtle);
      white-space: nowrap;
    }

    /* Clean hairline multi-column telemetry strip (replaces pill chips) */
    .telemetry-strip {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(84px, 1fr));
      padding: 10px 0;
      border-radius: var(--_radius-md);
      background: var(--_surface-muted);
      border: 1px solid var(--_hairline);
    }

    .telemetry-cell {
      display: flex;
      flex-direction: column;
      gap: 3px;
      padding: 0 12px;
      min-width: 0;
    }

    .telemetry-cell:not(:last-child) {
      border-inline-end: 1px solid var(--_hairline);
    }

    .telemetry-cell-label {
      font-size: 13px;
      line-height: 1.3;
      color: var(--_ink-subtle);
      white-space: nowrap;
    }

    .telemetry-cell-value {
      font-size: 16px;
      font-weight: 700;
      line-height: 1.25;
      color: var(--_ink);
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }

    /* Native accessible range slider */
    .slider-field {
      flex: 1;
      min-width: 0;
      width: 100%;
      display: flex;
      flex-direction: column;
      gap: 6px;
      transition: opacity 0.18s ease;
    }

    .slider-field[data-dimmed='true'] input.hakoniwa-slider,
    .slider-field[data-dimmed='true'] ha-control-slider.hakoniwa-ha-slider {
      opacity: 0.62;
    }

    .slider-field[data-dimmed='true'] input.hakoniwa-slider:not([data-variant='kelvin']) {
      --_track-fill: color-mix(in srgb, var(--_ink-subtle) 42%, transparent);
    }

    .slider-field[data-dimmed='true'] ha-control-slider.hakoniwa-ha-slider {
      --control-slider-color: var(--_ink-subtle);
    }

    .slider-label-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      font-size: 13.5px;
      font-weight: 500;
      color: var(--_ink-muted);
    }

    .slider-value {
      font-variant-numeric: tabular-nums;
      color: var(--_ink);
      font-weight: 600;
    }

    input.hakoniwa-slider {
      --slider-track-size: 8px;
      --slider-thumb-size: 20px;
      --_track-fill: var(--_brand);
      --_track-bg: var(--_hairline-strong);
      --_progress: calc(progress(var(--control-value), var(--attr-min), var(--attr-max)) * 100%);

      appearance: none;
      -webkit-appearance: none;
      inline-size: 100%;
      block-size: 38px;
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
      --slider-track-size: 26px;
      --slider-thumb-size: 26px;
      block-size: 36px;
      margin: 0;
    }

    @media (pointer: coarse) {
      input.hakoniwa-slider[data-prominence='hero'] {
        block-size: 44px;
      }
    }

    input.hakoniwa-slider[data-variant='brightness'] {
      --_track-fill: var(--_brand);
    }

    @supports not (opacity: progress(1, 0, 100)) {
      input.hakoniwa-slider {
        --_progress: var(--_slider-pct, 50%);
      }
    }

    input.hakoniwa-slider:focus-visible {
      outline: 2px solid var(--_focus);
      outline-offset: 2px;
      border-radius: var(--_radius-sm);
    }

    input.hakoniwa-slider::-webkit-slider-runnable-track {
      block-size: var(--slider-track-size);
      border: 0;
      border-radius: var(--_radius-full);
      background: linear-gradient(
        to right,
        var(--_track-fill) 0%,
        var(--_track-fill) var(--_progress),
        var(--_track-bg) var(--_progress),
        var(--_track-bg) 100%
      );
    }

    input.hakoniwa-slider[data-prominence='hero']::-webkit-slider-runnable-track {
      border-radius: var(--_radius-md);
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
      border-radius: var(--_radius-full);
      background: #ffffff;
      border: 1.5px solid rgba(42, 28, 23, 0.32);
      box-shadow: 0 2px 6px rgba(0, 0, 0, 0.24);
      transition: transform 0.14s ease;
    }

    input.hakoniwa-slider[data-prominence='hero']::-webkit-slider-thumb {
      inline-size: 10px;
      block-size: 18px;
      margin-block-start: 4px;
      border-radius: var(--_radius-full);
      border: 1px solid rgba(42, 28, 23, 0.22);
      background: #ffffff;
      box-shadow: 0 1px 4px rgba(0, 0, 0, 0.24);
    }

    input.hakoniwa-slider:active::-webkit-slider-thumb {
      transform: scale(1.08);
    }

    input.hakoniwa-slider::-moz-range-track {
      block-size: var(--slider-track-size);
      border: 0;
      border-radius: var(--_radius-full);
      background: var(--_track-bg);
    }

    input.hakoniwa-slider[data-prominence='hero']::-moz-range-track {
      border-radius: var(--_radius-md);
    }

    input.hakoniwa-slider[data-variant='kelvin']::-moz-range-track {
      background: linear-gradient(to right, #e5a365 0%, #f3e6cf 52%, #9dc1e6 100%);
    }

    input.hakoniwa-slider::-moz-range-progress {
      block-size: var(--slider-track-size);
      border-radius: var(--_radius-full);
      background: var(--_track-fill);
    }

    input.hakoniwa-slider[data-prominence='hero']::-moz-range-progress {
      border-radius: var(--_radius-md);
    }

    input.hakoniwa-slider[data-variant='kelvin']::-moz-range-progress {
      background: transparent;
    }

    input.hakoniwa-slider::-moz-range-thumb {
      inline-size: var(--slider-thumb-size);
      block-size: var(--slider-thumb-size);
      border-radius: var(--_radius-full);
      background: #ffffff;
      border: 1.5px solid rgba(42, 28, 23, 0.32);
      box-shadow: 0 2px 6px rgba(0, 0, 0, 0.24);
    }

    input.hakoniwa-slider[data-prominence='hero']::-moz-range-thumb {
      inline-size: 10px;
      block-size: 18px;
      border-radius: var(--_radius-full);
      border: 1px solid rgba(42, 28, 23, 0.22);
      background: #ffffff;
    }

    /* Segmented stationery mode tray (10px tray + 6px active segments, zero pill soup) */
    .seg-tray {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 4px;
      padding: 4px;
      border-radius: var(--_radius-md);
      background: var(--_surface-muted);
      border: 1px solid var(--_hairline);
    }

    .seg-tray[data-scrollable='true'] {
      flex-wrap: nowrap;
      overflow-x: auto;
      scroll-snap-type: x mandatory;
      scrollbar-width: none;
    }

    .seg-tray[data-scrollable='true']::-webkit-scrollbar {
      display: none;
    }

    .insp-pill {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex: 1 0 auto;
      min-inline-size: max(48px, var(--_target-size));
      min-block-size: max(36px, var(--_target-size));
      padding: 0 12px;
      border-radius: var(--_radius-sm);
      border: 1px solid transparent;
      background: transparent;
      font-size: 14px;
      font-weight: 500;
      color: var(--_ink-muted);
      white-space: nowrap;
      scroll-snap-align: start;
      transition: background-color 0.14s ease, color 0.14s ease, border-color 0.14s ease;
    }

    .insp-pill:hover {
      background: var(--_hover-bg);
      color: var(--_ink);
    }

    .insp-pill[aria-pressed='true'] {
      background: var(--_brand-soft);
      color: var(--_brand-text);
      border-color: var(--_brand-border);
      font-weight: 600;
    }

    /* Standalone secondary action buttons (outside segmented tray) */
    .insp-action-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-inline-size: max(48px, var(--_target-size));
      min-block-size: max(38px, var(--_target-size));
      padding: 0 14px;
      border-radius: var(--_radius-md);
      border: 1px solid var(--_hairline-strong);
      background: var(--_surface-muted);
      font-size: 14px;
      font-weight: 500;
      color: var(--_ink);
      white-space: nowrap;
      transition: background-color 0.14s ease, border-color 0.14s ease, color 0.14s ease;
    }

    .insp-action-btn:hover {
      border-color: var(--_brand-border);
      background: var(--_brand-soft);
      color: var(--_brand-text);
    }

    .insp-action-btn[aria-pressed='true'] {
      background: var(--_brand-soft);
      border-color: var(--_brand-border);
      color: var(--_brand-text);
      font-weight: 600;
    }

    .climate-stepper-hero {
      display: grid;
      grid-template-columns: auto minmax(0, 1fr) auto;
      align-items: center;
      gap: 8px;
      width: 100%;
      padding: 6px;
      border-radius: var(--_radius-md);
      border: 1px solid var(--_hairline);
      background: var(--_surface-muted);
      transition: opacity 0.16s ease;
    }

    .climate-stepper-hero[data-muted='true'] .climate-target-value {
      color: var(--_ink-muted);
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
      font-size: 24px;
      font-weight: 700;
      letter-spacing: -0.02em;
      line-height: 1.18;
      font-variant-numeric: tabular-nums;
      color: var(--_ink);
    }

    .climate-current-sub {
      margin-top: 2px;
      font-size: 13px;
      font-weight: 500;
      color: var(--_ink-subtle);
      font-variant-numeric: tabular-nums;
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
      min-block-size: max(38px, var(--_target-size));
      padding: 0 16px;
      border-radius: var(--_radius-md);
      background: var(--_brand);
      border: 1px solid var(--_brand-border);
      color: var(--_brand-ink);
      font-size: 14px;
      font-weight: 700;
      white-space: nowrap;
      transition: opacity 0.14s ease;
    }

    .insp-btn-primary:hover {
      opacity: 0.9;
    }

    .stepper-btn {
      min-inline-size: max(42px, var(--_target-size));
      min-block-size: max(42px, var(--_target-size));
      border-radius: var(--_radius-sm);
      background: var(--_surface);
      border: 1px solid var(--_hairline-strong);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      font-size: 18px;
      font-weight: 600;
      color: var(--_ink);
      transition: background-color 0.14s ease, border-color 0.14s ease;
    }

    .stepper-btn:hover:not(:disabled) {
      border-color: var(--_brand-border);
      background: var(--_brand-soft);
    }

    .stepper-btn:disabled {
      opacity: 0.35;
      cursor: not-allowed;
    }

    .swatch-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-inline: -6px;
      width: calc(100% + 12px);
    }

    .rgb-swatch {
      width: max(38px, var(--_target-size));
      height: max(38px, var(--_target-size));
      border-radius: var(--_radius-full);
      position: relative;
      display: inline-flex;
      align-items: center;
      justify-content: center;
    }

    .rgb-swatch::before {
      content: '';
      width: 24px;
      height: 24px;
      border-radius: var(--_radius-full);
      background: var(--_swatch);
      border: 1.5px solid rgba(42, 28, 23, 0.22);
      box-shadow: 0 1px 3px rgba(0, 0, 0, 0.14);
      forced-color-adjust: none;
    }

    .rgb-swatch[aria-pressed='true']::before {
      border: 1.5px solid var(--_ink);
      box-shadow: 0 0 0 2px var(--_surface), 0 0 0 4px var(--_brand);
    }

    /* Music Assistant Turntable & Album Cover Wall */
    .turntable-bar {
      display: flex;
      align-items: center;
      gap: 12px;
    }

    .vinyl-disc {
      position: relative;
      width: 48px;
      height: 48px;
      border-radius: var(--_radius-full);
      flex: none;
      background: radial-gradient(
        circle at center,
        #26201c 0%,
        #26201c 26%,
        #181412 27%,
        #2c2521 38%,
        #15110f 50%,
        #27211d 64%,
        #14100e 100%
      );
      border: 1px solid var(--_hairline-strong);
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
      width: 24px;
      height: 24px;
      border-radius: var(--_radius-full);
      object-fit: cover;
      z-index: 1;
    }

    .vinyl-label {
      width: 20px;
      height: 20px;
      border-radius: var(--_radius-full);
      background: var(--_brand);
    }

    .vinyl-spindle {
      position: absolute;
      width: 5px;
      height: 5px;
      border-radius: var(--_radius-full);
      background: var(--_surface);
      z-index: 2;
    }

    .turntable-track {
      min-width: 0;
      flex: 1;
    }

    .turntable-title {
      font-size: 15px;
      font-weight: 600;
      color: var(--_ink);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .turntable-artist {
      margin-top: 2px;
      font-size: 13px;
      color: var(--_ink-subtle);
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
      min-inline-size: max(38px, var(--_target-size));
      min-block-size: max(38px, var(--_target-size));
      border-radius: var(--_radius-full);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      font-size: 15px;
      color: var(--_ink);
      transition: background-color 0.14s ease, opacity 0.14s ease;
    }

    .transport-btn:hover {
      background: var(--_surface-muted);
    }

    .transport-primary {
      background: var(--_brand);
      color: var(--_brand-ink);
    }

    .transport-primary:hover {
      background: var(--_brand);
      opacity: 0.9;
    }

    .playlist-status {
      font-size: 13.5px;
      color: var(--_ink-subtle);
    }

    .cover-wall {
      display: flex;
      align-items: flex-start;
      gap: 10px;
      overflow-x: auto;
      scroll-snap-type: x mandatory;
      scrollbar-width: none;
      padding: 2px 1px;
    }

    .cover-wall::-webkit-scrollbar {
      display: none;
    }

    .cover-tile {
      width: 72px;
      flex: none;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 6px;
      scroll-snap-align: start;
      text-align: center;
    }

    .cover-art {
      position: relative;
      width: 64px;
      height: 64px;
      border-radius: var(--_radius-md);
      overflow: hidden;
      background: var(--_surface-muted);
      border: 1px solid var(--_hairline-strong);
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
      font-size: 15px;
      font-weight: 700;
      color: var(--_ink-muted);
      letter-spacing: 0.03em;
    }

    .cover-name {
      width: 100%;
      font-size: 13px;
      font-weight: 500;
      line-height: 1.3;
      color: var(--_ink-muted);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .cover-tile:hover .cover-name {
      color: var(--_brand-text);
    }

    /* Bokushi Journal Callout Block for personal device commentary */
    .inspector-note {
      margin: 0;
      padding: 12px 14px;
      border-radius: var(--_radius-sm) var(--_radius-md) var(--_radius-md) var(--_radius-sm);
      border-inline-start: 3px solid var(--_brand);
      background: var(--_surface-muted);
      font-size: 14px;
      line-height: 1.65;
      color: var(--_ink-muted);
      text-wrap: pretty;
    }

    /* Transient non-blocking feedback toast (solid stationery card, 10px radius) */
    .toast {
      position: absolute;
      left: 50%;
      bottom: calc(76px + env(safe-area-inset-bottom, 0px));
      transform: translateX(-50%) translateY(6px);
      display: inline-flex;
      align-items: center;
      gap: 8px;
      padding: 8px 16px;
      border-radius: var(--_radius-md);
      background: var(--_surface);
      border: 1px solid var(--_hairline-strong);
      box-shadow: var(--_shadow-dock);
      font-size: 14px;
      font-weight: 500;
      color: var(--_ink);
      white-space: nowrap;
      max-width: calc(100% - 32px);
      opacity: 0;
      pointer-events: none;
      transition: opacity 0.18s ease, transform 0.18s ease;
      z-index: 12;
    }

    .toast[data-lifted='true'] {
      top: 72px;
      bottom: auto;
    }

    .toast[data-open='true'] {
      opacity: 1;
      transform: translateX(-50%) translateY(0);
      pointer-events: auto;
    }

    .toast[data-error='true'] {
      border-color: var(--_alert);
      color: var(--_alert);
    }

    .toast-icon {
      flex: none;
      font-size: 14px;
      line-height: 1;
    }

    .drawer-backdrop {
      position: absolute;
      inset: 0;
      z-index: 8;
      background: transparent;
      pointer-events: auto;
    }

    /* On-demand Solid Stationery Status Drawer (360px desktop, full-width bottom sheet mobile) */
    .drawer {
      position: absolute;
      top: 94px;
      right: 20px;
      width: min(360px, calc(100% - 40px));
      max-height: calc(100% - 174px);
      display: flex;
      flex-direction: column;
      background: var(--_surface);
      border: 1px solid var(--_hairline-strong);
      border-radius: var(--_radius-lg);
      box-shadow: var(--_shadow-drawer);
      overflow: hidden;
      z-index: 9;
      opacity: 0;
      transform: translateY(-4px) scale(0.99);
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
      padding: 16px 20px 10px;
    }

    .drawer-title {
      margin: 0;
      font-size: 17px;
      font-weight: 700;
      color: var(--_ink);
      text-wrap: balance;
    }

    .drawer-close {
      min-inline-size: max(36px, var(--_target-size));
      min-block-size: max(36px, var(--_target-size));
      margin-inline-end: -6px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      border-radius: var(--_radius-sm);
      font-size: 18px;
      color: var(--_ink-subtle);
      transition: background-color 0.15s ease, color 0.15s ease;
    }

    .drawer-close:hover {
      background: var(--_surface-muted);
      color: var(--_ink);
    }

    .drawer-tabs {
      display: grid;
      grid-template-columns: 1fr 1fr;
      padding: 0 20px;
      border-bottom: 1px solid var(--_hairline);
      gap: 6px;
    }

    .drawer-tab {
      position: relative;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      min-block-size: max(40px, var(--_target-size));
      padding: 0 8px;
      font-size: 14.5px;
      font-weight: 500;
      color: var(--_ink-subtle);
      transition: color 0.15s ease;
    }

    .drawer-tab:hover {
      color: var(--_ink);
    }

    .drawer-tab[aria-selected='true'] {
      color: var(--_ink);
      font-weight: 600;
    }

    .drawer-tab[aria-selected='true']::after {
      content: '';
      position: absolute;
      inset: auto 10px 0 10px;
      border-block-end: 2.5px solid var(--_brand);
    }

    .drawer-tab-count {
      font-size: 13px;
      font-variant-numeric: tabular-nums;
      color: var(--_ink-subtle);
    }

    .drawer-body {
      overflow-y: auto;
      overscroll-behavior: contain;
      padding: 0 20px 18px;
    }

    .drawer-env-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 14px;
      padding: 16px 0 14px;
      border-bottom: 1px solid var(--_hairline);
    }

    .env-col-label {
      display: flex;
      align-items: center;
      gap: 6px;
      font-size: 13px;
      font-weight: 500;
      color: var(--_ink-subtle);
    }

    .env-col-value {
      margin-top: 6px;
      font-size: 22px;
      font-weight: 700;
      letter-spacing: -0.02em;
      font-variant-numeric: tabular-nums;
      color: var(--_ink);
      line-height: 1.2;
    }

    .env-col-sub {
      margin-top: 4px;
      font-size: 13px;
      color: var(--_ink-muted);
      font-variant-numeric: tabular-nums;
    }

    .drawer-section-title {
      margin: 18px 0 8px;
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 8px;
      font-size: 13px;
      font-weight: 600;
      color: var(--_ink-subtle);
    }

    .drawer-section-lux {
      font-size: 13px;
      font-weight: 500;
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
      grid-template-columns: minmax(0, 1fr) 42px;
      align-items: center;
      gap: 6px;
    }

    .device-list[data-readonly='true'] .device-row {
      grid-template-columns: minmax(0, 1fr);
    }

    .device-main-btn {
      flex: 1;
      min-width: 0;
      min-block-size: 46px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 8px 8px 8px 6px;
      margin-inline-start: -6px;
      text-align: left;
      border-radius: var(--_radius-md);
      transition: background-color 0.15s ease;
    }

    .device-main-btn:hover {
      background: var(--_surface-muted);
    }

    .device-main-btn[data-busy='true'] {
      opacity: 0.85;
    }

    .device-left {
      display: flex;
      align-items: center;
      gap: 10px;
      min-width: 0;
    }

    .device-text {
      min-width: 0;
    }

    .device-name {
      font-size: 14.5px;
      font-weight: 500;
      color: var(--_ink);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .device-sub {
      margin-top: 2px;
      font-size: 13px;
      color: var(--_ink-subtle);
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .device-state {
      font-size: 13.5px;
      color: var(--_ink-subtle);
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
      text-align: right;
      flex: none;
    }

    .device-state[data-active='true'] {
      color: var(--_ink);
      font-weight: 600;
    }

    .device-power-btn {
      width: 38px;
      height: 38px;
      justify-self: center;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      border-radius: var(--_radius-full);
      border: 1px solid var(--_hairline-strong);
      background: transparent;
      color: var(--_ink-subtle);
      flex: none;
      transition: background-color 0.14s ease, color 0.14s ease, border-color 0.14s ease;
    }

    @media (pointer: coarse) {
      .device-row {
        grid-template-columns: minmax(0, 1fr) 44px;
      }

      .device-main-btn {
        min-block-size: 48px;
      }

      .device-power-btn {
        width: 44px;
        height: 44px;
      }
    }

    .device-row-chevron {
      justify-self: center;
      font-size: 15px;
      line-height: 1;
      color: var(--_ink-subtle);
      opacity: 0.55;
      pointer-events: none;
      transition: opacity 0.14s ease, color 0.14s ease;
    }

    .device-row:hover .device-row-chevron {
      opacity: 1;
      color: var(--_ink);
    }

    .device-power-btn:hover {
      background: var(--_surface-muted);
      color: var(--_ink);
    }

    .device-power-btn[aria-pressed='true'] {
      background: var(--_brand-soft);
      border-color: var(--_brand-border);
      color: var(--_brand-text);
    }

    .device-power-btn[data-tone='cool'][aria-pressed='true'] {
      background: color-mix(in srgb, var(--_cool) 16%, transparent);
      border-color: color-mix(in srgb, var(--_cool) 48%, transparent);
      color: var(--_cool);
    }

    .device-power-btn[data-tone='active'][aria-pressed='true'] {
      background: var(--_accent-soft);
      border-color: color-mix(in srgb, var(--_accent) 52%, transparent);
      color: var(--_accent);
    }

    .device-power-btn[data-pending='true'] {
      opacity: 0.72;
    }

    .device-power-btn .power-icon {
      width: 16px;
      height: 16px;
    }

    .exhibit-row {
      display: block;
    }

    .exhibit-row-btn {
      width: calc(100% + 12px);
      margin-inline: -6px;
      min-block-size: 44px;
      padding: 8px 6px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      border-radius: var(--_radius-md);
      text-align: left;
      transition: background-color 0.14s ease;
    }

    .exhibit-row-btn:hover {
      background: var(--_surface-muted);
    }

    .exhibit-row-room {
      font-size: 13px;
      color: var(--_ink-subtle);
      white-space: nowrap;
      flex: none;
    }

    .drawer-empty {
      padding: 20px 0;
      font-size: 14px;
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
      max-width: 420px;
      width: 100%;
      background: var(--_surface);
      border: 1px solid var(--_hairline-strong);
      border-radius: var(--_radius-lg);
      padding: 22px 24px;
      box-shadow: var(--_shadow-drawer);
    }

    .state-card-title {
      margin: 0 0 8px;
      font-size: 17px;
      font-weight: 700;
      color: var(--_ink);
      text-wrap: balance;
    }

    .state-card-title[data-error='true'] {
      color: var(--_alert);
    }

    .state-card-msg {
      margin: 0;
      font-size: 14px;
      line-height: 1.6;
      color: var(--_ink-muted);
      overflow-wrap: break-word;
      text-wrap: pretty;
    }

    .state-card-code {
      margin: 12px 0 0;
      padding: 12px 14px;
      border-radius: var(--_radius-md);
      background: var(--_surface-muted);
      border: 1px solid var(--_hairline);
      font-family: var(--_mono);
      font-size: 13px;
      line-height: 1.5;
      color: var(--_ink);
      white-space: pre-wrap;
      overflow-wrap: anywhere;
      max-height: 180px;
      overflow-y: auto;
    }

    .state-card-actions {
      margin-top: 16px;
      display: flex;
      justify-content: flex-end;
    }

    .loading-pill {
      display: inline-flex;
      align-items: center;
      gap: 10px;
      padding: 10px 18px;
      border-radius: var(--_radius-md);
      background: var(--_surface);
      border: 1px solid var(--_hairline-strong);
      box-shadow: var(--_shadow-dock);
      font-size: 14px;
      font-weight: 500;
      color: var(--_ink-muted);
    }

    .loading-dot {
      width: 8px;
      height: 8px;
      border-radius: var(--_radius-full);
      background: var(--_brand);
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
      border: 1px solid var(--_hairline-strong);
      border-radius: var(--_radius-lg);
      background: var(--_surface);
      color: var(--_ink);
      padding: 22px 24px 20px;
      max-width: min(400px, calc(100vw - 32px));
      width: 100%;
      box-shadow: var(--_shadow-drawer);
    }

    dialog.confirm-dialog:modal {
      overscroll-behavior: contain;
    }

    dialog.confirm-dialog::backdrop {
      background: rgba(20, 14, 11, 0.45);
      overflow: hidden;
      overscroll-behavior: contain;
    }

    .confirm-heading {
      margin: 0 0 10px;
      font-size: 17px;
      font-weight: 700;
      line-height: 1.3;
      color: var(--_ink);
      text-wrap: balance;
    }

    .confirm-desc {
      margin: 0 0 20px;
      font-size: 14px;
      line-height: 1.6;
      color: var(--_ink-muted);
      text-wrap: pretty;
    }

    .confirm-actions {
      display: flex;
      justify-content: flex-end;
      gap: 10px;
    }

    .btn-secondary,
    .btn-danger {
      min-block-size: max(38px, var(--_target-size));
      min-inline-size: var(--_target-size);
      padding: 0 16px;
      border-radius: var(--_radius-md);
      font-size: 14px;
      font-weight: 600;
      transition: background-color 0.15s ease, opacity 0.15s ease;
    }

    .btn-secondary {
      border: 1px solid var(--_hairline-strong);
      color: var(--_ink);
      background: var(--_surface-muted);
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
        inset: max(14px, env(safe-area-inset-top, 0px)) 14px auto 14px;
        gap: 10px;
      }

      .title {
        font-size: 20px;
      }

      .subtitle,
      .env-line {
        font-size: 13px;
      }

      .live-trigger {
        padding: 5px 10px;
        font-size: 13px;
      }

      .control-dock {
        bottom: calc(14px + env(safe-area-inset-bottom, 0px));
        padding: 3px 6px;
      }

      .dock-mode-group,
      .dock-mode-divider {
        display: none;
      }

      .view-menu-mode-row {
        display: grid;
      }

      .dock-tab {
        min-inline-size: max(40px, var(--_target-size));
        padding: 0 8px;
        font-size: 13.5px;
      }

      .dock-divider {
        margin: 0 5px;
      }

      .drawer {
        top: auto;
        left: 12px;
        right: 12px;
        bottom: calc(70px + env(safe-area-inset-bottom, 0px));
        width: auto;
        max-height: 60%;
        transform: translateY(8px) scale(0.99);
      }

      .drawer[data-open='true'] {
        transform: translateY(0) scale(1);
      }

      .toast {
        bottom: calc(72px + env(safe-area-inset-bottom, 0px));
        font-size: 13.5px;
        padding: 8px 14px;
      }

      .toast[data-lifted='true'] {
        top: 66px;
        bottom: auto;
      }

      .shell[data-inspected='true'] .control-dock {
        opacity: 0;
        visibility: hidden;
        transform: translateX(-50%) translateY(14px);
        pointer-events: none;
      }

      .speech-bubble-card {
        max-width: min(300px, calc(100cqi - 24px));
      }

      .speech-bubble-body {
        display: -webkit-box;
        -webkit-line-clamp: 4;
        -webkit-box-orient: vertical;
        overflow: hidden;
      }

      .inspector-sheet {
        top: auto;
        left: 12px;
        right: 12px;
        bottom: calc(12px + env(safe-area-inset-bottom, 0px));
        width: auto;
        max-height: min(520px, 68%);
        transform: translateY(14px) scale(0.99);
      }

      .inspector-header {
        padding: 14px 16px 10px;
      }

      .inspector-body {
        padding: 12px 16px 16px;
        gap: 13px;
      }

      .inspector-controls {
        gap: 13px;
      }

      .insp-group {
        gap: 9px;
      }

      .inspector-note {
        padding: 10px 12px;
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
      .live-trigger,
      .toast,
      .state-card,
      .loading-pill,
      .seg-tray,
      .telemetry-strip,
      .inspector-note,
      dialog.confirm-dialog {
        border: 1px solid CanvasText;
        box-shadow: none;
      }

      .dock-tab[aria-pressed='true']::after,
      .drawer-tab[aria-selected='true']::after {
        background: Highlight;
        border-color: Highlight;
      }

      .insp-pill[aria-pressed='true'],
      .insp-action-btn[aria-pressed='true'],
      .insp-btn-primary,
      .view-menu-mode-btn[aria-pressed='true'],
      .transport-primary,
      .btn-danger {
        background: Highlight;
        color: HighlightText;
        border-color: Highlight;
      }

      .device-power-btn[aria-pressed='true'] {
        border-color: Highlight;
        color: Highlight;
      }

      .marker-dot-core,
      .status-dot,
      .live-dot {
        forced-color-adjust: none;
      }

      .insp-switch-track {
        border: 1px solid ButtonText;
      }

      .insp-switch[aria-checked='true'] .insp-switch-track {
        background: Highlight;
      }
    }
  }
`;
