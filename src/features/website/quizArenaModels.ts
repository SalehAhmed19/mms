import * as THREE from 'three';

/**
 * Zero-dependency Web Audio synthesizer for game-show chimes,
 * streak-climbing correct dings, playful wrong buzz, and victory fanfare.
 */
export class QuizArenaAudio {
  private ctx: AudioContext | null = null;
  public muted = false;

  public unlock() {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) this.ctx = new AudioCtx();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  private tone(
    f0: number,
    f1: number,
    dur: number,
    type: OscillatorType,
    vol: number,
    delay = 0
  ) {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(f0, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, f1), now + dur);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(vol, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  public playStart() {
    this.tone(440, 440, 0.1, 'triangle', 0.1, 0);
    this.tone(554.37, 554.37, 0.1, 'triangle', 0.1, 0.08);
    this.tone(659.25, 880, 0.18, 'sine', 0.11, 0.16);
  }

  public playCorrect(streak: number) {
    const mult = Math.pow(1.06, Math.min(6, Math.max(0, streak - 1)));
    this.tone(523.25 * mult, 659.25 * mult, 0.12, 'triangle', 0.11, 0);
    this.tone(783.99 * mult, 1046.5 * mult, 0.2, 'sine', 0.11, 0.09);
  }

  public playWrong() {
    this.tone(280, 190, 0.18, 'sawtooth', 0.07, 0);
    this.tone(210, 150, 0.2, 'triangle', 0.08, 0.1);
  }

  public playFinish() {
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    notes.forEach((n, idx) => {
      this.tone(n, n * 1.01, idx === 4 ? 0.36 : 0.12, 'triangle', 0.11, idx * 0.085);
    });
  }
}

export function createQuizArenaBackdrop(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0.0, '#1E1B4B');
  grad.addColorStop(0.38, '#3730A3');
  grad.addColorStop(0.74, '#6366F1');
  grad.addColorStop(1.0, '#C7D2FE');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 512);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createStageDeckTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#F8FAFC';
  ctx.fillRect(0, 0, 512, 512);

  // Radial game-show stage rings
  const cx = 256;
  const cy = 256;
  const rings: Array<[number, string]> = [
    [244, '#E0E7FF'],
    [206, '#FFFFFF'],
    [154, '#FEF3C7'],
    [116, '#FFFFFF'],
    [72, '#EEF2FF'],
  ];
  for (const [r, color] of rings) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
  }

  // Crisp gold accent circles
  ctx.strokeStyle = '#F59E0B';
  ctx.lineWidth = 5;
  for (const r of [232, 152, 74]) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Subtle radial sector rays
  ctx.strokeStyle = 'rgba(99, 102, 241, 0.16)';
  ctx.lineWidth = 3;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * 74, cy + Math.sin(a) * 74);
    ctx.lineTo(cx + Math.cos(a) * 232, cy + Math.sin(a) * 232);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, maxAnisotropy);
  return tex;
}

export interface ProfessorOwlRig {
  group: THREE.Group;
  wingLeft: THREE.Group;
  wingRight: THREE.Group;
  headGroup: THREE.Group;
  dispose: () => void;
}

/**
 * Composite 10-part 3D Scholarly Owl-Bot Mascot (grounded at y = 0).
 */
export function createProfessorOwlRig(): ProfessorOwlRig {
  const group = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];

  const bodyMat = new THREE.MeshStandardMaterial({
    color: 0x4f46e5,
    roughness: 0.36,
    metalness: 0.14,
  });
  const bellyMat = new THREE.MeshStandardMaterial({
    color: 0xfffbeb,
    roughness: 0.62,
    metalness: 0.04,
  });
  const coralWingMat = new THREE.MeshStandardMaterial({
    color: 0xff5a36,
    roughness: 0.34,
    metalness: 0.16,
  });
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    roughness: 0.22,
    metalness: 0.84,
  });
  const capMat = new THREE.MeshStandardMaterial({
    color: 0x1e1b4b,
    roughness: 0.45,
    metalness: 0.15,
  });
  const eyeWhiteMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.2,
    metalness: 0.05,
  });
  const pupilMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.1,
    metalness: 0.4,
  });

  // 1. Two Gold Feet seated at y = 0.06
  const footGeo = new THREE.SphereGeometry(0.18, 12, 10);
  footGeo.scale(1.15, 0.55, 1.35);
  const footL = new THREE.Mesh(footGeo, goldMat);
  footL.position.set(-0.28, 0.09, 0.12);
  const footR = new THREE.Mesh(footGeo, goldMat);
  footR.position.set(0.28, 0.09, 0.12);
  group.add(footL, footR);

  // 2. Plump Scholarly Torso
  const torsoGeo = new THREE.SphereGeometry(0.76, 22, 18);
  torsoGeo.scale(0.95, 1.08, 0.88);
  const torso = new THREE.Mesh(torsoGeo, bodyMat);
  torso.position.y = 0.84;
  torso.castShadow = true;
  group.add(torso);

  // 3. Cream Belly Crest
  const bellyGeo = new THREE.SphereGeometry(0.56, 18, 14);
  bellyGeo.scale(0.92, 1.0, 0.55);
  const belly = new THREE.Mesh(bellyGeo, bellyMat);
  belly.position.set(0, 0.78, 0.42);
  group.add(belly);

  // 4. Articulated Coral Wings (Left & Right)
  const wingGeo = new THREE.SphereGeometry(0.42, 16, 12);
  wingGeo.scale(0.38, 1.15, 0.72);

  const wingLeft = new THREE.Group();
  wingLeft.position.set(-0.68, 0.96, 0);
  const wingLMesh = new THREE.Mesh(wingGeo, coralWingMat);
  wingLMesh.position.set(-0.12, -0.18, 0);
  wingLMesh.rotation.z = 0.28;
  wingLMesh.castShadow = true;
  wingLeft.add(wingLMesh);
  group.add(wingLeft);

  const wingRight = new THREE.Group();
  wingRight.position.set(0.68, 0.96, 0);
  const wingRMesh = new THREE.Mesh(wingGeo, coralWingMat);
  wingRMesh.position.set(0.12, -0.18, 0);
  wingRMesh.rotation.z = -0.28;
  wingRMesh.castShadow = true;
  wingRight.add(wingRMesh);
  group.add(wingRight);

  // 5. Expressive Head Group (Eyes + Gold Glasses + Beak + Graduation Cap)
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 1.62, 0.04);

  const headGeo = new THREE.SphereGeometry(0.62, 22, 18);
  headGeo.scale(1.06, 0.92, 0.96);
  const head = new THREE.Mesh(headGeo, bodyMat);
  head.castShadow = true;
  headGroup.add(head);

  // Twin Expressive Eyes + Gold Glasses Frames
  const eyeGeo = new THREE.SphereGeometry(0.21, 16, 14);
  const pupilGeo = new THREE.SphereGeometry(0.11, 12, 10);
  const glassesGeo = new THREE.TorusGeometry(0.23, 0.032, 10, 24);
  for (const sx of [-0.25, 0.25]) {
    const eye = new THREE.Mesh(eyeGeo, eyeWhiteMat);
    eye.position.set(sx, 0.06, 0.48);
    headGroup.add(eye);

    const pupil = new THREE.Mesh(pupilGeo, pupilMat);
    pupil.position.set(sx, 0.06, 0.62);
    headGroup.add(pupil);

    const frame = new THREE.Mesh(glassesGeo, goldMat);
    frame.position.set(sx, 0.06, 0.56);
    headGroup.add(frame);
  }

  // Golden Beak
  const beakGeo = new THREE.ConeGeometry(0.13, 0.28, 6);
  beakGeo.rotateX(Math.PI / 2);
  const beak = new THREE.Mesh(beakGeo, goldMat);
  beak.position.set(0, -0.09, 0.66);
  headGroup.add(beak);

  // Graduation Mortarboard Cap + Tassel
  const capBaseGeo = new THREE.CylinderGeometry(0.36, 0.4, 0.16, 16);
  const capBase = new THREE.Mesh(capBaseGeo, capMat);
  capBase.position.y = 0.54;
  headGroup.add(capBase);

  const capBoardGeo = new THREE.BoxGeometry(0.88, 0.06, 0.88);
  const capBoard = new THREE.Mesh(capBoardGeo, capMat);
  capBoard.position.y = 0.64;
  capBoard.rotation.y = Math.PI / 4;
  capBoard.castShadow = true;
  headGroup.add(capBoard);

  const tasselGeo = new THREE.SphereGeometry(0.08, 10, 10);
  const tassel = new THREE.Mesh(tasselGeo, goldMat);
  tassel.position.set(0.46, 0.56, 0.06);
  headGroup.add(tassel);

  group.add(headGroup);

  disposables.push(
    footGeo,
    torsoGeo,
    bellyGeo,
    wingGeo,
    headGeo,
    eyeGeo,
    pupilGeo,
    glassesGeo,
    beakGeo,
    capBaseGeo,
    capBoardGeo,
    tasselGeo,
    bodyMat,
    bellyMat,
    coralWingMat,
    goldMat,
    capMat,
    eyeWhiteMat,
    pupilMat
  );

  return {
    group,
    wingLeft,
    wingRight,
    headGroup,
    dispose: () => disposables.forEach((d) => d.dispose()),
  };
}

export interface GoldenTrophyRig {
  group: THREE.Group;
  starCrown: THREE.Mesh;
  dispose: () => void;
}

/**
 * Composite 6-part Golden Mentorium Trophy Cup (LatheGeometry chalice + handles + star crown).
 */
export function createGoldenTrophyRig(): GoldenTrophyRig {
  const group = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];

  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xfbbf24,
    emissive: 0xd97706,
    emissiveIntensity: 0.22,
    roughness: 0.18,
    metalness: 0.9,
  });
  const baseMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.35,
    metalness: 0.3,
  });

  // 1. Octagonal Pedestal Base
  const pedGeo = new THREE.CylinderGeometry(0.42, 0.52, 0.34, 8);
  const ped = new THREE.Mesh(pedGeo, baseMat);
  ped.position.y = 0.17;
  group.add(ped);

  // 2. Sculpted LatheGeometry Chalice Cup
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.01, 0.34),
    new THREE.Vector2(0.32, 0.36),
    new THREE.Vector2(0.14, 0.55),
    new THREE.Vector2(0.12, 0.85),
    new THREE.Vector2(0.38, 1.15),
    new THREE.Vector2(0.48, 1.56),
    new THREE.Vector2(0.52, 1.72),
    new THREE.Vector2(0.44, 1.72),
    new THREE.Vector2(0.36, 1.24),
    new THREE.Vector2(0.01, 1.05),
  ];
  const cupGeo = new THREE.LatheGeometry(pts, 24);
  const cup = new THREE.Mesh(cupGeo, goldMat);
  cup.castShadow = true;
  group.add(cup);

  // 3. Twin Trophy Handles
  const handleGeo = new THREE.TorusGeometry(0.24, 0.045, 8, 18, Math.PI);
  const handleL = new THREE.Mesh(handleGeo, goldMat);
  handleL.position.set(-0.46, 1.38, 0);
  handleL.rotation.z = Math.PI / 2;
  const handleR = new THREE.Mesh(handleGeo, goldMat);
  handleR.position.set(0.46, 1.38, 0);
  handleR.rotation.z = -Math.PI / 2;
  group.add(handleL, handleR);

  // 4. Floating Golden Star Gem Crown
  const starGeo = new THREE.OctahedronGeometry(0.24, 0);
  const starCrown = new THREE.Mesh(starGeo, goldMat);
  starCrown.position.y = 2.08;
  group.add(starCrown);

  disposables.push(pedGeo, cupGeo, handleGeo, starGeo, goldMat, baseMat);

  return {
    group,
    starCrown,
    dispose: () => disposables.forEach((d) => d.dispose()),
  };
}
