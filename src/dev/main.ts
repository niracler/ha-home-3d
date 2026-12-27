import '../index';
import type { HassEntity, Home3DCardConfig, HomeAssistant } from '../types';
import { DEMO_CONFIG } from '../demo-layout';
import type { Home3DCard } from '../index';

const localModules = import.meta.glob<{
  PERSONAL_HOME_CONFIG: Home3DCardConfig;
  PERSONAL_MOCK_STATES: Record<string, HassEntity>;
}>('./personal.local.ts', { eager: true });

const localMod = Object.values(localModules)[0];

const config: Home3DCardConfig = localMod?.PERSONAL_HOME_CONFIG ?? DEMO_CONFIG;

const defaultMockStates: Record<string, HassEntity> = {
  'person.demo': { entity_id: 'person.demo', state: 'home', attributes: {} },
  'sun.sun': { entity_id: 'sun.sun', state: 'above_horizon', attributes: {} },
  'weather.demo_home': { entity_id: 'weather.demo_home', state: 'cloudy', attributes: { temperature: 19 } },
  'sensor.demo_living_temp': { entity_id: 'sensor.demo_living_temp', state: '22.5', attributes: { unit_of_measurement: '°C' } },
  'sensor.demo_living_humidity': { entity_id: 'sensor.demo_living_humidity', state: '52', attributes: { unit_of_measurement: '%' } },
  'sensor.demo_bedroom_temp': { entity_id: 'sensor.demo_bedroom_temp', state: '21.8', attributes: { unit_of_measurement: '°C' } },
  'sensor.demo_bedroom_humidity': { entity_id: 'sensor.demo_bedroom_humidity', state: '55', attributes: { unit_of_measurement: '%' } },
  'light.demo_bedside_lamp': { entity_id: 'light.demo_bedside_lamp', state: 'on', attributes: { brightness: 220 } },
  'light.demo_desk_lamp': { entity_id: 'light.demo_desk_lamp', state: 'on', attributes: { brightness: 200 } },
  'switch.demo_pc': { entity_id: 'switch.demo_pc', state: 'on', attributes: {} },
  'media_player.demo_tv': { entity_id: 'media_player.demo_tv', state: 'playing', attributes: {} },
  'climate.demo_bedroom_ac': { entity_id: 'climate.demo_bedroom_ac', state: 'cool', attributes: { temperature: 25 } },
  'fan.demo_purifier': { entity_id: 'fan.demo_purifier', state: 'on', attributes: { percentage: 50 } },
  'binary_sensor.demo_front_door': { entity_id: 'binary_sensor.demo_front_door', state: 'off', attributes: {} },
};

const states: Record<string, HassEntity> = {
  ...(localMod?.PERSONAL_MOCK_STATES ?? defaultMockStates),
};

const app = document.getElementById('app')!;
const card = document.createElement('home-3d-card') as Home3DCard;

const mockHass: HomeAssistant = {
  states,
  async callService(domain, service, data, target) {
    const eid = typeof target?.entity_id === 'string' ? target.entity_id : undefined;
    if (eid && states[eid]) {
      const cur = states[eid];
      let nextState: string | null = null;
      let nextAttrs = { ...cur.attributes };
      if (service === 'toggle') {
        nextState = cur.state === 'on' ? 'off' : 'on';
      } else if (service === 'turn_on') {
        nextState = domain === 'climate' ? 'cool' : 'on';
      } else if (service === 'turn_off') {
        nextState = 'off';
        if (domain === 'climate') nextAttrs.hvac_action = 'off';
      } else if (service === 'set_hvac_mode' && typeof data?.hvac_mode === 'string') {
        nextState = data.hvac_mode;
        nextAttrs.hvac_action = data.hvac_mode === 'off' ? 'off' : 'cooling';
      } else if (service === 'start' && domain === 'vacuum') {
        nextState = 'cleaning';
      } else if (service === 'return_to_base' && domain === 'vacuum') {
        nextState = 'docked';
      }
      if (nextState !== null) {
        states[eid] = { ...cur, state: nextState, attributes: nextAttrs };
        card.hass = { ...mockHass, states: { ...states } };
      }
    }
    console.log('[mock hass.callService]', domain, service, target);
  },
};

card.addEventListener('hass-more-info', (ev: Event) => {
  const detail = (ev as CustomEvent<{ entityId: string }>).detail;
  console.log('[mock more-info]', detail.entityId);
});

card.setConfig(config);
card.hass = mockHass;
app.appendChild(card);
