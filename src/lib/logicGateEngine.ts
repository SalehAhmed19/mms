export type LogicGateType = 'AND' | 'OR' | 'NOT' | 'NAND' | 'NOR' | 'XOR' | 'XNOR';

export type LogicLabMode = 'game' | 'sandbox';

export interface TruthTableRow {
  a: 0 | 1;
  b: 0 | 1 | null;
  out: 0 | 1;
}

export interface LogicGateMeta {
  type: LogicGateType;
  label: string;
  formula: string;
  inputs: 1 | 2;
  accentHex: string;
  ruleEn: string;
  ruleBn: string;
  analogyEn: string;
  analogyBn: string;
}

export interface LogicMission {
  id: string;
  levelNumber: number;
  kind: 'circuit' | 'mystery';
  gate: LogicGateType;
  initialA: 0 | 1;
  initialB: 0 | 1;
  targetOut: 0 | 1;
  /** Optional explicit choices for mystery detective levels */
  mysteryChoices?: LogicGateType[];
  titleBn: string;
  titleEn: string;
  goalBn: string;
  goalEn: string;
  hintBn: string;
  hintEn: string;
  points: number;
}

export const ALL_LOGIC_GATES: LogicGateType[] = ['AND', 'OR', 'NOT', 'NAND', 'NOR', 'XOR', 'XNOR'];

export const LOGIC_GATE_CATALOG: Record<LogicGateType, LogicGateMeta> = {
  AND: {
    type: 'AND',
    label: 'AND',
    formula: 'Y = A · B',
    inputs: 2,
    accentHex: '#4F46E5',
    ruleEn: 'Output is ON (1) only when BOTH Switch A and Switch B are ON.',
    ruleBn: 'সুইচ A এবং সুইচ B — দুটোই ON (1) হলে তবেই লাইট জ্বলবে!',
    analogyEn: 'Like a bank vault needing two keys turned together.',
    analogyBn: 'ব্যাংকের সিন্দুকের মতো — দুইটি চাবি একসাথে ঘুরালেই খুলবে।',
  },
  OR: {
    type: 'OR',
    label: 'OR',
    formula: 'Y = A + B',
    inputs: 2,
    accentHex: '#FF5A36',
    ruleEn: 'Output is ON (1) when AT LEAST ONE switch (A or B) is ON.',
    ruleBn: 'সুইচ A অথবা সুইচ B — যেকোনো একটি ON (1) হলেই লাইট জ্বলবে!',
    analogyEn: 'Like a doorbell with buttons at both front and back doors.',
    analogyBn: 'বাসার সামনে বা পেছনের যেকোনো বেল চাপলেই ঘণ্টা বাজবে।',
  },
  NOT: {
    type: 'NOT',
    label: 'NOT',
    formula: 'Y = Ā',
    inputs: 1,
    accentHex: '#EC4899',
    ruleEn: 'Inverts the input: ON (1) becomes OFF (0), and OFF (0) becomes ON (1).',
    ruleBn: 'ইনপুট উল্টে দেয়! সুইচ OFF (0) রাখলে লাইট জ্বলবে, ON (1) করলে নিভে যাবে।',
    analogyEn: 'Like an automatic streetlight that turns ON when daylight is OFF.',
    analogyBn: 'অটো নাইট-ল্যাম্পের মতো — দিন (1) শেষ হয়ে রাত (0) হলেই জ্বলে ওঠে।',
  },
  NAND: {
    type: 'NAND',
    label: 'NAND',
    formula: 'Y = ¬(A · B)',
    inputs: 2,
    accentHex: '#059669',
    ruleEn: 'Opposite of AND: stays ON (1) unless BOTH switches are ON.',
    ruleBn: 'AND গেটের ঠিক উল্টো — দুটো সুইচ একসাথে ON না হওয়া পর্যন্ত লাইট জ্বলবে!',
    analogyEn: 'Like a safety guard that shuts power off only when both hazards trigger.',
    analogyBn: 'সেফটি সুইচের মতো — দুটো ওভারলোড একসাথে হলে তবেই পাওয়ার বন্ধ হবে।',
  },
  NOR: {
    type: 'NOR',
    label: 'NOR',
    formula: 'Y = ¬(A + B)',
    inputs: 2,
    accentHex: '#0EA5E9',
    ruleEn: 'Opposite of OR: Output is ON (1) only when BOTH switches are OFF (0).',
    ruleBn: 'OR গেটের উল্টো — সুইচ A এবং B দুটোই OFF (0) থাকলে তবেই লাইট জ্বলবে!',
    analogyEn: 'Like a quiet-room indicator that lights up only when both mics are muted.',
    analogyBn: 'নীরব লাইব্রেরি বাতির মতো — দুটো শব্দই বন্ধ (0) থাকলে তবেই জ্বলে।',
  },
  XOR: {
    type: 'XOR',
    label: 'XOR',
    formula: 'Y = A ⊕ B',
    inputs: 2,
    accentHex: '#F59E0B',
    ruleEn: 'Output is ON (1) only when the two switches are DIFFERENT (one ON, one OFF).',
    ruleBn: 'সুইচ A আর B এর মান আলাদা হলে (একটি 1, অন্যটি 0) তবেই লাইট জ্বলবে!',
    analogyEn: 'Like a 2-way staircase light controlled from upstairs or downstairs.',
    analogyBn: 'সিঁড়ির টু-ওয়ে সুইচের মতো — দুটি সুইচ ভিন্ন অবস্থায় থাকলেই আলো জ্বলে।',
  },
  XNOR: {
    type: 'XNOR',
    label: 'XNOR',
    formula: 'Y = ¬(A ⊕ B)',
    inputs: 2,
    accentHex: '#8B5CF6',
    ruleEn: 'Output is ON (1) only when both switches MATCH (both 0 or both 1).',
    ruleBn: 'সুইচ A আর B এর মান একরকম হলে (দুটোই 0 বা দুটোই 1) তবেই লাইট জ্বলবে!',
    analogyEn: 'Like a matching-code lock that unlocks when both dials agree.',
    analogyBn: 'সিক্রেট ম্যাচ লকের মতো — দুই পাশের কোড মিলে গেলেই সবুজ বাতি জ্বলে।',
  },
};

export function evaluateLogicGate(gate: LogicGateType, a: 0 | 1, b: 0 | 1): 0 | 1 {
  switch (gate) {
    case 'AND':
      return a === 1 && b === 1 ? 1 : 0;
    case 'OR':
      return a === 1 || b === 1 ? 1 : 0;
    case 'NOT':
      return a === 1 ? 0 : 1;
    case 'NAND':
      return a === 1 && b === 1 ? 0 : 1;
    case 'NOR':
      return a === 0 && b === 0 ? 1 : 0;
    case 'XOR':
      return a !== b ? 1 : 0;
    case 'XNOR':
      return a === b ? 1 : 0;
  }
}

export function getTruthTable(gate: LogicGateType): TruthTableRow[] {
  if (gate === 'NOT') {
    return [
      { a: 0, b: null, out: evaluateLogicGate('NOT', 0, 0) },
      { a: 1, b: null, out: evaluateLogicGate('NOT', 1, 0) },
    ];
  }
  const pairs: Array<[0 | 1, 0 | 1]> = [
    [0, 0],
    [0, 1],
    [1, 0],
    [1, 1],
  ];
  return pairs.map(([a, b]) => ({
    a,
    b,
    out: evaluateLogicGate(gate, a, b),
  }));
}

export const LOGIC_MISSIONS: LogicMission[] = [
  {
    id: 'lvl-1-and',
    levelNumber: 1,
    kind: 'circuit',
    gate: 'AND',
    initialA: 0,
    initialB: 0,
    targetOut: 1,
    titleBn: 'মিশন ১: সিন্দুকের দুই চাবি (AND)',
    titleEn: 'Mission 1: Twin-Key Vault (AND)',
    goalBn: 'AND গেটের লাইট জ্বালাতে সুইচ A এবং B সেট করুন।',
    goalEn: 'Set Switch A and B to illuminate the AND gate bulb.',
    hintBn: 'AND গেটে দুটো সুইচই ON (1) করতে হয়!',
    hintEn: 'An AND gate requires BOTH switches ON (1).',
    points: 100,
  },
  {
    id: 'lvl-2-or',
    levelNumber: 2,
    kind: 'circuit',
    gate: 'OR',
    initialA: 0,
    initialB: 0,
    targetOut: 1,
    titleBn: 'মিশন ২: স্মার্ট ঘরের বাতি (OR)',
    titleEn: 'Mission 2: Smart Room Light (OR)',
    goalBn: 'OR গেটে লাইট জ্বালাতে যেকোনো একটি সুইচ ON করুন।',
    goalEn: 'Turn ON at least one switch to power the OR gate lamp.',
    hintBn: 'সুইচ A বা B — যেকোনো একটি 1 হলেই লাইট জ্বলবে!',
    hintEn: 'Turning ON either Switch A or Switch B turns the light ON.',
    points: 100,
  },
  {
    id: 'lvl-3-not',
    levelNumber: 3,
    kind: 'circuit',
    gate: 'NOT',
    initialA: 1,
    initialB: 0,
    targetOut: 1,
    titleBn: 'মিশন ৩: অটো নাইট ল্যাম্প (NOT)',
    titleEn: 'Mission 3: Auto Night Lamp (NOT)',
    goalBn: 'NOT গেট ইনপুট উল্টে দেয়! লাইট জ্বালাতে সুইচ A ফ্লিপ করুন।',
    goalEn: 'NOT flips the signal! Toggle Switch A to turn the bulb ON.',
    hintBn: 'এখন সুইচ A ON (1) আছে তাই লাইট বন্ধ — এটিকে OFF (0) করুন!',
    hintEn: 'Switch A is ON (1), so output is 0. Flip Switch A OFF (0)!',
    points: 120,
  },
  {
    id: 'lvl-4-nand',
    levelNumber: 4,
    kind: 'circuit',
    gate: 'NAND',
    initialA: 1,
    initialB: 1,
    targetOut: 1,
    titleBn: 'মিশন ৪: সেফটি পাওয়ার লক (NAND)',
    titleEn: 'Mission 4: Safety Interlock (NAND)',
    goalBn: 'NAND গেটে দুটো সুইচ ON থাকলে লাইট নিভে যায় — লাইট জ্বালান!',
    goalEn: 'Both switches ON blocks the NAND lamp — restore power!',
    hintBn: 'A অথবা B এর যেকোনো একটি (বা দুটোই) OFF (0) করুন।',
    hintEn: 'Turn OFF at least one switch so both are not 1 at once.',
    points: 140,
  },
  {
    id: 'lvl-5-nor',
    levelNumber: 5,
    kind: 'circuit',
    gate: 'NOR',
    initialA: 1,
    initialB: 1,
    targetOut: 1,
    titleBn: 'মিশন ৫: নিস্তব্ধ লাইব্রেরি (NOR)',
    titleEn: 'Mission 5: Quiet Library Lamp (NOR)',
    goalBn: 'NOR গেটে লাইট জ্বালাতে সব ইনপুট বন্ধ করুন।',
    goalEn: 'Light up the NOR gate bulb by silencing both inputs.',
    hintBn: 'সুইচ A এবং সুইচ B — দুটোকেই OFF (0) করতে হবে!',
    hintEn: 'Both Switch A and Switch B must be OFF (0).',
    points: 150,
  },
  {
    id: 'lvl-6-xor',
    levelNumber: 6,
    kind: 'circuit',
    gate: 'XOR',
    initialA: 1,
    initialB: 1,
    targetOut: 1,
    titleBn: 'মিশন ৬: সিঁড়ির টু-ওয়ে লাইট (XOR)',
    titleEn: 'Mission 6: Staircase 2-Way (XOR)',
    goalBn: 'XOR গেটে দুই সুইচ ভিন্ন হলেই আলো জ্বলে — লাইট জ্বালান!',
    goalEn: 'XOR glows only when switches differ — light up the stairs!',
    hintBn: 'একটি সুইচ 1 রেখে অন্য সুইচটিকে 0 করে দিন।',
    hintEn: 'Make one switch ON (1) and the other OFF (0).',
    points: 170,
  },
  {
    id: 'lvl-7-xnor',
    levelNumber: 7,
    kind: 'circuit',
    gate: 'XNOR',
    initialA: 1,
    initialB: 0,
    targetOut: 1,
    titleBn: 'মিশন ৭: সিক্রেট ম্যাচ কোড (XNOR)',
    titleEn: 'Mission 7: Secret Match Lock (XNOR)',
    goalBn: 'XNOR গেটে দুই সুইচের মান একরকম করে লাইট জ্বালান!',
    goalEn: 'Match Switch A and Switch B to unlock the XNOR bulb!',
    hintBn: 'দুটো সুইচই 1 অথবা দুটোই 0 করে মিলিয়ে দিন।',
    hintEn: 'Set both switches to 1 or both to 0 so they match.',
    points: 180,
  },
  {
    id: 'lvl-8-mystery',
    levelNumber: 8,
    kind: 'mystery',
    gate: 'XOR',
    initialA: 0,
    initialB: 0,
    targetOut: 1,
    mysteryChoices: ['AND', 'OR', 'XOR', 'NAND'],
    titleBn: 'বস মিশন ৮: রহস্যময় গেট চেনো!',
    titleEn: 'Boss Mission 8: Mystery Gate Detective!',
    goalBn: 'সুইচ A ও B অন-অফ করে দেখুন লাইট কীভাবে জ্বলে, তারপর সঠিক গেটটি বেছে নিন!',
    goalEn: 'Test Switch A & B to see how the bulb reacts, then identify the hidden gate!',
    hintBn: 'খেয়াল করুন: (0,0) ও (1,1)-এ লাইট বন্ধ, কিন্তু (1,0) ও (0,1)-এ জ্বলে!',
    hintEn: 'Notice: bulb is OFF for (0,0) and (1,1), but ON when inputs differ!',
    points: 250,
  },
];

export interface LogicLabState {
  mode: LogicLabMode;
  levelIndex: number;
  gate: LogicGateType;
  switchA: 0 | 1;
  switchB: 0 | 1;
  output: 0 | 1;
  score: number;
  streak: number;
  solvedMissionIds: string[];
  levelSolved: boolean;
  wrongGuessGate: LogicGateType | null;
  movesOnLevel: number;
  showHint: boolean;
  mysteryTestedPairs: string[];
}

export function createInitialLogicLabState(initialMode: LogicLabMode = 'game'): LogicLabState {
  const firstMission = LOGIC_MISSIONS[0];
  const gate = firstMission.gate;
  const switchA = firstMission.initialA;
  const switchB = firstMission.initialB;
  return {
    mode: initialMode,
    levelIndex: 0,
    gate,
    switchA,
    switchB,
    output: evaluateLogicGate(gate, switchA, switchB),
    score: 0,
    streak: 0,
    solvedMissionIds: [],
    levelSolved: false,
    wrongGuessGate: null,
    movesOnLevel: 0,
    showHint: false,
    mysteryTestedPairs: [`${switchA}${switchB}`],
  };
}

export function selectLogicMode(state: LogicLabState, mode: LogicLabMode): LogicLabState {
  if (mode === state.mode) return state;
  if (mode === 'sandbox') {
    const gate = state.gate;
    const output = evaluateLogicGate(gate, state.switchA, state.switchB);
    return {
      ...state,
      mode: 'sandbox',
      output,
      wrongGuessGate: null,
    };
  }
  return loadLogicMission(state, state.levelIndex);
}

export function loadLogicMission(state: LogicLabState, levelIndex: number): LogicLabState {
  const clampedIdx = Math.max(0, Math.min(LOGIC_MISSIONS.length - 1, levelIndex));
  const mission = LOGIC_MISSIONS[clampedIdx];
  const switchA = mission.initialA;
  const switchB = mission.initialB;
  const output = evaluateLogicGate(mission.gate, switchA, switchB);
  return {
    ...state,
    mode: 'game',
    levelIndex: clampedIdx,
    gate: mission.gate,
    switchA,
    switchB,
    output,
    levelSolved: false,
    wrongGuessGate: null,
    movesOnLevel: 0,
    showHint: false,
    mysteryTestedPairs: [`${switchA}${switchB}`],
  };
}

export function selectSandboxGate(state: LogicLabState, gate: LogicGateType): LogicLabState {
  const nextB: 0 | 1 = gate === 'NOT' ? 0 : state.switchB;
  return {
    ...state,
    mode: 'sandbox',
    gate,
    switchB: nextB,
    output: evaluateLogicGate(gate, state.switchA, nextB),
    wrongGuessGate: null,
  };
}

export function toggleLogicSwitch(
  state: LogicLabState,
  which: 'A' | 'B'
): { nextState: LogicLabState; justSolved: boolean } {
  const meta = LOGIC_GATE_CATALOG[state.gate];
  if (which === 'B' && meta.inputs === 1) {
    return { nextState: state, justSolved: false };
  }

  const nextA: 0 | 1 = which === 'A' ? (state.switchA === 1 ? 0 : 1) : state.switchA;
  const nextB: 0 | 1 = which === 'B' ? (state.switchB === 1 ? 0 : 1) : state.switchB;
  const nextOut = evaluateLogicGate(state.gate, nextA, nextB);

  const pairKey = `${nextA}${nextB}`;
  const testedPairs = state.mysteryTestedPairs.includes(pairKey)
    ? state.mysteryTestedPairs
    : [...state.mysteryTestedPairs, pairKey];

  let levelSolved = state.levelSolved;
  let score = state.score;
  let streak = state.streak;
  let solvedMissionIds = state.solvedMissionIds;
  let justSolved = false;

  if (state.mode === 'game' && !state.levelSolved) {
    const mission = LOGIC_MISSIONS[state.levelIndex];
    if (mission && mission.kind === 'circuit' && nextOut === mission.targetOut) {
      levelSolved = true;
      justSolved = true;
      if (!solvedMissionIds.includes(mission.id)) {
        solvedMissionIds = [...solvedMissionIds, mission.id];
        score += mission.points;
        streak += 1;
      }
    }
  }

  return {
    justSolved,
    nextState: {
      ...state,
      switchA: nextA,
      switchB: nextB,
      output: nextOut,
      movesOnLevel: state.movesOnLevel + 1,
      levelSolved,
      score,
      streak,
      solvedMissionIds,
      wrongGuessGate: null,
      mysteryTestedPairs: testedPairs,
    },
  };
}

export function submitMysteryGuess(
  state: LogicLabState,
  guessedGate: LogicGateType
): { nextState: LogicLabState; correct: boolean } {
  if (state.mode !== 'game' || state.levelSolved) {
    return { nextState: state, correct: false };
  }
  const mission = LOGIC_MISSIONS[state.levelIndex];
  if (!mission || mission.kind !== 'mystery') {
    return { nextState: state, correct: false };
  }

  if (guessedGate === mission.gate) {
    const alreadySolved = state.solvedMissionIds.includes(mission.id);
    return {
      correct: true,
      nextState: {
        ...state,
        levelSolved: true,
        wrongGuessGate: null,
        score: alreadySolved ? state.score : state.score + mission.points,
        streak: alreadySolved ? state.streak : state.streak + 1,
        solvedMissionIds: alreadySolved
          ? state.solvedMissionIds
          : [...state.solvedMissionIds, mission.id],
      },
    };
  }

  return {
    correct: false,
    nextState: {
      ...state,
      streak: 0,
      wrongGuessGate: guessedGate,
    },
  };
}
