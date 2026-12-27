export const CARD_STYLES = `
:host {
  display: block;
  width: 100%;
  height: 100%;
  min-height: 360px;
  position: relative;
  overflow: hidden;
  font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", "Hiragino Sans GB", "Segoe UI", sans-serif;
  -webkit-font-smoothing: antialiased;
  user-select: none;
  box-sizing: border-box;
}

* {
  box-sizing: border-box;
}

[hidden] {
  display: none !important;
}

.root {
  --ink: #23201c;
  --ink-muted: #655e55;
  --surface: rgba(250, 248, 243, 0.86);
  --surface-strong: rgba(252, 250, 246, 0.96);
  --surface-solid: #faf8f3;
  --surface-invert: #25221e;
  --ink-invert: #f6f3ec;
  --border: rgba(45, 39, 31, 0.11);
  --border-subtle: rgba(45, 39, 31, 0.07);
  --border-strong: rgba(45, 39, 31, 0.20);
  --shadow: 0 10px 30px rgba(38, 31, 22, 0.08), 0 1px 3px rgba(38, 31, 22, 0.05);
  --tab-active-bg: rgba(35, 32, 28, 0.06);
  --paper-halo: rgba(244, 241, 234, 0.78);
  --accent: #a64620;
  --seal: #9e3f1f;
  /* WCAG AA >= 4.5:1 primary button pair */
  --accent-btn: #a1431e;
  --accent-btn-ink: #ffffff;
  --focus-ring: #2563eb;
  --green: #387549;
  --amber: #8f5608;
  --red: #b93d30;
  --scrollbar-thumb: rgba(74, 66, 56, 0.34);
  --scrollbar-track: transparent;
  --font-display: "Songti SC", "Noto Serif SC", "STSong", "PingFang SC", Georgia, serif;
  color-scheme: light;
  position: relative;
  width: 100%;
  height: 100%;
  min-height: inherit;
  overflow: hidden;
  container: home3d / inline-size;
  color: var(--ink);
  transition: color 0.35s ease;
}

.root.night {
  --ink: #ede9e0;
  --ink-muted: #aca599;
  --surface: rgba(37, 34, 30, 0.86);
  --surface-strong: rgba(34, 31, 28, 0.95);
  --surface-solid: #24211e;
  --surface-invert: #ede9e0;
  --ink-invert: #1e1c19;
  --border: rgba(235, 228, 214, 0.13);
  --border-subtle: rgba(235, 228, 214, 0.07);
  --border-strong: rgba(235, 228, 214, 0.24);
  --shadow: 0 12px 34px rgba(0, 0, 0, 0.38), 0 2px 6px rgba(0, 0, 0, 0.22);
  --tab-active-bg: rgba(237, 233, 224, 0.09);
  --paper-halo: rgba(28, 26, 23, 0.78);
  --accent: #e08358;
  --seal: #e2865d;
  --accent-btn: #e58e64;
  --accent-btn-ink: #1b1714;
  --focus-ring: #7eb6ff;
  --green: #6bc281;
  --amber: #e8aa54;
  --red: #ed796c;
  --scrollbar-thumb: rgba(214, 206, 192, 0.34);
  --scrollbar-track: transparent;
  color-scheme: dark;
}

:where(button, input, select, textarea, [tabindex]):focus-visible {
  outline: 2px solid var(--focus-ring);
  outline-offset: 2px;
}

.museum-shell:focus,
.museum-shell:focus-visible,
.device-popover:focus,
.device-popover:focus-visible {
  outline: none;
}

.visually-hidden:where(:not(:focus-within, :active)) {
  position: absolute !important;
  clip-path: inset(50%) !important;
  overflow: hidden !important;
  width: 1px !important;
  height: 1px !important;
  margin: -1px !important;
  padding: 0 !important;
  border: 0 !important;
  white-space: nowrap !important;
}

.stage {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  background: radial-gradient(
    ellipse 86% 78% at 50% 44%,
    var(--stage-bg-center, #f5f2eb) 0%,
    var(--stage-bg-edge, #e3ded4) 100%
  );
  transition: background 0.6s ease;
}

.stage-canvas {
  opacity: 0;
  transform: scale(0.985);
  transition: opacity 0.45s ease, transform 0.55s cubic-bezier(0.22, 1, 0.36, 1);
}

.stage-canvas.revealed {
  opacity: 1;
  transform: scale(1);
}

@media (prefers-reduced-motion: reduce) {
  .stage-canvas {
    transform: none;
    transition: opacity 0.15s ease;
  }
}

/* Rain atmosphere overlay */
.rain-overlay {
  position: absolute;
  inset: 0;
  pointer-events: none;
  opacity: 0;
  transition: opacity 0.4s ease;
  background-image: repeating-linear-gradient(
    102deg,
    transparent 0px,
    transparent 24px,
    rgba(130, 155, 175, 0.18) 24px,
    rgba(130, 155, 175, 0.18) 25px
  );
  background-size: 160px 160px;
}

.rain-overlay.active {
  opacity: 1;
  animation: rain-fall 0.65s linear infinite;
}

@media (prefers-reduced-motion: reduce) {
  .rain-overlay.active {
    animation: none;
  }
}

@keyframes rain-fall {
  from { background-position: 0 0; }
  to { background-position: -32px 160px; }
}

/* Unified Frameless Editorial Top HUD Header Row (zero double safe-area-inset-top inside HA panel!) */
.hud-top-bar {
  position: absolute;
  top: 18px;
  left: calc(26px + env(safe-area-inset-left, 0px));
  right: calc(26px + env(safe-area-inset-right, 0px));
  z-index: 14;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  column-gap: 12px;
  row-gap: 8px;
  pointer-events: none;
}

/* Invisible on overview backdrop, softly shields top text from dark zoomed-in 3D walls & posters */
.hud-top-bar::before {
  content: "";
  position: absolute;
  top: -18px;
  left: -26px;
  right: -26px;
  height: 92px;
  pointer-events: none;
  z-index: -1;
  background: linear-gradient(
    180deg,
    rgba(245, 242, 235, 0.88) 0%,
    rgba(245, 242, 235, 0.56) 54%,
    rgba(245, 242, 235, 0) 100%
  );
}

.root.night .hud-top-bar::before {
  background: linear-gradient(
    180deg,
    rgba(38, 35, 31, 0.88) 0%,
    rgba(38, 35, 31, 0.56) 54%,
    rgba(38, 35, 31, 0) 100%
  );
}

.hud-top-left {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
  flex: 0 1 auto;
  pointer-events: none;
}

/* Completely frameless monograph title directly on the washi paper canvas */
.title-block {
  pointer-events: none;
  width: fit-content;
  max-width: 100%;
  padding: 0;
  background: transparent;
  border: none;
  box-shadow: none;
}

.title {
  margin: 0;
  font-size: 22px;
  font-weight: 700;
  letter-spacing: -0.02em;
  line-height: 1.2;
  white-space: nowrap;
  color: var(--ink);
  text-shadow: 0 1px 14px var(--paper-halo);
}

.subtitle {
  margin: 3px 0 0;
  font-size: 12.5px;
  font-weight: 450;
  letter-spacing: 0.01em;
  color: var(--ink-muted);
  font-variant-numeric: tabular-nums;
  text-shadow: 0 1px 12px var(--paper-halo);
}

.alerts {
  flex: 1 0 100%;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 6px;
  pointer-events: none;
}

.alert-pill {
  pointer-events: auto;
  max-width: 100%;
  appearance: none;
  border: none;
  text-align: left;
  background: var(--surface-invert);
  color: var(--ink-invert);
  padding: 7px 12px;
  min-block-size: 36px;
  border-radius: 10px;
  font-size: 12px;
  font-family: inherit;
  line-height: 1.35;
  box-shadow: var(--shadow);
  display: inline-flex;
  align-items: center;
  gap: 8px;
  cursor: pointer;
}

.alert-pill:disabled {
  cursor: default;
  opacity: 0.92;
}

.alert-dot {
  width: 7px;
  height: 7px;
  border-radius: 99px;
  flex-shrink: 0;
  background: var(--amber);
}

.alert-pill.alert .alert-dot { background: var(--red); }
.alert-pill.info .alert-dot { background: var(--green); }

/* Top Right Frameless Typographic Controls (auto-shifts right when top-left is hidden in HA overview) */
.hud-top-right {
  margin-left: auto;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 4px;
  flex-shrink: 0;
  pointer-events: auto;
}

.top-actions {
  display: flex;
  align-items: center;
  flex-wrap: nowrap;
  justify-content: flex-end;
  gap: 4px;
}

.top-nav-btn {
  appearance: none;
  border: 1px solid transparent;
  background: transparent;
  color: var(--ink-muted);
  border-radius: 999px;
  padding: 6px 11px;
  min-block-size: 36px;
  font-size: 13px;
  font-family: inherit;
  font-weight: 500;
  white-space: nowrap;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  cursor: pointer;
  transition: background 0.16s ease, color 0.16s ease, border-color 0.16s ease, transform 0.12s ease;
  font-variant-numeric: tabular-nums;
  text-shadow: 0 1px 12px var(--paper-halo);
}

.top-nav-btn:hover {
  color: var(--ink);
  background: var(--tab-active-bg);
}

.top-nav-btn:active {
  transform: scale(0.97);
}

.top-nav-museum,
.top-nav-status {
  color: var(--ink);
  font-weight: 550;
}

.top-nav-btn.active {
  color: var(--ink);
  background: var(--tab-active-bg);
  border-color: transparent;
}

.top-nav-btn.draft-badge,
.top-nav-btn.top-nav-sim {
  background: var(--surface-strong);
  border-color: var(--border-strong);
  color: var(--ink);
  font-size: 12px;
  font-weight: 550;
  text-shadow: none;
}

.top-nav-btn.draft-badge {
  border-color: var(--amber);
  color: var(--amber);
}

/* Near-view / zoomed-in state: give top controls crisp solid readable pills over dark walls & posters */
.root.near-view .top-nav-btn {
  background: var(--surface-strong);
  border-color: var(--border);
  box-shadow: 0 2px 10px rgba(20, 17, 14, 0.12);
  text-shadow: none;
}

.top-nav-btn[data-btn-edit].active {
  background: var(--surface-strong);
  border-color: var(--border-strong);
  text-shadow: none;
}

.top-nav-btn.sandbox-active {
  background: var(--surface-invert);
  border-color: var(--surface-invert);
  color: var(--ink-invert);
  text-shadow: none;
}

.top-nav-btn.sandbox-active:hover {
  background: var(--surface-invert);
  color: var(--ink-invert);
  filter: brightness(1.08);
}

.top-nav-chevron {
  font-size: 11px;
  color: var(--ink-muted);
  margin-left: 1px;
  line-height: 1;
}

.seal-dot {
  width: 6px;
  height: 6px;
  border-radius: 99px;
  background: var(--seal);
  flex-shrink: 0;
}

.live-dot {
  width: 6.5px;
  height: 6.5px;
  border-radius: 99px;
  background: var(--green);
  flex-shrink: 0;
}

.live-dot.stale {
  background: var(--amber);
}

.weather-line {
  font-size: 12.5px;
  font-weight: 450;
  color: var(--ink-muted);
  font-variant-numeric: tabular-nums;
  padding: 0 11px 0 0;
  background: transparent;
  border: none;
  pointer-events: none;
  text-shadow: 0 1px 12px var(--paper-halo);
}

.conflict-banner {
  position: absolute;
  top: 72px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 23;
  max-width: min(460px, calc(100% - 32px));
  padding: 10px 14px;
  border-radius: 13px;
  background: var(--surface-strong);
  border: 1px solid var(--amber);
  box-shadow: var(--shadow);
  display: none;
  align-items: center;
  gap: 10px;
  font-size: 12.5px;
}

.conflict-banner.show {
  display: flex;
  flex-wrap: wrap;
}

.conflict-banner-actions {
  display: flex;
  gap: 8px;
  margin-left: auto;
}

/* Right Editorial Status Card ("此刻在家") */
.drawer {
  position: absolute;
  top: 80px;
  right: calc(24px + env(safe-area-inset-right, 0px));
  bottom: calc(84px + env(safe-area-inset-bottom, 0px));
  width: 332px;
  max-width: calc(100% - 40px);
  z-index: 16;
  background: var(--surface-strong);
  backdrop-filter: blur(20px);
  -webkit-backdrop-filter: blur(20px);
  border: 1px solid var(--border);
  border-radius: 16px;
  box-shadow: var(--shadow);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  opacity: 0;
  visibility: hidden;
  transform: translateX(16px);
  pointer-events: none;
  transition: opacity 0.22s ease, transform 0.22s ease, visibility 0.22s ease;
}

.drawer.open {
  opacity: 1;
  visibility: visible;
  transform: translateX(0);
  pointer-events: auto;
}

.drawer-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 12px 12px 10px 20px;
  border-bottom: 1px solid var(--border-subtle);
  flex-shrink: 0;
}

.drawer-head-actions {
  display: flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
}

.drawer-head-chip {
  appearance: none;
  border: 1px solid var(--border);
  background: transparent;
  color: var(--ink-muted);
  font-size: 11.5px;
  font-family: inherit;
  font-weight: 500;
  padding: 4px 10px;
  min-block-size: 30px;
  border-radius: 999px;
  cursor: pointer;
  transition: background 0.15s ease, border-color 0.15s ease, color 0.15s ease;
}

.drawer-head-chip:hover {
  border-color: var(--border-strong);
  color: var(--ink);
  background: var(--tab-active-bg);
}

.drawer-head-chip.active {
  background: var(--surface-invert);
  border-color: var(--surface-invert);
  color: var(--ink-invert);
}

.drawer-title {
  margin: 0;
  font-size: 13.5px;
  font-weight: 550;
  color: var(--ink-muted);
  letter-spacing: 0.01em;
  display: inline-flex;
  align-items: center;
  gap: 8px;
}

.drawer-badge {
  font-size: 11px;
  font-weight: 500;
  color: var(--ink-muted);
  padding: 1px 7px;
  border-radius: 999px;
  border: 1px solid var(--border);
  background: transparent;
}

.icon-btn {
  appearance: none;
  border: none;
  background: transparent;
  color: var(--ink-muted);
  min-inline-size: 38px;
  min-block-size: 38px;
  border-radius: 10px;
  cursor: pointer;
  font-size: 18px;
  line-height: 1;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  transition: background 0.14s ease, color 0.14s ease;
}

.icon-btn:hover:not(:disabled) {
  background: var(--tab-active-bg);
  color: var(--ink);
}

.icon-btn:disabled {
  opacity: 0.34;
  cursor: not-allowed;
}

.drawer-body {
  flex: 1;
  overflow-y: auto;
  overscroll-behavior: contain;
  scrollbar-width: thin;
  scrollbar-color: var(--scrollbar-thumb) var(--scrollbar-track);
  padding: 14px 20px 18px;
  display: flex;
  flex-direction: column;
  gap: 16px;
}

/* Open typographic climate split + single outdoor comparison line */
.env-section {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding-bottom: 14px;
  border-bottom: 1px solid var(--border-subtle);
}

.env-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0;
}

.env-card {
  padding: 2px 12px 2px 0;
  border: none;
  background: transparent;
}

.env-card + .env-card {
  padding: 2px 0 2px 14px;
  border-left: 1px solid var(--border-subtle);
}

.env-label {
  font-size: 12px;
  color: var(--ink-muted);
}

.env-val {
  margin-top: 5px;
  font-size: 24px;
  font-weight: 550;
  letter-spacing: -0.025em;
  font-variant-numeric: tabular-nums;
  line-height: 1.1;
  color: var(--ink);
}

.env-sub {
  margin-top: 4px;
  font-size: 12px;
  color: var(--ink-muted);
  font-variant-numeric: tabular-nums;
}

.env-outdoor-line {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
  padding-top: 8px;
  border-top: 1px solid var(--border-subtle);
  font-size: 12px;
  color: var(--ink-muted);
  font-variant-numeric: tabular-nums;
}

.env-outdoor-delta {
  color: var(--ink);
  font-weight: 500;
}

.sec-title {
  margin: 0 0 4px;
  font-size: 12px;
  font-weight: 500;
  letter-spacing: 0.01em;
  color: var(--ink-muted);
  padding-bottom: 6px;
  border-bottom: 1px solid var(--border-subtle);
}

.row-list {
  display: flex;
  flex-direction: column;
  gap: 0;
}

.status-row-wrap {
  display: flex;
  align-items: center;
  gap: 6px;
  border-bottom: 1px solid var(--border-subtle);
  transition: background 0.14s ease;
}

.status-row-wrap:last-child {
  border-bottom: none;
}

.status-row-wrap:hover {
  background: var(--tab-active-bg);
  border-radius: 8px;
}

.status-row-btn {
  appearance: none;
  border: none;
  background: transparent;
  color: inherit;
  font: inherit;
  flex: 1;
  min-width: 0;
  min-block-size: 42px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 6px 4px;
  border-radius: 8px;
  cursor: pointer;
  text-align: left;
}

.status-row-btn:disabled {
  cursor: default;
}

.row-left {
  display: flex;
  align-items: center;
  gap: 9px;
  min-width: 0;
}

/* Hollow ring when idle/off; solid dot when active/online */
.row-dot {
  width: 6.5px;
  height: 6.5px;
  border-radius: 99px;
  border: 1.4px solid var(--ink-muted);
  background: transparent;
  opacity: 0.62;
  flex-shrink: 0;
}

.row-dot.on {
  border-color: var(--accent);
  background: var(--accent);
  opacity: 1;
}

.row-dot.green {
  border-color: var(--green);
  background: var(--green);
  opacity: 1;
}

.row-dot.warn {
  border-color: var(--amber);
  background: var(--amber);
  opacity: 1;
}

.row-dot.alert {
  border-color: var(--red);
  background: var(--red);
  opacity: 1;
}

.row-name {
  font-size: 13px;
  font-weight: 500;
  color: var(--ink);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.row-sub {
  font-size: 11.5px;
  color: var(--ink-muted);
  margin-top: 1px;
}

.row-right {
  font-size: 12.5px;
  color: var(--ink-muted);
  font-family: ui-monospace, "SF Mono", Menlo, monospace;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  display: flex;
  align-items: center;
  gap: 6px;
}

.row-right.is-warn {
  color: var(--amber);
}

.row-right.is-alert,
.drawer-summary-count.is-alert {
  color: var(--red);
  opacity: 1;
  font-weight: 550;
}

/* Native HTML <input type="checkbox" switch> with progressive CSS fallback */
.switch-hit {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-inline-size: 44px;
  min-block-size: 44px;
  cursor: pointer;
  flex-shrink: 0;
}

input[type="checkbox"][switch] {
  accent-color: var(--accent-btn);
  margin: 0;
  cursor: pointer;
}

input[type="checkbox"][switch]:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.root.mwg-switch-fallback input[type="checkbox"][switch] {
  appearance: none;
  -webkit-appearance: none;
  position: relative;
  inline-size: 38px;
  block-size: 22px;
  border-radius: 999px;
  background: rgba(96, 88, 76, 0.24);
  border: 1.5px solid rgba(45, 39, 31, 0.34);
  transition: background 0.18s ease, border-color 0.18s ease;
}

.root.night.mwg-switch-fallback input[type="checkbox"][switch] {
  background: rgba(235, 228, 214, 0.16);
  border-color: rgba(235, 228, 214, 0.30);
}

.root.mwg-switch-fallback input[type="checkbox"][switch]::after {
  content: "";
  position: absolute;
  top: 1.5px;
  left: 1.5px;
  width: 16px;
  height: 16px;
  border-radius: 999px;
  background: #ffffff;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.32);
  transition: transform 0.18s ease, background 0.18s ease;
}

.root.mwg-switch-fallback input[type="checkbox"][switch]:checked {
  background: var(--accent-btn);
  border-color: var(--accent-btn);
}

.root.night.mwg-switch-fallback input[type="checkbox"][switch]:checked::after {
  background: #1c1916;
}

.root.mwg-switch-fallback input[type="checkbox"][switch]:checked::after {
  transform: translateX(16px);
}

.chip-wrap {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.action-chip {
  appearance: none;
  border: 1px solid var(--border);
  background: transparent;
  color: var(--ink);
  font-size: 12.5px;
  font-family: inherit;
  padding: 6px 12px;
  min-block-size: 36px;
  border-radius: 999px;
  cursor: pointer;
  transition: background 0.15s ease, border-color 0.15s ease;
}

.action-chip:hover:not(:disabled) {
  border-color: var(--border-strong);
  background: var(--tab-active-bg);
}

.action-chip:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.drawer-links {
  display: flex;
  flex-wrap: wrap;
  gap: 14px;
  padding-top: 10px;
  border-top: 1px solid var(--border-subtle);
}

.drawer-tool-row {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.drawer-tool-btn {
  appearance: none;
  border: 1px solid var(--border);
  background: transparent;
  color: var(--ink-muted);
  font-size: 12px;
  font-family: inherit;
  font-weight: 500;
  padding: 5px 11px;
  min-block-size: 34px;
  border-radius: 999px;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  transition: background 0.16s ease, border-color 0.16s ease, color 0.16s ease;
}

.drawer-tool-btn:hover {
  border-color: var(--border-strong);
  color: var(--ink);
  background: var(--tab-active-bg);
}

.drawer-tool-btn.active {
  background: var(--surface-invert);
  border-color: var(--surface-invert);
  color: var(--ink-invert);
}

/* Native <details> collapsible secondary sections in drawer */
.drawer-details {
  border-top: 1px solid var(--border-subtle);
  padding-top: 2px;
}

.drawer-summary {
  list-style: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-block-size: 38px;
  padding: 4px 2px;
  font-size: 12.5px;
  font-weight: 500;
  color: var(--ink-muted);
  cursor: pointer;
  user-select: none;
  transition: color 0.15s ease;
}

.drawer-summary::-webkit-details-marker {
  display: none;
}

.drawer-summary:hover {
  color: var(--ink);
}

.drawer-summary > span:first-child {
  display: inline-flex;
  align-items: center;
  gap: 7px;
}

.drawer-summary > span:first-child::before {
  content: "▸";
  font-size: 10px;
  line-height: 1;
  color: var(--ink-muted);
  transition: transform 0.18s ease;
}

.drawer-details[open] > .drawer-summary {
  color: var(--ink);
}

.drawer-details[open] > .drawer-summary > span:first-child::before {
  transform: rotate(90deg);
}

.drawer-summary-count {
  font-size: 11px;
  font-family: ui-monospace, "SF Mono", Menlo, monospace;
  font-variant-numeric: tabular-nums;
  color: var(--ink-muted);
  opacity: 0.78;
}

.drawer-details-body {
  padding: 6px 0 4px;
}

/* Compact Now-Playing Floating Music Pill (Bottom-Left) */
.now-playing-pill {
  position: absolute;
  left: calc(18px + env(safe-area-inset-left, 0px));
  bottom: calc(82px + env(safe-area-inset-bottom, 0px));
  z-index: 15;
  max-width: min(268px, calc(100% - 36px));
  display: inline-flex;
  align-items: center;
  gap: 9px;
  padding: 6px 12px 6px 8px;
  border-radius: 999px;
  border: 1px solid var(--border);
  background: var(--surface);
  backdrop-filter: blur(16px);
  -webkit-backdrop-filter: blur(16px);
  color: var(--ink);
  box-shadow: var(--shadow);
  cursor: pointer;
  font-family: inherit;
  text-align: left;
  transition: transform 0.14s ease, background 0.2s ease;
}

.now-playing-pill:hover {
  background: var(--surface-strong);
}

.now-playing-pill:active {
  transform: scale(0.98);
}

.np-art {
  width: 30px;
  height: 30px;
  border-radius: 999px;
  object-fit: cover;
  flex-shrink: 0;
  border: 1px solid var(--border);
}

.np-eq {
  display: inline-flex;
  align-items: flex-end;
  gap: 2px;
  height: 14px;
  flex-shrink: 0;
  padding: 0 2px;
}

.np-eq i {
  display: block;
  width: 2.5px;
  height: 6px;
  border-radius: 2px;
  background: var(--accent);
  animation: np-bounce 0.85s ease-in-out infinite alternate;
}

.np-eq i:nth-child(2) {
  animation-delay: 0.22s;
  height: 11px;
}

.np-eq i:nth-child(3) {
  animation-delay: 0.44s;
  height: 8px;
}

@keyframes np-bounce {
  from { transform: scaleY(0.4); }
  to { transform: scaleY(1.1); }
}

@media (prefers-reduced-motion: reduce) {
  .np-eq i {
    animation: none;
  }
}

.np-text {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 1px;
}

.np-title {
  font-size: 12px;
  font-weight: 600;
  line-height: 1.2;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.np-artist {
  font-size: 10.5px;
  color: var(--ink-muted);
  line-height: 1.2;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

/* Sprite Speech Bubble (quotes easter egg) */
.sprite-bubble {
  position: absolute;
  top: 0;
  left: 0;
  z-index: 23;
  max-width: 240px;
  padding: 8px 12px;
  border-radius: 14px;
  background: var(--surface-strong);
  backdrop-filter: blur(18px);
  -webkit-backdrop-filter: blur(18px);
  border: 1px solid var(--border);
  box-shadow: 0 10px 28px rgba(20, 17, 14, 0.2);
  color: var(--ink);
  pointer-events: none;
  opacity: 0;
  visibility: hidden;
  transition: opacity 0.16s ease, visibility 0.16s ease;
  will-change: transform, opacity;
}

.sprite-bubble.visible {
  opacity: 1;
  visibility: visible;
}

.sb-speaker {
  font-size: 10.5px;
  font-weight: 650;
  color: var(--accent-btn);
  margin-bottom: 2px;
}

.sb-text {
  font-size: 12.5px;
  line-height: 1.4;
  word-break: break-word;
}

.sb-tail {
  position: absolute;
  left: 50%;
  top: 100%;
  width: 9px;
  height: 9px;
  background: var(--surface-strong);
  border-right: 1px solid var(--border);
  border-bottom: 1px solid var(--border);
  transform: translate(-50%, -4.5px) rotate(45deg);
}

.sprite-bubble.below .sb-tail {
  display: none;
}

.text-link {
  appearance: none;
  border: none;
  background: none;
  color: var(--ink);
  font-size: 12.5px;
  font-family: inherit;
  min-block-size: 44px;
  padding: 8px 2px;
  text-decoration: underline;
  text-underline-offset: 4px;
  cursor: pointer;
}

.text-link:hover {
  color: var(--accent-btn);
}

.text-link.active {
  color: var(--accent-btn);
  font-weight: 600;
}

/* Floating Return-to-Overview Pill (visible only in custom zoomed/orbited view) */
.reset-overview-pill {
  position: absolute;
  left: 50%;
  bottom: calc(74px + env(safe-area-inset-bottom, 0px));
  transform: translateX(-50%);
  z-index: 15;
  appearance: none;
  border: 1px solid var(--border-strong);
  background: var(--surface-strong);
  color: var(--ink);
  border-radius: 999px;
  padding: 7px 15px;
  min-block-size: 38px;
  font-size: 12.5px;
  font-family: inherit;
  font-weight: 550;
  box-shadow: var(--shadow);
  cursor: pointer;
  transition: background 0.14s ease, transform 0.12s ease;
}

.reset-overview-pill:hover {
  background: var(--surface-invert);
  border-color: var(--surface-invert);
  color: var(--ink-invert);
}

.reset-overview-pill:active {
  transform: translateX(-50%) scale(0.97);
}

/* Bottom Floating Editorial Dock */
.dock {
  position: absolute;
  left: 50%;
  bottom: calc(20px + env(safe-area-inset-bottom, 0px));
  transform: translateX(-50%);
  z-index: 15;
  max-width: calc(100% - 32px);
  background: var(--surface);
  backdrop-filter: blur(18px);
  -webkit-backdrop-filter: blur(18px);
  border: 1px solid var(--border);
  border-radius: 14px;
  box-shadow: var(--shadow);
  padding: 2px 10px;
  display: flex;
  align-items: center;
  gap: 6px;
  overflow-x: auto;
  scrollbar-width: none;
}

.dock::-webkit-scrollbar { display: none; }

.dock.more-end {
  -webkit-mask-image: linear-gradient(to right, #000 calc(100% - 28px), transparent 100%);
  mask-image: linear-gradient(to right, #000 calc(100% - 28px), transparent 100%);
}

.dock.more-start {
  -webkit-mask-image: linear-gradient(to right, transparent 0, #000 28px);
  mask-image: linear-gradient(to right, transparent 0, #000 28px);
}

.dock.more-start.more-end {
  -webkit-mask-image: linear-gradient(to right, transparent 0, #000 28px, #000 calc(100% - 28px), transparent 100%);
  mask-image: linear-gradient(to right, transparent 0, #000 28px, #000 calc(100% - 28px), transparent 100%);
}

.dock-group {
  display: flex;
  align-items: center;
  gap: 1px;
  flex-shrink: 0;
}

.dock-sep {
  width: 1px;
  height: 16px;
  background: var(--border);
  flex-shrink: 0;
}

.dock-tab {
  appearance: none;
  border: none;
  background: transparent;
  color: var(--ink-muted);
  font-size: 13px;
  font-family: inherit;
  font-weight: 450;
  padding: 8px 11px;
  min-block-size: 42px;
  min-inline-size: 40px;
  border-radius: 8px;
  cursor: pointer;
  white-space: nowrap;
  position: relative;
  transition: color 0.15s ease, background 0.15s ease;
}

.dock-tab:hover {
  color: var(--ink);
  background: var(--tab-active-bg);
}

/* Single subtle surface pill for active tab (clean, zero double-indicator clutter) */
.dock-tab.active,
.dock-tab[aria-selected="true"] {
  color: var(--ink);
  font-weight: 600;
  background: var(--tab-active-bg);
}

.dock-help-btn {
  font-weight: 600;
  min-inline-size: 36px;
  padding: 8px 9px;
}

/* Native <dialog> Shortcuts & Gestures Cheat-Sheet */
dialog.shortcuts-dialog {
  border: none;
  padding: 0;
  background: transparent;
  color: var(--ink);
  max-width: min(560px, calc(100vw - 28px));
  width: 100%;
  max-height: calc(100dvh - 32px);
  overflow: visible;
}

dialog.shortcuts-dialog::backdrop {
  background: rgba(17, 23, 32, 0.42);
  backdrop-filter: blur(6px);
  -webkit-backdrop-filter: blur(6px);
}

.shortcuts-card {
  width: 100%;
  max-height: calc(100dvh - 32px);
  overflow-y: auto;
  overscroll-behavior: contain;
  background: var(--surface-solid);
  color: var(--ink);
  border: 1px solid var(--border);
  border-radius: 16px;
  box-shadow: 0 18px 46px rgba(17, 23, 32, 0.28);
  padding: 14px 18px 18px;
}

.shortcuts-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 10px;
  padding-bottom: 8px;
  border-bottom: 1px solid var(--border);
}

.shortcuts-title {
  margin: 0;
  font-size: 15px;
  font-weight: 700;
}

.shortcuts-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 16px;
}

.shortcuts-list {
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 7px;
}

.sc-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  font-size: 13px;
  line-height: 1.35;
}

.sc-row dt {
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 3px;
  color: var(--ink);
  font-weight: 550;
}

.sc-row dd {
  margin: 0;
  color: var(--ink-muted);
  text-align: right;
}

.shortcuts-card kbd {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 22px;
  padding: 2px 6px;
  border-radius: 6px;
  border: 1px solid var(--border);
  background: rgba(127, 140, 152, 0.14);
  font-family: ui-monospace, "SF Mono", Menlo, monospace;
  font-size: 11.5px;
  font-weight: 650;
  color: var(--ink);
  box-shadow: inset 0 -1px 0 var(--border);
}

@media (max-width: 600px) {
  .shortcuts-grid {
    grid-template-columns: 1fr;
    gap: 12px;
  }
}

/* Native <dialog> State 3 Vertical 3D Postcard — Stable height in catalog mode, fit-content in single mode */
dialog.museum-dialog {
  border: 1px solid var(--border);
  border-radius: 18px;
  padding: 0;
  width: min(452px, calc(100vw - 28px));
  max-width: calc(100vw - 28px);
  height: fit-content;
  max-height: calc(100dvh - 32px);
  background: var(--surface-solid);
  color: var(--ink);
  box-shadow: 0 28px 72px rgba(18, 15, 11, 0.36), 0 2px 10px rgba(18, 15, 11, 0.14);
  overflow: hidden;
}

/* Catalog mode uses stable viewport-safe height so continuous clicks on → NEVER drift or hit backdrop! */
dialog.museum-dialog[data-museum-mode="catalog"] {
  height: min(648px, calc(100dvh - 32px));
}

dialog.museum-dialog::backdrop {
  background: rgba(20, 18, 15, 0.50);
  backdrop-filter: blur(8px);
  -webkit-backdrop-filter: blur(8px);
}

.museum-shell {
  width: 100%;
  height: 100%;
  max-height: calc(100dvh - 32px);
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.museum-side {
  display: flex;
  flex-direction: column;
  flex: 1 1 auto;
  min-height: 0;
  min-width: 0;
  overflow: hidden;
}

.museum-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 6px 8px 6px 14px;
  border-bottom: 1px solid var(--border-subtle);
  flex-shrink: 0;
}

.museum-cat-tabs {
  display: flex;
  align-items: center;
  gap: 2px;
  min-width: 0;
  flex: 1;
}

.museum-cat-tab {
  appearance: none;
  border: none;
  background: transparent;
  color: var(--ink-muted);
  border-radius: 8px;
  padding: 6px 10px;
  min-block-size: 36px;
  font-size: 13px;
  font-family: inherit;
  font-weight: 450;
  white-space: nowrap;
  cursor: pointer;
  transition: color 0.14s ease, background 0.14s ease;
}

.museum-cat-tab:hover {
  color: var(--ink);
  background: var(--tab-active-bg);
}

.museum-cat-tab.active {
  color: var(--ink);
  font-weight: 600;
  background: var(--tab-active-bg);
}

.museum-stage-wrap {
  position: relative;
  width: 100%;
  height: 318px;
  min-height: 220px;
  flex-shrink: 0;
  overflow: hidden;
  background: #ece8df;
  border-bottom: 1px solid var(--border-subtle);
}

.root.night .museum-stage-wrap {
  background: #272420;
}

.museum-stage {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}

.museum-stage-controls {
  position: absolute;
  top: 10px;
  right: 10px;
  z-index: 2;
  display: flex;
  align-items: center;
  gap: 4px;
}

.museum-ctrl-btn {
  appearance: none;
  border: none;
  background: rgba(250, 248, 243, 0.78);
  color: var(--ink-muted);
  border-radius: 999px;
  padding: 5px 12px;
  min-block-size: 32px;
  font-size: 12px;
  font-family: inherit;
  font-weight: 500;
  cursor: pointer;
  backdrop-filter: blur(8px);
  -webkit-backdrop-filter: blur(8px);
  transition: background 0.15s ease, color 0.15s ease;
}

.root.night .museum-ctrl-btn {
  background: rgba(34, 31, 27, 0.72);
}

.museum-ctrl-btn:hover {
  color: var(--ink);
  background: var(--surface-strong);
}

.museum-ctrl-btn.active {
  color: var(--ink);
  font-weight: 600;
  background: var(--surface-strong);
}

.museum-stage-close {
  min-inline-size: 34px;
  padding: 0;
  font-size: 17px;
  line-height: 1;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

/* WCAG AA >= 5.0:1 contrast with local translucent cushion so rotating models behind it never ruin legibility */
.museum-stage-hint {
  position: absolute;
  left: 12px;
  bottom: 10px;
  z-index: 2;
  pointer-events: none;
  padding: 2px 8px;
  border-radius: 999px;
  background: rgba(245, 242, 235, 0.78);
  color: #48423b;
  font-size: 11.5px;
  font-weight: 450;
  letter-spacing: 0.01em;
}

.root.night .museum-stage-hint {
  background: rgba(30, 28, 25, 0.72);
  color: #d6cfc3;
}

/* Card Body — exact same visual typography & inline actions as State 1 & State 2 */
.museum-body {
  flex: 1 1 auto;
  min-height: 0;
  padding: 15px 20px 14px;
  display: flex;
  flex-direction: column;
  gap: 5px;
  overflow-y: auto;
  overscroll-behavior: contain;
  scrollbar-width: thin;
  scrollbar-color: var(--scrollbar-thumb) var(--scrollbar-track);
}

dialog.museum-dialog[data-museum-mode="single"] .museum-body {
  padding-bottom: max(16px, env(safe-area-inset-bottom, 0px));
}

.museum-title {
  margin: 0;
  font-size: 17px;
  font-weight: 650;
  line-height: 1.32;
  letter-spacing: -0.01em;
  color: var(--ink);
  word-break: break-word;
  flex: 1;
  min-width: 0;
}

.museum-quote {
  margin: 4px 0 0;
  padding: 0;
  color: var(--ink);
  opacity: 0.88;
  font-size: 13.5px;
  line-height: 1.64;
  word-break: break-word;
  text-wrap: pretty;
}

.museum-feedback {
  margin: 6px 0 0;
  padding: 6px 10px;
  border-radius: 8px;
  background: rgba(185, 61, 48, 0.12);
  color: var(--red);
  font-size: 12px;
  line-height: 1.4;
}

.museum-body .item-card-links {
  margin-top: 8px;
  padding-top: 2px;
  border-top: none;
}

/* Whisper-light catalog navigation footer (shown only in catalog mode) */
.museum-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 4px 12px max(6px, env(safe-area-inset-bottom, 0px));
  border-top: 1px solid var(--border-subtle);
  flex-shrink: 0;
  background: var(--surface-solid);
}

.museum-nav-btn {
  appearance: none;
  border: none;
  background: transparent;
  color: var(--ink-muted);
  border-radius: 10px;
  min-inline-size: 44px;
  min-block-size: 40px;
  font-size: 16px;
  font-family: inherit;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  transition: background 0.14s ease, color 0.14s ease;
}

.museum-nav-btn:hover:not(:disabled) {
  color: var(--ink);
  background: var(--tab-active-bg);
}

.museum-nav-btn:disabled {
  opacity: 0.28;
  cursor: not-allowed;
}

.museum-counter {
  font-size: 12px;
  font-weight: 500;
  font-family: ui-monospace, "SF Mono", Menlo, monospace;
  font-variant-numeric: tabular-nums;
  letter-spacing: 0.04em;
  color: var(--ink-muted);
}

/* Native full-bleed iOS-style vertical postcard on portrait phones */
@media (max-width: 600px) {
  dialog.museum-dialog,
  dialog.museum-dialog[data-museum-mode="catalog"] {
    width: 100vw;
    max-width: 100vw;
    height: 100dvh;
    max-height: 100dvh;
    margin: 0;
    border-radius: 0;
    border: none;
    box-shadow: none;
  }
  .museum-shell {
    height: 100%;
    max-height: 100%;
  }
  .museum-header {
    padding: calc(6px + env(safe-area-inset-top, 0px)) 8px 6px 10px;
  }
  .museum-stage-controls {
    top: calc(10px + env(safe-area-inset-top, 0px));
  }
  dialog.museum-dialog[data-museum-mode="catalog"] .museum-stage-controls {
    top: 10px;
  }
  .museum-cat-tab {
    padding: 6px 8px;
    font-size: 13px;
  }
  .museum-stage-wrap {
    flex: 1 1 50%;
    height: auto;
    min-height: 230px;
  }
  .museum-side {
    flex: 0 1 auto;
  }
  .museum-body {
    padding: 13px 16px 10px;
    gap: 4px;
  }
  .museum-footer {
    padding: 6px 12px max(10px, env(safe-area-inset-bottom, 0px));
  }
}

/* Short-viewport / phone landscape: switch cleanly to 55:45 side-by-side so body & footer never clip! */
@media (max-height: 520px) and (orientation: landscape) {
  dialog.museum-dialog,
  dialog.museum-dialog[data-museum-mode="catalog"] {
    width: min(760px, calc(100vw - 24px));
    max-width: calc(100vw - 24px);
    height: calc(100dvh - 20px);
    max-height: calc(100dvh - 20px);
    border-radius: 14px;
  }
  .museum-shell {
    display: grid;
    grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr);
    grid-template-rows: auto minmax(0, 1fr);
    height: 100%;
    max-height: 100%;
  }
  .museum-header {
    grid-column: 1 / -1;
    grid-row: 1;
    padding: 4px 10px 4px 12px;
  }
  .museum-stage-wrap {
    grid-column: 1;
    grid-row: 2;
    height: 100%;
    min-height: 0;
    border-bottom: none;
    border-right: 1px solid var(--border-subtle);
  }
  dialog.museum-dialog[data-museum-mode="single"] .museum-stage-wrap {
    grid-row: 1 / -1;
  }
  .museum-side {
    grid-column: 2;
    grid-row: 2;
    min-height: 0;
  }
  dialog.museum-dialog[data-museum-mode="single"] .museum-side {
    grid-row: 1 / -1;
  }
  .museum-body {
    padding: 12px 16px 10px;
  }
}

.time-control {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0 4px;
  flex-shrink: 0;
}

.time-slider {
  width: 108px;
  accent-color: var(--accent-btn);
  cursor: pointer;
}

.time-readout {
  appearance: none;
  border: none;
  background: transparent;
  font-size: 13px;
  font-family: ui-monospace, "SF Mono", Menlo, monospace;
  font-variant-numeric: tabular-nums;
  min-inline-size: 44px;
  min-block-size: 44px;
  text-align: right;
  cursor: pointer;
  color: var(--ink);
}

.live-clock {
  font-size: 13px;
  font-weight: 550;
  font-family: ui-monospace, "SF Mono", Menlo, monospace;
  font-variant-numeric: tabular-nums;
  color: var(--ink-muted);
  padding: 0 8px 0 4px;
  white-space: nowrap;
  flex-shrink: 0;
  user-select: none;
}

/* Built-in Layout Editor Panel (Left Side with Sticky Header & Sticky Save Footer!) */
.editor-panel {
  position: absolute;
  top: 16px;
  left: calc(16px + env(safe-area-inset-left, 0px));
  bottom: calc(84px + env(safe-area-inset-bottom, 0px));
  width: 304px;
  max-width: calc(100% - 32px);
  z-index: 20;
  background: var(--surface-strong);
  backdrop-filter: blur(20px);
  -webkit-backdrop-filter: blur(20px);
  border: 1px solid var(--border);
  border-radius: 16px;
  box-shadow: var(--shadow);
  display: none;
  flex-direction: column;
  overflow: hidden;
}

.editor-panel.open {
  display: flex;
}

.editor-panel.collapsed {
  bottom: auto;
  width: auto;
}

.editor-panel.collapsed .editor-body,
.editor-panel.collapsed .editor-footer {
  display: none;
}

.editor-body {
  flex: 1;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 12px 14px;
  display: flex;
  flex-direction: column;
  gap: 12px;
  font-size: 12.5px;
}

.editor-footer {
  flex-shrink: 0;
  padding: 10px 14px 12px;
  border-top: 1px solid var(--border);
  background: var(--surface-strong);
  display: flex;
  flex-direction: column;
  gap: 7px;
}

/* Flat editorial editor sections (eliminates nested grey card-in-card clutter) */
.ed-block {
  padding: 0 0 12px;
  border: none;
  border-bottom: 1px solid var(--border-subtle);
  border-radius: 0;
  background: transparent;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.ed-block:last-child {
  border-bottom: none;
  padding-bottom: 0;
}

.ed-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.ed-switch-label {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 12px;
  min-block-size: 40px;
  cursor: pointer;
}

.ed-grid-2 {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 6px;
}

.ed-grid-3 {
  display: grid;
  grid-template-columns: 1fr 1fr 1fr;
  gap: 6px;
}

.ed-field {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.ed-field label {
  font-size: 11px;
  color: var(--ink-muted);
}

.ed-input, .ed-select {
  width: 100%;
  min-block-size: 38px;
  padding: 6px 8px;
  border-radius: 8px;
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--ink);
  font-size: 13px;
  font-family: inherit;
  font-variant-numeric: tabular-nums;
}

.ed-input[aria-invalid="true"] {
  border-color: var(--red);
}

.ed-btn {
  appearance: none;
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--ink);
  border-radius: 9px;
  padding: 7px 10px;
  min-block-size: 40px;
  font-size: 12px;
  font-family: inherit;
  font-weight: 550;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
}

.ed-btn:hover:not(:disabled) {
  border-color: var(--accent-btn);
  color: var(--accent-btn);
}

.ed-btn.primary {
  background: var(--accent-btn);
  border-color: var(--accent-btn);
  color: var(--accent-btn-ink);
  min-block-size: 44px;
  font-weight: 650;
}

.ed-btn.primary:hover:not(:disabled) {
  color: var(--accent-btn-ink);
  filter: brightness(1.06);
}

.ed-btn.danger {
  color: var(--red);
  border-color: rgba(207, 79, 66, 0.42);
}

.ed-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.ed-draft-hint {
  font-size: 11px;
  color: var(--ink-muted);
  line-height: 1.4;
}

.ed-list {
  max-height: 140px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.ed-list-item {
  appearance: none;
  border: none;
  background: transparent;
  color: var(--ink);
  font-family: inherit;
  width: 100%;
  min-block-size: 40px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 6px 9px;
  border-radius: 8px;
  cursor: pointer;
  font-size: 12px;
  text-align: left;
}

.ed-list-item:hover {
  background: rgba(127, 127, 127, 0.12);
}

.ed-list-item.selected {
  background: rgba(181, 77, 34, 0.16);
  color: var(--accent-btn);
  font-weight: 650;
}

/* State 1 Hover Card (same visual family as State 2 & State 3!) */
.arch-tooltip {
  position: absolute;
  top: 0;
  left: 0;
  z-index: 22;
  pointer-events: none;
  max-width: 304px;
  padding: 10px 14px;
  border-radius: 14px;
  background: var(--surface-strong);
  backdrop-filter: blur(18px);
  -webkit-backdrop-filter: blur(18px);
  border: 1px solid var(--border);
  box-shadow: var(--shadow);
  color: var(--ink);
  opacity: 0;
  visibility: hidden;
  transition: opacity 0.14s ease, visibility 0.14s ease;
  will-change: transform, opacity;
}

.arch-tooltip.visible {
  opacity: 1;
  visibility: visible;
  pointer-events: auto;
}

.tt-head {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.tt-dot {
  width: 6.5px;
  height: 6.5px;
  border-radius: 99px;
  flex-shrink: 0;
  border: 1.4px solid var(--ink-muted);
  background: transparent;
  opacity: 0.65;
}

.tt-dot.on {
  border-color: var(--accent);
  background: var(--accent);
  opacity: 1;
}

.tt-dot.green { border-color: var(--green); background: var(--green); opacity: 1; }
.tt-dot.warn { border-color: var(--amber); background: var(--amber); opacity: 1; }
.tt-dot.alert { border-color: var(--red); background: var(--red); opacity: 1; }
.tt-dot.accent { border-color: var(--seal); background: var(--seal); opacity: 1; }

.tt-title {
  font-size: 13.5px;
  font-weight: 600;
  line-height: 1.3;
  color: var(--ink);
  word-break: break-word;
}

.tt-badge {
  margin-left: auto;
  flex-shrink: 0;
  font-size: 11.5px;
  font-weight: 500;
  font-family: ui-monospace, "SF Mono", Menlo, monospace;
  font-variant-numeric: tabular-nums;
  padding: 0;
  background: transparent;
  color: var(--ink-muted);
}

.tt-badge.on { color: var(--seal); }
.tt-badge.green { color: var(--green); }
.tt-badge.warn { color: var(--amber); }
.tt-badge.alert { color: var(--red); }
.tt-badge.accent { color: var(--seal); }

.tt-note {
  margin-top: 5px;
  font-size: 12px;
  line-height: 1.48;
  color: var(--ink-muted);
  text-wrap: pretty;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.tt-stem {
  position: absolute;
  left: var(--stem-x, 50%);
  top: 100%;
  width: 1px;
  height: 16px;
  background: linear-gradient(180deg, var(--ink-muted) 0%, transparent 100%);
  transform: translateX(-0.5px);
  pointer-events: none;
}

.tt-stem::after {
  content: "";
  position: absolute;
  left: 50%;
  bottom: -2px;
  width: 5px;
  height: 5px;
  border-radius: 99px;
  background: var(--accent);
  transform: translateX(-50%);
}

.tt-stem.structural::after {
  background: var(--ink-muted);
  opacity: 0.65;
}

.arch-tooltip.below .tt-stem {
  display: none;
}

/* State 2 Anchored Item Card — pixel-identical continuation of State 1 with inline footer & anchor stem */
.device-popover {
  position: absolute;
  inset: auto;
  top: 0;
  left: 0;
  margin: 0;
  padding: 0;
  z-index: 24;
  min-width: 214px;
  max-width: 304px;
  overflow: visible;
  border-radius: 14px;
  background: var(--surface-strong);
  backdrop-filter: blur(20px);
  -webkit-backdrop-filter: blur(20px);
  border: 1px solid var(--border);
  box-shadow: 0 12px 30px rgba(18, 15, 11, 0.24), 0 2px 6px rgba(18, 15, 11, 0.10);
  color: var(--ink);
  opacity: 0;
  visibility: hidden;
  pointer-events: none;
  transition: opacity 0.15s ease, visibility 0.15s ease;
  will-change: transform, opacity;
}

.device-popover[popover] {
  position: fixed;
  overflow: visible;
  transition-property: opacity, display, overlay;
  transition-duration: 0.15s;
  transition-timing-function: ease-out;
  transition-behavior: allow-discrete;
}

.device-popover:is(:popover-open, .open) {
  opacity: 1;
  visibility: visible;
  pointer-events: auto;
}

.pop-inner {
  padding: 10px 14px 9px;
  max-height: min(320px, calc(100dvh - 148px));
  overflow-y: auto;
  overscroll-behavior: contain;
  scrollbar-width: thin;
  scrollbar-color: var(--scrollbar-thumb) var(--scrollbar-track);
  border-radius: inherit;
  transform-origin: var(--stem-x, 50%) bottom;
  transition: transform 0.16s cubic-bezier(0.22, 1, 0.36, 1);
}

.device-popover:not(:popover-open):not(.open) .pop-inner {
  transform: translateY(3px) scale(0.985);
}

.pop-stem {
  position: absolute;
  left: var(--stem-x, 50%);
  top: 100%;
  width: 1px;
  height: 16px;
  background: linear-gradient(180deg, var(--ink-muted) 0%, transparent 100%);
  transform: translateX(-0.5px);
  pointer-events: none;
}

.pop-stem::after {
  content: "";
  position: absolute;
  left: 50%;
  bottom: -2px;
  width: 5.5px;
  height: 5.5px;
  border-radius: 99px;
  background: var(--accent);
  box-shadow: 0 0 0 2px rgba(217, 119, 69, 0.22);
  transform: translateX(-50%);
}

.device-popover.below .pop-stem,
.device-popover.sheet-mode .pop-stem {
  display: none;
}

.item-card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.item-card-title {
  margin: 0;
  font-size: 13.5px;
  font-weight: 600;
  line-height: 1.32;
  flex: 1;
  min-width: 0;
  word-break: break-word;
}

.item-card-head-right {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
}

.item-card-state {
  font-size: 11.5px;
  font-weight: 500;
  font-family: ui-monospace, "SF Mono", Menlo, monospace;
  font-variant-numeric: tabular-nums;
  color: var(--ink-muted);
  white-space: nowrap;
}

.item-card-state.on { color: var(--seal); }
.item-card-state.green { color: var(--green); }
.item-card-state.warn { color: var(--amber); }
.item-card-state.alert { color: var(--red); }

.switch-hit.compact {
  min-inline-size: 38px;
  min-block-size: 24px;
}

.pop-close {
  position: relative;
  appearance: none;
  border: none;
  background: transparent;
  color: var(--ink-muted);
  opacity: 0.82;
  width: 22px;
  height: 22px;
  margin: -2px -4px -2px 0;
  border-radius: 7px;
  cursor: pointer;
  font-size: 15px;
  line-height: 1;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  transition: background 0.14s ease, color 0.14s ease, opacity 0.14s ease;
}

.pop-close::before {
  content: "";
  position: absolute;
  inset: -8px;
}

.pop-close:hover {
  opacity: 1;
  background: var(--tab-active-bg);
  color: var(--ink);
}

.item-card-meta {
  margin: 3px 0 0;
  font-size: 12px;
  color: var(--ink-muted);
  line-height: 1.4;
}

/* Matches State 1's .tt-note rhythm identically, without truncating long 碎碎念 in State 2 */
.item-card-note {
  margin: 5px 0 0;
  font-size: 12px;
  line-height: 1.54;
  color: var(--ink-muted);
  display: block;
  overflow: visible;
  overflow-wrap: anywhere;
  text-wrap: pretty;
}

/* Compact single-row layout for minimal items (e.g. washer/dock with title + 3D entry only) */
.device-popover.compact-single:not(.sheet-mode) {
  min-width: 0;
}

.device-popover.compact-single:not(.sheet-mode) .pop-inner {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 9px 12px 9px 14px;
}

.device-popover.compact-single:not(.sheet-mode) .item-card-head {
  display: contents;
}

.device-popover.compact-single:not(.sheet-mode) .item-card-title {
  order: 1;
  white-space: nowrap;
}

.device-popover.compact-single:not(.sheet-mode) .item-card-footer {
  order: 2;
  margin-top: 0;
  padding-top: 0;
  border-top: none;
  flex-shrink: 0;
}

.device-popover.compact-single:not(.sheet-mode) .item-card-head-right {
  order: 3;
}

/* State 2 balanced editorial footer bar: quiet location/secondary links on left, 3D entry on right */
.item-card-footer {
  margin-top: 8px;
  padding-top: 7px;
  border-top: 1px solid var(--border-subtle);
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 6px 12px;
}

.item-card-footer.only-right {
  justify-content: flex-end;
}

.item-card-footer-left {
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px 10px;
  min-width: 0;
}

.item-card-meta-inline {
  font-size: 11.5px;
  color: var(--ink-muted);
  opacity: 0.92;
  line-height: 1.3;
  white-space: nowrap;
}

/* Whisper-quiet inline micro-actions shared identically across State 2 & State 3 */
.item-card-links {
  margin-top: 10px;
  padding-top: 8px;
  border-top: 1px solid var(--border-subtle);
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 16px;
}

.item-card-link {
  position: relative;
  appearance: none;
  border: none;
  background: transparent;
  padding: 2px 0;
  min-block-size: 24px;
  font-size: 12px;
  font-family: inherit;
  font-weight: 500;
  color: var(--ink-muted);
  text-decoration: none;
  display: inline-flex;
  align-items: center;
  gap: 3px;
  white-space: nowrap;
  cursor: pointer;
  transition: color 0.14s ease;
}

.item-card-link::before {
  content: "";
  position: absolute;
  inset: -6px -4px;
}

.item-card-link:hover:not(:disabled) {
  color: var(--ink);
}

.item-card-link.primary {
  color: var(--ink);
  font-weight: 600;
}

.item-card-link.primary:hover:not(:disabled),
.item-card-link.accent {
  color: var(--seal);
}

.item-card-link:disabled {
  opacity: 0.42;
  cursor: not-allowed;
}

.device-popover.sheet-mode {
  min-width: 0;
  max-width: none;
  border-radius: 16px;
  box-shadow: 0 8px 22px rgba(24, 19, 14, 0.14), 0 1px 4px rgba(24, 19, 14, 0.06);
}

.device-popover.sheet-mode .pop-inner {
  max-height: min(290px, calc(100dvh - 148px));
  padding: 12px 16px 10px;
}

.device-popover.sheet-mode .item-card-title {
  font-size: 14.5px;
}

.device-popover.sheet-mode .item-card-note {
  font-size: 12.5px;
  display: block;
  overflow: visible;
  overflow-wrap: anywhere;
}

.device-popover.sheet-mode .item-card-footer {
  margin-top: 9px;
  padding-top: 8px;
}

/* Native Modal <dialog> Confirmation (Modern Web Guidance top-layer animated) */
dialog.confirm-dialog {
  border: 1px solid var(--border);
  border-radius: 16px;
  padding: 18px 20px;
  max-width: min(360px, calc(100vw - 32px));
  width: 100%;
  background: var(--surface-strong);
  color: var(--ink);
  box-shadow: 0 20px 56px rgba(0, 0, 0, 0.34);
  opacity: 0;
  transition-property: opacity, transform, display, overlay;
  transition-duration: 0.22s;
  transition-timing-function: ease-out;
  transition-behavior: allow-discrete;
}

@media (prefers-reduced-motion: no-preference) {
  dialog.confirm-dialog {
    transform: scale(0.94);
  }
}

dialog.confirm-dialog:modal {
  overscroll-behavior: contain;
}

dialog.confirm-dialog[open] {
  opacity: 1;
}

@media (prefers-reduced-motion: no-preference) {
  dialog.confirm-dialog[open] {
    transform: scale(1);
  }
}

@starting-style {
  dialog.confirm-dialog[open] {
    opacity: 0;
  }
  @media (prefers-reduced-motion: no-preference) {
    dialog.confirm-dialog[open] {
      transform: scale(0.94);
    }
  }
}

dialog.confirm-dialog::backdrop {
  overflow: hidden;
  overscroll-behavior: contain;
  background-color: rgba(18, 15, 12, 0);
  backdrop-filter: blur(3px);
  transition-property: background-color, display, overlay;
  transition-duration: 0.22s;
  transition-timing-function: ease-out;
  transition-behavior: allow-discrete;
}

dialog.confirm-dialog[open]::backdrop {
  background-color: rgba(18, 15, 12, 0.48);
}

@starting-style {
  dialog.confirm-dialog[open]::backdrop {
    background-color: rgba(18, 15, 12, 0);
  }
}

@media (prefers-reduced-motion: reduce) {
  dialog.confirm-dialog,
  dialog.confirm-dialog::backdrop {
    transition-duration: 0.1s;
  }
}

.confirm-title {
  margin: 0;
  font-size: 16px;
  font-weight: 700;
  line-height: 1.3;
}

.confirm-msg {
  margin: 8px 0 0;
  font-size: 13px;
  line-height: 1.5;
  color: var(--ink-muted);
}

.confirm-actions {
  margin-top: 16px;
  display: flex;
  justify-content: flex-end;
  gap: 10px;
}

.confirm-btn {
  appearance: none;
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--ink);
  border-radius: 10px;
  padding: 9px 16px;
  min-block-size: 44px;
  min-inline-size: 76px;
  font-size: 13px;
  font-family: inherit;
  font-weight: 600;
  cursor: pointer;
}

.confirm-btn.primary {
  background: var(--accent-btn);
  border-color: var(--accent-btn);
  color: var(--accent-btn-ink);
}

.confirm-btn.danger {
  background: var(--red);
  border-color: var(--red);
  color: #ffffff;
}

/* Floating Toast (Accessible polite live region) */
.toast {
  position: absolute;
  left: 50%;
  bottom: calc(80px + env(safe-area-inset-bottom, 0px));
  transform: translateX(-50%) translateY(8px);
  z-index: 25;
  background: var(--surface-invert);
  color: var(--ink-invert);
  padding: 9px 16px;
  border-radius: 999px;
  font-size: 12.5px;
  box-shadow: var(--shadow);
  opacity: 0;
  pointer-events: none;
  transition: opacity 0.2s ease, transform 0.2s ease;
  max-width: calc(100% - 32px);
  text-align: center;
}

.toast.show {
  opacity: 1;
  transform: translateX(-50%) translateY(0);
}

/* Legacy scrollbar fallback for browsers supporting ::-webkit-scrollbar without scrollbar-color */
@supports not (scrollbar-color: auto) {
  .drawer-body,
  .museum-body {
    scrollbar-width: auto;
  }
  .drawer-body::-webkit-scrollbar,
  .museum-body::-webkit-scrollbar {
    width: 6px;
    height: 6px;
  }
  .drawer-body::-webkit-scrollbar-thumb,
  .museum-body::-webkit-scrollbar-thumb {
    background: var(--scrollbar-thumb);
    border-radius: 99px;
  }
  .drawer-body::-webkit-scrollbar-track,
  .museum-body::-webkit-scrollbar-track {
    background: var(--scrollbar-track);
  }
}

@media (pointer: coarse) {
  /* 44x44px touch target floor on coarse pointers (MWG form-factor-adaptation) */
  .icon-btn,
  .pop-close,
  .top-nav-btn,
  .dock-tab,
  .museum-cat-tab,
  .museum-nav-btn,
  .reset-overview-pill,
  .item-card-link,
  .switch-hit.compact {
    min-block-size: 44px;
  }
  .museum-cat-tab {
    min-inline-size: 44px;
  }
  .museum-ctrl-btn {
    position: relative;
    padding: 5px 12px;
    min-block-size: 32px;
  }
  .museum-ctrl-btn::before {
    content: "";
    position: absolute;
    inset: -6px;
  }
  .museum-stage-close {
    min-inline-size: 34px;
    min-block-size: 34px;
    padding: 0;
  }
  .icon-btn,
  .pop-close,
  .switch-hit.compact {
    min-inline-size: 44px;
  }
  .pop-close {
    margin: -8px -10px -8px 0;
    font-size: 17px;
  }
  .pop-close::before {
    inset: 0;
  }
  .top-nav-btn.active,
  .dock,
  .drawer,
  .editor-panel,
  .arch-tooltip,
  .device-popover,
  .now-playing-pill,
  .sprite-bubble {
    backdrop-filter: blur(10px);
    -webkit-backdrop-filter: blur(10px);
  }
  .root.is-interacting {
    --surface: rgba(250, 248, 243, 0.97);
    --surface-strong: #faf8f3;
  }
  .root.night.is-interacting {
    --surface: rgba(37, 34, 30, 0.97);
    --surface-strong: #24211e;
  }
  .root.is-interacting .top-nav-btn.active,
  .root.is-interacting .dock,
  .root.is-interacting .drawer,
  .root.is-interacting .editor-panel,
  .root.is-interacting .arch-tooltip,
  .root.is-interacting .device-popover,
  .root.is-interacting .now-playing-pill,
  .root.is-interacting .sprite-bubble {
    backdrop-filter: none;
    -webkit-backdrop-filter: none;
  }
}

@media (hover: hover) and (pointer: fine) {
  .top-nav-btn.active,
  .dock,
  .drawer,
  .editor-panel,
  .arch-tooltip,
  .device-popover,
  .now-playing-pill,
  .sprite-bubble {
    backdrop-filter: blur(12px);
    -webkit-backdrop-filter: blur(12px);
  }
}

@media (hover: none) {
  .arch-tooltip,
  .ed-kbd-hint {
    display: none !important;
  }
}

@media (hover: none) and (pointer: coarse) {
  .dock-help-btn {
    display: none !important;
  }
}

@media (prefers-reduced-motion: reduce) {
  .drawer,
  .toast,
  .device-popover,
  .pop-inner,
  .reset-overview-pill,
  .top-nav-btn,
  .dock-tab,
  .root.mwg-switch-fallback input[type="checkbox"][switch],
  .root.mwg-switch-fallback input[type="checkbox"][switch]::after {
    transition-duration: 0.01ms !important;
  }
  .drawer,
  .pop-inner {
    transform: none !important;
  }
}

@media (forced-colors: active) {
  .dock,
  .drawer,
  .editor-panel,
  .device-popover,
  .arch-tooltip,
  .reset-overview-pill,
  .top-nav-btn.active,
  .top-nav-btn.draft-badge,
  .top-nav-btn.top-nav-sim,
  dialog.museum-dialog,
  dialog.shortcuts-dialog,
  dialog.confirm-dialog {
    border: 1px solid CanvasText !important;
    forced-color-adjust: auto;
  }
  .dock-tab[aria-selected="true"],
  .dock-tab.active,
  .museum-cat-tab[aria-pressed="true"],
  .museum-ctrl-btn[aria-pressed="true"],
  .ed-btn.primary {
    outline: 2px solid Highlight !important;
    outline-offset: -2px;
  }
  .root.mwg-switch-fallback input[type="checkbox"][switch] {
    appearance: auto;
    -webkit-appearance: auto;
    border: none;
    background: transparent;
  }
  .root.mwg-switch-fallback input[type="checkbox"][switch]::after {
    content: none;
  }
}

@container home3d (inline-size <= 720px) {
  .root.drawer-open .alerts {
    display: none;
  }
  .hud-top-bar {
    top: 10px;
    left: calc(14px + env(safe-area-inset-left, 0px));
    right: calc(14px + env(safe-area-inset-right, 0px));
    column-gap: 8px;
    row-gap: 6px;
  }
  .hud-top-bar::before {
    top: -10px;
    left: -14px;
    right: -14px;
    height: 76px;
  }
  .hud-top-left {
    max-width: none;
    flex: 0 1 auto;
  }
  .title { font-size: 18px; }
  .subtitle {
    font-size: 11.5px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .top-nav-btn {
    padding: 5px 9px;
    min-block-size: 38px;
    font-size: 12.5px;
    gap: 5px;
  }
  .drawer {
    top: 64px;
    right: 10px;
    left: 10px;
    width: auto;
    max-width: none;
    bottom: calc(68px + env(safe-area-inset-bottom, 0px));
  }
  .drawer-body {
    padding: 12px 16px 16px;
    gap: 14px;
  }
  .editor-panel {
    top: auto;
    left: 10px;
    right: 10px;
    width: auto;
    height: min(54%, 410px);
    bottom: calc(10px + env(safe-area-inset-bottom, 0px));
  }
  .editor-panel.collapsed {
    height: auto;
  }
  .reset-overview-pill {
    bottom: calc(66px + env(safe-area-inset-bottom, 0px));
  }
  .dock {
    bottom: max(10px, calc(env(safe-area-inset-bottom, 0px) + 6px));
    max-width: calc(100% - 20px);
    padding: 2px 6px;
    gap: 4px;
  }
  .dock-tab {
    padding: 8px 9px;
    min-inline-size: 38px;
    min-block-size: 44px;
    font-size: 12.5px;
  }
  .now-playing-pill {
    bottom: calc(68px + env(safe-area-inset-bottom, 0px));
  }
  .toast {
    bottom: calc(68px + env(safe-area-inset-bottom, 0px));
  }
  .time-slider {
    width: 74px;
  }
}

@container home3d (inline-size <= 600px) {
  .ed-kbd-hint {
    display: none;
  }
}

@container home3d (inline-size <= 540px) {
  .dock-help-btn,
  .dock-clock-sep,
  .live-clock {
    display: none;
  }
}

@container home3d (inline-size <= 380px) {
  .hud-top-bar {
    left: 10px;
    right: 10px;
  }
  .title {
    font-size: 16px;
  }
  .top-actions {
    flex-wrap: wrap;
    gap: 3px;
  }
  .top-nav-btn {
    padding: 5px 7px;
    font-size: 12px;
  }
  .dock {
    max-width: calc(100% - 14px);
    padding: 2px 4px;
    gap: 2px;
  }
  .dock-rotate-btn {
    display: none;
  }
  .dock-tab {
    padding: 8px 6px;
    min-inline-size: 34px;
    font-size: 12px;
  }
}

@media (max-height: 460px) {
  .hud-top-bar {
    top: 10px;
    left: 14px;
    right: 14px;
  }
  .title {
    font-size: 17px;
  }
  .drawer {
    top: 58px;
    bottom: 66px;
  }
  .dock {
    bottom: 8px;
    padding: 2px 6px;
  }
}
`;
