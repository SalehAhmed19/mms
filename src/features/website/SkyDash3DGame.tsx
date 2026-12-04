import React, { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import {
  SKY_DASH_BEST_KEY,
  type LaneIndex,
  type SkyDashInput,
  type SkyDashPhase,
  type SkyDashRunSnapshot,
  type SkyDashState,
  createInitialSkyDashState,
  stepSkyDash,
} from "../../lib/skyDashEngine";
import {
  type TiltSteeringFilterState,
  createInitialTiltFilterState,
  extractAccelTiltDegrees,
  extractScreenTiltDegrees,
  isTouchMobileOrTablet,
  updateTiltSteeringFilter,
} from "../../lib/skyDashTilt";
import { buildSafeTelHref } from "../../lib/publicWebsite";
import {
  SkyDashAudio,
  buildScenicSkyWorld,
  createContactShadowMesh,
  createEntityPrefabFactory,
  createHoverJetPod,
  createSkyBackdropTexture,
} from "./skyDashModels";

interface SkyDash3DGameProps {
  lang: "bn" | "en";
  helplinePhone?: string;
  onAdmissionInquire?: () => void;
}

type TiltStatus = "off" | "active" | "denied";

interface HudReadout {
  phase: SkyDashPhase;
  score: number;
  bestScore: number;
  hp: number;
  maxHp: number;
  stars: number;
  combo: number;
  multiplier: number;
  shieldActive: boolean;
  muted: boolean;
  lane: LaneIndex;
  tiltStatus: TiltStatus;
  tiltIndicator: number;
  snapshot: SkyDashRunSnapshot | null;
}

interface BurstParticle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rot: number;
  vRot: number;
  life: number;
  maxLife: number;
  scale: number;
  color: THREE.Color;
}

const PARTICLE_POOL_SIZE = 64;
const BURST_COLORS = [
  new THREE.Color(0xfbbf24),
  new THREE.Color(0xff5a36),
  new THREE.Color(0x10b981),
  new THREE.Color(0x6366f1),
  new THREE.Color(0x38bdf8),
  new THREE.Color(0xec4899),
];

// Pre-allocated scratch helpers (zero per-frame heap allocations)
const _dummy = new THREE.Object3D();
const _camTarget = new THREE.Vector3();
const _lookTarget = new THREE.Vector3();

function detectSoftwareWebGL(): boolean {
  try {
    const probe = document.createElement("canvas");
    const gl = probe.getContext("webgl2") || probe.getContext("webgl");
    if (!gl) return true;
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || "");
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function readStoredBest(): number {
  try {
    const raw = window.localStorage.getItem(SKY_DASH_BEST_KEY);
    const num = Number(raw);
    return Number.isFinite(num) && num > 0 ? Math.round(num) : 0;
  } catch {
    return 0;
  }
}

function saveStoredBest(best: number) {
  try {
    window.localStorage.setItem(SKY_DASH_BEST_KEY, String(Math.round(best)));
  } catch {
    // ignore storage restrictions
  }
}

function HeartSocketIcon({ filled }: { filled: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className="h-6 w-6 drop-shadow-[0_2px_4px_rgba(15,23,42,0.22)]"
    >
      <path
        d="M12 20.6 C11.6 20.3 3.5 14.9 3.5 8.9 C3.5 5.8 5.9 3.6 8.8 3.6 C10.4 3.6 11.4 4.4 12 5.3 C12.6 4.4 13.6 3.6 15.2 3.6 C18.1 3.6 20.5 5.8 20.5 8.9 C20.5 14.9 12.4 20.3 12 20.6 Z"
        fill={filled ? "#FF5A36" : "rgba(15, 23, 42, 0.24)"}
        stroke="#FFFFFF"
        strokeWidth="1.9"
        strokeLinejoin="round"
      />
      {filled && (
        <path
          d="M7.5 7.4 C8.2 6.3 9.5 6.1 10.3 6.7"
          fill="none"
          stroke="rgba(255,255,255,0.75)"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
      )}
    </svg>
  );
}

export function SkyDash3DGame({
  lang,
  helplinePhone = "01410-419239",
  onAdmissionInquire,
}: SkyDash3DGameProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const [webglError, setWebglError] = useState(false);

  const initialBest = readStoredBest();
  const [hud, setHud] = useState<HudReadout>({
    phase: "title",
    score: 0,
    bestScore: initialBest,
    hp: 3,
    maxHp: 3,
    stars: 0,
    combo: 0,
    multiplier: 1,
    shieldActive: false,
    muted: false,
    lane: 0,
    tiltStatus: "off",
    tiltIndicator: 0,
    snapshot: null,
  });

  const helplinePhoneRef = useRef<string>(helplinePhone);
  helplinePhoneRef.current = helplinePhone;
  const gameStateRef = useRef<SkyDashState>(
    createInitialSkyDashState(initialBest, "title"),
  );
  const pendingInputRef = useRef<SkyDashInput>({});
  const audioRef = useRef<SkyDashAudio>(new SkyDashAudio());
  const inViewRef = useRef<boolean>(true);
  const syncHudRef = useRef<(force?: boolean) => void>(() => {});
  const startActionRef = useRef<() => void>(() => {});
  const pauseToggleRef = useRef<() => void>(() => {});
  const restartActionRef = useRef<() => void>(() => {});
  const returnTitleRef = useRef<() => void>(() => {});
  const toggleMuteRef = useRef<() => void>(() => {});
  const swipeStartRef = useRef<{ x: number; y: number } | null>(null);
  const tiltEnabledRef = useRef<boolean>(false);
  const tiltStatusRef = useRef<TiltStatus>("off");
  const tiltFilterRef = useRef<TiltSteeringFilterState>(
    createInitialTiltFilterState(),
  );

  // Sync HUD (throttled to <= 10Hz during active run, immediate on phase/HP/score jumps)
  const lastHudSyncRef = useRef<number>(0);
  syncHudRef.current = (force = false) => {
    const now = performance.now();
    if (!force && now - lastHudSyncRef.current < 100) return;
    lastHudSyncRef.current = now;
    const s = gameStateRef.current;
    document.body.dataset.state = s.phase;
    setHud({
      phase: s.phase,
      score: Math.round(s.score),
      bestScore: Math.round(s.bestScore),
      hp: s.player.hp,
      maxHp: s.player.maxHp,
      stars: s.stars,
      combo: s.combo,
      multiplier: s.multiplier,
      shieldActive: s.player.shieldTimer > 0,
      muted: audioRef.current.muted,
      lane: s.player.lane,
      tiltStatus: tiltStatusRef.current,
      tiltIndicator: tiltFilterRef.current.normalizedTilt,
      snapshot: s.lastRunSnapshot,
    });
  };

  const requestAndEnableTilt = async () => {
    if (
      typeof window === "undefined" ||
      !("DeviceOrientationEvent" in window)
    ) {
      tiltEnabledRef.current = false;
      tiltStatusRef.current = "denied";
      syncHudRef.current(true);
      return;
    }

    const DevOrient = window.DeviceOrientationEvent as unknown as {
      requestPermission?: () => Promise<"granted" | "denied">;
    };

    try {
      if (typeof DevOrient.requestPermission === "function") {
        const permission = await DevOrient.requestPermission();
        if (permission !== "granted") {
          tiltEnabledRef.current = false;
          tiltStatusRef.current = "denied";
          syncHudRef.current(true);
          return;
        }
      }
      tiltFilterRef.current = createInitialTiltFilterState();
      tiltEnabledRef.current = true;
      tiltStatusRef.current = "active";
      syncHudRef.current(true);
    } catch {
      tiltEnabledRef.current = false;
      tiltStatusRef.current = "denied";
      syncHudRef.current(true);
    }
  };

  const toggleTiltSteering = () => {
    if (tiltEnabledRef.current) {
      tiltEnabledRef.current = false;
      tiltStatusRef.current = "off";
      tiltFilterRef.current = createInitialTiltFilterState();
      syncHudRef.current(true);
    } else {
      void requestAndEnableTilt();
    }
  };

  const recenterTiltSteering = () => {
    tiltFilterRef.current = createInitialTiltFilterState();
    syncHudRef.current(true);
  };

  const resetAndPlay = () => {
    audioRef.current.unlock();
    // Auto-enable intuitive phone/tablet tilt steering on touch devices inside start click gesture
    if (isTouchMobileOrTablet() && tiltStatusRef.current === "off") {
      void requestAndEnableTilt();
    } else if (tiltEnabledRef.current) {
      tiltFilterRef.current = createInitialTiltFilterState();
    }
    const best = Math.max(gameStateRef.current.bestScore, readStoredBest());
    gameStateRef.current = createInitialSkyDashState(best, "playing");
    pendingInputRef.current = {};
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    document.body.dataset.state = "playing";
    syncHudRef.current(true);
  };

  startActionRef.current = resetAndPlay;
  restartActionRef.current = resetAndPlay;

  pauseToggleRef.current = () => {
    const s = gameStateRef.current;
    if (s.phase === "playing") {
      s.phase = "paused";
      pendingInputRef.current = {};
      syncHudRef.current(true);
    } else if (s.phase === "paused") {
      s.phase = "playing";
      pendingInputRef.current = {};
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
      syncHudRef.current(true);
    }
  };

  returnTitleRef.current = () => {
    const best = Math.max(gameStateRef.current.bestScore, readStoredBest());
    gameStateRef.current = createInitialSkyDashState(best, "title");
    pendingInputRef.current = {};
    syncHudRef.current(true);
  };

  toggleMuteRef.current = () => {
    audioRef.current.muted = !audioRef.current.muted;
    syncHudRef.current(true);
  };

  // Mount Three.js WebGLRenderer & Scene ONCE
  useEffect(() => {
    const mount = canvasMountRef.current;
    const container = containerRef.current;
    if (!mount || !container) return;

    // Respect ?autostart=1 URL parameter for instant play / verification
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get("autostart") === "1") {
        const best = readStoredBest();
        gameStateRef.current = createInitialSkyDashState(best, "playing");
        document.body.dataset.state = "playing";
        syncHudRef.current(true);
      } else {
        document.body.dataset.state = "title";
      }
    } catch {
      // ignore URL errors
    }

    const isSoftwareGl = detectSoftwareWebGL();
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: "high-performance",
      });
    } catch {
      setWebglError(true);
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    renderer.setPixelRatio(
      isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2),
    );
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const initW = Math.max(320, mount.clientWidth || 960);
    const initH = Math.max(280, mount.clientHeight || 520);
    renderer.setSize(initW, initH);
    renderer.domElement.style.display = "block";
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    mount.innerHTML = "";
    mount.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const skyBackdropTex = createSkyBackdropTexture();
    scene.background = skyBackdropTex;
    scene.fog = new THREE.Fog(0xe0f2fe, 34, 96);

    const camera = new THREE.PerspectiveCamera(56, initW / initH, 0.1, 140);
    camera.position.set(0, 4.4, 8.8);
    camera.lookAt(0, 1.1, -12);

    // Mandatory studio environment map for PBR reflections on gold stars & glossy canopy
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTarget = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;
    pmremGenerator.dispose();

    // Warm/Cool 3-point sunlight rig
    const hemiLight = new THREE.HemisphereLight(0xe0f2fe, 0xfde68a, 0.95);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfffbeb, 1.55);
    keyLight.position.set(10, 18, 12);
    if (!isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.near = 2;
      keyLight.shadow.camera.far = 52;
      keyLight.shadow.camera.left = -10;
      keyLight.shadow.camera.right = 10;
      keyLight.shadow.camera.top = 12;
      keyLight.shadow.camera.bottom = -12;
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.02;
    }
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x818cf8, 0.6);
    rimLight.position.set(-10, 8, -14);
    scene.add(rimLight);

    // Scenic Sky World (with 3D Mentorium Admission Gantries) + Composite Player Pod + Contact Shadow
    const world = buildScenicSkyWorld(
      scene,
      renderer.capabilities.getMaxAnisotropy(),
      {
        helplinePhone: helplinePhoneRef.current,
      },
    );
    const playerRig = createHoverJetPod();
    scene.add(playerRig.group);
    const contactShadow = createContactShadowMesh();
    scene.add(contactShadow);

    // Entity mesh registry synchronized with pure simulation state
    const factory = createEntityPrefabFactory();
    const entityMeshMap = new Map<number, THREE.Group>();

    // Pooled InstancedMesh burst particles (zero GC inside animation loop)
    const particleGeo = new THREE.OctahedronGeometry(0.16, 0);
    const particleMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.25,
      metalness: 0.4,
    });
    const particleMesh = new THREE.InstancedMesh(
      particleGeo,
      particleMat,
      PARTICLE_POOL_SIZE,
    );
    particleMesh.frustumCulled = false;
    scene.add(particleMesh);

    const particlePool: BurstParticle[] = Array.from(
      { length: PARTICLE_POOL_SIZE },
      () => ({
        active: false,
        x: 0,
        y: -50,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        rot: 0,
        vRot: 0,
        life: 0,
        maxLife: 0.5,
        scale: 0,
        color: BURST_COLORS[0],
      }),
    );
    let poolCursor = 0;

    const emitBurst = (
      x: number,
      y: number,
      z: number,
      count: number,
      colorIdx?: number,
    ) => {
      for (let i = 0; i < count; i++) {
        const pt = particlePool[poolCursor];
        poolCursor = (poolCursor + 1) % PARTICLE_POOL_SIZE;
        const angle = Math.random() * Math.PI * 2;
        const spd = 2.4 + Math.random() * 5.2;
        pt.active = true;
        pt.x = x;
        pt.y = y;
        pt.z = z;
        pt.vx = Math.cos(angle) * spd;
        pt.vy = 2.6 + Math.random() * 5.2;
        pt.vz = Math.sin(angle) * spd;
        pt.rot = Math.random() * Math.PI * 2;
        pt.vRot = (Math.random() - 0.5) * 14;
        pt.life = 0;
        pt.maxLife = 0.42 + Math.random() * 0.35;
        pt.scale = 0.7 + Math.random() * 0.8;
        pt.color =
          colorIdx !== undefined
            ? BURST_COLORS[colorIdx % BURST_COLORS.length]
            : BURST_COLORS[
                (i + Math.floor(Math.random() * BURST_COLORS.length)) %
                  BURST_COLORS.length
              ];
      }
    };

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Handle WebGL context loss gracefully
    const onContextLost = (e: Event) => {
      e.preventDefault();
      setWebglError(true);
    };
    renderer.domElement.addEventListener("webglcontextlost", onContextLost);

    // ResizeObserver for crisp responsive viewport
    const ro = new ResizeObserver(() => {
      const w = Math.max(320, mount.clientWidth);
      const h = Math.max(260, mount.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    ro.observe(mount);

    // IntersectionObserver pauses idle rendering when scrolled far away
    const io = new IntersectionObserver(
      (entries) => {
        inViewRef.current = entries[0]?.isIntersecting ?? true;
      },
      { threshold: 0.05 },
    );
    io.observe(container);

    // Keyboard controls (edge-triggered, prevents page scroll only while actively playing)
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }

      const phase = gameStateRef.current.phase;
      const code = e.code;

      if (
        phase === "title" &&
        inViewRef.current &&
        (code === "Enter" || code === "Space")
      ) {
        // Only hijack Space/Enter on title if user clicked/focused inside game container
        if (container.contains(document.activeElement)) {
          e.preventDefault();
          startActionRef.current();
          return;
        }
      }

      if (phase === "playing") {
        if (code === "ArrowLeft" || code === "KeyA") {
          e.preventDefault();
          if (!e.repeat) pendingInputRef.current.moveLeft = true;
        } else if (code === "ArrowRight" || code === "KeyD") {
          e.preventDefault();
          if (!e.repeat) pendingInputRef.current.moveRight = true;
        } else if (code === "Space" || code === "ArrowUp" || code === "KeyW") {
          e.preventDefault();
          if (!e.repeat) pendingInputRef.current.jumpPressed = true;
        } else if (code === "KeyP" || code === "Escape") {
          e.preventDefault();
          pauseToggleRef.current();
        } else if (code === "KeyR") {
          e.preventDefault();
          restartActionRef.current();
        } else if (code === "KeyM") {
          e.preventDefault();
          toggleMuteRef.current();
        }
      } else if (phase === "paused") {
        if (code === "KeyP" || code === "Escape") {
          e.preventDefault();
          pauseToggleRef.current();
        } else if (code === "KeyR") {
          e.preventDefault();
          restartActionRef.current();
        }
      } else if (phase === "gameover") {
        if (code === "Enter" || code === "Space" || code === "KeyR") {
          e.preventDefault();
          restartActionRef.current();
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === "Space" || e.code === "ArrowUp" || e.code === "KeyW") {
        pendingInputRef.current.jumpReleased = true;
      }
    };

    const clearInputs = () => {
      pendingInputRef.current = {};
    };

    let lastOrientationEventAt = 0;

    const getScreenAngle = (): number => {
      const legacyOrientation = (window as unknown as { orientation?: number })
        .orientation;
      return typeof window.screen?.orientation?.angle === "number"
        ? window.screen.orientation.angle
        : typeof legacyOrientation === "number"
          ? legacyOrientation
          : 0;
    };

    const onDeviceOrientation = (e: DeviceOrientationEvent) => {
      if (!tiltEnabledRef.current) return;
      const rawTilt = extractScreenTiltDegrees(
        e.beta,
        e.gamma,
        getScreenAngle(),
      );
      if (rawTilt === null) return;
      lastOrientationEventAt = performance.now();
      tiltFilterRef.current = updateTiltSteeringFilter(
        tiltFilterRef.current,
        rawTilt,
      );
    };

    const onDeviceMotion = (e: DeviceMotionEvent) => {
      if (!tiltEnabledRef.current) return;
      // Prefer gyroscope/deviceorientation when actively emitting; otherwise use accelerometer gravity
      if (performance.now() - lastOrientationEventAt < 500) return;
      const acc = e.accelerationIncludingGravity;
      if (!acc) return;
      const rawTilt = extractAccelTiltDegrees(acc.x, acc.y, getScreenAngle());
      if (rawTilt === null) return;
      tiltFilterRef.current = updateTiltSteeringFilter(
        tiltFilterRef.current,
        rawTilt,
      );
    };

    const onOrientationChange = () => {
      if (tiltEnabledRef.current) {
        tiltFilterRef.current = createInitialTiltFilterState();
      }
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", clearInputs);
    window.addEventListener("deviceorientation", onDeviceOrientation);
    window.addEventListener("devicemotion", onDeviceMotion);
    window.addEventListener("orientationchange", onOrientationChange);

    // Main Render & Simulation Loop (with mandatory software-WebGL afterDraw pacing)
    let frameId = 0;
    let disposed = false;
    let lastNow = performance.now();
    let tourClock = 0;

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (gl && typeof gl.fenceSync === "function") {
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (disposed) return;
          const status = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (status === gl.UNSIGNALED) {
            frameId = window.setTimeout(poll, 5);
          } else {
            if (sync) gl.deleteSync(sync);
            frameId = window.setTimeout(cb, 80);
          }
        };
        frameId = window.setTimeout(poll, 5);
      } else {
        frameId = window.setTimeout(cb, 90);
      }
    };

    const tick = () => {
      if (disposed) return;

      const now = performance.now();
      const rawDt = Math.min(0.05, Math.max(0.001, (now - lastNow) / 1000));
      lastNow = now;
      tourClock += rawDt;

      const s = gameStateRef.current;

      // Skip expensive drawing while completely scrolled off-screen and not playing
      if (!inViewRef.current && s.phase !== "playing") {
        frameId = window.setTimeout(tick, 180);
        return;
      }

      // Advance simulation if playing
      if (s.phase === "playing") {
        const inputSnapshot: SkyDashInput = { ...pendingInputRef.current };
        if (
          tiltEnabledRef.current &&
          tiltFilterRef.current.calibrated &&
          !inputSnapshot.moveLeft &&
          !inputSnapshot.moveRight
        ) {
          inputSnapshot.targetLane = tiltFilterRef.current.currentLane;
        }
        pendingInputRef.current = {};
        const prevBest = s.bestScore;
        const prevHp = s.player.hp;
        const prevLane = s.player.lane;
        const { events } = stepSkyDash(s, inputSnapshot, rawDt);

        let forceHud =
          s.player.hp !== prevHp ||
          s.player.lane !== prevLane ||
          s.phase !== "playing";
        for (const ev of events) {
          if (ev.type === "lane") {
            audioRef.current.playLane();
          } else if (ev.type === "jump") {
            audioRef.current.playJump();
            emitBurst(ev.x, 0.25, 0.2, 6, 4);
          } else if (ev.type === "land") {
            audioRef.current.playLand();
            emitBurst(ev.x, 0.15, 0.1, 4, 1);
          } else if (ev.type === "star") {
            audioRef.current.playStar(s.combo);
            emitBurst(ev.x, ev.y, ev.z, 10, 0);
            forceHud = true;
          } else if (ev.type === "book") {
            audioRef.current.playBook();
            emitBurst(ev.x, ev.y, ev.z, 16, 2);
            forceHud = true;
          } else if (ev.type === "shieldBreak") {
            audioRef.current.playShieldBreak();
            emitBurst(ev.x, ev.y, 0, 18, 2);
            forceHud = true;
          } else if (ev.type === "hit") {
            audioRef.current.playHit();
            emitBurst(ev.x, ev.y, 0, 20, 1);
            forceHud = true;
          } else if (ev.type === "gameover") {
            audioRef.current.playGameOver();
            saveStoredBest(s.bestScore);
            forceHud = true;
          }
        }
        if (Math.round(s.bestScore) > Math.round(prevBest)) {
          saveStoredBest(s.bestScore);
        }
        syncHudRef.current(forceHud);
      }

      // Update scenic sky world
      const visualDistance = s.phase === "title" ? tourClock * 10 : s.distance;
      world.updateWorld(visualDistance, tourClock);

      // Update composite Hover-Jet Scholar Pod
      const p = s.player;
      if (s.phase === "title") {
        const titleFloatY = 0.55 + Math.sin(tourClock * 3.1) * 0.14;
        playerRig.group.position.set(0, titleFloatY, -1.6);
        playerRig.group.rotation.z = Math.sin(tourClock * 1.35) * 0.14;
        playerRig.group.rotation.x = 0.04;
        playerRig.group.scale.set(1.06, 1.06, 1.06);
        contactShadow.position.set(0, 0.02, -1.6);
        contactShadow.scale.setScalar(0.84);
      } else {
        const hoverBob = p.grounded ? Math.sin(tourClock * 5.2) * 0.08 : 0;
        playerRig.group.position.set(p.x, p.y + hoverBob, 0);
        playerRig.group.rotation.z = p.bankAngle;
        playerRig.group.rotation.x = p.grounded
          ? 0
          : Math.max(-0.28, Math.min(0.28, p.vy * 0.02));
        playerRig.group.scale.set(p.squashX, p.squashY, p.squashX);
        contactShadow.position.set(p.x, 0.02, 0);
        const shadowScale = Math.max(0.35, 1 - p.y * 0.22);
        contactShadow.scale.setScalar(shadowScale);
      }

      // Invulnerability flicker after taking a hit
      playerRig.group.visible =
        p.invulnTimer <= 0 || Math.floor(tourClock * 18) % 2 === 0;

      // Shield bubble & thruster pulse
      playerRig.shieldMesh.visible = p.shieldTimer > 0;
      if (p.shieldTimer > 0) {
        playerRig.shieldMesh.rotation.y = tourClock * 1.6;
      }
      const flamePulse =
        0.85 + Math.sin(tourClock * 36) * 0.22 + (s.speed - 18) * 0.015;
      playerRig.thrusterLeft.scale.set(1, flamePulse, 1);
      playerRig.thrusterRight.scale.set(1, flamePulse, 1);

      // Contact shadow updated in phase pose block above

      // Sync entity meshes with active simulation entities
      const activeIds = new Set<number>();
      for (const ent of s.entities) {
        activeIds.add(ent.id);
        let mesh = entityMeshMap.get(ent.id);
        if (!mesh) {
          if (ent.kind === "star") mesh = factory.buildStar();
          else if (ent.kind === "book") mesh = factory.buildBook();
          else if (ent.kind === "hurdle") mesh = factory.buildHurdle();
          else if (ent.kind === "pillar") mesh = factory.buildPillar();
          else mesh = factory.buildDrone();
          scene.add(mesh);
          entityMeshMap.set(ent.id, mesh);
        }
        const bob =
          ent.kind === "star" || ent.kind === "book"
            ? Math.sin(tourClock * 4.2 + ent.id) * 0.16
            : ent.kind === "drone"
              ? Math.sin(tourClock * 5.5 + ent.id) * 0.12
              : 0;
        mesh.position.set(ent.x, ent.y + bob, ent.z);

        if (ent.kind === "star" || ent.kind === "book") {
          mesh.rotation.y = tourClock * 2.4 + ent.id;
        } else if (ent.kind === "pillar") {
          const ring = mesh.getObjectByName("spin-ring");
          if (ring) ring.rotation.z = tourClock * 2.2;
        } else if (ent.kind === "drone") {
          mesh.children.forEach((child) => {
            if (child.name === "rotor-blade") {
              child.rotation.y = tourClock * 18;
            }
          });
        }
      }
      for (const [id, mesh] of entityMeshMap.entries()) {
        if (!activeIds.has(id)) {
          scene.remove(mesh);
          entityMeshMap.delete(id);
        }
      }

      // Step & render pooled InstancedMesh particles
      for (let i = 0; i < PARTICLE_POOL_SIZE; i++) {
        const pt = particlePool[i];
        if (pt.active) {
          pt.life += rawDt;
          if (pt.life >= pt.maxLife) {
            pt.active = false;
            _dummy.position.set(0, -50, 0);
            _dummy.scale.setScalar(0.001);
          } else {
            pt.vy -= 14 * rawDt;
            pt.x += pt.vx * rawDt;
            pt.y += pt.vy * rawDt;
            pt.z += pt.vz * rawDt;
            pt.rot += pt.vRot * rawDt;
            const sc = pt.scale * (1 - pt.life / pt.maxLife);
            _dummy.position.set(pt.x, pt.y, pt.z);
            _dummy.rotation.set(pt.rot, pt.rot * 0.7, 0);
            _dummy.scale.setScalar(Math.max(0.01, sc));
          }
          _dummy.updateMatrix();
          particleMesh.setMatrixAt(i, _dummy.matrix);
          particleMesh.setColorAt(i, pt.color);
        } else {
          _dummy.position.set(0, -50, 0);
          _dummy.scale.setScalar(0.001);
          _dummy.updateMatrix();
          particleMesh.setMatrixAt(i, _dummy.matrix);
        }
      }
      particleMesh.instanceMatrix.needsUpdate = true;
      if (particleMesh.instanceColor)
        particleMesh.instanceColor.needsUpdate = true;

      // Camera choreography: Live World Tour on Title -> Damped Chase Cam with trauma shake while Playing
      const camBlend = 1 - Math.exp(-8 * rawDt);
      if (s.phase === "title") {
        _camTarget.set(
          Math.sin(tourClock * 0.45) * 2.4,
          3.25 + Math.sin(tourClock * 0.7) * 0.24,
          5.8,
        );
        _lookTarget.set(0, 0.85, -4.5);
      } else {
        const shake = s.shakeTrauma * s.shakeTrauma;
        const shakeX = (Math.random() - 0.5) * shake * 0.9;
        const shakeY = (Math.random() - 0.5) * shake * 0.7;
        _camTarget.set(p.x * 0.48 + shakeX, 4.35 + p.y * 0.25 + shakeY, 8.6);
        _lookTarget.set(p.x * 0.3, 1.2 + p.y * 0.15, -13);
      }
      camera.position.lerp(_camTarget, camBlend);
      camera.lookAt(_lookTarget);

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
      window.cancelAnimationFrame(frameId);
      window.clearTimeout(frameId);
      ro.disconnect();
      io.disconnect();
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", clearInputs);
      window.removeEventListener("deviceorientation", onDeviceOrientation);
      window.removeEventListener("devicemotion", onDeviceMotion);
      window.removeEventListener("orientationchange", onOrientationChange);
      renderer.domElement.removeEventListener(
        "webglcontextlost",
        onContextLost,
      );
      world.dispose();
      factory.dispose();
      skyBackdropTex.dispose();
      particleGeo.dispose();
      particleMat.dispose();
      envTarget.dispose();
      renderer.dispose();
    };
  }, []);

  const handleLaneButton = (dir: "left" | "right" | "jump") => {
    audioRef.current.unlock();
    if (gameStateRef.current.phase !== "playing") return;
    if (dir === "left") pendingInputRef.current.moveLeft = true;
    else if (dir === "right") pendingInputRef.current.moveRight = true;
    else pendingInputRef.current.jumpPressed = true;
  };

  const handlePointerDownStage = (e: React.PointerEvent<HTMLDivElement>) => {
    if (gameStateRef.current.phase !== "playing") return;
    swipeStartRef.current = { x: e.clientX, y: e.clientY };
  };

  const handlePointerUpStage = (e: React.PointerEvent<HTMLDivElement>) => {
    if (gameStateRef.current.phase !== "playing" || !swipeStartRef.current)
      return;
    const dx = e.clientX - swipeStartRef.current.x;
    const dy = e.clientY - swipeStartRef.current.y;
    swipeStartRef.current = null;
    if (Math.hypot(dx, dy) < 22) {
      // When Tilt Steering is active on mobile/tablet, a quick tap anywhere on canvas jumps!
      const target = e.target as HTMLElement | null;
      if (tiltEnabledRef.current && target && !target.closest("button, a")) {
        handleLaneButton("jump");
      }
      return;
    }
    if (Math.abs(dx) > Math.abs(dy)) {
      handleLaneButton(dx > 0 ? "right" : "left");
    } else if (dy < -18) {
      handleLaneButton("jump");
    }
  };

  const telHref = buildSafeTelHref(helplinePhone);
  const handleAdmissionClick = (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (onAdmissionInquire) {
      e.preventDefault();
      onAdmissionInquire();
    }
  };

  const copy =
    lang === "bn"
      ? {
          playCta: "খেলা শুরু করুন",
          playAgain: "আবার খেলুন",
          resume: "চালিয়ে যান",
          restart: "নতুন করে",
          titleBtn: "হোম স্ক্রিন",
          pausedTitle: "গেম বিরতিতে আছে",
          gameOverTitle: "চমৎকার চেষ্টা!",
          scoreLabel: "স্কোর",
          bestLabel: "সর্বোচ্চ",
          starsLabel: "স্টার",
          distLabel: "দূরত্ব",
          shieldLabel: "A+ শিল্ড সক্রিয়",
          hint: "পিসি: A / D লেন বদল · Space লাফ | মোবাইল/ট্যাব: ফোন ডানে-বামে কাত করুন ও ট্যাপে লাফ দিন",
          leftBtn: "বাম লেন",
          jumpBtn: "লাফ দিন",
          rightBtn: "ডান লেন",
          tiltOnLabel: "টিল্ট চালু",
          tiltOffLabel: "ফোন কাত করে খেলুন",
          tiltDeniedLabel: "টিল্ট অনুমতি নেই",
          tiltRecenter: "সোজা করুন",
          tiltHintShort: "ফোন ডানে-বামে কাত করুন · ট্যাপ করলে লাফ দেবে",
          adBadge: "ভর্তি চলছে",
          adLine: "মেন্টরিয়াম · ১ম–১২শ, SSC ও HSC নতুন ব্যাচে ভর্তি চলছে",
          adCallCta: "কল করুন",
          adInquireCta: "ভর্তি তথ্য",
          goAdTitle: "মেন্টরিয়ামে নতুন ব্যাচে ভর্তি চলছে!",
          goAdSub:
            "১ম–১২শ, SSC ও HSC · ছোট ব্যাচে সরাসরি মেন্টরশিপ ও সাপ্তাহিক মূল্যায়ন",
        }
      : {
          playCta: "Play 3D Game",
          playAgain: "Play Again",
          resume: "Resume",
          restart: "Restart",
          titleBtn: "Title Screen",
          pausedTitle: "Game Paused",
          gameOverTitle: "Great Flight!",
          scoreLabel: "SCORE",
          bestLabel: "BEST",
          starsLabel: "STARS",
          distLabel: "DISTANCE",
          shieldLabel: "A+ SHIELD ACTIVE",
          hint: "PC: A / D Switch Lane · Space Jump | Mobile/Tablet: Tilt Left/Right & Tap to Jump",
          leftBtn: "Move Left",
          jumpBtn: "Jump",
          rightBtn: "Move Right",
          tiltOnLabel: "Tilt ON",
          tiltOffLabel: "Tilt to Steer",
          tiltDeniedLabel: "Tilt Blocked",
          tiltRecenter: "Recenter",
          tiltHintShort: "Tilt phone left/right to steer · Tap screen to jump",
          adBadge: "ADMISSION OPEN",
          adLine: "Mentorium · Class 6–12, SSC & HSC New Batches Open",
          adCallCta: "Call",
          adInquireCta: "Admission Info",
          goAdTitle: "Mentorium Admissions Open!",
          goAdSub:
            "Class 6–12, SSC & HSC · Focused Batches & Weekly Assessments",
        };

  return (
    <div className="overflow-hidden rounded-[2rem] border border-[#111827]/12 bg-[#0F172A] shadow-[0_24px_60px_-28px_rgba(36,59,100,0.32)]">
      {/* PERMANENT NON-INTRUSIVE COACHING ADMISSION RIBBON (TOP CABINET HEADER, 0% GAMEPLAY OBSTRUCTION) */}
      <div
        data-testid="sky-dash-admission-bar"
        className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-gradient-to-r from-[#1E1B4B] via-[#312E81] to-[#1E1B4B] px-3.5 py-2.5 text-white sm:px-5"
      >
        <div className="flex min-w-0 items-center gap-2">
          <span className="inline-flex shrink-0 items-center rounded-md bg-[#F59E0B] px-2 py-0.5 text-[10px] font-extrabold tracking-wide text-[#111827] uppercase">
            {copy.adBadge}
          </span>
          <p className="truncate text-xs font-bold text-white/95 sm:text-[13px]">
            {copy.adLine}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <a
            href={telHref}
            className="inline-flex items-center gap-1 rounded-lg bg-white/12 px-2.5 py-1 font-mono text-[11px] font-bold text-[#FDE68A] transition-colors hover:bg-white/20"
          >
            <span>☎</span>
            <span>{helplinePhone}</span>
          </a>
          <a
            href="#contact"
            onClick={handleAdmissionClick}
            className="inline-flex items-center gap-1 rounded-lg bg-[#FF5A36] px-3 py-1 text-[11px] font-extrabold text-white transition-colors hover:bg-[#E84723]"
          >
            <span>{copy.adInquireCta}</span>
            <span aria-hidden="true">→</span>
          </a>
        </div>
      </div>

      <div
        ref={containerRef}
        tabIndex={0}
        data-testid="sky-dash-game"
        data-game-state={hud.phase}
        data-score={hud.score}
        data-hp={hud.hp}
        data-lane={hud.lane}
        data-tilt-active={hud.tiltStatus === "active" ? "true" : "false"}
        onPointerDown={handlePointerDownStage}
        onPointerUp={handlePointerUpStage}
        className="relative h-[450px] w-full overflow-hidden bg-[#DBEAFE] outline-none focus-visible:ring-2 focus-visible:ring-[#6366F1] sm:h-[500px] lg:h-[540px]"
      >
        {/* Isolated WebGL Canvas Mount (never re-rendered on HUD state updates) */}
        <div ref={canvasMountRef} className="absolute inset-0 h-full w-full" />

        {webglError && (
          <div className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-[#EFF6FF] p-6 text-center">
            <p className="text-lg font-extrabold text-[#111827]">
              {lang === "bn"
                ? "৩ডি গেম লোড করা যায়নি"
                : "3D WebGL Preview Unavailable"}
            </p>
            <p className="mt-1.5 max-w-sm text-sm text-[#4B5563]">
              {lang === "bn"
                ? "আপনার ব্রাউজারে হার্ডওয়্যার অ্যাক্সিলারেশন চালু করে পেজটি রিলোড করুন।"
                : "Please enable WebGL or reload your browser to play Mentorium Sky Dash 3D."}
            </p>
          </div>
        )}

        {/* TITLE OVERLAY — Live World Camera Tour + Inline SVG Emblem + Clean Start CTA */}
        {hud.phase === "title" && !webglError && (
          <div className="pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-between px-5 py-7 sm:py-9">
            {/* Upper Sky Negative-Space SVG Emblem */}
            <div className="flex flex-col items-center">
              <svg
                viewBox="0 0 420 98"
                className="h-20 w-auto max-w-[92%] drop-shadow-[0_10px_22px_rgba(30,27,75,0.22)] sm:h-24"
                role="img"
                aria-label="Mentorium Sky Dash 3D"
              >
                <defs>
                  <linearGradient
                    id="skyDashEmblemFill"
                    x1="0%"
                    y1="0%"
                    x2="100%"
                    y2="0%"
                  >
                    <stop offset="0%" stopColor="#FF5A36" />
                    <stop offset="52%" stopColor="#EC4899" />
                    <stop offset="100%" stopColor="#4F46E5" />
                  </linearGradient>
                </defs>
                {/* Wing crest accent */}
                <path
                  d="M178 14 L210 4 L242 14 L228 24 L210 18 L192 24 Z"
                  fill="#F59E0B"
                  stroke="#FFFFFF"
                  strokeWidth="2.2"
                  strokeLinejoin="round"
                />
                <text
                  x="210"
                  y="62"
                  textAnchor="middle"
                  fill="url(#skyDashEmblemFill)"
                  stroke="#FFFFFF"
                  strokeWidth="7"
                  paintOrder="stroke fill"
                  style={{
                    fontFamily:
                      "'Bricolage Grotesque', 'Plus Jakarta Sans', sans-serif",
                    fontSize: "42px",
                    fontWeight: 800,
                    letterSpacing: "-0.02em",
                  }}
                >
                  SKY DASH 3D
                </text>
                <text
                  x="210"
                  y="86"
                  textAnchor="middle"
                  fill="#1E293B"
                  stroke="#FFFFFF"
                  strokeWidth="4"
                  paintOrder="stroke fill"
                  style={{
                    fontFamily:
                      "'Plus Jakarta Sans', 'Hind Siliguri', sans-serif",
                    fontSize: "13.5px",
                    fontWeight: 700,
                    letterSpacing: "0.12em",
                  }}
                >
                  {lang === "bn"
                    ? "মেন্টরিয়াম স্টার রানার"
                    : "MENTORIUM STAR RUNNER"}
                </text>
              </svg>
            </div>

            {/* Primary Start Action + Flat Borderless Control Hint */}
            <div className="flex flex-col items-center gap-3">
              <div className="pointer-events-auto flex items-center gap-3">
                <button
                  type="button"
                  data-start="true"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    startActionRef.current();
                  }}
                  className="inline-flex h-12 items-center gap-2.5 rounded-full bg-[#FF5A36] px-8 text-base font-extrabold text-white shadow-[0_14px_30px_-8px_rgba(255,90,54,0.68)] transition-transform duration-150 hover:scale-105 hover:bg-[#E84723] active:scale-95 cursor-pointer"
                >
                  <svg viewBox="0 0 24 24" className="h-5 w-5 fill-current">
                    <path d="M7 5.2 L19.5 12 L7 18.8 Z" />
                  </svg>
                  <span>{copy.playCta}</span>
                </button>

                {hud.bestScore > 0 && (
                  <div className="rounded-full bg-[#1E293B]/85 px-4 py-2 text-xs font-bold text-white tabular-nums">
                    {copy.bestLabel}: {hud.bestScore}
                  </div>
                )}
              </div>

              <p className="text-center text-xs font-bold text-[#1E293B] drop-shadow-[0_1px_2px_rgba(255,255,255,0.95)] sm:text-[13px]">
                {copy.hint}
              </p>
            </div>
          </div>
        )}

        {/* ACTIVE PLAYING PERIMETER HUD (>= 85% clear viewport, ZERO backdrop-blur over WebGL) */}
        {(hud.phase === "playing" || hud.phase === "paused") && !webglError && (
          <div className="pointer-events-none absolute inset-0 z-20 flex flex-col justify-between p-4 sm:p-5">
            <div className="flex items-start justify-between gap-4">
              {/* Top-Left: Vitality Heart Sockets + Combo + Active Shield */}
              <div className="flex flex-col gap-1.5">
                <div className="inline-flex items-center gap-1.5 rounded-2xl bg-[#0F172A]/78 px-3 py-1.5 shadow-sm">
                  {Array.from({ length: hud.maxHp }).map((_, idx) => (
                    <HeartSocketIcon key={idx} filled={idx < hud.hp} />
                  ))}
                  {hud.multiplier > 1 && (
                    <span className="ml-1.5 rounded-lg bg-[#F59E0B] px-2 py-0.5 text-xs font-extrabold text-[#111827] tabular-nums">
                      x{hud.multiplier}
                    </span>
                  )}
                </div>

                {hud.shieldActive && (
                  <div className="inline-flex w-fit items-center gap-1.5 rounded-xl bg-[#059669] px-2.5 py-1 text-[11px] font-extrabold text-white shadow-sm">
                    <span>★ {copy.shieldLabel}</span>
                  </div>
                )}
              </div>

              {/* Top-Right: Score / Best Readout + Compact Square Utility Buttons */}
              <div className="flex items-start gap-2.5">
                <div className="rounded-2xl bg-[#0F172A]/82 px-4 py-1.5 text-right text-white shadow-sm">
                  <div className="text-[10px] font-bold tracking-wider text-[#93C5FD]">
                    {copy.scoreLabel}
                  </div>
                  <div
                    className="text-2xl leading-tight font-extrabold tabular-nums"
                    style={{ fontFamily: "'Bricolage Grotesque', sans-serif" }}
                  >
                    {hud.score}
                  </div>
                  <div className="text-[10px] font-semibold text-[#CBD5E1] tabular-nums">
                    {copy.bestLabel} {hud.bestScore} · ★ {hud.stars}
                  </div>
                </div>

                <div className="pointer-events-auto flex items-center gap-1.5">
                  <button
                    type="button"
                    tabIndex={-1}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      toggleMuteRef.current();
                    }}
                    aria-label={
                      hud.muted ? "Unmute game audio" : "Mute game audio"
                    }
                    title="Mute [M]"
                    className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#0F172A]/82 text-white transition-colors hover:bg-[#1E293B] cursor-pointer"
                  >
                    {hud.muted ? (
                      <svg
                        viewBox="0 0 24 24"
                        className="h-4.5 w-4.5"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.2"
                      >
                        <path d="M11 5 L6 9 H2 V15 H6 L11 19 Z" />
                        <path
                          d="M22 9 L16 15 M16 9 L22 15"
                          strokeLinecap="round"
                        />
                      </svg>
                    ) : (
                      <svg
                        viewBox="0 0 24 24"
                        className="h-4.5 w-4.5"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.2"
                      >
                        <path d="M11 5 L6 9 H2 V15 H6 L11 19 Z" />
                        <path
                          d="M15.5 8.5 A5 5 0 0 1 15.5 15.5 M18.5 5.5 A9 9 0 0 1 18.5 18.5"
                          strokeLinecap="round"
                        />
                      </svg>
                    )}
                  </button>

                  <button
                    type="button"
                    tabIndex={-1}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      pauseToggleRef.current();
                    }}
                    aria-label={
                      hud.phase === "paused" ? "Resume game" : "Pause game"
                    }
                    title="Pause [P]"
                    className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#0F172A]/82 text-white transition-colors hover:bg-[#1E293B] cursor-pointer"
                  >
                    {hud.phase === "paused" ? (
                      <svg
                        viewBox="0 0 24 24"
                        className="h-4.5 w-4.5 fill-current"
                      >
                        <path d="M7 5 L19 12 L7 19 Z" />
                      </svg>
                    ) : (
                      <svg
                        viewBox="0 0 24 24"
                        className="h-4.5 w-4.5 fill-current"
                      >
                        <rect x="6" y="5" width="4" height="14" rx="1" />
                        <rect x="14" y="5" width="4" height="14" rx="1" />
                      </svg>
                    )}
                  </button>

                  <button
                    type="button"
                    tabIndex={-1}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      restartActionRef.current();
                    }}
                    aria-label="Restart game"
                    title="Restart [R]"
                    className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#0F172A]/82 text-white transition-colors hover:bg-[#1E293B] cursor-pointer"
                  >
                    <svg
                      viewBox="0 0 24 24"
                      className="h-4.5 w-4.5"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.2"
                    >
                      <path
                        d="M3 12 A9 9 0 1 0 6 5.3 L3 8 M3 3 V8 H8"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  </button>
                </div>
              </div>
            </div>

            {/* Bottom Tactile + Mobile/Tablet Tilt Steering Control Dock */}
            <div className="pointer-events-auto mx-auto flex flex-col items-center gap-2">
              {hud.tiltStatus === "active" && (
                <div className="flex items-center gap-2 rounded-full bg-[#0F172A]/82 px-3 py-1 text-[11px] font-bold text-white shadow-sm">
                  <span className="text-[#34D399]">● {copy.tiltOnLabel}</span>
                  {/* Live visual tilt bubble track */}
                  <div
                    className="relative h-2 w-16 overflow-hidden rounded-full bg-white/20"
                    aria-hidden="true"
                  >
                    <div
                      className="absolute top-0 h-2 w-4 rounded-full bg-[#FBBF24] transition-transform duration-75"
                      style={{
                        left: "50%",
                        transform: `translateX(calc(-50% + ${Math.round(hud.tiltIndicator * 22)}px))`,
                      }}
                    />
                  </div>
                  <button
                    type="button"
                    tabIndex={-1}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      recenterTiltSteering();
                    }}
                    className="rounded-md bg-white/15 px-1.5 py-0.5 text-[10px] font-bold text-white hover:bg-white/25 cursor-pointer"
                  >
                    {copy.tiltRecenter}
                  </button>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-center gap-1.5 sm:gap-2">
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    handleLaneButton("left");
                  }}
                  aria-label={copy.leftBtn}
                  className="flex h-10 w-11 items-center justify-center rounded-2xl bg-[#0F172A]/80 text-base font-extrabold text-white shadow-sm transition-transform hover:bg-[#1E293B] active:scale-95 cursor-pointer sm:h-11 sm:w-14"
                >
                  ◀
                </button>
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    handleLaneButton("jump");
                  }}
                  aria-label={copy.jumpBtn}
                  className="flex h-10 items-center justify-center rounded-2xl bg-[#FF5A36] px-4 text-xs font-extrabold text-white shadow-sm transition-transform hover:bg-[#E84723] active:scale-95 cursor-pointer sm:h-11 sm:px-6 sm:text-sm"
                >
                  {copy.jumpBtn}
                </button>
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    handleLaneButton("right");
                  }}
                  aria-label={copy.rightBtn}
                  className="flex h-10 w-11 items-center justify-center rounded-2xl bg-[#0F172A]/80 text-base font-extrabold text-white shadow-sm transition-transform hover:bg-[#1E293B] active:scale-95 cursor-pointer sm:h-11 sm:w-14"
                >
                  ▶
                </button>
                <button
                  type="button"
                  tabIndex={-1}
                  data-testid="sky-dash-tilt-toggle"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    toggleTiltSteering();
                  }}
                  aria-pressed={hud.tiltStatus === "active"}
                  aria-label={
                    hud.tiltStatus === "active"
                      ? copy.tiltOnLabel
                      : copy.tiltOffLabel
                  }
                  title={copy.tiltHintShort}
                  className={`flex h-10 items-center gap-1.5 rounded-2xl px-2.5 text-[11px] font-extrabold shadow-sm transition-colors cursor-pointer sm:h-11 sm:px-3.5 sm:text-xs ${
                    hud.tiltStatus === "active"
                      ? "bg-[#059669] text-white hover:bg-[#047857]"
                      : "bg-[#0F172A]/82 text-white hover:bg-[#1E293B]"
                  }`}
                >
                  <svg
                    viewBox="0 0 24 24"
                    className="h-4 w-4 shrink-0"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.1"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <rect
                      x="7"
                      y="3"
                      width="10"
                      height="18"
                      rx="2"
                      transform="rotate(-12 12 12)"
                    />
                    <path d="M3 10.5 L1.5 12 L3 13.5 M21 10.5 L22.5 12 L21 13.5" />
                  </svg>
                  <span className="whitespace-nowrap">
                    {hud.tiltStatus === "active"
                      ? copy.tiltOnLabel
                      : hud.tiltStatus === "denied"
                        ? copy.tiltDeniedLabel
                        : lang === "bn"
                          ? "টিল্ট চালু করুন"
                          : "Tilt Steer"}
                  </span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* PAUSE MODAL */}
        {hud.phase === "paused" && (
          <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#0F172A]/55 p-4">
            <div
              role="dialog"
              aria-label={copy.pausedTitle}
              className="w-full max-w-sm rounded-3xl border border-white/25 bg-white p-6 text-center shadow-2xl"
            >
              <h3
                className="text-2xl font-extrabold text-[#111827]"
                style={{
                  fontFamily:
                    "'Bricolage Grotesque', 'Hind Siliguri', sans-serif",
                }}
              >
                {copy.pausedTitle}
              </h3>
              <p className="mt-1 text-sm text-[#4B5563] tabular-nums">
                {copy.scoreLabel}:{" "}
                <strong className="text-[#111827]">{hud.score}</strong> ·{" "}
                {copy.bestLabel}:{" "}
                <strong className="text-[#4F46E5]">{hud.bestScore}</strong>
              </p>
              <div className="mt-5 flex flex-col gap-2.5">
                <button
                  type="button"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    pauseToggleRef.current();
                  }}
                  className="h-11 w-full rounded-xl bg-[#4F46E5] text-sm font-bold text-white transition-colors hover:bg-[#4338CA] cursor-pointer"
                >
                  {copy.resume}
                </button>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      restartActionRef.current();
                    }}
                    className="h-10 rounded-xl border border-[#CBD5E1] bg-white text-sm font-bold text-[#1E293B] hover:bg-[#F8FAFC] cursor-pointer"
                  >
                    {copy.restart}
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      returnTitleRef.current();
                    }}
                    className="h-10 rounded-xl border border-[#CBD5E1] bg-white text-sm font-bold text-[#1E293B] hover:bg-[#F8FAFC] cursor-pointer"
                  >
                    {copy.titleBtn}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* GAME OVER MODAL */}
        {hud.phase === "gameover" && (
          <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#0F172A]/60 p-4">
            <div
              role="dialog"
              aria-label={copy.gameOverTitle}
              className="w-full max-w-sm rounded-3xl border border-white/25 bg-white p-6 text-center shadow-2xl"
            >
              <h3
                className="text-2xl font-extrabold text-[#111827]"
                style={{
                  fontFamily:
                    "'Bricolage Grotesque', 'Hind Siliguri', sans-serif",
                }}
              >
                {copy.gameOverTitle}
              </h3>

              <div className="mt-4 grid grid-cols-3 gap-2.5">
                <div className="rounded-2xl bg-[#FFF5F2] p-3">
                  <div className="text-[11px] font-bold text-[#E14322]">
                    {copy.scoreLabel}
                  </div>
                  <div className="mt-0.5 text-xl font-extrabold text-[#111827] tabular-nums">
                    {hud.snapshot?.score ?? hud.score}
                  </div>
                </div>
                <div className="rounded-2xl bg-[#EEF2FF] p-3">
                  <div className="text-[11px] font-bold text-[#4F46E5]">
                    {copy.bestLabel}
                  </div>
                  <div className="mt-0.5 text-xl font-extrabold text-[#111827] tabular-nums">
                    {hud.snapshot?.bestScore ?? hud.bestScore}
                  </div>
                </div>
                <div className="rounded-2xl bg-[#ECFDF5] p-3">
                  <div className="text-[11px] font-bold text-[#047857]">
                    {copy.starsLabel}
                  </div>
                  <div className="mt-0.5 text-xl font-extrabold text-[#111827] tabular-nums">
                    {hud.snapshot?.stars ?? hud.stars}
                  </div>
                </div>
              </div>

              {/* Tasteful Non-Intrusive Coaching Admission Invite Card on Game Over */}
              <div className="mt-4 rounded-2xl border border-[#4F46E5]/15 bg-gradient-to-r from-[#EEF2FF] via-[#FFF7ED] to-[#ECFDF5] p-3 text-left">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-extrabold text-[#1E1B4B]">
                      {copy.goAdTitle}
                    </p>
                    <p className="mt-0.5 text-[11px] leading-snug text-[#4B5563]">
                      {copy.goAdSub}
                    </p>
                  </div>
                  <a
                    href="#contact"
                    onClick={handleAdmissionClick}
                    className="shrink-0 rounded-lg bg-[#4F46E5] px-2.5 py-1.5 text-[11px] font-bold text-white transition-colors hover:bg-[#4338CA]"
                  >
                    {copy.adInquireCta}
                  </a>
                </div>
              </div>

              <div className="mt-4 flex flex-col gap-2.5">
                <button
                  type="button"
                  data-start="true"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    restartActionRef.current();
                  }}
                  className="h-11 w-full rounded-xl bg-[#FF5A36] text-sm font-extrabold text-white shadow-sm transition-colors hover:bg-[#E84723] cursor-pointer"
                >
                  {copy.playAgain}
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    returnTitleRef.current();
                  }}
                  className="h-10 w-full rounded-xl border border-[#CBD5E1] bg-white text-sm font-bold text-[#1E293B] hover:bg-[#F8FAFC] cursor-pointer"
                >
                  {copy.titleBtn}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
