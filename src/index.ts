/**
 * Public entry for the Hakoniwa Home Assistant card bundle.
 */
export const CARD_TAG = 'hakoniwa-card';

export {
  deviceBindingSchema,
  dioramaConfigSchema,
  entityIdSchema,
  environmentSchema,
  hakoniwaCardConfigSchema,
  parseCardConfig,
  parseDioramaConfig,
  serviceNameSchema,
  tapActionSchema,
  type DeviceBindingConfig,
  type DeviceBindingConfigInput,
  type DioramaConfig,
  type DioramaConfigInput,
  type EnvironmentConfig,
  type HakoniwaCardConfig,
  type HakoniwaCardConfigInput,
  type TapAction,
} from './schema/diorama.ts';

export {
  describeBindingState,
  getEntityAvailability,
  getEntityDomain,
  isEntityAvailable,
  isTemperatureUnit,
  normalizeTemperatureToCelsius,
  parseNumericValue,
  parseTelemetryReadings,
  requiresControlConfirmation,
  resolveBindingAction,
  type BindingAction,
  type BindingState,
  type CoverState,
  type EntityAvailability,
  type EntityStateMap,
  type EntityStateSnapshot,
  type HumidifierAction,
  type HvacVisualAction,
  type MediaPlaybackState,
  type TelemetryReading,
  type TemperatureValue,
  type VacuumState,
} from './state/entity-state.ts';
