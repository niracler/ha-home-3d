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
  rooms: [
    {
      id: 'lounge',
      name: '客厅',
      object: 'Room_Lounge',
      azimuth: 34,
      polar: 50,
    },
    {
      id: 'sleep',
      name: '卧室',
      object: 'Room_Sleep',
      azimuth: 46,
      polar: 48,
    },
    {
      id: 'study',
      name: '书房',
      object: 'Room_Study',
      azimuth: 24,
      polar: 46,
    },
  ],
  bindings: [
    {
      id: 'desk_lamp',
      object: 'Lamp_Desk',
      entity: 'light.sample_desk_lamp',
      name: '书桌台灯',
      room: 'study',
    },
    {
      id: 'floor_lamp',
      object: 'Lamp_Floor',
      entity: 'light.sample_floor_lamp',
      name: '沙发落地灯',
      room: 'lounge',
    },
    {
      id: 'wall_sconce',
      object: 'Lamp_Wall',
      entity: 'light.sample_wall_sconce',
      name: '西墙氛围壁灯',
      room: 'sleep',
    },
    {
      id: 'ac',
      object: 'AC_Living',
      entity: 'climate.sample_ac',
      name: '客厅空调',
      room: 'study',
    },
    {
      id: 'purifier',
      object: 'Purifier_Corner',
      entity: 'fan.sample_purifier',
      name: '空气净化器',
      room: 'study',
    },
    {
      id: 'workstation',
      object: 'Mon_Screen',
      entity: 'switch.sample_workstation',
      name: '电脑工位插座',
      room: 'study',
      telemetry_entities: ['sensor.sample_workstation_power'],
    },
    {
      id: 'entry_door',
      object: 'Door_Entry',
      entity: 'binary_sensor.sample_entry_door',
      name: '入户门',
      room: 'study',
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
    'weather.sample_studio': {
      entity_id: 'weather.sample_studio',
      state: preset === 'night' ? 'clear-night' : 'sunny',
      attributes: {
        temperature: preset === 'night' ? 19.4 : 24.2,
        temperature_unit: '°C',
        humidity: preset === 'night' ? 58 : 48,
      },
    },
    'person.sample_resident': {
      entity_id: 'person.sample_resident',
      state: 'home',
      attributes: { friendly_name: 'Resident' },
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
    'switch.sample_workstation': {
      entity_id: 'switch.sample_workstation',
      state: 'on',
      attributes: {},
    },
    'sensor.sample_workstation_power': {
      entity_id: 'sensor.sample_workstation_power',
      state: '128',
      attributes: { unit_of_measurement: 'W' },
    },
    'binary_sensor.sample_entry_door': {
      entity_id: 'binary_sensor.sample_entry_door',
      state: 'off',
      attributes: { device_class: 'door' },
    },
  };
}
