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
      font-family: var(--hakoniwa-font, inherit);
      letter-spacing: 0.005em;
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
    /*
     * Matte Zero-Shadow Architectural Stone-and-Paper System (heyanpo.com-inspired)
     * paired with authentic smart-home semantic colors & personal #fb8f68 nav mark.
     * Depth comes from 3 tonal matte steps (--_bg -> --_surface -> --_raised) + crisp 1px hairlines,
     * never heavy drop shadows or frosted blur.
     */
    .shell {
      --_r-sm: 6px;
      --_r-in: 8px;
      --_r-out: 14px;
      --_r-full: 9999px;

      --_bg: var(--hakoniwa-bg, #f7f4ee);
      --_surface: var(--hakoniwa-surface, #fdfbf7);
      --_surface-solid: var(--hakoniwa-surface-solid, #fdfbf7);
      --_raised: var(--hakoniwa-raised, #efe9df);
      --_ink: var(--hakoniwa-ink, #1f1b16);
      --_ink-muted: var(--hakoniwa-ink-muted, #5e554a);
      --_ink-subtle: var(--hakoniwa-ink-subtle, #72685c);
      --_line: var(--hakoniwa-hairline, rgba(31, 27, 22, 0.12));
      --_line2: var(--hakoniwa-hairline-strong, rgba(31, 27, 22, 0.24));
      --_hover-bg: rgba(31, 27, 22, 0.05);
      --_active-bg: rgba(31, 27, 22, 0.09);

      /* Personal #fb8f68 navigation / tab underline mark */
      --_brand: var(--hakoniwa-brand, #fb8f68);

      /* Smart-home physical semantic palette (Day) */
      --_accent: var(--hakoniwa-accent, #456f5a);
      --_accent-soft: rgba(69, 111, 90, 0.14);
      --_accent-border: rgba(69, 111, 90, 0.36);

      --_warm: #c97b32;
      --_warm-soft: rgba(201, 123, 50, 0.15);
      --_warm-border: rgba(201, 123, 50, 0.42);
      --_warm-track: #d99148;

      --_cool: #2f708d;
      --_cool-soft: rgba(47, 112, 141, 0.14);
      --_cool-border: rgba(47, 112, 141, 0.40);

      --_alert: #b03a2a;
      --_alert-bg: #b03a2a;
      --_alert-ink: #ffffff;
      --_focus: #1f1b16;
      --_text-halo: rgba(247, 244, 238, 0.88);
      --_mono: 'DM Mono', 'SF Mono', ui-monospace, Menlo, Consolas, monospace;

      color-scheme: light;
      color: var(--_ink);
      background: var(--_bg);
      transition: background-color 0.3s ease, color 0.3s ease;
    }

    .shell[data-surface='night'] {
      --_bg: var(--hakoniwa-night-bg, #26221e);
      --_surface: var(--hakoniwa-night-surface, #322d27);
      --_surface-solid: var(--hakoniwa-night-surface-solid, #322d27);
      --_raised: var(--hakoniwa-night-raised, #3d3730);
      --_ink: var(--hakoniwa-night-ink, #f3eee6);
      --_ink-muted: var(--hakoniwa-night-ink-muted, #d2c9bb);
      --_ink-subtle: var(--hakoniwa-night-ink-subtle, #a59b8d);
      --_line: var(--hakoniwa-night-hairline, rgba(243, 238, 230, 0.14));
      --_line2: var(--hakoniwa-night-hairline-strong, rgba(243, 238, 230, 0.28));
      --_hover-bg: rgba(243, 238, 230, 0.06);
      --_active-bg: rgba(243, 238, 230, 0.11);

      --_brand: var(--hakoniwa-night-brand, #fb8f68);

      /* Smart-home physical semantic palette (Night) */
      --_accent: var(--hakoniwa-night-accent, #9cc4ae);
      --_accent-soft: rgba(156, 196, 174, 0.18);
      --_accent-border: rgba(156, 196, 174, 0.45);

      --_warm: #e6a866;
      --_warm-soft: rgba(230, 168, 102, 0.18);
      --_warm-border: rgba(230, 168, 102, 0.48);
      --_warm-track: #dfa15e;

      --_cool: #83c2df;
      --_cool-soft: rgba(131, 194, 223, 0.18);
      --_cool-border: rgba(131, 194, 223, 0.46);

      --_alert: #ef8a7f;
      --_alert-bg: #b83a2e;
      --_alert-ink: #ffffff;
      --_focus: #f3eee6;
      --_text-halo: rgba(38, 34, 30, 0.84);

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
      border-radius: var(--ha-card-border-radius, var(--_r-out, 14px));
      border: var(--ha-card-border-width, 1px) solid
        var(--ha-card-border-color, var(--divider-color, rgba(31, 27, 22, 0.12)));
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

    /* Generous gallery-scale outer margin (24px top / 28px sides on desktop) */
    .hud-header {
      position: absolute;
      inset: max(24px, env(safe-area-inset-top, 0px)) 28px auto 28px;
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 16px;
      pointer-events: none;
      z-index: 5;
    }

    /* Invisible against overview backdrop; quietly protects HUD legibility over bright/dark close-ups */
    .hud-header::before {
      content: '';
      position: absolute;
      inset: calc(-1 * max(24px, env(safe-area-inset-top, 0px))) -28px -36px -28px;
      background: linear-gradient(
        180deg,
        rgba(247, 244, 238, 0.42) 0%,
        rgba(247, 244, 238, 0.14) 58%,
        transparent 100%
      );
      pointer-events: none;
      z-index: -1;
    }

    .shell[data-surface='night'] .hud-header::before {
      background: linear-gradient(
        180deg,
        rgba(24, 21, 18, 0.62) 0%,
        rgba(24, 21, 18, 0.24) 60%,
        transparent 100%
      );
    }

    .shell[data-surface='night'] .subtitle,
    .shell[data-surface='night'] .env-line {
      color: var(--_ink-muted);
    }
  }

  @layer components {
    /* Monumental editorial room title + quiet subtitle */
    .title-block {
      min-width: 0;
      max-width: 56%;
    }

    .title {
      margin: 0;
      font-size: 28px;
      font-weight: 600;
      letter-spacing: -0.02em;
      line-height: 1.18;
      color: var(--_ink);
      text-wrap: balance;
      text-shadow: 0 1px 12px var(--_text-halo);
    }

    .subtitle {
      margin: 5px 0 0;
      font-size: 13px;
      font-weight: 400;
      line-height: 1.4;
      color: var(--_ink-subtle);
      font-variant-numeric: tabular-nums;
      text-shadow: 0 1px 10px var(--_text-halo);
    }

    .telemetry-corner {
      display: flex;
      flex-direction: column;
      align-items: flex-end;
      gap: 4px;
      pointer-events: auto;
      margin-inline-start: auto;
    }

    /* Frameless right-aligned live status trigger, strictly flush with the 28px right axis */
    .live-trigger {
      display: inline-flex;
      align-items: center;
      gap: 7px;
      min-block-size: max(28px, var(--_target-size));
      min-inline-size: max(32px, var(--_target-size));
      padding: 2px 0;
      border-radius: var(--_r-sm);
      font-size: 14px;
      font-weight: 500;
      line-height: 1.25;
      color: var(--_ink);
      font-variant-numeric: tabular-nums;
      text-shadow: 0 1px 10px var(--_text-halo);
      transition: opacity 0.16s ease;
    }

    .live-trigger:hover {
      opacity: 0.78;
    }

    .live-dot {
      width: 7px;
      height: 7px;
      border-radius: var(--_r-full);
      background: var(--_accent);
      flex: none;
    }

    .live-dot[data-offline='true'] {
      background: var(--_ink-subtle);
    }

    .live-chevron {
      font-size: 14px;
      color: var(--_ink-subtle);
      transition: transform 0.18s ease;
    }

    .live-trigger[aria-expanded='true'] .live-chevron {
      transform: rotate(90deg);
      color: var(--_ink);
    }

    .env-line {
      margin: 0;
      font-size: 13px;
      font-weight: 400;
      line-height: 1.35;
      color: var(--_ink-subtle);
      font-variant-numeric: tabular-nums;
      pointer-events: none;
      text-shadow: 0 1px 10px var(--_text-halo);
    }

    .stage-kbd-hint {
      position: absolute;
      left: 50%;
      top: 24px;
      transform: translateX(-50%);
      padding: 5px 12px;
      border-radius: var(--_r-in);
      background: var(--_surface);
      border: 1px solid var(--_line2);
      font-size: 13px;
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

    /* Device Markers layer (Dual-Tree DOM controls) */
    .markers-layer {
      position: absolute;
      inset: 0;
      pointer-events: none;
      overflow: hidden;
      z-index: 4;
    }

    /* High-contrast inverted spatial hover tag with 1px pointer stem (heyanpo.com signature) */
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
      background: var(--_ink);
      color: var(--_surface);
      border-radius: var(--_r-sm);
      padding: 5px 10px;
      max-width: min(340px, calc(100cqi - 24px));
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
      width: 1.5px;
      height: 11px;
      background: var(--_ink);
      opacity: 0.85;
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
      font-size: 13px;
      line-height: 1.3;
      white-space: nowrap;
    }

    .hover-tag-name {
      font-weight: 600;
      color: var(--_surface);
      min-width: 0;
      flex: 0 1 auto;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .hover-tag-state {
      color: var(--_surface);
      opacity: 0.72;
      font-size: 13px;
      font-variant-numeric: tabular-nums;
      padding-inline-start: 7px;
      border-inline-start: 1px solid color-mix(in srgb, var(--_surface) 28%, transparent);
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
      border-radius: var(--_r-full);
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
      width: 11px;
      height: 11px;
      border-radius: var(--_r-full);
      border: 2px solid var(--_surface);
      background: var(--_ink-subtle);
      transition: transform 0.16s ease, background-color 0.2s ease;
    }

    .marker-dot-btn:active .marker-dot-core {
      transform: scale(1.2);
    }

    .marker-dot-btn[data-tone='warm'] .marker-dot-core {
      background: var(--_warm);
      box-shadow: 0 0 0 3px var(--_warm-soft);
    }

    .marker-dot-btn[data-tone='active'] .marker-dot-core {
      background: var(--_accent);
      box-shadow: 0 0 0 3px var(--_accent-soft);
    }

    .marker-dot-btn[data-tone='cool'] .marker-dot-core {
      background: var(--_cool);
      box-shadow: 0 0 0 3px var(--_cool-soft);
    }

    .marker-dot-btn[data-tone='alert'] .marker-dot-core {
      background: var(--_alert);
      box-shadow: 0 0 0 3px color-mix(in srgb, var(--_alert) 24%, transparent);
    }

    .marker-dot-btn[data-tone='offline'] .marker-dot-core {
      background: transparent;
      border: 1.5px dashed var(--_ink-subtle);
    }

    .status-dot {
      width: 7px;
      height: 7px;
      border-radius: var(--_r-full);
      flex: none;
      background: transparent;
      border: 1.5px solid var(--_line2);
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
      opacity: 0.7;
    }

    /*
     * Bottom Architectural Ruler Dock (heyanpo.com signature):
     * Zero drop shadow, crisp 1px outer hairline (14px radius), full-height inner dividers,
     * clean 1.5px underline active states (no grey box fill behind 3D!).
     */
    .control-dock {
      position: absolute;
      left: 50%;
      bottom: calc(24px + env(safe-area-inset-bottom, 0px));
      transform: translateX(-50%) translateY(0);
      display: inline-flex;
      align-items: stretch;
      min-block-size: 46px;
      padding: 0 4px;
      border-radius: var(--_r-out);
      background: var(--_surface);
      border: 1px solid var(--_line2);
      z-index: 6;
      max-width: calc(100% - 32px);
      opacity: 1;
      transition: transform 0.2s cubic-bezier(0.16, 1, 0.3, 1), opacity 0.16s ease;
    }

    .view-menu {
      position: absolute;
      top: 0;
      left: 0;
      display: flex;
      flex-direction: column;
      align-items: stretch;
      gap: 0;
      padding: 8px 10px 10px;
      max-width: calc(100% - 24px);
      border-radius: var(--_r-out);
      background: var(--_surface);
      border: 1px solid var(--_line2);
      z-index: 9;
      opacity: 0;
      transition: opacity 0.14s ease;
    }

    .view-menu-mode-row {
      display: none;
      grid-template-columns: 1fr 1fr;
      gap: 0;
      margin-bottom: 8px;
      border-radius: var(--_r-in);
      border: 1px solid var(--_line2);
      overflow: hidden;
    }

    .view-menu-mode-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-block-size: max(36px, var(--_target-size));
      padding: 0 12px;
      font-size: 14px;
      font-weight: 500;
      color: var(--_ink-subtle);
      transition: background-color 0.14s ease, color 0.14s ease;
    }

    .view-menu-mode-btn + .view-menu-mode-btn {
      border-inline-start: 1px solid var(--_line);
    }

    .view-menu-mode-btn:hover {
      background: var(--_raised);
      color: var(--_ink);
    }

    .view-menu-mode-btn[aria-pressed='true'] {
      background: var(--_raised);
      color: var(--_ink);
      font-weight: 600;
    }

    .view-menu-actions {
      display: inline-flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: center;
      gap: 2px;
    }

    .view-menu-legend {
      margin-top: 8px;
      padding: 8px 6px 2px;
      border-top: 1px solid var(--_line);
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
      min-block-size: max(36px, var(--_target-size));
      min-inline-size: max(40px, var(--_target-size));
      padding: 0 10px;
      border-radius: var(--_r-in);
      font-size: 13.5px;
      font-weight: 500;
      color: var(--_ink);
      white-space: nowrap;
      transition: background-color 0.14s ease;
    }

    .view-menu-btn:hover {
      background: var(--_raised);
    }

    .dock-group {
      display: inline-flex;
      align-items: center;
      gap: 2px;
      padding: 3px 2px;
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

    /* Full-height hairline dividers across the 46px ruler bar */
    .dock-divider {
      width: 1px;
      align-self: stretch;
      background: var(--_line);
      margin: 0 4px;
      flex: none;
    }

    .dock-tab {
      position: relative;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-block-size: max(38px, var(--_target-size));
      min-inline-size: max(40px, var(--_target-size));
      padding: 0 12px;
      border-radius: var(--_r-in);
      font-size: 14px;
      font-weight: 450;
      color: var(--_ink-subtle);
      white-space: nowrap;
      flex: none;
      transition: color 0.16s ease, background-color 0.16s ease;
    }

    .dock-tab:hover {
      color: var(--_ink);
      background: var(--_raised);
    }

    .dock-tab[aria-pressed='true'] {
      color: var(--_ink);
      font-weight: 600;
    }

    /* Personal #fb8f68 underline on active room tab */
    .dock-rooms .dock-tab[aria-pressed='true']::after {
      content: '';
      position: absolute;
      left: 12px;
      right: 12px;
      bottom: 6px;
      height: 2px;
      border-radius: 1px;
      background: var(--_brand);
    }

    /* Clean ink hairline underline on active 2D/3D (matches heyanpo.com, no grey box) */
    .dock-tab.mode-tab {
      font-size: 13.5px;
      min-inline-size: 38px;
      padding: 0 9px;
      letter-spacing: 0.02em;
    }

    .dock-tab.mode-tab[aria-pressed='true']::after {
      content: '';
      position: absolute;
      left: 9px;
      right: 9px;
      bottom: 6px;
      height: 1.5px;
      background: var(--_ink);
    }

    .view-menu-trigger {
      margin: 3px 2px;
    }

    @media (pointer: coarse) {
      .control-dock {
        min-block-size: 48px;
        padding: 0 4px;
      }
    }

    /* 3D-anchored matte speech bubble — zero shadow, crisp 1px hairline */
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
      align-items: stretch;
      gap: 0;
      background: var(--_surface);
      border: 1px solid var(--_line2);
      border-radius: var(--_r-out);
      overflow: hidden;
      padding: 0;
      font-size: 14px;
      line-height: 1.55;
      color: var(--_ink);
      width: max-content;
      max-width: min(336px, calc(100cqi - 24px));
      box-sizing: border-box;
      white-space: normal;
      overflow-wrap: break-word;
      text-wrap: pretty;
      position: relative;
    }

    .speech-bubble-card[data-titled='true'] {
      flex-direction: column;
      align-items: stretch;
      gap: 6px;
      padding: 13px 16px 14px;
    }

    .speech-bubble-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
    }

    /* Borderless architectural action — zero nested box inside the bubble */
    .speech-bubble-focus-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-inline-size: max(40px, var(--_target-size));
      min-block-size: max(38px, var(--_target-size));
      padding: 0 11px;
      border: 0;
      border-inline-start: 1px solid var(--_line);
      border-radius: 0;
      color: var(--_ink-subtle);
      line-height: 1;
      flex: none;
      transition: background-color 0.14s ease, color 0.14s ease;
    }

    .speech-bubble-focus-btn .power-icon {
      width: 15px;
      height: 15px;
    }

    .speech-bubble-focus-btn:hover {
      background: var(--_raised);
      color: var(--_ink);
    }

    .speech-bubble-card[data-titled='true'] .speech-bubble-focus-btn {
      min-inline-size: max(30px, var(--_target-size));
      min-block-size: max(30px, var(--_target-size));
      padding: 0;
      margin-inline-end: -6px;
      border-inline-start: 0;
      border-radius: var(--_r-in);
    }

    .speech-bubble-arrow {
      width: 1.5px;
      height: 12px;
      background: var(--_ink);
      opacity: 0.45;
      top: 100%;
    }

    .speech-bubble[data-placement='bottom'] .speech-bubble-arrow {
      top: auto;
      bottom: 100%;
    }

    .speech-bubble-title {
      font-size: 15px;
      font-weight: 600;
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
      padding: 10px 14px;
      font-weight: 500;
      color: var(--_ink);
    }

    /*
     * Matte Zero-Shadow Inspector Sheet (heyanpo.com material + tactile smart-home controls):
     * Aligned cleanly with the 24px/28px gallery frame.
     */
    .inspector-sheet {
      position: absolute;
      top: 24px;
      right: 28px;
      width: min(336px, calc(100% - 56px));
      max-height: calc(100% - 48px);
      display: flex;
      flex-direction: column;
      background: var(--_surface);
      border: 1px solid var(--_line2);
      border-radius: var(--_r-out);
      overflow: hidden;
      opacity: 0;
      transform: translateY(-4px);
      pointer-events: none;
      z-index: 9;
      transition: transform 0.2s cubic-bezier(0.16, 1, 0.3, 1), opacity 0.16s ease;
    }

    .inspector-sheet[data-open='true'] {
      opacity: 1;
      transform: translateY(0);
      pointer-events: auto;
    }

    .inspector-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 13px 16px 11px;
      border-bottom: 1px solid var(--_line);
    }

    .inspector-title-wrap {
      display: flex;
      align-items: center;
      gap: 9px;
      min-width: 0;
    }

    /* Semantic domain icon badge (glances ON vs OFF in 50ms) */
    .domain-badge {
      width: 28px;
      height: 28px;
      border-radius: var(--_r-in);
      background: var(--_raised);
      color: var(--_ink-subtle);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex: none;
      transition: background-color 0.18s ease, color 0.18s ease;
    }

    .domain-badge[data-tone='warm'] {
      background: var(--_warm-soft);
      color: var(--_warm);
    }

    .domain-badge[data-tone='cool'] {
      background: var(--_cool-soft);
      color: var(--_cool);
    }

    .domain-badge[data-tone='active'] {
      background: var(--_accent-soft);
      color: var(--_accent);
    }

    .domain-badge[data-tone='alert'] {
      background: color-mix(in srgb, var(--_alert) 16%, transparent);
      color: var(--_alert);
    }

    .domain-badge .domain-icon {
      width: 16px;
      height: 16px;
    }

    .inspector-title {
      margin: 0;
      font-size: 15.5px;
      font-weight: 600;
      letter-spacing: -0.01em;
      color: var(--_ink);
      line-height: 1.3;
      min-width: 0;
      text-wrap: balance;
    }

    .inspector-header-actions {
      display: flex;
      align-items: center;
      gap: 2px;
      margin-inline-end: -6px;
      flex: none;
    }

    .inspector-icon-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-block-size: max(32px, var(--_target-size));
      min-inline-size: max(32px, var(--_target-size));
      border-radius: var(--_r-in);
      font-size: 16px;
      color: var(--_ink-subtle);
      flex: none;
      transition: background-color 0.14s ease, color 0.14s ease;
    }

    .inspector-icon-btn:hover {
      background: var(--_raised);
      color: var(--_ink);
    }

    .ha-ctrl-icon {
      --mdc-icon-size: 17px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      line-height: 1;
    }

    /* Matte tactile HA slider override (semantic physical light/fan color!) */
    ha-control-slider.hakoniwa-ha-slider {
      display: block;
      inline-size: 100%;
      margin-top: 4px;
      --control-slider-thickness: 28px;
      --control-slider-border-radius: var(--_r-in);
      --control-slider-color: var(--_accent);
      --control-slider-background: var(--_raised);
      --control-slider-background-opacity: 1;
    }

    .slider-bare ha-control-slider.hakoniwa-ha-slider {
      margin-top: 0;
    }

    ha-control-slider.hakoniwa-ha-slider[data-variant='brightness'] {
      --control-slider-color: var(--_warm-track);
    }

    .slider-compact ha-control-slider.hakoniwa-ha-slider {
      --control-slider-thickness: 24px;
    }

    .inspector-body {
      overflow-y: auto;
      overscroll-behavior: contain;
      padding: 0 16px 16px;
      display: flex;
      flex-direction: column;
    }

    .inspector-controls {
      display: flex;
      flex-direction: column;
    }

    .insp-group {
      display: flex;
      flex-direction: column;
      gap: 11px;
      padding: 14px 0;
    }

    .insp-group + .insp-group {
      border-top: 1px solid var(--_line);
    }

    .insp-secondary {
      gap: 10px;
      padding: 12px 0;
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
      font-variant-numeric: tabular-nums;
      color: var(--_ink);
    }

    .hero-readout[data-muted='true'] {
      color: var(--_ink-subtle);
      font-size: 20px;
      font-weight: 500;
      letter-spacing: -0.01em;
    }

    .hero-readout[data-pending='true'] {
      color: var(--_warm);
      font-size: 16px;
      font-weight: 500;
    }

    .hero-sub {
      font-size: 13px;
      font-weight: 400;
      color: var(--_ink-subtle);
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }

    /* Compact Climate Hero Row: Target Temp + Room Temp on left, tactile −/+ + semantic switch on right */
    .climate-hero-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
    }

    .climate-readout-block {
      display: flex;
      flex-direction: column;
      gap: 2px;
      min-width: 0;
    }

    .climate-target-value {
      font-size: 28px;
      font-weight: 600;
      letter-spacing: -0.03em;
      line-height: 1.08;
      font-variant-numeric: tabular-nums;
      color: var(--_ink);
    }

    .climate-hero-row[data-muted='true'] .climate-target-value {
      color: var(--_ink-subtle);
    }

    .climate-current-sub {
      font-size: 13px;
      color: var(--_ink-subtle);
      font-variant-numeric: tabular-nums;
    }

    .climate-hero-controls {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      flex: none;
    }

    .stepper-btn {
      min-inline-size: max(36px, var(--_target-size));
      min-block-size: max(36px, var(--_target-size));
      border-radius: var(--_r-in);
      border: 1px solid var(--_line2);
      background: var(--_raised);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      font-size: 17px;
      font-weight: 500;
      color: var(--_ink);
      transition: background-color 0.14s ease, border-color 0.14s ease;
    }

    .stepper-btn:hover:not(:disabled) {
      border-color: var(--_ink);
    }

    .stepper-btn:disabled {
      opacity: 0.32;
      cursor: not-allowed;
    }

    /* Semantic Physical Smart-Home Switch (Warm Amber / Ice Blue / Fresh Sage) */
    .insp-switch {
      display: inline-flex;
      align-items: center;
      justify-content: flex-end;
      min-block-size: max(34px, var(--_target-size));
      min-inline-size: max(46px, var(--_target-size));
      padding: 0;
      margin-inline-start: 2px;
      flex: none;
    }

    .insp-switch-track {
      position: relative;
      display: inline-flex;
      align-items: center;
      width: 44px;
      height: 26px;
      padding: 3px;
      border-radius: var(--_r-full);
      background: var(--_raised);
      border: 1px solid var(--_line2);
      transition: background-color 0.18s ease, border-color 0.18s ease;
    }

    .insp-switch-thumb {
      width: 18px;
      height: 18px;
      border-radius: var(--_r-full);
      background: var(--_ink-subtle);
      transform: translateX(0);
      transition: transform 0.18s cubic-bezier(0.16, 1, 0.3, 1), background-color 0.18s ease;
    }

    .insp-switch[aria-checked='true'] .insp-switch-track {
      border-color: transparent;
    }

    .insp-switch[aria-checked='true'] .insp-switch-thumb {
      background: #ffffff;
      transform: translateX(18px);
    }

    .insp-switch[aria-checked='true'][data-tone='warm'] .insp-switch-track {
      background: var(--_warm-track);
    }

    .insp-switch[aria-checked='true'][data-tone='cool'] .insp-switch-track {
      background: var(--_cool);
    }

    .insp-switch[aria-checked='true'][data-tone='active'] .insp-switch-track {
      background: var(--_accent);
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

    /* Clean open hairline telemetry row */
    .telemetry-strip {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 10px 16px;
      padding-top: 10px;
      border-top: 1px solid var(--_line);
    }

    .telemetry-cell {
      display: inline-flex;
      align-items: baseline;
      gap: 6px;
      min-width: 0;
    }

    .telemetry-cell-label {
      font-size: 13px;
      color: var(--_ink-subtle);
      white-space: nowrap;
    }

    .telemetry-cell-value {
      font-size: 14.5px;
      font-weight: 600;
      color: var(--_ink);
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }

    /*
     * Matte Tactile Dimmer / Speed / Volume Bar (28px physical bar, semantic light fill,
     * crisp 1px border & 2px vertical hairline indicator tick — zero ugly 4px HTML wire!).
     */
    .slider-field {
      flex: 1;
      min-width: 0;
      width: 100%;
      display: flex;
      flex-direction: column;
      gap: 5px;
      transition: opacity 0.18s ease;
    }

    .slider-field[data-dimmed='true'] input.hakoniwa-slider,
    .slider-field[data-dimmed='true'] ha-control-slider.hakoniwa-ha-slider {
      opacity: 0.48;
    }

    .slider-field[data-dimmed='true'] input.hakoniwa-slider:not([data-variant='kelvin']) {
      --_track-fill: var(--_line2);
    }

    .slider-label-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      font-size: 13px;
      color: var(--_ink-subtle);
    }

    .slider-value {
      font-variant-numeric: tabular-nums;
      color: var(--_ink);
      font-weight: 500;
    }

    input.hakoniwa-slider {
      --slider-track-size: 18px;
      --slider-thumb-size: 18px;
      --_track-fill: var(--_accent);
      --_track-bg: var(--_raised);
      --_progress: calc(progress(var(--control-value), var(--attr-min), var(--attr-max)) * 100%);

      appearance: none;
      -webkit-appearance: none;
      inline-size: 100%;
      block-size: 34px;
      margin: 0;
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
      --slider-track-size: 28px;
      --slider-thumb-size: 28px;
      block-size: 36px;
    }

    @media (pointer: coarse) {
      input.hakoniwa-slider[data-prominence='hero'] {
        block-size: 44px;
      }
    }

    input.hakoniwa-slider[data-variant='brightness'] {
      --_track-fill: var(--_warm-track);
    }

    input.hakoniwa-slider[data-variant='kelvin'] {
      --slider-track-size: 10px;
      --slider-thumb-size: 18px;
    }

    @supports not (opacity: progress(1, 0, 100)) {
      input.hakoniwa-slider {
        --_progress: var(--_slider-pct, 50%);
      }
    }

    input.hakoniwa-slider:focus-visible {
      outline: 2px solid var(--_focus);
      outline-offset: 2px;
      border-radius: var(--_r-in);
    }

    input.hakoniwa-slider::-webkit-slider-runnable-track {
      block-size: var(--slider-track-size);
      border: 1px solid var(--_line2);
      border-radius: var(--_r-in);
      background: linear-gradient(
        to right,
        var(--_track-fill) 0%,
        var(--_track-fill) var(--_progress),
        var(--_track-bg) var(--_progress),
        var(--_track-bg) 100%
      );
    }

    input.hakoniwa-slider[data-variant='kelvin']::-webkit-slider-runnable-track {
      border-radius: var(--_r-full);
      border-color: var(--_line);
      background: linear-gradient(to right, #dca065 0%, #ede3d1 52%, #8ec0e6 100%);
    }

    input.hakoniwa-slider::-webkit-slider-thumb {
      -webkit-appearance: none;
      appearance: none;
      inline-size: 4px;
      block-size: calc(var(--slider-track-size) - 10px);
      margin-block-start: 4px;
      border-radius: 2px;
      background: #ffffff;
      border: 0;
      box-shadow: 0 0 0 1px rgba(31, 27, 22, 0.25);
      transition: transform 0.12s ease;
    }

    input.hakoniwa-slider[data-variant='kelvin']::-webkit-slider-thumb {
      inline-size: 16px;
      block-size: 16px;
      margin-block-start: -4px;
      border-radius: var(--_r-full);
      background: var(--_surface);
      border: 2px solid var(--_ink);
      box-shadow: none;
    }

    input.hakoniwa-slider:active::-webkit-slider-thumb {
      transform: scaleY(1.1);
    }

    input.hakoniwa-slider::-moz-range-track {
      block-size: var(--slider-track-size);
      border: 1px solid var(--_line2);
      border-radius: var(--_r-in);
      background: var(--_track-bg);
    }

    input.hakoniwa-slider[data-variant='kelvin']::-moz-range-track {
      border-radius: var(--_r-full);
      background: linear-gradient(to right, #dca065 0%, #ede3d1 52%, #8ec0e6 100%);
    }

    input.hakoniwa-slider::-moz-range-progress {
      block-size: var(--slider-track-size);
      border-radius: var(--_r-in);
      background: var(--_track-fill);
    }

    input.hakoniwa-slider[data-variant='kelvin']::-moz-range-progress {
      background: transparent;
    }

    input.hakoniwa-slider::-moz-range-thumb {
      inline-size: 4px;
      block-size: calc(var(--slider-track-size) - 10px);
      border-radius: 2px;
      background: #ffffff;
      border: 0;
    }

    input.hakoniwa-slider[data-variant='kelvin']::-moz-range-thumb {
      inline-size: 16px;
      block-size: 16px;
      border-radius: var(--_r-full);
      background: var(--_surface);
      border: 2px solid var(--_ink);
    }

    /*
     * Single-Layer Hairline Segmented Smart-Home Control Strip:
     * Clear tappable boundaries + domain mode icons + semantic active tint, ZERO nested outer box!
     */
    .spec-row {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .rail-label {
      font-size: 13px;
      font-weight: 450;
      color: var(--_ink-subtle);
      white-space: nowrap;
    }

    .seg-bar {
      display: flex;
      align-items: stretch;
      border-radius: var(--_r-in);
      border: 1px solid var(--_line2);
      overflow: hidden;
      background: var(--_surface);
    }

    .seg-bar[data-scrollable='true'] {
      overflow-x: auto;
      scroll-snap-type: x mandatory;
      scrollbar-width: none;
    }

    .seg-bar[data-scrollable='true']::-webkit-scrollbar {
      display: none;
    }

    .insp-pill {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 3.5px;
      flex: 1 0 auto;
      min-inline-size: max(44px, var(--_target-size));
      min-block-size: max(36px, var(--_target-size));
      padding: 0 6px;
      font-size: 13px;
      font-weight: 500;
      color: var(--_ink-muted);
      white-space: nowrap;
      scroll-snap-align: start;
      transition: background-color 0.14s ease, color 0.14s ease;
    }

    .insp-pill + .insp-pill {
      border-inline-start: 1px solid var(--_line);
    }

    .insp-pill:hover {
      background: var(--_raised);
      color: var(--_ink);
    }

    .insp-pill[aria-pressed='true'] {
      background: var(--_accent-soft);
      color: var(--_ink);
      font-weight: 600;
    }

    .insp-pill[aria-pressed='true'][data-tone='cool'] {
      background: var(--_cool-soft);
      color: var(--_cool);
    }

    .insp-pill[aria-pressed='true'][data-tone='warm'] {
      background: var(--_warm-soft);
      color: var(--_warm);
    }

    .insp-pill[aria-pressed='true'][data-tone='active'] {
      background: var(--_accent-soft);
      color: var(--_accent);
    }

    .mode-icon {
      width: 14px;
      height: 14px;
      flex: none;
      opacity: 0.85;
    }

    /* Vacuum & standalone smart-home action buttons */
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
      padding: 0 15px;
      border-radius: var(--_r-in);
      background: var(--_accent);
      color: var(--_surface);
      font-size: 14px;
      font-weight: 600;
      white-space: nowrap;
      transition: opacity 0.14s ease;
    }

    .shell[data-surface='night'] .insp-btn-primary {
      color: #1c1916;
    }

    .insp-btn-primary:hover {
      opacity: 0.88;
    }

    .insp-action-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-inline-size: max(44px, var(--_target-size));
      min-block-size: max(38px, var(--_target-size));
      padding: 0 13px;
      border-radius: var(--_r-in);
      border: 1px solid var(--_line2);
      background: var(--_raised);
      font-size: 13.5px;
      font-weight: 500;
      color: var(--_ink);
      white-space: nowrap;
      transition: border-color 0.14s ease, background-color 0.14s ease;
    }

    .insp-action-btn:hover {
      border-color: var(--_ink);
    }

    .insp-action-btn[aria-pressed='true'] {
      background: var(--_accent-soft);
      border-color: var(--_accent-border);
      color: var(--_accent);
      font-weight: 600;
    }

    /* Painterly RGB swatches */
    .swatch-inline {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
    }

    .swatch-row {
      display: flex;
      align-items: center;
      gap: 6px;
    }

    .rgb-swatch {
      width: max(34px, var(--_target-size));
      height: max(34px, var(--_target-size));
      border-radius: var(--_r-full);
      position: relative;
      display: inline-flex;
      align-items: center;
      justify-content: center;
    }

    .rgb-swatch::before {
      content: '';
      width: 22px;
      height: 22px;
      border-radius: var(--_r-full);
      background: var(--_swatch);
      border: 1px solid var(--_line2);
      forced-color-adjust: none;
    }

    .rgb-swatch[aria-pressed='true']::before {
      box-shadow: 0 0 0 2px var(--_surface), 0 0 0 3.5px var(--_ink);
    }

    /*
     * Music Assistant Turntable Crate (heyanpo.com-inspired):
     * Square album sleeve with sliding vinyl disc peeking out 22px to the right,
     * tight 6px cover wall with crisp 1px hairline rings.
     */
    .turntable-panel {
      display: flex;
      flex-direction: column;
      gap: 14px;
      padding: 14px 0;
    }

    .turntable-bar {
      display: flex;
      align-items: center;
      gap: 12px;
    }

    .sleeve-unit {
      position: relative;
      width: 72px;
      height: 50px;
      flex: none;
    }

    .sleeve-vinyl {
      position: absolute;
      top: 2px;
      left: 24px;
      width: 46px;
      height: 46px;
      border-radius: var(--_r-full);
      background: radial-gradient(
        circle at center,
        #221f1c 0%,
        #221f1c 27%,
        #151311 28%,
        #2a2622 39%,
        #13110f 52%,
        #24201c 66%,
        #12100e 100%
      );
      border: 1px solid var(--_line2);
      display: flex;
      align-items: center;
      justify-content: center;
    }

    .sleeve-vinyl-label {
      width: 15px;
      height: 15px;
      border-radius: var(--_r-full);
      background: var(--_brand);
    }

    .sleeve-vinyl-spindle {
      position: absolute;
      width: 4px;
      height: 4px;
      border-radius: var(--_r-full);
      background: var(--_surface);
    }

    @media (prefers-reduced-motion: no-preference) {
      .sleeve-vinyl[data-playing='true'] {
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

    .sleeve-jacket {
      position: relative;
      z-index: 1;
      width: 50px;
      height: 50px;
      border-radius: var(--_r-sm);
      overflow: hidden;
      background: var(--_raised);
      border: 1px solid var(--_line2);
      display: flex;
      align-items: center;
      justify-content: center;
    }

    .sleeve-jacket img {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      object-fit: cover;
    }

    .sleeve-jacket-glyph {
      font-size: 16px;
      color: var(--_ink-subtle);
    }

    .turntable-track {
      min-width: 0;
      flex: 1;
    }

    .turntable-title {
      font-size: 14.5px;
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
      gap: 2px;
      flex: none;
    }

    .transport-btn {
      min-inline-size: max(34px, var(--_target-size));
      min-block-size: max(34px, var(--_target-size));
      border-radius: var(--_r-in);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      font-size: 15px;
      color: var(--_ink);
      transition: background-color 0.14s ease, opacity 0.14s ease;
    }

    .transport-btn:hover {
      background: var(--_raised);
    }

    .transport-primary {
      background: var(--_ink);
      color: var(--_surface);
      border-radius: var(--_r-full);
    }

    .transport-primary:hover {
      background: var(--_ink);
      opacity: 0.86;
    }

    .playlist-status {
      font-size: 13px;
      color: var(--_ink-subtle);
    }

    /* Tight crisp cover wall (heyanpo.com crate feel) */
    .cover-wall {
      display: flex;
      align-items: flex-start;
      gap: 7px;
      overflow-x: auto;
      scroll-snap-type: x mandatory;
      scrollbar-width: none;
      padding: 2px 1px;
    }

    .cover-wall::-webkit-scrollbar {
      display: none;
    }

    .cover-tile {
      width: 66px;
      flex: none;
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 5px;
      scroll-snap-align: start;
      text-align: left;
    }

    .cover-art {
      position: relative;
      width: 64px;
      height: 64px;
      border-radius: var(--_r-sm);
      overflow: hidden;
      background: var(--_raised);
      box-shadow: 0 0 0 1px var(--_line2);
      display: flex;
      align-items: center;
      justify-content: center;
      transition: box-shadow 0.14s ease;
    }

    .cover-tile:hover .cover-art {
      box-shadow: 0 0 0 2px var(--_accent);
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
      color: var(--_ink-muted);
    }

    .cover-name {
      width: 100%;
      font-size: 13px;
      line-height: 1.3;
      color: var(--_ink-muted);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .cover-tile:hover .cover-name {
      color: var(--_ink);
    }

    /* Quiet hairline-separated editorial note (zero callout box) */
    .inspector-note {
      margin: 0;
      padding: 12px 0 0;
      border-top: 1px solid var(--_line);
      font-size: 13.5px;
      line-height: 1.6;
      color: var(--_ink-muted);
      text-wrap: pretty;
    }

    /* Matte zero-shadow feedback toast */
    .toast {
      position: absolute;
      left: 50%;
      bottom: calc(80px + env(safe-area-inset-bottom, 0px));
      transform: translateX(-50%) translateY(6px);
      display: inline-flex;
      align-items: center;
      gap: 8px;
      padding: 7px 14px;
      border-radius: var(--_r-in);
      background: var(--_ink);
      color: var(--_surface);
      font-size: 13.5px;
      font-weight: 500;
      white-space: nowrap;
      max-width: calc(100% - 32px);
      opacity: 0;
      pointer-events: none;
      transition: opacity 0.16s ease, transform 0.16s ease;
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
      background: var(--_alert-bg);
      color: var(--_alert-ink);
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

    /*
     * Matte Zero-Shadow Status Drawer:
     * Flush with 24px/28px gallery frame, crisp 1px horizontal row scaffolding between devices,
     * semantic domain icon badges for 50ms glanceability, and single-axis alignment.
     */
    .drawer {
      position: absolute;
      top: 24px;
      right: 28px;
      bottom: 24px;
      width: min(336px, calc(100% - 56px));
      display: flex;
      flex-direction: column;
      background: var(--_surface);
      border: 1px solid var(--_line2);
      border-radius: var(--_r-out);
      overflow: hidden;
      z-index: 9;
      opacity: 0;
      transform: translateX(8px);
      pointer-events: none;
      transition: opacity 0.16s ease, transform 0.2s cubic-bezier(0.16, 1, 0.3, 1);
    }

    .drawer[data-open='true'] {
      opacity: 1;
      transform: translateX(0);
      pointer-events: auto;
    }

    .drawer-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 12px 16px 0;
      border-bottom: 1px solid var(--_line);
    }

    .drawer-title {
      margin: 0;
      padding-bottom: 12px;
      font-size: 15px;
      font-weight: 600;
      color: var(--_ink);
      text-wrap: balance;
    }

    .drawer-close {
      min-inline-size: max(32px, var(--_target-size));
      min-block-size: max(32px, var(--_target-size));
      margin-inline-end: -6px;
      margin-bottom: 8px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      border-radius: var(--_r-in);
      font-size: 17px;
      color: var(--_ink-subtle);
      transition: background-color 0.14s ease, color 0.14s ease;
    }

    .drawer-close:hover {
      background: var(--_raised);
      color: var(--_ink);
    }

    .drawer-tabs {
      display: inline-flex;
      align-items: stretch;
      gap: 20px;
    }

    .drawer-tab {
      position: relative;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      min-block-size: max(36px, var(--_target-size));
      padding: 0 0 11px;
      font-size: 14.5px;
      font-weight: 450;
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
      inset: auto 0 -1px 0;
      height: 2px;
      background: var(--_brand);
    }

    .drawer-tab-count {
      font-size: 13px;
      font-variant-numeric: tabular-nums;
      color: var(--_ink-subtle);
    }

    .drawer-body {
      overflow-y: auto;
      overscroll-behavior: contain;
      padding: 0 16px 16px;
    }

    .drawer-env-strip {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      gap: 4px 14px;
      padding: 12px 0;
      border-bottom: 1px solid var(--_line);
      font-size: 13px;
      line-height: 1.4;
      color: var(--_ink-muted);
      font-variant-numeric: tabular-nums;
    }

    .drawer-env-item:first-child {
      color: var(--_ink);
      font-weight: 600;
    }

    .drawer-group {
      padding-top: 14px;
    }

    .drawer-section-title {
      margin: 0 0 4px;
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 8px;
      font-size: 13px;
      font-weight: 500;
      color: var(--_ink-subtle);
    }

    .drawer-section-lux {
      font-size: 13px;
      font-weight: 400;
      font-variant-numeric: tabular-nums;
      color: var(--_ink-subtle);
    }

    .device-list {
      list-style: none;
      margin: 0;
      padding: 0;
      display: flex;
      flex-direction: column;
    }

    /* Crisp 1px horizontal row dividers (heyanpo.com architectural list rhythm) */
    .device-row {
      display: grid;
      grid-template-columns: minmax(0, 1fr) 34px;
      align-items: center;
      gap: 4px;
      border-bottom: 1px solid var(--_line);
    }

    .device-row:last-child {
      border-bottom: 0;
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
      padding: 7px 6px;
      margin-inline-start: -6px;
      text-align: left;
      border-radius: var(--_r-in);
      transition: background-color 0.14s ease;
    }

    .device-main-btn:hover {
      background: var(--_raised);
    }

    .device-main-btn[data-busy='true'] {
      opacity: 0.78;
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
      font-size: 14px;
      font-weight: 500;
      color: var(--_ink);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .device-sub {
      margin-top: 1px;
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
      font-weight: 500;
    }

    .device-power-btn {
      width: 34px;
      height: 34px;
      margin-inline-end: -6px;
      justify-self: end;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      border-radius: var(--_r-in);
      background: transparent;
      color: var(--_ink-subtle);
      opacity: 0.55;
      flex: none;
      transition: background-color 0.14s ease, color 0.14s ease, opacity 0.14s ease;
    }

    .device-power-btn:hover {
      background: var(--_raised);
      color: var(--_ink);
      opacity: 1;
    }

    .device-power-btn[aria-pressed='true'] {
      color: var(--_warm);
      opacity: 1;
    }

    .device-power-btn[data-tone='cool'][aria-pressed='true'] {
      color: var(--_cool);
    }

    .device-power-btn[data-tone='active'][aria-pressed='true'] {
      color: var(--_accent);
    }

    .device-power-btn[data-pending='true'] {
      opacity: 0.45;
    }

    .device-power-btn .power-icon {
      width: 16px;
      height: 16px;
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
      width: 34px;
      margin-inline-end: -6px;
      justify-self: end;
      display: inline-flex;
      align-items: center;
      justify-content: center;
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

    .exhibit-row {
      display: block;
      border-bottom: 1px solid var(--_line);
    }

    .exhibit-row:last-child {
      border-bottom: 0;
    }

    .exhibit-row-btn {
      width: calc(100% + 12px);
      margin-inline: -6px;
      min-block-size: 44px;
      padding: 7px 6px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      border-radius: var(--_r-in);
      text-align: left;
      transition: background-color 0.14s ease;
    }

    .exhibit-row-btn:hover {
      background: var(--_raised);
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
      overflow: hidden;
      z-index: 10;
    }

    .loading-backdrop {
      position: absolute;
      inset: 0;
      z-index: 0;
      pointer-events: none;
      overflow: hidden;
    }

    .loading-backdrop ::slotted(*) {
      display: block;
      width: 100%;
      height: 100%;
    }

    .state-card {
      position: relative;
      z-index: 1;
      max-width: 400px;
      width: 100%;
      background: var(--_surface);
      border: 1px solid var(--_line2);
      border-radius: var(--_r-out);
      padding: 20px 22px;
    }

    .state-card-title {
      margin: 0 0 8px;
      font-size: 16px;
      font-weight: 600;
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
      padding: 10px 12px;
      border-radius: var(--_r-in);
      background: var(--_raised);
      border: 1px solid var(--_line);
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
      position: relative;
      z-index: 1;
      display: inline-flex;
      align-items: center;
      gap: 10px;
      padding: 9px 16px;
      border-radius: var(--_r-out);
      background: var(--_surface);
      border: 1px solid var(--_line2);
      font-size: 14px;
      font-variant-numeric: tabular-nums;
      color: var(--_ink-muted);
      overflow: hidden;
    }

    .loading-progress-bar {
      position: absolute;
      inset-inline-start: 0;
      inset-block-end: 0;
      block-size: 2px;
      background: var(--_accent);
      transition: width 120ms linear;
    }

    .loading-dot {
      width: 7px;
      height: 7px;
      border-radius: var(--_r-full);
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

    /* Native modal <dialog> for switch.* confirmations */
    dialog.confirm-dialog {
      border: 1px solid var(--_line2);
      border-radius: var(--_r-out);
      background: var(--_surface);
      color: var(--_ink);
      padding: 20px 22px 18px;
      max-width: min(388px, calc(100vw - 32px));
      width: 100%;
    }

    dialog.confirm-dialog:modal {
      overscroll-behavior: contain;
    }

    dialog.confirm-dialog::backdrop {
      background: rgba(24, 21, 18, 0.48);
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
      font-size: 14px;
      line-height: 1.55;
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
      padding: 0 15px;
      border-radius: var(--_r-in);
      font-size: 14px;
      font-weight: 500;
      transition: background-color 0.14s ease, opacity 0.14s ease;
    }

    .btn-secondary {
      border: 1px solid var(--_line2);
      color: var(--_ink);
      background: var(--_raised);
    }

    .btn-secondary:hover {
      border-color: var(--_ink);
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
        inset: max(16px, env(safe-area-inset-top, 0px)) 16px auto 16px;
        gap: 10px;
      }

      .hud-header::before {
        inset: calc(-1 * max(16px, env(safe-area-inset-top, 0px))) -16px -28px -16px;
      }

      .title {
        font-size: 21px;
      }

      .subtitle,
      .env-line {
        font-size: 13px;
      }

      .live-trigger {
        font-size: 13.5px;
      }

      .control-dock {
        bottom: calc(14px + env(safe-area-inset-bottom, 0px));
        padding: 0 3px;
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

      .dock-rooms .dock-tab[aria-pressed='true']::after {
        left: 8px;
        right: 8px;
        bottom: 7px;
      }

      .dock-divider {
        margin: 0 2px;
      }

      .drawer {
        top: auto;
        left: 12px;
        right: 12px;
        bottom: calc(68px + env(safe-area-inset-bottom, 0px));
        width: auto;
        max-height: 58%;
        transform: translateY(8px);
      }

      .drawer[data-open='true'] {
        transform: translateY(0);
      }

      .drawer-header {
        padding: 10px 14px 0;
      }

      .drawer-body {
        padding: 0 14px 12px;
      }

      .drawer-env-strip {
        padding: 9px 0;
      }

      .drawer-group {
        padding-top: 10px;
      }

      .toast {
        bottom: calc(70px + env(safe-area-inset-bottom, 0px));
        font-size: 13.5px;
      }

      .toast[data-lifted='true'] {
        top: 64px;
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
        max-height: min(410px, 50%);
        transform: translateY(12px);
      }

      .inspector-header {
        padding: 11px 14px 9px;
      }

      .inspector-body {
        padding: 0 14px 14px;
      }

      .insp-group {
        padding: 11px 0;
        gap: 9px;
      }

      .insp-secondary {
        padding: 10px 0;
        gap: 8px;
      }

      .inspector-note {
        padding: 10px 0 0;
      }

      .inspector-sheet[data-open='true'] {
        transform: translateY(0);
      }
    }

    /* Built-in Rhodia-style Single-Page Journal */
    .journal-trigger {
      position: absolute;
      left: 28px;
      bottom: 26px;
      z-index: 4;
      display: inline-flex;
      align-items: center;
      gap: 7px;
      min-block-size: max(36px, var(--_target-size));
      padding: 0 10px 0 8px;
      border: 0;
      border-radius: var(--_r-in);
      background: transparent;
      color: var(--_ink-muted);
      font: inherit;
      font-size: 13px;
      font-weight: 500;
      line-height: 1.3;
      cursor: pointer;
      transition:
        color 0.16s ease,
        background-color 0.16s ease,
        opacity 0.18s ease;
    }

    .journal-trigger:hover,
    .journal-trigger:focus-visible {
      color: var(--_ink);
      background: color-mix(in srgb, var(--_surface) 82%, transparent);
    }

    .journal-trigger[data-quiet='true'] {
      opacity: 0;
      pointer-events: none;
    }

    .journal-trigger-dot {
      width: 7px;
      height: 7px;
      border-radius: 999px;
      background: var(--_brand);
      flex: none;
    }

    .view-menu-journal-btn {
      display: none;
      align-items: center;
      justify-content: center;
      gap: 7px;
      width: 100%;
      min-block-size: max(38px, var(--_target-size));
      margin-top: 8px;
      padding: 0 12px;
      border: 1px solid var(--_line);
      border-radius: var(--_r-in);
      background: transparent;
      color: var(--_ink);
      font: inherit;
      font-size: 13.5px;
      font-weight: 500;
      cursor: pointer;
      transition: background-color 0.14s ease, border-color 0.14s ease;
    }

    .view-menu-journal-btn:hover,
    .view-menu-journal-btn:focus-visible {
      background: var(--_raised);
      border-color: var(--_line2);
    }

    @container (max-width: 860px) {
      .journal-trigger {
        display: none;
      }

      .view-menu-journal-btn {
        display: inline-flex;
      }
    }

    .journal-sheet {
      position: absolute;
      top: 24px;
      right: 28px;
      width: min(352px, calc(100% - 56px));
      max-height: calc(100% - 48px);
      display: flex;
      flex-direction: column;
      border-radius: var(--_r-out);
      border: 1px solid var(--_line2);
      background: #fcf9f2;
      color: var(--_ink);
      overflow: hidden;
      z-index: 12;
      opacity: 0;
      pointer-events: none;
      transform: translateY(-6px);
      transition:
        opacity 0.18s ease,
        transform 0.2s cubic-bezier(0.22, 1, 0.36, 1);
      outline: none;
    }

    .shell[data-surface='night'] .journal-sheet {
      background: #2b2622;
    }

    .journal-sheet[data-open='true'] {
      opacity: 1;
      pointer-events: auto;
      transform: translateY(0);
    }

    .journal-binding {
      position: relative;
      flex: none;
      background: #fb8f68;
      color: #1f1b16;
      padding: 12px 14px 10px 18px;
    }

    .shell[data-surface='night'] .journal-binding {
      background: #923d1e;
      color: #fbf6ee;
    }

    .journal-staples {
      position: absolute;
      top: 5px;
      left: 50%;
      transform: translateX(-50%);
      display: inline-flex;
      gap: 44px;
      pointer-events: none;
    }

    .journal-staple {
      width: 22px;
      height: 2.5px;
      border-radius: 2px;
      background: rgba(31, 27, 22, 0.36);
    }

    .shell[data-surface='night'] .journal-staple {
      background: rgba(251, 246, 238, 0.38);
    }

    .journal-binding-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }

    .journal-pad-title {
      margin: 0;
      font-size: 14px;
      font-weight: 600;
      letter-spacing: 0.02em;
      line-height: 1.3;
      color: inherit;
    }

    .journal-binding-actions {
      display: inline-flex;
      align-items: center;
      gap: 2px;
    }

    .journal-icon-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-inline-size: max(32px, var(--_target-size));
      min-block-size: max(32px, var(--_target-size));
      border: 0;
      border-radius: var(--_r-in);
      background: transparent;
      color: inherit;
      cursor: pointer;
      transition: background-color 0.14s ease;
    }

    .journal-icon-btn:hover,
    .journal-icon-btn:focus-visible {
      background: rgba(31, 27, 22, 0.12);
    }

    .shell[data-surface='night'] .journal-icon-btn:hover,
    .shell[data-surface='night'] .journal-icon-btn:focus-visible {
      background: rgba(251, 246, 238, 0.14);
    }

    .journal-icon-btn .power-icon {
      width: 15px;
      height: 15px;
    }

    .journal-perforation {
      flex: none;
      height: 0;
      border-top: 1px dashed rgba(31, 27, 22, 0.22);
    }

    .shell[data-surface='night'] .journal-perforation {
      border-top-color: rgba(243, 238, 230, 0.18);
    }

    .journal-paper {
      flex: 1 1 auto;
      min-height: 0;
      overflow-y: auto;
      padding: 20px 20px 18px;
      background-image: radial-gradient(circle, rgba(96, 86, 114, 0.16) 0.9px, transparent 1px);
      background-size: 18px 18px;
      background-position: 8px 8px;
    }

    .shell[data-surface='night'] .journal-paper {
      background-image: radial-gradient(circle, rgba(243, 238, 230, 0.11) 0.9px, transparent 1px);
    }

    .journal-page {
      display: grid;
      gap: 12px;
      font-family: var(
        --hakoniwa-journal-font,
        'LXGW WenKai',
        'Hannotate SC',
        'Kaiti SC',
        'STKaiti',
        'KaiTi',
        cursive,
        serif
      );
    }

    .journal-page-stamp {
      display: inline-flex;
      align-items: center;
      gap: 7px;
      font-size: 13px;
      line-height: 1.3;
      color: var(--_ink-subtle);
      font-variant-numeric: tabular-nums;
    }

    .journal-stamp-dot {
      width: 6px;
      height: 6px;
      border-radius: 999px;
      background: var(--_brand);
      flex: none;
    }

    .journal-page-title {
      margin: 0;
      font-size: 19px;
      font-weight: 600;
      line-height: 1.38;
      color: var(--_ink);
      text-wrap: balance;
    }

    .journal-page-note {
      margin: 0;
      font-size: 15.5px;
      line-height: 1.85;
      color: var(--_ink-muted);
      white-space: pre-line;
      text-wrap: pretty;
    }

    .journal-page-actions {
      padding-top: 4px;
    }

    .journal-jump-btn {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      min-block-size: max(36px, var(--_target-size));
      padding: 0 12px;
      border: 1px solid var(--_line2);
      border-radius: var(--_r-in);
      background: var(--_surface);
      color: var(--_ink);
      font-family: inherit;
      font-size: 14px;
      font-weight: 500;
      cursor: pointer;
      transition:
        border-color 0.14s ease,
        color 0.14s ease,
        background-color 0.14s ease;
    }

    .journal-jump-btn .power-icon {
      width: 14px;
      height: 14px;
      color: var(--_brand);
    }

    .journal-jump-btn:hover,
    .journal-jump-btn:focus-visible {
      border-color: var(--_brand);
      background: var(--_raised);
    }

    .journal-page-links {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px 16px;
      padding-top: 10px;
      border-top: 1px solid var(--_line);
      font-family: -apple-system, BlinkMacSystemFont, 'SF Pro Text', 'PingFang SC', sans-serif;
      font-size: 13px;
    }

    .journal-link {
      color: #b44b24;
      font-weight: 500;
      text-decoration: underline;
      text-decoration-thickness: 1px;
      text-underline-offset: 4px;
      text-decoration-color: rgba(180, 75, 36, 0.34);
      border-radius: 3px;
      transition:
        color 0.15s ease,
        text-decoration-color 0.15s ease;
    }

    .journal-link:hover,
    .journal-link:focus-visible {
      color: #8f3717;
      text-decoration-color: currentColor;
    }

    .shell[data-surface='night'] .journal-link {
      color: #fb8f68;
      text-decoration-color: rgba(251, 143, 104, 0.38);
    }

    .shell[data-surface='night'] .journal-link:hover,
    .shell[data-surface='night'] .journal-link:focus-visible {
      color: #ffb899;
      text-decoration-color: currentColor;
    }

    .journal-index {
      display: grid;
      gap: 2px;
    }

    .journal-index-row {
      display: grid;
      grid-template-columns: auto auto minmax(0, 1fr);
      align-items: baseline;
      gap: 8px;
      width: 100%;
      min-block-size: max(40px, var(--_target-size));
      padding: 8px 10px;
      border: 0;
      border-radius: var(--_r-in);
      background: transparent;
      color: var(--_ink);
      text-align: left;
      font: inherit;
      cursor: pointer;
      transition: background-color 0.14s ease;
    }

    .journal-index-row:hover,
    .journal-index-row:focus-visible {
      background: var(--_raised);
    }

    .journal-index-dot {
      width: 6px;
      height: 6px;
      border-radius: 999px;
      background: transparent;
      align-self: center;
    }

    .journal-index-row[aria-current='page'] .journal-index-dot {
      background: var(--_brand);
    }

    .journal-index-badge {
      font-size: 12.5px;
      color: var(--_ink-subtle);
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }

    .journal-index-title {
      font-family: var(
        --hakoniwa-journal-font,
        'LXGW WenKai',
        'Hannotate SC',
        'Kaiti SC',
        'STKaiti',
        'KaiTi',
        cursive,
        serif
      );
      font-size: 15px;
      font-weight: 500;
      color: var(--_ink);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .journal-footer {
      flex: none;
      display: grid;
      grid-template-columns: 1fr auto 1fr;
      align-items: center;
      gap: 4px;
      padding: 6px 10px;
      border-top: 1px solid var(--_line);
      background: color-mix(in srgb, var(--_surface) 92%, transparent);
    }

    .journal-nav-btn,
    .journal-counter-btn {
      min-block-size: max(36px, var(--_target-size));
      padding: 0 10px;
      border: 0;
      border-radius: var(--_r-in);
      background: transparent;
      color: var(--_ink);
      font: inherit;
      font-size: 13px;
      font-weight: 500;
      cursor: pointer;
      transition: background-color 0.14s ease, color 0.14s ease;
    }

    .journal-nav-btn:first-child {
      justify-self: start;
    }

    .journal-nav-btn:last-child {
      justify-self: end;
    }

    .journal-counter-btn {
      color: var(--_ink-muted);
      font-variant-numeric: tabular-nums;
    }

    .journal-nav-btn:hover:not(:disabled),
    .journal-nav-btn:focus-visible:not(:disabled),
    .journal-counter-btn:hover,
    .journal-counter-btn:focus-visible {
      background: var(--_raised);
      color: var(--_ink);
    }

    .journal-nav-btn:disabled {
      opacity: 0.35;
      cursor: default;
    }

    @media (pointer: coarse) {
      .journal-link {
        display: inline-flex;
        align-items: center;
        min-block-size: 44px;
      }
    }

    @container (max-width: 560px) {
      .journal-sheet {
        top: auto;
        left: 12px;
        right: 12px;
        bottom: calc(12px + env(safe-area-inset-bottom, 0px));
        width: auto;
        max-height: min(440px, 56%);
        transform: translateY(12px);
      }

      .journal-sheet[data-open='true'] {
        transform: translateY(0);
      }
    }

    @media (prefers-reduced-motion: reduce) {
      .shell,
      .hover-tag,
      .speech-bubble,
      .inspector-sheet,
      .journal-sheet,
      .journal-trigger,
      .view-menu,
      .control-dock,
      .drawer,
      .toast,
      .dock-tab,
      .live-trigger,
      .live-chevron,
      .marker-dot-btn,
      .marker-dot-core,
      .loading-progress-bar,
      .stage-kbd-hint {
        transition-duration: 0.01ms !important;
      }
    }

    @media (forced-colors: active) {
      .view-menu,
      .control-dock,
      .inspector-sheet,
      .journal-sheet,
      .speech-bubble-card,
      .drawer,
      .hover-tag-card,
      .toast,
      .state-card,
      .loading-pill,
      .seg-bar,
      dialog.confirm-dialog {
        border: 1px solid CanvasText;
        box-shadow: none;
      }

      .dock-rooms .dock-tab[aria-pressed='true']::after,
      .dock-tab.mode-tab[aria-pressed='true']::after,
      .drawer-tab[aria-selected='true']::after,
      .loading-progress-bar {
        background: Highlight;
      }

      .insp-pill[aria-pressed='true'],
      .insp-btn-primary,
      .view-menu-mode-btn[aria-pressed='true'],
      .transport-primary,
      .btn-danger {
        background: Highlight;
        color: HighlightText;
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
        border-color: Highlight;
      }
    }
  }
`;
