import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Award,
  CheckCircle2,
  Clock,
  Crown,
  Flame,
  Play,
  RotateCcw,
  Sparkles,
  Trophy,
  Volume2,
  VolumeX,
  XCircle,
} from 'lucide-react';
import { apiRequest } from '../../services/api/apiClient';
import {
  QUIZ_QUESTION_SECONDS,
  QUIZ_ROUND_LENGTH,
  QUIZ_SUBJECTS,
  type AcademicQuizQuestion,
  type QuizLeaderboardEntry,
  type QuizSubjectId,
  calculateQuestionScore,
  selectQuizQuestions,
} from '../../lib/academicQuizEngine';
import {
  QuizArenaAudio,
  createGoldenTrophyRig,
  createProfessorOwlRig,
  createQuizArenaBackdrop,
  createStageDeckTexture,
} from './quizArenaModels';

interface AcademicQuiz3DProps {
  lang: 'bn' | 'en';
}

type QuizPhase = 'lobby' | 'playing' | 'finished';
type MascotMood = 'idle' | 'celebrate' | 'oops' | 'victory';

interface ConfettiBit {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rot: number;
  life: number;
  maxLife: number;
  scale: number;
  color: THREE.Color;
}

const CONFETTI_POOL = 52;
const CONFETTI_COLORS = [
  new THREE.Color(0xfbbf24),
  new THREE.Color(0x10b981),
  new THREE.Color(0xff5a36),
  new THREE.Color(0xec4899),
  new THREE.Color(0x38bdf8),
];
const _dummy = new THREE.Object3D();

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

export const AcademicQuiz3D: React.FC<AcademicQuiz3DProps> = ({ lang }) => {
  const queryClient = useQueryClient();
  const sectionRef = useRef<HTMLDivElement | null>(null);
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const audioRef = useRef<QuizArenaAudio>(new QuizArenaAudio());
  const inViewRef = useRef(true);

  const [phase, setPhase] = useState<QuizPhase>('lobby');
  const [playerName, setPlayerName] = useState('');
  const [playerClass, setPlayerClass] = useState('');
  const [nameError, setNameError] = useState<string | null>(null);
  const [selectedSubject, setSelectedSubject] = useState<QuizSubjectId>('ALL');
  const [leaderboardSubject, setLeaderboardSubject] = useState<QuizSubjectId>('ALL');

  const [questions, setQuestions] = useState<AcademicQuizQuestion[]>([]);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [timeLeft, setTimeLeft] = useState(QUIZ_QUESTION_SECONDS);
  const [selectedOption, setSelectedOption] = useState<number | null>(null);
  const [score, setScore] = useState(0);
  const [correctCount, setCorrectCount] = useState(0);
  const [streak, setStreak] = useState(0);
  const [maxStreak, setMaxStreak] = useState(0);
  const [lastAwardedPoints, setLastAwardedPoints] = useState(0);
  const [savedEntryId, setSavedEntryId] = useState<string | null>(null);
  const [savedRank, setSavedRank] = useState<number | null>(null);
  const [muted, setMuted] = useState(false);
  const [webglError, setWebglError] = useState(false);

  // Refs synced to Three.js animation loop without re-mounting WebGL
  const moodRef = useRef<MascotMood>('idle');
  const moodTimerRef = useRef(0);
  const phaseRef = useRef<QuizPhase>('lobby');
  phaseRef.current = phase;
  const burstRef = useRef<((count: number) => void) | null>(null);

  // Live persistent Quiz Leaderboard query
  const leaderboardQuery = useQuery({
    queryKey: ['public-quiz-leaderboard', leaderboardSubject],
    queryFn: () =>
      apiRequest<{
        subject: QuizSubjectId;
        entries: QuizLeaderboardEntry[];
        totalPlayers: number;
      }>(`/public/quiz/leaderboard?subject=${encodeURIComponent(leaderboardSubject)}`),
    staleTime: 20_000,
  });

  const submitScoreMutation = useMutation({
    mutationFn: (payload: {
      playerName: string;
      className?: string;
      subject: QuizSubjectId;
      score: number;
      correctCount: number;
      totalQuestions: number;
      maxStreak: number;
    }) =>
      apiRequest<{
        entry: QuizLeaderboardEntry;
        rank: number;
        entries: QuizLeaderboardEntry[];
        totalPlayers: number;
      }>('/public/quiz/leaderboard', {
        method: 'POST',
        body: payload,
      }),
    onSuccess: (res) => {
      if (res.data?.entry?.entryId) {
        setSavedEntryId(res.data.entry.entryId);
        setSavedRank(res.data.rank);
      }
      queryClient.invalidateQueries({ queryKey: ['public-quiz-leaderboard'] });
    },
  });

  const currentQuestion = questions[currentIdx] || null;
  const leaderboardEntries = leaderboardQuery.data?.data?.entries || [];

  const subjectLabelMap = useMemo(() => {
    const map: Record<string, string> = {};
    for (const s of QUIZ_SUBJECTS) {
      map[s.id] = lang === 'bn' ? s.labelBn : s.labelEn;
    }
    return map;
  }, [lang]);

  // Countdown timer per active question
  useEffect(() => {
    if (phase !== 'playing' || selectedOption !== null || !currentQuestion) return;
    const id = window.setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          window.clearInterval(id);
          // Time up -> treat as missed (-1)
          setSelectedOption(-1);
          setStreak(0);
          setLastAwardedPoints(0);
          moodRef.current = 'oops';
          moodTimerRef.current = 1.0;
          audioRef.current.playWrong();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [phase, selectedOption, currentQuestion]);

  const handleStartQuiz = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const cleanName = playerName.trim();
    if (cleanName.length < 2) {
      setNameError(
        lang === 'bn'
          ? 'কুইজ শুরু করতে অনুগ্রহ করে আপনার নাম লিখুন (কমপক্ষে ২ অক্ষর)।'
          : 'Please enter your name (at least 2 characters) to play and join the leaderboard.'
      );
      return;
    }
    setNameError(null);
    audioRef.current.unlock();
    audioRef.current.playStart();

    const roundQs = selectQuizQuestions(selectedSubject, QUIZ_ROUND_LENGTH);
    setQuestions(roundQs);
    setCurrentIdx(0);
    setTimeLeft(QUIZ_QUESTION_SECONDS);
    setSelectedOption(null);
    setScore(0);
    setCorrectCount(0);
    setStreak(0);
    setMaxStreak(0);
    setLastAwardedPoints(0);
    setSavedEntryId(null);
    setSavedRank(null);
    moodRef.current = 'idle';
    moodTimerRef.current = 0;
    setPhase('playing');
  };

  const handlePickOption = (optionIdx: number) => {
    if (phase !== 'playing' || selectedOption !== null || !currentQuestion) return;
    audioRef.current.unlock();
    setSelectedOption(optionIdx);

    const isCorrect = optionIdx === currentQuestion.correctIndex;
    if (isCorrect) {
      const nextStreak = streak + 1;
      const pts = calculateQuestionScore(true, timeLeft, nextStreak);
      setScore((prev) => prev + pts);
      setCorrectCount((prev) => prev + 1);
      setStreak(nextStreak);
      setMaxStreak((prev) => Math.max(prev, nextStreak));
      setLastAwardedPoints(pts);
      moodRef.current = 'celebrate';
      moodTimerRef.current = 1.35;
      audioRef.current.playCorrect(nextStreak);
      burstRef.current?.(28);
    } else {
      setStreak(0);
      setLastAwardedPoints(0);
      moodRef.current = 'oops';
      moodTimerRef.current = 0.95;
      audioRef.current.playWrong();
    }
  };

  const handleNextQuestion = useCallback(() => {
    audioRef.current.unlock();
    if (currentIdx + 1 < questions.length) {
      setCurrentIdx((prev) => prev + 1);
      setSelectedOption(null);
      setTimeLeft(QUIZ_QUESTION_SECONDS);
      setLastAwardedPoints(0);
      moodRef.current = 'idle';
    } else {
      setPhase('finished');
      moodRef.current = 'victory';
      moodTimerRef.current = 4.0;
      audioRef.current.playFinish();
      burstRef.current?.(CONFETTI_POOL);

      // Automatically record player's name & earned score onto the live persistent leaderboard
      setLeaderboardSubject('ALL');
      submitScoreMutation.mutate({
        playerName: playerName.trim(),
        className: playerClass.trim() || undefined,
        subject: selectedSubject,
        score,
        correctCount,
        totalQuestions: questions.length,
        maxStreak,
      });
    }
  }, [
    currentIdx,
    questions.length,
    playerName,
    playerClass,
    selectedSubject,
    score,
    correctCount,
    maxStreak,
    submitScoreMutation,
  ]);

  const handlePlayAgain = () => {
    setPhase('lobby');
    moodRef.current = 'idle';
    setSelectedOption(null);
  };

  const handleToggleMute = () => {
    audioRef.current.unlock();
    const next = !muted;
    audioRef.current.muted = next;
    setMuted(next);
  };

  // Mount Three.js 3D Quiz Arena Stage ONCE (isolated ref container)
  useEffect(() => {
    const mount = canvasMountRef.current;
    const section = sectionRef.current;
    if (!mount || !section) return;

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

    const initW = Math.max(280, mount.clientWidth || 680);
    const initH = Math.max(210, mount.clientHeight || 260);
    renderer.setSize(initW, initH);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    mount.innerHTML = '';
    mount.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const bgTex = createQuizArenaBackdrop();
    scene.background = bgTex;
    scene.fog = new THREE.Fog(0x4f46e5, 16, 40);

    const camera = new THREE.PerspectiveCamera(42, initW / initH, 0.1, 60);
    camera.position.set(0, 2.75, 6.4);
    camera.lookAt(0, 1.18, 0);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTarget = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;
    pmremGenerator.dispose();

    const hemi = new THREE.HemisphereLight(0xe0e7ff, 0xfde68a, 0.98);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfffbeb, 1.5);
    keyLight.position.set(5, 10, 7);
    if (!isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.bias = -0.0005;
    }
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xf472b6, 0.65);
    rimLight.position.set(-6, 5, -5);
    scene.add(rimLight);

    const maxAniso = renderer.capabilities.getMaxAnisotropy();

    // 1. Tiered Game-Show Circular Stage Deck
    const stageTex = createStageDeckTexture(maxAniso);
    const deckGeo = new THREE.CylinderGeometry(2.8, 3.05, 0.36, 36);
    const deckSideMat = new THREE.MeshStandardMaterial({
      color: 0x312e81,
      roughness: 0.45,
      metalness: 0.3,
    });
    const deckTopMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: stageTex,
      roughness: 0.52,
      metalness: 0.1,
    });
    const deck = new THREE.Mesh(deckGeo, [deckSideMat, deckTopMat, deckSideMat]);
    deck.position.y = -0.18;
    deck.receiveShadow = true;
    scene.add(deck);

    // Glowing Stage Halo Ring (changes color with answer state!)
    const ringGeo = new THREE.TorusGeometry(2.92, 0.09, 12, 48);
    ringGeo.rotateX(Math.PI / 2);
    const ringMat = new THREE.MeshStandardMaterial({
      color: 0xfbbf24,
      emissive: 0xfbbf24,
      emissiveIntensity: 0.65,
      roughness: 0.2,
      metalness: 0.4,
    });
    const stageRing = new THREE.Mesh(ringGeo, ringMat);
    stageRing.position.y = 0.02;
    scene.add(stageRing);

    // 2. Composite Hero Mascot: Professor Owl-Bot
    const owlRig = createProfessorOwlRig();
    scene.add(owlRig.group);

    // 3. Composite Golden Trophy Cup (rises up prominently beside Owl-Bot when finished!)
    const trophyRig = createGoldenTrophyRig();
    trophyRig.group.position.set(1.18, -2.5, 0.28);
    trophyRig.group.scale.setScalar(1.08);
    trophyRig.group.visible = false;
    scene.add(trophyRig.group);

    // 4. 4 Orbiting Academic Gem Beacons around the arena
    const orbGroup = new THREE.Group();
    const orbGeos = [
      new THREE.OctahedronGeometry(0.24, 0),
      new THREE.IcosahedronGeometry(0.22, 0),
      new THREE.TorusGeometry(0.2, 0.065, 10, 20),
      new THREE.DodecahedronGeometry(0.22, 0),
    ];
    const orbColors = [0xff5a36, 0x10b981, 0xfbbf24, 0x38bdf8];
    const orbMats: THREE.MeshStandardMaterial[] = [];
    const orbMeshes: THREE.Mesh[] = [];
    for (let i = 0; i < 4; i++) {
      const m = new THREE.MeshStandardMaterial({
        color: orbColors[i],
        emissive: orbColors[i],
        emissiveIntensity: 0.25,
        roughness: 0.25,
        metalness: 0.45,
      });
      orbMats.push(m);
      const mesh = new THREE.Mesh(orbGeos[i], m);
      orbGroup.add(mesh);
      orbMeshes.push(mesh);
    }
    scene.add(orbGroup);

    // 5. Celebration Confetti Gems (InstancedMesh, zero GC)
    const confGeo = new THREE.OctahedronGeometry(0.11, 0);
    const confMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xfef08a,
      emissiveIntensity: 0.35,
      roughness: 0.22,
      metalness: 0.45,
    });
    const confMesh = new THREE.InstancedMesh(confGeo, confMat, CONFETTI_POOL);
    confMesh.frustumCulled = false;
    scene.add(confMesh);

    const pool: ConfettiBit[] = Array.from({ length: CONFETTI_POOL }, () => ({
      active: false,
      x: 0,
      y: -20,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      rot: 0,
      life: 0,
      maxLife: 1.0,
      scale: 0,
      color: CONFETTI_COLORS[0],
    }));

    let cursor = 0;
    const emitConfetti = (count: number) => {
      for (let i = 0; i < count; i++) {
        const pt = pool[cursor];
        cursor = (cursor + 1) % CONFETTI_POOL;
        const angle = Math.random() * Math.PI * 2;
        const spd = 1.4 + Math.random() * 3.2;
        pt.active = true;
        pt.x = (Math.random() - 0.5) * 0.6;
        pt.y = 1.45;
        pt.z = (Math.random() - 0.5) * 0.5;
        pt.vx = Math.cos(angle) * spd;
        pt.vy = 2.4 + Math.random() * 3.5;
        pt.vz = Math.sin(angle) * spd;
        pt.rot = Math.random() * Math.PI * 2;
        pt.life = 0;
        pt.maxLife = 0.8 + Math.random() * 0.65;
        pt.scale = 0.75 + Math.random() * 0.7;
        pt.color = CONFETTI_COLORS[i % CONFETTI_COLORS.length];
      }
    };
    burstRef.current = emitConfetti;

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    const ro = new ResizeObserver(() => {
      const w = Math.max(280, mount.clientWidth);
      const h = Math.max(200, mount.clientHeight);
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
    io.observe(section);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setWebglError(true);
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);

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
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      if (!inViewRef.current) {
        frameId = window.setTimeout(tick, 220);
        return;
      }

      elapsed += dt;
      if (moodTimerRef.current > 0) {
        moodTimerRef.current = Math.max(0, moodTimerRef.current - dt);
        if (moodTimerRef.current === 0 && phaseRef.current !== 'finished') {
          moodRef.current = 'idle';
        }
      }

      const mood = moodRef.current;
      const isFinished = phaseRef.current === 'finished';

      // Animate Professor Owl-Bot based on live quiz mood!
      if (mood === 'celebrate' || mood === 'victory') {
        const bounce = Math.abs(Math.sin(elapsed * 8.5)) * 0.55;
        owlRig.group.position.y = bounce;
        owlRig.group.position.x = THREE.MathUtils.damp(
          owlRig.group.position.x,
          isFinished ? -0.75 : 0,
          7,
          dt
        );
        owlRig.group.rotation.y += dt * (mood === 'celebrate' ? 5.2 : 1.6);
        owlRig.group.rotation.z = 0;
        const flap = Math.sin(elapsed * 22) * 0.58;
        owlRig.wingLeft.rotation.z = 0.45 + flap;
        owlRig.wingRight.rotation.z = -0.45 - flap;
        ringMat.color.setHex(0x10b981);
        ringMat.emissive.setHex(0x10b981);
        ringMat.emissiveIntensity = 1.2;
      } else if (mood === 'oops') {
        owlRig.group.position.y = THREE.MathUtils.damp(owlRig.group.position.y, 0, 12, dt);
        owlRig.group.rotation.z = Math.sin(elapsed * 28) * 0.18;
        owlRig.group.rotation.y = THREE.MathUtils.damp(owlRig.group.rotation.y, 0, 8, dt);
        owlRig.wingLeft.rotation.z = -0.15;
        owlRig.wingRight.rotation.z = 0.15;
        ringMat.color.setHex(0xff5a36);
        ringMat.emissive.setHex(0xff5a36);
        ringMat.emissiveIntensity = 1.1;
      } else {
        owlRig.group.position.x = THREE.MathUtils.damp(owlRig.group.position.x, 0, 7, dt);
        owlRig.group.position.y = Math.sin(elapsed * 2.6) * 0.08;
        owlRig.group.rotation.y = Math.sin(elapsed * 1.1) * 0.25;
        owlRig.group.rotation.z = 0;
        owlRig.headGroup.rotation.z = Math.sin(elapsed * 1.7) * 0.08;
        const gentleFlap = Math.sin(elapsed * 3.5) * 0.12;
        owlRig.wingLeft.rotation.z = gentleFlap;
        owlRig.wingRight.rotation.z = -gentleFlap;
        ringMat.color.setHex(0xfbbf24);
        ringMat.emissive.setHex(0xfbbf24);
        ringMat.emissiveIntensity = 0.65;
      }

      // Rise Golden Trophy Cup into view on victory!
      const trophyTargetY = isFinished ? 0.04 : -2.5;
      if (isFinished) {
        trophyRig.group.visible = true;
      }
      trophyRig.group.position.y = THREE.MathUtils.damp(
        trophyRig.group.position.y,
        trophyTargetY,
        14,
        dt
      );
      if (!isFinished && trophyRig.group.position.y < -2.2) {
        trophyRig.group.visible = false;
      }
      trophyRig.group.rotation.y = elapsed * 1.1;
      trophyRig.starCrown.rotation.y = -elapsed * 2.6;
      trophyRig.starCrown.position.y = 2.08 + Math.sin(elapsed * 4) * 0.08;

      // Orbit the 4 colorful academic gem beacons cleanly around (never blocking) Owl-Bot
      for (let i = 0; i < orbMeshes.length; i++) {
        const a = elapsed * 0.72 + (i * Math.PI) / 2;
        orbMeshes[i].position.set(
          Math.cos(a) * 2.85,
          1.35 + Math.sin(elapsed * 2.3 + i) * 0.3,
          -0.45 + Math.sin(a) * 1.35
        );
        orbMeshes[i].rotation.x = elapsed * 1.3 + i;
        orbMeshes[i].rotation.y = elapsed * 1.7;
      }

      // Update pooled confetti gems
      for (let i = 0; i < CONFETTI_POOL; i++) {
        const pt = pool[i];
        if (pt.active) {
          pt.life += dt;
          if (pt.life >= pt.maxLife) {
            pt.active = false;
            _dummy.position.set(0, -20, 0);
            _dummy.scale.setScalar(0.001);
          } else {
            pt.vy -= 7.8 * dt;
            pt.x += pt.vx * dt;
            pt.y += pt.vy * dt;
            pt.z += pt.vz * dt;
            pt.rot += 7 * dt;
            const sc = pt.scale * (1 - pt.life / pt.maxLife);
            _dummy.position.set(pt.x, pt.y, pt.z);
            _dummy.rotation.set(pt.rot, pt.rot * 0.6, 0);
            _dummy.scale.setScalar(Math.max(0.01, sc));
          }
        } else {
          _dummy.position.set(0, -20, 0);
          _dummy.scale.setScalar(0.001);
        }
        _dummy.updateMatrix();
        confMesh.setMatrixAt(i, _dummy.matrix);
        confMesh.setColorAt(i, pt.color);
      }
      confMesh.instanceMatrix.needsUpdate = true;
      if (confMesh.instanceColor) confMesh.instanceColor.needsUpdate = true;

      // Gentle camera sway
      camera.position.x = Math.sin(elapsed * 0.45) * 0.45;
      camera.lookAt(0, 1.15, 0);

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
      burstRef.current = null;
      window.cancelAnimationFrame(frameId);
      window.clearTimeout(frameId);
      ro.disconnect();
      io.disconnect();
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      owlRig.dispose();
      trophyRig.dispose();
      bgTex.dispose();
      stageTex.dispose();
      deckGeo.dispose();
      deckSideMat.dispose();
      deckTopMat.dispose();
      ringGeo.dispose();
      ringMat.dispose();
      orbGeos.forEach((g) => g.dispose());
      orbMats.forEach((m) => m.dispose());
      confGeo.dispose();
      confMat.dispose();
      envTarget.dispose();
      renderer.dispose();
    };
  }, []);

  const copy =
    lang === 'bn'
      ? {
          nameLabel: 'আপনার নাম *',
          namePh: 'যেমন: আরিফ হাসান',
          classLabel: 'শ্রেণি (ঐচ্ছিক)',
          classPh: 'যেমন: ১০ম শ্রেণি / HSC',
          subjectLabel: 'বিষয় বেছে নিন',
          startBtn: '৩ডি কুইজ শুরু করুন',
          scoreLabel: 'স্কোর',
          streakLabel: 'স্ট্রিক',
          questionOf: (a: number, b: number) => `প্রশ্ন ${a} / ${b}`,
          nextBtn: 'পরবর্তী প্রশ্ন',
          finishBtn: 'ফলাফল ও লিডারবোর্ড দেখুন',
          correctTag: 'দারুণ সঠিক উত্তর!',
          wrongTag: 'সঠিক উত্তরটি দেখে নিন:',
          timeUpTag: 'সময় শেষ!',
          resultTitle: 'কুইজ সম্পন্ন হয়েছে!',
          savedNote: (rank: number) => `অভিনন্দন! লিডারবোর্ডে আপনার অবস্থান #${rank}`,
          savingNote: 'লিডারবোর্ডে আপনার নম্বর সংরক্ষণ হচ্ছে...',
          playAgain: 'আবার কুইজ খেলুন',
          lbTitle: 'কুইজ লিডারবোর্ড',
          lbSub: 'সর্বোচ্চ নম্বরপ্রাপ্ত সেরা শিক্ষার্থীরা',
          lbEmpty: 'এখনো কেউ এই বিষয়ে কুইজ খেলেনি — প্রথম নামটি আপনারই হোক!',
          allFilter: 'সব বিষয়',
          pts: 'পয়েন্ট',
        }
      : {
          nameLabel: 'Your Name *',
          namePh: 'e.g., Arif Hasan',
          classLabel: 'Class / Grade (Optional)',
          classPh: 'e.g., Class 10 / HSC',
          subjectLabel: 'Choose Academic Subject',
          startBtn: 'Start 3D Quiz',
          scoreLabel: 'Score',
          streakLabel: 'Streak',
          questionOf: (a: number, b: number) => `Question ${a} of ${b}`,
          nextBtn: 'Next Question',
          finishBtn: 'See Results & Leaderboard',
          correctTag: 'Awesome! Correct Answer!',
          wrongTag: 'Good try! Correct answer:',
          timeUpTag: 'Time is up!',
          resultTitle: 'Quiz Round Complete!',
          savedNote: (rank: number) => `Awesome! You are ranked #${rank} on the leaderboard`,
          savingNote: 'Saving your score to the leaderboard...',
          playAgain: 'Play Another Round',
          lbTitle: 'Quiz Leaderboard',
          lbSub: 'Top scorers ranked by earned points',
          lbEmpty: 'No scores recorded for this subject yet — be the first champion!',
          allFilter: 'All',
          pts: 'pts',
        };

  return (
    <div
      ref={sectionRef}
      data-testid="academic-quiz-3d"
      data-phase={phase}
      data-score={score}
      className="rounded-[2rem] border border-[#111827]/10 bg-white p-4 shadow-[0_24px_60px_-28px_rgba(49,46,129,0.24)] sm:p-6"
    >
      <div className="grid items-stretch gap-6 lg:grid-cols-12">
        {/* LEFT COLUMN (7 cols): 3D Animated Arena Stage + Interactive Quiz Game Flow */}
        <div className="flex flex-col gap-4 lg:col-span-7">
          {/* 3D Animated Game-Show Stage (Professor Owl-Bot + Trophy + Confetti) */}
          <div className="relative h-[230px] w-full overflow-hidden rounded-[1.5rem] border border-[#111827]/10 bg-[#312E81] sm:h-[265px]">
            <div ref={canvasMountRef} className="absolute inset-0 h-full w-full" />

            {webglError && (
              <div className="absolute inset-0 z-20 flex items-center justify-center bg-[#312E81] p-4 text-center text-sm font-bold text-white">
                {lang === 'bn' ? '৩ডি স্টেজ লোড হয়নি, তবে কুইজ খেলতে পারবেন!' : '3D stage unavailable — quiz still playable below!'}
              </div>
            )}

            {/* Clean Perimeter HUD (zero backdrop-blur over WebGL) */}
            <div className="pointer-events-none relative z-10 flex items-start justify-between gap-2 p-3.5">
              <div className="rounded-xl bg-[#0F172A]/88 px-3 py-1.5 text-xs font-extrabold text-white tabular-nums shadow-sm">
                {phase === 'playing' ? (
                  <span className="inline-flex items-center gap-2.5">
                    <span>
                      {copy.scoreLabel}: {score}
                    </span>
                    <span aria-hidden="true" className="text-white/35">
                      ·
                    </span>
                    <span className="inline-flex items-center gap-1 text-[#FBBF24]">
                      <Flame className="h-3.5 w-3.5" />
                      {streak}
                    </span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5">
                    <Sparkles className="h-3.5 w-3.5 text-[#FBBF24]" />
                    {lang === 'bn' ? 'মেন্টরিয়াম ৩ডি কুইজ অ্যারেনা' : 'Mentorium 3D Quiz Arena'}
                  </span>
                )}
              </div>

              <div className="pointer-events-auto flex items-center gap-2">
                {phase === 'playing' && (
                  <div
                    data-testid="quiz-timer"
                    className={`inline-flex items-center gap-1 rounded-xl px-3 py-1.5 font-mono text-xs font-extrabold tabular-nums shadow-sm ${
                      timeLeft <= 5 ? 'bg-[#DC2626] text-white' : 'bg-white text-[#111827]'
                    }`}
                  >
                    <Clock className="h-3.5 w-3.5" />
                    <span>{timeLeft}s</span>
                  </div>
                )}
                <button
                  type="button"
                  onClick={handleToggleMute}
                  aria-label={muted ? 'Unmute quiz sound' : 'Mute quiz sound'}
                  className="flex h-8 w-8 items-center justify-center rounded-xl bg-white text-[#111827] shadow-sm transition-colors hover:bg-[#F3F4F6]"
                >
                  {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
                </button>
              </div>
            </div>
          </div>

          {/* Interactive Quiz Body: Lobby / Active Question / Finished Result */}
          <div className="flex flex-1 flex-col justify-between rounded-[1.5rem] border border-[#111827]/[0.08] bg-[#F8FAFC] p-4 sm:p-5">
            {phase === 'lobby' && (
              <form onSubmit={handleStartQuiz} className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="quiz-player-name"
                      className="mb-1.5 block text-xs font-bold text-[#111827]"
                    >
                      {copy.nameLabel}
                    </label>
                    <input
                      id="quiz-player-name"
                      data-testid="quiz-name-input"
                      type="text"
                      maxLength={40}
                      value={playerName}
                      onChange={(e) => {
                        setPlayerName(e.target.value);
                        if (nameError) setNameError(null);
                      }}
                      placeholder={copy.namePh}
                      className="w-full rounded-xl border border-[#D1D5DB] bg-white px-3.5 py-2.5 text-sm font-semibold text-[#111827] outline-none transition-colors focus:border-[#4F46E5] focus:ring-2 focus:ring-[#4F46E5]/20"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="quiz-player-class"
                      className="mb-1.5 block text-xs font-bold text-[#4B5563]"
                    >
                      {copy.classLabel}
                    </label>
                    <input
                      id="quiz-player-class"
                      data-testid="quiz-class-input"
                      type="text"
                      maxLength={30}
                      value={playerClass}
                      onChange={(e) => setPlayerClass(e.target.value)}
                      placeholder={copy.classPh}
                      className="w-full rounded-xl border border-[#D1D5DB] bg-white px-3.5 py-2.5 text-sm font-medium text-[#111827] outline-none transition-colors focus:border-[#4F46E5] focus:ring-2 focus:ring-[#4F46E5]/20"
                    />
                  </div>
                </div>

                {nameError && (
                  <p className="text-xs font-bold text-[#DC2626]" role="alert">
                    {nameError}
                  </p>
                )}

                <div>
                  <p className="mb-2 text-xs font-bold text-[#111827]">{copy.subjectLabel}</p>
                  <div className="flex flex-wrap gap-2">
                    {QUIZ_SUBJECTS.map((subj) => {
                      const active = selectedSubject === subj.id;
                      return (
                        <button
                          key={subj.id}
                          type="button"
                          data-testid={`quiz-subject-${subj.id}`}
                          onClick={() => setSelectedSubject(subj.id)}
                          className={`whitespace-nowrap rounded-xl px-3.5 py-2 text-xs font-bold transition-colors ${
                            active
                              ? 'bg-[#4F46E5] text-white shadow-sm'
                              : 'border border-[#E5E7EB] bg-white text-[#374151] hover:border-[#4F46E5]/40 hover:text-[#111827]'
                          }`}
                        >
                          {lang === 'bn' ? subj.labelBn : subj.labelEn}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="pt-1">
                  <button
                    type="submit"
                    data-testid="quiz-start-btn"
                    className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#FF5A36] px-6 py-3.5 text-sm font-extrabold text-white shadow-[0_12px_28px_-10px_rgba(255,90,54,0.65)] transition-transform hover:bg-[#E14322] active:scale-[0.98] sm:w-auto"
                  >
                    <Play className="h-4 w-4 fill-current" />
                    <span>{copy.startBtn}</span>
                  </button>
                </div>
              </form>
            )}

            {phase === 'playing' && currentQuestion && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-[#4B5563]">
                  <span>
                    {copy.questionOf(currentIdx + 1, questions.length)} ·{' '}
                    <span className="text-[#4F46E5]">
                      {subjectLabelMap[currentQuestion.subject] || currentQuestion.subject}
                    </span>
                  </span>
                  <div className="h-2 w-28 overflow-hidden rounded-full bg-[#E2E8F0]">
                    <div
                      className="h-full rounded-full bg-[#4F46E5] transition-all duration-300"
                      style={{ width: `${((currentIdx + 1) / questions.length) * 100}%` }}
                    />
                  </div>
                </div>

                <h3
                  data-testid="quiz-question-text"
                  className="text-lg font-extrabold leading-snug text-[#111827] sm:text-xl"
                  style={{ fontFamily: "'Bricolage Grotesque', 'Hind Siliguri', sans-serif" }}
                >
                  {lang === 'bn' ? currentQuestion.questionBn : currentQuestion.questionEn}
                </h3>

                <div className="grid gap-2.5 sm:grid-cols-2">
                  {(lang === 'bn' ? currentQuestion.optionsBn : currentQuestion.optionsEn).map(
                    (optText, idx) => {
                      const answered = selectedOption !== null;
                      const isCorrectOpt = idx === currentQuestion.correctIndex;
                      const isPicked = idx === selectedOption;
                      let btnStyle =
                        'border-[#E2E8F0] bg-white text-[#111827] hover:border-[#4F46E5] hover:bg-[#EEF2FF]/60';
                      if (answered) {
                        if (isCorrectOpt) {
                          btnStyle = 'border-[#10B981] bg-[#ECFDF5] text-[#065F46]';
                        } else if (isPicked && !isCorrectOpt) {
                          btnStyle = 'border-[#EF4444] bg-[#FEF2F2] text-[#991B1B]';
                        } else {
                          btnStyle = 'border-[#E5E7EB] bg-white/60 text-[#9CA3AF]';
                        }
                      }
                      const letters = ['A', 'B', 'C', 'D'];
                      return (
                        <button
                          key={idx}
                          type="button"
                          disabled={answered}
                          data-testid={`quiz-option-${idx}`}
                          onClick={() => handlePickOption(idx)}
                          className={`flex min-h-[48px] items-center gap-3 rounded-xl border-2 px-3.5 py-2.5 text-left text-sm font-bold transition-colors ${btnStyle}`}
                        >
                          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#111827]/[0.06] font-mono text-xs font-extrabold">
                            {letters[idx]}
                          </span>
                          <span className="leading-snug">{optText}</span>
                        </button>
                      );
                    }
                  )}
                </div>

                {selectedOption !== null && (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E2E8F0] bg-white p-3.5">
                    <div className="flex items-start gap-2.5">
                      {selectedOption === currentQuestion.correctIndex ? (
                        <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[#059669]" />
                      ) : (
                        <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-[#DC2626]" />
                      )}
                      <div>
                        <p className="text-xs font-extrabold text-[#111827]">
                          {selectedOption === currentQuestion.correctIndex
                            ? `${copy.correctTag} (+${lastAwardedPoints} ${copy.pts})`
                            : selectedOption === -1
                              ? copy.timeUpTag
                              : copy.wrongTag}
                        </p>
                        <p className="mt-0.5 text-xs text-[#4B5563]">
                          {lang === 'bn' ? currentQuestion.factBn : currentQuestion.factEn}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      data-testid="quiz-next-btn"
                      onClick={handleNextQuestion}
                      className="ml-auto whitespace-nowrap rounded-xl bg-[#111827] px-4 py-2 text-xs font-extrabold text-white transition-colors hover:bg-[#312E81]"
                    >
                      {currentIdx + 1 < questions.length ? copy.nextBtn : copy.finishBtn}
                    </button>
                  </div>
                )}
              </div>
            )}

            {phase === 'finished' && (
              <div data-testid="quiz-result-panel" className="space-y-4 text-center sm:text-left">
                <div className="flex flex-col items-center justify-between gap-4 sm:flex-row">
                  <div>
                    <p className="text-xs font-bold text-[#059669]">{playerName.trim()}</p>
                    <h3
                      className="mt-0.5 text-2xl font-extrabold text-[#111827]"
                      style={{ fontFamily: "'Bricolage Grotesque', 'Hind Siliguri', sans-serif" }}
                    >
                      {copy.resultTitle}
                    </h3>
                    <p className="mt-1 text-xs font-semibold text-[#4B5563]">
                      {submitScoreMutation.isPending
                        ? copy.savingNote
                        : savedRank
                          ? copy.savedNote(savedRank)
                          : lang === 'bn'
                            ? 'আপনার স্কোর লিডারবোর্ডে যুক্ত হয়েছে!'
                            : 'Your score has been added to the leaderboard!'}
                    </p>
                  </div>

                  <div className="flex items-center gap-5 rounded-2xl border border-[#F59E0B]/25 bg-[#FFFBEB] px-5 py-3 tabular-nums">
                    <div>
                      <p className="text-[11px] font-bold text-[#92400E]">{copy.scoreLabel}</p>
                      <p className="font-mono text-2xl font-extrabold text-[#B45309]">{score}</p>
                    </div>
                    <div className="h-8 w-px bg-[#F59E0B]/25" />
                    <div>
                      <p className="text-[11px] font-bold text-[#065F46]">
                        {lang === 'bn' ? 'সঠিক' : 'Correct'}
                      </p>
                      <p className="font-mono text-2xl font-extrabold text-[#059669]">
                        {correctCount}/{questions.length}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <button
                    type="button"
                    data-testid="quiz-play-again-btn"
                    onClick={handlePlayAgain}
                    className="inline-flex items-center gap-2 rounded-xl bg-[#4F46E5] px-5 py-2.5 text-xs font-extrabold text-white transition-colors hover:bg-[#4338CA]"
                  >
                    <RotateCcw className="h-4 w-4" />
                    <span>{copy.playAgain}</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* RIGHT COLUMN (5 cols): Persistent Ranked Quiz Leaderboard */}
        <div
          data-testid="quiz-leaderboard"
          className="flex flex-col rounded-[1.5rem] border border-[#111827]/[0.08] bg-[#F8FAFC] p-4 sm:p-5 lg:col-span-5"
        >
          <div className="flex items-start justify-between gap-2 border-b border-[#111827]/[0.07] pb-3.5">
            <div>
              <h3
                className="flex items-center gap-2 text-lg font-extrabold text-[#111827]"
                style={{ fontFamily: "'Bricolage Grotesque', 'Hind Siliguri', sans-serif" }}
              >
                <Trophy className="h-5 w-5 text-[#F59E0B]" />
                <span>{copy.lbTitle}</span>
              </h3>
              <p className="mt-0.5 text-xs text-[#6B7280]">{copy.lbSub}</p>
            </div>
          </div>

          {/* Subject Filter Bar */}
          <div className="mt-3 flex flex-wrap gap-1.5 pb-1">
            {QUIZ_SUBJECTS.map((subj) => {
              const active = leaderboardSubject === subj.id;
              return (
                <button
                  key={subj.id}
                  type="button"
                  onClick={() => setLeaderboardSubject(subj.id)}
                  className={`shrink-0 whitespace-nowrap rounded-lg px-2.5 py-1 text-[11px] font-bold transition-colors ${
                    active
                      ? 'bg-[#111827] text-white'
                      : 'border border-[#E5E7EB] bg-white text-[#4B5563] hover:text-[#111827]'
                  }`}
                >
                  {subj.id === 'ALL'
                    ? copy.allFilter
                    : lang === 'bn'
                      ? subj.labelBn
                      : subj.labelEn}
                </button>
              );
            })}
          </div>

          {/* Ranked Player List */}
          <div className="mt-3 flex-1 space-y-2 overflow-y-auto max-h-[395px] pr-0.5">
            {leaderboardQuery.isLoading ? (
              <div className="py-10 text-center text-xs font-semibold text-[#6B7280]">
                {lang === 'bn' ? 'লিডারবোর্ড লোড হচ্ছে...' : 'Loading leaderboard...'}
              </div>
            ) : leaderboardEntries.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#CBD5E1] bg-white px-4 py-10 text-center">
                <Award className="h-8 w-8 text-[#94A3B8]" />
                <p className="mt-2.5 max-w-xs text-xs font-semibold leading-relaxed text-[#4B5563]">
                  {copy.lbEmpty}
                </p>
              </div>
            ) : (
              leaderboardEntries.map((entry, idx) => {
                const rank = idx + 1;
                const isMine = savedEntryId === entry.entryId;
                return (
                  <div
                    key={entry.entryId}
                    data-testid="quiz-leaderboard-row"
                    className={`flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 transition-colors ${
                      isMine
                        ? 'border-[#4F46E5] bg-[#EEF2FF]'
                        : rank === 1
                          ? 'border-[#F59E0B]/35 bg-[#FFFBEB]'
                          : 'border-[#E5E7EB] bg-white'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <div
                        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg font-mono text-xs font-extrabold ${
                          rank === 1
                            ? 'bg-[#F59E0B] text-white'
                            : rank === 2
                              ? 'bg-[#64748B] text-white'
                              : rank === 3
                                ? 'bg-[#C2410C] text-white'
                                : 'bg-[#F1F5F9] text-[#475569]'
                        }`}
                      >
                        {rank === 1 ? <Crown className="h-4 w-4" /> : `#${rank}`}
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-extrabold text-[#111827]">
                          {entry.playerName}
                        </p>
                        <p className="truncate text-[11px] font-medium text-[#6B7280]">
                          {subjectLabelMap[entry.subject] || entry.subject}
                          {entry.className ? ` · ${entry.className}` : ''} · {entry.correctCount}/
                          {entry.totalQuestions}
                        </p>
                      </div>
                    </div>

                    <div className="shrink-0 text-right font-mono tabular-nums">
                      <p className="text-sm font-extrabold text-[#111827]">{entry.score}</p>
                      <p className="text-[10px] font-semibold text-[#6B7280]">{copy.pts}</p>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
