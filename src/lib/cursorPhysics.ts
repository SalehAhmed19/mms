export type CursorTheme = 'buddy' | 'ribbon' | 'rocket';
export type CursorTargetRole = 'default' | 'pointer' | 'text';
export type ParticleShape = 'star4' | 'star5' | 'dot' | 'diamond' | 'confetti' | 'ring';

export interface CursorParticle {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  secondaryColor: string;
  shape: ParticleShape;
  rotation: number;
  vRot: number;
  tiltPhase: number;
  vTilt: number;
  life: number;
  maxLife: number;
  gravity: number;
  drag: number;
}

export interface ShockwaveRing {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  color: string;
  lineWidth: number;
  life: number;
  maxLife: number;
}

export interface RibbonPoint {
  x: number;
  y: number;
  age: number;
  maxAge: number;
  hue: number;
}

export interface CompanionState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  eyeX: number;
  eyeY: number;
  bobOffset: number;
  scaleX: number;
  scaleY: number;
}

export interface PointerKinematics {
  tiltX: number;
  tiltY: number;
  bankZ: number;
  flightAngle: number;
  speed: number;
}

export interface ElementClassificationInput {
  tagName: string;
  role?: string | null;
  type?: string | null;
  isContentEditable?: boolean;
  hasClickAttr?: boolean;
  hasPointerClass?: boolean;
  computedCursor?: string | null;
}

export const CURSOR_THEME_STORAGE_KEY = 'mentorium_playful_cursor_theme_v1';
export const CURSOR_ENABLED_STORAGE_KEY = 'mentorium_playful_cursor_enabled_v1';

export const MAX_PARTICLES = 110;
export const MAX_SHOCKWAVES = 14;
export const MAX_RIBBON_POINTS = 26;

export const JOYFUL_PALETTE: Record<CursorTheme, readonly string[]> = {
  buddy: ['#FF5A36', '#6366F1', '#10B981', '#F59E0B', '#EC4899', '#06B6D4'],
  ribbon: ['#FF5A36', '#F59E0B', '#10B981', '#06B6D4', '#6366F1', '#EC4899'],
  rocket: ['#FF5A36', '#F97316', '#FACC15', '#38BDF8', '#8B5CF6', '#10B981'],
};

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function isValidCursorTheme(value: unknown): value is CursorTheme {
  return value === 'buddy' || value === 'ribbon' || value === 'rocket';
}

const TEXT_INPUT_TYPES = new Set([
  'text',
  'search',
  'email',
  'password',
  'url',
  'tel',
  'number',
  'date',
  'month',
  'time',
  'datetime-local',
]);

const INTERACTIVE_TAGS = new Set(['A', 'BUTTON', 'SELECT', 'SUMMARY', 'LABEL', 'OPTION']);
const INTERACTIVE_ROLES = new Set([
  'button',
  'link',
  'tab',
  'menuitem',
  'switch',
  'checkbox',
  'radio',
  'option',
  'combobox',
]);

export function classifyElementRole(input: ElementClassificationInput): CursorTargetRole {
  const tag = (input.tagName || '').toUpperCase();
  const role = (input.role || '').toLowerCase();
  const type = (input.type || 'text').toLowerCase();
  const computed = (input.computedCursor || '').toLowerCase();

  if (input.isContentEditable || tag === 'TEXTAREA') {
    return 'text';
  }
  if (tag === 'INPUT') {
    if (TEXT_INPUT_TYPES.has(type)) {
      return 'text';
    }
    return 'pointer';
  }
  if (
    INTERACTIVE_TAGS.has(tag) ||
    INTERACTIVE_ROLES.has(role) ||
    input.hasClickAttr ||
    input.hasPointerClass ||
    computed === 'pointer'
  ) {
    return 'pointer';
  }
  if (computed === 'text') {
    return 'text';
  }
  return 'default';
}

export function computePointerKinematics(
  vx: number,
  vy: number,
  prevFlightAngle: number,
  dtSec: number
): PointerKinematics {
  const safeDt = clamp(dtSec, 0.001, 0.05);
  const speed = Math.hypot(vx, vy);

  // Subtle 3D perspective banking that feels tactile without losing tip precision
  const tiltY = clamp(vx * 0.65, -24, 24);
  const tiltX = clamp(-vy * 0.55, -22, 22);
  const bankZ = clamp(vx * 0.42, -16, 16);

  let flightAngle = prevFlightAngle;
  if (speed > 2.2) {
    // Rocket nose points up-left at -135deg at rest; +135deg aligns nose directly along velocity
    const targetDeg = (Math.atan2(vy, vx) * 180) / Math.PI + 135;
    const delta = ((targetDeg - prevFlightAngle + 540) % 360) - 180;
    const blend = 1 - Math.exp(-14 * safeDt);
    flightAngle = prevFlightAngle + delta * blend;
  } else {
    // Gently settle toward a jaunty upward-left rest angle (0deg)
    const delta = ((0 - prevFlightAngle + 540) % 360) - 180;
    const blend = 1 - Math.exp(-3.5 * safeDt);
    flightAngle = prevFlightAngle + delta * blend;
  }

  return {
    tiltX,
    tiltY,
    bankZ,
    flightAngle,
    speed,
  };
}

export function stepCompanion(
  state: CompanionState,
  targetX: number,
  targetY: number,
  role: CursorTargetRole,
  idleSeconds: number,
  timeSeconds: number,
  dtSec: number
): CompanionState {
  const dt = clamp(dtSec, 0.001, 0.05);

  // Offset the playful 3D companion cleanly beside/below the pointer tip so it never overlaps the arrow tail or text
  const offsetX = role === 'text' ? 34 : role === 'pointer' ? 36 : 34;
  const offsetY = role === 'text' ? -20 : role === 'pointer' ? 32 : 32;

  const anchorX = targetX + offsetX;
  const anchorY = targetY + offsetY;

  const stiffness = role === 'pointer' ? 190 : 145;
  const damping = 16;

  const ax = (anchorX - state.x) * stiffness - state.vx * damping;
  const ay = (anchorY - state.y) * stiffness - state.vy * damping;

  const vx = state.vx + ax * dt;
  const vy = state.vy + ay * dt;
  const x = state.x + vx * dt;
  const y = state.y + vy * dt;

  // Companion pupils look toward the pointer tip or direction of travel
  const lookDx = targetX - x;
  const lookDy = targetY - y;
  const lookDist = Math.hypot(lookDx, lookDy) || 1;
  const eyeX = clamp((lookDx / lookDist) * 2.4 + vx * 0.004, -2.8, 2.8);
  const eyeY = clamp((lookDy / lookDist) * 2.2 + vy * 0.004, -2.5, 2.5);

  // Gentle idle floating wave when resting
  const idleFactor = clamp((idleSeconds - 0.8) / 1.2, 0, 1);
  const bobOffset = Math.sin(timeSeconds * 3.6) * (2.2 + idleFactor * 3.2);

  // Subtle velocity squash & stretch
  const speed = Math.hypot(vx, vy);
  const stretch = clamp(speed / 1900, 0, 0.16);
  const targetScaleX = 1 + stretch;
  const targetScaleY = 1 - stretch * 0.65;
  const scaleBlend = 1 - Math.exp(-16 * dt);

  return {
    x,
    y,
    vx,
    vy,
    eyeX,
    eyeY,
    bobOffset,
    scaleX: state.scaleX + (targetScaleX - state.scaleX) * scaleBlend,
    scaleY: state.scaleY + (targetScaleY - state.scaleY) * scaleBlend,
  };
}

let nextParticleId = 1;

export function createTrailParticle(
  x: number,
  y: number,
  vx: number,
  vy: number,
  theme: CursorTheme,
  rng: () => number = Math.random
): CursorParticle {
  const palette = JOYFUL_PALETTE[theme];
  const color = palette[Math.floor(rng() * palette.length) % palette.length];
  const secondaryColor = palette[(Math.floor(rng() * palette.length) + 2) % palette.length];

  const shapes: ParticleShape[] =
    theme === 'rocket'
      ? ['dot', 'star4', 'dot', 'diamond']
      : theme === 'ribbon'
        ? ['star4', 'star5', 'diamond', 'dot']
        : ['star4', 'dot', 'star5', 'diamond'];
  const shape = shapes[Math.floor(rng() * shapes.length) % shapes.length];

  const spreadAngle = rng() * Math.PI * 2;
  const spreadSpeed = 16 + rng() * 44;

  return {
    id: nextParticleId++,
    x: x + (rng() - 0.5) * 8,
    y: y + (rng() - 0.5) * 8,
    vx: Math.cos(spreadAngle) * spreadSpeed - vx * 1.1,
    vy: Math.sin(spreadAngle) * spreadSpeed - vy * 1.1,
    size: theme === 'rocket' ? 4 + rng() * 5.5 : 3.5 + rng() * 5,
    color,
    secondaryColor,
    shape,
    rotation: rng() * Math.PI * 2,
    vRot: (rng() - 0.5) * 7,
    tiltPhase: rng() * Math.PI * 2,
    vTilt: 4 + rng() * 7,
    life: 0,
    maxLife: 0.48 + rng() * 0.34,
    gravity: theme === 'rocket' ? 28 : 55,
    drag: 0.94,
  };
}

export function createClickBurstParticles(
  x: number,
  y: number,
  theme: CursorTheme,
  count = 14,
  rng: () => number = Math.random
): { particles: CursorParticle[]; shockwaves: ShockwaveRing[] } {
  const palette = JOYFUL_PALETTE[theme];
  const particles: CursorParticle[] = [];
  const shapes: ParticleShape[] = ['star5', 'confetti', 'star4', 'diamond', 'dot', 'confetti'];

  for (let i = 0; i < count; i++) {
    const baseAngle = (Math.PI * 2 * i) / count;
    const angle = baseAngle + (rng() - 0.5) * 0.35;
    const speed = 115 + rng() * 175;
    const color = palette[i % palette.length];
    const secondaryColor = palette[(i + 3) % palette.length];
    const shape = shapes[i % shapes.length];

    particles.push({
      id: nextParticleId++,
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 45,
      size: shape === 'confetti' ? 6 + rng() * 4.5 : 5 + rng() * 5.5,
      color,
      secondaryColor,
      shape,
      rotation: rng() * Math.PI * 2,
      vRot: (rng() - 0.5) * 12,
      tiltPhase: rng() * Math.PI * 2,
      vTilt: 7 + rng() * 9,
      life: 0,
      maxLife: 0.58 + rng() * 0.36,
      gravity: 260,
      drag: 0.95,
    });
  }

  const shockwaves: ShockwaveRing[] = [
    {
      x,
      y,
      radius: 6,
      maxRadius: 48,
      color: palette[0],
      lineWidth: 3.2,
      life: 0,
      maxLife: 0.42,
    },
    {
      x,
      y,
      radius: 2,
      maxRadius: 34,
      color: palette[1],
      lineWidth: 2,
      life: -0.05,
      maxLife: 0.38,
    },
  ];

  return { particles, shockwaves };
}

export function stepParticles(particles: CursorParticle[], dtSec: number): CursorParticle[] {
  const dt = clamp(dtSec, 0.001, 0.05);
  const dampingFactor = Math.pow(0.95, dt * 60);
  const alive: CursorParticle[] = [];

  for (let i = 0; i < particles.length; i++) {
    const p = particles[i];
    const nextLife = p.life + dt;
    if (nextLife >= p.maxLife) continue;

    const dragMul = p.drag === 0.95 ? dampingFactor : Math.pow(p.drag, dt * 60);
    const vx = p.vx * dragMul;
    const vy = p.vy * dragMul + p.gravity * dt;

    alive.push({
      ...p,
      x: p.x + vx * dt,
      y: p.y + vy * dt,
      vx,
      vy,
      rotation: p.rotation + p.vRot * dt,
      tiltPhase: p.tiltPhase + p.vTilt * dt,
      life: nextLife,
    });
  }

  return alive.length > MAX_PARTICLES ? alive.slice(alive.length - MAX_PARTICLES) : alive;
}

export function stepShockwaves(rings: ShockwaveRing[], dtSec: number): ShockwaveRing[] {
  const dt = clamp(dtSec, 0.001, 0.05);
  const alive: ShockwaveRing[] = [];

  for (let i = 0; i < rings.length; i++) {
    const r = rings[i];
    const nextLife = r.life + dt;
    if (nextLife >= r.maxLife) continue;
    const progress = clamp(nextLife / r.maxLife, 0, 1);
    const eased = 1 - Math.pow(1 - progress, 3);
    alive.push({
      ...r,
      life: nextLife,
      radius: 6 + (r.maxRadius - 6) * eased,
    });
  }

  return alive.length > MAX_SHOCKWAVES ? alive.slice(alive.length - MAX_SHOCKWAVES) : alive;
}

export function stepRibbon(
  points: RibbonPoint[],
  dtSec: number,
  addPoint?: { x: number; y: number; hue: number; maxAge?: number }
): RibbonPoint[] {
  const dt = clamp(dtSec, 0.001, 0.05);
  const next: RibbonPoint[] = [];

  for (let i = 0; i < points.length; i++) {
    const pt = points[i];
    const age = pt.age + dt;
    if (age < pt.maxAge) {
      next.push({ ...pt, age });
    }
  }

  if (addPoint) {
    next.push({
      x: addPoint.x,
      y: addPoint.y,
      age: 0,
      maxAge: addPoint.maxAge ?? 0.34,
      hue: addPoint.hue,
    });
  }

  return next.length > MAX_RIBBON_POINTS
    ? next.slice(next.length - MAX_RIBBON_POINTS)
    : next;
}
