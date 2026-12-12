import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ALL_LOGIC_GATES,
  LOGIC_MISSIONS,
  createInitialLogicLabState,
  evaluateLogicGate,
  getTruthTable,
  loadLogicMission,
  selectLogicMode,
  selectSandboxGate,
  submitMysteryGuess,
  toggleLogicSwitch,
} from '../src/lib/logicGateEngine';

test('3D Logic Gate Simulator & Puzzle Engine', async (t) => {
  await t.test('evaluates truth tables accurately for all 7 standard logic gates', () => {
    const expected: Record<string, Array<0 | 1>> = {
      AND: [0, 0, 0, 1],
      OR: [0, 1, 1, 1],
      NAND: [1, 1, 1, 0],
      NOR: [1, 0, 0, 0],
      XOR: [0, 1, 1, 0],
      XNOR: [1, 0, 0, 1],
    };

    for (const gate of ALL_LOGIC_GATES) {
      const table = getTruthTable(gate);
      if (gate === 'NOT') {
        assert.equal(table.length, 2);
        assert.deepEqual(
          table.map((r) => r.out),
          [1, 0]
        );
      } else {
        assert.equal(table.length, 4);
        assert.deepEqual(
          table.map((r) => r.out),
          expected[gate]
        );
      }
    }

    assert.equal(evaluateLogicGate('XOR', 1, 0), 1);
    assert.equal(evaluateLogicGate('XOR', 1, 1), 0);
  });

  await t.test('solves Mission 1 (AND) only when both Switch A and Switch B are ON', () => {
    let state = createInitialLogicLabState('game');
    assert.equal(state.gate, 'AND');
    assert.equal(state.output, 0);
    assert.equal(state.levelSolved, false);

    // Flipping only A should NOT solve AND
    const r1 = toggleLogicSwitch(state, 'A');
    state = r1.nextState;
    assert.equal(r1.justSolved, false);
    assert.equal(state.switchA, 1);
    assert.equal(state.output, 0);
    assert.equal(state.levelSolved, false);

    // Flipping B now completes A=1, B=1 -> OUT=1 -> Solved!
    const r2 = toggleLogicSwitch(state, 'B');
    state = r2.nextState;
    assert.equal(r2.justSolved, true);
    assert.equal(state.output, 1);
    assert.equal(state.levelSolved, true);
    assert.equal(state.score, LOGIC_MISSIONS[0].points);
    assert.equal(state.streak, 1);
  });

  await t.test('handles 1-input NOT gate mission (Mission 3) and ignores Switch B', () => {
    let state = loadLogicMission(createInitialLogicLabState('game'), 2);
    assert.equal(state.gate, 'NOT');
    assert.equal(state.switchA, 1);
    assert.equal(state.output, 0);

    // Switch B has no effect on NOT gate
    const ignored = toggleLogicSwitch(state, 'B');
    assert.equal(ignored.nextState.switchB, 0);
    assert.equal(ignored.justSolved, false);

    // Turning Switch A OFF (0) illuminates the NOT gate bulb!
    const solved = toggleLogicSwitch(state, 'A');
    assert.equal(solved.justSolved, true);
    assert.equal(solved.nextState.switchA, 0);
    assert.equal(solved.nextState.output, 1);
    assert.equal(solved.nextState.levelSolved, true);
  });

  await t.test('supports Boss Mission 8 Mystery Gate testing, wrong guess feedback, and win', () => {
    let state = loadLogicMission(createInitialLogicLabState('game'), 7);
    const boss = LOGIC_MISSIONS[7];
    assert.equal(boss.kind, 'mystery');
    assert.equal(state.levelSolved, false);

    // Flipping switches on a mystery mission shows live output without auto-solving
    const probe = toggleLogicSwitch(state, 'A');
    state = probe.nextState;
    assert.equal(probe.justSolved, false);
    assert.equal(state.output, 1); // XOR(1, 0) === 1
    assert.equal(state.levelSolved, false);

    // Wrong guess sets wrongGuessGate & keeps level unsolved
    const wrong = submitMysteryGuess(state, 'AND');
    assert.equal(wrong.correct, false);
    assert.equal(wrong.nextState.wrongGuessGate, 'AND');
    assert.equal(wrong.nextState.levelSolved, false);

    // Correct guess solves Boss Mission & awards bonus points
    const right = submitMysteryGuess(wrong.nextState, boss.gate);
    assert.equal(right.correct, true);
    assert.equal(right.nextState.levelSolved, true);
    assert.equal(right.nextState.wrongGuessGate, null);
    assert.equal(right.nextState.score, boss.points);
  });

  await t.test('switches seamlessly into Sandbox mode and evaluates any chosen gate', () => {
    let state = selectLogicMode(createInitialLogicLabState('game'), 'sandbox');
    assert.equal(state.mode, 'sandbox');
    state = selectSandboxGate(state, 'XNOR');
    assert.equal(state.gate, 'XNOR');
    assert.equal(state.switchA, 0);
    assert.equal(state.switchB, 0);
    assert.equal(state.output, 1);

    state = toggleLogicSwitch(state, 'A').nextState;
    assert.equal(state.output, 0);
  });
});
