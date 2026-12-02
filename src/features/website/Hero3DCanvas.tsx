import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

interface Hero3DCanvasProps {
  language: 'bn' | 'en';
  className?: string;
}

function detectSoftwareWebGL(gl: WebGL2RenderingContext): boolean {
  const debugExt = gl.getExtension('WEBGL_debug_renderer_info');
  if (!debugExt) return false;
  const renderer = String(gl.getParameter(debugExt.UNMASKED_RENDERER_WEBGL) || '');
  return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(renderer);
}

function createSoftShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(128, 128, 12, 128, 128, 120);
    grad.addColorStop(0, 'rgba(37, 56, 140, 0.22)');
    grad.addColorStop(0.55, 'rgba(37, 56, 140, 0.08)');
    grad.addColorStop(1, 'rgba(37, 56, 140, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function createRoundedCoverGeometry(width: number, height: number, depth: number, radius: number): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  const x = -width / 2;
  const y = -height / 2;
  shape.moveTo(x + radius, y);
  shape.lineTo(x + width - radius, y);
  shape.quadraticCurveTo(x + width, y, x + width, y + radius);
  shape.lineTo(x + width, y + height - radius);
  shape.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
  shape.lineTo(x + radius, y + height);
  shape.quadraticCurveTo(x, y + height, x, y + height - radius);
  shape.lineTo(x, y + radius);
  shape.quadraticCurveTo(x, y, x + radius, y);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelSegments: 3,
    steps: 1,
    bevelSize: 0.025,
    bevelThickness: 0.025,
  });
  geo.center();
  return geo;
}

export function Hero3DCanvas({ language, className = '' }: Hero3DCanvasProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const impulseRef = useRef<number>(0);
  const pointerTargetRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const [webglUnavailable, setWebglUnavailable] = useState(false);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const canvas = document.createElement('canvas');
    canvas.className = 'block h-full w-full cursor-grab active:cursor-grabbing';
    canvas.setAttribute(
      'aria-label',
      language === 'bn'
        ? 'মেন্টোরিয়াম ইন্টারেক্টিভ থ্রিডি একাডেমিক সিন'
        : 'Mentorium interactive 3D academic showcase'
    );

    const gl2 = canvas.getContext('webgl2', {
      alpha: true,
      antialias: true,
      powerPreference: 'high-performance',
    });

    if (!gl2) {
      setWebglUnavailable(true);
      return;
    }

    const isSoftwareGl = detectSoftwareWebGL(gl2);
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        canvas,
        context: gl2,
        alpha: true,
        antialias: !isSoftwareGl,
        powerPreference: isSoftwareGl ? 'default' : 'high-performance',
      });
    } catch {
      setWebglUnavailable(true);
      return;
    }

    container.innerHTML = '';
    container.appendChild(canvas);

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.shadowMap.enabled = false;
    renderer.setClearColor(0x000000, 0);

    const initialW = Math.max(container.clientWidth || 480, 240);
    const initialH = Math.max(container.clientHeight || 460, 240);
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(initialW, initialH, false);

    const scene = new THREE.Scene();

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envRT = pmremGenerator.fromScene(roomEnv, 0.04);
    scene.environment = envRT.texture;

    const camera = new THREE.PerspectiveCamera(36, initialW / initialH, 0.1, 60);
    camera.position.set(0.2, 0.9, 7.2);
    camera.lookAt(0, 0.12, 0);

    // Warm studio + cool cobalt rim lighting
    const hemiLight = new THREE.HemisphereLight(0xfffaf0, 0xd8e4ff, 0.95);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff2dc, 1.35);
    keyLight.position.set(4.5, 6.2, 5.0);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x6d9bff, 0.72);
    rimLight.position.set(-5.0, 2.8, -3.5);
    scene.add(rimLight);

    const coralFill = new THREE.PointLight(0xff7252, 0.55, 14);
    coralFill.position.set(-2.6, -1.2, 3.2);
    scene.add(coralFill);

    const disposables: Array<{ dispose: () => void }> = [];
    const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
      disposables.push(g);
      return g;
    };
    const trackMat = <T extends THREE.Material>(m: T): T => {
      disposables.push(m);
      return m;
    };

    const sculptureRoot = new THREE.Group();
    sculptureRoot.position.set(0, 0.16, 0);
    scene.add(sculptureRoot);

    // 1. Composite Open Academic Tome (Book Cover + Spine + Layered Pages + Gold Fore-Edge + Coral Bookmark)
    const bookGroup = new THREE.Group();
    bookGroup.position.set(0, -0.45, 0);
    bookGroup.rotation.set(0.28, -0.22, -0.05);
    sculptureRoot.add(bookGroup);

    const coverMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x2952ff,
        roughness: 0.34,
        metalness: 0.12,
      })
    );
    const spineMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x19339e,
        roughness: 0.38,
        metalness: 0.18,
      })
    );
    const pageMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xfffaf0,
        roughness: 0.76,
        metalness: 0.02,
      })
    );
    const goldMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xf4b41a,
        roughness: 0.24,
        metalness: 0.82,
      })
    );
    const coralRibbonMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xff5a36,
        roughness: 0.3,
        metalness: 0.08,
      })
    );

    const coverGeo = trackGeo(createRoundedCoverGeometry(1.56, 1.98, 0.075, 0.09));
    const pageGeo = trackGeo(createRoundedCoverGeometry(1.42, 1.84, 0.14, 0.05));
    const goldEdgeGeo = trackGeo(new THREE.BoxGeometry(0.035, 1.76, 0.145));

    // Left cover & page block
    const leftWing = new THREE.Group();
    leftWing.position.set(-0.08, 0, 0);
    leftWing.rotation.y = 0.24;
    const leftCover = new THREE.Mesh(coverGeo, coverMat);
    leftCover.position.set(-0.78, 0, -0.05);
    leftWing.add(leftCover);
    const leftPages = new THREE.Mesh(pageGeo, pageMat);
    leftPages.position.set(-0.74, 0.01, 0.055);
    leftWing.add(leftPages);
    const leftGold = new THREE.Mesh(goldEdgeGeo, goldMat);
    leftGold.position.set(-1.46, 0.01, 0.055);
    leftWing.add(leftGold);
    bookGroup.add(leftWing);

    // Right cover & page block
    const rightWing = new THREE.Group();
    rightWing.position.set(0.08, 0, 0);
    rightWing.rotation.y = -0.24;
    const rightCover = new THREE.Mesh(coverGeo, coverMat);
    rightCover.position.set(0.78, 0, -0.05);
    rightWing.add(rightCover);
    const rightPages = new THREE.Mesh(pageGeo, pageMat);
    rightPages.position.set(0.74, 0.01, 0.055);
    rightWing.add(rightPages);
    const rightGold = new THREE.Mesh(goldEdgeGeo, goldMat);
    rightGold.position.set(1.46, 0.01, 0.055);
    rightWing.add(rightGold);
    bookGroup.add(rightWing);

    // Central spine cylinder
    const spineGeo = trackGeo(new THREE.CylinderGeometry(0.11, 0.11, 2.02, 20));
    const spineMesh = new THREE.Mesh(spineGeo, spineMat);
    spineMesh.position.set(0, 0, -0.05);
    bookGroup.add(spineMesh);

    // Gold spine bands
    const bandGeo = trackGeo(new THREE.TorusGeometry(0.115, 0.018, 10, 24));
    for (const bandY of [-0.65, 0, 0.65]) {
      const band = new THREE.Mesh(bandGeo, goldMat);
      band.position.set(0, bandY, -0.05);
      band.rotation.x = Math.PI / 2;
      bookGroup.add(band);
    }

    // Coral sculpted bookmark ribbon emerging from center
    const ribbonCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.85, 0.14),
      new THREE.Vector3(0.04, 0.1, 0.24),
      new THREE.Vector3(0.1, -0.68, 0.22),
      new THREE.Vector3(0.18, -1.25, 0.34),
    ]);
    const ribbonGeo = trackGeo(new THREE.TubeGeometry(ribbonCurve, 24, 0.032, 8, false));
    const ribbonMesh = new THREE.Mesh(ribbonGeo, coralRibbonMat);
    bookGroup.add(ribbonMesh);

    // 2. Twin Brushed-Gold Orbital Gyro Rings around the sculpture
    const ringAGeo = trackGeo(new THREE.TorusGeometry(2.15, 0.026, 12, 64));
    const ringAMesh = new THREE.Mesh(ringAGeo, goldMat);
    ringAMesh.rotation.set(Math.PI / 2.6, 0.32, 0.18);
    sculptureRoot.add(ringAMesh);

    const ringBGeo = trackGeo(new THREE.TorusGeometry(1.72, 0.02, 12, 56));
    const ringBMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xff5a36,
        roughness: 0.28,
        metalness: 0.55,
      })
    );
    const ringBMesh = new THREE.Mesh(ringBGeo, ringBMat);
    ringBMesh.rotation.set(Math.PI / 1.7, -0.45, 0.25);
    sculptureRoot.add(ringBMesh);

    // 3. Vibrant Faceted Knowledge Polyhedra (5 Academic Subject Gems)
    interface OrbitGem {
      mesh: THREE.Mesh;
      basePos: THREE.Vector3;
      bobAmp: number;
      bobSpeed: number;
      phase: number;
      spinSpeed: THREE.Vector3;
    }

    const gemDefs = [
      {
        geo: trackGeo(new THREE.IcosahedronGeometry(0.42, 0)),
        color: 0xff5a36, // Coral - Science
        metalness: 0.14,
        roughness: 0.18,
        pos: new THREE.Vector3(-1.35, 1.05, 0.55),
        bobAmp: 0.14,
        bobSpeed: 1.5,
        phase: 0,
        spin: new THREE.Vector3(0.45, 0.72, 0.2),
      },
      {
        geo: trackGeo(new THREE.OctahedronGeometry(0.4, 0)),
        color: 0xffb800, // Marigold - Mastery
        metalness: 0.42,
        roughness: 0.2,
        pos: new THREE.Vector3(0.05, 1.48, 0.15),
        bobAmp: 0.18,
        bobSpeed: 1.35,
        phase: 1.4,
        spin: new THREE.Vector3(0.28, 0.9, 0.35),
      },
      {
        geo: trackGeo(new THREE.DodecahedronGeometry(0.36, 0)),
        color: 0x00a878, // Emerald - Growth
        metalness: 0.16,
        roughness: 0.22,
        pos: new THREE.Vector3(1.42, 0.92, 0.48),
        bobAmp: 0.15,
        bobSpeed: 1.6,
        phase: 2.6,
        spin: new THREE.Vector3(0.5, 0.55, 0.32),
      },
      {
        geo: trackGeo(new THREE.TorusKnotGeometry(0.24, 0.085, 48, 10)),
        color: 0x7c3aed, // Violet - ICT & Logic
        metalness: 0.28,
        roughness: 0.22,
        pos: new THREE.Vector3(-0.78, 0.52, 1.15),
        bobAmp: 0.12,
        bobSpeed: 1.75,
        phase: 4.0,
        spin: new THREE.Vector3(0.65, 0.42, 0.5),
      },
      {
        geo: trackGeo(new THREE.TetrahedronGeometry(0.34, 0)),
        color: 0x06b6d4, // Cyan - Math
        metalness: 0.22,
        roughness: 0.18,
        pos: new THREE.Vector3(0.95, 0.45, 1.12),
        bobAmp: 0.13,
        bobSpeed: 1.45,
        phase: 5.1,
        spin: new THREE.Vector3(0.38, 0.85, 0.44),
      },
    ];

    const gems: OrbitGem[] = gemDefs.map((def) => {
      const mat = trackMat(
        new THREE.MeshStandardMaterial({
          color: def.color,
          roughness: def.roughness,
          metalness: def.metalness,
        })
      );
      const mesh = new THREE.Mesh(def.geo, mat);
      mesh.position.copy(def.pos);
      sculptureRoot.add(mesh);
      return {
        mesh,
        basePos: def.pos.clone(),
        bobAmp: def.bobAmp,
        bobSpeed: def.bobSpeed,
        phase: def.phase,
        spinSpeed: def.spin,
      };
    });

    // 4. Instanced Sparkling Geometric Motes (24 vibrant tiny crystals in 1 draw call)
    const moteCount = 24;
    const moteGeo = trackGeo(new THREE.OctahedronGeometry(0.065, 0));
    const moteMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.25,
        metalness: 0.35,
      })
    );
    const moteMesh = new THREE.InstancedMesh(moteGeo, moteMat, moteCount);
    const palette = [0xff5a36, 0x2952ff, 0x00a878, 0xffb800, 0x7c3aed, 0x06b6d4];
    const tmpColor = new THREE.Color();
    const moteMeta: Array<{ radius: number; angle: number; y: number; speed: number; scale: number }> = [];
    const dummy = new THREE.Object3D();

    for (let i = 0; i < moteCount; i++) {
      const radius = 2.0 + (i % 5) * 0.32;
      const angle = (i / moteCount) * Math.PI * 2;
      const y = -1.1 + ((i * 7) % 11) * 0.27;
      const speed = 0.18 + (i % 4) * 0.07;
      const scale = 0.65 + (i % 3) * 0.35;
      moteMeta.push({ radius, angle, y, speed, scale });

      dummy.position.set(Math.cos(angle) * radius, y, Math.sin(angle) * radius);
      dummy.scale.setScalar(scale);
      dummy.updateMatrix();
      moteMesh.setMatrixAt(i, dummy.matrix);

      tmpColor.setHex(palette[i % palette.length]);
      moteMesh.setColorAt(i, tmpColor);
    }
    moteMesh.instanceMatrix.needsUpdate = true;
    if (moteMesh.instanceColor) moteMesh.instanceColor.needsUpdate = true;
    sculptureRoot.add(moteMesh);

    // 5. Soft Grounded Studio Contact Shadow Plane
    const shadowTexture = createSoftShadowTexture();
    disposables.push(shadowTexture);
    const shadowGeo = trackGeo(new THREE.PlaneGeometry(4.8, 4.8));
    const shadowMat = trackMat(
      new THREE.MeshBasicMaterial({
        map: shadowTexture,
        transparent: true,
        depthWrite: false,
      })
    );
    const shadowPlane = new THREE.Mesh(shadowGeo, shadowMat);
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.set(0, -1.88, 0);
    scene.add(shadowPlane);

    // Pointer interaction
    const handlePointerMove = (e: PointerEvent) => {
      const rect = container.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
      pointerTargetRef.current.x = THREE.MathUtils.clamp(nx, -1, 1);
      pointerTargetRef.current.y = THREE.MathUtils.clamp(ny, -1, 1);
    };

    const handlePointerLeave = () => {
      pointerTargetRef.current.x = 0;
      pointerTargetRef.current.y = 0;
    };

    const handleClick = () => {
      impulseRef.current = Math.min(impulseRef.current + 3.4, 5.5);
    };

    container.addEventListener('pointermove', handlePointerMove, { passive: true });
    container.addEventListener('pointerleave', handlePointerLeave, { passive: true });
    container.addEventListener('click', handleClick);

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(Math.floor(entry.contentRect.width), 200);
        const h = Math.max(Math.floor(entry.contentRect.height), 200);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h, false);
        if (prefersReducedMotion) {
          renderer.render(scene, camera);
        }
      }
    });
    resizeObserver.observe(container);

    // Animation loop (software-GL safe with WebGL2 fenceSync + pause; GPU native RAF)
    let disposed = false;
    let rafId = 0;
    let timerId = 0;
    let elapsed = 0;
    let lastNow = performance.now();
    let spinAngle = 0;

    const afterDraw = (next: () => void) => {
      if (disposed) return;
      const sync = gl2.fenceSync(gl2.SYNC_GPU_COMMANDS_COMPLETE, 0);
      if (!sync) {
        timerId = window.setTimeout(next, 90);
        return;
      }
      gl2.flush();
      const poll = () => {
        if (disposed) {
          gl2.deleteSync(sync);
          return;
        }
        const status = gl2.clientWaitSync(sync, 0, 0);
        if (status === gl2.TIMEOUT_EXPIRED) {
          timerId = window.setTimeout(poll, 16);
        } else {
          gl2.deleteSync(sync);
          timerId = window.setTimeout(next, 80);
        }
      };
      timerId = window.setTimeout(poll, 16);
    };

    const updateScene = (dt: number) => {
      elapsed += dt;
      impulseRef.current = THREE.MathUtils.damp(impulseRef.current, 0, 3.6, dt);
      spinAngle += dt * (0.28 + impulseRef.current);

      const targetRotY = spinAngle * 0.42 + pointerTargetRef.current.x * 0.42;
      const targetRotX = 0.08 + pointerTargetRef.current.y * 0.24;

      sculptureRoot.rotation.y = THREE.MathUtils.damp(sculptureRoot.rotation.y, targetRotY, 4.5, dt);
      sculptureRoot.rotation.x = THREE.MathUtils.damp(sculptureRoot.rotation.x, targetRotX, 4.5, dt);
      sculptureRoot.position.y = 0.16 + Math.sin(elapsed * 1.15) * 0.12 + impulseRef.current * 0.04;

      // Subtle breathing book wings
      const wingBreath = Math.sin(elapsed * 1.4) * 0.045;
      leftWing.rotation.y = 0.24 + wingBreath;
      rightWing.rotation.y = -0.24 - wingBreath;

      // Gyro rings counter-rotate smoothly
      ringAMesh.rotation.z = 0.18 + elapsed * 0.26;
      ringBMesh.rotation.y = -0.45 - elapsed * 0.34;
      ringBMesh.rotation.x = Math.PI / 1.7 + Math.sin(elapsed * 0.7) * 0.12;

      // Orbiting vibrant academic crystals
      for (let i = 0; i < gems.length; i++) {
        const g = gems[i];
        g.mesh.position.y = g.basePos.y + Math.sin(elapsed * g.bobSpeed + g.phase) * g.bobAmp;
        g.mesh.rotation.x += g.spinSpeed.x * dt;
        g.mesh.rotation.y += g.spinSpeed.y * dt;
        g.mesh.rotation.z += g.spinSpeed.z * dt;
      }

      // Instanced motes orbit gently
      for (let i = 0; i < moteCount; i++) {
        const meta = moteMeta[i];
        const ang = meta.angle + elapsed * meta.speed;
        dummy.position.set(
          Math.cos(ang) * meta.radius,
          meta.y + Math.sin(elapsed * 1.2 + i) * 0.14,
          Math.sin(ang) * meta.radius
        );
        dummy.rotation.set(elapsed * 0.6 + i, elapsed * 0.9 + i, 0);
        dummy.scale.setScalar(meta.scale);
        dummy.updateMatrix();
        moteMesh.setMatrixAt(i, dummy.matrix);
      }
      moteMesh.instanceMatrix.needsUpdate = true;

      // Ground shadow softly pulses inversely with vertical float
      const shadowScale = 1 - Math.sin(elapsed * 1.15) * 0.05;
      shadowPlane.scale.setScalar(shadowScale);
    };

    const tick = () => {
      if (disposed) return;
      const now = performance.now();
      const dt = Math.min((now - lastNow) / 1000, 0.05);
      lastNow = now;

      updateScene(dt);
      renderer.render(scene, camera);

      if (prefersReducedMotion) return;
      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    // Initial render immediately
    updateScene(0.016);
    renderer.render(scene, camera);
    if (!prefersReducedMotion) {
      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        rafId = window.requestAnimationFrame(tick);
      }
    }

    return () => {
      disposed = true;
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(timerId);
      resizeObserver.disconnect();
      container.removeEventListener('pointermove', handlePointerMove);
      container.removeEventListener('pointerleave', handlePointerLeave);
      container.removeEventListener('click', handleClick);

      envRT.dispose();
      roomEnv.dispose();
      pmremGenerator.dispose();
      for (const item of disposables) {
        item.dispose();
      }
      renderer.dispose();
      if (canvas.parentNode === container) {
        container.removeChild(canvas);
      }
    };
  }, [language]);

  if (webglUnavailable) {
    return (
      <div className={`relative flex items-center justify-center ${className}`}>
        <svg viewBox="0 0 360 320" className="h-full max-h-[380px] w-full" aria-hidden="true">
          <defs>
            <linearGradient id="fallbackBook" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#2952FF" />
              <stop offset="100%" stopColor="#19339E" />
            </linearGradient>
          </defs>
          <ellipse cx="180" cy="272" rx="110" ry="22" fill="#2952FF" opacity="0.1" />
          <circle cx="180" cy="150" r="112" fill="none" stroke="#F4B41A" strokeWidth="3" strokeDasharray="10 8" />
          <rect x="92" y="135" width="84" height="106" rx="12" fill="url(#fallbackBook)" transform="rotate(-8 134 188)" />
          <rect x="184" y="135" width="84" height="106" rx="12" fill="url(#fallbackBook)" transform="rotate(8 226 188)" />
          <polygon points="180,44 206,88 180,118 154,88" fill="#FFB800" />
          <circle cx="96" cy="96" r="24" fill="#FF5A36" />
          <circle cx="268" cy="102" r="22" fill="#00A878" />
        </svg>
      </div>
    );
  }

  return (
    <div
      ref={mountRef}
      className={`relative select-none ${className}`}
      title={
        language === 'bn'
          ? 'ঘোরাতে ক্লিক করুন বা মাউস নাড়ান'
          : 'Move pointer or click to spin the 3D showcase'
      }
    />
  );
}
