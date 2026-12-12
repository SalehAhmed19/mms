import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_PARTICLES,
  MAX_RIBBON_POINTS,
  classifyElementRole,
  computePointerKinematics,
  createClickBurstParticles,
  createTrailParticle,
  isValidCursorTheme,
  stepCompanion,
  stepParticles,
  stepRibbon,
  stepShockwaves,
} from '../src/lib/cursorPhysics';

describe('Playful 3D/2D Cursor Physics & Classification Engine', () => {
  it('classifies interactive elements, text inputs, and neutral elements accurately', () => {
    assert.equal(classifyElementRole({ tagName: 'button' }), 'pointer');
    assert.equal(classifyElementRole({ tagName: 'a' }), 'pointer');
    assert.equal(classifyElementRole({ tagName: 'div', role: 'tab' }), 'pointer');
    assert.equal(classifyElementRole({ tagName: 'span', computedCursor: 'pointer' }), 'pointer');
    assert.equal(classifyElementRole({ tagName: 'input', type: 'checkbox' }), 'pointer');

    assert.equal(classifyElementRole({ tagName: 'input', type: 'text' }), 'text');
    assert.equal(classifyElementRole({ tagName: 'input', type: 'email' }), 'text');
    assert.equal(classifyElementRole({ tagName: 'textarea' }), 'text');
    assert.equal(classifyElementRole({ tagName: 'div', isContentEditable: true }), 'text');

    assert.equal(classifyElementRole({ tagName: 'section' }), 'default');
    assert.equal(classifyElementRole({ tagName: 'p', computedCursor: 'auto' }), 'default');
  });

  it('clamps 3D banking/tilt angles safely and smoothly tracks nose-first rocket flight heading', () => {
    const fast = computePointerKinematics(200, -180, 0, 0.016);
    assert.ok(fast.tiltY <= 24 && fast.tiltY >= -24);
    assert.ok(fast.tiltX <= 22 && fast.tiltX >= -22);
    assert.ok(fast.bankZ <= 16 && fast.bankZ >= -16);
    assert.ok(fast.speed > 200);

    // Flying straight right (0deg) should steer an up-left (-135deg) rocket nose toward +135deg
    let angle = 0;
    for (let i = 0; i < 40; i++) {
      angle = computePointerKinematics(60, 0, angle, 0.016).flightAngle;
    }
    assert.ok(Math.abs(angle - 135) < 2, `expected rightward rocket angle ~135, got ${angle}`);

    // Flying up-left (-135deg) should keep angle at ~0deg
    let ulAngle = 20;
    for (let i = 0; i < 40; i++) {
      ulAngle = computePointerKinematics(-60, -60, ulAngle, 0.016).flightAngle;
    }
    assert.ok(Math.abs(ulAngle) < 2, `expected up-left rocket angle ~0, got ${ulAngle}`);

    const settled = computePointerKinematics(0, 0, 90, 0.05);
    assert.ok(Math.abs(settled.flightAngle) < 90, 'rocket flight angle should relax toward 0 when parked');
  });

  it('converges bouncy companion toward pointer offset and avoids covering text inputs', () => {
    let comp = {
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      eyeX: 0,
      eyeY: 0,
      bobOffset: 0,
      scaleX: 1,
      scaleY: 1,
    };

    for (let i = 0; i < 90; i++) {
      comp = stepCompanion(comp, 300, 200, 'default', 0, i * 0.016, 0.016);
    }
    assert.ok(Math.abs(comp.x - 334) < 3, `expected companion x near 334, got ${comp.x}`);
    assert.ok(Math.abs(comp.y - 232) < 3, `expected companion y near 232, got ${comp.y}`);
    assert.ok(comp.eyeX <= 2.8 && comp.eyeX >= -2.8);

    // In text mode, companion should float up-right away from typing caret
    for (let i = 0; i < 90; i++) {
      comp = stepCompanion(comp, 300, 200, 'text', 0, i * 0.016, 0.016);
    }
    assert.ok(comp.y < 200, 'companion should move above text caret to stay out of typing area');
  });

  it('spawns click bursts and trail particles, enforces caps, and expires finished items', () => {
    const deterministicRng = () => 0.5;
    const { particles, shockwaves } = createClickBurstParticles(400, 300, 'buddy', 14, deterministicRng);
    assert.equal(particles.length, 14);
    assert.equal(shockwaves.length, 2);

    // Step forward once -> particles move and age
    const stepped = stepParticles(particles, 0.03);
    assert.equal(stepped.length, 14);
    assert.ok(stepped[0].life > 0);

    // Step far past maxLife -> all particles expire cleanly
    let remaining = stepped;
    for (let i = 0; i < 40; i++) {
      remaining = stepParticles(remaining, 0.05);
    }
    assert.equal(remaining.length, 0);

    // Shockwaves expand and expire
    let waves = stepShockwaves(shockwaves, 0.05);
    assert.ok(waves[0].radius > 6);
    for (let i = 0; i < 20; i++) {
      waves = stepShockwaves(waves, 0.05);
    }
    assert.equal(waves.length, 0);

    // Enforce MAX_PARTICLES cap
    const flood = Array.from({ length: MAX_PARTICLES + 45 }, () =>
      createTrailParticle(100, 100, 5, 5, 'ribbon', deterministicRng)
    );
    const capped = stepParticles(flood, 0.016);
    assert.equal(capped.length, MAX_PARTICLES);
  });

  it('maintains bounded ribbon trail length and validates cursor themes', () => {
    let ribbon: ReturnType<typeof stepRibbon> = [];
    for (let i = 0; i < MAX_RIBBON_POINTS + 15; i++) {
      ribbon = stepRibbon(ribbon, 0.008, { x: i * 10, y: i * 4, hue: (i * 15) % 360 });
    }
    assert.equal(ribbon.length, MAX_RIBBON_POINTS);

    assert.equal(isValidCursorTheme('buddy'), true);
    assert.equal(isValidCursorTheme('ribbon'), true);
    assert.equal(isValidCursorTheme('rocket'), true);
    assert.equal(isValidCursorTheme('invalid'), false);
  });
});
