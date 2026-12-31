(() => {
  'use strict';

  const canvas = document.getElementById('fireworksCanvas');
  const ctx = canvas.getContext('2d', { alpha: true });

  // Elemen Kontrol UI
  const btnLaunch = document.getElementById('btnLaunch');
  const btnAuto = document.getElementById('btnAuto');
  const btnSfx = document.getElementById('btnSfx');
  const btnMusic = document.getElementById('btnMusic');
  const btnFullscreen = document.getElementById('btnFullscreen');

  const autoStatus = document.getElementById('autoStatus');
  const sfxStatus = document.getElementById('sfxStatus');
  const musicStatus = document.getElementById('musicStatus');
  const fullscreenLabel = document.getElementById('fullscreenLabel');

  // Dimensi & Performa
  let width = 0;
  let height = 0;
  let dpr = 1;
  let isMobile = false;

  const MAX_PARTICLES = () => (isMobile ? 550 : 950);
  const MAX_SMOKE = () => (isMobile ? 90 : 160);

  // Palet Warna Kembang Api (Merah, Biru, Ungu, Emas, Pink)
  const PALETTES = [
    { name: 'gold', colors: ['#ffd166', '#fff3b0', '#ffb703'] },
    { name: 'crimson', colors: ['#ff3b5c', '#ff758f', '#ffd6e0'] },
    { name: 'azure', colors: ['#38bdf8', '#7dd3fc', '#e0f2fe'] },
    { name: 'violet', colors: ['#c084fc', '#a855f7', '#f3e8ff'] },
    { name: 'pink', colors: ['#ff70a6', '#ff9770', '#ffe5ec'] },
    { name: 'romantic', colors: ['#ff70a6', '#ffd166', '#c084fc', '#38bdf8'] }
  ];

  // State Aplikasi
  let autoShow = false;
  let autoTimer = 0;
  let nextAutoInterval = 0.75;
  let sfxEnabled = true;
  let musicEnabled = false;

  // Koleksi Entitas
  const stars = [];
  const shootingStars = [];
  const rockets = [];
  const particles = [];
  const smokePuffs = [];
  const skyFlashes = [];

  // Utilitas Matematika
  const rand = (min, max) => Math.random() * (max - min) + min;
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const clamp = (val, min, max) => Math.max(min, Math.min(max, val));

  // =========================================================
  // AUDIO ENGINE (Web Audio API: Suara Ledakan & Musik Latar)
  // =========================================================
  class AudioEngine {
    constructor() {
      this.ctx = null;
      this.masterGain = null;
      this.musicGain = null;
      this.sfxGain = null;
      this.noiseBuffer = null;
      this.musicTimer = null;
      this.chordStep = 0;
      this.isMusicPlaying = false;
    }

    init() {
      if (this.ctx) {
        if (this.ctx.state === 'suspended') {
          this.ctx.resume();
        }
        return;
      }

      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;

      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.85;
      this.masterGain.connect(this.ctx.destination);

      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.value = sfxEnabled ? 0.75 : 0;
      this.sfxGain.connect(this.masterGain);

      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.value = 0;
      this.musicGain.connect(this.masterGain);

      // Buffer white noise untuk suara roket & ledakan
      const bufferSize = this.ctx.sampleRate * 2;
      this.noiseBuffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const data = this.noiseBuffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = Math.random() * 2 - 1;
      }
    }

    setSfx(enabled) {
      if (!this.ctx || !this.sfxGain) return;
      const now = this.ctx.currentTime;
      this.sfxGain.gain.cancelScheduledValues(now);
      this.sfxGain.gain.setTargetAtTime(enabled ? 0.75 : 0, now, 0.04);
    }

    playLaunch() {
      if (!sfxEnabled) return;
      this.init();
      if (!this.ctx || !this.noiseBuffer) return;

      const now = this.ctx.currentTime;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(360, now);
      filter.frequency.exponentialRampToValueAtTime(1450, now + 0.42);
      filter.Q.value = 2.4;

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.11, now + 0.08);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.48);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.sfxGain);

      src.start(now);
      src.stop(now + 0.5);
    }

    playExplosion(size = 1) {
      if (!sfxEnabled) return;
      this.init();
      if (!this.ctx || !this.noiseBuffer) return;

      const now = this.ctx.currentTime;

      // 1. Sub-bass boom
      const osc = this.ctx.createOscillator();
      const oscGain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(115 * size, now);
      osc.frequency.exponentialRampToValueAtTime(32, now + 0.35);

      oscGain.gain.setValueAtTime(0.32 * clamp(size, 0.7, 1.3), now);
      oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.42);

      osc.connect(oscGain);
      oscGain.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.45);

      // 2. Burst crackle / air shockwave
      const noise = this.ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(2400, now);
      filter.frequency.exponentialRampToValueAtTime(240, now + 0.85);

      const nGain = this.ctx.createGain();
      nGain.gain.setValueAtTime(0.28 * clamp(size, 0.7, 1.3), now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.9);

      noise.connect(filter);
      filter.connect(nGain);
      nGain.connect(this.sfxGain);
      noise.start(now);
      noise.stop(now + 0.95);
    }

    startMusic() {
      this.init();
      if (!this.ctx || this.isMusicPlaying) return;
      this.isMusicPlaying = true;

      const now = this.ctx.currentTime;
      this.musicGain.gain.cancelScheduledValues(now);
      this.musicGain.gain.setTargetAtTime(0.28, now, 0.6);

      // Progresi akor ambient romantis: Cmaj9 -> Am9 -> Fmaj9 -> G6
      const chords = [
        [261.63, 329.63, 392.00, 493.88, 587.33], // Cmaj9
        [220.00, 261.63, 329.63, 392.00, 493.88], // Am9
        [174.61, 261.63, 329.63, 392.00, 440.00], // Fmaj9
        [196.00, 293.66, 329.63, 392.00, 493.88]  // G6
      ];

      const playBar = () => {
        if (!this.isMusicPlaying || !this.ctx) return;
        const barStart = this.ctx.currentTime;
        const chord = chords[this.chordStep % chords.length];
        this.chordStep++;

        // Pad lembut
        chord.slice(0, 4).forEach((freq) => {
          const osc = this.ctx.createOscillator();
          const filter = this.ctx.createBiquadFilter();
          const gain = this.ctx.createGain();

          osc.type = 'triangle';
          osc.frequency.setValueAtTime(freq * 0.5, barStart);

          filter.type = 'lowpass';
          filter.frequency.setValueAtTime(750, barStart);

          gain.gain.setValueAtTime(0.001, barStart);
          gain.gain.linearRampToValueAtTime(0.075, barStart + 0.9);
          gain.gain.setValueAtTime(0.075, barStart + 2.8);
          gain.gain.exponentialRampToValueAtTime(0.001, barStart + 4.1);

          osc.connect(filter);
          filter.connect(gain);
          gain.connect(this.musicGain);

          osc.start(barStart);
          osc.stop(barStart + 4.2);
        });

        // Melodi lonceng / chime romantis
        const melodyOrder = [4, 2, 3, 1];
        melodyOrder.forEach((idx, step) => {
          const noteTime = barStart + step * 0.95 + 0.15;
          const freq = chord[idx];
          const osc = this.ctx.createOscillator();
          const gain = this.ctx.createGain();

          osc.type = 'sine';
          osc.frequency.setValueAtTime(freq * 2, noteTime);

          gain.gain.setValueAtTime(0.001, noteTime);
          gain.gain.linearRampToValueAtTime(0.055, noteTime + 0.04);
          gain.gain.exponentialRampToValueAtTime(0.0008, noteTime + 1.6);

          osc.connect(gain);
          gain.connect(this.musicGain);
          osc.start(noteTime);
          osc.stop(noteTime + 1.7);
        });
      };

      playBar();
      this.musicTimer = setInterval(playBar, 3900);
    }

    stopMusic() {
      this.isMusicPlaying = false;
      if (this.musicTimer) {
        clearInterval(this.musicTimer);
        this.musicTimer = null;
      }
      if (this.ctx && this.musicGain) {
        const now = this.ctx.currentTime;
        this.musicGain.gain.cancelScheduledValues(now);
        this.musicGain.gain.setTargetAtTime(0.0001, now, 0.35);
      }
    }
  }

  const audio = new AudioEngine();

  // =========================================================
  // BINTANG BERKELAP-KELIP & BINTANG JATUH
  // =========================================================
  function initStars() {
    stars.length = 0;
    const count = Math.min(220, Math.floor((width * height) / 7000));
    const tints = ['#ffffff', '#ffe9c4', '#d8f3ff', '#f5d0fe'];

    for (let i = 0; i < count; i++) {
      stars.push({
        x: Math.random() * width,
        y: Math.random() * height * 0.85,
        radius: rand(0.6, 2.0),
        baseAlpha: rand(0.25, 0.85),
        phase: rand(0, Math.PI * 2),
        speed: rand(1.1, 3.4),
        color: pick(tints)
      });
    }
  }

  function spawnShootingStar() {
    shootingStars.push({
      x: rand(width * 0.1, width * 0.85),
      y: rand(height * 0.05, height * 0.3),
      vx: rand(360, 560),
      vy: rand(140, 260),
      life: 0,
      maxLife: rand(0.55, 0.9)
    });
  }

  // =========================================================
  // ENTITAS KEMBANG API (Roket, Partikel, Asap, Kilatan)
  // =========================================================
  function launchRocket(targetX, targetY, forcedPalette = null) {
    const startX = clamp(targetX + rand(-width * 0.12, width * 0.12), 20, width - 20);
    const startY = height + 10;

    const tx = clamp(targetX, 30, width - 30);
    const ty = clamp(targetY, height * 0.1, height * 0.65);

    const dx = tx - startX;
    const dy = ty - startY;
    const dist = Math.hypot(dx, dy);
    const duration = clamp(dist / rand(580, 740), 0.55, 1.15);

    const palette = forcedPalette || pick(PALETTES);

    rockets.push({
      x: startX,
      y: startY,
      startX,
      startY,
      tx,
      ty,
      elapsed: 0,
      duration,
      palette,
      trail: [],
      burstType: pick(['chrysanthemum', 'chrysanthemum', 'willow', 'ring', 'double', 'heart'])
    });

    audio.playLaunch();
  }

  function createExplosion(x, y, palette, burstType) {
    const colors = palette.colors;
    const mainColor = pick(colors);

    // Efek kilatan cahaya lembut di langit
    skyFlashes.push({
      x,
      y,
      color: mainColor,
      radius: rand(140, 240),
      alpha: 0.28,
      decay: 1.4
    });

    // Efek asap lembut
    const smokeCount = isMobile ? 5 : 8;
    for (let i = 0; i < smokeCount; i++) {
      if (smokePuffs.length >= MAX_SMOKE()) break;
      smokePuffs.push({
        x: x + rand(-18, 18),
        y: y + rand(-18, 18),
        vx: rand(-14, 14),
        vy: rand(-26, -8),
        radius: rand(18, 36),
        growth: rand(16, 28),
        alpha: rand(0.08, 0.14),
        decay: rand(0.07, 0.12)
      });
    }

    // Kapasitas partikel agar tetap 60 FPS
    const room = MAX_PARTICLES() - particles.length;
    if (room <= 10) return;

    const baseCount = isMobile ? 65 : 105;
    const count = Math.min(room, baseCount);

    if (burstType === 'heart') {
      const heartCount = Math.min(room, isMobile ? 56 : 84);
      const scale = rand(7.5, 10.5);
      for (let i = 0; i < heartCount; i++) {
        const t = (Math.PI * 2 * i) / heartCount;
        const hx = 16 * Math.pow(Math.sin(t), 3);
        const hy = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t));
        particles.push(makeParticle(x, y, hx * scale, hy * scale, pick(colors), {
          gravity: 55,
          drag: 0.94,
          decay: rand(0.62, 0.88),
          size: rand(2.0, 3.2),
          glitter: true
        }));
      }
      audio.playExplosion(1.05);
      return;
    }

    if (burstType === 'ring') {
      const ringCount = Math.min(room, isMobile ? 48 : 72);
      const speed = rand(180, 240);
      for (let i = 0; i < ringCount; i++) {
        const angle = (Math.PI * 2 * i) / ringCount + rand(-0.03, 0.03);
        particles.push(makeParticle(x, y, Math.cos(angle) * speed, Math.sin(angle) * speed, pick(colors), {
          gravity: 75,
          drag: 0.95,
          decay: rand(0.7, 0.95),
          size: rand(2.2, 3.2),
          glitter: false
        }));
      }
      audio.playExplosion(0.95);
      return;
    }

    if (burstType === 'willow') {
      const willowCount = Math.min(room, isMobile ? 55 : 88);
      for (let i = 0; i < willowCount; i++) {
        const angle = rand(0, Math.PI * 2);
        const speed = rand(60, 220);
        particles.push(makeParticle(x, y, Math.cos(angle) * speed, Math.sin(angle) * speed, '#ffd166', {
          gravity: 120,
          drag: 0.93,
          decay: rand(0.42, 0.65),
          size: rand(1.8, 2.8),
          glitter: true
        }));
      }
      audio.playExplosion(1.15);
      return;
    }

    if (burstType === 'double') {
      const outerCount = Math.floor(count * 0.65);
      const innerCount = Math.min(room - outerCount, Math.floor(count * 0.35));
      const innerColor = pick(PALETTES).colors[0];

      for (let i = 0; i < outerCount; i++) {
        const angle = rand(0, Math.PI * 2);
        const speed = rand(150, 280);
        particles.push(makeParticle(x, y, Math.cos(angle) * speed, Math.sin(angle) * speed, pick(colors), {
          gravity: 95,
          drag: 0.95,
          decay: rand(0.68, 0.95),
          size: rand(2.0, 3.2),
          glitter: Math.random() < 0.4
        }));
      }

      for (let i = 0; i < innerCount; i++) {
        const angle = rand(0, Math.PI * 2);
        const speed = rand(55, 130);
        particles.push(makeParticle(x, y, Math.cos(angle) * speed, Math.sin(angle) * speed, innerColor, {
          gravity: 75,
          drag: 0.94,
          decay: rand(0.85, 1.15),
          size: rand(1.8, 2.6),
          glitter: true
        }));
      }

      audio.playExplosion(1.2);
      return;
    }

    // Default: Chrysanthemum klasik penuh warna
    for (let i = 0; i < count; i++) {
      const angle = rand(0, Math.PI * 2);
      const speed = rand(55, 290);
      particles.push(makeParticle(x, y, Math.cos(angle) * speed, Math.sin(angle) * speed, pick(colors), {
        gravity: 92,
        drag: 0.95,
        decay: rand(0.65, 1.05),
        size: rand(1.8, 3.2),
        glitter: Math.random() < 0.35
      }));
    }

    audio.playExplosion(1.0);
  }

  function makeParticle(x, y, vx, vy, color, opts) {
    return {
      x,
      y,
      px: x,
      py: y,
      vx,
      vy,
      color,
      alpha: 1,
      gravity: opts.gravity,
      drag: opts.drag,
      decay: opts.decay,
      size: opts.size,
      glitter: opts.glitter
    };
  }

  function launchSalvo(count = 5) {
    for (let i = 0; i < count; i++) {
      setTimeout(() => {
        const tx = rand(width * 0.14, width * 0.86);
        const ty = rand(height * 0.14, height * 0.48);
        launchRocket(tx, ty);
      }, i * 160);
    }
  }

  // =========================================================
  // LOOP ANIMASI & RENDERING (60 FPS Optimal)
  // =========================================================
  let lastTime = performance.now();
  let shootingStarTimer = 4;

  function update(dt, nowSec) {
    // Pertunjukan Otomatis
    if (autoShow) {
      autoTimer += dt;
      if (autoTimer >= nextAutoInterval) {
        autoTimer = 0;
        nextAutoInterval = rand(0.42, 1.05);
        const tx = rand(width * 0.12, width * 0.88);
        const ty = rand(height * 0.12, height * 0.5);
        launchRocket(tx, ty);

        // Kadang meluncurkan 2 roket bersamaan
        if (Math.random() < 0.3) {
          launchRocket(rand(width * 0.15, width * 0.85), rand(height * 0.15, height * 0.45));
        }
      }
    }

    // Bintang jatuh sesekali
    shootingStarTimer -= dt;
    if (shootingStarTimer <= 0) {
      shootingStarTimer = rand(6, 13);
      spawnShootingStar();
    }

    for (let i = shootingStars.length - 1; i >= 0; i--) {
      const s = shootingStars[i];
      s.life += dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      if (s.life >= s.maxLife) {
        shootingStars.splice(i, 1);
      }
    }

    // Update Roket
    for (let i = rockets.length - 1; i >= 0; i--) {
      const r = rockets[i];
      r.elapsed += dt;
      const t = clamp(r.elapsed / r.duration, 0, 1);
      // Ease-out quad agar melambat alami sebelum meledak
      const ease = 1 - Math.pow(1 - t, 2);

      r.trail.push({ x: r.x, y: r.y });
      if (r.trail.length > 7) r.trail.shift();

      r.x = r.startX + (r.tx - r.startX) * t;
      r.y = r.startY + (r.ty - r.startY) * ease;

      if (t >= 1) {
        createExplosion(r.x, r.y, r.palette, r.burstType);
        rockets.splice(i, 1);
      }
    }

    // Update Kilatan Langit
    for (let i = skyFlashes.length - 1; i >= 0; i--) {
      const f = skyFlashes[i];
      f.alpha -= f.decay * dt;
      if (f.alpha <= 0) {
        skyFlashes.splice(i, 1);
      }
    }

    // Update Asap Lembut
    for (let i = smokePuffs.length - 1; i >= 0; i--) {
      const s = smokePuffs[i];
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.radius += s.growth * dt;
      s.alpha -= s.decay * dt;
      if (s.alpha <= 0) {
        smokePuffs.splice(i, 1);
      }
    }

    // Update Partikel Ledakan
    const dragFactor = Math.pow(0.95, dt * 60);
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.px = p.x;
      p.py = p.y;

      const pDrag = p.drag === 0.95 ? dragFactor : Math.pow(p.drag, dt * 60);
      p.vx *= pDrag;
      p.vy *= pDrag;
      p.vy += p.gravity * dt;

      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.alpha -= p.decay * dt;

      if (p.alpha <= 0.02) {
        particles.splice(i, 1);
      }
    }

    // Update fase bintang (digunakan saat render)
    for (let i = 0; i < stars.length; i++) {
      stars[i].currentAlpha = stars[i].baseAlpha * (0.6 + 0.4 * Math.sin(nowSec * stars[i].speed + stars[i].phase));
    }
  }

  function render() {
    // Bersihkan kanvas dengan transparansi agar background gradien CSS terlihat
    ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, width, height);

    // 1. Gambar Bintang Berkelap-kelip
    for (let i = 0; i < stars.length; i++) {
      const s = stars[i];
      ctx.globalAlpha = s.currentAlpha;
      ctx.fillStyle = s.color;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.radius, 0, Math.PI * 2);
      ctx.fill();
    }

    // 2. Gambar Bintang Jatuh
    for (let i = 0; i < shootingStars.length; i++) {
      const s = shootingStars[i];
      const progress = s.life / s.maxLife;
      const alpha = Math.sin(progress * Math.PI) * 0.85;
      ctx.globalAlpha = alpha;
      const grad = ctx.createLinearGradient(s.x, s.y, s.x - s.vx * 0.14, s.y - s.vy * 0.14);
      grad.addColorStop(0, '#ffffff');
      grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.strokeStyle = grad;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(s.x, s.y);
      ctx.lineTo(s.x - s.vx * 0.14, s.y - s.vy * 0.14);
      ctx.stroke();
    }

    // 3. Gambar Asap Lembut
    for (let i = 0; i < smokePuffs.length; i++) {
      const s = smokePuffs[i];
      const grad = ctx.createRadialGradient(s.x, s.y, 0, s.x, s.y, s.radius);
      grad.addColorStop(0, `rgba(210, 218, 240, ${s.alpha})`);
      grad.addColorStop(1, 'rgba(210, 218, 240, 0)');
      ctx.globalAlpha = 1;
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.radius, 0, Math.PI * 2);
      ctx.fill();
    }

    // Mode aditif untuk efek cahaya kembang api yang bersinar terang
    ctx.globalCompositeOperation = 'lighter';

    // 4. Gambar Kilatan Cahaya Langit
    for (let i = 0; i < skyFlashes.length; i++) {
      const f = skyFlashes[i];
      const grad = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, f.radius);
      grad.addColorStop(0, f.color);
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.globalAlpha = f.alpha;
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.radius, 0, Math.PI * 2);
      ctx.fill();
    }

    // 5. Gambar Roket Meluncur dari Bawah
    for (let i = 0; i < rockets.length; i++) {
      const r = rockets[i];
      if (r.trail.length > 1) {
        ctx.strokeStyle = r.palette.colors[0];
        ctx.lineWidth = 2.4;
        ctx.lineCap = 'round';
        ctx.globalAlpha = 0.72;
        ctx.beginPath();
        ctx.moveTo(r.trail[0].x, r.trail[0].y);
        for (let j = 1; j < r.trail.length; j++) {
          ctx.lineTo(r.trail[j].x, r.trail[j].y);
        }
        ctx.lineTo(r.x, r.y);
        ctx.stroke();
      }

      ctx.globalAlpha = 1;
      ctx.fillStyle = '#fff9db';
      ctx.beginPath();
      ctx.arc(r.x, r.y, 2.8, 0, Math.PI * 2);
      ctx.fill();
    }

    // 6. Gambar Partikel Cahaya Ledakan
    ctx.lineCap = 'round';
    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      const flicker = p.glitter && Math.random() < 0.25 ? 0.45 : 1;
      ctx.globalAlpha = clamp(p.alpha * flicker, 0, 1);

      ctx.strokeStyle = p.color;
      ctx.lineWidth = p.size;
      ctx.beginPath();
      ctx.moveTo(p.px, p.py);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();

      // Inti cahaya kecil
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * 0.45, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  function animate(now) {
    const dt = Math.min((now - lastTime) / 1000, 0.05);
    lastTime = now;

    update(dt, now / 1000);
    render();
    requestAnimationFrame(animate);
  }

  // =========================================================
  // RESIZE & INTERAKSI PENGGUNA
  // =========================================================
  function handleResize() {
    width = window.innerWidth;
    height = window.innerHeight;
    isMobile = width < 720;
    dpr = Math.min(window.devicePixelRatio || 1, 2);

    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    initStars();
  }

  // Klik / sentuh layar untuk meluncurkan kembang api di posisi tersebut
  canvas.addEventListener('pointerdown', (e) => {
    audio.init();
    launchRocket(e.clientX, e.clientY);
  });

  // Tombol 1: NYALAKAN KEMBANG API
  btnLaunch.addEventListener('click', () => {
    audio.init();
    launchSalvo(isMobile ? 4 : 6);
  });

  // Tombol 2: Pertunjukan Otomatis
  btnAuto.addEventListener('click', () => {
    audio.init();
    autoShow = !autoShow;
    btnAuto.classList.toggle('is-active', autoShow);
    btnAuto.setAttribute('aria-pressed', String(autoShow));
    autoStatus.textContent = autoShow ? 'ON' : 'OFF';

    if (autoShow) {
      autoTimer = nextAutoInterval; // Langsung luncurkan saat dinyalakan
    }
  });

  // Tombol 3: Suara Ledakan
  btnSfx.addEventListener('click', () => {
    audio.init();
    sfxEnabled = !sfxEnabled;
    audio.setSfx(sfxEnabled);
    btnSfx.classList.toggle('is-active', sfxEnabled);
    btnSfx.setAttribute('aria-pressed', String(sfxEnabled));
    sfxStatus.textContent = sfxEnabled ? 'ON' : 'OFF';
  });

  // Tombol 4: Musik Latar
  btnMusic.addEventListener('click', () => {
    audio.init();
    musicEnabled = !musicEnabled;
    btnMusic.classList.toggle('is-active', musicEnabled);
    btnMusic.setAttribute('aria-pressed', String(musicEnabled));
    musicStatus.textContent = musicEnabled ? 'ON' : 'OFF';

    if (musicEnabled) {
      audio.startMusic();
    } else {
      audio.stopMusic();
    }
  });

  // Tombol 5: Fullscreen
  function updateFullscreenUI() {
    const isFull = Boolean(document.fullscreenElement);
    btnFullscreen.classList.toggle('is-active', isFull);
    btnFullscreen.setAttribute('aria-pressed', String(isFull));
    fullscreenLabel.textContent = isFull ? 'Keluar' : 'Fullscreen';
  }

  btnFullscreen.addEventListener('click', async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch (_) {
      // Abaikan jika browser membatasi fullscreen
    }
  });

  document.addEventListener('fullscreenchange', updateFullscreenUI);
  window.addEventListener('resize', handleResize);

  // Inisialisasi Awal & Kembang Api Pembuka
  handleResize();
  requestAnimationFrame(animate);

  setTimeout(() => {
    launchRocket(width * 0.28, height * 0.34, PALETTES[0]);
    launchRocket(width * 0.72, height * 0.32, PALETTES[4]);
  }, 450);
})();
