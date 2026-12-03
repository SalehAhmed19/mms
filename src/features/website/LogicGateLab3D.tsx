import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  ArrowRight,
  CheckCircle2,
  HelpCircle,
  Lightbulb,
  RotateCcw,
  Sparkles,
  Trophy,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  ALL_LOGIC_GATES,
  LOGIC_GATE_CATALOG,
  LOGIC_MISSIONS,
  type LogicGateType,
  type LogicLabMode,
  type LogicLabState,
  createInitialLogicLabState,
  getTruthTable,
  loadLogicMission,
  selectLogicMode,
  selectSandboxGate,
  submitMysteryGuess,
  toggleLogicSwitch,
} from '../../lib/logicGateEngine';
import {
  LogicLabAudio,
  createCircuitWireRig,
  createDeskWoodTexture,
  createLightBulbRig,
  createLogicChipRig,
  createPcbTexture,
  createSoftSkyBackdrop,
  createToggleSwitchRig,
} from './logicLabModels';

interface LogicGateLab3DProps {
  lang: 'bn' | 'en';
}

interface SparkParticle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  scale: number;
  color: THREE.Color;
}

const SPARK_POOL_SIZE = 44;
const SPARK_PALETTE = [
  new THREE.Color(0xfbbf24),
  new THREE.Color(0x10b981),
  new THREE.Color(0xff5a36),
  new THREE.Color(0x6366f1),
  new THREE.Color(0xfef08a),
];

const _dummy = new THREE.Object3D();
const _rayMouse = new THREE.Vector2();
const _camGoal = new THREE.Vector3();

function detectSoftwareWebGL(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export const LogicGateLab3D: React.FC<LogicGateLab3DProps> = ({ lang }) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const audioRef = useRef<LogicLabAudio>(new LogicLabAudio());

  const [labState, setLabState] = useState<LogicLabState>(() => createInitialLogicLabState('game'));
  const [muted, setMuted] = useState(false);
  const [webglError, setWebglError] = useState(false);

  const labStateRef = useRef<LogicLabState>(labState);
  labStateRef.current = labState;

  const inViewRef = useRef(true);
  const pointerTiltRef = useRef({ x: 0, y: 0 });
  const burstTriggerRef = useRef<(() => void) | null>(null);

  const currentMission = LOGIC_MISSIONS[labState.levelIndex] || LOGIC_MISSIONS[0];
  const isMysteryHidden =
    labState.mode === 'game' && currentMission.kind === 'mystery' && !labState.levelSolved;
  const gateMeta = LOGIC_GATE_CATALOG[labState.gate];
  const isSingleInput = gateMeta.inputs === 1;
  const truthTable = useMemo(() => getTruthTable(labState.gate), [labState.gate]);

  const handleToggleSwitch = useCallback((which: 'A' | 'B') => {
    audioRef.current.unlock();
    setLabState((prev) => {
      const { nextState, justSolved } = toggleLogicSwitch(prev, which);
      if (nextState === prev) return prev;
      const turnedOn = which === 'A' ? nextState.switchA === 1 : nextState.switchB === 1;
      audioRef.current.playSwitch(turnedOn);
      if (justSolved) {
        audioRef.current.playMissionSolved();
        burstTriggerRef.current?.();
      } else if (nextState.output === 1 && prev.output === 0) {
        audioRef.current.playBulbOn();
      }
      return nextState;
    });
  }, []);

  const toggleSwitchRef = useRef(handleToggleSwitch);
  toggleSwitchRef.current = handleToggleSwitch;

  const handleModeSwitch = (mode: LogicLabMode) => {
    audioRef.current.unlock();
    setLabState((prev) => selectLogicMode(prev, mode));
  };

  const handleSelectGate = (gate: LogicGateType) => {
    audioRef.current.unlock();
    audioRef.current.playSwitch(true);
    setLabState((prev) => selectSandboxGate(prev, gate));
  };

  const handleSelectMission = (idx: number) => {
    audioRef.current.unlock();
    setLabState((prev) => loadLogicMission(prev, idx));
  };

  const handleNextMission = () => {
    audioRef.current.unlock();
    const nextIdx = (labState.levelIndex + 1) % LOGIC_MISSIONS.length;
    setLabState((prev) => loadLogicMission(prev, nextIdx));
  };

  const handleMysteryGuess = (guess: LogicGateType) => {
    audioRef.current.unlock();
    setLabState((prev) => {
      const { nextState, correct } = submitMysteryGuess(prev, guess);
      if (correct) {
        audioRef.current.playMissionSolved();
        burstTriggerRef.current?.();
      } else {
        audioRef.current.playWrongGuess();
      }
      return nextState;
    });
  };

  const handleResetMission = () => {
    audioRef.current.unlock();
    if (labState.mode === 'game') {
      setLabState((prev) => loadLogicMission(prev, prev.levelIndex));
    } else {
      setLabState((prev) => ({
        ...prev,
        switchA: 0,
        switchB: 0,
        output: prev.gate === 'NOT' || prev.gate === 'NAND' || prev.gate === 'NOR' || prev.gate === 'XNOR' ? 1 : 0,
      }));
    }
  };

  const handleToggleMute = () => {
    audioRef.current.unlock();
    const next = !muted;
    audioRef.current.muted = next;
    setMuted(next);
  };

  // Mount Three.js 3D Workbench ONCE (never tears down on React HUD updates)
  useEffect(() => {
    const mount = canvasMountRef.current;
    const container = containerRef.current;
    if (!mount || !container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglError(true);
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const initW = Math.max(320, mount.clientWidth || 720);
    const initH = Math.max(280, mount.clientHeight || 460);
    renderer.setSize(initW, initH);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    mount.innerHTML = '';
    mount.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const skyTex = createSoftSkyBackdrop();
    scene.background = skyTex;
    scene.fog = new THREE.Fog(0x475569, 20, 44);

    const camera = new THREE.PerspectiveCamera(42, initW / initH, 0.1, 80);
    camera.position.set(0.2, 6.2, 8.1);
    camera.lookAt(0, 0.55, 0.15);

    // Studio environment map for metallic brass, gold IC legs & glass dome reflections
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTarget = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;
    pmremGenerator.dispose();

    // Warm/Cool 3-point studio lighting rig
    const hemiLight = new THREE.HemisphereLight(0xe0e7ff, 0xfde68a, 0.92);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfffbeb, 1.45);
    keyLight.position.set(7, 12, 8);
    if (!isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.near = 2;
      keyLight.shadow.camera.far = 32;
      keyLight.shadow.camera.left = -8;
      keyLight.shadow.camera.right = 8;
      keyLight.shadow.camera.top = 7;
      keyLight.shadow.camera.bottom = -7;
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.02;
    }
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x818cf8, 0.55);
    rimLight.position.set(-8, 6, -7);
    scene.add(rimLight);

    const maxAniso = renderer.capabilities.getMaxAnisotropy();

    // 1. Warm Studio Oak Desk Tabletop (grounded environment, no floating void)
    const deskTex = createDeskWoodTexture(maxAniso);
    const deskGeo = new THREE.PlaneGeometry(42, 32);
    deskGeo.rotateX(-Math.PI / 2);
    const deskMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: deskTex,
      roughness: 0.78,
      metalness: 0.04,
    });
    const desk = new THREE.Mesh(deskGeo, deskMat);
    desk.position.y = -0.26;
    desk.receiveShadow = true;
    scene.add(desk);

    // 2. Chamfered Aluminum Electronics Lab Tray + Deep Navy PCB Circuit Board
    const trayGeo = new THREE.BoxGeometry(10.7, 0.24, 5.4);
    const trayMat = new THREE.MeshStandardMaterial({
      color: 0xcbd5e1,
      roughness: 0.32,
      metalness: 0.65,
    });
    const tray = new THREE.Mesh(trayGeo, trayMat);
    tray.position.set(0, -0.14, 0);
    tray.receiveShadow = true;
    tray.castShadow = true;
    scene.add(tray);

    const pcbTex = createPcbTexture(maxAniso);
    const pcbGeo = new THREE.PlaneGeometry(10.2, 4.9);
    pcbGeo.rotateX(-Math.PI / 2);
    const pcbMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: pcbTex,
      roughness: 0.62,
      metalness: 0.14,
    });
    const pcb = new THREE.Mesh(pcbGeo, pcbMat);
    pcb.position.set(0, 0.0, 0);
    pcb.receiveShadow = true;
    scene.add(pcb);

    // 3. Composite Interactive Hardware Modules seated flush on PCB (y = 0)
    const switchA = createToggleSwitchRig('A', maxAniso);
    switchA.group.position.set(-3.45, 0.01, -1.05);
    scene.add(switchA.group);

    const switchB = createToggleSwitchRig('B', maxAniso);
    switchB.group.position.set(-3.45, 0.01, 1.05);
    scene.add(switchB.group);

    const chipRig = createLogicChipRig(maxAniso);
    chipRig.group.position.set(0, 0.01, 0);
    scene.add(chipRig.group);

    const bulbRig = createLightBulbRig();
    bulbRig.group.position.set(3.45, 0.01, 0);
    scene.add(bulbRig.group);

    // 4. Curved 3D Circuit Wires + Traveling Energy Pulses
    const wireA = createCircuitWireRig(
      [
        new THREE.Vector3(-2.55, 0.18, -1.05),
        new THREE.Vector3(-2.0, 0.28, -0.95),
        new THREE.Vector3(-1.55, 0.22, -0.45),
        new THREE.Vector3(-1.26, 0.14, -0.26),
      ],
      0x10b981
    );
    scene.add(wireA.group);

    const wireB = createCircuitWireRig(
      [
        new THREE.Vector3(-2.55, 0.18, 1.05),
        new THREE.Vector3(-2.0, 0.28, 0.95),
        new THREE.Vector3(-1.55, 0.22, 0.45),
        new THREE.Vector3(-1.26, 0.14, 0.26),
      ],
      0x10b981
    );
    scene.add(wireB.group);

    const wireOut = createCircuitWireRig(
      [
        new THREE.Vector3(1.26, 0.14, 0),
        new THREE.Vector3(1.9, 0.26, 0),
        new THREE.Vector3(2.55, 0.2, 0),
        new THREE.Vector3(2.85, 0.18, 0),
      ],
      0xfbbf24
    );
    scene.add(wireOut.group);

    // 5. Celebration Spark Particles around the Bulb (InstancedMesh, zero GC)
    const sparkGeo = new THREE.OctahedronGeometry(0.12, 0);
    const sparkMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xfef08a,
      emissiveIntensity: 0.55,
      roughness: 0.2,
      metalness: 0.4,
    });
    const sparkMesh = new THREE.InstancedMesh(sparkGeo, sparkMat, SPARK_POOL_SIZE);
    sparkMesh.frustumCulled = false;
    scene.add(sparkMesh);

    const sparkPool: SparkParticle[] = Array.from({ length: SPARK_POOL_SIZE }, () => ({
      active: false,
      x: 0,
      y: -20,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      life: 0,
      maxLife: 0.8,
      scale: 0,
      color: SPARK_PALETTE[0],
    }));

    const triggerVictoryBurst = () => {
      for (let i = 0; i < SPARK_POOL_SIZE; i++) {
        const p = sparkPool[i];
        const theta = (i / SPARK_POOL_SIZE) * Math.PI * 2 + Math.random() * 0.4;
        const spd = 1.6 + Math.random() * 3.4;
        p.active = true;
        p.x = 3.45;
        p.y = 1.55;
        p.z = 0;
        p.vx = Math.cos(theta) * spd;
        p.vy = 2.1 + Math.random() * 3.2;
        p.vz = Math.sin(theta) * spd;
        p.life = 0;
        p.maxLife = 0.65 + Math.random() * 0.45;
        p.scale = 0.75 + Math.random() * 0.7;
        p.color = SPARK_PALETTE[i % SPARK_PALETTE.length];
      }
    };
    burstTriggerRef.current = triggerVictoryBurst;

    // 6. Direct 3D Raycasting on Switch A & Switch B hit proxies
    const raycaster = new THREE.Raycaster();
    const hitTargets = [switchA.hitMesh, switchB.hitMesh];
    let lastHoverCheck = 0;

    const getRaycastHit = (clientX: number, clientY: number): 'A' | 'B' | null => {
      const rect = renderer.domElement.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;
      _rayMouse.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      _rayMouse.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(_rayMouse, camera);
      const hits = raycaster.intersectObjects(hitTargets, false);
      if (hits.length === 0) return null;
      const id = hits[0].object.userData.switchId as 'A' | 'B' | undefined;
      if (id === 'B' && LOGIC_GATE_CATALOG[labStateRef.current.gate].inputs === 1) {
        return null;
      }
      return id ?? null;
    };

    const onPointerMove = (e: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
        pointerTiltRef.current.x = Math.max(-1, Math.min(1, nx));
        pointerTiltRef.current.y = Math.max(-1, Math.min(1, ny));
      }
      const now = performance.now();
      if (now - lastHoverCheck < 55) return;
      lastHoverCheck = now;
      const hovered = getRaycastHit(e.clientX, e.clientY);
      renderer.domElement.style.cursor = hovered ? 'pointer' : 'default';
    };

    const onPointerLeave = () => {
      pointerTiltRef.current.x = 0;
      pointerTiltRef.current.y = 0;
      renderer.domElement.style.cursor = 'default';
    };

    const onCanvasClick = (e: MouseEvent) => {
      const hit = getRaycastHit(e.clientX, e.clientY);
      if (hit) {
        toggleSwitchRef.current(hit);
      }
    };

    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerleave', onPointerLeave);
    renderer.domElement.addEventListener('click', onCanvasClick);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setWebglError(true);
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    const ro = new ResizeObserver(() => {
      const w = Math.max(320, mount.clientWidth);
      const h = Math.max(260, mount.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    ro.observe(mount);

    const io = new IntersectionObserver(
      (entries) => {
        inViewRef.current = entries[0]?.isIntersecting ?? true;
      },
      { threshold: 0.05 }
    );
    io.observe(container);

    // Track last painted chip state so we only repaint the 512px canvas texture when needed
    let lastChipKey = '';
    let bulbIntensity = 0;
    let disposed = false;
    let frameId = 0;
    let lastTime = performance.now();
    let elapsed = 0;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const st = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (st === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 85);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    const tick = () => {
      if (disposed) return;

      const now = performance.now();
      const rawDt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      if (!inViewRef.current) {
        frameId = window.setTimeout(tick, 220);
        return;
      }

      elapsed += rawDt;
      const s = labStateRef.current;
      const mission = LOGIC_MISSIONS[s.levelIndex];
      const mysteryMasked = s.mode === 'game' && mission?.kind === 'mystery' && !s.levelSolved;
      const singleInput = LOGIC_GATE_CATALOG[s.gate].inputs === 1;

      // Update microchip schematic texture only when gate/mystery/output changes
      const chipKey = `${s.gate}|${mysteryMasked ? 1 : 0}|${s.output}`;
      if (chipKey !== lastChipKey) {
        chipRig.updateGateFace(s.gate, mysteryMasked, s.output === 1);
        lastChipKey = chipKey;
      }

      // Show or tuck away Switch B & Wire B cleanly for 1-input NOT gate
      switchB.group.visible = !singleInput;
      wireB.group.visible = !singleInput;
      switchA.group.position.z = THREE.MathUtils.damp(
        switchA.group.position.z,
        singleInput ? 0 : -1.05,
        10,
        rawDt
      );

      // Smooth damped toggle-lever angles + glowing LEDs
      const targetAngleA = s.switchA === 1 ? 0.54 : -0.54;
      switchA.currentAngle = THREE.MathUtils.damp(switchA.currentAngle, targetAngleA, 14, rawDt);
      switchA.leverPivot.rotation.z = -switchA.currentAngle;
      switchA.knobMat.color.setHex(s.switchA === 1 ? 0x10b981 : 0xff5a36);
      switchA.knobMat.emissive.setHex(s.switchA === 1 ? 0x059669 : 0x7c2d12);
      switchA.knobMat.emissiveIntensity = s.switchA === 1 ? 0.65 : 0.15;
      switchA.ledMat.color.setHex(s.switchA === 1 ? 0x34d399 : 0x475569);
      switchA.ledMat.emissiveIntensity = s.switchA === 1 ? 1.4 : 0.0;

      const targetAngleB = s.switchB === 1 ? 0.54 : -0.54;
      switchB.currentAngle = THREE.MathUtils.damp(switchB.currentAngle, targetAngleB, 14, rawDt);
      switchB.leverPivot.rotation.z = -switchB.currentAngle;
      switchB.knobMat.color.setHex(s.switchB === 1 ? 0x10b981 : 0x6366f1);
      switchB.knobMat.emissive.setHex(s.switchB === 1 ? 0x059669 : 0x312e81);
      switchB.knobMat.emissiveIntensity = s.switchB === 1 ? 0.65 : 0.15;
      switchB.ledMat.color.setHex(s.switchB === 1 ? 0x34d399 : 0x475569);
      switchB.ledMat.emissiveIntensity = s.switchB === 1 ? 1.4 : 0.0;

      // Update glowing wires + traveling energy pulses
      wireA.updateSignal(s.switchA === 1, elapsed);
      wireB.updateSignal(!singleInput && s.switchB === 1, elapsed);
      wireOut.updateSignal(s.output === 1, elapsed);

      // Smooth warm tungsten Edison Bulb glow & real PointLight illumination
      const targetBulb = s.output === 1 ? 1 : 0;
      bulbIntensity = THREE.MathUtils.damp(bulbIntensity, targetBulb, 11, rawDt);
      const shimmer = s.output === 1 ? 1 + Math.sin(elapsed * 8) * 0.05 : 1;
      bulbRig.filamentMat.emissiveIntensity = bulbIntensity * 4.8 * shimmer;
      bulbRig.coreMat.emissiveIntensity = bulbIntensity * 4.2 * shimmer;
      bulbRig.coreMat.color.setHex(bulbIntensity > 0.25 ? 0xfef08a : 0x64748b);
      bulbRig.bulbLight.intensity = bulbIntensity * 9.5 * shimmer;
      bulbRig.glowMat.opacity = bulbIntensity * 0.44 * shimmer;
      bulbRig.glowSphere.scale.setScalar(0.84 + bulbIntensity * 0.4);

      // Update pooled celebration spark particles
      let anySpark = false;
      for (let i = 0; i < SPARK_POOL_SIZE; i++) {
        const pt = sparkPool[i];
        if (pt.active) {
          pt.life += rawDt;
          if (pt.life >= pt.maxLife) {
            pt.active = false;
            _dummy.position.set(0, -20, 0);
            _dummy.scale.setScalar(0.001);
          } else {
            anySpark = true;
            pt.vy -= 9.5 * rawDt;
            pt.x += pt.vx * rawDt;
            pt.y += pt.vy * rawDt;
            pt.z += pt.vz * rawDt;
            const sc = pt.scale * (1 - pt.life / pt.maxLife);
            _dummy.position.set(pt.x, pt.y, pt.z);
            _dummy.rotation.set(pt.life * 6, pt.life * 4, 0);
            _dummy.scale.setScalar(Math.max(0.01, sc));
          }
          _dummy.updateMatrix();
          sparkMesh.setMatrixAt(i, _dummy.matrix);
          sparkMesh.setColorAt(i, pt.color);
        } else {
          _dummy.position.set(0, -20, 0);
          _dummy.scale.setScalar(0.001);
          _dummy.updateMatrix();
          sparkMesh.setMatrixAt(i, _dummy.matrix);
        }
      }
      if (anySpark || elapsed < 0.2) {
        sparkMesh.instanceMatrix.needsUpdate = true;
        if (sparkMesh.instanceColor) sparkMesh.instanceColor.needsUpdate = true;
      }

      // Gentle damped camera parallax so the 3D circuit feels tangible and alive
      const px = pointerTiltRef.current.x;
      const py = pointerTiltRef.current.y;
      _camGoal.set(0.15 + px * 0.65, 6.1 - py * 0.35, 8.05);
      camera.position.lerp(_camGoal, 1 - Math.exp(-5 * rawDt));
      camera.lookAt(0, 0.52, 0.15);

      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = window.requestAnimationFrame(tick);
      }
    };

    tick();

    return () => {
      disposed = true;
      burstTriggerRef.current = null;
      window.cancelAnimationFrame(frameId);
      window.clearTimeout(frameId);
      ro.disconnect();
      io.disconnect();
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerleave', onPointerLeave);
      renderer.domElement.removeEventListener('click', onCanvasClick);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      switchA.dispose();
      switchB.dispose();
      chipRig.dispose();
      bulbRig.dispose();
      wireA.dispose();
      wireB.dispose();
      wireOut.dispose();
      skyTex.dispose();
      deskTex.dispose();
      deskGeo.dispose();
      deskMat.dispose();
      trayGeo.dispose();
      trayMat.dispose();
      pcbTex.dispose();
      pcbGeo.dispose();
      pcbMat.dispose();
      sparkGeo.dispose();
      sparkMat.dispose();
      envTarget.dispose();
      renderer.dispose();
    };
  }, []);

  const copy =
    lang === 'bn'
      ? {
          modeGame: 'গেম চ্যালেঞ্জ (৮ মিশন)',
          modeSandbox: 'ফ্রি ল্যাব (৭ গেট)',
          scoreLabel: 'স্কোর',
          missionLabel: 'মিশন',
          switchA: 'সুইচ A',
          switchB: 'সুইচ B',
          lampOn: 'লাইট জ্বলছে (1)',
          lampOff: 'লাইট বন্ধ (0)',
          hintBtn: 'ইঙ্গিত দেখুন',
          hideHint: 'ইঙ্গিত লুকান',
          resetBtn: 'রিসেট',
          nextMission: 'পরবর্তী মিশন',
          playFirstAgain: 'আবার মিশন ১',
          solvedBanner: 'দারুণ! মিশন সম্পন্ন হয়েছে!',
          allSolvedBanner: 'অভিনন্দন! সব লজিক গেট মাস্টার করে ফেলেছেন!',
          truthTitle: 'লাইভ সত্যক সারণি (Truth Table)',
          mysteryPrompt: '৩ডি সুইচ অন-অফ করে পরীক্ষা করুন — ভেতরে কোন গেট আছে?',
          wrongGuessMsg: 'এটি নয়! সুইচ A ও B ফ্লিপ করে লাইটের আচরণ আবার দেখুন।',
          sandboxSelectTitle: 'যেকোনো লজিক গেট বেছে নিন',
          clickHint3D: 'টিপস: সরাসরি ৩ডি সুইচে ক্লিক করেও অন-অফ করতে পারবেন!',
          outputCol: 'আউটপুট Y',
          realWorldLabel: 'বাস্তব উদাহরণ:',
        }
      : {
          modeGame: 'Puzzle Game (8 Missions)',
          modeSandbox: 'Free Lab (7 Gates)',
          scoreLabel: 'Score',
          missionLabel: 'Mission',
          switchA: 'Switch A',
          switchB: 'Switch B',
          lampOn: 'Bulb ON (1)',
          lampOff: 'Bulb OFF (0)',
          hintBtn: 'Show Hint',
          hideHint: 'Hide Hint',
          resetBtn: 'Reset',
          nextMission: 'Next Mission',
          playFirstAgain: 'Replay Mission 1',
          solvedBanner: 'Awesome! Mission Complete!',
          allSolvedBanner: 'Champion! You mastered all Logic Gates!',
          truthTitle: 'Live Truth Table',
          mysteryPrompt: 'Test the 3D switches — which hidden gate is inside the chip?',
          wrongGuessMsg: 'Not quite! Toggle Switch A & B to observe the bulb again.',
          sandboxSelectTitle: 'Choose Any Logic Gate',
          clickHint3D: 'Tip: Click directly on the 3D toggle switches or use the dock below!',
          outputCol: 'OUT Y',
          realWorldLabel: 'Real-world idea:',
        };

  return (
    <div
      ref={containerRef}
      data-testid="logic-gate-lab"
      data-mode={labState.mode}
      data-gate={labState.gate}
      data-output={labState.output}
      data-solved={labState.levelSolved ? 'true' : 'false'}
      data-score={labState.score}
      className="rounded-[2rem] border border-[#111827]/10 bg-white p-4 shadow-[0_24px_60px_-28px_rgba(17,24,39,0.22)] sm:p-6"
    >
      {/* Top Toolbar: Mode Switcher + Clean Unboxed Score/Progress + Mute */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-[#111827]/[0.07] pb-4">
        <div className="inline-flex items-center rounded-xl bg-[#F3F4F6] p-1">
          <button
            type="button"
            data-testid="logic-mode-game"
            onClick={() => handleModeSwitch('game')}
            className={`whitespace-nowrap rounded-lg px-3.5 py-2 text-xs font-bold transition-colors sm:text-sm ${
              labState.mode === 'game'
                ? 'bg-[#111827] text-white shadow-sm'
                : 'text-[#4B5563] hover:text-[#111827]'
            }`}
          >
            {copy.modeGame}
          </button>
          <button
            type="button"
            data-testid="logic-mode-sandbox"
            onClick={() => handleModeSwitch('sandbox')}
            className={`whitespace-nowrap rounded-lg px-3.5 py-2 text-xs font-bold transition-colors sm:text-sm ${
              labState.mode === 'sandbox'
                ? 'bg-[#4F46E5] text-white shadow-sm'
                : 'text-[#4B5563] hover:text-[#111827]'
            }`}
          >
            {copy.modeSandbox}
          </button>
        </div>

        <div className="flex items-center gap-4">
          <div className="flex items-center gap-3 text-xs font-semibold text-[#4B5563] tabular-nums sm:text-sm">
            <span className="inline-flex items-center gap-1.5 font-extrabold text-[#111827]">
              <Trophy className="h-4 w-4 text-[#F59E0B]" />
              {copy.scoreLabel}: <span data-testid="logic-score-val">{labState.score}</span>
            </span>
            <span aria-hidden="true" className="text-[#D1D5DB]">
              ·
            </span>
            <span>
              {labState.solvedMissionIds.length}/{LOGIC_MISSIONS.length}{' '}
              {lang === 'bn' ? 'সম্পন্ন' : 'Solved'}
            </span>
          </div>

          <button
            type="button"
            onClick={handleToggleMute}
            aria-label={muted ? 'Unmute logic lab audio' : 'Mute logic lab audio'}
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#111827]/10 bg-[#F9FAFB] text-[#111827] transition-colors hover:bg-[#F3F4F6]"
          >
            {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {/* Main Two-Zone Interactive Sandbox Layout */}
      <div className="grid items-stretch gap-5 lg:grid-cols-12">
        {/* LEFT ZONE (8 cols): Interactive 3D Workbench Canvas + Tactile Bottom Switch Dock */}
        <div className="relative flex min-h-[420px] flex-col overflow-hidden rounded-[1.5rem] border border-[#111827]/10 bg-[#E0E7FF] sm:min-h-[490px] lg:col-span-8">
          {/* Isolated WebGL Canvas Mount */}
          <div ref={canvasMountRef} className="absolute inset-0 h-full w-full" />

          {webglError && (
            <div className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-[#F8FAFC] p-6 text-center">
              <p className="text-base font-extrabold text-[#111827]">
                {lang === 'bn' ? '৩ডি সিমুলেটর লোড করা যায়নি' : '3D Simulator Unavailable'}
              </p>
              <p className="mt-1 text-sm text-[#4B5563]">
                {lang === 'bn'
                  ? 'দয়া করে ব্রাউজার রিলোড করে আবার চেষ্টা করুন।'
                  : 'Please reload your browser with WebGL enabled.'}
              </p>
            </div>
          )}

          {/* Top-Left Clean Unboxed Tip Text (zero backdrop-blur over WebGL) */}
          <div className="pointer-events-none relative z-10 flex items-start justify-between gap-2 p-3.5 sm:p-4">
            <div className="rounded-xl bg-[#0F172A]/88 px-3 py-1.5 text-xs font-semibold text-white shadow-sm">
              {copy.clickHint3D}
            </div>
            <button
              type="button"
              onClick={handleResetMission}
              aria-label={copy.resetBtn}
              className="pointer-events-auto inline-flex items-center gap-1.5 rounded-xl bg-white/95 px-3 py-1.5 text-xs font-bold text-[#111827] shadow-sm transition-colors hover:bg-white"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>{copy.resetBtn}</span>
            </button>
          </div>

          {/* Mission Solved Celebration Bar (pinned cleanly in open upper wall space, never covering 3D circuit) */}
          {labState.mode === 'game' && labState.levelSolved && (
            <div
              data-testid="logic-solved-banner"
              className="relative z-20 mx-3.5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#10B981]/35 bg-[#ECFDF5] px-4 py-2.5 shadow-md sm:mx-4"
            >
              <div className="flex items-center gap-2.5">
                <CheckCircle2 className="h-5 w-5 shrink-0 text-[#059669]" />
                <div>
                  <p className="text-sm font-extrabold text-[#065F46]">
                    {labState.solvedMissionIds.length === LOGIC_MISSIONS.length
                      ? copy.allSolvedBanner
                      : copy.solvedBanner}
                  </p>
                  <p className="text-xs font-semibold text-[#047857]">
                    {lang === 'bn'
                      ? `${gateMeta.label} (${gateMeta.formula}) — +${currentMission.points} পয়েন্ট অর্জিত!`
                      : `${gateMeta.label} (${gateMeta.formula}) — +${currentMission.points} pts earned!`}
                  </p>
                </div>
              </div>
              <button
                type="button"
                data-testid="logic-next-mission"
                onClick={handleNextMission}
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl bg-[#059669] px-4 py-2 text-xs font-extrabold text-white shadow-sm transition-colors hover:bg-[#047857] sm:text-sm"
              >
                <span>
                  {labState.levelIndex === LOGIC_MISSIONS.length - 1
                    ? copy.playFirstAgain
                    : copy.nextMission}
                </span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          )}

          {/* Unified Tactile Bottom Control Dock (Switch A, Switch B, Output Bulb Readout — zero backdrop-blur) */}
          <div className="relative z-10 mt-auto flex flex-wrap items-center justify-center gap-2.5 px-3 pb-3.5 pt-2 sm:gap-3 sm:px-4 sm:pb-4">
            <button
              type="button"
              data-testid="logic-switch-a"
              aria-pressed={labState.switchA === 1}
              onClick={() => handleToggleSwitch('A')}
              className={`inline-flex min-h-[44px] items-center gap-2.5 whitespace-nowrap rounded-xl border-2 px-4 py-2 text-xs font-extrabold shadow-md transition-transform active:scale-95 sm:text-sm ${
                labState.switchA === 1
                  ? 'border-[#10B981] bg-[#065F46] text-white'
                  : 'border-[#334155] bg-[#0F172A] text-white hover:bg-[#1E293B]'
              }`}
            >
              <span>{copy.switchA}</span>
              <span className="rounded-md bg-white/15 px-2 py-0.5 font-mono text-xs tabular-nums">
                {labState.switchA === 1 ? 'ON · 1' : 'OFF · 0'}
              </span>
            </button>

            {!isSingleInput && (
              <button
                type="button"
                data-testid="logic-switch-b"
                aria-pressed={labState.switchB === 1}
                onClick={() => handleToggleSwitch('B')}
                className={`inline-flex min-h-[44px] items-center gap-2.5 whitespace-nowrap rounded-xl border-2 px-4 py-2 text-xs font-extrabold shadow-md transition-transform active:scale-95 sm:text-sm ${
                  labState.switchB === 1
                    ? 'border-[#10B981] bg-[#065F46] text-white'
                    : 'border-[#334155] bg-[#0F172A] text-white hover:bg-[#1E293B]'
                }`}
              >
                <span>{copy.switchB}</span>
                <span className="rounded-md bg-white/15 px-2 py-0.5 font-mono text-xs tabular-nums">
                  {labState.switchB === 1 ? 'ON · 1' : 'OFF · 0'}
                </span>
              </button>
            )}

            <div
              data-testid="logic-bulb-status"
              className={`inline-flex min-h-[44px] items-center gap-2 whitespace-nowrap rounded-xl border-2 px-4 py-2 text-xs font-extrabold shadow-md sm:text-sm ${
                labState.output === 1
                  ? 'border-[#F59E0B] bg-[#FFFBEB] text-[#92400E]'
                  : 'border-[#CBD5E1] bg-white text-[#475569]'
              }`}
            >
              <Lightbulb
                className={`h-4 w-4 ${
                  labState.output === 1 ? 'fill-[#FBBF24] text-[#D97706]' : 'text-[#94A3B8]'
                }`}
              />
              <span>{labState.output === 1 ? copy.lampOn : copy.lampOff}</span>
            </div>
          </div>
        </div>

        {/* RIGHT ZONE (4 cols): Guided Mission Deck OR Free Gate Selector + Live Truth Table */}
        <div className="flex flex-col justify-between gap-4 rounded-[1.5rem] border border-[#111827]/[0.08] bg-[#F8FAFC] p-4 sm:p-5 lg:col-span-4">
          {labState.mode === 'game' ? (
            <div className="space-y-4">
              {/* Mission Number Selector Strip (1..8) */}
              <div>
                <p className="mb-2 text-xs font-bold text-[#6B7280]">
                  {copy.missionLabel} {currentMission.levelNumber} / {LOGIC_MISSIONS.length}
                </p>
                <div className="grid grid-cols-8 gap-1.5">
                  {LOGIC_MISSIONS.map((m, idx) => {
                    const isActive = idx === labState.levelIndex;
                    const isSolved = labState.solvedMissionIds.includes(m.id);
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => handleSelectMission(idx)}
                        aria-label={`${copy.missionLabel} ${m.levelNumber}`}
                        className={`flex h-8 items-center justify-center rounded-lg text-xs font-extrabold tabular-nums transition-colors ${
                          isActive
                            ? 'bg-[#111827] text-white'
                            : isSolved
                              ? 'bg-[#D1FAE5] text-[#065F46] hover:bg-[#A7F3D0]'
                              : 'bg-white text-[#4B5563] border border-[#E5E7EB] hover:bg-[#F3F4F6]'
                        }`}
                      >
                        {m.levelNumber}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Active Mission Title & Goal */}
              <div>
                <h3
                  className="text-lg font-extrabold tracking-tight text-[#111827]"
                  style={{ fontFamily: "'Bricolage Grotesque', 'Hind Siliguri', sans-serif" }}
                >
                  {lang === 'bn' ? currentMission.titleBn : currentMission.titleEn}
                </h3>
                <p className="mt-1.5 text-sm leading-relaxed text-[#374151]">
                  {lang === 'bn' ? currentMission.goalBn : currentMission.goalEn}
                </p>
              </div>

              {/* Mystery Boss Mission Guess Buttons */}
              {currentMission.kind === 'mystery' && currentMission.mysteryChoices && (
                <div className="space-y-2.5 rounded-xl border border-[#F59E0B]/30 bg-[#FFFBEB] p-3.5">
                  <p className="text-xs font-bold text-[#92400E]">{copy.mysteryPrompt}</p>
                  <div className="grid grid-cols-2 gap-2">
                    {currentMission.mysteryChoices.map((choice) => (
                      <button
                        key={choice}
                        type="button"
                        data-testid={`mystery-guess-${choice}`}
                        disabled={labState.levelSolved}
                        onClick={() => handleMysteryGuess(choice)}
                        className={`rounded-lg border px-3 py-2 text-xs font-extrabold transition-colors ${
                          labState.levelSolved && choice === currentMission.gate
                            ? 'border-[#10B981] bg-[#059669] text-white'
                            : labState.wrongGuessGate === choice
                              ? 'border-[#EF4444] bg-[#FEE2E2] text-[#991B1B]'
                              : 'border-[#111827]/12 bg-white text-[#111827] hover:border-[#4F46E5] hover:text-[#4F46E5]'
                        }`}
                      >
                        {choice} GATE
                      </button>
                    ))}
                  </div>
                  {labState.wrongGuessGate && !labState.levelSolved && (
                    <p className="text-xs font-semibold text-[#B91C1C]">{copy.wrongGuessMsg}</p>
                  )}
                </div>
              )}

              {/* Toggleable Hint */}
              <div>
                <button
                  type="button"
                  onClick={() => setLabState((prev) => ({ ...prev, showHint: !prev.showHint }))}
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-[#4F46E5] hover:underline"
                >
                  <HelpCircle className="h-3.5 w-3.5" />
                  <span>{labState.showHint ? copy.hideHint : copy.hintBtn}</span>
                </button>
                {labState.showHint && (
                  <p className="mt-1.5 rounded-xl border border-[#4F46E5]/15 bg-[#EEF2FF] px-3 py-2 text-xs font-medium text-[#312E81]">
                    {lang === 'bn' ? currentMission.hintBn : currentMission.hintEn}
                  </p>
                )}
              </div>
            </div>
          ) : (
            /* SANDBOX MODE: 7-Gate Interactive Picker + Concept Explanation */
            <div className="space-y-4">
              <div>
                <p className="mb-2 text-xs font-bold text-[#6B7280]">{copy.sandboxSelectTitle}</p>
                <div className="grid grid-cols-4 gap-1.5">
                  {ALL_LOGIC_GATES.map((g) => {
                    const active = labState.gate === g;
                    return (
                      <button
                        key={g}
                        type="button"
                        data-testid={`sandbox-gate-${g}`}
                        onClick={() => handleSelectGate(g)}
                        className={`rounded-lg px-2 py-2 text-xs font-extrabold transition-colors ${
                          active
                            ? 'bg-[#4F46E5] text-white shadow-sm'
                            : 'border border-[#E5E7EB] bg-white text-[#1F2937] hover:border-[#4F46E5]/40'
                        }`}
                      >
                        {g}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <div className="flex items-baseline justify-between gap-2">
                  <h3
                    className="text-lg font-extrabold text-[#111827]"
                    style={{ fontFamily: "'Bricolage Grotesque', 'Hind Siliguri', sans-serif" }}
                  >
                    {gateMeta.label} Gate
                  </h3>
                  <span className="font-mono text-sm font-bold text-[#4F46E5]">
                    {gateMeta.formula}
                  </span>
                </div>
                <p className="mt-1 text-sm leading-relaxed text-[#374151]">
                  {lang === 'bn' ? gateMeta.ruleBn : gateMeta.ruleEn}
                </p>
                <p className="mt-2 text-xs leading-relaxed text-[#6B7280]">
                  <span className="font-bold text-[#111827]">{copy.realWorldLabel}</span>{' '}
                  {lang === 'bn' ? gateMeta.analogyBn : gateMeta.analogyEn}
                </p>
              </div>
            </div>
          )}

          {/* LIVE TRUTH TABLE (hidden only during unsolved Mystery Boss level so it doesn't spoil the puzzle) */}
          {!isMysteryHidden ? (
            <div className="border-t border-[#111827]/[0.08] pt-3.5">
              <div className="mb-2 flex items-center justify-between">
                <p className="text-xs font-bold text-[#111827]">{copy.truthTitle}</p>
                <span className="font-mono text-xs font-bold text-[#4F46E5]">
                  {gateMeta.formula}
                </span>
              </div>
              <div className="overflow-hidden rounded-xl border border-[#E5E7EB] bg-white">
                <table className="w-full text-center text-xs tabular-nums">
                  <thead className="bg-[#F3F4F6] font-bold text-[#374151]">
                    <tr>
                      <th className="py-2">A</th>
                      {!isSingleInput && <th className="py-2">B</th>}
                      <th className="py-2">{copy.outputCol}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F3F4F6] font-mono">
                    {truthTable.map((row, i) => {
                      const isCurrent =
                        row.a === labState.switchA &&
                        (isSingleInput || row.b === labState.switchB);
                      return (
                        <tr
                          key={i}
                          data-active-row={isCurrent ? 'true' : 'false'}
                          className={
                            isCurrent
                              ? row.out === 1
                                ? 'bg-[#FEF3C7] font-extrabold text-[#92400E]'
                                : 'bg-[#EEF2FF] font-extrabold text-[#312E81]'
                              : 'text-[#4B5563]'
                          }
                        >
                          <td className="py-1.5">{row.a}</td>
                          {!isSingleInput && <td className="py-1.5">{row.b}</td>}
                          <td className="py-1.5">
                            {row.out === 1 ? '1 · ON' : '0 · OFF'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-[#CBD5E1] bg-white p-3.5 text-center">
              <Sparkles className="mx-auto h-5 w-5 text-[#F59E0B]" />
              <p className="mt-1.5 text-xs font-semibold text-[#4B5563]">
                {lang === 'bn'
                  ? `পরীক্ষিত কম্বিনেশন: ${labState.mysteryTestedPairs.length} / 4 — সবগুলো সুইচ কম্বিনেশন টেস্ট করে গেটটি চিনে নিন!`
                  : `Combinations tested: ${labState.mysteryTestedPairs.length} / 4 — test every switch combo to deduce the gate!`}
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
