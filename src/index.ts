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

export {
  DEFAULT_CUTAWAY_HEIGHT,
  computeOrthoHalfHeight,
  computePerspectiveFitDistance,
  evaluateCutawayStates,
  inferWallOutwardNormal,
  stepWallOpenness,
  type CutawayWallDescriptor,
  type ViewportMode,
} from './scene/cutaway-math.ts';

export {
  computeSunLighting,
  extractSunPosition,
  kelvinToHex,
  solarToWorldDirection,
  type DaylightPhase,
  type SunLightingPlan,
  type SunOverride,
} from './scene/lighting.ts';

export {
  HakoniwaSceneEngine,
  type LoadedDioramaInfo,
  type SceneEngineCallbacks,
  type SceneEngineOptions,
} from './scene/engine.ts';
