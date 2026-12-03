import type { LaneIndex } from './skyDashEngine';

export interface TiltSteeringConfig {
  /** Degrees from calibrated baseline required to enter left/right lane */
  enterThresholdDeg: number;
  /** Degrees from calibrated baseline required to return to center lane (hysteresis) */
  exitThresholdDeg: number;
  /** Low-pass filter smoothing factor (0..1) */
  smoothingAlpha: number;
}

export const DEFAULT_TILT_CONFIG: TiltSteeringConfig = {
  enterThresholdDeg: 12.5,
  exitThresholdDeg: 6.5,
  smoothingAlpha: 0.32,
};

export interface TiltSteeringFilterState {
  calibrated: boolean;
  baselineDeg: number;
  smoothedDeg: number;
  currentLane: LaneIndex;
  /** Normalized -1..+1 visual indicator for HUD tilt bubble */
  normalizedTilt: number;
}

export function createInitialTiltFilterState(): TiltSteeringFilterState {
  return {
    calibrated: false,
    baselineDeg: 0,
    smoothedDeg: 0,
    currentLane: 0,
    normalizedTilt: 0,
  };
}

/**
 * Normalizes raw DeviceOrientation beta/gamma angles into a consistent
 * left(-) / right(+) roll angle in degrees across portrait & landscape
 * orientations for both phones and tablets.
 */
export function extractScreenTiltDegrees(
  beta: number | null | undefined,
  gamma: number | null | undefined,
  screenAngle = 0
): number | null {
  const normalizedAngle = ((Math.round(screenAngle / 90) * 90) % 360 + 360) % 360;

  if (normalizedAngle === 90) {
    // Landscape-left (home button / bottom edge on right)
    if (typeof beta !== 'number' || !Number.isFinite(beta)) return null;
    return clampDeg(beta);
  }
  if (normalizedAngle === 270) {
    // Landscape-right
    if (typeof beta !== 'number' || !Number.isFinite(beta)) return null;
    return clampDeg(-beta);
  }

  // Portrait (0) or Upside-down Portrait (180)
  if (typeof gamma !== 'number' || !Number.isFinite(gamma)) return null;
  return clampDeg(normalizedAngle === 180 ? -gamma : gamma);
}

/**
 * Fallback tilt extraction from DeviceMotion accelerationIncludingGravity (m/s^2)
 * for phones/tablets whose browser exposes accelerometer more reliably than gyroscope.
 */
export function extractAccelTiltDegrees(
  ax: number | null | undefined,
  ay: number | null | undefined,
  screenAngle = 0
): number | null {
  const normalizedAngle = ((Math.round(screenAngle / 90) * 90) % 360 + 360) % 360;
  let lateralG: number | null = null;

  if (normalizedAngle === 90) {
    if (typeof ay === 'number' && Number.isFinite(ay)) lateralG = ay;
  } else if (normalizedAngle === 270) {
    if (typeof ay === 'number' && Number.isFinite(ay)) lateralG = -ay;
  } else {
    if (typeof ax === 'number' && Number.isFinite(ax)) {
      lateralG = normalizedAngle === 180 ? ax : -ax;
    }
  }

  if (lateralG === null) return null;
  const ratio = Math.max(-1, Math.min(1, lateralG / 9.81));
  return clampDeg((Math.asin(ratio) * 180) / Math.PI);
}

function clampDeg(val: number): number {
  return Math.max(-45, Math.min(45, val));
}

/**
 * Converts a relative tilt angle (degrees from baseline) into a target 3-lane index
 * using hysteresis so subtle hand tremors never flicker the hover-jet between lanes.
 */
export function resolveTiltLane(
  deltaDeg: number,
  previousLane: LaneIndex,
  config: TiltSteeringConfig = DEFAULT_TILT_CONFIG
): LaneIndex {
  const { enterThresholdDeg, exitThresholdDeg } = config;

  if (previousLane === -1) {
    if (deltaDeg >= enterThresholdDeg) return 1;
    if (deltaDeg > -exitThresholdDeg) return 0;
    return -1;
  }

  if (previousLane === 1) {
    if (deltaDeg <= -enterThresholdDeg) return -1;
    if (deltaDeg < exitThresholdDeg) return 0;
    return 1;
  }

  // Currently in center lane (0)
  if (deltaDeg <= -enterThresholdDeg) return -1;
  if (deltaDeg >= enterThresholdDeg) return 1;
  return 0;
}

/**
 * Pure update step for the mobile/tablet tilt steering filter.
 * Auto-calibrates on the first valid sensor reading (clamping extreme angles so a
 * player who starts slightly tilted still gets a natural neutral center).
 */
export function updateTiltSteeringFilter(
  state: TiltSteeringFilterState,
  rawTiltDeg: number,
  config: TiltSteeringConfig = DEFAULT_TILT_CONFIG
): TiltSteeringFilterState {
  if (!Number.isFinite(rawTiltDeg)) return state;

  if (!state.calibrated) {
    // Keep neutral baseline within reasonable +/- 14° so a steep start still works
    const safeBaseline = Math.max(-14, Math.min(14, rawTiltDeg));
    const delta = rawTiltDeg - safeBaseline;
    const lane = resolveTiltLane(delta, 0, config);
    return {
      calibrated: true,
      baselineDeg: safeBaseline,
      smoothedDeg: delta,
      currentLane: lane,
      normalizedTilt: Math.max(-1, Math.min(1, delta / 22)),
    };
  }

  const rawDelta = rawTiltDeg - state.baselineDeg;
  const smoothedDeg =
    state.smoothedDeg + (rawDelta - state.smoothedDeg) * config.smoothingAlpha;
  const nextLane = resolveTiltLane(smoothedDeg, state.currentLane, config);

  return {
    calibrated: true,
    baselineDeg: state.baselineDeg,
    smoothedDeg,
    currentLane: nextLane,
    normalizedTilt: Math.max(-1, Math.min(1, smoothedDeg / 22)),
  };
}

/**
 * Detects whether the current device is likely a touch-first phone or tablet
 * where tilt steering should be prominently offered / auto-ready.
 */
export function isTouchMobileOrTablet(): boolean {
  if (typeof window === 'undefined') return false;
  const coarsePointer =
    typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
  const hasTouchPoints =
    typeof navigator !== 'undefined' && (navigator.maxTouchPoints || 0) > 0;
  return coarsePointer || hasTouchPoints;
}
