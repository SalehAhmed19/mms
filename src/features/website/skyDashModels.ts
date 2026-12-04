import * as THREE from "three";

/**
 * Zero-dependency procedural Web Audio synthesizer for Sky Dash 3D.
 * Produces pitch-varied joyful chimes, jump whooshes, and collision thumps.
 */
export class SkyDashAudio {
  private ctx: AudioContext | null = null;
  public muted = false;

  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === "undefined") return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public unlock() {
    this.ensureContext();
  }

  private playTone(
    freq: number,
    endFreq: number,
    duration: number,
    type: OscillatorType,
    volume: number,
    delay = 0,
  ) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(
      Math.max(40, endFreq),
      now + duration,
    );
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  public playLane() {
    const jitter = 0.94 + Math.random() * 0.12;
    this.playTone(340 * jitter, 460 * jitter, 0.08, "triangle", 0.06);
  }

  public playJump() {
    const jitter = 0.95 + Math.random() * 0.1;
    this.playTone(260 * jitter, 620 * jitter, 0.16, "sine", 0.1);
  }

  public playLand() {
    this.playTone(150, 75, 0.08, "triangle", 0.07);
  }

  public playStar(combo: number) {
    const semitone = Math.min(12, combo);
    const base = 523.25 * Math.pow(2, semitone / 12);
    this.playTone(base, base * 1.25, 0.14, "sine", 0.11);
    this.playTone(base * 1.5, base * 1.5, 0.11, "triangle", 0.06, 0.045);
  }

  public playBook() {
    this.playTone(523.25, 523.25, 0.14, "triangle", 0.11, 0);
    this.playTone(659.25, 659.25, 0.14, "triangle", 0.11, 0.06);
    this.playTone(783.99, 1046.5, 0.22, "sine", 0.12, 0.12);
  }

  public playShieldBreak() {
    this.playTone(620, 220, 0.2, "sawtooth", 0.08);
    this.playTone(880, 320, 0.16, "triangle", 0.07, 0.04);
  }

  public playHit() {
    this.playTone(190, 68, 0.22, "sawtooth", 0.12);
    this.playTone(125, 52, 0.26, "square", 0.07, 0.03);
  }

  public playGameOver() {
    this.playTone(392, 330, 0.2, "triangle", 0.1, 0);
    this.playTone(330, 261.6, 0.22, "triangle", 0.1, 0.14);
    this.playTone(261.6, 196, 0.34, "sine", 0.11, 0.3);
  }
}

export function createSkyBackdropTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 512;
  const ctx = canvas.getContext("2d")!;
  const grad = ctx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0.0, "#3B82F6");
  grad.addColorStop(0.32, "#60A5FA");
  grad.addColorStop(0.58, "#BAE6FD");
  grad.addColorStop(0.76, "#FEF3C7");
  grad.addColorStop(1.0, "#E0F2FE");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 512);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export function createTrackTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext("2d")!;

  // Rich soft lavender-slate deck so white hover pod & golden stars pop with high contrast
  ctx.fillStyle = "#E2E8F0";
  ctx.fillRect(0, 0, 512, 512);

  // Subtle horizontal plank joints for strong sense of speed
  ctx.fillStyle = "#CBD5E1";
  for (let y = 0; y < 512; y += 64) {
    ctx.fillRect(0, y, 512, 6);
  }

  // Colored outer edge safety stripes (coral & indigo)
  ctx.fillStyle = "#FF5A36";
  ctx.fillRect(0, 0, 24, 512);
  ctx.fillStyle = "#4F46E5";
  ctx.fillRect(488, 0, 24, 512);

  // Distinctly tinted 3-lane tracks for effortless lane readability
  ctx.fillStyle = "rgba(255, 90, 54, 0.11)";
  ctx.fillRect(26, 0, 146, 512);
  ctx.fillStyle = "rgba(99, 102, 241, 0.10)";
  ctx.fillRect(182, 0, 148, 512);
  ctx.fillStyle = "rgba(16, 185, 129, 0.11)";
  ctx.fillRect(340, 0, 146, 512);

  // High-contrast dashed lane divider lines
  ctx.fillStyle = "#FFFFFF";
  for (let y = 14; y < 512; y += 64) {
    ctx.fillRect(171, y, 10, 36);
    ctx.fillRect(331, y, 10, 36);
  }

  // Forward speed chevrons in center lane
  ctx.strokeStyle = "rgba(79, 70, 229, 0.28)";
  ctx.lineWidth = 7;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  for (let y = 96; y < 512; y += 256) {
    ctx.beginPath();
    ctx.moveTo(220, y + 28);
    ctx.lineTo(256, y);
    ctx.lineTo(292, y + 28);
    ctx.stroke();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(1, 14);
  texture.anisotropy = Math.min(8, maxAnisotropy);
  return texture;
}

export function createContactShadowMesh(): THREE.Mesh {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext("2d")!;
  const grad = ctx.createRadialGradient(64, 64, 8, 64, 64, 60);
  grad.addColorStop(0, "rgba(15, 23, 42, 0.48)");
  grad.addColorStop(0.6, "rgba(15, 23, 42, 0.18)");
  grad.addColorStop(1, "rgba(15, 23, 42, 0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);

  const tex = new THREE.CanvasTexture(canvas);
  const mat = new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    depthWrite: false,
  });
  const geo = new THREE.CircleGeometry(1.15, 24);
  geo.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = 0.02;
  return mesh;
}

/**
 * Composite 9-part 3D Hover-Jet Scholar Pod (bottom-center pivoted at y = 0).
 */
export function createHoverJetPod(): {
  group: THREE.Group;
  thrusterLeft: THREE.Mesh;
  thrusterRight: THREE.Mesh;
  shieldMesh: THREE.Mesh;
  bodyMaterials: THREE.MeshStandardMaterial[];
} {
  const group = new THREE.Group();
  const bodyMaterials: THREE.MeshStandardMaterial[] = [];

  const hullMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.42,
    metalness: 0.15,
  });
  const coralWingMat = new THREE.MeshStandardMaterial({
    color: 0xff5a36,
    roughness: 0.35,
    metalness: 0.2,
  });
  const canopyMat = new THREE.MeshStandardMaterial({
    color: 0x1e1b4b,
    roughness: 0.12,
    metalness: 0.78,
  });
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    roughness: 0.22,
    metalness: 0.85,
  });
  const indigoPodMat = new THREE.MeshStandardMaterial({
    color: 0x4f46e5,
    roughness: 0.55,
    metalness: 0.15,
  });
  const flameMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
  });

  bodyMaterials.push(hullMat, coralWingMat, indigoPodMat);

  // 1. Primary sculpted fuselage (LatheGeometry nose-to-tail)
  const hullPts = [
    new THREE.Vector2(0.01, -1.1),
    new THREE.Vector2(0.32, -0.7),
    new THREE.Vector2(0.52, -0.1),
    new THREE.Vector2(0.46, 0.55),
    new THREE.Vector2(0.28, 0.95),
    new THREE.Vector2(0.01, 1.05),
  ];
  const hullGeo = new THREE.LatheGeometry(hullPts, 18);
  hullGeo.rotateX(Math.PI / 2);
  const hull = new THREE.Mesh(hullGeo, hullMat);
  hull.scale.set(1, 0.68, 1);
  hull.position.set(0, 0.62, 0);
  hull.castShadow = true;
  group.add(hull);

  // 2. Glossy tinted cockpit canopy
  const canopyGeo = new THREE.SphereGeometry(0.36, 18, 14);
  const canopy = new THREE.Mesh(canopyGeo, canopyMat);
  canopy.scale.set(0.86, 0.62, 1.45);
  canopy.position.set(0, 0.88, -0.05);
  group.add(canopy);

  // 3 & 4. Swept beveled 3D coral wings (ExtrudeGeometry)
  const wingShape = new THREE.Shape();
  wingShape.moveTo(0, 0);
  wingShape.lineTo(0.88, -0.35);
  wingShape.lineTo(0.75, -0.62);
  wingShape.lineTo(0, -0.45);
  wingShape.closePath();
  const wingGeo = new THREE.ExtrudeGeometry(wingShape, {
    depth: 0.08,
    bevelEnabled: true,
    bevelThickness: 0.025,
    bevelSize: 0.02,
    bevelSegments: 2,
  });
  wingGeo.rotateX(-Math.PI / 2);

  const rightWing = new THREE.Mesh(wingGeo, coralWingMat);
  rightWing.position.set(0.32, 0.56, 0.32);
  rightWing.castShadow = true;
  group.add(rightWing);

  const leftWing = new THREE.Mesh(wingGeo, coralWingMat);
  leftWing.scale.x = -1;
  leftWing.position.set(-0.32, 0.56, 0.32);
  leftWing.castShadow = true;
  group.add(leftWing);

  // 5 & 6. Twin side indigo thruster pods
  const podGeo = new THREE.CylinderGeometry(0.14, 0.16, 0.68, 14);
  podGeo.rotateX(Math.PI / 2);
  const podL = new THREE.Mesh(podGeo, indigoPodMat);
  podL.position.set(-0.56, 0.54, 0.42);
  podL.castShadow = true;
  group.add(podL);

  const podR = new THREE.Mesh(podGeo, indigoPodMat);
  podR.position.set(0.56, 0.54, 0.42);
  podR.castShadow = true;
  group.add(podR);

  // 7 & 8. Glowing turbo exhaust cones
  const flameGeo = new THREE.ConeGeometry(0.11, 0.44, 12);
  flameGeo.rotateX(Math.PI / 2);
  const thrusterLeft = new THREE.Mesh(flameGeo, flameMat);
  thrusterLeft.position.set(-0.56, 0.54, 0.92);
  group.add(thrusterLeft);

  const thrusterRight = new THREE.Mesh(flameGeo, flameMat);
  thrusterRight.position.set(0.56, 0.54, 0.92);
  group.add(thrusterRight);

  // 9. Scholarly gold dorsal fin & mortarboard crest accent
  const finGeo = new THREE.BoxGeometry(0.08, 0.34, 0.44);
  const fin = new THREE.Mesh(finGeo, goldMat);
  fin.position.set(0, 0.96, 0.55);
  fin.rotation.x = -0.35;
  group.add(fin);

  const capBoard = new THREE.Mesh(
    new THREE.BoxGeometry(0.42, 0.04, 0.42),
    indigoPodMat,
  );
  capBoard.position.set(0, 1.15, -0.05);
  capBoard.rotation.y = Math.PI / 4;
  group.add(capBoard);

  const capTassel = new THREE.Mesh(
    new THREE.SphereGeometry(0.06, 10, 10),
    goldMat,
  );
  capTassel.position.set(0.24, 1.11, -0.05);
  group.add(capTassel);

  // Energy Shield bubble (shown when A+ Book shield is active)
  const shieldMesh = new THREE.Mesh(
    new THREE.SphereGeometry(1.18, 22, 16),
    new THREE.MeshStandardMaterial({
      color: 0x10b981,
      emissive: 0x059669,
      emissiveIntensity: 0.45,
      roughness: 0.15,
      metalness: 0.2,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    }),
  );
  shieldMesh.position.set(0, 0.72, 0);
  shieldMesh.visible = false;
  group.add(shieldMesh);

  return { group, thrusterLeft, thrusterRight, shieldMesh, bodyMaterials };
}

/**
 * Shared reusable factory meshes for pickups & 3 distinct obstacle archetypes.
 */
export function createEntityPrefabFactory() {
  // 1. Extruded 5-point Golden Star geometry
  const starShape = new THREE.Shape();
  const spikes = 5;
  for (let i = 0; i < spikes * 2; i++) {
    const r = i % 2 === 0 ? 0.56 : 0.26;
    const angle = (i * Math.PI) / spikes - Math.PI / 2;
    const x = Math.cos(angle) * r;
    const y = Math.sin(angle) * r;
    if (i === 0) starShape.moveTo(x, y);
    else starShape.lineTo(x, y);
  }
  starShape.closePath();
  const starGeo = new THREE.ExtrudeGeometry(starShape, {
    depth: 0.14,
    bevelEnabled: true,
    bevelThickness: 0.04,
    bevelSize: 0.035,
    bevelSegments: 2,
  });
  starGeo.center();

  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xfbbf24,
    emissive: 0xd97706,
    emissiveIntensity: 0.25,
    roughness: 0.18,
    metalness: 0.85,
  });
  const starRingGeo = new THREE.TorusGeometry(0.68, 0.035, 8, 24);
  const starRingMat = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    roughness: 0.25,
    metalness: 0.6,
  });

  // 2. Emerald A+ Book pickup materials
  const bookCoverMat = new THREE.MeshStandardMaterial({
    color: 0x059669,
    roughness: 0.35,
    metalness: 0.2,
  });
  const bookPageMat = new THREE.MeshStandardMaterial({
    color: 0xfffbeb,
    roughness: 0.8,
    metalness: 0.0,
  });

  // 3. Low Hurdle materials (Jumpable!)
  const navyMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.65,
    metalness: 0.25,
  });
  const coralMat = new THREE.MeshStandardMaterial({
    color: 0xff5a36,
    roughness: 0.32,
    metalness: 0.15,
  });
  const whiteTrimMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.5,
    metalness: 0.05,
  });

  // 4. Tall Pillar materials (Must switch lanes!)
  const pillarBodyMat = new THREE.MeshStandardMaterial({
    color: 0x4338ca,
    roughness: 0.52,
    metalness: 0.25,
  });
  const beaconMat = new THREE.MeshStandardMaterial({
    color: 0xff5a36,
    emissive: 0xff5a36,
    emissiveIntensity: 0.7,
    roughness: 0.18,
    metalness: 0.2,
  });

  // 5. Patrol Drone materials (Oscillates across lanes!)
  const droneChassisMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.35,
    metalness: 0.65,
  });
  const droneEyeMat = new THREE.MeshStandardMaterial({
    color: 0xec4899,
    emissive: 0xec4899,
    emissiveIntensity: 0.85,
    roughness: 0.12,
    metalness: 0.2,
  });

  // Shared primitive geometries
  const bookCoverGeo = new THREE.BoxGeometry(0.82, 0.26, 0.96);
  const bookPagesGeo = new THREE.BoxGeometry(0.76, 0.19, 0.92);
  const bookClaspGeo = new THREE.BoxGeometry(0.14, 0.28, 0.22);
  const gemGeo = new THREE.OctahedronGeometry(0.2, 0);

  const stanchionBaseGeo = new THREE.BoxGeometry(0.32, 0.12, 0.48);
  const stanchionPostGeo = new THREE.CylinderGeometry(0.08, 0.09, 0.95, 10);
  const hurdleBarGeo = new THREE.BoxGeometry(2.1, 0.28, 0.22);
  const hurdleStripeGeo = new THREE.BoxGeometry(0.32, 0.3, 0.24);

  const pillarPedestalGeo = new THREE.CylinderGeometry(0.68, 0.82, 0.38, 6);
  const pillarShaftGeo = new THREE.CylinderGeometry(0.5, 0.56, 2.55, 6);
  const pillarRingGeo = new THREE.TorusGeometry(0.66, 0.09, 8, 16);
  const pillarBeaconGeo = new THREE.SphereGeometry(0.34, 14, 12);

  const droneDiscGeo = new THREE.CylinderGeometry(0.52, 0.68, 0.32, 16);
  const droneDomeGeo = new THREE.SphereGeometry(0.42, 14, 10);
  const droneEyeGeo = new THREE.SphereGeometry(0.18, 12, 10);
  const droneRotorRingGeo = new THREE.TorusGeometry(0.28, 0.04, 6, 16);
  const droneBladeGeo = new THREE.BoxGeometry(0.46, 0.03, 0.08);

  const buildStar = (): THREE.Group => {
    const g = new THREE.Group();
    const star = new THREE.Mesh(starGeo, goldMat);
    star.castShadow = true;
    g.add(star);
    const ring = new THREE.Mesh(starRingGeo, starRingMat);
    ring.rotation.x = Math.PI / 3;
    g.add(ring);
    const core = new THREE.Mesh(gemGeo, whiteTrimMat);
    core.scale.setScalar(0.55);
    g.add(core);
    return g;
  };

  const buildBook = (): THREE.Group => {
    const g = new THREE.Group();
    const cover = new THREE.Mesh(bookCoverGeo, bookCoverMat);
    cover.castShadow = true;
    g.add(cover);
    const pages = new THREE.Mesh(bookPagesGeo, bookPageMat);
    pages.position.x = 0.05;
    g.add(pages);
    const clasp = new THREE.Mesh(bookClaspGeo, goldMat);
    clasp.position.x = 0.42;
    g.add(clasp);
    const gem = new THREE.Mesh(gemGeo, goldMat);
    gem.position.set(0, 0.42, 0);
    g.add(gem);
    g.rotation.x = 0.25;
    return g;
  };

  const buildHurdle = (): THREE.Group => {
    const g = new THREE.Group();
    for (const side of [-0.95, 0.95]) {
      const base = new THREE.Mesh(stanchionBaseGeo, navyMat);
      base.position.set(side, 0.06, 0);
      g.add(base);
      const post = new THREE.Mesh(stanchionPostGeo, navyMat);
      post.position.set(side, 0.52, 0);
      post.castShadow = true;
      g.add(post);
    }
    const bar = new THREE.Mesh(hurdleBarGeo, coralMat);
    bar.position.set(0, 0.88, 0);
    bar.castShadow = true;
    g.add(bar);
    for (const sx of [-0.55, 0, 0.55]) {
      const stripe = new THREE.Mesh(hurdleStripeGeo, whiteTrimMat);
      stripe.position.set(sx, 0.88, 0);
      g.add(stripe);
    }
    return g;
  };

  const buildPillar = (): THREE.Group => {
    const g = new THREE.Group();
    const ped = new THREE.Mesh(pillarPedestalGeo, navyMat);
    ped.position.y = 0.19;
    g.add(ped);
    const shaft = new THREE.Mesh(pillarShaftGeo, pillarBodyMat);
    shaft.position.y = 1.62;
    shaft.castShadow = true;
    g.add(shaft);
    const ring = new THREE.Mesh(pillarRingGeo, goldMat);
    ring.position.y = 1.65;
    ring.rotation.x = Math.PI / 2;
    ring.name = "spin-ring";
    g.add(ring);
    const beacon = new THREE.Mesh(pillarBeaconGeo, beaconMat);
    beacon.position.y = 3.06;
    g.add(beacon);
    return g;
  };

  const buildDrone = (): THREE.Group => {
    const g = new THREE.Group();
    const disc = new THREE.Mesh(droneDiscGeo, droneChassisMat);
    disc.castShadow = true;
    g.add(disc);
    const dome = new THREE.Mesh(droneDomeGeo, coralMat);
    dome.position.y = 0.16;
    g.add(dome);
    const eye = new THREE.Mesh(droneEyeGeo, droneEyeMat);
    eye.position.set(0, 0.06, 0.56);
    g.add(eye);
    for (const side of [-0.88, 0.88]) {
      const rotorRing = new THREE.Mesh(droneRotorRingGeo, goldMat);
      rotorRing.rotation.x = Math.PI / 2;
      rotorRing.position.set(side, 0.1, 0);
      g.add(rotorRing);
      const blade = new THREE.Mesh(droneBladeGeo, whiteTrimMat);
      blade.position.set(side, 0.14, 0);
      blade.name = "rotor-blade";
      g.add(blade);
    }
    return g;
  };

  const dispose = () => {
    [
      starGeo,
      starRingGeo,
      bookCoverGeo,
      bookPagesGeo,
      bookClaspGeo,
      gemGeo,
      stanchionBaseGeo,
      stanchionPostGeo,
      hurdleBarGeo,
      hurdleStripeGeo,
      pillarPedestalGeo,
      pillarShaftGeo,
      pillarRingGeo,
      pillarBeaconGeo,
      droneDiscGeo,
      droneDomeGeo,
      droneEyeGeo,
      droneRotorRingGeo,
      droneBladeGeo,
    ].forEach((geo) => geo.dispose());

    [
      goldMat,
      starRingMat,
      bookCoverMat,
      bookPageMat,
      navyMat,
      coralMat,
      whiteTrimMat,
      pillarBodyMat,
      beaconMat,
      droneChassisMat,
      droneEyeMat,
    ].forEach((mat) => mat.dispose());
  };

  return {
    buildStar,
    buildBook,
    buildHurdle,
    buildPillar,
    buildDrone,
    dispose,
  };
}

/**
 * Creates a crisp high-DPI procedural 3D gantry banner texture for Mentorium's
 * in-world sky-arch coaching admission billboards (diegetic, zero popup annoyance).
 */
function createAdmissionBillboardTexture(
  headline: string,
  subline: string,
  badge: string,
  accentStart: string,
  accentEnd: string,
  maxAnisotropy: number,
): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 256;
  const ctx = canvas.getContext("2d")!;

  // Rich rounded studio gradient card
  const grad = ctx.createLinearGradient(0, 0, 1024, 256);
  grad.addColorStop(0, accentStart);
  grad.addColorStop(1, accentEnd);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1024, 256);

  // Subtle geometric diagonal sheen lines
  ctx.fillStyle = "rgba(255, 255, 255, 0.08)";
  ctx.beginPath();
  ctx.moveTo(720, 0);
  ctx.lineTo(860, 0);
  ctx.lineTo(740, 256);
  ctx.lineTo(600, 256);
  ctx.closePath();
  ctx.fill();

  // Crisp inner highlight border
  ctx.strokeStyle = "rgba(255, 255, 255, 0.55)";
  ctx.lineWidth = 8;
  ctx.strokeRect(12, 12, 1000, 232);

  // Left circular Mentorium badge with golden graduation cap silhouette
  ctx.fillStyle = "#FFFFFF";
  ctx.beginPath();
  ctx.arc(110, 128, 66, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "#1E1B4B";
  ctx.beginPath();
  ctx.moveTo(110, 88);
  ctx.lineTo(156, 112);
  ctx.lineTo(110, 134);
  ctx.lineTo(64, 112);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = "#F59E0B";
  ctx.fillRect(84, 130, 52, 22);
  ctx.beginPath();
  ctx.arc(152, 140, 8, 0, Math.PI * 2);
  ctx.fill();

  // Top-right bright pill badge
  ctx.fillStyle = "#FEF08A";
  ctx.fillRect(740, 34, 240, 46);
  ctx.fillStyle = "#111827";
  ctx.font = '800 24px "Plus Jakarta Sans", "Hind Siliguri", sans-serif';
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(badge, 860, 58);

  // Primary bold headline
  ctx.fillStyle = "#FFFFFF";
  ctx.font = '800 54px "Hind Siliguri", "Bricolage Grotesque", sans-serif';
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(headline, 206, 108);

  // Clean high-contrast subline
  ctx.fillStyle = "#FEF3C7";
  ctx.font = '700 34px "Hind Siliguri", "Plus Jakarta Sans", sans-serif';
  ctx.fillText(subline, 206, 182);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = Math.min(8, maxAnisotropy);
  return texture;
}

export interface ScenicWorldOptions {
  helplinePhone?: string;
}

/**
 * Builds the sunlit sky-bridge, edge guard rails, floating pastel clouds,
 * overhead Mentorium admission sky-gantries, and distant stylized academic island landmarks.
 */
export function buildScenicSkyWorld(
  scene: THREE.Scene,
  maxAnisotropy: number,
  options?: ScenicWorldOptions,
) {
  const disposables: Array<{ dispose: () => void }> = [];
  const helplinePhone = (options?.helplinePhone || "01410-419239").trim();

  // 1. Main sky-bridge deck with scrolling procedural CanvasTexture
  const trackTex = createTrackTexture(maxAnisotropy);
  disposables.push(trackTex);

  const deckGeo = new THREE.PlaneGeometry(8.8, 120, 1, 1);
  deckGeo.rotateX(-Math.PI / 2);
  const deckMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: trackTex,
    roughness: 0.72,
    metalness: 0.06,
  });
  const deck = new THREE.Mesh(deckGeo, deckMat);
  deck.position.set(0, 0, -45);
  deck.receiveShadow = true;
  scene.add(deck);
  disposables.push(deckGeo, deckMat);

  // Bridge underside structural hull so it reads like a floating sky-viaduct
  const bridgeBodyGeo = new THREE.BoxGeometry(9.2, 0.55, 120);
  const bridgeBodyMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    roughness: 0.6,
    metalness: 0.15,
  });
  const bridgeBody = new THREE.Mesh(bridgeBodyGeo, bridgeBodyMat);
  bridgeBody.position.set(0, -0.3, -45);
  scene.add(bridgeBody);
  disposables.push(bridgeBodyGeo, bridgeBodyMat);

  // Side curb rails
  const railGeo = new THREE.BoxGeometry(0.28, 0.36, 120);
  const railMatL = new THREE.MeshStandardMaterial({
    color: 0xff5a36,
    roughness: 0.35,
    metalness: 0.2,
  });
  const railMatR = new THREE.MeshStandardMaterial({
    color: 0x6366f1,
    roughness: 0.35,
    metalness: 0.2,
  });
  const railL = new THREE.Mesh(railGeo, railMatL);
  railL.position.set(-4.52, 0.16, -45);
  scene.add(railL);
  const railR = new THREE.Mesh(railGeo, railMatR);
  railR.position.set(4.52, 0.16, -45);
  scene.add(railR);
  disposables.push(railGeo, railMatL, railMatR);

  // 2. Repeating side beacon arches along the bridge (InstancedMesh for low draw calls)
  const postGeo = new THREE.CylinderGeometry(0.09, 0.11, 1.35, 8);
  const postMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.35,
    metalness: 0.3,
  });
  const postCount = 28;
  const postsMesh = new THREE.InstancedMesh(postGeo, postMat, postCount);
  postsMesh.frustumCulled = false;
  scene.add(postsMesh);
  disposables.push(postGeo, postMat);

  // 3. Floating stylized sky islands & tall distant Mentorium spire landmarks
  const scenicGroup = new THREE.Group();
  const islandTopMat = new THREE.MeshStandardMaterial({
    color: 0x10b981,
    roughness: 0.8,
    metalness: 0.02,
  });
  const islandRockMat = new THREE.MeshStandardMaterial({
    color: 0xfdba74,
    roughness: 0.85,
    metalness: 0.05,
  });
  const spireMat = new THREE.MeshStandardMaterial({
    color: 0x6366f1,
    roughness: 0.42,
    metalness: 0.22,
  });
  const spireGoldMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    roughness: 0.24,
    metalness: 0.78,
  });
  const cloudMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.9,
    metalness: 0.0,
  });
  disposables.push(
    islandTopMat,
    islandRockMat,
    spireMat,
    spireGoldMat,
    cloudMat,
  );

  const islandTopGeo = new THREE.CylinderGeometry(3.4, 2.8, 0.9, 7);
  const islandConeGeo = new THREE.ConeGeometry(2.8, 3.8, 7);
  const spireBaseGeo = new THREE.CylinderGeometry(0.9, 1.3, 6.2, 6);
  const spireCapGeo = new THREE.ConeGeometry(1.15, 2.4, 6);
  const cloudPuffGeo = new THREE.SphereGeometry(1.4, 12, 10);
  disposables.push(
    islandTopGeo,
    islandConeGeo,
    spireBaseGeo,
    spireCapGeo,
    cloudPuffGeo,
  );

  const islands: THREE.Group[] = [];
  const islandConfigs = [
    { x: -13.5, y: -1.8, z: -26, hasSpire: true },
    { x: 14.5, y: -0.8, z: -42, hasSpire: true },
    { x: -16, y: -2.4, z: -62, hasSpire: false },
    { x: 13.8, y: -1.6, z: -78, hasSpire: true },
  ];

  for (const cfg of islandConfigs) {
    const ig = new THREE.Group();
    const top = new THREE.Mesh(islandTopGeo, islandTopMat);
    ig.add(top);
    const rock = new THREE.Mesh(islandConeGeo, islandRockMat);
    rock.rotation.x = Math.PI;
    rock.position.y = -2.35;
    ig.add(rock);

    if (cfg.hasSpire) {
      const spire = new THREE.Mesh(spireBaseGeo, spireMat);
      spire.position.y = 3.5;
      ig.add(spire);
      const cap = new THREE.Mesh(spireCapGeo, spireGoldMat);
      cap.position.y = 7.7;
      ig.add(cap);
    }

    ig.position.set(cfg.x, cfg.y, cfg.z);
    scenicGroup.add(ig);
    islands.push(ig);
  }

  // Fluffy 3-part pastel sky clouds drifting softly
  const clouds: THREE.Group[] = [];
  const cloudCoords = [
    [-12, 7.5, -30],
    [13, 8.8, -48],
    [-9, 9.5, -66],
    [11, 6.8, -22],
    [0, 11.2, -58],
  ];
  for (const [cx, cy, cz] of cloudCoords) {
    const cg = new THREE.Group();
    const c1 = new THREE.Mesh(cloudPuffGeo, cloudMat);
    const c2 = new THREE.Mesh(cloudPuffGeo, cloudMat);
    c2.scale.setScalar(0.75);
    c2.position.set(-1.2, -0.25, 0.2);
    const c3 = new THREE.Mesh(cloudPuffGeo, cloudMat);
    c3.scale.setScalar(0.8);
    c3.position.set(1.25, -0.2, -0.15);
    cg.add(c1, c2, c3);
    cg.position.set(cx, cy, cz);
    scenicGroup.add(cg);
    clouds.push(cg);
  }

  // 4. Overhead scrolling Mentorium Sky-Arches with 3D Admission Billboards
  const archGeo = new THREE.TorusGeometry(4.85, 0.17, 10, 32, Math.PI);
  const archColors = [0xff5a36, 0x4f46e5, 0x059669];
  const archMats = archColors.map(
    (c) =>
      new THREE.MeshStandardMaterial({
        color: c,
        emissive: c,
        emissiveIntensity: 0.16,
        roughness: 0.3,
        metalness: 0.25,
      }),
  );
  const frameGeo = new THREE.BoxGeometry(6.3, 1.56, 0.22);
  const frameMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.35,
    metalness: 0.25,
  });
  const strutGeo = new THREE.CylinderGeometry(0.07, 0.08, 0.65, 8);
  const strutMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    roughness: 0.28,
    metalness: 0.72,
  });
  const panelGeo = new THREE.PlaneGeometry(6.05, 1.38);
  disposables.push(
    archGeo,
    ...archMats,
    frameGeo,
    frameMat,
    strutGeo,
    strutMat,
    panelGeo,
  );

  const billboardSpecs = [
    {
      headline: "মেন্টরিয়াম · ভর্তি চলছে!",
      subline: "১ম–১২শ · SSC ও HSC নতুন ব্যাচ",
      badge: "ADMISSION OPEN",
      c1: "#C2410C",
      c2: "#9A3412",
    },
    {
      headline: "MENTORIUM COACHING",
      subline: `ভর্তি হেল্পলাইন: ${helplinePhone}`,
      badge: "CALL NOW",
      c1: "#312E81",
      c2: "#4338CA",
    },
    {
      headline: "বোর্ড প্রস্তুতি ও মেধাবৃত্তি",
      subline: "সাপ্তাহিক পরীক্ষা · ছোট ব্যাচে মেন্টরশিপ",
      badge: "EXCELLENCE",
      c1: "#065F46",
      c2: "#047857",
    },
  ];

  const arches: THREE.Group[] = [];
  for (let i = 0; i < 3; i++) {
    const gantryGroup = new THREE.Group();

    const arch = new THREE.Mesh(archGeo, archMats[i]);
    gantryGroup.add(arch);

    // Metallic dual mounting struts joining arch crest to billboard housing
    const strutL = new THREE.Mesh(strutGeo, strutMat);
    strutL.position.set(-1.9, 4.95, 0);
    const strutR = new THREE.Mesh(strutGeo, strutMat);
    strutR.position.set(1.9, 4.95, 0);
    gantryGroup.add(strutL, strutR);

    // 3D beveled-look billboard cabinet seated cleanly high above the lanes (y = 5.45)
    const housing = new THREE.Mesh(frameGeo, frameMat);
    housing.position.set(0, 5.45, 0);
    gantryGroup.add(housing);

    const spec = billboardSpecs[i];
    const tex = createAdmissionBillboardTexture(
      spec.headline,
      spec.subline,
      spec.badge,
      spec.c1,
      spec.c2,
      maxAnisotropy,
    );
    const panelMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      map: tex,
      fog: false,
      toneMapped: false,
    });
    disposables.push(tex, panelMat);

    // Front-facing illuminated billboard graphic (offset +0.125 on Z so zero Z-fighting)
    const panel = new THREE.Mesh(panelGeo, panelMat);
    panel.position.set(0, 5.45, 0.125);
    gantryGroup.add(panel);

    gantryGroup.position.set(0, 0.2, -24 - i * 32);
    scenicGroup.add(gantryGroup);
    arches.push(gantryGroup);
  }

  // 5. Distant golden sun disc + soft halo in the upper right sky
  const sunGeo = new THREE.CircleGeometry(4.2, 24);
  const sunMat = new THREE.MeshBasicMaterial({ color: 0xfef08a, fog: false });
  const sunMesh = new THREE.Mesh(sunGeo, sunMat);
  sunMesh.position.set(22, 21, -86);
  scenicGroup.add(sunMesh);

  const haloGeo = new THREE.CircleGeometry(7.2, 24);
  const haloMat = new THREE.MeshBasicMaterial({
    color: 0xfde68a,
    transparent: true,
    opacity: 0.26,
    fog: false,
    depthWrite: false,
  });
  const haloMesh = new THREE.Mesh(haloGeo, haloMat);
  haloMesh.position.set(22, 21, -86.5);
  scenicGroup.add(haloMesh);
  disposables.push(sunGeo, sunMat, haloGeo, haloMat);

  scene.add(scenicGroup);

  const dummy = new THREE.Object3D();
  let scrollOffset = 0;

  const updateWorld = (distance: number, elapsed: number) => {
    trackTex.offset.y = -distance * 0.115;
    scrollOffset = distance % 8;

    for (let i = 0; i < 14; i++) {
      const z = 8 - i * 8 + scrollOffset;
      dummy.position.set(-4.52, 0.8, z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      postsMesh.setMatrixAt(i * 2, dummy.matrix);

      dummy.position.set(4.52, 0.8, z);
      dummy.updateMatrix();
      postsMesh.setMatrixAt(i * 2 + 1, dummy.matrix);
    }
    postsMesh.instanceMatrix.needsUpdate = true;

    // Scroll 3 colorful Mentorium Admission Sky-Gantries continuously over the viaduct
    const archSpan = 96;
    for (let i = 0; i < arches.length; i++) {
      const rawZ = ((distance + 62 + i * 32) % archSpan) - 86;
      arches[i].position.z = rawZ;
    }

    for (let i = 0; i < islands.length; i++) {
      islands[i].position.y =
        islandConfigs[i].y + Math.sin(elapsed * 0.9 + i * 1.4) * 0.45;
    }
    for (let i = 0; i < clouds.length; i++) {
      clouds[i].position.x =
        cloudCoords[i][0] + Math.sin(elapsed * 0.35 + i) * 1.1;
    }
  };

  updateWorld(0, 0);

  return {
    updateWorld,
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}
