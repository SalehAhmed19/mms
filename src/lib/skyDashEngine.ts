export type SkyDashPhase = 'title' | 'playing' | 'paused' | 'gameover';
export type LaneIndex = -1 | 0 | 1;
export type EntityKind = 'star' | 'book' | 'hurdle' | 'pillar' | 'drone';

export interface SkyDashEntity {
  id: number;
  kind: EntityKind;
  lane: LaneIndex;
  x: number;
  y: number;
  z: number;
  age: number;
  collected: boolean;
  hit: boolean;
  // Patrol parameters for moving 'drone' archetype
  patrolCenterX: number;
  patrolAmp: number;
  patrolFreq: number;
  patrolPhase: number;
}

export interface SkyDashPlayer {
  lane: LaneIndex;
  x: number;
  y: number;
  vy: number;
  grounded: boolean;
  coyoteTimer: number;
  jumpBufferTimer: number;
  bankAngle: number;
  squashX: number;
  squashY: number;
  hp: number;
  maxHp: number;
  invulnTimer: number;
  shieldTimer: number;
}

export interface SkyDashInput {
  moveLeft?: boolean;
  moveRight?: boolean;
  targetLane?: LaneIndex;
  jumpPressed?: boolean;
  jumpReleased?: boolean;
}

export interface SkyDashEvent {
  type: 'lane' | 'jump' | 'land' | 'star' | 'book' | 'shieldBreak' | 'hit' | 'gameover';
  x: number;
  y: number;
  z: number;
  points?: number;
}

export interface SkyDashRunSnapshot {
  score: number;
  bestScore: number;
  stars: number;
  books: number;
  distance: number;
  maxCombo: number;
}

export interface SkyDashState {
  phase: SkyDashPhase;
  elapsed: number;
  distance: number;
  speed: number;
  score: number;
  bestScore: number;
  stars: number;
  books: number;
  combo: number;
  maxCombo: number;
  multiplier: number;
  hitstopTimer: number;
  shakeTrauma: number;
  spawnTimer: number;
  nextEntityId: number;
  player: SkyDashPlayer;
  entities: SkyDashEntity[];
  lastRunSnapshot: SkyDashRunSnapshot | null;
}

export const LANE_WIDTH = 2.65;
export const BASE_SPEED = 18;
export const MAX_SPEED = 37;
export const JUMP_VELOCITY = 13.8;
export const GRAVITY = 36;
export const COYOTE_DURATION = 0.11;
export const JUMP_BUFFER_DURATION = 0.13;
export const INVULN_DURATION = 1.15;
export const SHIELD_DURATION = 5.0;
export const SKY_DASH_BEST_KEY = 'mentorium_sky_dash_best_v1';

export function laneToX(lane: LaneIndex): number {
  return lane * LANE_WIDTH;
}

export function clampLane(value: number): LaneIndex {
  if (value <= -1) return -1;
  if (value >= 1) return 1;
  return 0;
}

export function computeDifficultyKnobs(elapsed: number): {
  speed: number;
  spawnInterval: number;
  obstacleChance: number;
  droneChance: number;
} {
  // Smooth multi-knob difficulty ramp; opening 10s are approachable and joyful
  const ramp = Math.min(1, Math.max(0, elapsed / 75));
  const speed = BASE_SPEED + (MAX_SPEED - BASE_SPEED) * ramp;
  const spawnInterval = Math.max(0.56, 1.18 - ramp * 0.54);
  const obstacleChance = elapsed < 2.2 ? 0 : Math.min(0.84, 0.42 + ramp * 0.42);
  const droneChance = elapsed < 9 ? 0 : Math.min(0.36, (elapsed - 9) / 110);
  return { speed, spawnInterval, obstacleChance, droneChance };
}

export function createInitialSkyDashState(bestScore = 0, phase: SkyDashPhase = 'title'): SkyDashState {
  const initialEntities: SkyDashEntity[] = [
    // Inviting starter star line ahead of the player so first seconds feel rewarding immediately
    {
      id: 1,
      kind: 'star',
      lane: 0,
      x: 0,
      y: 0.85,
      z: -24,
      age: 0,
      collected: false,
      hit: false,
      patrolCenterX: 0,
      patrolAmp: 0,
      patrolFreq: 0,
      patrolPhase: 0,
    },
    {
      id: 2,
      kind: 'star',
      lane: 0,
      x: 0,
      y: 0.85,
      z: -31,
      age: 0,
      collected: false,
      hit: false,
      patrolCenterX: 0,
      patrolAmp: 0,
      patrolFreq: 0,
      patrolPhase: 0,
    },
    {
      id: 3,
      kind: 'star',
      lane: 1,
      x: laneToX(1),
      y: 0.85,
      z: -42,
      age: 0,
      collected: false,
      hit: false,
      patrolCenterX: laneToX(1),
      patrolAmp: 0,
      patrolFreq: 0,
      patrolPhase: 0,
    },
    {
      id: 4,
      kind: 'book',
      lane: -1,
      x: laneToX(-1),
      y: 0.95,
      z: -54,
      age: 0,
      collected: false,
      hit: false,
      patrolCenterX: laneToX(-1),
      patrolAmp: 0,
      patrolFreq: 0,
      patrolPhase: 0,
    },
  ];

  return {
    phase,
    elapsed: 0,
    distance: 0,
    speed: BASE_SPEED,
    score: 0,
    bestScore: Math.max(0, Math.round(bestScore)),
    stars: 0,
    books: 0,
    combo: 0,
    maxCombo: 0,
    multiplier: 1,
    hitstopTimer: 0,
    shakeTrauma: 0,
    spawnTimer: 0.7,
    nextEntityId: 10,
    player: {
      lane: 0,
      x: 0,
      y: 0,
      vy: 0,
      grounded: true,
      coyoteTimer: COYOTE_DURATION,
      jumpBufferTimer: 0,
      bankAngle: 0,
      squashX: 1,
      squashY: 1,
      hp: 3,
      maxHp: 3,
      invulnTimer: 0,
      shieldTimer: 0,
    },
    entities: initialEntities,
    lastRunSnapshot: null,
  };
}

export function spawnWaveRow(
  state: SkyDashState,
  rng: () => number = Math.random
): SkyDashEntity[] {
  const { obstacleChance, droneChance } = computeDifficultyKnobs(state.elapsed);
  const lanes: LaneIndex[] = [-1, 0, 1];
  const spawned: SkyDashEntity[] = [];
  const spawnZ = -74;
  let nextId = state.nextEntityId;

  const makeEntity = (
    kind: EntityKind,
    lane: LaneIndex,
    zOffset = 0,
    yOverride?: number
  ): SkyDashEntity => {
    const baseX = laneToX(lane);
    const isDrone = kind === 'drone';
    // Drones patrol safely between two adjacent lanes so one edge lane stays clear
    const patrolCenterX = isDrone ? (lane === 0 ? 0 : lane * (LANE_WIDTH * 0.5)) : baseX;
    return {
      id: nextId++,
      kind,
      lane,
      x: baseX,
      y:
        yOverride ??
        (kind === 'star'
          ? 0.85
          : kind === 'book'
            ? 0.95
            : kind === 'drone'
              ? 1.15
              : 0),
      z: spawnZ - zOffset,
      age: 0,
      collected: false,
      hit: false,
      patrolCenterX,
      patrolAmp: isDrone ? LANE_WIDTH * 0.85 : 0,
      patrolFreq: isDrone ? 2.1 + rng() * 0.9 : 0,
      patrolPhase: rng() * Math.PI * 2,
    };
  };

  if (rng() < obstacleChance) {
    // Always leave at least 1 guaranteed safe open lane
    const safeLane = lanes[Math.floor(rng() * 3) % 3];
    const dangerLanes = lanes.filter((l) => l !== safeLane);
    const useTwoObstacles = state.elapsed > 14 && rng() < 0.45;
    const chosenDanger = useTwoObstacles
      ? dangerLanes
      : [dangerLanes[Math.floor(rng() * dangerLanes.length) % dangerLanes.length]];

    for (const lane of chosenDanger) {
      const roll = rng();
      let kind: EntityKind;
      if (roll < droneChance) {
        kind = 'drone';
      } else if (roll < droneChance + 0.5) {
        kind = 'hurdle';
      } else {
        kind = 'pillar';
      }
      spawned.push(makeEntity(kind, lane, 0));

      // Place an exciting high-arc bonus star above low jumpable hurdles
      if (kind === 'hurdle' && rng() < 0.65) {
        spawned.push(makeEntity('star', lane, 0, 2.25));
      }
    }

    // Guide players toward the safe lane with a short line of stars or rare A+ Book
    if (rng() < 0.16) {
      spawned.push(makeEntity('book', safeLane, 0));
    } else {
      spawned.push(makeEntity('star', safeLane, 0));
      if (rng() < 0.55) {
        spawned.push(makeEntity('star', safeLane, 5.2));
      }
    }
  } else {
    // Pure reward wave: 2-3 stars or an A+ knowledge book
    const lane = lanes[Math.floor(rng() * 3) % 3];
    if (rng() < 0.24) {
      spawned.push(makeEntity('book', lane, 0));
    } else {
      spawned.push(makeEntity('star', lane, 0));
      spawned.push(makeEntity('star', lane, 4.8));
      if (rng() < 0.5) {
        spawned.push(makeEntity('star', lane, 9.6));
      }
    }
  }

  state.nextEntityId = nextId;
  return spawned;
}

export function stepSkyDash(
  state: SkyDashState,
  input: SkyDashInput,
  rawDt: number,
  rng: () => number = Math.random
): { state: SkyDashState; events: SkyDashEvent[] } {
  const dt = Math.min(0.05, Math.max(0.001, rawDt));
  const events: SkyDashEvent[] = [];

  // Always decay camera trauma in real time
  state.shakeTrauma = Math.max(0, state.shakeTrauma - dt * 2.2);

  if (state.phase !== 'playing') {
    return { state, events };
  }

  // Hitstop freezes simulation briefly while real-time shake & visuals keep pulsing
  if (state.hitstopTimer > 0) {
    state.hitstopTimer = Math.max(0, state.hitstopTimer - dt);
    return { state, events };
  }

  const p = state.player;
  const knobs = computeDifficultyKnobs(state.elapsed);
  state.elapsed += dt;
  state.speed = knobs.speed;
  state.distance += state.speed * dt;
  state.score += state.speed * dt * 0.45;

  // Cooldowns
  p.invulnTimer = Math.max(0, p.invulnTimer - dt);
  p.shieldTimer = Math.max(0, p.shieldTimer - dt);

  // Lane switching (keyboard/button edge-triggered OR continuous mobile tilt targetLane)
  const prevLane = p.lane;
  if (input.moveLeft && !input.moveRight) {
    p.lane = clampLane(p.lane - 1);
  } else if (input.moveRight && !input.moveLeft) {
    p.lane = clampLane(p.lane + 1);
  } else if (input.targetLane !== undefined) {
    p.lane = clampLane(input.targetLane);
  }
  if (p.lane !== prevLane) {
    events.push({ type: 'lane', x: p.x, y: p.y + 0.5, z: 0 });
  }

  // Smooth lateral glide + banking tilt
  const targetX = laneToX(p.lane);
  const lateralBlend = 1 - Math.exp(-15 * dt);
  const prevX = p.x;
  p.x += (targetX - p.x) * lateralBlend;
  const lateralVel = (p.x - prevX) / dt;
  const targetBank = Math.max(-0.42, Math.min(0.42, -lateralVel * 0.032));
  p.bankAngle += (targetBank - p.bankAngle) * (1 - Math.exp(-14 * dt));

  // Coyote time + Jump input buffering + variable jump cut
  if (p.grounded) {
    p.coyoteTimer = COYOTE_DURATION;
  } else {
    p.coyoteTimer = Math.max(0, p.coyoteTimer - dt);
  }

  if (input.jumpPressed) {
    p.jumpBufferTimer = JUMP_BUFFER_DURATION;
  } else {
    p.jumpBufferTimer = Math.max(0, p.jumpBufferTimer - dt);
  }

  if (p.jumpBufferTimer > 0 && p.coyoteTimer > 0) {
    p.vy = JUMP_VELOCITY;
    p.grounded = false;
    p.coyoteTimer = 0;
    p.jumpBufferTimer = 0;
    p.squashX = 0.84;
    p.squashY = 1.22;
    events.push({ type: 'jump', x: p.x, y: 0.2, z: 0 });
  }

  if (input.jumpReleased && p.vy > 4.5) {
    p.vy *= 0.52;
  }

  // Vertical arc physics
  if (!p.grounded) {
    p.vy -= GRAVITY * dt;
    p.y += p.vy * dt;
    if (p.y <= 0) {
      p.y = 0;
      p.vy = 0;
      p.grounded = true;
      p.squashX = 1.22;
      p.squashY = 0.78;
      events.push({ type: 'land', x: p.x, y: 0.1, z: 0 });
    }
  }

  // Spring squash & stretch back to (1, 1)
  const sqBlend = 1 - Math.exp(-14 * dt);
  p.squashX += (1 - p.squashX) * sqBlend;
  p.squashY += (1 - p.squashY) * sqBlend;

  // Wave spawning
  state.spawnTimer -= dt;
  if (state.spawnTimer <= 0) {
    state.spawnTimer = knobs.spawnInterval;
    const wave = spawnWaveRow(state, rng);
    state.entities.push(...wave);
  }

  // Advance entities & resolve pickups / collisions
  const remaining: SkyDashEntity[] = [];
  for (let i = 0; i < state.entities.length; i++) {
    const ent = state.entities[i];
    ent.z += state.speed * dt;
    ent.age += dt;

    if (ent.kind === 'drone') {
      ent.x = ent.patrolCenterX + Math.sin(ent.age * ent.patrolFreq + ent.patrolPhase) * ent.patrolAmp;
    }

    if (ent.z > 10) {
      continue;
    }

    if (!ent.collected && !ent.hit) {
      const dz = Math.abs(ent.z);
      const dx = Math.abs(ent.x - p.x);

      if (ent.kind === 'star' || ent.kind === 'book') {
        const dy = Math.abs(ent.y - (p.y + 0.7));
        if (dz < 1.35 && dx < 1.28 && dy < 1.25) {
          ent.collected = true;
          if (ent.kind === 'star') {
            state.stars += 1;
            state.combo += 1;
            state.maxCombo = Math.max(state.maxCombo, state.combo);
            state.multiplier = Math.min(4, 1 + Math.floor(state.combo / 4));
            const pts = 10 * state.multiplier;
            state.score += pts;
            events.push({ type: 'star', x: ent.x, y: ent.y, z: ent.z, points: pts });
          } else {
            state.books += 1;
            state.combo += 2;
            state.maxCombo = Math.max(state.maxCombo, state.combo);
            state.multiplier = Math.min(4, 1 + Math.floor(state.combo / 4));
            const pts = 30 * state.multiplier;
            state.score += pts;
            p.shieldTimer = SHIELD_DURATION;
            events.push({ type: 'book', x: ent.x, y: ent.y, z: ent.z, points: pts });
          }
        }
      } else {
        // Obstacle collision checks with clear archetype height rules
        const hitZ = ent.kind === 'drone' ? 1.15 : 1.05;
        const hitX = ent.kind === 'hurdle' ? 1.12 : 1.02;
        const clearedByJump =
          (ent.kind === 'hurdle' && p.y >= 0.78) || (ent.kind === 'drone' && p.y >= 1.95);

        if (dz < hitZ && dx < hitX && !clearedByJump) {
          ent.hit = true;
          if (p.shieldTimer > 0) {
            p.shieldTimer = 0;
            p.invulnTimer = 0.5;
            state.hitstopTimer = 0.04;
            state.shakeTrauma = Math.min(1, state.shakeTrauma + 0.45);
            events.push({ type: 'shieldBreak', x: p.x, y: p.y + 0.7, z: 0 });
          } else if (p.invulnTimer <= 0) {
            p.hp = Math.max(0, p.hp - 1);
            p.invulnTimer = INVULN_DURATION;
            state.combo = 0;
            state.multiplier = 1;
            state.hitstopTimer = 0.055;
            state.shakeTrauma = Math.min(1, state.shakeTrauma + 0.85);
            events.push({ type: 'hit', x: p.x, y: p.y + 0.7, z: 0 });

            if (p.hp <= 0) {
              const finalScore = Math.round(state.score);
              const nextBest = Math.max(state.bestScore, finalScore);
              state.bestScore = nextBest;
              state.phase = 'gameover';
              state.lastRunSnapshot = {
                score: finalScore,
                bestScore: nextBest,
                stars: state.stars,
                books: state.books,
                distance: Math.round(state.distance),
                maxCombo: state.maxCombo,
              };
              events.push({ type: 'gameover', x: p.x, y: p.y + 0.7, z: 0 });
            }
          }
        }
      }
    }

    if (!ent.collected) {
      remaining.push(ent);
    }
  }

  state.entities = remaining;

  const rounded = Math.round(state.score);
  if (rounded > state.bestScore) {
    state.bestScore = rounded;
  }

  return { state, events };
}
