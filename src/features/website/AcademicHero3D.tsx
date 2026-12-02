import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { Palette, RotateCw, Sparkles } from 'lucide-react';

interface AcademicHero3DProps {
  lang: 'bn' | 'en';
  className?: string;
}

interface StudioMood {
  id: string;
  backdrop: string;
  coreColor: string;
  ringColors: [string, string, string];
  bookColors: [string, string, string];
  dotColor: string;
}

const STUDIO_MOODS: StudioMood[] = [
  {
    id: 'sunset',
    backdrop:
      'radial-gradient(circle at 28% 26%, rgba(255, 90, 54, 0.18), transparent 55%), radial-gradient(circle at 76% 24%, rgba(99, 102, 241, 0.2), transparent 52%), radial-gradient(circle at 52% 84%, rgba(16, 185, 129, 0.16), transparent 54%), linear-gradient(145deg, #FFF7ED 0%, #FAF5FF 52%, #ECFDF5 100%)',
    coreColor: '#6366F1',
    ringColors: ['#FF5A36', '#F59E0B', '#06B6D4'],
    bookColors: ['#4F46E5', '#FF5A36', '#059669'],
    dotColor: '#FF5A36',
  },
  {
    id: 'galaxy',
    backdrop:
      'radial-gradient(circle at 26% 28%, rgba(139, 92, 246, 0.22), transparent 54%), radial-gradient(circle at 76% 26%, rgba(236, 72, 153, 0.2), transparent 52%), radial-gradient(circle at 50% 82%, rgba(6, 182, 212, 0.18), transparent 54%), linear-gradient(145deg, #F5F3FF 0%, #FDF2F8 52%, #ECFEFF 100%)',
    coreColor: '#EC4899',
    ringColors: ['#8B5CF6', '#06B6D4', '#F59E0B'],
    bookColors: ['#7C3AED', '#EC4899', '#0891B2'],
    dotColor: '#8B5CF6',
  },
  {
    id: 'tropical',
    backdrop:
      'radial-gradient(circle at 30% 24%, rgba(16, 185, 129, 0.2), transparent 54%), radial-gradient(circle at 75% 28%, rgba(245, 158, 11, 0.2), transparent 52%), radial-gradient(circle at 48% 82%, rgba(14, 165, 233, 0.18), transparent 54%), linear-gradient(145deg, #ECFDF5 0%, #FFFBEB 52%, #F0F9FF 100%)',
    coreColor: '#10B981',
    ringColors: ['#F59E0B', '#0EA5E9', '#FF5A36'],
    bookColors: ['#059669', '#F59E0B', '#0284C7'],
    dotColor: '#10B981',
  },
];

// Pre-allocated scratch helpers (zero per-frame heap allocations)
const _vecA = new THREE.Vector3();

function detectSoftwareWebGL(renderer: THREE.WebGLRenderer): boolean {
  try {
    const gl = renderer.getContext();
    const debugExt = gl.getExtension('WEBGL_debug_renderer_info');
    if (!debugExt) return false;
    const rawRenderer = String(gl.getParameter(debugExt.UNMASKED_RENDERER_WEBGL) || '').toLowerCase();
    return /swiftshader|llvmpipe|softpipe|mesa offscreen|microsoft basic render|angle.*basic render/.test(
      rawRenderer
    );
  } catch {
    return false;
  }
}

function createPageLinesTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#FFFDF5';
    ctx.fillRect(0, 0, 128, 128);
    ctx.fillStyle = '#E7DEC8';
    for (let y = 6; y < 128; y += 8) {
      ctx.fillRect(0, y, 128, 2);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(128, 128, 16, 128, 128, 124);
    grad.addColorStop(0, 'rgba(30, 27, 75, 0.22)');
    grad.addColorStop(0.55, 'rgba(79, 70, 229, 0.09)');
    grad.addColorStop(1, 'rgba(79, 70, 229, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createHardcoverBook(options: {
  width: number;
  height: number;
  depth: number;
  coverColor: string;
  accentColor: string;
  pageTexture: THREE.Texture;
  withRibbon?: boolean;
}): { group: THREE.Group; coverMat: THREE.MeshStandardMaterial } {
  const { width, height, depth, coverColor, accentColor, pageTexture, withRibbon } = options;
  const group = new THREE.Group();

  const coverMat = new THREE.MeshStandardMaterial({
    color: coverColor,
    roughness: 0.36,
    metalness: 0.06,
  });
  const goldMat = new THREE.MeshStandardMaterial({
    color: accentColor,
    roughness: 0.24,
    metalness: 0.78,
  });
  const pageMat = new THREE.MeshStandardMaterial({
    map: pageTexture,
    color: '#FFFDF7',
    roughness: 0.78,
    metalness: 0.0,
  });

  const boardThickness = 0.055;
  const pageHeight = Math.max(0.08, height - boardThickness * 2);

  const boardGeo = new THREE.BoxGeometry(width, boardThickness, depth);
  const topBoard = new THREE.Mesh(boardGeo, coverMat);
  topBoard.position.y = height / 2 - boardThickness / 2;
  const bottomBoard = new THREE.Mesh(boardGeo, coverMat);
  bottomBoard.position.y = -height / 2 + boardThickness / 2;
  group.add(topBoard, bottomBoard);

  const pagesGeo = new THREE.BoxGeometry(width - 0.1, pageHeight, depth - 0.1);
  const pages = new THREE.Mesh(pagesGeo, pageMat);
  pages.position.x = 0.03;
  group.add(pages);

  const spineRadius = height / 2;
  const spineGeo = new THREE.CylinderGeometry(
    spineRadius,
    spineRadius,
    depth,
    20,
    1,
    false,
    Math.PI * 0.5,
    Math.PI
  );
  spineGeo.rotateX(Math.PI / 2);
  const spine = new THREE.Mesh(spineGeo, coverMat);
  spine.position.x = -width / 2 + 0.02;
  group.add(spine);

  const bandOffsets = [-depth * 0.32, depth * 0.32];
  for (const zOff of bandOffsets) {
    const bandGeo = new THREE.CylinderGeometry(
      spineRadius + 0.008,
      spineRadius + 0.008,
      0.06,
      20,
      1,
      false,
      Math.PI * 0.5,
      Math.PI
    );
    bandGeo.rotateX(Math.PI / 2);
    const band = new THREE.Mesh(bandGeo, goldMat);
    band.position.set(-width / 2 + 0.02, 0, zOff);
    group.add(band);
  }

  const emblemGeo = new THREE.BoxGeometry(width * 0.42, 0.016, depth * 0.14);
  const emblem = new THREE.Mesh(emblemGeo, goldMat);
  emblem.position.set(0.05, height / 2 + 0.004, 0);
  group.add(emblem);

  if (withRibbon) {
    const ribbonCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(width * 0.12, 0, depth * 0.45),
      new THREE.Vector3(width * 0.24, -0.08, depth * 0.54),
      new THREE.Vector3(width * 0.28, -0.34, depth * 0.58),
    ]);
    const ribbonGeo = new THREE.TubeGeometry(ribbonCurve, 16, 0.026, 8, false);
    const ribbonMat = new THREE.MeshStandardMaterial({
      color: '#F59E0B',
      roughness: 0.32,
      metalness: 0.35,
    });
    const ribbon = new THREE.Mesh(ribbonGeo, ribbonMat);
    group.add(ribbon);
  }

  return { group, coverMat };
}

function createGraduationCap(): THREE.Group {
  const group = new THREE.Group();

  const fabricMat = new THREE.MeshStandardMaterial({
    color: '#1E1B4B',
    roughness: 0.48,
    metalness: 0.08,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: '#6366F1',
    roughness: 0.32,
    metalness: 0.25,
  });
  const goldMat = new THREE.MeshStandardMaterial({
    color: '#F59E0B',
    roughness: 0.22,
    metalness: 0.82,
  });

  const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.48, 0.34, 8), fabricMat);
  crown.position.y = -0.14;
  group.add(crown);

  const crownBand = new THREE.Mesh(new THREE.CylinderGeometry(0.475, 0.485, 0.06, 8), trimMat);
  crownBand.position.y = -0.26;
  group.add(crownBand);

  const board = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.06, 1.18), fabricMat);
  board.position.y = 0.06;
  board.rotation.y = Math.PI / 4;
  group.add(board);

  const button = new THREE.Mesh(new THREE.SphereGeometry(0.065, 16, 16), goldMat);
  button.position.y = 0.11;
  group.add(button);

  const cordCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.11, 0),
    new THREE.Vector3(0.38, 0.1, 0.24),
    new THREE.Vector3(0.58, 0.03, 0.34),
    new THREE.Vector3(0.62, -0.34, 0.38),
  ]);
  const cord = new THREE.Mesh(new THREE.TubeGeometry(cordCurve, 18, 0.02, 8, false), goldMat);
  group.add(cord);

  const tassel = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.22, 12), goldMat);
  tassel.position.set(0.62, -0.46, 0.38);
  group.add(tassel);

  return group;
}

function createStylusPencil(): THREE.Group {
  const group = new THREE.Group();

  const bodyMat = new THREE.MeshStandardMaterial({
    color: '#F59E0B',
    roughness: 0.32,
    metalness: 0.12,
  });
  const woodMat = new THREE.MeshStandardMaterial({ color: '#FDE68A', roughness: 0.72 });
  const tipMat = new THREE.MeshStandardMaterial({ color: '#111827', roughness: 0.4 });
  const ferruleMat = new THREE.MeshStandardMaterial({
    color: '#CBD5E1',
    roughness: 0.22,
    metalness: 0.85,
  });
  const eraserMat = new THREE.MeshStandardMaterial({ color: '#FF5A36', roughness: 0.55 });

  group.add(new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 1.12, 6), bodyMat));

  const cone = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.26, 6), woodMat);
  cone.position.y = -0.69;
  cone.rotation.x = Math.PI;
  group.add(cone);

  const tip = new THREE.Mesh(new THREE.ConeGeometry(0.028, 0.09, 6), tipMat);
  tip.position.y = -0.79;
  tip.rotation.x = Math.PI;
  group.add(tip);

  const ferrule = new THREE.Mesh(new THREE.CylinderGeometry(0.084, 0.084, 0.14, 16), ferruleMat);
  ferrule.position.y = 0.63;
  group.add(ferrule);

  const eraser = new THREE.Mesh(new THREE.CylinderGeometry(0.078, 0.082, 0.14, 16), eraserMat);
  eraser.position.y = 0.76;
  group.add(eraser);

  return group;
}

interface BurstParticle3D {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  spin: THREE.Vector3;
  life: number;
  maxLife: number;
}

interface Hero3DControlsApi {
  triggerSpin: () => void;
  triggerPopBurst: () => void;
  applyMood: (mood: StudioMood) => void;
}

export function AcademicHero3D({ lang, className = '' }: AcademicHero3DProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const apiRef = useRef<Hero3DControlsApi | null>(null);
  const [webglFailed, setWebglFailed] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [moodIndex, setMoodIndex] = useState(0);
  const [popCount, setPopCount] = useState(0);

  const activeMood = STUDIO_MOODS[moodIndex];

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglFailed(true);
      return;
    }

    const isSoftwareGl = detectSoftwareWebGL(renderer);
    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.setClearColor(0x000000, 0);

    const canvas = renderer.domElement;
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.display = 'block';
    canvas.style.touchAction = 'pan-y';
    container.appendChild(canvas);

    const scene = new THREE.Scene();

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envRT = pmremGenerator.fromScene(roomEnv, 0.04);
    scene.environment = envRT.texture;
    scene.environmentIntensity = 0.88;
    roomEnv.dispose();

    const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 60);
    camera.position.set(0.15, 0.75, 7.6);
    camera.lookAt(0, 0.12, 0);

    scene.add(new THREE.HemisphereLight('#EEF2FF', '#FEF3C7', 0.95));

    const keyLight = new THREE.DirectionalLight('#FFF7ED', 1.85);
    keyLight.position.set(4.5, 6.2, 5.2);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight('#C4B5FD', 1.05);
    rimLight.position.set(-4.6, 3.2, -3.5);
    scene.add(rimLight);

    const coralFill = new THREE.PointLight('#FF7A59', 1.1, 14);
    coralFill.position.set(3.2, -1.6, 2.8);
    scene.add(coralFill);

    const sculptureRoot = new THREE.Group();
    scene.add(sculptureRoot);

    const pageTexture = createPageLinesTexture();
    const shadowTexture = createContactShadowTexture();

    const shadowPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(4.4, 4.4),
      new THREE.MeshBasicMaterial({
        map: shadowTexture,
        transparent: true,
        depthWrite: false,
      })
    );
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.set(0, -1.78, 0);
    sculptureRoot.add(shadowPlane);

    // 1. Stacked Hardcover Books Base
    const bookStack = new THREE.Group();
    bookStack.position.set(0, -1.24, 0.05);

    const bookBottomObj = createHardcoverBook({
      width: 2.35,
      height: 0.38,
      depth: 1.72,
      coverColor: STUDIO_MOODS[0].bookColors[0],
      accentColor: '#F59E0B',
      pageTexture,
    });
    bookBottomObj.group.rotation.y = -0.22;

    const bookMiddleObj = createHardcoverBook({
      width: 2.08,
      height: 0.34,
      depth: 1.54,
      coverColor: STUDIO_MOODS[0].bookColors[1],
      accentColor: '#FFFBEB',
      pageTexture,
    });
    bookMiddleObj.group.position.set(0.06, 0.37, -0.02);
    bookMiddleObj.group.rotation.y = 0.16;

    const bookTopObj = createHardcoverBook({
      width: 1.82,
      height: 0.3,
      depth: 1.38,
      coverColor: STUDIO_MOODS[0].bookColors[2],
      accentColor: '#FDE68A',
      pageTexture,
      withRibbon: true,
    });
    bookTopObj.group.position.set(-0.04, 0.7, 0.02);
    bookTopObj.group.rotation.y = -0.08;

    bookStack.add(bookBottomObj.group, bookMiddleObj.group, bookTopObj.group);
    sculptureRoot.add(bookStack);

    // 2. Central Orbital Knowledge Atom
    const atomGroup = new THREE.Group();
    atomGroup.position.set(0.08, 0.72, 0.1);
    sculptureRoot.add(atomGroup);

    const crystalCoreMat = new THREE.MeshPhysicalMaterial({
      color: STUDIO_MOODS[0].coreColor,
      roughness: 0.14,
      metalness: 0.18,
      clearcoat: 1.0,
      clearcoatRoughness: 0.12,
    });
    const crystalCore = new THREE.Mesh(new THREE.IcosahedronGeometry(0.46, 0), crystalCoreMat);
    atomGroup.add(crystalCore);

    const innerSpark = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.26, 0),
      new THREE.MeshStandardMaterial({
        color: '#F59E0B',
        emissive: '#F59E0B',
        emissiveIntensity: 0.32,
        roughness: 0.2,
        metalness: 0.7,
      })
    );
    atomGroup.add(innerSpark);

    const ringConfigs = [
      { radius: 1.08, tube: 0.042, color: STUDIO_MOODS[0].ringColors[0], sphereColor: '#FFF7ED', tiltX: 1.15, tiltZ: 0.35, speed: 0.85 },
      { radius: 1.24, tube: 0.036, color: STUDIO_MOODS[0].ringColors[1], sphereColor: '#10B981', tiltX: -1.05, tiltZ: -0.52, speed: -0.68 },
      { radius: 0.94, tube: 0.034, color: STUDIO_MOODS[0].ringColors[2], sphereColor: '#8B5CF6', tiltX: 0.42, tiltZ: 1.25, speed: 1.05 },
    ];

    const ringMaterials: THREE.MeshStandardMaterial[] = [];
    const orbitPivots: Array<{ pivot: THREE.Group; speed: number }> = [];
    for (const cfg of ringConfigs) {
      const ringContainer = new THREE.Group();
      ringContainer.rotation.set(cfg.tiltX, 0, cfg.tiltZ);

      const ringMat = new THREE.MeshStandardMaterial({
        color: cfg.color,
        roughness: 0.22,
        metalness: 0.45,
      });
      ringMaterials.push(ringMat);

      ringContainer.add(new THREE.Mesh(new THREE.TorusGeometry(cfg.radius, cfg.tube, 18, 64), ringMat));

      const orbPivot = new THREE.Group();
      const orb = new THREE.Mesh(
        new THREE.SphereGeometry(0.115, 20, 20),
        new THREE.MeshPhysicalMaterial({
          color: cfg.sphereColor,
          roughness: 0.16,
          metalness: 0.22,
          clearcoat: 0.9,
        })
      );
      orb.position.set(cfg.radius, 0, 0);
      orbPivot.add(orb);
      ringContainer.add(orbPivot);

      atomGroup.add(ringContainer);
      orbitPivots.push({ pivot: orbPivot, speed: cfg.speed });
    }

    // 3. Sculpted Graduation Cap
    const capGroup = createGraduationCap();
    capGroup.position.set(-1.38, 1.38, 0.32);
    capGroup.rotation.set(0.24, 0.42, -0.22);
    capGroup.scale.setScalar(0.86);
    sculptureRoot.add(capGroup);

    // 4. Stylized Pencil / Academic Stylus
    const pencilGroup = createStylusPencil();
    pencilGroup.position.set(1.54, 0.24, 0.48);
    pencilGroup.rotation.set(0.18, -0.25, -0.58);
    pencilGroup.scale.setScalar(0.92);
    sculptureRoot.add(pencilGroup);

    // 5. Floating Studio Accents
    const accentRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.24, 0.068, 16, 36),
      new THREE.MeshStandardMaterial({ color: '#FF5A36', roughness: 0.25, metalness: 0.15 })
    );
    accentRing.position.set(1.48, 1.44, -0.35);
    sculptureRoot.add(accentRing);

    const accentPrism = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.24, 0),
      new THREE.MeshPhysicalMaterial({
        color: '#10B981',
        roughness: 0.18,
        metalness: 0.1,
        clearcoat: 0.9,
      })
    );
    accentPrism.position.set(-1.58, -0.25, 0.55);
    sculptureRoot.add(accentPrism);

    const accentSphere = new THREE.Mesh(
      new THREE.SphereGeometry(0.16, 20, 20),
      new THREE.MeshPhysicalMaterial({
        color: '#F59E0B',
        roughness: 0.14,
        metalness: 0.35,
        clearcoat: 1.0,
      })
    );
    accentSphere.position.set(-1.12, -1.16, 0.95);
    sculptureRoot.add(accentSphere);

    // 6. Pre-allocated 3D Confetti Burst Pool (zero per-frame allocations!)
    const burstGroup = new THREE.Group();
    sculptureRoot.add(burstGroup);
    const burstGeos = [
      new THREE.OctahedronGeometry(0.11, 0),
      new THREE.BoxGeometry(0.14, 0.14, 0.14),
      new THREE.SphereGeometry(0.085, 12, 12),
    ];
    const burstPalette = ['#FF5A36', '#F59E0B', '#10B981', '#6366F1', '#EC4899', '#06B6D4'];
    const burstPool: BurstParticle3D[] = [];

    for (let i = 0; i < 20; i++) {
      const mesh = new THREE.Mesh(
        burstGeos[i % burstGeos.length],
        new THREE.MeshStandardMaterial({
          color: burstPalette[i % burstPalette.length],
          roughness: 0.24,
          metalness: 0.3,
        })
      );
      mesh.visible = false;
      burstGroup.add(mesh);
      burstPool.push({
        mesh,
        vel: new THREE.Vector3(),
        spin: new THREE.Vector3(),
        life: 0,
        maxLife: 1.2,
      });
    }

    // Playful interactive physics state
    let pointerNormX = 0;
    let pointerNormY = 0;
    let dragging = false;
    let dragDistance = 0;
    let lastClientX = 0;
    let lastClientY = 0;
    let userYaw = -0.18;
    let userPitch = 0.08;
    let spinVelocity = 0;
    let orbitBoost = 0;
    let capTossVelocity = 0;
    let capTossOffset = 0;
    let capTossSpin = 0;
    let corePulse = 0;

    const launch3DBurst = (strong = false) => {
      orbitBoost = strong ? 4.8 : 3.2;
      capTossVelocity = strong ? 3.8 : 2.9;
      corePulse = 1.0;

      for (let i = 0; i < burstPool.length; i++) {
        const p = burstPool[i];
        const theta = (Math.PI * 2 * i) / burstPool.length + Math.random() * 0.35;
        const speed = (strong ? 2.4 : 1.9) + Math.random() * 1.6;
        p.mesh.position.set(0.08, 0.72, 0.1);
        p.mesh.scale.setScalar(0.9 + Math.random() * 0.45);
        p.mesh.visible = true;
        p.vel.set(
          Math.cos(theta) * speed,
          1.4 + Math.random() * 2.2,
          Math.sin(theta) * speed
        );
        p.spin.set(
          (Math.random() - 0.5) * 9,
          (Math.random() - 0.5) * 9,
          (Math.random() - 0.5) * 9
        );
        p.maxLife = 1.05 + Math.random() * 0.45;
        p.life = p.maxLife;
      }
    };

    apiRef.current = {
      triggerSpin: () => {
        spinVelocity = 5.4;
        orbitBoost = 3.5;
        corePulse = 0.85;
      },
      triggerPopBurst: () => {
        spinVelocity = 2.6;
        launch3DBurst(true);
      },
      applyMood: (mood) => {
        crystalCoreMat.color.set(mood.coreColor);
        ringMaterials.forEach((mat, i) => mat.color.set(mood.ringColors[i % mood.ringColors.length]));
        bookBottomObj.coverMat.color.set(mood.bookColors[0]);
        bookMiddleObj.coverMat.color.set(mood.bookColors[1]);
        bookTopObj.coverMat.color.set(mood.bookColors[2]);
        launch3DBurst(false);
      },
    };

    const resize = () => {
      const rect = container.getBoundingClientRect();
      const width = Math.max(240, Math.round(rect.width));
      const height = Math.max(260, Math.round(rect.height));
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isSoftwareGl ? 1 : 2));
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.position.z = width < 420 ? 8.3 : 7.5;
      camera.updateProjectionMatrix();
    };
    resize();

    const resizeObserver = new ResizeObserver(() => resize());
    resizeObserver.observe(container);

    const onPointerMove = (e: PointerEvent) => {
      const rect = container.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        pointerNormX = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        pointerNormY = ((e.clientY - rect.top) / rect.height) * 2 - 1;
      }
      if (dragging) {
        const dx = e.clientX - lastClientX;
        const dy = e.clientY - lastClientY;
        dragDistance += Math.abs(dx) + Math.abs(dy);
        lastClientX = e.clientX;
        lastClientY = e.clientY;
        userYaw += dx * 0.009;
        userPitch = THREE.MathUtils.clamp(userPitch + dy * 0.0055, -0.45, 0.45);
      }
    };

    const onPointerDown = (e: PointerEvent) => {
      dragging = true;
      dragDistance = 0;
      setIsDragging(true);
      lastClientX = e.clientX;
      lastClientY = e.clientY;
    };

    const onPointerUp = () => {
      if (dragging && dragDistance < 10) {
        // Pure tap/click -> trigger joyful 3D confetti burst + cap toss!
        spinVelocity = 2.4;
        launch3DBurst(true);
        setPopCount((c) => c + 1);
      }
      dragging = false;
      setIsDragging(false);
    };

    const onPointerLeave = () => {
      pointerNormX = 0;
      pointerNormY = 0;
      dragging = false;
      setIsDragging(false);
    };

    container.addEventListener('pointermove', onPointerMove, { passive: true });
    container.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointerup', onPointerUp);
    container.addEventListener('pointerleave', onPointerLeave);

    let disposed = false;
    let rafId = 0;
    let elapsed = 0;
    let orbitElapsed = 0;
    let prevTime = performance.now();

    const scheduleAfterDraw = (fn: () => void) => {
      if (typeof MessageChannel !== 'undefined') {
        const ch = new MessageChannel();
        ch.port1.onmessage = () => {
          if (!disposed) {
            rafId = requestAnimationFrame(fn);
          }
        };
        ch.port2.postMessage(undefined);
      } else {
        rafId = requestAnimationFrame(fn);
      }
    };

    const renderFrame = (now: number) => {
      if (disposed) return;

      const dt = Math.min((now - prevTime) / 1000, 0.05);
      prevTime = now;

      if (!reducedMotion) {
        elapsed += dt;
        orbitElapsed += dt * (1 + orbitBoost);
      }

      if (spinVelocity > 0.001) {
        userYaw += spinVelocity * dt;
        spinVelocity = THREE.MathUtils.damp(spinVelocity, 0, 2.8, dt);
      }

      if (orbitBoost > 0.01) {
        orbitBoost = THREE.MathUtils.damp(orbitBoost, 0, 2.5, dt);
      }

      if (corePulse > 0.005) {
        corePulse = THREE.MathUtils.damp(corePulse, 0, 5.2, dt);
      }
      const coreScale = 1 + Math.sin(corePulse * Math.PI) * 0.24;
      crystalCore.scale.setScalar(coreScale);

      // Graduation cap playful toss gravity physics
      if (capTossOffset > 0 || capTossVelocity > 0) {
        capTossOffset += capTossVelocity * dt;
        capTossVelocity -= 9.5 * dt;
        capTossSpin += 9.0 * dt;
        if (capTossOffset <= 0) {
          capTossOffset = 0;
          capTossVelocity = 0;
          capTossSpin = 0;
        }
      }

      // 3D burst particle pool physics
      for (let i = 0; i < burstPool.length; i++) {
        const p = burstPool[i];
        if (p.life > 0) {
          p.life -= dt;
          if (p.life <= 0) {
            p.mesh.visible = false;
          } else {
            p.vel.y -= 5.8 * dt;
            p.vel.multiplyScalar(0.985);
            p.mesh.position.addScaledVector(p.vel, dt);
            p.mesh.rotation.x += p.spin.x * dt;
            p.mesh.rotation.y += p.spin.y * dt;
            p.mesh.rotation.z += p.spin.z * dt;
            const ratio = Math.max(0.01, p.life / p.maxLife);
            p.mesh.scale.setScalar(ratio * 1.1);
          }
        }
      }

      const targetYaw =
        userYaw + pointerNormX * 0.28 + (reducedMotion ? 0 : Math.sin(elapsed * 0.55) * 0.12);
      const targetPitch =
        userPitch + pointerNormY * 0.15 + (reducedMotion ? 0 : Math.cos(elapsed * 0.45) * 0.04);

      sculptureRoot.rotation.y = THREE.MathUtils.damp(sculptureRoot.rotation.y, targetYaw, 5.5, dt || 0.016);
      sculptureRoot.rotation.x = THREE.MathUtils.damp(sculptureRoot.rotation.x, targetPitch, 5.5, dt || 0.016);

      atomGroup.position.y = 0.72 + Math.sin(elapsed * 1.55) * 0.09;
      crystalCore.rotation.y = orbitElapsed * 0.52;
      crystalCore.rotation.x = orbitElapsed * 0.34;
      innerSpark.rotation.y = -orbitElapsed * 0.9;

      for (let i = 0; i < orbitPivots.length; i++) {
        orbitPivots[i].pivot.rotation.z = orbitElapsed * orbitPivots[i].speed + i * 2.1;
      }

      capGroup.position.y = 1.38 + Math.sin(elapsed * 1.3 + 0.8) * 0.11 + capTossOffset;
      capGroup.rotation.y = 0.42 + Math.sin(elapsed * 0.85) * 0.16 + capTossSpin;

      pencilGroup.position.y = 0.24 + Math.cos(elapsed * 1.4 + 0.4) * 0.1;
      pencilGroup.rotation.y = -0.25 + orbitElapsed * 0.35;

      accentRing.rotation.x = orbitElapsed * 0.75;
      accentRing.rotation.y = orbitElapsed * 0.5;
      accentRing.position.y = 1.44 + Math.sin(elapsed * 1.8) * 0.08;

      accentPrism.rotation.y = -orbitElapsed * 0.85;
      accentPrism.rotation.z = orbitElapsed * 0.45;
      accentPrism.position.y = -0.25 + Math.cos(elapsed * 1.6) * 0.09;

      accentSphere.position.y = -1.16 + Math.sin(elapsed * 1.7 + 1.4) * 0.07;

      _vecA.set(0, -1.24 + Math.sin(elapsed * 1.1) * 0.03, 0.05);
      bookStack.position.copy(_vecA);

      renderer.render(scene, camera);

      if (isSoftwareGl) {
        scheduleAfterDraw(() => renderFrame(performance.now()));
      } else {
        rafId = requestAnimationFrame(renderFrame);
      }
    };

    renderer.render(scene, camera);
    rafId = requestAnimationFrame(renderFrame);

    return () => {
      disposed = true;
      apiRef.current = null;
      cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      container.removeEventListener('pointermove', onPointerMove);
      container.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointerup', onPointerUp);
      container.removeEventListener('pointerleave', onPointerLeave);

      scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry.dispose();
          if (Array.isArray(obj.material)) {
            obj.material.forEach((m) => m.dispose());
          } else {
            obj.material.dispose();
          }
        }
      });
      burstGeos.forEach((g) => g.dispose());
      pageTexture.dispose();
      shadowTexture.dispose();
      envRT.dispose();
      pmremGenerator.dispose();
      renderer.dispose();
      if (canvas.parentElement === container) {
        container.removeChild(canvas);
      }
    };
  }, []);

  const handleCycleMood = () => {
    const next = (moodIndex + 1) % STUDIO_MOODS.length;
    setMoodIndex(next);
    apiRef.current?.applyMood(STUDIO_MOODS[next]);
  };

  const handlePop = () => {
    setPopCount((c) => c + 1);
    apiRef.current?.triggerPopBurst();
  };

  const handleSpin = () => {
    apiRef.current?.triggerSpin();
  };

  return (
    <div className={`relative select-none ${className}`}>
      {/* Warm sunlit colorful studio backdrop behind the transparent WebGL canvas (no backdrop-filter) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-3 rounded-[2.25rem] opacity-95 transition-all duration-500"
        style={{ background: activeMood.backdrop }}
      />

      {webglFailed ? (
        <div className="relative flex h-full w-full items-center justify-center rounded-[2.25rem] border border-[#111827]/10 p-8">
          <svg
            viewBox="0 0 360 320"
            className="h-full max-h-[340px] w-full"
            role="img"
            aria-label={lang === 'bn' ? 'মেন্টোরিয়াম ৩ডি একাডেমিক ইলাস্ট্রেশন' : 'Mentorium academic sculpture'}
          >
            <ellipse cx="180" cy="272" rx="110" ry="18" fill="#4F46E5" opacity="0.12" />
            <rect x="86" y="218" width="188" height="32" rx="8" fill="#4F46E5" />
            <rect x="98" y="184" width="166" height="30" rx="8" fill="#FF5A36" />
            <rect x="112" y="152" width="140" height="28" rx="8" fill="#059669" />
            <ellipse cx="180" cy="96" rx="74" ry="26" fill="none" stroke="#FF5A36" strokeWidth="6" transform="rotate(-24 180 96)" />
            <ellipse cx="180" cy="96" rx="74" ry="26" fill="none" stroke="#F59E0B" strokeWidth="6" transform="rotate(28 180 96)" />
            <circle cx="180" cy="96" r="28" fill="#6366F1" />
            <circle cx="244" cy="70" r="10" fill="#10B981" />
            <circle cx="114" cy="118" r="9" fill="#F59E0B" />
          </svg>
        </div>
      ) : (
        <div
          ref={containerRef}
          aria-label={
            lang === 'bn'
              ? 'ইন্টারেক্টিভ ৩ডি একাডেমিক মডেল — ঘোরাতে ড্র্যাগ বা ট্যাপ করুন'
              : 'Interactive 3D academic model — drag to rotate or tap to pop'
          }
          className={`relative h-full w-full ${isDragging ? 'cursor-grabbing' : 'cursor-grab'}`}
        />
      )}

      {/* Playful Minimal 3D Toy Controls neatly tucked along the bottom edge */}
      {!webglFailed && (
        <div className="absolute bottom-5 left-0 right-0 z-10 flex items-center justify-center gap-2 px-4">
          <button
            type="button"
            onClick={handleSpin}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#111827]/10 bg-white/95 px-3 py-1.5 text-[11px] font-bold text-[#1F2937] shadow-xs transition-all hover:-translate-y-0.5 hover:border-[#6366F1]/40 hover:text-[#4F46E5] active:scale-95"
          >
            <RotateCw className="h-3 w-3 text-[#6366F1]" />
            <span>{lang === 'bn' ? 'ঘোরান' : 'Spin'}</span>
          </button>

          <button
            type="button"
            onClick={handlePop}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#FF5A36]/20 bg-white/95 px-3 py-1.5 text-[11px] font-bold text-[#1F2937] shadow-xs transition-all hover:-translate-y-0.5 hover:border-[#FF5A36]/50 hover:text-[#E14322] active:scale-95"
          >
            <Sparkles className="h-3 w-3 text-[#FF5A36]" />
            <span>
              {lang === 'bn' ? 'পপ!' : 'Pop!'}
              {popCount > 0 ? ` · ${popCount}` : ''}
            </span>
          </button>

          <button
            type="button"
            onClick={handleCycleMood}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#111827]/10 bg-white/95 px-3 py-1.5 text-[11px] font-bold text-[#1F2937] shadow-xs transition-all hover:-translate-y-0.5 hover:border-[#10B981]/45 hover:text-[#047857] active:scale-95"
          >
            <Palette className="h-3 w-3" style={{ color: activeMood.dotColor }} />
            <span>{lang === 'bn' ? 'রং বদলান' : 'Color'}</span>
          </button>
        </div>
      )}
    </div>
  );
}
