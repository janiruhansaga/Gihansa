/**
 * Lightweight Device-Aware Canvas Particle Engines
 * - Global ambient rose & champagne glowing particles + button heart bursts
 * - Scene 02: Glowing particles gently coalescing into a luminous heart
 * - Scene 05: Delicate floating rose petals
 * - Scene 06: Gold fireworks, rose-pink trails, heart-shaped bursts & subtle confetti
 */
window.ParticleSystem = (() => {
  const reducedMotion = () =>
    window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const isLowPowerDevice = () =>
    window.innerWidth < 640 || (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4);

  function fitCanvas(canvas) {
    const dpr = Math.min(window.devicePixelRatio || 1, isLowPowerDevice() ? 1.5 : 2);
    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;
    const pw = Math.max(1, Math.floor(w * dpr));
    const ph = Math.max(1, Math.floor(h * dpr));
    if (canvas.width !== pw || canvas.height !== ph) {
      canvas.width = pw;
      canvas.height = ph;
    }
    return { w: pw, h: ph, dpr };
  }

  function drawMiniHeart(ctx, x, y, size, color, alpha) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(size / 14, size / 14);
    ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, 4);
    ctx.bezierCurveTo(-7, -2, -12, -9, -6, -13);
    ctx.bezierCurveTo(-2, -16, 0, -11, 0, -9);
    ctx.bezierCurveTo(0, -11, 2, -16, 6, -13);
    ctx.bezierCurveTo(12, -9, 7, -2, 0, 4);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  /* ------------------------------------------------------------------------
     1. Global Ambient Glowing Particles + Click Heart Burst
     ------------------------------------------------------------------------ */
  class AmbientParticles {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.raf = null;
      this.bursts = [];
      const count = reducedMotion() ? 14 : (isLowPowerDevice() ? 26 : 44);

      this.motes = Array.from({ length: count }, (_, i) => ({
        x: Math.random(),
        y: Math.random(),
        r: 1.2 + Math.random() * 2.2,
        vx: (Math.random() - 0.5) * 0.00018,
        vy: -0.00008 - Math.random() * 0.00018,
        phase: Math.random() * Math.PI * 2,
        isGold: i % 3 === 0,
      }));
    }

    start() {
      if (this.raf) return;
      const tick = () => {
        const { w, h, dpr } = fitCanvas(this.canvas);
        const ctx = this.ctx;
        ctx.clearRect(0, 0, w, h);

        const move = !reducedMotion();
        for (const m of this.motes) {
          if (move) {
            m.phase += 0.018;
            m.x += m.vx + Math.sin(m.phase * 0.7) * 0.00008;
            m.y += m.vy;
            if (m.y < -0.03) { m.y = 1.03; m.x = Math.random(); }
            if (m.x < -0.03) m.x = 1.03;
            if (m.x > 1.03) m.x = -0.03;
          }
          const alpha = 0.14 + 0.34 * (0.5 + 0.5 * Math.sin(m.phase));
          const px = m.x * w;
          const py = m.y * h;
          const rad = m.r * dpr * 3.0;
          const grad = ctx.createRadialGradient(px, py, 0, px, py, rad);
          if (m.isGold) {
            grad.addColorStop(0, `rgba(217, 185, 120, ${alpha})`);
            grad.addColorStop(1, 'rgba(217, 185, 120, 0)');
          } else {
            grad.addColorStop(0, `rgba(232, 160, 184, ${alpha})`);
            grad.addColorStop(1, 'rgba(232, 160, 184, 0)');
          }
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(px, py, rad, 0, Math.PI * 2);
          ctx.fill();
        }

        // Click heart particle bursts
        for (let i = this.bursts.length - 1; i >= 0; i--) {
          const b = this.bursts[i];
          b.x += b.vx * dpr;
          b.y += b.vy * dpr;
          b.vy += 0.025 * dpr;
          b.life -= b.decay;
          if (b.life <= 0) {
            this.bursts.splice(i, 1);
            continue;
          }
          drawMiniHeart(ctx, b.x, b.y, b.size * dpr, b.color, b.life);
        }

        this.raf = requestAnimationFrame(tick);
      };
      this.raf = requestAnimationFrame(tick);
    }

    burstHearts(clientX, clientY) {
      if (reducedMotion()) return;
      const dpr = Math.min(window.devicePixelRatio || 1, isLowPowerDevice() ? 1.5 : 2);
      const count = isLowPowerDevice() ? 14 : 22;
      for (let i = 0; i < count; i++) {
        const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.4;
        const speed = 1.2 + Math.random() * 2.8;
        this.bursts.push({
          x: clientX * dpr,
          y: clientY * dpr,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 1.4,
          size: 7 + Math.random() * 7,
          color: i % 3 === 0 ? '#D9B978' : '#E8A0B8',
          life: 1,
          decay: 0.015 + Math.random() * 0.012,
        });
      }
    }

    stop() {
      if (this.raf) {
        cancelAnimationFrame(this.raf);
        this.raf = null;
      }
    }
  }

  /* ------------------------------------------------------------------------
     2. Scene 02 — Glowing Particles Slowly Forming a Heart
     ------------------------------------------------------------------------ */
  class HeartFormation {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.raf = null;
      this.particles = [];
      this.ambient = [];
      this.startTime = 0;
    }

    _buildTargets(w, h, dpr) {
      const count = isLowPowerDevice() ? 115 : 190;
      const scale = Math.min(w, h) * 0.0118;
      const cx = w * 0.5;
      const cy = h * 0.36;

      this.particles = [];
      for (let i = 0; i < count; i++) {
        const t = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.06;
        // Classic smooth parametric heart curve
        const hx = 16 * Math.pow(Math.sin(t), 3);
        const hy = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t));
        // Slight radial thickness so heart glows richly
        const spread = 0.88 + Math.random() * 0.22;
        const tx = cx + hx * scale * spread;
        const ty = cy + hy * scale * spread;

        // Start scattered softly around the viewport
        const angle = Math.random() * Math.PI * 2;
        const dist = Math.max(w, h) * (0.28 + Math.random() * 0.35);
        this.particles.push({
          x: reducedMotion() ? tx : cx + Math.cos(angle) * dist,
          y: reducedMotion() ? ty : cy + Math.sin(angle) * dist,
          tx,
          ty,
          r: (1.5 + Math.random() * 2.1) * dpr,
          ease: 0.018 + Math.random() * 0.02,
          phase: Math.random() * Math.PI * 2,
          isGold: i % 4 === 0,
        });
      }

      const floatCount = isLowPowerDevice() ? 18 : 32;
      this.ambient = Array.from({ length: floatCount }, () => ({
        x: Math.random() * w,
        y: Math.random() * h,
        vy: -(0.22 + Math.random() * 0.45) * dpr,
        r: (1.2 + Math.random() * 1.8) * dpr,
        phase: Math.random() * Math.PI * 2,
      }));
    }

    start() {
      this.stop();
      const { w, h, dpr } = fitCanvas(this.canvas);
      this._buildTargets(w, h, dpr);
      this.startTime = performance.now();

      const tick = (now) => {
        const dims = fitCanvas(this.canvas);
        const ctx = this.ctx;
        ctx.clearRect(0, 0, dims.w, dims.h);

        const elapsed = (now - this.startTime) / 1000;
        const pulse = reducedMotion() ? 1 : 1 + Math.sin(elapsed * 2.1) * 0.022;
        const cx = dims.w * 0.5;
        const cy = dims.h * 0.36;

        // Soft rose ambient particles drifting upward
        for (const a of this.ambient) {
          if (!reducedMotion()) {
            a.y += a.vy;
            a.phase += 0.025;
            if (a.y < -10) { a.y = dims.h + 10; a.x = Math.random() * dims.w; }
          }
          const alpha = 0.16 + 0.25 * (0.5 + 0.5 * Math.sin(a.phase));
          ctx.fillStyle = `rgba(232, 160, 184, ${alpha})`;
          ctx.beginPath();
          ctx.arc(a.x, a.y, a.r, 0, Math.PI * 2);
          ctx.fill();
        }

        // Heart formation particles
        for (const p of this.particles) {
          const targetX = cx + (p.tx - cx) * pulse;
          const targetY = cy + (p.ty - cy) * pulse;
          if (!reducedMotion()) {
            p.x += (targetX - p.x) * p.ease;
            p.y += (targetY - p.y) * p.ease;
            p.phase += 0.04;
          } else {
            p.x = targetX;
            p.y = targetY;
          }
          const twinkle = 0.52 + 0.45 * (0.5 + 0.5 * Math.sin(p.phase));
          const glow = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r * 3.4);
          if (p.isGold) {
            glow.addColorStop(0, `rgba(249, 232, 196, ${twinkle})`);
            glow.addColorStop(0.45, `rgba(217, 185, 120, ${twinkle * 0.55})`);
            glow.addColorStop(1, 'rgba(217, 185, 120, 0)');
          } else {
            glow.addColorStop(0, `rgba(255, 224, 236, ${twinkle})`);
            glow.addColorStop(0.45, `rgba(232, 160, 184, ${twinkle * 0.6})`);
            glow.addColorStop(1, 'rgba(232, 160, 184, 0)');
          }
          ctx.fillStyle = glow;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.r * 3.4, 0, Math.PI * 2);
          ctx.fill();
        }

        this.raf = requestAnimationFrame(tick);
      };

      this.raf = requestAnimationFrame(tick);
    }

    stop() {
      if (this.raf) {
        cancelAnimationFrame(this.raf);
        this.raf = null;
      }
      this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    }
  }

  /* ------------------------------------------------------------------------
     3. Scene 05 — Subtle Floating Rose Petals
     ------------------------------------------------------------------------ */
  class RosePetals {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.raf = null;
      this.petals = [];
    }

    start() {
      this.stop();
      if (reducedMotion()) return;
      const { w, h, dpr } = fitCanvas(this.canvas);
      const count = isLowPowerDevice() ? 14 : 24;

      this.petals = Array.from({ length: count }, () => ({
        x: Math.random() * w,
        y: Math.random() * h,
        size: (7 + Math.random() * 7) * dpr,
        vx: (Math.random() - 0.5) * 0.45 * dpr,
        vy: (0.45 + Math.random() * 0.65) * dpr,
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 0.018,
        sway: Math.random() * Math.PI * 2,
        alpha: 0.24 + Math.random() * 0.34,
        hue: Math.random() > 0.35 ? 'rgba(232, 160, 184,' : 'rgba(146, 48, 84,',
      }));

      const tick = () => {
        const dims = fitCanvas(this.canvas);
        const ctx = this.ctx;
        ctx.clearRect(0, 0, dims.w, dims.h);

        for (const p of this.petals) {
          p.sway += 0.018;
          p.x += p.vx + Math.sin(p.sway) * 0.45;
          p.y += p.vy;
          p.rot += p.vrot;

          if (p.y > dims.h + 25) {
            p.y = -20;
            p.x = Math.random() * dims.w;
          }
          if (p.x < -30) p.x = dims.w + 25;
          if (p.x > dims.w + 30) p.x = -25;

          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          ctx.fillStyle = `${p.hue} ${p.alpha})`;
          ctx.beginPath();
          ctx.moveTo(0, -p.size * 0.65);
          ctx.bezierCurveTo(p.size * 0.8, -p.size * 0.35, p.size * 0.7, p.size * 0.55, 0, p.size * 0.7);
          ctx.bezierCurveTo(-p.size * 0.7, p.size * 0.55, -p.size * 0.8, -p.size * 0.35, 0, -p.size * 0.65);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }

        this.raf = requestAnimationFrame(tick);
      };
      this.raf = requestAnimationFrame(tick);
    }

    stop() {
      if (this.raf) {
        cancelAnimationFrame(this.raf);
        this.raf = null;
      }
      this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    }
  }

  /* ------------------------------------------------------------------------
     4. Scene 06 — Lightweight Gold, Rose & Heart Fireworks + Subtle Confetti
     ------------------------------------------------------------------------ */
  class FireworksShow {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.raf = null;
      this.sparks = [];
      this.confetti = [];
      this.lastAutoLaunch = 0;
      this.burstIndex = 0;
    }

    launchAt(clientX, clientY, forceHeart = false) {
      const { w, h, dpr } = fitCanvas(this.canvas);
      const x = clientX !== undefined ? clientX * dpr : w * (0.16 + Math.random() * 0.68);
      const y = clientY !== undefined ? clientY * dpr : h * (0.14 + Math.random() * 0.42);
      const isHeart = forceHeart || this.burstIndex % 3 === 1;
      this.burstIndex += 1;

      const palette = ['#D9B978', '#F2D9A0', '#E8A0B8', '#F9F3F6', '#D47B9A'];

      if (isHeart) {
        // Mathematical heart-shaped firework burst!
        const pts = isLowPowerDevice() ? 36 : 54;
        for (let i = 0; i < pts; i++) {
          const t = (Math.PI * 2 * i) / pts;
          const hx = 16 * Math.pow(Math.sin(t), 3);
          const hy = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t));
          const speed = (0.16 + Math.random() * 0.04) * dpr;
          this.sparks.push({
            x,
            y,
            vx: hx * speed,
            vy: hy * speed,
            size: (2.1 + Math.random() * 1.4) * dpr,
            color: i % 3 === 0 ? '#D9B978' : '#E8A0B8',
            life: 1,
            decay: 0.011 + Math.random() * 0.006,
            isHeart: false,
          });
        }
      } else {
        // Classic champagne-gold & rose starburst
        const count = isLowPowerDevice() ? 34 : 56;
        const primary = palette[Math.floor(Math.random() * 3)];
        for (let i = 0; i < count; i++) {
          const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.15;
          const speed = (1.6 + Math.random() * 3.8) * dpr;
          this.sparks.push({
            x,
            y,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            size: (1.8 + Math.random() * 1.8) * dpr,
            color: i % 4 === 0 ? '#F9F3F6' : primary,
            life: 1,
            decay: 0.012 + Math.random() * 0.01,
            isHeart: i % 11 === 0,
          });
        }
      }
    }

    start() {
      this.stop();
      const { w, h, dpr } = fitCanvas(this.canvas);
      const confettiCount = reducedMotion() ? 0 : (isLowPowerDevice() ? 18 : 34);

      this.confetti = Array.from({ length: confettiCount }, (_, i) => ({
        x: Math.random() * w,
        y: Math.random() * h,
        w: (4 + Math.random() * 4) * dpr,
        h: (2 + Math.random() * 3) * dpr,
        vy: (0.45 + Math.random() * 0.75) * dpr,
        vx: (Math.random() - 0.5) * 0.4 * dpr,
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 0.05,
        color: i % 2 === 0 ? 'rgba(217, 185, 120, 0.55)' : 'rgba(232, 160, 184, 0.5)',
      }));

      // Launch opening duo immediately
      if (!reducedMotion()) {
        this.launchAt(window.innerWidth * 0.3, window.innerHeight * 0.28, false);
        setTimeout(() => {
          if (this.raf) this.launchAt(window.innerWidth * 0.68, window.innerHeight * 0.26, true);
        }, 420);
      }

      this.lastAutoLaunch = performance.now();

      const tick = (now) => {
        const dims = fitCanvas(this.canvas);
        const ctx = this.ctx;
        // Soft trail persistence clear
        ctx.clearRect(0, 0, dims.w, dims.h);

        if (!reducedMotion() && now - this.lastAutoLaunch > (isLowPowerDevice() ? 1450 : 1050)) {
          this.launchAt();
          this.lastAutoLaunch = now;
        }

        // Subtle falling confetti
        for (const c of this.confetti) {
          c.x += c.vx;
          c.y += c.vy;
          c.rot += c.vrot;
          if (c.y > dims.h + 10) {
            c.y = -10;
            c.x = Math.random() * dims.w;
          }
          ctx.save();
          ctx.translate(c.x, c.y);
          ctx.rotate(c.rot);
          ctx.fillStyle = c.color;
          ctx.fillRect(-c.w * 0.5, -c.h * 0.5, c.w, c.h);
          ctx.restore();
        }

        // Firework sparks
        for (let i = this.sparks.length - 1; i >= 0; i--) {
          const s = this.sparks[i];
          s.vx *= 0.982;
          s.vy = s.vy * 0.982 + 0.032 * dims.dpr;
          s.x += s.vx;
          s.y += s.vy;
          s.life -= s.decay;

          if (s.life <= 0) {
            this.sparks.splice(i, 1);
            continue;
          }

          if (s.isHeart) {
            drawMiniHeart(ctx, s.x, s.y, s.size * 2.8, s.color, s.life);
          } else {
            ctx.save();
            ctx.globalAlpha = Math.max(0, s.life);
            ctx.fillStyle = s.color;
            ctx.shadowColor = s.color;
            ctx.shadowBlur = 10 * dims.dpr;
            ctx.beginPath();
            ctx.arc(s.x, s.y, s.size, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          }
        }

        this.raf = requestAnimationFrame(tick);
      };

      this.raf = requestAnimationFrame(tick);
    }

    stop() {
      if (this.raf) {
        cancelAnimationFrame(this.raf);
        this.raf = null;
      }
      this.sparks = [];
      this.confetti = [];
      this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    }
  }

  return {
    AmbientParticles,
    HeartFormation,
    RosePetals,
    FireworksShow,
  };
})();
