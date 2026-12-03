import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  LANE_WIDTH,
  computeDifficultyKnobs,
  createInitialSkyDashState,
  stepSkyDash,
} from '../src/lib/skyDashEngine';

describe('Mentorium Sky Dash 3D Pure Game Engine', () => {
  it('survives opening seconds safely and collects starter golden stars automatically', () => {
    const state = createInitialSkyDashState(0, 'playing');
    const seenEvents: string[] = [];

    for (let i = 0; i < 120; i++) {
      const { events } = stepSkyDash(state, {}, 1 / 60, () => 0.5);
      for (const e of events) seenEvents.push(e.type);
    }

    assert.equal(state.phase, 'playing');
    assert.equal(state.player.hp, 3);
    assert.ok(state.stars >= 2, `expected starter stars collected, got ${state.stars}`);
    assert.ok(seenEvents.includes('star'));
    assert.ok(state.score > 20);
  });

  it('switches lanes smoothly, jumps with arc physics, and clears low hurdles', () => {
    const state = createInitialSkyDashState(0, 'playing');
    state.entities = [
      {
        id: 100,
        kind: 'hurdle',
        lane: 1,
        x: LANE_WIDTH,
        y: 0,
        z: -7.5,
        age: 0,
        collected: false,
        hit: false,
        patrolCenterX: LANE_WIDTH,
        patrolAmp: 0,
        patrolFreq: 0,
        patrolPhase: 0,
      },
    ];

    // Move to right lane and jump before hurdle arrives
    stepSkyDash(state, { moveRight: true }, 1 / 60, () => 0.9);
    assert.equal(state.player.lane, 1);

    // Wait a few frames then jump over the low hurdle
    for (let i = 0; i < 10; i++) {
      stepSkyDash(state, {}, 1 / 60, () => 0.9);
    }
    const jumpRes = stepSkyDash(state, { jumpPressed: true }, 1 / 60, () => 0.9);
    assert.ok(jumpRes.events.some((e) => e.type === 'jump'));

    for (let i = 0; i < 55; i++) {
      stepSkyDash(state, {}, 1 / 60, () => 0.9);
    }

    assert.equal(state.player.hp, 3, 'jumping over a low hurdle should keep full HP');
    assert.equal(state.player.grounded, true, 'player should land smoothly after jump arc');
  });

  it('grants shield from A+ book, absorbs 1 obstacle hit, and reaches gameover when HP hits 0', () => {
    const state = createInitialSkyDashState(50, 'playing');
    state.entities = [
      {
        id: 201,
        kind: 'book',
        lane: 0,
        x: 0,
        y: 0.9,
        z: -1.0,
        age: 0,
        collected: false,
        hit: false,
        patrolCenterX: 0,
        patrolAmp: 0,
        patrolFreq: 0,
        patrolPhase: 0,
      },
    ];

    const resBook = stepSkyDash(state, {}, 0.04, () => 0.5);
    assert.ok(resBook.events.some((e) => e.type === 'book'));
    assert.ok(state.player.shieldTimer > 4, 'collecting book should activate shield');

    // Collide with pillar while shielded -> shield breaks, HP stays 3
    state.entities = [
      {
        id: 202,
        kind: 'pillar',
        lane: 0,
        x: 0,
        y: 0,
        z: -0.6,
        age: 0,
        collected: false,
        hit: false,
        patrolCenterX: 0,
        patrolAmp: 0,
        patrolFreq: 0,
        patrolPhase: 0,
      },
    ];
    const resShield = stepSkyDash(state, {}, 0.03, () => 0.5);
    assert.ok(resShield.events.some((e) => e.type === 'shieldBreak'));
    assert.equal(state.player.hp, 3);

    // Take 3 unshielded hits -> reachable gameover with frozen run snapshot
    for (let hitIdx = 0; hitIdx < 3; hitIdx++) {
      state.hitstopTimer = 0;
      state.player.invulnTimer = 0;
      state.entities = [
        {
          id: 300 + hitIdx,
          kind: 'pillar',
          lane: 0,
          x: 0,
          y: 0,
          z: -0.4,
          age: 0,
          collected: false,
          hit: false,
          patrolCenterX: 0,
          patrolAmp: 0,
          patrolFreq: 0,
          patrolPhase: 0,
        },
      ];
      stepSkyDash(state, {}, 0.03, () => 0.5);
    }

    assert.equal(state.player.hp, 0);
    assert.equal(state.phase, 'gameover');
    assert.ok(state.lastRunSnapshot !== null);
    assert.ok(state.lastRunSnapshot!.bestScore >= 50);
  });

  it('oscillates patrol drones horizontally and ramps multi-knob difficulty smoothly over time', () => {
    const early = computeDifficultyKnobs(1);
    const late = computeDifficultyKnobs(60);
    assert.ok(late.speed > early.speed);
    assert.ok(late.spawnInterval < early.spawnInterval);
    assert.ok(late.obstacleChance > early.obstacleChance);
    assert.ok(late.droneChance > early.droneChance);

    const state = createInitialSkyDashState(0, 'playing');
    state.entities = [
      {
        id: 400,
        kind: 'drone',
        lane: 0,
        x: 0,
        y: 1.15,
        z: -30,
        age: 0,
        collected: false,
        hit: false,
        patrolCenterX: 0,
        patrolAmp: 2.2,
        patrolFreq: 3.0,
        patrolPhase: 0,
      },
    ];
    stepSkyDash(state, {}, 0.05, () => 0.5);
    stepSkyDash(state, {}, 0.05, () => 0.5);
    assert.ok(Math.abs(state.entities[0].x) > 0.2, 'patrol drone should oscillate laterally');
  });

  it('steers smoothly to left/center/right lanes via mobile tilt targetLane input', () => {
    const state = createInitialSkyDashState(0, 'playing');
    const leftRes = stepSkyDash(state, { targetLane: -1 }, 1 / 60, () => 0.5);
    assert.equal(state.player.lane, -1);
    assert.ok(leftRes.events.some((e) => e.type === 'lane'));

    const rightRes = stepSkyDash(state, { targetLane: 1 }, 1 / 60, () => 0.5);
    assert.equal(state.player.lane, 1);
    assert.ok(rightRes.events.some((e) => e.type === 'lane'));

    const centerRes = stepSkyDash(state, { targetLane: 0 }, 1 / 60, () => 0.5);
    assert.equal(state.player.lane, 0);
    assert.ok(centerRes.events.some((e) => e.type === 'lane'));
  });
});

import {
  createInitialTiltFilterState,
  extractAccelTiltDegrees,
  extractScreenTiltDegrees,
  resolveTiltLane,
  updateTiltSteeringFilter,
} from '../src/lib/skyDashTilt';

describe('Sky Dash 3D Mobile & Tablet Tilt Steering Math', () => {
  it('normalizes left/right tilt angles across portrait and landscape tablet orientations', () => {
    assert.equal(extractScreenTiltDegrees(15, -20, 0), -20);
    assert.equal(extractScreenTiltDegrees(15, -20, 180), 20);
    assert.equal(extractScreenTiltDegrees(18, 5, 90), 18);
    assert.equal(extractScreenTiltDegrees(18, 5, 270), -18);
    assert.equal(extractScreenTiltDegrees(null, null, 0), null);

    // Accelerometer fallback checks (~30 deg tilt = 4.905 m/s^2)
    const accelRight = extractAccelTiltDegrees(-4.905, 0, 0);
    assert.ok(accelRight !== null && accelRight > 28 && accelRight < 32);
    const accelLeft = extractAccelTiltDegrees(4.905, 0, 0);
    assert.ok(accelLeft !== null && accelLeft < -28 && accelLeft > -32);
    const accelLandscape = extractAccelTiltDegrees(0, 4.905, 90);
    assert.ok(accelLandscape !== null && accelLandscape > 28 && accelLandscape < 32);
  });

  it('applies deadzone hysteresis so slight hand tremors do not flicker lanes', () => {
    // Starts in center -> needs >= 12.5 deg to move right
    assert.equal(resolveTiltLane(10, 0), 0);
    assert.equal(resolveTiltLane(14, 0), 1);

    // Once in right lane (1), holding at 9 deg stays in lane 1 (above exit threshold 6.5 deg)
    assert.equal(resolveTiltLane(9, 1), 1);
    assert.equal(resolveTiltLane(5, 1), 0);

    // Left tilt symmetry
    assert.equal(resolveTiltLane(-14, 0), -1);
    assert.equal(resolveTiltLane(-9, -1), -1);
    assert.equal(resolveTiltLane(-4, -1), 0);
  });

  it('auto-calibrates neutral baseline and smoothly glides between left, center, and right', () => {
    let filter = createInitialTiltFilterState();
    // User holds phone slightly tilted (+4 deg) at neutral start
    filter = updateTiltSteeringFilter(filter, 4);
    assert.equal(filter.calibrated, true);
    assert.equal(filter.baselineDeg, 4);
    assert.equal(filter.currentLane, 0);

    // Tilt firmly left (-24 deg) over a few sensor frames -> moves to left lane (-1)
    for (let i = 0; i < 6; i++) {
      filter = updateTiltSteeringFilter(filter, -24);
    }
    assert.equal(filter.currentLane, -1);

    // Tilt back to neutral (+4 deg) -> smoothly returns to center lane (0)
    for (let i = 0; i < 10; i++) {
      filter = updateTiltSteeringFilter(filter, 4);
    }
    assert.equal(filter.currentLane, 0);

    // Tilt firmly right (+28 deg) -> moves to right lane (1)
    for (let i = 0; i < 6; i++) {
      filter = updateTiltSteeringFilter(filter, 28);
    }
    assert.equal(filter.currentLane, 1);
  });
});

