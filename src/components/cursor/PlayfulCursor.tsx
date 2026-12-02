import React, { useEffect, useRef, useState } from 'react';
import { MousePointer2, Rocket, Sparkles, Wand2, X } from 'lucide-react';
import {
  CURSOR_ENABLED_STORAGE_KEY,
  CURSOR_THEME_STORAGE_KEY,
  MAX_PARTICLES,
  MAX_SHOCKWAVES,
  type CompanionState,
  type CursorParticle,
  type CursorTargetRole,
  type CursorTheme,
  type RibbonPoint,
  type ShockwaveRing,
  classifyElementRole,
  computePointerKinematics,
  createClickBurstParticles,
  createTrailParticle,
  isValidCursorTheme,
  stepCompanion,
  stepParticles,
  stepRibbon,
  stepShockwaves,
} from '../../lib/cursorPhysics';

const THEME_OPTIONS: Array<{
  id: CursorTheme;
  label: string;
  subtitle: string;
  swatch: string;
  Icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    id: 'buddy',
    label: '3D Buddy',
    subtitle: 'Bouncy smiling orb & confetti',
    swatch: 'from-[#FF5A36] via-[#EC4899] to-[#6366F1]',
    Icon: Sparkles,
  },
  {
    id: 'ribbon',
    label: 'Magic Ribbon',
    subtitle: 'Rainbow silk trail & star wand',
    swatch: 'from-[#F59E0B] via-[#10B981] to-[#6366F1]',
    Icon: Wand2,
  },
  {
    id: 'rocket',
    label: 'Paper Rocket',
    subtitle: '3D steering jet & spark puffs',
    swatch: 'from-[#FF5A36] via-[#F97316] to-[#38BDF8]',
    Icon: Rocket,
  },
];

function drawStar(
  ctx: CanvasRenderingContext2D,
  spikes: number,
  outerR: number,
  innerR: number
) {
  let rot = (Math.PI / 2) * 3;
  const step = Math.PI / spikes;
  ctx.beginPath();
  ctx.moveTo(0, -outerR);
  for (let i = 0; i < spikes; i++) {
    ctx.lineTo(Math.cos(rot) * outerR, Math.sin(rot) * outerR);
    rot += step;
    ctx.lineTo(Math.cos(rot) * innerR, Math.sin(rot) * innerR);
    rot += step;
  }
  ctx.closePath();
}

function drawParticle(ctx: CanvasRenderingContext2D, p: CursorParticle) {
  const progress = p.life / p.maxLife;
  const alpha = progress < 0.15 ? progress / 0.15 : Math.max(0, 1 - (progress - 0.15) / 0.85);
  const scale = progress < 0.2 ? 0.55 + (progress / 0.2) * 0.55 : Math.max(0.15, 1.1 - progress * 0.85);

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(p.x, p.y);
  ctx.rotate(p.rotation);

  const flip3D = Math.cos(p.tiltPhase);
  const sz = p.size * scale;

  if (p.shape === 'confetti') {
    // 3D tumbling ribbon confetti with dual front/back face colors
    ctx.scale(scale, Math.max(0.22, Math.abs(flip3D)) * scale);
    ctx.fillStyle = flip3D >= 0 ? p.color : p.secondaryColor;
    ctx.beginPath();
    ctx.roundRect(-p.size * 0.72, -p.size * 0.36, p.size * 1.44, p.size * 0.72, 2.2);
    ctx.fill();
    // Subtle specular sheen on front face
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.fillRect(-p.size * 0.5, -p.size * 0.24, p.size, p.size * 0.18);
  } else if (p.shape === 'star4') {
    ctx.fillStyle = p.color;
    drawStar(ctx, 4, sz * 1.25, sz * 0.42);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    drawStar(ctx, 4, sz * 0.52, sz * 0.2);
    ctx.fill();
  } else if (p.shape === 'star5') {
    ctx.fillStyle = p.color;
    drawStar(ctx, 5, sz * 1.15, sz * 0.52);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.65)';
    ctx.lineWidth = 0.8;
    ctx.stroke();
  } else if (p.shape === 'diamond') {
    ctx.scale(Math.max(0.32, Math.abs(flip3D)), 1);
    ctx.fillStyle = flip3D >= 0 ? p.color : p.secondaryColor;
    ctx.beginPath();
    ctx.moveTo(0, -sz * 1.15);
    ctx.lineTo(sz * 0.82, 0);
    ctx.lineTo(0, sz * 1.15);
    ctx.lineTo(-sz * 0.82, 0);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    ctx.beginPath();
    ctx.moveTo(0, -sz * 1.15);
    ctx.lineTo(sz * 0.82, 0);
    ctx.lineTo(0, 0);
    ctx.closePath();
    ctx.fill();
  } else {
    // 3D glossy bubble sphere
    const grad = ctx.createRadialGradient(-sz * 0.3, -sz * 0.3, sz * 0.1, 0, 0, sz);
    grad.addColorStop(0, '#FFFFFF');
    grad.addColorStop(0.35, p.color);
    grad.addColorStop(1, p.secondaryColor);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, sz * 0.85, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

function drawRibbonTrail(ctx: CanvasRenderingContext2D, points: RibbonPoint[], theme: CursorTheme) {
  if (points.length < 2) return;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  for (let i = 1; i < points.length; i++) {
    const prev = points[i - 1];
    const curr = points[i];
    const lifeRatio = 1 - curr.age / curr.maxAge;
    if (lifeRatio <= 0) continue;

    const width =
      theme === 'ribbon'
        ? Math.max(1.2, lifeRatio * 10.5)
        : theme === 'rocket'
          ? Math.max(1, lifeRatio * 6.5)
          : Math.max(0.8, lifeRatio * 4.5);

    ctx.beginPath();
    ctx.moveTo(prev.x, prev.y);
    ctx.lineTo(curr.x, curr.y);

    if (theme === 'ribbon') {
      ctx.strokeStyle = `hsla(${curr.hue}, 92%, 60%, ${lifeRatio * 0.72})`;
    } else if (theme === 'rocket') {
      ctx.strokeStyle = `hsla(${24 + (1 - lifeRatio) * 185}, 95%, 60%, ${lifeRatio * 0.55})`;
    } else {
      ctx.strokeStyle = `hsla(${curr.hue}, 88%, 62%, ${lifeRatio * 0.35})`;
    }

    ctx.lineWidth = width;
    ctx.stroke();
  }
  ctx.restore();
}

function drawShockwaves(ctx: CanvasRenderingContext2D, rings: ShockwaveRing[]) {
  for (let i = 0; i < rings.length; i++) {
    const r = rings[i];
    if (r.life < 0) continue;
    const progress = r.life / r.maxLife;
    const alpha = Math.max(0, 1 - progress);
    ctx.save();
    ctx.globalAlpha = alpha * 0.78;
    ctx.strokeStyle = r.color;
    ctx.lineWidth = Math.max(0.8, r.lineWidth * (1 - progress * 0.65));
    ctx.beginPath();
    ctx.arc(r.x, r.y, r.radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
}

function resolveElementRole(target: EventTarget | null): CursorTargetRole {
  if (!(target instanceof Element)) return 'default';

  // Walk up a few ancestors to catch icons/spans inside buttons or links
  let el: Element | null = target;
  for (let depth = 0; depth < 6 && el; depth++) {
    const htmlEl = el as HTMLElement;
    const role = classifyElementRole({
      tagName: el.tagName,
      role: el.getAttribute('role'),
      type: el instanceof HTMLInputElement ? el.type : null,
      isContentEditable: Boolean(htmlEl.isContentEditable),
      hasClickAttr: el.hasAttribute('data-cursor-interactive'),
      hasPointerClass: el.classList.contains('cursor-pointer'),
      computedCursor: depth === 0 ? window.getComputedStyle(el).cursor : null,
    });
    if (role !== 'default') return role;
    el = el.parentElement;
  }

  return 'default';
}

function readStoredTheme(): CursorTheme {
  try {
    const stored = window.localStorage.getItem(CURSOR_THEME_STORAGE_KEY);
    return isValidCursorTheme(stored) ? stored : 'buddy';
  } catch {
    return 'buddy';
  }
}

function readStoredEnabled(): boolean {
  try {
    const stored = window.localStorage.getItem(CURSOR_ENABLED_STORAGE_KEY);
    if (stored === 'false') return false;
    return true;
  } catch {
    return true;
  }
}

export function PlayfulCursor() {
  const [isFinePointer, setIsFinePointer] = useState<boolean>(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return false;
    }
    const fine = window.matchMedia('(pointer: fine)').matches;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    return fine && !reduced;
  });

  const [enabled, setEnabled] = useState<boolean>(() => readStoredEnabled());
  const [theme, setTheme] = useState<CursorTheme>(() => readStoredTheme());
  const [menuOpen, setMenuOpen] = useState<boolean>(false);

  const rootRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const pointerWrapRef = useRef<HTMLDivElement | null>(null);
  const pointer3DRef = useRef<HTMLDivElement | null>(null);
  const haloRef = useRef<HTMLDivElement | null>(null);
  const buddyWrapRef = useRef<HTMLDivElement | null>(null);
  const buddyBodyRef = useRef<HTMLDivElement | null>(null);
  const pupilsRef = useRef<SVGGElement | null>(null);
  const happyEyesRef = useRef<SVGGElement | null>(null);
  const openEyesRef = useRef<SVGGElement | null>(null);
  const flameRef = useRef<SVGPathElement | null>(null);
  const caretRef = useRef<HTMLDivElement | null>(null);
  const menuContainerRef = useRef<HTMLDivElement | null>(null);

  const themeRef = useRef<CursorTheme>(theme);
  themeRef.current = theme;

  // Listen for pointer capability / reduced-motion changes
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const fineMq = window.matchMedia('(pointer: fine)');
    const reducedMq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setIsFinePointer(fineMq.matches && !reducedMq.matches);
    sync();
    fineMq.addEventListener?.('change', sync);
    reducedMq.addEventListener?.('change', sync);
    return () => {
      fineMq.removeEventListener?.('change', sync);
      reducedMq.removeEventListener?.('change', sync);
    };
  }, []);

  // Persist user preferences
  useEffect(() => {
    try {
      window.localStorage.setItem(CURSOR_THEME_STORAGE_KEY, theme);
    } catch {
      // ignore storage errors
    }
  }, [theme]);

  useEffect(() => {
    try {
      window.localStorage.setItem(CURSOR_ENABLED_STORAGE_KEY, String(enabled));
    } catch {
      // ignore storage errors
    }
  }, [enabled]);

  // Close switcher popover on outside click or Escape
  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (menuContainerRef.current && !menuContainerRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [menuOpen]);

  // Main 60fps imperative animation loop + global pointer listeners
  useEffect(() => {
    const active = isFinePointer && enabled;
    const htmlEl = document.documentElement;

    if (!active) {
      htmlEl.classList.remove('playful-cursor-active');
      if (rootRef.current) {
        rootRef.current.dataset.cursorVisible = 'false';
      }
      return;
    }

    let rafId = 0;
    let visible = false;
    let mouseX = -200;
    let mouseY = -200;
    let prevMouseX = -200;
    let prevMouseY = -200;
    let smoothVx = 0;
    let smoothVy = 0;
    let flightAngle = 0;
    let role: CursorTargetRole = 'default';
    let isPressed = false;
    let pressBounce = 0;
    let lastMoveTime = performance.now();
    let lastTime = performance.now();
    let trailDistanceAcc = 0;
    let hueCycle = 12;
    let burstCount = 0;
    let haloRotation = 0;
    let blinkTimer = 2.8;
    let blinkCloseDuration = 0;

    let companion: CompanionState = {
      x: -200,
      y: -200,
      vx: 0,
      vy: 0,
      eyeX: 0,
      eyeY: 0,
      bobOffset: 0,
      scaleX: 1,
      scaleY: 1,
    };

    let particles: CursorParticle[] = [];
    let shockwaves: ShockwaveRing[] = [];
    let ribbon: RibbonPoint[] = [];

    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d') ?? null;

    const resizeCanvas = () => {
      if (!canvas) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = window.innerWidth;
      const h = window.innerHeight;
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      if (ctx) {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
    };
    resizeCanvas();

    const syncVisibility = (nextVisible: boolean) => {
      visible = nextVisible;
      if (nextVisible) {
        htmlEl.classList.add('playful-cursor-active');
      } else {
        htmlEl.classList.remove('playful-cursor-active');
      }
      if (rootRef.current) {
        rootRef.current.dataset.cursorVisible = nextVisible ? 'true' : 'false';
      }
      if (pointerWrapRef.current) {
        pointerWrapRef.current.style.opacity = nextVisible ? '1' : '0';
      }
      if (buddyWrapRef.current) {
        buddyWrapRef.current.style.opacity =
          nextVisible && themeRef.current === 'buddy' ? '1' : '0';
      }
      if (haloRef.current) {
        haloRef.current.style.opacity = nextVisible && role === 'pointer' ? '1' : '0';
      }
    };

    const syncRoleAttributes = (nextRole: CursorTargetRole) => {
      if (role === nextRole) return;
      role = nextRole;
      if (rootRef.current) {
        rootRef.current.dataset.cursorMode = nextRole;
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch') {
        syncVisibility(false);
        return;
      }

      const x = e.clientX;
      const y = e.clientY;
      const firstReveal = !visible;

      if (firstReveal) {
        prevMouseX = x;
        prevMouseY = y;
        companion = {
          ...companion,
          x: x + 24,
          y: y + 24,
          vx: 0,
          vy: 0,
        };
      }

      const dx = x - mouseX;
      const dy = y - mouseY;
      const dist = firstReveal ? 0 : Math.hypot(dx, dy);

      mouseX = x;
      mouseY = y;
      lastMoveTime = performance.now();

      const nextRole = resolveElementRole(e.target);
      syncRoleAttributes(nextRole);

      if (firstReveal) {
        syncVisibility(true);
      }

      // Spawn joyful sparkles & ribbon points along the movement path
      if (!firstReveal && dist > 1.5) {
        hueCycle = (hueCycle + dist * 0.45) % 360;
        const currentTheme = themeRef.current;

        if (currentTheme === 'ribbon' || currentTheme === 'rocket' || dist > 11) {
          ribbon = stepRibbon(ribbon, 0.001, {
            x: x + (currentTheme === 'rocket' ? 4 : 2),
            y: y + (currentTheme === 'rocket' ? 4 : 2),
            hue: hueCycle,
            maxAge: currentTheme === 'ribbon' ? 0.36 : 0.22,
          });
        }

        trailDistanceAcc += dist;
        const spawnEveryPx =
          currentTheme === 'ribbon' ? 24 : currentTheme === 'rocket' ? 22 : 34;

        if (trailDistanceAcc >= spawnEveryPx && particles.length < MAX_PARTICLES) {
          trailDistanceAcc = 0;
          particles.push(createTrailParticle(x, y, dx * 0.45, dy * 0.45, currentTheme));
        }
      }
    };

    const onPointerDown = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      isPressed = true;
      pressBounce = 1;
      mouseX = e.clientX;
      mouseY = e.clientY;
      lastMoveTime = performance.now();
      if (!visible) {
        prevMouseX = mouseX;
        prevMouseY = mouseY;
        companion.x = mouseX + 24;
        companion.y = mouseY + 24;
        syncVisibility(true);
      }

      // Trigger joyful 2D/3D confetti & star shockwave burst!
      const currentTheme = themeRef.current;
      const burst = createClickBurstParticles(mouseX, mouseY, currentTheme, 14);
      particles = particles.concat(burst.particles).slice(-MAX_PARTICLES);
      shockwaves = shockwaves.concat(burst.shockwaves).slice(-MAX_SHOCKWAVES);

      // Give the 3D companion a happy hop impulse on click
      companion.vy -= 210;
      companion.vx += (Math.random() - 0.5) * 90;

      burstCount += 1;
      if (rootRef.current) {
        rootRef.current.dataset.burstCount = String(burstCount);
      }
    };

    const onPointerUp = () => {
      isPressed = false;
    };

    const onMouseLeave = () => {
      syncVisibility(false);
    };

    const onWindowBlur = () => {
      isPressed = false;
      syncVisibility(false);
    };

    const animate = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;
      const timeSec = now / 1000;
      const idleSec = (now - lastMoveTime) / 1000;
      const currentTheme = themeRef.current;

      // Instant frame delta smoothed for 3D tilt/banking
      const instVx = (mouseX - prevMouseX) / (dt * 60);
      const instVy = (mouseY - prevMouseY) / (dt * 60);
      prevMouseX = mouseX;
      prevMouseY = mouseY;

      const velBlend = 1 - Math.exp(-15 * dt);
      smoothVx += (instVx - smoothVx) * velBlend;
      smoothVy += (instVy - smoothVy) * velBlend;

      const kin = computePointerKinematics(smoothVx, smoothVy, flightAngle, dt);
      flightAngle = kin.flightAngle;

      // Decay press spring bounce
      if (pressBounce > 0.001) {
        pressBounce = Math.max(0, pressBounce - dt * 5.2);
      }

      // Natural blinking timer for the 3D Buddy companion
      blinkTimer -= dt;
      if (blinkTimer <= 0) {
        blinkCloseDuration = 0.13;
        blinkTimer = 2.6 + Math.random() * 2.4;
      }
      if (blinkCloseDuration > 0) {
        blinkCloseDuration = Math.max(0, blinkCloseDuration - dt);
      }

      // Step spring companion
      if (visible) {
        companion = stepCompanion(companion, mouseX, mouseY, role, idleSec, timeSec, dt);
      }

      // Step particles, shockwaves, ribbon
      particles = stepParticles(particles, dt);
      shockwaves = stepShockwaves(shockwaves, dt);
      ribbon = stepRibbon(ribbon, dt);

      // Render 2D Canvas effects
      if (ctx && canvas) {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        if (ribbon.length > 1) {
          drawRibbonTrail(ctx, ribbon, currentTheme);
        }
        if (shockwaves.length > 0) {
          drawShockwaves(ctx, shockwaves);
        }
        for (let i = 0; i < particles.length; i++) {
          drawParticle(ctx, particles[i]);
        }
      }

      // Update compositor-only DOM transforms (zero layout thrash)
      if (visible && pointerWrapRef.current && pointer3DRef.current) {
        const isText = role === 'text';
        const isPointer = role === 'pointer';

        const pressScale = isPressed ? 0.84 : 1 + Math.sin(pressBounce * Math.PI) * 0.14;
        const hoverScale = isPointer ? 1.12 : 1;
        const totalScale = pressScale * hoverScale;

        pointerWrapRef.current.style.transform = `translate3d(${mouseX}px, ${mouseY}px, 0)`;

        if (isText) {
          pointer3DRef.current.style.opacity = '0';
          if (caretRef.current) {
            caretRef.current.style.opacity = '1';
            caretRef.current.style.transform = `translate3d(-50%, -50%, 0) scale(${isPressed ? 0.88 : 1})`;
          }
        } else {
          pointer3DRef.current.style.opacity = '1';
          if (caretRef.current) {
            caretRef.current.style.opacity = '0';
          }
          if (currentTheme === 'rocket') {
            pointer3DRef.current.style.transform = `perspective(260px) rotateX(${(kin.tiltX * 0.65).toFixed(1)}deg) rotateY(${(kin.tiltY * 0.65).toFixed(1)}deg) rotateZ(${flightAngle.toFixed(1)}deg) scale(${totalScale.toFixed(3)})`;
            if (flameRef.current) {
              const flameScale = 0.72 + Math.min(0.85, kin.speed * 0.045) + Math.sin(timeSec * 38) * 0.14;
              flameRef.current.style.transform = `scale(${flameScale.toFixed(2)})`;
            }
          } else {
            const idleTilt = idleSec > 1.2 ? Math.sin(timeSec * 2.8) * 3.5 : 0;
            pointer3DRef.current.style.transform = `perspective(260px) rotateX(${kin.tiltX.toFixed(1)}deg) rotateY(${kin.tiltY.toFixed(1)}deg) rotateZ(${(kin.bankZ + idleTilt).toFixed(1)}deg) scale(${totalScale.toFixed(3)})`;
          }
        }

        // Magnetic spinning halo on interactive hover
        if (haloRef.current) {
          haloRotation = (haloRotation + dt * (isPointer ? 115 : 40)) % 360;
          const haloVisible = isPointer && !isText;
          haloRef.current.style.opacity = haloVisible ? '1' : '0';
          const haloScale = haloVisible ? (isPressed ? 0.78 : 1.05) : 0.45;
          haloRef.current.style.transform = `translate3d(${mouseX}px, ${mouseY}px, 0) translate3d(-50%, -50%, 0) rotate(${haloRotation.toFixed(1)}deg) scale(${haloScale.toFixed(3)})`;
        }

        // Bouncy 3D smiling companion orb (visible in 'buddy' theme)
        if (buddyWrapRef.current && buddyBodyRef.current) {
          const showBuddy = currentTheme === 'buddy';
          buddyWrapRef.current.style.opacity = showBuddy ? '1' : '0';
          if (showBuddy) {
            const bx = companion.x;
            const by = companion.y + companion.bobOffset;
            buddyWrapRef.current.style.transform = `translate3d(${bx.toFixed(1)}px, ${by.toFixed(1)}px, 0) translate3d(-50%, -50%, 0)`;

            const cTilt = Math.max(-18, Math.min(18, companion.vx * 0.032));
            const happyPop = isPressed ? 1.18 : isPointer ? 1.1 : 1;
            buddyBodyRef.current.style.transform = `rotate(${cTilt.toFixed(1)}deg) scale(${(companion.scaleX * happyPop).toFixed(3)}, ${(companion.scaleY * happyPop).toFixed(3)})`;

            const showHappy = isPointer || isPressed || pressBounce > 0.25;
            if (happyEyesRef.current && openEyesRef.current) {
              happyEyesRef.current.style.opacity = showHappy ? '1' : '0';
              openEyesRef.current.style.opacity = showHappy ? '0' : '1';
              if (!showHappy) {
                const blinkScaleY = blinkCloseDuration > 0 ? 0.12 : 1;
                openEyesRef.current.style.transform = `scaleY(${blinkScaleY})`;
              }
            }
            if (pupilsRef.current) {
              pupilsRef.current.style.transform = `translate3d(${companion.eyeX.toFixed(2)}px, ${companion.eyeY.toFixed(2)}px, 0)`;
            }
          }
        }
      }

      rafId = window.requestAnimationFrame(animate);
    };

    window.addEventListener('resize', resizeCanvas);
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointerdown', onPointerDown, { passive: true });
    window.addEventListener('pointerup', onPointerUp, { passive: true });
    document.addEventListener('mouseleave', onMouseLeave);
    window.addEventListener('blur', onWindowBlur);

    rafId = window.requestAnimationFrame(animate);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resizeCanvas);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointerup', onPointerUp);
      document.removeEventListener('mouseleave', onMouseLeave);
      window.removeEventListener('blur', onWindowBlur);
      htmlEl.classList.remove('playful-cursor-active');
    };
  }, [isFinePointer, enabled]);

  if (!isFinePointer) {
    return null;
  }

  return (
    <>
      {/* Full-viewport 2D/3D particle, ribbon & click-burst overlay (zero pointer interception) */}
      <div
        ref={rootRef}
        data-testid="playful-cursor-root"
        data-cursor-theme={theme}
        data-cursor-enabled={enabled ? 'true' : 'false'}
        data-cursor-visible="false"
        data-cursor-mode="default"
        data-burst-count="0"
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-[9998] overflow-hidden no-print"
      >
        {enabled && (
          <>
            <canvas
              ref={canvasRef}
              className="pointer-events-none fixed inset-0 block h-full w-full"
            />

            {/* Magnetic Interactive Hover Halo */}
            <div
              ref={haloRef}
              className="pointer-events-none fixed top-0 left-0 h-11 w-11 opacity-0 transition-opacity duration-150 will-change-transform"
              style={{ transform: 'translate3d(-200px, -200px, 0)' }}
            >
              <svg viewBox="0 0 48 48" className="h-full w-full overflow-visible">
                <defs>
                  <linearGradient id="cursorHaloGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#FF5A36" />
                    <stop offset="50%" stopColor="#EC4899" />
                    <stop offset="100%" stopColor="#6366F1" />
                  </linearGradient>
                </defs>
                <circle
                  cx="24"
                  cy="24"
                  r="19"
                  fill="none"
                  stroke="url(#cursorHaloGrad)"
                  strokeWidth="2.4"
                  strokeDasharray="8 6"
                  strokeLinecap="round"
                />
                <circle cx="24" cy="4" r="2.8" fill="#F59E0B" />
                <circle cx="44" cy="24" r="2.4" fill="#10B981" />
              </svg>
            </div>

            {/* Bouncy 3D Smiling Companion Orb (Buddy Mode) */}
            <div
              ref={buddyWrapRef}
              className="pointer-events-none fixed top-0 left-0 opacity-0 transition-opacity duration-150 will-change-transform"
              style={{ transform: 'translate3d(-200px, -200px, 0)' }}
            >
              <div ref={buddyBodyRef} className="relative h-7 w-7 will-change-transform">
                <svg
                  viewBox="0 0 36 36"
                  className="h-full w-full overflow-visible drop-shadow-[0_6px_10px_rgba(99,102,241,0.32)]"
                >
                  <defs>
                    <radialGradient id="buddySphereGrad" cx="34%" cy="28%" r="72%">
                      <stop offset="0%" stopColor="#FFF7CC" />
                      <stop offset="32%" stopColor="#FBBF24" />
                      <stop offset="76%" stopColor="#FF5A36" />
                      <stop offset="100%" stopColor="#DB2777" />
                    </radialGradient>
                  </defs>
                  {/* Little 3D sparkle crown */}
                  <path
                    d="M18 0.5 L19.8 4.4 L23.5 5.4 L19.8 6.4 L18 10.2 L16.2 6.4 L12.5 5.4 L16.2 4.4 Z"
                    fill="#6366F1"
                    stroke="#FFFFFF"
                    strokeWidth="0.9"
                  />
                  {/* Glossy 3D orb body */}
                  <circle
                    cx="18"
                    cy="20"
                    r="12.5"
                    fill="url(#buddySphereGrad)"
                    stroke="#FFFFFF"
                    strokeWidth="2"
                  />
                  {/* Soft specular crescent */}
                  <ellipse
                    cx="13.5"
                    cy="13.5"
                    rx="4.2"
                    ry="2.2"
                    transform="rotate(-26 13.5 13.5)"
                    fill="rgba(255,255,255,0.65)"
                  />
                  {/* Rosy cheeks */}
                  <ellipse cx="11.2" cy="23" rx="2.1" ry="1.3" fill="rgba(255,255,255,0.45)" />
                  <ellipse cx="24.8" cy="23" rx="2.1" ry="1.3" fill="rgba(255,255,255,0.45)" />

                  {/* Open expressive tracking eyes */}
                  <g
                    ref={openEyesRef}
                    style={{ transformOrigin: '18px 19.5px', transition: 'transform 70ms ease' }}
                  >
                    <circle cx="13.8" cy="19.5" r="2.7" fill="#FFFFFF" />
                    <circle cx="22.2" cy="19.5" r="2.7" fill="#FFFFFF" />
                    <g ref={pupilsRef}>
                      <circle cx="13.8" cy="19.5" r="1.45" fill="#172033" />
                      <circle cx="22.2" cy="19.5" r="1.45" fill="#172033" />
                      <circle cx="14.4" cy="18.9" r="0.55" fill="#FFFFFF" />
                      <circle cx="22.8" cy="18.9" r="0.55" fill="#FFFFFF" />
                    </g>
                  </g>

                  {/* Joyful ^ ^ smiling eyes on hover/click */}
                  <g ref={happyEyesRef} style={{ opacity: 0, transition: 'opacity 100ms ease' }}>
                    <path
                      d="M11.3 20.2 Q13.8 16.8 16.3 20.2"
                      fill="none"
                      stroke="#172033"
                      strokeWidth="2"
                      strokeLinecap="round"
                    />
                    <path
                      d="M19.7 20.2 Q22.2 16.8 24.7 20.2"
                      fill="none"
                      stroke="#172033"
                      strokeWidth="2"
                      strokeLinecap="round"
                    />
                  </g>

                  {/* Tiny cheerful smile */}
                  <path
                    d="M15.4 24.1 Q18 26.5 20.6 24.1"
                    fill="none"
                    stroke="#172033"
                    strokeWidth="1.6"
                    strokeLinecap="round"
                  />
                </svg>
              </div>
            </div>

            {/* Primary 3D Sculpted Pointer — exact tip hotspot at (0,0) */}
            <div
              ref={pointerWrapRef}
              className="pointer-events-none fixed top-0 left-0 opacity-0 transition-opacity duration-120 will-change-transform"
              style={{ transform: 'translate3d(-200px, -200px, 0)' }}
            >
              {/* Sleek Glowing 3D I-Beam Caret when hovering text inputs */}
              <div
                ref={caretRef}
                className="pointer-events-none absolute top-0 left-0 opacity-0 transition-opacity duration-100 will-change-transform"
              >
                <svg
                  width="18"
                  height="28"
                  viewBox="0 0 18 28"
                  className="drop-shadow-[0_3px_8px_rgba(99,102,241,0.45)]"
                >
                  <defs>
                    <linearGradient id="caretGrad" x1="0%" y1="0%" x2="0%" y2="100%">
                      <stop offset="0%" stopColor="#FF5A36" />
                      <stop offset="50%" stopColor="#6366F1" />
                      <stop offset="100%" stopColor="#10B981" />
                    </linearGradient>
                  </defs>
                  <path
                    d="M4 3 H14 M9 3 V25 M4 25 H14"
                    fill="none"
                    stroke="#FFFFFF"
                    strokeWidth="5"
                    strokeLinecap="round"
                  />
                  <path
                    d="M4.5 3 H13.5 M9 3 V25 M4.5 25 H13.5"
                    fill="none"
                    stroke="url(#caretGrad)"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                  />
                </svg>
              </div>

              {/* 3D Perspective Pointer Body */}
              <div
                ref={pointer3DRef}
                className="pointer-events-none origin-top-left will-change-transform"
                style={{ transformStyle: 'preserve-3d' }}
              >
                {theme === 'buddy' && (
                  <svg
                    width="34"
                    height="36"
                    viewBox="0 0 34 36"
                    className="-ml-[2px] -mt-[2px] overflow-visible drop-shadow-[0_8px_14px_rgba(36,59,100,0.28)]"
                  >
                    <defs>
                      <linearGradient id="buddyArrowFace" x1="0%" y1="0%" x2="100%" y2="100%">
                        <stop offset="0%" stopColor="#FF6B47" />
                        <stop offset="48%" stopColor="#EC4899" />
                        <stop offset="100%" stopColor="#6366F1" />
                      </linearGradient>
                      <linearGradient id="buddyArrowDepth" x1="0%" y1="0%" x2="100%" y2="100%">
                        <stop offset="0%" stopColor="#B8321A" />
                        <stop offset="100%" stopColor="#3730A3" />
                      </linearGradient>
                    </defs>
                    {/* 3D Extruded Depth Layer */}
                    <path
                      d="M4.5 4.8 L27.8 18.6 L18.2 21.4 L13.8 31.2 Z"
                      fill="url(#buddyArrowDepth)"
                      stroke="#FFFFFF"
                      strokeWidth="1.6"
                      strokeLinejoin="round"
                    />
                    {/* Glossy Sculpted Front Bevel */}
                    <path
                      d="M2.5 2.5 L25.5 16.2 L16.2 19 L11.8 28.8 Z"
                      fill="url(#buddyArrowFace)"
                      stroke="#FFFFFF"
                      strokeWidth="2.2"
                      strokeLinejoin="round"
                    />
                    {/* 3D Specular Ridge Highlight */}
                    <path
                      d="M5.2 5.7 L17.6 14.5 L12.4 16.4 Z"
                      fill="rgba(255,255,255,0.42)"
                    />
                  </svg>
                )}

                {theme === 'ribbon' && (
                  <svg
                    width="38"
                    height="38"
                    viewBox="0 0 38 38"
                    className="-ml-[10px] -mt-[10px] overflow-visible drop-shadow-[0_8px_16px_rgba(99,102,241,0.34)]"
                  >
                    <defs>
                      <linearGradient id="wandStarGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                        <stop offset="0%" stopColor="#FEF08A" />
                        <stop offset="45%" stopColor="#F59E0B" />
                        <stop offset="100%" stopColor="#FF5A36" />
                      </linearGradient>
                      <linearGradient id="wandShaftGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                        <stop offset="0%" stopColor="#6366F1" />
                        <stop offset="50%" stopColor="#EC4899" />
                        <stop offset="100%" stopColor="#10B981" />
                      </linearGradient>
                    </defs>
                    {/* Wand Handle */}
                    <path
                      d="M14 14 L32 32"
                      stroke="#FFFFFF"
                      strokeWidth="6.5"
                      strokeLinecap="round"
                    />
                    <path
                      d="M14 14 L32 32"
                      stroke="url(#wandShaftGrad)"
                      strokeWidth="3.8"
                      strokeLinecap="round"
                    />
                    {/* 3D Extruded Star Shadow */}
                    <path
                      d="M12.2 3.2 L14.8 9.2 L21.2 9.8 L16.2 14 L17.8 20.4 L12.2 17 L6.6 20.4 L8.2 14 L3.2 9.8 L9.6 9.2 Z"
                      fill="#C2410C"
                      transform="translate(1.2, 1.5)"
                    />
                    {/* Glossy 3D Star Tip */}
                    <path
                      d="M11 2 L13.8 8.2 L20.4 8.9 L15.3 13.3 L16.9 19.8 L11 16.3 L5.1 19.8 L6.7 13.3 L1.6 8.9 L8.2 8.2 Z"
                      fill="url(#wandStarGrad)"
                      stroke="#FFFFFF"
                      strokeWidth="1.8"
                      strokeLinejoin="round"
                    />
                    {/* Crystal Sparkle Core */}
                    <circle cx="11" cy="10.8" r="2.2" fill="#FFFFFF" opacity="0.85" />
                  </svg>
                )}

                {theme === 'rocket' && (
                  <svg
                    width="38"
                    height="38"
                    viewBox="0 0 38 38"
                    className="-ml-[4px] -mt-[4px] overflow-visible drop-shadow-[0_8px_16px_rgba(255,90,54,0.34)]"
                  >
                    <defs>
                      <linearGradient id="rocketLeftWing" x1="0%" y1="0%" x2="100%" y2="100%">
                        <stop offset="0%" stopColor="#FFFFFF" />
                        <stop offset="100%" stopColor="#E0E7FF" />
                      </linearGradient>
                      <linearGradient id="rocketRightWing" x1="0%" y1="0%" x2="100%" y2="100%">
                        <stop offset="0%" stopColor="#FF7A59" />
                        <stop offset="100%" stopColor="#FF5A36" />
                      </linearGradient>
                      <linearGradient id="rocketFlame" x1="0%" y1="0%" x2="100%" y2="100%">
                        <stop offset="0%" stopColor="#FEF08A" />
                        <stop offset="55%" stopColor="#F97316" />
                        <stop offset="100%" stopColor="#EC4899" />
                      </linearGradient>
                    </defs>
                    {/* Animated Jet Flame */}
                    <path
                      ref={flameRef}
                      d="M21 21 L32 26 L26 32 Z"
                      fill="url(#rocketFlame)"
                      style={{ transformOrigin: '21px 21px' }}
                    />
                    {/* 3D Paper Rocket Under-Fold */}
                    <path
                      d="M4 4 L29 14 L18 19 L14 29 Z"
                      fill="#4338CA"
                      stroke="#FFFFFF"
                      strokeWidth="1.8"
                      strokeLinejoin="round"
                    />
                    {/* Upper Crisp White Wing */}
                    <path
                      d="M4 4 L29 14 L16 17 Z"
                      fill="url(#rocketLeftWing)"
                      stroke="#FFFFFF"
                      strokeWidth="1.4"
                      strokeLinejoin="round"
                    />
                    {/* Vibrant Coral Wing */}
                    <path
                      d="M4 4 L16 17 L14 29 Z"
                      fill="url(#rocketRightWing)"
                      stroke="#FFFFFF"
                      strokeWidth="1.4"
                      strokeLinejoin="round"
                    />
                    {/* Cockpit Accent Dot */}
                    <circle cx="13.5" cy="13.5" r="2.1" fill="#38BDF8" stroke="#FFFFFF" strokeWidth="1" />
                  </svg>
                )}
              </div>
            </div>
          </>
        )}
      </div>

      {/* Discreet Desktop Cursor Style Switcher (Bottom-Right, hidden on mobile & print) */}
      <div
        ref={menuContainerRef}
        className="fixed right-5 bottom-5 z-[9990] hidden md:block no-print"
      >
        {menuOpen && (
          <div
            role="dialog"
            aria-label="Playful cursor styles"
            className="mb-2.5 w-64 rounded-2xl border border-[#172033]/10 bg-white/95 p-3 shadow-[0_20px_48px_-14px_rgba(23,32,51,0.28)] backdrop-blur-md"
          >
            <div className="mb-2.5 flex items-center justify-between px-1">
              <span className="text-[12.5px] font-bold text-[#172033]">
                Playful Cursor
              </span>
              <button
                type="button"
                onClick={() => setMenuOpen(false)}
                aria-label="Close cursor menu"
                className="flex h-6 w-6 items-center justify-center rounded-lg text-[#64748B] transition-colors hover:bg-[#F1F5F9] hover:text-[#172033]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="space-y-1.5">
              {THEME_OPTIONS.map((opt) => {
                const Icon = opt.Icon;
                const active = enabled && theme === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setTheme(opt.id);
                      setEnabled(true);
                    }}
                    className={`flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition-all ${
                      active
                        ? 'bg-[#EEF2FF] ring-1 ring-[#6366F1]/40'
                        : 'hover:bg-[#F8FAFC]'
                    }`}
                  >
                    <span
                      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br ${opt.swatch} text-white shadow-sm`}
                    >
                      <Icon className="h-4 w-4" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[12.5px] font-semibold text-[#172033]">
                        {opt.label}
                      </span>
                      <span className="block truncate text-[11px] text-[#64748B]">
                        {opt.subtitle}
                      </span>
                    </span>
                  </button>
                );
              })}

              <div className="my-1.5 border-t border-[#E7EBF2]" />

              <button
                type="button"
                onClick={() => setEnabled((prev) => !prev)}
                className={`flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-[12px] font-semibold transition-colors ${
                  enabled
                    ? 'text-[#334155] hover:bg-[#F8FAFC] hover:text-[#172033]'
                    : 'bg-[#F1F5F9] text-[#172033]'
                }`}
              >
                <span className="inline-flex items-center gap-2">
                  <MousePointer2 className="h-3.5 w-3.5" />
                  <span>Animated Cursor</span>
                </span>
                <span
                  className={`text-[11px] font-bold ${
                    enabled ? 'text-[#059669]' : 'text-[#64748B]'
                  }`}
                >
                  {enabled ? 'Active' : 'Standard'}
                </span>
              </button>
            </div>
          </div>
        )}

        <button
          type="button"
          onClick={() => setMenuOpen((o) => !o)}
          aria-label="Customize playful cursor"
          aria-expanded={menuOpen}
          title="Playful Cursor Styles"
          className="group flex h-11 w-11 items-center justify-center rounded-full border border-white/80 bg-gradient-to-br from-[#FF5A36] via-[#EC4899] to-[#6366F1] text-white shadow-[0_10px_24px_-6px_rgba(99,102,241,0.52)] transition-transform duration-150 hover:scale-108 active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6366F1]"
        >
          {theme === 'rocket' && enabled ? (
            <Rocket className="h-4.5 w-4.5 transition-transform duration-150 group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
          ) : theme === 'ribbon' && enabled ? (
            <Wand2 className="h-4.5 w-4.5 transition-transform duration-150 group-hover:rotate-12" />
          ) : enabled ? (
            <Sparkles className="h-4.5 w-4.5 transition-transform duration-150 group-hover:rotate-12" />
          ) : (
            <MousePointer2 className="h-4.5 w-4.5 opacity-90" />
          )}
        </button>
      </div>
    </>
  );
}
