import '../index.ts';
import { createSampleStudioStates, SAMPLE_STUDIO_DIORAMA } from '../sample/studio.ts';
import type { EntityStateMap } from '../state/entity-state.ts';
import {
  HAKONIWA_CARD_TAG,
  type HakoniwaCardElement,
  type HomeAssistantLike,
} from '../ui/hakoniwa-card.ts';

const mountEl = document.getElementById('card-mount') as HTMLElement;
const devBar = document.getElementById('dev-bar') as HTMLElement;
const devLog = document.getElementById('dev-log') as HTMLElement;
const demoTools = document.getElementById('demo-tools') as HTMLDetailsElement | null;

const params = new URLSearchParams(window.location.search);
const shotParam = params.get('shot');
if (params.get('clean') === '1') {
  document.body.classList.add('clean-shot');
}
const initialPreset: 'day' | 'golden' | 'night' =
  shotParam === 'night' || shotParam === 'inspector-light'
    ? 'night'
    : shotParam === 'golden'
      ? 'golden'
      : 'day';
if (initialPreset === 'night') {
  document.body.classList.add('ha-dark');
}

function syncTimeButtons(preset: 'day' | 'golden' | 'night'): void {
  for (const tBtn of devBar.querySelectorAll<HTMLButtonElement>('[data-time]')) {
    const active = tBtn.dataset.time === preset;
    tBtn.classList.toggle('active', active);
    tBtn.setAttribute('aria-pressed', String(active));
  }
}
syncTimeButtons(initialPreset);

let states: EntityStateMap = createSampleStudioStates(initialPreset);
if (shotParam === 'day-door') {
  states = {
    ...states,
    'binary_sensor.sample_entry_door': {
      ...states['binary_sensor.sample_entry_door']!,
      state: 'on',
    },
  };
}

const card = document.createElement(HAKONIWA_CARD_TAG) as HakoniwaCardElement;
mountEl.appendChild(card);

const isMobileShot = shotParam === 'mobile';
const cardHeight = isMobileShot ? '640px' : '680px';

const demoModelUrl = SAMPLE_STUDIO_DIORAMA.model.startsWith('/')
  ? `${import.meta.env.BASE_URL}${SAMPLE_STUDIO_DIORAMA.model.slice(1)}`
  : SAMPLE_STUDIO_DIORAMA.model;

const validCardConfig = {
  type: `custom:${HAKONIWA_CARD_TAG}`,
  title: '箱庭示例工作室',
  subtitle: '23.8 ㎡ · 西窗采光',
  height: cardHeight,
  default_mode: shotParam === '2d' ? '2d' : '3d',
  theme_mode: 'auto',
  journal: {
    label: '箱庭手账',
    title: '箱庭手账',
    preface: {
      label: '扉页',
      title: '关于 Hakoniwa',
      note: '把真实居家空间做成可交互的 3D/2D 微缩箱庭，创意原点与界面质感致谢 pseudoyu 及其作品 heyanpo。',
      links: [
        { label: 'heyanpo', url: 'https://heyanpo.com' },
        { label: 'pseudoyu 的小屋', url: 'https://www.pseudoyu.com/house' },
        { label: 'GitHub 仓库', url: 'https://github.com/niracler/hakoniwa' },
      ],
    },
    entries: [
      {
        date: '示例',
        title: '试试点击房间里的物件',
        note: '单击灯具、空调、空净或书桌家具即可直接互动；右上角抽屉可总览全屋设备与收藏。',
        target: 'sample_sofa',
        action_label: '去看沙发',
      },
    ],
  },
  diorama: {
    ...SAMPLE_STUDIO_DIORAMA,
    model: demoModelUrl,
  },
};

function createMockHass(): HomeAssistantLike {
  return {
    states,
    async callService(domain, service, serviceData) {
      const entityId = typeof serviceData?.entity_id === 'string' ? serviceData.entity_id : null;
      devLog.textContent = `callService: ${domain}.${service}${entityId ? ` (${entityId})` : ''}`;
      if (!entityId) return;
      const prev = states[entityId];
      if (!prev) return;
      let nextState = prev.state;
      const nextAttrs = { ...prev.attributes };
      if (service === 'turn_on') {
        nextState = domain === 'climate' ? 'cool' : 'on';
        if (typeof serviceData?.brightness_pct === 'number') {
          nextAttrs.brightness = Math.round((serviceData.brightness_pct / 100) * 255);
        }
        if (typeof serviceData?.color_temp_kelvin === 'number') {
          nextAttrs.color_temp_kelvin = serviceData.color_temp_kelvin;
          delete nextAttrs.rgb_color;
        }
        if (Array.isArray(serviceData?.rgb_color)) {
          nextAttrs.rgb_color = serviceData.rgb_color;
        }
      } else if (service === 'turn_off') {
        nextState = 'off';
      } else if (service === 'set_temperature' && typeof serviceData?.temperature === 'number') {
        nextAttrs.temperature = serviceData.temperature;
      } else if (service === 'set_hvac_mode' && typeof serviceData?.hvac_mode === 'string') {
        nextState = serviceData.hvac_mode;
        nextAttrs.hvac_action =
          nextState === 'heat'
            ? 'heating'
            : nextState === 'dry'
              ? 'drying'
              : nextState === 'fan_only'
                ? 'fan'
                : nextState === 'off'
                  ? 'off'
                  : 'cooling';
      } else if (service === 'set_fan_mode' && typeof serviceData?.fan_mode === 'string') {
        nextAttrs.fan_mode = serviceData.fan_mode;
      } else if (service === 'set_percentage' && typeof serviceData?.percentage === 'number') {
        nextState = serviceData.percentage > 0 ? 'on' : 'off';
        nextAttrs.percentage = serviceData.percentage;
      } else if (service === 'set_preset_mode' && typeof serviceData?.preset_mode === 'string') {
        nextState = 'on';
        nextAttrs.preset_mode = serviceData.preset_mode;
      }
      states = {
        ...states,
        [entityId]: { ...prev, state: nextState, attributes: nextAttrs },
      };
      card.hass = createMockHass();
    },
  };
}

card.addEventListener('hass-more-info', (ev: Event) => {
  const detail = (ev as CustomEvent<{ entityId?: string }>).detail;
  devLog.textContent = `hass-more-info → ${detail?.entityId ?? 'unknown'}`;
});

card.addEventListener('hakoniwa-ready', () => {
  if (shotParam === 'hover') {
    card.setHoveredBinding('floor_lamp');
  } else if (shotParam === 'drawer') {
    card.setDrawerOpen(true);
  } else if (shotParam === 'confirm') {
    card.triggerBindingAction('workstation');
  } else if (shotParam === 'mobile') {
    card.showMarkers = true;
  } else if (shotParam === 'room-study') {
    card.focusRoom('study', false);
  } else if (shotParam === 'room-sleep') {
    card.focusRoom('sleep', false);
  } else if (shotParam === 'room-lounge') {
    card.focusRoom('lounge', false);
  } else if (shotParam === 'inspector-light') {
    card.focusObject('desk_lamp', false);
    card.inspectTarget({ kind: 'binding', id: 'desk_lamp' });
  } else if (shotParam === 'inspector-climate') {
    card.inspectTarget({ kind: 'binding', id: 'ac' });
  } else if (shotParam === 'exhibit') {
    card.setHoveredTarget('sample_sofa');
  } else if (shotParam === 'exhibit-bed') {
    card.triggerExhibit('sample_bed');
    card.triggerExhibit('sample_bed');
  }
  document.body.dataset.hakoniwaReady = 'true';
  window.__hakoniwaReady = true;
});

if (shotParam === 'error') {
  card.setConfig({
    type: `custom:${HAKONIWA_CARD_TAG}`,
    height: cardHeight,
    diorama: {
      model: '',
      bindings: [{ id: 'bad', object: 'Lamp_Floor', entity: 'not_an_entity', name: '错误示例' }],
    },
  });
  document.body.dataset.hakoniwaReady = 'true';
  window.__hakoniwaReady = true;
} else {
  if (isMobileShot) {
    card.showMarkers = true;
  }
  card.setConfig(validCardConfig);
  card.hass = createMockHass();
}

let errorMode = shotParam === 'error';

if (demoTools) {
  document.addEventListener('click', (ev) => {
    if (demoTools.open && !demoTools.contains(ev.target as Node)) {
      demoTools.open = false;
    }
  });
  document.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape' && demoTools.open) {
      demoTools.open = false;
      demoTools.querySelector('summary')?.focus();
    }
  });
}

devBar.addEventListener('click', (ev) => {
  const btn = (ev.target as HTMLElement).closest('button');
  if (!btn) return;

  if (btn.dataset.time === 'day' || btn.dataset.time === 'golden' || btn.dataset.time === 'night') {
    const preset = btn.dataset.time;
    const doorOpen = states['binary_sensor.sample_entry_door']?.state === 'on';
    const next = createSampleStudioStates(preset);
    states = {
      ...next,
      'binary_sensor.sample_entry_door': {
        ...next['binary_sensor.sample_entry_door']!,
        state: doorOpen ? 'on' : 'off',
      },
    };
    document.body.classList.toggle('ha-dark', preset === 'night');
    card.hass = createMockHass();
    syncTimeButtons(preset);
  } else if (btn.hasAttribute('data-toggle-door')) {
    const prev = states['binary_sensor.sample_entry_door']!;
    const open = prev.state !== 'on';
    states = {
      ...states,
      'binary_sensor.sample_entry_door': { ...prev, state: open ? 'on' : 'off' },
    };
    card.hass = createMockHass();
  } else if (btn.hasAttribute('data-toggle-markers')) {
    card.showMarkers = !card.showMarkers;
    btn.classList.toggle('active', card.showMarkers);
    btn.setAttribute('aria-pressed', String(card.showMarkers));
  } else if (btn.hasAttribute('data-open-confirm')) {
    card.triggerBindingAction('workstation');
  } else if (btn.hasAttribute('data-simulate-error')) {
    errorMode = !errorMode;
    btn.classList.toggle('active', errorMode);
    btn.setAttribute('aria-pressed', String(errorMode));
    if (errorMode) {
      card.setConfig({
        type: `custom:${HAKONIWA_CARD_TAG}`,
        height: cardHeight,
        diorama: {
          model: '',
          bindings: [{ id: 'bad', object: 'Lamp_Floor', entity: 'not_an_entity', name: '错误示例' }],
        },
      });
    } else {
      card.setConfig(validCardConfig);
      card.hass = createMockHass();
    }
  }
});

declare global {
  interface Window {
    __hakoniwaReady?: boolean;
  }
}
