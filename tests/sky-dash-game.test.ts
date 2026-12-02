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
});
