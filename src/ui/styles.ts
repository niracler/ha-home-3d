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
  --ink: #221f1c;
  --ink-muted: rgba(34, 31, 28, 0.68);
  --surface: rgba(252, 250, 246, 0.86);
  --surface-strong: rgba(252, 250, 246, 0.96);
  --surface-invert: #1d1b18;
  --ink-invert: #f5f2eb;
  --border: rgba(34, 31, 28, 0.14);
  --shadow: 0 8px 28px rgba(24, 20, 16, 0.12);
  --accent: #d97548;
  /* WCAG AA >= 4.5:1 primary button pair (4.95:1 in day, 7.8:1 in night) */
  --accent-btn: #b54d22;
  --accent-btn-ink: #ffffff;
  --focus-ring: #0b57d0;
  --green: #337444;
  --amber: #a8640e;
  --red: #be3b2e;
  position: relative;
  width: 100%;
  height: 100%;
  min-height: inherit;
  overflow: hidden;
  color: var(--ink);
  transition: color 0.35s ease;
}

.root.night {
  --ink: #f2eee6;
  --ink-muted: rgba(242, 238, 230, 0.72);
  --surface: rgba(30, 27, 24, 0.82);
  --surface-strong: rgba(30, 27, 24, 0.95);
  --surface-invert: #f2eee6;
  --ink-invert: #1d1b18;
  --border: rgba(255, 248, 235, 0.16);
  --shadow: 0 10px 34px rgba(0, 0, 0, 0.38);
  --accent-btn: #ea8e5f;
  --accent-btn-ink: #1a1511;
  --focus-ring: #7eb6ff;
  --green: #69c27d;
  --amber: #f0ab4f;
  --red: #f07669;
}

:where(button, input, select, textarea, [tabindex]):focus-visible {
  outline: 2.5px solid var(--focus-ring);
  outline-offset: 2px;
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
    var(--stage-bg-center, #faf8f4) 0%,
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

/* Unified Top HUD Header Row (prevents title / controls collision on narrow viewports) */
.hud-top-bar {
  position: absolute;
  top: calc(16px + env(safe-area-inset-top, 0px));
  left: calc(18px + env(safe-area-inset-left, 0px));
  right: calc(18px + env(safe-area-inset-right, 0px));
  z-index: 14;
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  pointer-events: none;
}

.hud-top-left {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
  max-width: min(320px, 52%);
  pointer-events: none;
}

/* Non-interactive title card MUST NOT block 3D scene drags */
.title-block {
  pointer-events: none;
  width: fit-content;
  max-width: 100%;
  padding: 8px 14px;
  border-radius: 14px;
  background: var(--surface);
  backdrop-filter: blur(16px);
  -webkit-backdrop-filter: blur(16px);
  border: 1px solid var(--border);
  box-shadow: var(--shadow);
}

.title {
  margin: 0;
  font-size: 20px;
  font-weight: 700;
  letter-spacing: -0.02em;
  line-height: 1.2;
}

.subtitle {
  margin: 2px 0 0;
  font-size: 12.5px;
  color: var(--ink-muted);
  font-variant-numeric: tabular-nums;
}

.alerts {
  display: flex;
  flex-direction: column;
  gap: 6px;
  pointer-events: auto;
}

.alert-pill {
  appearance: none;
  border: none;
  text-align: left;
  background: var(--surface-invert);
  color: var(--ink-invert);
  padding: 8px 12px;
  min-block-size: 44px;
  border-radius: 11px;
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
  width: 8px;
  height: 8px;
  border-radius: 99px;
  flex-shrink: 0;
  background: var(--amber);
}

.alert-pill.alert .alert-dot { background: var(--red); }
.alert-pill.info .alert-dot { background: var(--green); }

/* Top Right Status & Weather */
.hud-top-right {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 7px;
  flex-shrink: 0;
  pointer-events: auto;
}

.top-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 8px;
}

.pill-btn {
  appearance: none;
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--ink);
  backdrop-filter: blur(14px);
  -webkit-backdrop-filter: blur(14px);
  border-radius: 999px;
  padding: 8px 14px;
  min-block-size: 44px;
  font-size: 12.5px;
  font-family: inherit;
  font-weight: 550;
  display: inline-flex;
  align-items: center;
  gap: 7px;
  cursor: pointer;
  box-shadow: var(--shadow);
  transition: transform 0.14s ease, background 0.2s ease, border-color 0.2s ease;
  font-variant-numeric: tabular-nums;
}

.pill-btn:hover {
  background: var(--surface-strong);
}

.pill-btn:active {
  transform: scale(0.97);
}

.pill-btn.active {
  border-color: var(--accent-btn);
  color: var(--accent-btn);
}

.live-dot {
  width: 7px;
  height: 7px;
  border-radius: 99px;
  background: var(--green);
  box-shadow: 0 0 0 3px rgba(75, 143, 92, 0.2);
}

.live-dot.stale {
  background: var(--amber);
  box-shadow: 0 0 0 3px rgba(212, 140, 50, 0.24);
}

.weather-line {
  font-size: 12px;
  color: var(--ink-muted);
  font-variant-numeric: tabular-nums;
  padding: 4px 10px;
  border-radius: 999px;
  background: var(--surface);
  border: 1px solid var(--border);
  backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px);
  pointer-events: none;
}

.conflict-banner {
  position: absolute;
  top: calc(74px + env(safe-area-inset-top, 0px));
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

/* Right Glassmorphic Drawer ("此刻在家") */
.drawer {
  position: absolute;
  top: calc(88px + env(safe-area-inset-top, 0px));
  right: calc(18px + env(safe-area-inset-right, 0px));
  bottom: calc(84px + env(safe-area-inset-bottom, 0px));
  width: 324px;
  max-width: calc(100% - 36px);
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
  transform: translateX(18px);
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
  padding: 8px 12px 8px 16px;
  border-bottom: 1px solid var(--border);
  flex-shrink: 0;
}

.drawer-title {
  margin: 0;
  font-size: 14px;
  font-weight: 650;
  display: inline-flex;
  align-items: center;
  gap: 7px;
}

.drawer-badge {
  font-size: 10.5px;
  font-weight: 550;
  color: var(--ink-muted);
  padding: 2px 7px;
  border-radius: 999px;
  border: 1px solid var(--border);
  background: rgba(127, 127, 127, 0.08);
}

.icon-btn {
  appearance: none;
  border: none;
  background: transparent;
  color: var(--ink-muted);
  min-inline-size: 44px;
  min-block-size: 44px;
  border-radius: 10px;
  cursor: pointer;
  font-size: 17px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.icon-btn:hover:not(:disabled) {
  background: var(--border);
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
  padding: 12px 16px 16px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.env-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
}

.env-card {
  padding: 9px 10px;
  border-radius: 11px;
  background: rgba(127, 127, 127, 0.08);
  border: 1px solid var(--border);
}

.env-label {
  font-size: 11px;
  color: var(--ink-muted);
  display: flex;
  align-items: center;
  gap: 5px;
}

.env-val {
  margin-top: 4px;
  font-size: 20px;
  font-weight: 650;
  font-family: ui-monospace, "SF Mono", Menlo, monospace;
  font-variant-numeric: tabular-nums;
  line-height: 1.15;
}

.env-sub {
  margin-top: 3px;
  font-size: 11px;
  color: var(--ink-muted);
}

.temp-compare {
  padding: 9px 11px;
  border-radius: 11px;
  background: rgba(127, 127, 127, 0.06);
  border: 1px solid var(--border);
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.temp-compare-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
  font-size: 11.5px;
  color: var(--ink);
}

.temp-delta {
  font-family: ui-monospace, "SF Mono", Menlo, monospace;
  font-variant-numeric: tabular-nums;
  font-size: 11px;
  color: var(--ink-muted);
}

.temp-bar-track {
  position: relative;
  height: 5px;
  border-radius: 99px;
  background: rgba(127, 127, 127, 0.18);
  overflow: visible;
}

.temp-bar-fill {
  position: absolute;
  top: 0;
  bottom: 0;
  border-radius: 99px;
  background: linear-gradient(90deg, #6da2c9 0%, #d97548 100%);
}

.temp-bar-dot {
  position: absolute;
  top: 50%;
  width: 9px;
  height: 9px;
  border-radius: 99px;
  transform: translate(-50%, -50%);
  border: 1.5px solid var(--surface-strong);
}

.temp-bar-dot.out { background: #6da2c9; }
.temp-bar-dot.in { background: var(--accent); }

.temp-compare-foot {
  display: flex;
  justify-content: space-between;
  font-size: 10.5px;
  font-family: ui-monospace, "SF Mono", Menlo, monospace;
  font-variant-numeric: tabular-nums;
  color: var(--ink-muted);
}

.sec-title {
  margin: 0 0 6px;
  font-size: 11px;
  font-weight: 650;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--ink-muted);
  padding-bottom: 4px;
  border-bottom: 1px solid var(--border);
}

.row-list {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.status-row-wrap {
  display: flex;
  align-items: center;
  gap: 6px;
  border-radius: 10px;
  transition: background 0.15s ease;
}

.status-row-wrap:hover {
  background: rgba(127, 127, 127, 0.09);
}

.status-row-btn {
  appearance: none;
  border: none;
  background: transparent;
  color: inherit;
  font: inherit;
  flex: 1;
  min-width: 0;
  min-block-size: 44px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 6px 8px;
  border-radius: 10px;
  cursor: pointer;
  text-align: left;
}

.status-row-btn:disabled {
  cursor: default;
}

.row-left {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.row-dot {
  width: 7px;
  height: 7px;
  border-radius: 99px;
  background: rgba(127, 127, 127, 0.38);
  flex-shrink: 0;
}

.row-dot.on {
  background: var(--accent);
  box-shadow: 0 0 8px rgba(217, 117, 72, 0.65);
}

.row-dot.green { background: var(--green); }
.row-dot.warn { background: var(--amber); }
.row-dot.alert { background: var(--red); }

.row-name {
  font-size: 13px;
  font-weight: 500;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.row-sub {
  font-size: 11px;
  color: var(--ink-muted);
}

.row-right {
  font-size: 12px;
  color: var(--ink-muted);
  font-family: ui-monospace, "SF Mono", Menlo, monospace;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  display: flex;
  align-items: center;
  gap: 6px;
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
  background: rgba(127, 127, 127, 0.34);
  border: 1px solid var(--border);
  transition: background 0.18s ease, border-color 0.18s ease;
}

.root.mwg-switch-fallback input[type="checkbox"][switch]::after {
  content: "";
  position: absolute;
  top: 2px;
  left: 2px;
  width: 16px;
  height: 16px;
  border-radius: 999px;
  background: #ffffff;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.25);
  transition: transform 0.18s ease;
}

.root.mwg-switch-fallback input[type="checkbox"][switch]:checked {
  background: var(--accent-btn);
  border-color: var(--accent-btn);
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
  background: rgba(127, 127, 127, 0.08);
  color: var(--ink);
  font-size: 12.5px;
  font-family: inherit;
  padding: 8px 12px;
  min-block-size: 44px;
  border-radius: 10px;
  cursor: pointer;
}

.action-chip:hover:not(:disabled) {
  border-color: var(--accent-btn);
  color: var(--accent-btn);
}

.action-chip:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.drawer-links {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  padding-top: 8px;
  border-top: 1px solid var(--border);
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

/* Bottom Floating Frosted Pill Dock */
.dock {
  position: absolute;
  left: 50%;
  bottom: calc(16px + env(safe-area-inset-bottom, 0px));
  transform: translateX(-50%);
  z-index: 15;
  max-width: calc(100% - 28px);
  background: var(--surface);
  backdrop-filter: blur(18px);
  -webkit-backdrop-filter: blur(18px);
  border: 1px solid var(--border);
  border-radius: 16px;
  box-shadow: var(--shadow);
  padding: 4px 8px;
  display: flex;
  align-items: center;
  gap: 6px;
  overflow-x: auto;
  scrollbar-width: none;
}

.dock::-webkit-scrollbar { display: none; }

.dock-group {
  display: flex;
  align-items: center;
  gap: 2px;
  flex-shrink: 0;
}

.dock-sep {
  width: 1px;
  height: 20px;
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
  font-weight: 500;
  padding: 8px 11px;
  min-block-size: 44px;
  min-inline-size: 44px;
  border-radius: 10px;
  cursor: pointer;
  white-space: nowrap;
  position: relative;
  transition: color 0.15s ease, background 0.15s ease;
}

.dock-tab:hover {
  color: var(--ink);
  background: rgba(127, 127, 127, 0.08);
}

.dock-tab.active,
.dock-tab[aria-selected="true"] {
  color: var(--ink);
  font-weight: 650;
}

.dock-tab.active::after,
.dock-tab[aria-selected="true"]::after {
  content: "";
  position: absolute;
  left: 10px;
  right: 10px;
  bottom: 4px;
  height: 2px;
  border-radius: 2px;
  background: var(--ink);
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
  font-size: 12.5px;
  font-family: ui-monospace, "SF Mono", Menlo, monospace;
  font-variant-numeric: tabular-nums;
  min-inline-size: 44px;
  min-block-size: 44px;
  text-align: right;
  cursor: pointer;
  color: var(--ink);
}

.live-clock {
  font-size: 12px;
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
  top: calc(16px + env(safe-area-inset-top, 0px));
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

.ed-block {
  padding: 10px;
  border-radius: 11px;
  border: 1px solid var(--border);
  background: rgba(127, 127, 127, 0.06);
  display: flex;
  flex-direction: column;
  gap: 8px;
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

/* Heyanpo-style Floating Architectural Hover Tooltip */
.arch-tooltip {
  position: absolute;
  top: 0;
  left: 0;
  z-index: 22;
  pointer-events: none;
  max-width: 256px;
  padding: 8px 11px;
  border-radius: 12px;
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
}

.tt-head {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.tt-dot {
  width: 7px;
  height: 7px;
  border-radius: 99px;
  flex-shrink: 0;
  background: rgba(127, 127, 127, 0.45);
}

.tt-dot.on {
  background: var(--accent);
  box-shadow: 0 0 8px rgba(217, 117, 72, 0.65);
}

.tt-dot.green { background: var(--green); }
.tt-dot.warn { background: var(--amber); }
.tt-dot.alert { background: var(--red); }
.tt-dot.accent { background: var(--accent); }

.tt-title {
  font-size: 12.5px;
  font-weight: 600;
  line-height: 1.25;
  color: var(--ink);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.tt-badge {
  margin-left: auto;
  flex-shrink: 0;
  font-size: 10.5px;
  font-weight: 600;
  font-family: ui-monospace, "SF Mono", Menlo, monospace;
  font-variant-numeric: tabular-nums;
  padding: 2px 7px;
  border-radius: 999px;
  background: rgba(127, 127, 127, 0.14);
  color: var(--ink-muted);
}

.tt-badge.on {
  background: rgba(181, 77, 34, 0.16);
  color: var(--accent-btn);
}

.tt-badge.green {
  background: rgba(51, 116, 68, 0.16);
  color: var(--green);
}

.tt-badge.warn {
  background: rgba(168, 100, 14, 0.18);
  color: var(--amber);
}

.tt-badge.alert {
  background: rgba(190, 59, 46, 0.18);
  color: var(--red);
}

.tt-badge.accent {
  background: rgba(181, 77, 34, 0.14);
  color: var(--accent-btn);
}

.tt-note {
  margin-top: 4px;
  font-size: 11.5px;
  line-height: 1.38;
  color: var(--ink-muted);
}

.tt-hint {
  margin-top: 4px;
  padding-top: 4px;
  border-top: 1px solid var(--border);
  font-size: 10.5px;
  color: var(--ink-muted);
  opacity: 0.85;
}

.tt-stem {
  position: absolute;
  left: 50%;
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

.arch-tooltip.below .tt-stem {
  display: none;
}

/* Compact Floating Glass Device / Item Popover (Native Popover API + Fallback) */
.device-popover {
  position: absolute;
  inset: auto;
  top: 0;
  left: 0;
  margin: 0;
  z-index: 24;
  min-width: 210px;
  max-width: 280px;
  max-height: min(320px, calc(100% - 140px));
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 10px 12px;
  border-radius: 14px;
  background: var(--surface-strong);
  backdrop-filter: blur(22px);
  -webkit-backdrop-filter: blur(22px);
  border: 1px solid var(--border);
  box-shadow: 0 12px 36px rgba(20, 17, 14, 0.22);
  color: var(--ink);
  opacity: 0;
  visibility: hidden;
  pointer-events: none;
  transition: opacity 0.16s ease, visibility 0.16s ease;
  will-change: transform, opacity;
}

.device-popover[popover] {
  position: fixed;
  transition-property: opacity, display, overlay;
  transition-duration: 0.16s;
  transition-timing-function: ease-out;
  transition-behavior: allow-discrete;
}

.device-popover:is(:popover-open, .open) {
  opacity: 1;
  visibility: visible;
  pointer-events: auto;
}

.pop-head {
  display: flex;
  align-items: flex-start;
  gap: 8px;
}

.pop-head .tt-dot {
  margin-top: 5px;
}

/* Allow 2-line wrapping so long device names are never truncated */
.pop-title {
  margin: 0;
  font-size: 13.5px;
  font-weight: 650;
  line-height: 1.3;
  flex: 1;
  min-width: 0;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  word-break: break-word;
}

.pop-close {
  appearance: none;
  border: none;
  background: transparent;
  color: var(--ink-muted);
  min-inline-size: 44px;
  min-block-size: 44px;
  margin: -10px -10px -8px 0;
  border-radius: 10px;
  cursor: pointer;
  font-size: 17px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.pop-close:hover {
  background: var(--border);
  color: var(--ink);
}

.pop-meta {
  margin-top: 4px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: 11.5px;
  color: var(--ink-muted);
}

.pop-note {
  margin-top: 6px;
  font-size: 12px;
  line-height: 1.42;
  color: var(--ink-muted);
  word-break: break-word;
}

.pop-actions {
  margin-top: 10px;
  padding-top: 9px;
  border-top: 1px solid var(--border);
  display: flex;
  align-items: center;
  gap: 8px;
}

.pop-btn {
  appearance: none;
  flex: 1;
  border: 1px solid var(--border);
  background: rgba(127, 127, 127, 0.08);
  color: var(--ink);
  border-radius: 10px;
  padding: 8px 12px;
  min-block-size: 44px;
  font-size: 12.5px;
  font-family: inherit;
  font-weight: 600;
  cursor: pointer;
  transition: background 0.14s ease, border-color 0.14s ease, transform 0.1s ease;
}

.pop-btn:hover:not(:disabled) {
  border-color: var(--accent-btn);
  color: var(--accent-btn);
}

.pop-btn:active:not(:disabled) {
  transform: scale(0.97);
}

.pop-btn:disabled {
  opacity: 0.48;
  cursor: not-allowed;
}

.pop-btn.primary {
  background: var(--accent-btn);
  border-color: var(--accent-btn);
  color: var(--accent-btn-ink);
}

.pop-btn.primary:hover:not(:disabled) {
  color: var(--accent-btn-ink);
  filter: brightness(1.06);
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

@media (pointer: coarse) {
  /*
   * Option 1 (zero idle downgrade, maximum gesture smoothness):
   * Keep clean frosted glass at rest on iPad/touch, and bypass backdrop-filter ONLY during
   * active touch gestures / camera tweens (.root.is-interacting) so CoreAnimation never re-blurs
   * the WebGL framebuffer mid-orbit or mid-pinch.
   */
  .title-block,
  .pill-btn,
  .weather-line,
  .dock,
  .drawer,
  .editor-panel,
  .arch-tooltip,
  .device-popover {
    backdrop-filter: blur(10px);
    -webkit-backdrop-filter: blur(10px);
  }
  .root.is-interacting {
    --surface: rgba(255, 253, 249, 0.94);
    --surface-strong: rgba(255, 253, 249, 0.97);
  }
  .root.night.is-interacting {
    --surface: rgba(30, 27, 24, 0.94);
    --surface-strong: rgba(30, 27, 24, 0.97);
  }
  .root.is-interacting .title-block,
  .root.is-interacting .pill-btn,
  .root.is-interacting .weather-line,
  .root.is-interacting .dock,
  .root.is-interacting .drawer,
  .root.is-interacting .editor-panel,
  .root.is-interacting .arch-tooltip,
  .root.is-interacting .device-popover {
    backdrop-filter: none;
    -webkit-backdrop-filter: none;
  }
}

@media (hover: hover) and (pointer: fine) {
  .title-block,
  .pill-btn,
  .weather-line,
  .dock,
  .drawer,
  .editor-panel,
  .arch-tooltip,
  .device-popover {
    backdrop-filter: blur(12px);
    -webkit-backdrop-filter: blur(12px);
  }
}

@media (max-width: 720px) {
  .hud-top-bar {
    top: calc(10px + env(safe-area-inset-top, 0px));
    left: calc(10px + env(safe-area-inset-left, 0px));
    right: calc(10px + env(safe-area-inset-right, 0px));
    gap: 8px;
  }
  .title { font-size: 17px; }
  .subtitle { font-size: 11.5px; }
  .drawer {
    top: calc(64px + env(safe-area-inset-top, 0px));
    right: 10px;
    left: 10px;
    width: auto;
    bottom: calc(74px + env(safe-area-inset-bottom, 0px));
  }
  .editor-panel {
    top: auto;
    left: 10px;
    right: 10px;
    width: auto;
    height: min(56dvh, 430px);
    bottom: calc(10px + env(safe-area-inset-bottom, 0px));
  }
  .editor-panel.collapsed {
    height: auto;
  }
  .dock {
    bottom: calc(10px + env(safe-area-inset-bottom, 0px));
    padding: 4px 6px;
  }
  .time-slider {
    width: 74px;
  }
}

@media (max-height: 460px) {
  .hud-top-bar {
    top: 10px;
    left: 12px;
    right: 12px;
  }
  .title-block {
    padding: 6px 11px;
  }
  .title {
    font-size: 16px;
  }
  .drawer {
    top: 58px;
    bottom: 66px;
  }
  .dock {
    bottom: 8px;
    padding: 3px 6px;
  }
}
`;
