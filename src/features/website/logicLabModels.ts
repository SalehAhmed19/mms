import * as THREE from 'three';
import { LOGIC_GATE_CATALOG, type LogicGateType } from '../../lib/logicGateEngine';

/**
 * Zero-dependency Web Audio synthesizer for crisp tactile switch clacks,
 * warm bulb chimes, mission celebration fanfares, and mystery quiz feedback.
 */
export class LogicLabAudio {
  private ctx: AudioContext | null = null;
  public muted = false;

  public unlock() {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  private playTone(
    freqStart: number,
    freqEnd: number,
    duration: number,
    type: OscillatorType,
    gainPeak: number,
    delay = 0
  ) {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), now + duration);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(gainPeak, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  public playSwitch(isOn: boolean) {
    if (isOn) {
      this.playTone(320, 620, 0.065, 'triangle', 0.11);
      this.playTone(900, 1280, 0.04, 'sine', 0.05, 0.015);
    } else {
      this.playTone(540, 260, 0.065, 'triangle', 0.1);
    }
  }

  public playBulbOn() {
    this.playTone(523.25, 659.25, 0.14, 'sine', 0.08, 0.03);
    this.playTone(783.99, 1046.5, 0.18, 'triangle', 0.06, 0.08);
  }

  public playMissionSolved() {
    this.playTone(523.25, 523.25, 0.12, 'triangle', 0.11, 0);
    this.playTone(659.25, 659.25, 0.12, 'triangle', 0.11, 0.09);
    this.playTone(783.99, 783.99, 0.14, 'triangle', 0.12, 0.18);
    this.playTone(1046.5, 1174.66, 0.28, 'sine', 0.13, 0.27);
  }

  public playWrongGuess() {
    this.playTone(260, 180, 0.18, 'sawtooth', 0.07, 0);
    this.playTone(200, 145, 0.2, 'triangle', 0.08, 0.12);
  }
}

export function createSoftSkyBackdrop(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0.0, '#1E293B');
  grad.addColorStop(0.36, '#334155');
  grad.addColorStop(0.68, '#475569');
  grad.addColorStop(1.0, '#94A3B8');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 512);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createDeskWoodTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#F5EDE2';
  ctx.fillRect(0, 0, 512, 512);

  // Subtle warm studio wood-grain bands
  for (let i = 0; i < 42; i++) {
    const y = (i / 42) * 512;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(214, 189, 158, 0.16)' : 'rgba(255, 255, 255, 0.18)';
    ctx.fillRect(0, y, 512, 4 + (i % 3) * 2);
  }

  // Subtle drafting mat micro-dots
  ctx.fillStyle = 'rgba(148, 163, 184, 0.22)';
  for (let x = 24; x < 512; x += 32) {
    for (let y = 24; y < 512; y += 32) {
      ctx.beginPath();
      ctx.arc(x, y, 1.4, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 2);
  tex.anisotropy = Math.min(8, maxAnisotropy);
  return tex;
}

export function createPcbTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  // Rich satin electronics PCB navy-slate
  ctx.fillStyle = '#14213D';
  ctx.fillRect(0, 0, 1024, 512);

  // Subtle copper trace grid
  ctx.strokeStyle = 'rgba(99, 179, 237, 0.11)';
  ctx.lineWidth = 2;
  for (let x = 32; x < 1024; x += 32) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 512);
    ctx.stroke();
  }
  for (let y = 32; y < 512; y += 32) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(1024, y);
    ctx.stroke();
  }

  // Decorative PCB gold silkscreen border
  ctx.strokeStyle = 'rgba(251, 191, 36, 0.42)';
  ctx.lineWidth = 4;
  ctx.strokeRect(22, 22, 980, 468);

  // Silkscreen section labels positioned clear above the hardware footprints
  ctx.fillStyle = 'rgba(248, 250, 252, 0.85)';
  ctx.font = '700 20px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('INPUT SWITCHES', 185, 42);
  ctx.fillText('LOGIC GATE IC', 512, 42);
  ctx.fillText('OUTPUT LAMP', 842, 42);

  // Gold solder pad rings along corners
  ctx.strokeStyle = '#F59E0B';
  ctx.lineWidth = 3;
  for (const [cx, cy] of [
    [48, 48],
    [976, 48],
    [48, 464],
    [976, 464],
  ]) {
    ctx.beginPath();
    ctx.arc(cx, cy, 10, 0, Math.PI * 2);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, maxAnisotropy);
  return tex;
}

function createSwitchPlateTexture(label: 'A' | 'B', maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0F172A';
  ctx.fillRect(0, 0, 256, 128);
  ctx.strokeStyle = label === 'A' ? '#FF5A36' : '#6366F1';
  ctx.lineWidth = 6;
  ctx.strokeRect(6, 6, 244, 116);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 50px "Bricolage Grotesque", "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`SWITCH ${label}`, 128, 54);

  ctx.fillStyle = '#94A3B8';
  ctx.font = '700 22px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('OFF (0)  /  ON (1)', 128, 98);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, maxAnisotropy);
  return tex;
}

/**
 * Draws the standard IEEE schematic symbol + formula onto the 3D microchip top face.
 */
function paintChipTopCanvas(
  canvas: HTMLCanvasElement,
  gate: LogicGateType,
  isMystery: boolean,
  isHigh: boolean
) {
  const ctx = canvas.getContext('2d')!;
  const w = canvas.width;
  const h = canvas.height;
  const meta = LOGIC_GATE_CATALOG[gate];
  const accent = isMystery ? '#F59E0B' : meta.accentHex;

  ctx.fillStyle = '#0F172A';
  ctx.fillRect(0, 0, w, h);

  // Inner chamfered frame
  ctx.strokeStyle = isHigh ? '#34D399' : accent;
  ctx.lineWidth = 10;
  ctx.strokeRect(18, 18, w - 36, h - 36);

  // Subtle corner pin-1 orientation dot
  ctx.fillStyle = '#F59E0B';
  ctx.beginPath();
  ctx.arc(46, 46, 10, 0, Math.PI * 2);
  ctx.fill();

  if (isMystery) {
    // Mystery Gate Detective '?' Emblem
    ctx.fillStyle = '#FDE68A';
    ctx.font = '800 175px "Bricolage Grotesque", "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('?', w / 2, h / 2 - 22);

    ctx.fillStyle = '#FBBF24';
    ctx.font = '800 42px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('MYSTERY GATE', w / 2, h - 78);
    return;
  }

  // Draw crisp IEEE Logic Gate Schematic Symbol in the center
  ctx.save();
  ctx.strokeStyle = isHigh ? '#6EE7B7' : '#F8FAFC';
  ctx.fillStyle = isHigh ? 'rgba(16, 185, 129, 0.22)' : 'rgba(99, 102, 241, 0.16)';
  ctx.lineWidth = 12;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const cx = w / 2;
  const cy = h / 2 - 42;

  // Input lead stubs
  ctx.beginPath();
  if (gate === 'NOT') {
    ctx.moveTo(cx - 145, cy);
    ctx.lineTo(cx - 75, cy);
  } else {
    ctx.moveTo(cx - 145, cy - 36);
    ctx.lineTo(cx - 78, cy - 36);
    ctx.moveTo(cx - 145, cy + 36);
    ctx.lineTo(cx - 78, cy + 36);
  }
  ctx.stroke();

  // Gate body
  const hasBubble = gate === 'NOT' || gate === 'NAND' || gate === 'NOR' || gate === 'XNOR';
  if (gate === 'AND' || gate === 'NAND') {
    ctx.beginPath();
    ctx.moveTo(cx - 82, cy - 68);
    ctx.lineTo(cx - 4, cy - 68);
    ctx.arc(cx - 4, cy, 68, -Math.PI / 2, Math.PI / 2);
    ctx.lineTo(cx - 82, cy + 68);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (gate === 'NOT') {
    ctx.beginPath();
    ctx.moveTo(cx - 76, cy - 64);
    ctx.lineTo(cx + 58, cy);
    ctx.lineTo(cx - 76, cy + 64);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else {
    // OR / NOR / XOR / XNOR curved shield
    if (gate === 'XOR' || gate === 'XNOR') {
      ctx.beginPath();
      ctx.moveTo(cx - 102, cy - 66);
      ctx.quadraticCurveTo(cx - 66, cy, cx - 102, cy + 66);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(cx - 80, cy - 68);
    ctx.quadraticCurveTo(cx - 44, cy, cx - 80, cy + 68);
    ctx.quadraticCurveTo(cx + 20, cy + 66, cx + 68, cy);
    ctx.quadraticCurveTo(cx + 20, cy - 66, cx - 80, cy - 68);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // Inversion bubble & output lead
  if (hasBubble) {
    ctx.beginPath();
    ctx.arc(cx + 84, cy, 15, 0, Math.PI * 2);
    ctx.fillStyle = '#0F172A';
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx + 99, cy);
    ctx.lineTo(cx + 150, cy);
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.moveTo(cx + 68, cy);
    ctx.lineTo(cx + 150, cy);
    ctx.stroke();
  }
  ctx.restore();

  // Bold Gate Name + Formula
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 58px "Bricolage Grotesque", "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(gate, cx, h - 118);

  ctx.fillStyle = isHigh ? '#6EE7B7' : '#CBD5E1';
  ctx.font = '700 34px "JetBrains Mono", monospace';
  ctx.fillText(meta.formula, cx, h - 62);
}

export interface ToggleSwitchRig {
  group: THREE.Group;
  leverPivot: THREE.Group;
  knobMat: THREE.MeshStandardMaterial;
  ledMat: THREE.MeshStandardMaterial;
  hitMesh: THREE.Mesh;
  currentAngle: number;
  dispose: () => void;
}

/**
 * Composite 7-part mechanical toggle switch grounded at y = 0.
 */
export function createToggleSwitchRig(
  label: 'A' | 'B',
  maxAnisotropy: number
): ToggleSwitchRig {
  const group = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];

  const baseMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    roughness: 0.34,
    metalness: 0.62,
  });
  const housingMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.58,
    metalness: 0.25,
  });
  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    roughness: 0.24,
    metalness: 0.85,
  });
  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    roughness: 0.16,
    metalness: 0.9,
  });
  const knobMat = new THREE.MeshStandardMaterial({
    color: 0xff5a36,
    emissive: 0x7c2d12,
    emissiveIntensity: 0.2,
    roughness: 0.24,
    metalness: 0.15,
  });
  const ledMat = new THREE.MeshStandardMaterial({
    color: 0x475569,
    emissive: 0x10b981,
    emissiveIntensity: 0.0,
    roughness: 0.2,
    metalness: 0.1,
  });

  // 1. Anodized baseplate
  const baseGeo = new THREE.BoxGeometry(1.75, 0.2, 1.38);
  const base = new THREE.Mesh(baseGeo, baseMat);
  base.position.y = 0.1;
  base.castShadow = true;
  base.receiveShadow = true;
  group.add(base);

  // 2. Dark recessed switch bezel
  const bezelGeo = new THREE.BoxGeometry(1.15, 0.18, 0.85);
  const bezel = new THREE.Mesh(bezelGeo, housingMat);
  bezel.position.set(0, 0.24, -0.05);
  bezel.castShadow = true;
  group.add(bezel);

  // 3. 4 Brass mounting screws
  const screwGeo = new THREE.CylinderGeometry(0.06, 0.06, 0.06, 8);
  for (const [sx, sz] of [
    [-0.72, -0.52],
    [0.72, -0.52],
    [-0.72, 0.52],
    [0.72, 0.52],
  ]) {
    const screw = new THREE.Mesh(screwGeo, brassMat);
    screw.position.set(sx, 0.21, sz);
    group.add(screw);
  }

  // 4. Articulated Lever Pivot + Bat Handle + Glossy Ball Tip
  const leverPivot = new THREE.Group();
  leverPivot.position.set(0, 0.3, -0.05);

  const collarGeo = new THREE.CylinderGeometry(0.18, 0.24, 0.16, 14);
  const collar = new THREE.Mesh(collarGeo, brassMat);
  collar.position.y = 0.04;
  leverPivot.add(collar);

  const stemGeo = new THREE.CylinderGeometry(0.075, 0.09, 0.72, 12);
  const stem = new THREE.Mesh(stemGeo, chromeMat);
  stem.position.y = 0.42;
  stem.castShadow = true;
  leverPivot.add(stem);

  const ballGeo = new THREE.SphereGeometry(0.22, 18, 14);
  const ball = new THREE.Mesh(ballGeo, knobMat);
  ball.position.y = 0.82;
  ball.castShadow = true;
  leverPivot.add(ball);

  group.add(leverPivot);

  // 5. LED Indicator Jewel Ring
  const ledGeo = new THREE.SphereGeometry(0.12, 14, 12);
  const led = new THREE.Mesh(ledGeo, ledMat);
  led.position.set(0.58, 0.27, -0.36);
  group.add(led);

  // 6. Front engraved nameplate (SWITCH A / B)
  const plateTex = createSwitchPlateTexture(label, maxAnisotropy);
  const plateGeo = new THREE.PlaneGeometry(1.18, 0.52);
  const plateMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: plateTex,
    roughness: 0.45,
    metalness: 0.1,
  });
  const plate = new THREE.Mesh(plateGeo, plateMat);
  plate.rotation.x = -Math.PI / 2.55;
  plate.position.set(0, 0.22, 0.54);
  group.add(plate);

  // 7. Enlarged invisible hit box for effortless direct 3D clicking
  const hitGeo = new THREE.BoxGeometry(2.05, 1.5, 1.75);
  const hitMat = new THREE.MeshBasicMaterial({ visible: false });
  const hitMesh = new THREE.Mesh(hitGeo, hitMat);
  hitMesh.position.set(0, 0.65, 0);
  hitMesh.userData.switchId = label;
  group.add(hitMesh);

  disposables.push(
    baseGeo,
    bezelGeo,
    screwGeo,
    collarGeo,
    stemGeo,
    ballGeo,
    ledGeo,
    plateGeo,
    plateTex,
    plateMat,
    hitGeo,
    hitMat,
    baseMat,
    housingMat,
    brassMat,
    chromeMat,
    knobMat,
    ledMat
  );

  return {
    group,
    leverPivot,
    knobMat,
    ledMat,
    hitMesh,
    currentAngle: -0.52,
    dispose: () => disposables.forEach((d) => d.dispose()),
  };
}

export interface LogicChipRig {
  group: THREE.Group;
  haloMat: THREE.MeshStandardMaterial;
  updateGateFace: (gate: LogicGateType, isMystery: boolean, isHigh: boolean) => void;
  dispose: () => void;
}

/**
 * Composite 8-part 3D DIP Logic Gate Microchip with live schematic top face.
 */
export function createLogicChipRig(maxAnisotropy: number): LogicChipRig {
  const group = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];

  const bodyMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.55,
    metalness: 0.2,
  });
  const goldPinMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    roughness: 0.22,
    metalness: 0.88,
  });
  const socketMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.72,
    metalness: 0.15,
  });
  const haloMat = new THREE.MeshStandardMaterial({
    color: 0x6366f1,
    emissive: 0x6366f1,
    emissiveIntensity: 0.45,
    roughness: 0.2,
    metalness: 0.2,
  });

  // 1. Socket base seated flush on PCB
  const socketGeo = new THREE.BoxGeometry(2.68, 0.16, 2.38);
  const socket = new THREE.Mesh(socketGeo, socketMat);
  socket.position.y = 0.08;
  socket.receiveShadow = true;
  group.add(socket);

  // 2. Luminous accent halo rim
  const haloGeo = new THREE.BoxGeometry(2.52, 0.12, 2.22);
  const halo = new THREE.Mesh(haloGeo, haloMat);
  halo.position.y = 0.2;
  group.add(halo);

  // 3. Main sculpted ceramic chip block
  const chipGeo = new THREE.BoxGeometry(2.38, 0.48, 2.08);
  const chip = new THREE.Mesh(chipGeo, bodyMat);
  chip.position.y = 0.46;
  chip.castShadow = true;
  chip.receiveShadow = true;
  group.add(chip);

  // 4. 8 Metallic Gold Gull-Wing IC Legs (4 left, 4 right)
  const legVertGeo = new THREE.BoxGeometry(0.12, 0.36, 0.16);
  const legFootGeo = new THREE.BoxGeometry(0.28, 0.08, 0.16);
  const pinZs = [-0.72, -0.24, 0.24, 0.72];
  for (const side of [-1, 1]) {
    for (const pz of pinZs) {
      const legV = new THREE.Mesh(legVertGeo, goldPinMat);
      legV.position.set(side * 1.25, 0.22, pz);
      group.add(legV);
      const legF = new THREE.Mesh(legFootGeo, goldPinMat);
      legF.position.set(side * 1.34, 0.05, pz);
      group.add(legF);
    }
  }

  // 5. Dynamic Procedural CanvasTexture Top Face
  const faceCanvas = document.createElement('canvas');
  faceCanvas.width = 512;
  faceCanvas.height = 512;
  const faceTex = new THREE.CanvasTexture(faceCanvas);
  faceTex.colorSpace = THREE.SRGBColorSpace;
  faceTex.anisotropy = Math.min(8, maxAnisotropy);

  const faceGeo = new THREE.PlaneGeometry(2.2, 1.92);
  faceGeo.rotateX(-Math.PI / 2);
  const faceMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: faceTex,
    roughness: 0.35,
    metalness: 0.12,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const faceMesh = new THREE.Mesh(faceGeo, faceMat);
  faceMesh.position.y = 0.715;
  group.add(faceMesh);

  const updateGateFace = (gate: LogicGateType, isMystery: boolean, isHigh: boolean) => {
    paintChipTopCanvas(faceCanvas, gate, isMystery, isHigh);
    faceTex.needsUpdate = true;
    const accent = isHigh ? 0x10b981 : new THREE.Color(isMystery ? '#F59E0B' : LOGIC_GATE_CATALOG[gate].accentHex).getHex();
    haloMat.color.setHex(accent);
    haloMat.emissive.setHex(accent);
    haloMat.emissiveIntensity = isHigh ? 1.15 : 0.38;
  };

  updateGateFace('AND', false, false);

  disposables.push(
    socketGeo,
    haloGeo,
    chipGeo,
    legVertGeo,
    legFootGeo,
    faceGeo,
    faceTex,
    faceMat,
    bodyMat,
    goldPinMat,
    socketMat,
    haloMat
  );

  return {
    group,
    haloMat,
    updateGateFace,
    dispose: () => disposables.forEach((d) => d.dispose()),
  };
}

export interface LightBulbRig {
  group: THREE.Group;
  filamentMat: THREE.MeshStandardMaterial;
  coreMat: THREE.MeshStandardMaterial;
  glowSphere: THREE.Mesh;
  glowMat: THREE.MeshBasicMaterial;
  bulbLight: THREE.PointLight;
  dispose: () => void;
}

/**
 * Composite 8-part 3D Edison Glass Filament Bulb with real warm PointLight illumination.
 */
export function createLightBulbRig(): LightBulbRig {
  const group = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];

  const baseSlateMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.55,
    metalness: 0.35,
  });
  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    roughness: 0.24,
    metalness: 0.86,
  });
  const ceramicMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    roughness: 0.42,
    metalness: 0.05,
  });
  const filamentMat = new THREE.MeshStandardMaterial({
    color: 0x475569,
    emissive: 0xfbbf24,
    emissiveIntensity: 0.0,
    roughness: 0.2,
    metalness: 0.5,
  });
  const coreMat = new THREE.MeshStandardMaterial({
    color: 0x64748b,
    emissive: 0xfef08a,
    emissiveIntensity: 0.0,
    roughness: 0.15,
    metalness: 0.1,
  });

  // 1. Octagonal Mounting Pedestal
  const pedGeo = new THREE.CylinderGeometry(0.84, 0.96, 0.26, 8);
  const ped = new THREE.Mesh(pedGeo, baseSlateMat);
  ped.position.y = 0.13;
  ped.castShadow = true;
  ped.receiveShadow = true;
  group.add(ped);

  // 2. Porcelain Insulator Collar
  const collarGeo = new THREE.CylinderGeometry(0.58, 0.66, 0.18, 20);
  const collar = new THREE.Mesh(collarGeo, ceramicMat);
  collar.position.y = 0.34;
  group.add(collar);

  // 3. Ribbed Brass Edison Socket (main body + 2 decorative thread rings)
  const screwGeo = new THREE.CylinderGeometry(0.42, 0.44, 0.44, 20);
  const screw = new THREE.Mesh(screwGeo, brassMat);
  screw.position.y = 0.62;
  screw.castShadow = true;
  group.add(screw);

  const threadGeo = new THREE.TorusGeometry(0.43, 0.04, 8, 24);
  threadGeo.rotateX(Math.PI / 2);
  for (const ty of [0.54, 0.7]) {
    const ring = new THREE.Mesh(threadGeo, brassMat);
    ring.position.y = ty;
    group.add(ring);
  }

  // 4. Internal Twin Support Posts + Glowing Coiled Filament Ring
  const postGeo = new THREE.CylinderGeometry(0.028, 0.028, 0.65, 8);
  const postL = new THREE.Mesh(postGeo, brassMat);
  postL.position.set(-0.14, 1.15, 0);
  const postR = new THREE.Mesh(postGeo, brassMat);
  postR.position.set(0.14, 1.15, 0);
  group.add(postL, postR);

  const filGeo = new THREE.TorusGeometry(0.22, 0.045, 10, 24);
  const fil = new THREE.Mesh(filGeo, filamentMat);
  fil.position.set(0, 1.48, 0);
  group.add(fil);

  // 5. Inner Radiant Core
  const coreGeo = new THREE.SphereGeometry(0.24, 16, 14);
  const core = new THREE.Mesh(coreGeo, coreMat);
  core.position.set(0, 1.48, 0);
  group.add(core);

  // 6. Sculpted Pear-Shaped Glass Dome (LatheGeometry, depthWrite: false)
  const bulbProfile: THREE.Vector2[] = [
    new THREE.Vector2(0.4, 0.82),
    new THREE.Vector2(0.46, 0.96),
    new THREE.Vector2(0.68, 1.24),
    new THREE.Vector2(0.76, 1.54),
    new THREE.Vector2(0.7, 1.84),
    new THREE.Vector2(0.48, 2.08),
    new THREE.Vector2(0.22, 2.2),
    new THREE.Vector2(0.01, 2.23),
  ];
  const glassGeo = new THREE.LatheGeometry(bulbProfile, 26);
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0xfffbeb,
    roughness: 0.08,
    metalness: 0.05,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
  });
  const glass = new THREE.Mesh(glassGeo, glassMat);
  glass.renderOrder = 2;
  group.add(glass);

  // 7. Outer Soft Volumetric Glow Halo Sphere (scales up when ON!)
  const glowGeo = new THREE.SphereGeometry(1.18, 20, 16);
  const glowMat = new THREE.MeshBasicMaterial({
    color: 0xfbbf24,
    transparent: true,
    opacity: 0.0,
    depthWrite: false,
  });
  const glowSphere = new THREE.Mesh(glowGeo, glowMat);
  glowSphere.position.set(0, 1.52, 0);
  glowSphere.renderOrder = 3;
  group.add(glowSphere);

  // 8. Real Dynamic PointLight bathing the 3D PCB in golden glow when lit
  const bulbLight = new THREE.PointLight(0xfbbf24, 0, 12, 1.6);
  bulbLight.position.set(0, 1.85, 0.25);
  group.add(bulbLight);

  disposables.push(
    pedGeo,
    collarGeo,
    screwGeo,
    threadGeo,
    postGeo,
    filGeo,
    coreGeo,
    glassGeo,
    glowGeo,
    baseSlateMat,
    brassMat,
    ceramicMat,
    filamentMat,
    coreMat,
    glassMat,
    glowMat
  );

  return {
    group,
    filamentMat,
    coreMat,
    glowSphere,
    glowMat,
    bulbLight,
    dispose: () => disposables.forEach((d) => d.dispose()),
  };
}

export interface CircuitWireRig {
  group: THREE.Group;
  curve: THREE.CatmullRomCurve3;
  wireMat: THREE.MeshStandardMaterial;
  pulses: THREE.Mesh[];
  updateSignal: (isHigh: boolean, elapsed: number) => void;
  dispose: () => void;
}

/**
 * Curved 3D Circuit Cable with traveling electric pulse orbs when energized (1).
 */
export function createCircuitWireRig(
  controlPoints: THREE.Vector3[],
  activeColorHex: number
): CircuitWireRig {
  const group = new THREE.Group();
  const curve = new THREE.CatmullRomCurve3(controlPoints);
  const tubeGeo = new THREE.TubeGeometry(curve, 28, 0.075, 10, false);
  const wireMat = new THREE.MeshStandardMaterial({
    color: 0x475569,
    emissive: activeColorHex,
    emissiveIntensity: 0.0,
    roughness: 0.42,
    metalness: 0.3,
  });
  const tube = new THREE.Mesh(tubeGeo, wireMat);
  tube.castShadow = true;
  group.add(tube);

  const pulseGeo = new THREE.SphereGeometry(0.13, 12, 10);
  const pulseMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
  const pulses: THREE.Mesh[] = [];
  for (let i = 0; i < 3; i++) {
    const p = new THREE.Mesh(pulseGeo, pulseMat);
    p.visible = false;
    group.add(p);
    pulses.push(p);
  }

  const tmpPos = new THREE.Vector3();

  const updateSignal = (isHigh: boolean, elapsed: number) => {
    if (isHigh) {
      wireMat.color.setHex(activeColorHex);
      wireMat.emissiveIntensity = 0.85 + Math.sin(elapsed * 7) * 0.15;
      for (let i = 0; i < pulses.length; i++) {
        const t = (elapsed * 0.85 + i / pulses.length) % 1;
        curve.getPointAt(t, tmpPos);
        pulses[i].position.copy(tmpPos);
        pulses[i].visible = true;
      }
    } else {
      wireMat.color.setHex(0x475569);
      wireMat.emissiveIntensity = 0.0;
      for (let i = 0; i < pulses.length; i++) {
        pulses[i].visible = false;
      }
    }
  };

  return {
    group,
    curve,
    wireMat,
    pulses,
    updateSignal,
    dispose: () => {
      tubeGeo.dispose();
      wireMat.dispose();
      pulseGeo.dispose();
      pulseMat.dispose();
    },
  };
}
