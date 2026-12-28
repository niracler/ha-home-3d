import { createSampleStudioStates, SAMPLE_STUDIO_DIORAMA } from '../sample/studio.ts';
import { HakoniwaSceneEngine } from '../scene/engine.ts';
import { resolveBindingAction, type EntityStateMap } from '../state/entity-state.ts';

const stage = document.getElementById('stage') as HTMLElement;
const statusEl = document.getElementById('status') as HTMLElement;
const controlsEl = document.getElementById('controls') as HTMLElement;

const params = new URLSearchParams(window.location.search);
const shotParam = params.get('shot');
if (params.get('clean') === '1') {
  document.body.classList.add('clean-shot');
}

let states: EntityStateMap = createSampleStudioStates(
  shotParam === 'night' ? 'night' : shotParam === 'golden' ? 'golden' : 'day',
);
if (shotParam === 'day-door') {
  states = {
    ...states,
    'binary_sensor.sample_entry_door': {
      ...states['binary_sensor.sample_entry_door']!,
      state: 'on',
    },
  };
}

let currentMode: '3d' | '2d' = shotParam === '2d' ? '2d' : '3d';

const engine = new HakoniwaSceneEngine(stage, {
  initialMode: currentMode,
  themeMode: 'auto',
  callbacks: {
    onLoaded(info) {
      if (shotParam === 'back') {
        engine.setOrbitPose(-142, 52, 3.15, false);
      } else if (shotParam === 'overview') {
        engine.setOrbitPose(36, 20, 3.25, false);
      }
      statusEl.textContent = `已加载 ${info.modelUrl} · 外墙剖切 ${info.cutawayWallIds.length} 面 · 绑定设备 ${info.boundNodeIds.length} 个`;
      document.body.dataset.hakoniwaReady = 'true';
      window.__hakoniwaReady = true;
    },
    onHoverBinding(bindingId) {
      if (!bindingId) return;
      const binding = SAMPLE_STUDIO_DIORAMA.bindings.find((b) => b.id === bindingId);
      if (binding) {
        statusEl.textContent = `悬停：${binding.name}（${binding.entity}）`;
      }
    },
    onSelectBinding(bindingId) {
      const binding = SAMPLE_STUDIO_DIORAMA.bindings.find((b) => b.id === bindingId);
      if (!binding) return;
      const action = resolveBindingAction(binding, states);
      if (action.kind === 'call-service' && (action.intent === 'turn_on' || action.intent === 'turn_off')) {
        const nextState = action.intent === 'turn_on' ? 'on' : 'off';
        const prev = states[binding.entity];
        if (prev) {
          states = {
            ...states,
            [binding.entity]: { ...prev, state: nextState },
          };
          engine.updateStates(states);
          statusEl.textContent = `执行 ${action.domain}.${action.service} → ${binding.name}：${nextState}`;
        }
      } else {
        statusEl.textContent = `点击：${binding.name}（动作：${action.kind}）`;
      }
    },
  },
});

function setTimePreset(preset: 'day' | 'golden' | 'night'): void {
  const doorOpen = states['binary_sensor.sample_entry_door']?.state === 'on';
  const next = createSampleStudioStates(preset);
  states = {
    ...next,
    'binary_sensor.sample_entry_door': {
      ...next['binary_sensor.sample_entry_door']!,
      state: doorOpen ? 'on' : 'off',
    },
  };
  engine.updateStates(states);
  for (const btn of controlsEl.querySelectorAll<HTMLButtonElement>('[data-time]')) {
    btn.classList.toggle('active', btn.dataset.time === preset);
  }
}

function syncModeButtons(mode: '3d' | '2d'): void {
  currentMode = mode;
  for (const btn of controlsEl.querySelectorAll<HTMLButtonElement>('[data-mode]')) {
    btn.classList.toggle('active', btn.dataset.mode === mode);
  }
}

function setMode(mode: '3d' | '2d', animate = true): void {
  syncModeButtons(mode);
  engine.setViewMode(mode, animate);
}

function toggleDoor(forceOpen?: boolean): void {
  const prev = states['binary_sensor.sample_entry_door']!;
  const open = forceOpen ?? prev.state !== 'on';
  states = {
    ...states,
    'binary_sensor.sample_entry_door': { ...prev, state: open ? 'on' : 'off' },
  };
  engine.updateStates(states);
  statusEl.textContent = `入户门：${open ? '已打开' : '已关闭'}`;
}

controlsEl.addEventListener('click', (ev) => {
  const btn = (ev.target as HTMLElement).closest('button');
  if (!btn) return;
  if (btn.dataset.mode === '3d' || btn.dataset.mode === '2d') {
    setMode(btn.dataset.mode);
  } else if (btn.dataset.time === 'day' || btn.dataset.time === 'golden' || btn.dataset.time === 'night') {
    setTimePreset(btn.dataset.time);
  } else if (btn.dataset.pose === 'front') {
    syncModeButtons('3d');
    engine.setOrbitPose(36, 52, 3.15, true);
  } else if (btn.dataset.pose === 'back') {
    syncModeButtons('3d');
    engine.setOrbitPose(-142, 52, 3.15, true);
  } else if (btn.dataset.pose === 'overview') {
    syncModeButtons('3d');
    engine.setOrbitPose(36, 20, 3.25, true);
  } else if (btn.hasAttribute('data-toggle-door')) {
    toggleDoor();
  }
});

declare global {
  interface Window {
    __hakoniwaReady?: boolean;
  }
}

void engine.loadDiorama(SAMPLE_STUDIO_DIORAMA, states);
