import { parseDioramaConfig, type DioramaConfig } from '../schema/diorama.ts';
import type { EntityStateMap } from '../state/entity-state.ts';

/**
 * Public Sample Diorama backed by Blender-generated `public/sample/studio.glb`
 * (assembled with CC0 1.0 Poly Haven furniture models and PBR textures).
 */
export const SAMPLE_STUDIO_DIORAMA: DioramaConfig = parseDioramaConfig({
  model: '/sample/studio.glb',
  north_angle: 0,
  environment: {
    sun_entity: 'sun.sun',
    weather_entity: 'weather.sample_studio',
    person_entity: 'person.sample_resident',
  },
  bindings: [
    {
      id: 'desk_lamp',
      object: 'Lamp_Desk',
      entity: 'light.sample_desk_lamp',
      name: '书桌台灯',
    },
    {
      id: 'floor_lamp',
      object: 'Lamp_Floor',
      entity: 'light.sample_floor_lamp',
      name: '沙发落地灯',
    },
    {
      id: 'wall_sconce',
      object: 'Lamp_Wall',
      entity: 'light.sample_wall_sconce',
      name: '西墙氛围壁灯',
    },
    {
      id: 'ac',
      object: 'AC_Living',
      entity: 'climate.sample_ac',
      name: '客厅空调',
    },
    {
      id: 'purifier',
      object: 'Purifier_Corner',
      entity: 'fan.sample_purifier',
      name: '空气净化器',
    },
    {
      id: 'entry_door',
      object: 'Door_Entry',
      entity: 'binary_sensor.sample_entry_door',
      name: '入户门',
    },
  ],
});

export function createSampleStudioStates(preset: 'day' | 'golden' | 'night' = 'day'): EntityStateMap {
  const lightsOn = preset !== 'day';
  // Daylight angled from West-North-West (azimuth 285°, elevation 34°) shines directly through the West mullioned window.
  const sunAttrs =
    preset === 'day'
      ? { elevation: 34, azimuth: 285 }
      : preset === 'golden'
        ? { elevation: 10, azimuth: 268 }
        : { elevation: -24, azimuth: 215 };

  return {
    'sun.sun': {
      entity_id: 'sun.sun',
      state: preset === 'night' ? 'below_horizon' : 'above_horizon',
      attributes: sunAttrs,
    },
    'light.sample_desk_lamp': {
      entity_id: 'light.sample_desk_lamp',
      state: lightsOn ? 'on' : 'off',
      attributes: { brightness: 235, color_temp_kelvin: 2900 },
    },
    'light.sample_floor_lamp': {
      entity_id: 'light.sample_floor_lamp',
      state: lightsOn ? 'on' : 'off',
      attributes: { brightness: 245, color_temp_kelvin: 2700 },
    },
    'light.sample_wall_sconce': {
      entity_id: 'light.sample_wall_sconce',
      state: lightsOn ? 'on' : 'off',
      attributes: { brightness: 220, color_temp_kelvin: 2800 },
    },
    'climate.sample_ac': {
      entity_id: 'climate.sample_ac',
      state: 'cool',
      attributes: { hvac_action: 'cooling', temperature: 25, current_temperature: 26.2, temperature_unit: '°C' },
    },
    'fan.sample_purifier': {
      entity_id: 'fan.sample_purifier',
      state: 'on',
      attributes: { percentage: 60 },
    },
    'binary_sensor.sample_entry_door': {
      entity_id: 'binary_sensor.sample_entry_door',
      state: 'off',
      attributes: { device_class: 'door' },
    },
  };
}
