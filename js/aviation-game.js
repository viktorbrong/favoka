/* =========================================================================
 *  ЗИМНИЙ ПАТРУЛЬ — воздушный бой над ночным городом
 *  Самостоятельный модуль: рисует игру на canvas, синтезирует звук через Web Audio.
 *  Без внешних зависимостей и файлов-ассетов.
 *  API:  const game = window.AviaGame.create(container, options)
 * ========================================================================= */
(function (global) {
  'use strict';

  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const rand = (a, b) => a + Math.random() * (b - a);
  const pick = (arr) => arr[(Math.random() * arr.length) | 0];

  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function storageGet(key, fallback) {
    try {
      const v = global.localStorage.getItem(key);
      return v == null ? fallback : v;
    } catch (e) {
      return fallback;
    }
  }
  function storageSet(key, value) {
    try {
      global.localStorage.setItem(key, String(value));
    } catch (e) {
      /* приватный режим — просто игнорируем */
    }
  }
  function fmtScore(n) {
    return Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  }

  // Скруглённый прямоугольник (свой путь — не зависим от ctx.roundRect)
  function rrPath(g, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    g.beginPath();
    g.moveTo(x + r, y);
    g.lineTo(x + w - r, y);
    g.arcTo(x + w, y, x + w, y + r, r);
    g.lineTo(x + w, y + h - r);
    g.arcTo(x + w, y + h, x + w - r, y + h, r);
    g.lineTo(x + r, y + h);
    g.arcTo(x, y + h, x, y + h - r, r);
    g.lineTo(x, y + r);
    g.arcTo(x, y, x + r, y, r);
    g.closePath();
  }

  // ------------------------- SVG-иконки для кнопок -------------------------
  const ICON_SOUND_ON =
    '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9v6h4l5 4V5L8 9H4z" fill="currentColor" stroke="none"/><path d="M16.5 8.5a5 5 0 0 1 0 7"/><path d="M19 6a8.5 8.5 0 0 1 0 12"/></svg>';
  const ICON_SOUND_OFF =
    '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9v6h4l5 4V5L8 9H4z" fill="currentColor" stroke="none"/><path d="M17 9l5 6M22 9l-5 6"/></svg>';
  const ICON_PAUSE =
    '<svg viewBox="0 0 24 24" width="19" height="19" fill="currentColor"><rect x="6" y="5" width="4" height="14" rx="1.5"/><rect x="14" y="5" width="4" height="14" rx="1.5"/></svg>';
  const ICON_PLAY =
    '<svg viewBox="0 0 24 24" width="19" height="19" fill="currentColor"><path d="M7 5.2v13.6c0 .9 1 1.5 1.8 1L19.5 13c.8-.5.8-1.6 0-2.1L8.8 4.2C8 3.7 7 4.3 7 5.2z"/></svg>';

  // ------------------------------ Стили ------------------------------
  const CSS = `
.avg-root{position:absolute;inset:0;overflow:hidden;background:#04091b;color:#eaf3ff;
  font-family:"Segoe UI","Inter","Roboto","Helvetica Neue",system-ui,-apple-system,Arial,sans-serif;
  -webkit-user-select:none;user-select:none;-webkit-tap-highlight-color:transparent;touch-action:none;}
.avg-canvas{position:absolute;inset:0;width:100%;height:100%;display:block;}
.avg-ui{position:absolute;inset:0;pointer-events:none;}
.avg-top{position:absolute;top:14px;right:14px;display:flex;gap:8px;z-index:5;}
.avg-icon-btn{pointer-events:auto;width:38px;height:38px;border-radius:50%;display:grid;place-items:center;cursor:pointer;
  color:#dcecff;background:rgba(8,20,44,.55);border:1px solid rgba(160,205,255,.28);
  backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);
  transition:transform .15s ease,background .2s ease,border-color .2s ease,opacity .2s ease;}
.avg-icon-btn:hover{background:rgba(20,48,92,.75);border-color:rgba(160,215,255,.6);transform:translateY(-1px);}
.avg-icon-btn:active{transform:scale(.93);}
.avg-icon-btn[hidden]{display:none;}

.avg-screen{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;
  gap:14px;padding:24px;text-align:center;opacity:0;visibility:hidden;pointer-events:none;
  transition:opacity .45s ease,visibility .45s ease;z-index:4;}
.avg-screen.is-on{opacity:1;visibility:visible;}
.avg-screen.is-on .avg-btn,.avg-screen.is-on .avg-keys{pointer-events:auto;}
.avg-menu{background:radial-gradient(ellipse at 50% 46%,rgba(4,10,28,.10),rgba(4,10,28,.66) 78%);}
.avg-pause{background:rgba(4,10,28,.52);backdrop-filter:blur(7px);-webkit-backdrop-filter:blur(7px);}
.avg-over{background:radial-gradient(ellipse at 50% 46%,rgba(10,8,24,.42),rgba(4,8,22,.84) 80%);backdrop-filter:blur(3px);-webkit-backdrop-filter:blur(3px);}

.avg-kicker{font-size:12px;font-weight:600;letter-spacing:.42em;text-transform:uppercase;color:#8fd6ff;opacity:.9;margin-right:-.42em;}
.avg-title{margin:0;font-size:clamp(34px,7.2vw,74px);font-weight:900;letter-spacing:.07em;line-height:.95;color:#fff;
  text-shadow:0 0 30px rgba(96,186,255,.55),0 4px 0 rgba(0,18,46,.65),0 10px 30px rgba(0,8,26,.6);}
.avg-title em{font-style:normal;color:#ffb066;text-shadow:0 0 26px rgba(255,150,70,.6),0 4px 0 rgba(70,20,0,.55);}
.avg-title.avg-sm{font-size:clamp(28px,4.6vw,52px);}
.avg-sub{margin:0;max-width:540px;font-size:clamp(13px,1.5vw,16px);line-height:1.5;color:#c4dbf2;opacity:.9;text-shadow:0 2px 6px rgba(0,8,24,.7);}
.avg-btn{pointer-events:auto;cursor:pointer;border:0;border-radius:999px;padding:15px 46px;margin-top:6px;
  font:800 16px/1 inherit;letter-spacing:.22em;text-transform:uppercase;color:#03211d;
  background:linear-gradient(180deg,#7cf7e2 0%,#2bd2bb 55%,#14a899 100%);
  box-shadow:0 0 0 1px rgba(255,255,255,.28) inset,0 8px 26px rgba(32,200,180,.42),0 2px 0 rgba(0,70,64,.6);
  transition:transform .15s ease,box-shadow .2s ease,filter .2s ease;}
.avg-btn:hover{transform:translateY(-2px);filter:brightness(1.07);box-shadow:0 0 0 1px rgba(255,255,255,.4) inset,0 12px 32px rgba(46,222,200,.55),0 2px 0 rgba(0,70,64,.6);}
.avg-btn:active{transform:translateY(0) scale(.97);}
.avg-btn.avg-btn-warm{color:#2a1302;background:linear-gradient(180deg,#ffc98a 0%,#ff9a45 55%,#f0702a 100%);
  box-shadow:0 0 0 1px rgba(255,255,255,.3) inset,0 8px 26px rgba(255,140,60,.4),0 2px 0 rgba(110,36,0,.6);}
.avg-keys{display:flex;flex-wrap:wrap;gap:8px;justify-content:center;margin-top:6px;}
.avg-key{display:inline-flex;align-items:center;gap:8px;padding:7px 12px;border-radius:10px;font-size:12px;color:#b9d2ea;
  background:rgba(10,24,50,.5);border:1px solid rgba(150,195,245,.2);backdrop-filter:blur(4px);-webkit-backdrop-filter:blur(4px);}
.avg-key b{color:#fff;font-weight:700;letter-spacing:.04em;}
.avg-stat{display:flex;gap:40px;margin:6px 0 4px;}
.avg-stat-label{font-size:11px;letter-spacing:.3em;text-transform:uppercase;color:#8fb6de;opacity:.85;margin-bottom:2px;}
.avg-stat-v{font-size:clamp(28px,4vw,40px);font-weight:800;letter-spacing:.02em;color:#fff;text-shadow:0 0 18px rgba(120,190,255,.45);}
.avg-stat-v.avg-gold{color:#ffcf7a;text-shadow:0 0 18px rgba(255,170,70,.5);}
.avg-over .avg-kicker{color:#ff9d7d;}
@media (max-width:560px){
  .avg-icon-btn{width:34px;height:34px;}
  .avg-key{font-size:11px;padding:6px 9px;}
  .avg-stat{gap:24px;}
}
`;

  function ensureStyles() {
    if (document.getElementById('avg-styles')) return;
    const st = document.createElement('style');
    st.id = 'avg-styles';
    st.textContent = CSS;
    document.head.appendChild(st);
  }

  /* =====================================================================
   *  ЗВУК — всё синтезируется на лету через Web Audio API (без файлов).
   *  Двигатель, ветер, пулемёт, ракета, взрывы, попадания, сирена, джинглы.
   * ===================================================================== */
  class SoundEngine {
    constructor() {
      this.ctx = null;
      this.master = null;
      this.sfx = null;
      this.amb = null;
      this.eng = null;
      this.noiseBuf = null;
      this.muted = false;
      this.enabled = true;
      this.lastGun = 0;
      this.lastHit = 0;
      this._engL = undefined;
      this._engS = undefined;
    }

    ensure() {
      if (this.ctx) {
        if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
        return true;
      }
      const AC = global.AudioContext || global.webkitAudioContext;
      if (!AC) { this.enabled = false; return false; }
      try {
        this.ctx = new AC();
      } catch (e) {
        this.enabled = false;
        return false;
      }
      const ctx = this.ctx;
      this.master = ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.85;
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -18;
      comp.knee.value = 16;
      comp.ratio.value = 6;
      comp.attack.value = 0.003;
      comp.release.value = 0.25;
      this.master.connect(comp);
      comp.connect(ctx.destination);

      this.sfx = ctx.createGain();
      this.sfx.gain.value = 0.9;
      this.sfx.connect(this.master);

      this.amb = ctx.createGain();
      this.amb.gain.value = 0.0001;
      this.amb.connect(this.master);

      // буфер белого шума (1.5 с) — основа для выстрелов, взрывов и ветра
      const len = Math.floor(ctx.sampleRate * 1.5);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      this.noiseBuf = buf;

      this._buildAmbience();
      this.amb.gain.setTargetAtTime(0.8, ctx.currentTime, 0.9);
      return true;
    }

    _buildAmbience() {
      const ctx = this.ctx;
      const t = ctx.currentTime;

      // Ветер: широкополосный шум с медленной «волной» громкости
      const wind = ctx.createBufferSource();
      wind.buffer = this.noiseBuf;
      wind.loop = true;
      const wbp = ctx.createBiquadFilter();
      wbp.type = 'bandpass';
      wbp.frequency.value = 420;
      wbp.Q.value = 0.55;
      const wg = ctx.createGain();
      wg.gain.value = 0.075;
      wind.connect(wbp).connect(wg).connect(this.amb);
      const wlfo = ctx.createOscillator();
      wlfo.frequency.value = 0.09;
      const wlfoG = ctx.createGain();
      wlfoG.gain.value = 0.03;
      wlfo.connect(wlfoG).connect(wg.gain);
      wlfo.start(t);

      // Тонкий свист ветра в антеннах
      const hiss = ctx.createBufferSource();
      hiss.buffer = this.noiseBuf;
      hiss.loop = true;
      const hhp = ctx.createBiquadFilter();
      hhp.type = 'highpass';
      hhp.frequency.value = 2300;
      const hg = ctx.createGain();
      hg.gain.value = 0.011;
      hiss.connect(hhp).connect(hg).connect(this.amb);

      wind.start(t);
      hiss.start(t);

      // Двигатель самолёта: два тона + низкий рокот через фильтр
      const out = ctx.createGain();
      out.gain.value = 0;
      out.connect(this.master);
      const am = ctx.createGain(); // «винт рубит воздух» — пульсация громкости
      am.gain.value = 0.78;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 560;
      lp.Q.value = 1.6;

      const o1 = ctx.createOscillator();
      o1.type = 'sawtooth';
      o1.frequency.value = 64;
      const o2 = ctx.createOscillator();
      o2.type = 'square';
      o2.frequency.value = 32;
      const o2g = ctx.createGain();
      o2g.gain.value = 0.35;
      const o3 = ctx.createOscillator();
      o3.type = 'sawtooth';
      o3.frequency.value = 96;
      const o3g = ctx.createGain();
      o3g.gain.value = 0.3;

      const rum = ctx.createBufferSource();
      rum.buffer = this.noiseBuf;
      rum.loop = true;
      const rbp = ctx.createBiquadFilter();
      rbp.type = 'bandpass';
      rbp.frequency.value = 150;
      rbp.Q.value = 0.7;
      const rg = ctx.createGain();
      rg.gain.value = 0.5;

      o1.connect(lp);
      o2.connect(o2g).connect(lp);
      o3.connect(o3g).connect(lp);
      rum.connect(rbp).connect(rg).connect(lp);
      lp.connect(am).connect(out);

      const chop = ctx.createOscillator();
      chop.type = 'triangle';
      chop.frequency.value = 26;
      const chopG = ctx.createGain();
      chopG.gain.value = 0.2;
      chop.connect(chopG).connect(am.gain);
      chop.start(t);

      o1.start(t);
      o2.start(t);
      o3.start(t);
      rum.start(t);

      this.eng = { out, lp, o1, o2, o3, chop };
    }

    setMuted(m) {
      this.muted = !!m;
      if (!this.ctx) return;
      this.master.gain.setTargetAtTime(this.muted ? 0 : 0.85, this.ctx.currentTime, 0.05);
    }

    setEngine(level, speed = 0) {
      if (!this.ctx || !this.eng) return;
      level = clamp(level, 0, 1);
      speed = clamp(speed, 0, 1);
      if (this._engL !== undefined && Math.abs(level - this._engL) < 0.02 && Math.abs(speed - this._engS) < 0.04) return;
      this._engL = level;
      this._engS = speed;
      const t = this.ctx.currentTime;
      const e = this.eng;
      e.out.gain.setTargetAtTime(level * 0.125, t, 0.15);
      const f = 62 + speed * 26;
      e.o1.frequency.setTargetAtTime(f, t, 0.2);
      e.o2.frequency.setTargetAtTime(f * 0.5, t, 0.2);
      e.o3.frequency.setTargetAtTime(f * 1.51, t, 0.2);
      e.lp.frequency.setTargetAtTime(480 + speed * 520, t, 0.25);
      e.chop.frequency.setTargetAtTime(22 + speed * 16, t, 0.2);
    }

    suspend() {
      if (this.ctx && this.ctx.state === 'running') this.ctx.suspend().catch(() => {});
    }
    resume() {
      if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    }
    destroy() {
      try { if (this.ctx) this.ctx.close(); } catch (e) { /* ignore */ }
      this.ctx = null;
    }

    // --- низкоуровневые генераторы -------------------------------------
    _tone(o) {
      const ctx = this.ctx;
      if (!ctx) return;
      const t0 = ctx.currentTime + (o.delay || 0);
      const dur = o.dur || 0.1;
      const osc = ctx.createOscillator();
      osc.type = o.type || 'sine';
      osc.frequency.setValueAtTime(Math.max(1, o.f0), t0);
      if (o.f1 && o.f1 !== o.f0) osc.frequency.exponentialRampToValueAtTime(Math.max(1, o.f1), t0 + dur);
      const g = ctx.createGain();
      const vol = Math.max(0.0002, o.vol == null ? 0.1 : o.vol);
      const atk = Math.min(o.attack == null ? 0.004 : o.attack, dur * 0.5);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(vol, t0 + Math.max(0.001, atk));
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      let node = osc;
      if (o.lp) {
        const f = ctx.createBiquadFilter();
        f.type = 'lowpass';
        f.frequency.value = o.lp;
        f.Q.value = 0.7;
        osc.connect(f);
        node = f;
      }
      node.connect(g).connect(o.bus || this.sfx);
      osc.start(t0);
      osc.stop(t0 + dur + 0.04);
    }

    _noise(o) {
      const ctx = this.ctx;
      if (!ctx) return;
      const t0 = ctx.currentTime + (o.delay || 0);
      const dur = o.dur || 0.1;
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      src.loop = true;
      src.playbackRate.value = o.rate || 1;
      const f = ctx.createBiquadFilter();
      f.type = o.type || 'bandpass';
      f.frequency.setValueAtTime(Math.max(20, o.f0 || 1000), t0);
      if (o.f1) f.frequency.exponentialRampToValueAtTime(Math.max(20, o.f1), t0 + (o.sweep || dur));
      f.Q.value = o.q == null ? 0.8 : o.q;
      const g = ctx.createGain();
      const vol = Math.max(0.0002, o.vol == null ? 0.2 : o.vol);
      const atk = Math.min(o.attack == null ? 0.005 : o.attack, dur * 0.5);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(vol, t0 + Math.max(0.001, atk));
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      src.connect(f).connect(g).connect(o.bus || this.sfx);
      src.start(t0, Math.random() * 0.4);
      src.stop(t0 + dur + 0.06);
    }

    // --- игровые звуки -------------------------------------------------
    gun() {
      if (!this.ctx || this.muted) return;
      const now = this.ctx.currentTime;
      if (now - this.lastGun < 0.05) return;
      this.lastGun = now;
      const p = 0.9 + Math.random() * 0.2;
      this._noise({ type: 'bandpass', f0: 1500 * p, f1: 520 * p, q: 0.75, dur: 0.075, vol: 0.2, attack: 0.002 });
      this._noise({ type: 'highpass', f0: 3400, dur: 0.028, vol: 0.07, attack: 0.001 });
      this._tone({ type: 'square', f0: 165 * p, f1: 62 * p, dur: 0.055, vol: 0.055, lp: 900 });
    }

    enemyGun() {
      if (!this.ctx || this.muted) return;
      const p = 0.9 + Math.random() * 0.2;
      this._tone({ type: 'sawtooth', f0: 420 * p, f1: 130 * p, dur: 0.09, vol: 0.045, lp: 1400 });
      this._noise({ type: 'bandpass', f0: 900 * p, f1: 400, q: 1.0, dur: 0.07, vol: 0.05 });
    }

    hit() {
      if (!this.ctx || this.muted) return;
      const now = this.ctx.currentTime;
      if (now - this.lastHit < 0.045) return;
      this.lastHit = now;
      const p = 0.85 + Math.random() * 0.3;
      this._tone({ type: 'triangle', f0: 1650 * p, f1: 780 * p, dur: 0.05, vol: 0.05, attack: 0.002 });
      this._noise({ type: 'highpass', f0: 2600, dur: 0.03, vol: 0.045, attack: 0.001 });
    }

    explosion(size = 1) {
      if (!this.ctx || this.muted) return;
      size = clamp(size, 0.4, 2.4);
      const d = 0.35 + 0.42 * size;
      this._noise({ type: 'lowpass', f0: 2400, f1: 70, q: 0.6, dur: d + 0.25, vol: 0.42, attack: 0.006 });
      this._noise({ type: 'bandpass', f0: 480, f1: 110, q: 0.7, dur: d, vol: 0.3, attack: 0.005 });
      this._tone({ type: 'sine', f0: 125, f1: 30, dur: d + 0.1, vol: 0.42, attack: 0.005 });
      this._tone({ type: 'triangle', f0: 70, f1: 24, dur: d + 0.25, vol: 0.22, attack: 0.01, delay: 0.015 });
      for (let i = 0; i < 3; i++) {
        this._noise({ type: 'highpass', f0: 2200 + Math.random() * 1600, dur: 0.035, vol: 0.05 * size, delay: 0.06 + Math.random() * 0.22 });
      }
    }

    missileLaunch() {
      if (!this.ctx || this.muted) return;
      this._noise({ type: 'bandpass', f0: 300, f1: 2800, q: 0.9, dur: 0.55, vol: 0.24, attack: 0.03 });
      this._noise({ type: 'lowpass', f0: 1300, f1: 180, q: 0.6, dur: 0.22, vol: 0.16, attack: 0.004 });
      this._tone({ type: 'sawtooth', f0: 90, f1: 240, dur: 0.5, vol: 0.06, lp: 900, attack: 0.03 });
    }

    playerHit() {
      if (!this.ctx || this.muted) return;
      this._noise({ type: 'lowpass', f0: 1700, f1: 160, q: 0.7, dur: 0.28, vol: 0.34, attack: 0.003 });
      this._tone({ type: 'sawtooth', f0: 210, f1: 55, dur: 0.3, vol: 0.16, lp: 700, attack: 0.004 });
      this._tone({ type: 'square', f0: 920, f1: 920, dur: 0.055, vol: 0.03, delay: 0.05 });
      this._tone({ type: 'square', f0: 920, f1: 920, dur: 0.055, vol: 0.03, delay: 0.15 });
    }

    flak() {
      if (!this.ctx || this.muted) return;
      this._noise({ type: 'bandpass', f0: 1400, f1: 300, q: 0.6, dur: 0.22, vol: 0.22, attack: 0.003 });
      this._tone({ type: 'sine', f0: 150, f1: 55, dur: 0.2, vol: 0.2 });
    }

    siren() {
      if (!this.ctx || this.muted) return;
      this._tone({ type: 'sawtooth', f0: 480, f1: 760, dur: 0.28, vol: 0.05, lp: 1800, attack: 0.03 });
      this._tone({ type: 'sawtooth', f0: 760, f1: 480, dur: 0.28, vol: 0.05, lp: 1800, delay: 0.28, attack: 0.01 });
      this._tone({ type: 'sawtooth', f0: 480, f1: 760, dur: 0.28, vol: 0.05, lp: 1800, delay: 0.56, attack: 0.03 });
    }

    start() {
      if (!this.ctx || this.muted) return;
      const notes = [440, 554.37, 659.25, 880];
      notes.forEach((f, i) => {
        this._tone({ type: 'triangle', f0: f, f1: f, dur: 0.16, vol: 0.09, delay: i * 0.085, attack: 0.01 });
        this._tone({ type: 'sine', f0: f * 2, f1: f * 2, dur: 0.12, vol: 0.03, delay: i * 0.085, attack: 0.01 });
      });
      this._noise({ type: 'bandpass', f0: 500, f1: 3200, q: 0.8, dur: 0.5, vol: 0.12, attack: 0.1 });
    }

    gameOver() {
      if (!this.ctx || this.muted) return;
      const seq = [392, 329.63, 261.63, 196, 146.83];
      seq.forEach((f, i) => {
        this._tone({ type: 'triangle', f0: f, f1: f * 0.99, dur: 0.5, vol: 0.1, delay: 0.25 + i * 0.19, lp: 1200, attack: 0.02 });
        this._tone({ type: 'sawtooth', f0: f / 2, f1: f / 2, dur: 0.5, vol: 0.045, delay: 0.25 + i * 0.19, lp: 600, attack: 0.03 });
      });
    }

    ui() {
      if (!this.ctx || this.muted) return;
      this._tone({ type: 'sine', f0: 620, f1: 880, dur: 0.09, vol: 0.06, attack: 0.004 });
    }

    pause() {
      if (!this.ctx || this.muted) return;
      this._tone({ type: 'sine', f0: 700, f1: 420, dur: 0.14, vol: 0.06, attack: 0.005 });
    }
  }

  /* =====================================================================
   *  ГРАФИКА — спрайты самолётов, ПВО и частиц рисуются векторно один раз
   *  в offscreen-canvas (с запасом чёткости ×3), затем только блитятся.
   * ===================================================================== */

  function makeSprite(w, h, ox, oy, res, draw) {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.ceil(w * res));
    c.height = Math.max(1, Math.ceil(h * res));
    const g = c.getContext('2d');
    g.setTransform(res, 0, 0, res, ox * res, oy * res);
    g.lineJoin = 'round';
    g.lineCap = 'round';
    draw(g);
    const flash = document.createElement('canvas');
    flash.width = c.width;
    flash.height = c.height;
    const fg = flash.getContext('2d');
    fg.drawImage(c, 0, 0);
    fg.globalCompositeOperation = 'source-in';
    fg.fillStyle = '#ffffff';
    fg.fillRect(0, 0, flash.width, flash.height);
    return { canvas: c, flash, w, h, ox, oy };
  }

  function makePuff(c0, c1, c2) {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d');
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, c0);
    gr.addColorStop(0.45, c1);
    gr.addColorStop(1, c2);
    g.fillStyle = gr;
    g.fillRect(0, 0, 64, 64);
    return c;
  }

  function pathPts(g, pts, close) {
    g.beginPath();
    g.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]);
    if (close !== false) g.closePath();
  }
  function poly(g, pts, fill, stroke, lw) {
    pathPts(g, pts);
    if (fill) { g.fillStyle = fill; g.fill(); }
    if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw || 2; g.stroke(); }
  }
  function lin(g, x0, y0, x1, y1, stops) {
    const gr = g.createLinearGradient(x0, y0, x1, y1);
    for (let i = 0; i < stops.length; i++) gr.addColorStop(stops[i][0], stops[i][1]);
    return gr;
  }
  function starPath(g, cx, cy, r, rot) {
    g.beginPath();
    for (let i = 0; i < 10; i++) {
      const rr = i % 2 ? r * 0.4 : r;
      const a = (rot || 0) - Math.PI / 2 + i * Math.PI / 5;
      const x = cx + Math.cos(a) * rr;
      const y = cy + Math.sin(a) * rr;
      if (i) g.lineTo(x, y); else g.moveTo(x, y);
    }
    g.closePath();
  }

  // ------------------------- Игрок: «Сокол» -------------------------
  function drawPlayerArt(g) {
    const OUT = '#0b2136';

    // дальнее (верхнее) крыло — освещено луной
    const upper = [[32, -6], [16, -14], [-6, -56], [-30, -54], [-2, -11], [2, -6]];
    poly(g, upper, lin(g, 20, -8, -24, -56, [[0, '#f2f9fe'], [0.55, '#c1dcef'], [1, '#88adca']]), null, 0);
    g.save();
    pathPts(g, upper);
    g.clip();
    g.fillStyle = '#ff8a3c';
    g.fillRect(-60, -60, 70, 20);
    g.fillStyle = 'rgba(255,255,255,.9)';
    g.fillRect(-60, -41, 70, 4);
    g.strokeStyle = 'rgba(11,33,54,.16)';
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(22, -10);
    g.lineTo(-12, -44);
    g.stroke();
    g.restore();
    poly(g, upper, null, OUT, 2);
    g.strokeStyle = 'rgba(255,255,255,.7)';
    g.lineWidth = 1.4;
    g.beginPath();
    g.moveTo(31, -8);
    g.lineTo(16, -15);
    g.lineTo(-5, -55);
    g.stroke();

    // ближнее (нижнее) крыло — в тени, бирюзовое
    const lower = [[38, 7], [22, 16], [-2, 63], [-30, 58], [-10, 14], [2, 5]];
    poly(g, lower, lin(g, 20, 8, -16, 62, [[0, '#4a9cb6'], [0.5, '#26697f'], [1, '#123a50']]), null, 0);
    g.save();
    pathPts(g, lower);
    g.clip();
    g.fillStyle = '#ff8a3c';
    g.fillRect(-60, 46, 110, 26);
    g.fillStyle = 'rgba(255,255,255,.88)';
    g.fillRect(-60, 42, 110, 4);
    g.strokeStyle = 'rgba(8,30,50,.22)';
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(28, 12);
    g.lineTo(-8, 44);
    g.stroke();
    g.fillStyle = 'rgba(255,170,90,.14)';
    g.fillRect(0, 12, 10, 60);
    g.restore();
    poly(g, lower, null, OUT, 2);
    g.strokeStyle = 'rgba(190,235,255,.5)';
    g.lineWidth = 1.4;
    g.beginPath();
    g.moveTo(37, 9);
    g.lineTo(22, 17);
    g.lineTo(-1, 61);
    g.stroke();

    // киль
    const fin = [[-40, -5], [-56, -42], [-70, -44], [-66, -6]];
    poly(g, fin, lin(g, -50, -10, -66, -44, [[0, '#ffa353'], [0.6, '#ff7a2f'], [1, '#d94f1a']]), null, 0);
    g.save();
    pathPts(g, fin);
    g.clip();
    g.fillStyle = 'rgba(255,255,255,.92)';
    g.fillRect(-90, -37, 60, 4.5);
    g.fillStyle = 'rgba(120,30,0,.16)';
    g.fillRect(-90, -44, 60, 8);
    g.restore();
    poly(g, fin, null, OUT, 2);
    g.beginPath();
    g.arc(-57.5, -24, 5.4, 0, TAU);
    g.fillStyle = '#f5fbff';
    g.fill();
    g.beginPath();
    g.arc(-57.5, -24, 3.1, 0, TAU);
    g.fillStyle = '#159e93';
    g.fill();
    g.strokeStyle = 'rgba(11,33,54,.55)';
    g.lineWidth = 1;
    g.beginPath();
    g.arc(-57.5, -24, 5.4, 0, TAU);
    g.stroke();

    // стабилизатор
    const stab = [[-42, 2], [-60, 13], [-82, 24], [-71, 27], [-36, 8]];
    poly(g, stab, lin(g, -40, 4, -72, 24, [[0, '#2f7c97'], [1, '#143d53']]), null, 0);
    g.save();
    pathPts(g, stab);
    g.clip();
    g.fillStyle = '#ff8a3c';
    g.fillRect(-100, 18, 80, 14);
    g.restore();
    poly(g, stab, null, OUT, 2);

    // фюзеляж
    const fus = (c) => {
      c.beginPath();
      c.moveTo(78, 0);
      c.bezierCurveTo(68, -6, 56, -10, 40, -11);
      c.bezierCurveTo(18, -13, -8, -12, -30, -9);
      c.bezierCurveTo(-48, -7, -64, -4, -76, -1.5);
      c.lineTo(-76, 2.5);
      c.bezierCurveTo(-62, 6, -42, 9, -20, 11);
      c.bezierCurveTo(4, 13, 30, 12, 48, 9);
      c.bezierCurveTo(62, 6, 72, 3, 78, 0);
      c.closePath();
    };
    fus(g);
    g.fillStyle = lin(g, 0, -13, 0, 13, [[0, '#ffffff'], [0.3, '#f2f8fd'], [0.55, '#d5e6f4'], [0.8, '#a5c2dc'], [1, '#7d9fbd']]);
    g.fill();
    g.save();
    g.clip();
    g.fillStyle = lin(g, 0, 5, 0, 13, [[0, '#27cdb7'], [1, '#0b8a84']]);
    g.fillRect(-90, 6.6, 190, 12);
    poly(g, [[49, -14], [57, -14], [66, 14], [58, 14]], '#ff8a3c');
    poly(g, [[-35, -14], [-29, -14], [-40, 14], [-46, 14]], '#ff8a3c');
    g.fillStyle = lin(g, 0, 5, 0, 13, [[0, 'rgba(255,150,80,0)'], [1, 'rgba(255,140,70,.2)']]);
    g.fillRect(-90, 5, 190, 8);
    g.strokeStyle = 'rgba(11,33,54,.14)';
    g.lineWidth = 1;
    [10, -18, -40].forEach((x) => {
      g.beginPath();
      g.moveTo(x, -14);
      g.lineTo(x, 14);
      g.stroke();
    });
    g.restore();
    fus(g);
    g.strokeStyle = OUT;
    g.lineWidth = 2;
    g.stroke();
    g.strokeStyle = 'rgba(255,255,255,.85)';
    g.lineWidth = 1.6;
    g.beginPath();
    g.moveTo(66, -6.5);
    g.bezierCurveTo(50, -10.5, 30, -13, 6, -12.5);
    g.stroke();

    // фонарь кабины
    const can = (c) => {
      c.beginPath();
      c.moveTo(4, -10);
      c.bezierCurveTo(10, -20.5, 30, -23.5, 42.5, -15);
      c.bezierCurveTo(38, -8, 22, -7, 4, -10);
      c.closePath();
    };
    can(g);
    g.fillStyle = lin(g, 10, -22, 30, -6, [[0, '#e3f6ff'], [0.35, '#74b9ec'], [0.7, '#1d5189'], [1, '#0c2646']]);
    g.fill();
    g.save();
    g.clip();
    g.beginPath();
    g.arc(24, -12.5, 4.8, 0, TAU);
    g.fillStyle = '#1d3450';
    g.fill();
    g.beginPath();
    g.ellipse(27.5, -12.5, 3.2, 2.2, -0.3, 0, TAU);
    g.fillStyle = 'rgba(8,18,34,.92)';
    g.fill();
    g.strokeStyle = 'rgba(255,255,255,.8)';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(11, -16.5);
    g.quadraticCurveTo(20, -21.5, 35, -18.5);
    g.stroke();
    g.restore();
    can(g);
    g.strokeStyle = OUT;
    g.lineWidth = 1.7;
    g.stroke();
    g.lineWidth = 1.2;
    g.beginPath();
    g.moveTo(26, -21.2);
    g.lineTo(25, -9.6);
    g.stroke();

    // обтекатель винта
    g.beginPath();
    g.moveTo(76, -4.6);
    g.quadraticCurveTo(86, -3.8, 93, 0);
    g.quadraticCurveTo(86, 3.8, 76, 4.6);
    g.closePath();
    g.fillStyle = lin(g, 76, -4, 76, 4, [[0, '#ffc680'], [0.5, '#ff8a3c'], [1, '#c9461a']]);
    g.fill();
    g.strokeStyle = OUT;
    g.lineWidth = 1.6;
    g.stroke();
    g.beginPath();
    g.arc(93.2, 0, 3.1, 0, TAU);
    g.fillStyle = '#2a3648';
    g.fill();
    g.beginPath();
    g.arc(92.2, -1, 1.1, 0, TAU);
    g.fillStyle = 'rgba(200,225,255,.7)';
    g.fill();

    // выхлопное сопло (огонёк добавляется при рендере)
    g.beginPath();
    g.ellipse(-63, 1.8, 5, 2.4, 0.08, 0, TAU);
    g.fillStyle = '#132437';
    g.fill();
    g.beginPath();
    g.ellipse(-62, 1.8, 3.2, 1.3, 0.08, 0, TAU);
    g.fillStyle = 'rgba(255,150,70,.55)';
    g.fill();
  }

  // ------------------------- Враг: истребитель -------------------------
  function drawEnemyFighterArt(g) {
    const OUT = '#060b15';
    const up = [[30, -6], [12, -14], [-12, -49], [-36, -46], [-4, -12], [0, -6]];
    poly(g, up, lin(g, 20, -8, -28, -48, [[0, '#5f6f8e'], [0.5, '#3b4761'], [1, '#232c40']]), null, 0);
    g.save();
    pathPts(g, up);
    g.clip();
    g.fillStyle = '#e0352b';
    g.fillRect(-60, -56, 50, 22);
    g.fillStyle = 'rgba(255,255,255,.14)';
    g.fillRect(-60, -36, 50, 2.5);
    g.restore();
    poly(g, up, null, OUT, 2);

    const fin = [[-38, -5], [-54, -40], [-69, -42], [-66, -6]];
    poly(g, fin, lin(g, -50, -8, -64, -42, [[0, '#4f5e7c'], [1, '#1a2231']]), null, 0);
    g.save();
    pathPts(g, fin);
    g.clip();
    g.fillStyle = '#e0352b';
    g.fillRect(-90, -48, 60, 14);
    g.restore();
    poly(g, fin, null, OUT, 2);
    starPath(g, -60.5, -19.5, 6.4, -0.28);
    g.fillStyle = '#ff3d31';
    g.fill();
    g.strokeStyle = 'rgba(255,255,255,.3)';
    g.lineWidth = 0.8;
    g.stroke();

    const stab = [[-40, 2], [-58, 14], [-78, 23], [-68, 26], [-34, 8]];
    poly(g, stab, lin(g, -40, 4, -70, 24, [[0, '#3e4b65'], [1, '#182030']]), null, 0);
    g.save();
    pathPts(g, stab);
    g.clip();
    g.fillStyle = '#e0352b';
    g.fillRect(-100, 17, 80, 14);
    g.restore();
    poly(g, stab, null, OUT, 2);

    // подвесная ракета
    g.save();
    g.translate(-8, 27);
    g.rotate(0.3);
    rrPath(g, -17, -3.2, 32, 6.4, 3);
    g.fillStyle = '#cfdbe8';
    g.fill();
    g.strokeStyle = OUT;
    g.lineWidth = 1.4;
    g.stroke();
    g.beginPath();
    g.moveTo(15, -3.2);
    g.lineTo(23, 0);
    g.lineTo(15, 3.2);
    g.closePath();
    g.fillStyle = '#e0352b';
    g.fill();
    g.fillStyle = '#3e4b65';
    g.fillRect(-17, -4.6, 4, 9.2);
    g.restore();

    const fus = (c) => {
      c.beginPath();
      c.moveTo(80, 0);
      c.bezierCurveTo(72, -5, 58, -9, 44, -10);
      c.bezierCurveTo(22, -12, -4, -11, -28, -8);
      c.bezierCurveTo(-46, -6, -62, -3, -76, -1.5);
      c.lineTo(-78, 2.5);
      c.bezierCurveTo(-64, 6, -44, 9, -22, 11);
      c.bezierCurveTo(2, 12.5, 28, 12, 46, 9);
      c.bezierCurveTo(62, 6, 73, 3, 80, 0);
      c.closePath();
    };
    fus(g);
    g.fillStyle = lin(g, 0, -12, 0, 12, [[0, '#8796b4'], [0.28, '#505e7c'], [0.6, '#2e374c'], [0.85, '#1a2131'], [1, '#11161f']]);
    g.fill();
    g.save();
    g.clip();
    poly(g, [[55, -14], [64, -14], [71, 12], [62, 12]], '#e0352b');
    poly(g, [[-34, -14], [-28, -14], [-38, 14], [-45, 14]], '#e0352b');
    g.fillStyle = 'rgba(6,10,18,.35)';
    g.fillRect(-90, -14, 190, 5);
    g.strokeStyle = 'rgba(6,10,18,.3)';
    g.lineWidth = 1;
    [-4, -26].forEach((x) => {
      g.beginPath();
      g.moveTo(x, -14);
      g.lineTo(x, 14);
      g.stroke();
    });
    g.restore();
    fus(g);
    g.strokeStyle = OUT;
    g.lineWidth = 2;
    g.stroke();
    g.strokeStyle = 'rgba(190,215,255,.4)';
    g.lineWidth = 1.3;
    g.beginPath();
    g.moveTo(66, -7);
    g.bezierCurveTo(50, -11, 28, -12.5, 4, -11.2);
    g.stroke();

    starPath(g, -10, -0.5, 5.2, -0.15);
    g.fillStyle = '#ff3d31';
    g.fill();

    g.beginPath();
    g.ellipse(2, 5.2, 10.5, 3.6, 0.12, 0, TAU);
    g.fillStyle = '#080d16';
    g.fill();
    g.strokeStyle = 'rgba(120,145,185,.5)';
    g.lineWidth = 1;
    g.stroke();

    const can = (c) => {
      c.beginPath();
      c.moveTo(10, -9.5);
      c.bezierCurveTo(16, -19.5, 33, -21.5, 43.5, -13.5);
      c.bezierCurveTo(38, -7, 22, -6, 10, -9.5);
      c.closePath();
    };
    can(g);
    g.fillStyle = lin(g, 14, -20, 32, -6, [[0, '#ffd6bf'], [0.35, '#d4654f'], [0.7, '#5f2029'], [1, '#200b14']]);
    g.fill();
    g.save();
    g.clip();
    g.beginPath();
    g.arc(27, -12.5, 4.2, 0, TAU);
    g.fillStyle = '#2a1016';
    g.fill();
    g.strokeStyle = 'rgba(255,235,220,.7)';
    g.lineWidth = 1.8;
    g.beginPath();
    g.moveTo(16, -16);
    g.quadraticCurveTo(25, -20.5, 37, -17.5);
    g.stroke();
    g.restore();
    can(g);
    g.strokeStyle = OUT;
    g.lineWidth = 1.7;
    g.stroke();

    g.strokeStyle = '#9fb2c8';
    g.lineWidth = 1.3;
    g.beginPath();
    g.moveTo(80, 1);
    g.lineTo(91, 1);
    g.stroke();
  }

  // ------------------------- Враг: бомбардировщик -------------------------
  function drawNacelle(g, x, y, rot, OUT) {
    g.save();
    g.translate(x, y);
    g.rotate(rot);
    rrPath(g, -26, -9, 50, 18, 8);
    g.fillStyle = lin(g, 0, -9, 0, 9, [[0, '#87947e'], [0.5, '#55614f'], [1, '#2b3329']]);
    g.fill();
    g.strokeStyle = OUT;
    g.lineWidth = 2;
    g.stroke();
    g.fillStyle = '#0c120e';
    g.beginPath();
    g.ellipse(-24, 0, 4.5, 7.5, 0, 0, TAU);
    g.fill();
    g.beginPath();
    g.moveTo(24, -6);
    g.quadraticCurveTo(32, -3, 34, 0);
    g.quadraticCurveTo(32, 3, 24, 6);
    g.closePath();
    g.fillStyle = '#d7e0e8';
    g.fill();
    g.strokeStyle = OUT;
    g.lineWidth = 1.6;
    g.stroke();
    g.fillStyle = 'rgba(225,238,252,0.13)';
    g.beginPath();
    g.ellipse(34, 0, 4.5, 24, 0, 0, TAU);
    g.fill();
    g.strokeStyle = 'rgba(225,238,252,0.3)';
    g.lineWidth = 1.2;
    g.stroke();
    g.strokeStyle = 'rgba(20,30,36,0.5)';
    g.lineWidth = 1.8;
    g.beginPath();
    g.moveTo(34, -22);
    g.lineTo(34, 22);
    g.stroke();
    g.restore();
  }

  function drawEnemyBomberArt(g) {
    const OUT = '#070c10';
    const up = [[32, -7], [14, -15], [-20, -60], [-50, -58], [-8, -12], [-2, -7]];
    poly(g, up, lin(g, 20, -10, -40, -58, [[0, '#7a8a74'], [0.5, '#4d5a48'], [1, '#2a3329']]), null, 0);
    g.save();
    pathPts(g, up);
    g.clip();
    g.fillStyle = '#c9342b';
    g.fillRect(-70, -64, 70, 15);
    g.fillStyle = 'rgba(255,255,255,.14)';
    g.fillRect(-70, -49, 70, 2.5);
    g.strokeStyle = 'rgba(7,12,16,.3)';
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(20, -14);
    g.lineTo(-20, -52);
    g.stroke();
    g.restore();
    poly(g, up, null, OUT, 2.4);
    drawNacelle(g, -12, -30, -0.76, OUT);

    const low = [[36, 8], [20, 17], [-12, 69], [-46, 65], [-4, 13], [2, 5]];
    poly(g, low, lin(g, 24, 10, -22, 66, [[0, '#66735f'], [0.5, '#3e493a'], [1, '#1e2620']]), null, 0);
    g.save();
    pathPts(g, low);
    g.clip();
    g.fillStyle = '#c9342b';
    g.fillRect(-70, 52, 90, 20);
    g.fillStyle = 'rgba(255,255,255,.12)';
    g.fillRect(-70, 48, 90, 2.5);
    g.restore();
    poly(g, low, null, OUT, 2.4);
    drawNacelle(g, 12, 34, 0.72, OUT);

    const fin = [[-38, -6], [-54, -46], [-78, -48], [-68, -6]];
    poly(g, fin, lin(g, -50, -8, -70, -46, [[0, '#5d6957'], [1, '#1f271f']]), null, 0);
    g.save();
    pathPts(g, fin);
    g.clip();
    g.fillStyle = '#c9342b';
    g.fillRect(-100, -56, 70, 15);
    g.restore();
    poly(g, fin, null, OUT, 2.4);
    starPath(g, -63.5, -22, 7.4, -0.22);
    g.fillStyle = '#ff3d31';
    g.fill();
    g.strokeStyle = 'rgba(255,255,255,.32)';
    g.lineWidth = 0.9;
    g.stroke();

    const stab = [[-44, 2], [-64, 15], [-90, 27], [-78, 31], [-38, 8]];
    poly(g, stab, lin(g, -42, 4, -76, 26, [[0, '#4c5847'], [1, '#1c231c']]), null, 0);
    g.save();
    pathPts(g, stab);
    g.clip();
    g.fillStyle = '#c9342b';
    g.fillRect(-110, 20, 90, 16);
    g.restore();
    poly(g, stab, null, OUT, 2.4);

    const fus = (c) => {
      c.beginPath();
      c.moveTo(84, 0);
      c.bezierCurveTo(76, -8, 60, -13, 42, -14);
      c.bezierCurveTo(16, -16, -12, -14, -36, -10);
      c.bezierCurveTo(-52, -8, -68, -5, -82, -2);
      c.lineTo(-82, 3);
      c.bezierCurveTo(-68, 8, -48, 12, -24, 14);
      c.bezierCurveTo(4, 16, 32, 15, 52, 11);
      c.bezierCurveTo(66, 8, 78, 4, 84, 0);
      c.closePath();
    };
    fus(g);
    g.fillStyle = lin(g, 0, -15, 0, 15, [[0, '#a5b09a'], [0.28, '#75816d'], [0.58, '#4a5544'], [0.84, '#2b3329'], [1, '#181d18']]);
    g.fill();
    g.save();
    g.clip();
    poly(g, [[58, -16], [67, -16], [76, 16], [67, 16]], '#c9342b');
    poly(g, [[-34, -16], [-27, -16], [-38, 16], [-46, 16]], '#c9342b');
    g.fillStyle = 'rgba(30,42,30,.35)';
    g.beginPath();
    g.ellipse(4, 3, 22, 8, -0.15, 0, TAU);
    g.fill();
    g.beginPath();
    g.ellipse(-48, -2, 16, 7, 0.2, 0, TAU);
    g.fill();
    g.fillStyle = 'rgba(170,180,150,.18)';
    g.beginPath();
    g.ellipse(30, -5, 16, 5, 0.1, 0, TAU);
    g.fill();
    g.strokeStyle = 'rgba(7,12,16,.25)';
    g.lineWidth = 1;
    [12, -16, -44].forEach((x) => {
      g.beginPath();
      g.moveTo(x, -16);
      g.lineTo(x, 16);
      g.stroke();
    });
    g.restore();
    fus(g);
    g.strokeStyle = OUT;
    g.lineWidth = 2.4;
    g.stroke();
    g.strokeStyle = 'rgba(220,235,210,.4)';
    g.lineWidth = 1.4;
    g.beginPath();
    g.moveTo(70, -8.5);
    g.bezierCurveTo(52, -13, 28, -15, 4, -14);
    g.stroke();

    // носовая турель
    g.beginPath();
    g.arc(64, 8.5, 6.5, 0, TAU);
    g.fillStyle = '#5a6654';
    g.fill();
    g.strokeStyle = OUT;
    g.lineWidth = 1.6;
    g.stroke();
    g.strokeStyle = '#9fb2c8';
    g.lineWidth = 2.2;
    g.beginPath();
    g.moveTo(68, 9.5);
    g.lineTo(84, 10.5);
    g.stroke();

    const can = (c) => {
      c.beginPath();
      c.moveTo(26, -13.5);
      c.bezierCurveTo(32, -22.5, 48, -22.5, 56, -13.5);
      c.bezierCurveTo(52, -9, 34, -8.5, 26, -13.5);
      c.closePath();
    };
    can(g);
    g.fillStyle = lin(g, 30, -22, 46, -9, [[0, '#ffe1c8'], [0.35, '#e08a5a'], [0.7, '#6d3a26'], [1, '#26120c']]);
    g.fill();
    g.save();
    g.clip();
    g.strokeStyle = 'rgba(255,240,220,.65)';
    g.lineWidth = 1.8;
    g.beginPath();
    g.moveTo(32, -18);
    g.quadraticCurveTo(42, -21.5, 52, -18);
    g.stroke();
    g.restore();
    can(g);
    g.strokeStyle = OUT;
    g.lineWidth = 1.7;
    g.stroke();
    g.beginPath();
    g.moveTo(41, -21.8);
    g.lineTo(41, -9.8);
    g.lineWidth = 1.3;
    g.stroke();

    g.strokeStyle = 'rgba(160,180,200,.6)';
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(6, -14);
    g.lineTo(2, -26);
    g.stroke();
  }

  // ------------------------- Враг: дрон-перехватчик -------------------------
  function drawDroneArt(g) {
    const OUT = '#070c16';
    const wUp = [[10, -8], [-16, -42], [-36, -38], [-8, -6]];
    poly(g, wUp, lin(g, 8, -8, -30, -40, [[0, '#55627e'], [1, '#1b2233']]), OUT, 1.9);
    g.strokeStyle = '#ff4a3a';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(-15, -41);
    g.lineTo(-35, -37);
    g.stroke();
    const wDn = [[12, 8], [-10, 40], [-30, 36], [-6, 6]];
    poly(g, wDn, lin(g, 10, 8, -24, 38, [[0, '#4a5670'], [1, '#181f2e']]), OUT, 1.9);
    g.strokeStyle = '#ff4a3a';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(-9, 39);
    g.lineTo(-29, 35);
    g.stroke();
    g.strokeStyle = '#8fa2be';
    g.lineWidth = 1.4;
    g.beginPath();
    g.moveTo(-28, -4);
    g.lineTo(-44, -13);
    g.stroke();
    g.beginPath();
    g.arc(-44, -13, 1.8, 0, TAU);
    g.fillStyle = '#ff6a5a';
    g.fill();
    const body = [[42, 0], [22, -11], [-12, -13], [-36, -5], [-36, 5], [-12, 13], [22, 11]];
    poly(g, body, lin(g, 20, -12, 20, 12, [[0, '#73809c'], [0.45, '#38435a'], [1, '#10151f']]), null, 0);
    g.save();
    pathPts(g, body);
    g.clip();
    g.fillStyle = '#e0352b';
    g.fillRect(24, -14, 8, 28);
    g.fillStyle = 'rgba(6,10,18,.3)';
    g.fillRect(-40, -14, 80, 6);
    g.restore();
    poly(g, body, null, OUT, 2);
    g.beginPath();
    g.arc(28, 0, 4.6, 0, TAU);
    g.fillStyle = '#ff4a3a';
    g.fill();
    g.beginPath();
    g.arc(28, 0, 2.1, 0, TAU);
    g.fillStyle = '#ffe9d6';
    g.fill();
  }

  // ------------------------- Наземная ПВО -------------------------
  function drawPvoArt(g) {
    const OUT = '#08111f';
    const base = [[-40, 30], [40, 30], [31, 12], [-31, 12]];
    poly(g, base, lin(g, 0, 12, 0, 30, [[0, '#4a5670'], [0.5, '#2b3448'], [1, '#151c2b']]), OUT, 2);
    g.strokeStyle = 'rgba(8,17,31,.5)';
    g.lineWidth = 1;
    for (let x = -24; x <= 24; x += 12) {
      g.beginPath();
      g.moveTo(x, 12);
      g.lineTo(x * 1.12, 30);
      g.stroke();
    }
    g.strokeStyle = '#e9f2fc';
    g.lineWidth = 4.2;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(-27, 13);
    g.quadraticCurveTo(-8, 9.5, 10, 12);
    g.stroke();
    g.strokeStyle = 'rgba(160,190,225,.8)';
    g.lineWidth = 1.4;
    g.beginPath();
    g.moveTo(-30, 16.5);
    g.lineTo(30, 16.5);
    g.stroke();

    g.beginPath();
    g.arc(0, -2, 17, Math.PI, 0);
    g.closePath();
    g.fillStyle = lin(g, 0, -19, 0, -2, [[0, '#8e9cb6'], [0.5, '#56637c'], [1, '#2a3346']]);
    g.fill();
    g.strokeStyle = OUT;
    g.lineWidth = 2;
    g.stroke();
    g.strokeStyle = 'rgba(210,230,255,.55)';
    g.lineWidth = 1.6;
    g.beginPath();
    g.arc(0, -2, 12.5, Math.PI * 1.15, Math.PI * 1.55);
    g.stroke();
    rrPath(g, -6, -17, 12, 5, 2.5);
    g.fillStyle = '#1b2537';
    g.fill();
    starPath(g, 22, 20, 4.6, -0.2);
    g.fillStyle = '#e2392e';
    g.fill();
    g.strokeStyle = '#eef5fd';
    g.lineWidth = 3;
    g.beginPath();
    g.arc(0, -2, 17.5, Math.PI * 1.1, Math.PI * 1.45);
    g.stroke();
  }

  function buildArt() {
    const RES = 3;
    return {
      player: makeSprite(220, 170, 110, 92, RES, drawPlayerArt),
      fighter: makeSprite(210, 160, 105, 82, RES, drawEnemyFighterArt),
      bomber: makeSprite(210, 170, 105, 88, RES, drawEnemyBomberArt),
      drone: makeSprite(110, 104, 55, 58, RES, drawDroneArt),
      pvo: makeSprite(100, 80, 50, 44, RES, drawPvoArt),
      puffs: {
        smokeWhite: makePuff('rgba(232,241,252,0.9)', 'rgba(198,216,238,0.42)', 'rgba(180,200,230,0)'),
        smokeDark: makePuff('rgba(96,104,122,0.85)', 'rgba(52,58,72,0.45)', 'rgba(30,34,44,0)'),
        fireHot: makePuff('rgba(255,252,232,1)', 'rgba(255,190,84,0.82)', 'rgba(255,110,30,0)'),
        fire: makePuff('rgba(255,206,110,0.95)', 'rgba(255,116,40,0.66)', 'rgba(160,30,10,0)'),
        glow: makePuff('rgba(255,255,255,1)', 'rgba(170,214,255,0.34)', 'rgba(120,180,255,0)'),
      },
    };
  }

  /* =====================================================================
   *  ФОН — ночное небо, луна, звёзды, дальний и ближний город, домики,
   *  ёлки, снег. Рисуется один раз в offscreen-canvas при старте/ресайзе.
   * ===================================================================== */

  // ------------------------- тема оформления боя: сезон + время суток (как на экране входа)
  function getAviaTheme(d) {
    var now = d || new Date();
    var m = now.getMonth(), h = now.getHours();
    var season = (m === 11 || m === 0 || m === 1) ? 'winter' : (m <= 4 ? 'spring' : (m <= 7 ? 'summer' : 'autumn'));
    var period = (h >= 5 && h < 11) ? 'morning' : (h >= 11 && h < 17) ? 'day' : (h >= 17 && h < 22) ? 'evening' : 'night';
    var night = period === 'night' || period === 'evening';
    var T = { season: season, period: period, night: night };
    var SKY = {
      winter: {
        night: ['#04091b', '#071732', '#0c2547', '#143a64', '#20527e'],
        evening: ['#131c44', '#322f6b', '#6b4682', '#c96b6e', '#f29a62'],
        morning: ['#6fa8e0', '#93bfea', '#c2dcf3', '#f2d9c8', '#ffe9c8'],
        day: ['#4f97de', '#6fb0e8', '#9ccbf2', '#cbe4f7', '#e9f4fb']
      },
      spring: {
        night: ['#050f24', '#0b1f3f', '#122f56', '#1c4068', '#2a5478'],
        evening: ['#1d2a5a', '#4d3f78', '#94507f', '#e8846a', '#f7a86e'],
        morning: ['#6ea9e2', '#9cc8ee', '#c9e2f7', '#ffe3d8', '#fff0da'],
        day: ['#4d9be6', '#72b6ee', '#a3d3f6', '#d4eafb', '#eef8ff']
      },
      summer: {
        night: ['#04122a', '#082244', '#0e3258', '#16456e', '#225a80'],
        evening: ['#1b2760', '#453b82', '#a04b7c', '#f08a5c', '#ffb070'],
        morning: ['#5fa4e6', '#8fc4f2', '#bfe0f8', '#ffeed6', '#fff6dd'],
        day: ['#3f90e2', '#63acee', '#93cbf6', '#c8e8fb', '#e9f7ff']
      },
      autumn: {
        night: ['#070f22', '#101b36', '#1a2946', '#263554', '#32425e'],
        evening: ['#24285a', '#5e3f76', '#a35a6e', '#ea8a58', '#f6b26a'],
        morning: ['#7ba3d4', '#a9c1e0', '#d6d6e2', '#ffe0c2', '#ffeccd'],
        day: ['#6b98cd', '#93b8e0', '#bfd6ec', '#e8e3d6', '#f7ede0']
      }
    };
    T.sky = SKY[season][period];
    T.warmglow = period === 'evening' ? 0.34 : period === 'night' ? 0.16 : period === 'morning' ? 0.14 : 0.10;
    T.glowCol = night ? '255,150,70' : '255,225,170';
    T.moon = period === 'night';
    T.sun = !T.moon;
    T.sunCol = period === 'evening' ? ['#fff3d0', '#ffb45a', '#ff8a3c'] : period === 'morning' ? ['#fffbe6', '#ffe08a', '#ffc95a'] : ['#ffffff', '#ffe98a', '#ffd45e'];
    T.starCount = period === 'night' ? 340 : period === 'evening' ? 90 : 0;
    T.twinkleCount = period === 'night' ? 70 : period === 'evening' ? 16 : 0;
    T.skyFx = night;
    T.cityWall = { night: ['#1a3054', '#12233f', '#0a1529'], evening: ['#2a2a50', '#201d3c', '#15122a'], morning: ['#a9b9cf', '#8799b2', '#697b93'], day: ['#a3b6ce', '#7f95b2', '#60758f'] }[period];
    T.farCity = { night: ['rgba(22,52,94,0.72)', 'rgba(14,34,64,0.85)'], evening: ['rgba(40,40,86,0.72)', 'rgba(24,24,52,0.85)'], morning: ['rgba(120,145,180,0.62)', 'rgba(100,125,165,0.78)'], day: ['rgba(125,155,195,0.62)', 'rgba(105,135,180,0.78)'] }[period];
    T.winLit = period === 'evening' ? 0.58 : period === 'night' ? 0.42 : period === 'morning' ? 0.10 : 0.04;
    T.farWinLit = period === 'evening' ? 0.24 : period === 'night' ? 0.16 : period === 'morning' ? 0.04 : 0.0;
    T.winGlow = period === 'evening' ? 0.22 : period === 'night' ? 0.15 : 0.05;
    T.unlitWin = night ? 'rgba(96,128,168,0.28)' : 'rgba(165,205,240,0.6)';
    T.roofSnow = season === 'winter';
    T.cityEdge = night ? 'rgba(140,190,255,0.10)' : 'rgba(255,255,255,0.28)';
    T.ground = {
      winter: ['#dceaf7', '#c6d9ed', '#a0bad8', '#7c99bd'],
      spring: ['#98d07c', '#7cc066', '#5fa851', '#4a8f44'],
      summer: ['#84cd6a', '#62b554', '#489c44', '#387f39'],
      autumn: ['#dcb471', '#c49450', '#a5763c', '#835c2e']
    }[season];
    T.groundTop = season === 'winter' ? 'rgba(240,248,255,0.6)' : (season === 'autumn' ? 'rgba(255,236,190,0.45)' : 'rgba(215,245,180,0.5)');
    T.bank = {
      winter: ['#9db8d8', '#7f9bbe', '#6480a6'],
      spring: ['#79c163', '#5aa74d', '#478f40'],
      summer: ['#64b656', '#489546', '#387c3a'],
      autumn: ['#cf9d5c', '#ad7a42', '#8a5f31']
    }[season];
    T.bankEdge = season === 'winter' ? 'rgba(240,248,255,0.92)' : (season === 'autumn' ? 'rgba(255,230,180,0.65)' : 'rgba(220,250,190,0.65)');
    T.houseWall = night ? ['#434a60', '#272c3c'] : ['#c79b72', '#9b7350'];
    T.houseRoof = night ? ['#2e3548', '#1a1f2c'] : ['#9a5a3c', '#6e3c28'];
    T.houseWinLit = period !== 'day';
    T.door = night ? '#2a1e18' : '#5a3a22';
    T.fence = night ? '#39425a' : '#8a6a48';
    T.pine = night ? ['#245861', '#11353e'] : ['#3a8a5a', '#1e5c3a'];
    T.pineSnow = season === 'winter';
    T.trees = season === 'winter' ? [] : [
      { x: 96, base: 6, h: 74, crown: season === 'spring' ? '#86c96d' : season === 'summer' ? '#3f9e4b' : '#e07b2e', dots: season === 'spring' ? '#ffc0d8' : season === 'summer' ? '#9fe07a' : '#ffd35e' },
      { x: 238, base: 5, h: 62, crown: season === 'spring' ? '#8fd27a' : season === 'summer' ? '#4aa854' : '#d96a24', dots: season === 'spring' ? '#ffe0ec' : season === 'summer' ? '#a9e884' : '#f2b84a' },
      { x: 350, base: 4, h: 58, crown: season === 'spring' ? '#7fc66b' : season === 'summer' ? '#389244' : '#c95a1e', dots: season === 'spring' ? '#ffc0d8' : season === 'summer' ? '#8fd46a' : '#ffd35e' }
    ];
    T.particles = season === 'winter' ? 'snow' : season === 'spring' ? 'petals' : season === 'summer' ? 'leaves_green' : 'leaves_autumn';
    T.partCount = season === 'winter' ? 1 : season === 'spring' ? 0.45 : season === 'summer' ? 0.25 : 0.55;
    T.partCols = season === 'winter' ? ['#ffffff'] : season === 'spring' ? ['#ffc2d1', '#ffb0c4', '#ffe0ea', '#fff3f7'] : season === 'summer' ? ['#4fb858', '#3a9e4b', '#8fd46a'] : ['#d94c16', '#e8682f', '#e7b25a', '#c9431a', '#f0b24a'];
    return T;
  }

  function buildBackground(W, H, groundY, res, T) {
    const M = 40;
    const c = document.createElement('canvas');
    c.width = Math.ceil((W + M * 2) * res);
    c.height = Math.ceil((H + M * 2) * res);
    const g = c.getContext('2d');
    g.setTransform(res, 0, 0, res, M * res, M * res);
    g.lineJoin = 'round';
    g.lineCap = 'round';

    const rng = mulberry32(20241230);
    const R = (a, b) => a + rng() * (b - a);
    const beacons = [];
    const twinkles = [];
    const flickers = [];

    // ---------- 1. Небо ----------
    const sky = g.createLinearGradient(0, -M, 0, groundY);
    const SK = T.sky;
    sky.addColorStop(0, SK[0]);
    sky.addColorStop(0.3, SK[1]);
    sky.addColorStop(0.6, SK[2]);
    sky.addColorStop(0.82, SK[3]);
    sky.addColorStop(1, SK[4]);
    g.fillStyle = sky;
    g.fillRect(-M, -M, W + M * 2, H + M * 2);

    // тёплое зарево города у горизонта (справа)
    let glow = g.createRadialGradient(W * 0.78, groundY, 10, W * 0.78, groundY, W * 0.5);
    glow.addColorStop(0, 'rgba(' + T.glowCol + ',' + T.warmglow + ')');
    glow.addColorStop(0.5, 'rgba(' + T.glowCol + ',' + (T.warmglow * 0.45).toFixed(3) + ')');
    glow.addColorStop(1, 'rgba(' + T.glowCol + ',0)');
    g.fillStyle = glow;
    g.fillRect(-M, groundY - W * 0.5, W + M * 2, W * 0.5);

    // ---------- 2. Луна (ночью) или солнце (утром, днём, вечером)
    const mx = Math.round(W * 0.82);
    const mr = 24;
    if (T.moon) {
      const my = Math.max(70, Math.round(H * 0.135));
      const halo = g.createRadialGradient(mx, my, mr * 0.4, mx, my, mr * 5.6);
      halo.addColorStop(0, 'rgba(196,222,255,0.46)');
      halo.addColorStop(0.3, 'rgba(140,186,255,0.16)');
      halo.addColorStop(1, 'rgba(120,170,255,0)');
      g.fillStyle = halo;
      g.beginPath();
      g.arc(mx, my, mr * 5.6, 0, TAU);
      g.fill();
      const disc = g.createRadialGradient(mx - mr * 0.35, my - mr * 0.35, mr * 0.1, mx, my, mr);
      disc.addColorStop(0, '#fffef6');
      disc.addColorStop(0.7, '#eef0e6');
      disc.addColorStop(1, '#c6d3e6');
      g.fillStyle = disc;
      g.beginPath();
      g.arc(mx, my, mr, 0, TAU);
      g.fill();
      g.save();
      g.beginPath();
      g.arc(mx, my, mr - 1, 0, TAU);
      g.clip();
      g.fillStyle = 'rgba(150,166,192,0.3)';
      [[-6, -4, 7, 5.5], [7, 3, 5.5, 4.5], [-2, 9, 4, 3], [9, -10, 3.5, 3], [-12, 5, 3, 2.5]].forEach(([dx, dy, rx, ry]) => {
        g.beginPath();
        g.ellipse(mx + dx, my + dy, rx, ry, 0.4, 0, TAU);
        g.fill();
      });
      g.fillStyle = 'rgba(90,110,150,0.12)';
      g.beginPath();
      g.arc(mx - 4, my - 5, mr, 0, TAU);
      g.arc(mx + 3, my - 2, mr * 0.94, 0, TAU);
      g.fill('evenodd');
      g.restore();
    } else {
      const low = T.period === 'evening';
      const sy = low ? groundY - 92 : T.period === 'morning' ? Math.round(H * 0.24) : Math.round(H * 0.14);
      const sr = low ? 38 : T.period === 'morning' ? 30 : 34;
      const halo = g.createRadialGradient(mx, sy, sr * 0.4, mx, sy, sr * 6.5);
      halo.addColorStop(0, low ? 'rgba(255,214,140,0.62)' : 'rgba(255,240,170,0.62)');
      halo.addColorStop(0.35, low ? 'rgba(255,170,100,0.25)' : 'rgba(255,238,170,0.25)');
      halo.addColorStop(1, 'rgba(255,236,160,0)');
      g.fillStyle = halo;
      g.beginPath();
      g.arc(mx, sy, sr * 6.5, 0, TAU);
      g.fill();
      g.save();
      g.translate(mx, sy);
      g.strokeStyle = low ? 'rgba(255,206,120,0.5)' : 'rgba(255,228,130,0.55)';
      g.lineWidth = 3;
      g.lineCap = 'round';
      for (let i = 0; i < 12; i++) {
        const a = (i * Math.PI) / 6;
        const l1 = sr * 1.35, l2 = sr * (i % 2 ? 1.75 : 2.05);
        g.beginPath();
        g.moveTo(Math.cos(a) * l1, Math.sin(a) * l1);
        g.lineTo(Math.cos(a) * l2, Math.sin(a) * l2);
        g.stroke();
      }
      g.restore();
      const disc = g.createRadialGradient(mx - sr * 0.3, sy - sr * 0.3, sr * 0.1, mx, sy, sr);
      disc.addColorStop(0, T.sunCol[0]);
      disc.addColorStop(0.55, T.sunCol[1]);
      disc.addColorStop(1, T.sunCol[2]);
      g.fillStyle = disc;
      g.beginPath();
      g.arc(mx, sy, sr, 0, TAU);
      g.fill();
    }

    // ---------- 3. Звёзды ----------
    for (let i = 0; i < T.starCount; i++) {
      const x = R(-M, W + M);
      const y = R(-M, groundY * 0.97);
      const r = R(0.35, 1.5) * (rng() < 0.08 ? 1.7 : 1);
      const a = R(0.3, 0.95);
      const tint = rng();
      g.fillStyle = tint < 0.6 ? `rgba(255,255,255,${a})` : tint < 0.85 ? `rgba(200,224,255,${a})` : `rgba(255,232,200,${a})`;
      g.beginPath();
      g.arc(x, y, r, 0, TAU);
      g.fill();
      if (r > 1.7) {
        g.strokeStyle = `rgba(220,235,255,${a * 0.35})`;
        g.lineWidth = 0.7;
        g.beginPath();
        g.moveTo(x - r * 3, y);
        g.lineTo(x + r * 3, y);
        g.moveTo(x, y - r * 3);
        g.lineTo(x, y + r * 3);
        g.stroke();
      }
    }
    for (let i = 0; i < T.twinkleCount; i++) {
      twinkles.push({ x: R(-M, W + M), y: R(0, groundY * 0.85), r: R(0.8, 1.9), ph: R(0, TAU), sp: R(1.2, 4) });
    }

    // ---------- 4. Дальний город ----------
    let fx = -M;
    while (fx < W + M) {
      const w = R(18, 50);
      const h = R(26, 96);
      const b = g.createLinearGradient(0, groundY - h, 0, groundY);
      b.addColorStop(0, T.farCity[0]);
      b.addColorStop(1, T.farCity[1]);
      g.fillStyle = b;
      g.fillRect(fx, groundY - h - 6, w, h + 10);
      for (let wy = groundY - h + 2; wy < groundY - 8; wy += 9) {
        for (let wx = fx + 3; wx < fx + w - 3; wx += 7) {
          if (rng() < T.farWinLit) {
            g.fillStyle = 'rgba(255,208,130,0.4)';
            g.fillRect(wx, wy, 2.4, 3.4);
          }
        }
      }
      fx += w + R(1, 8);
    }

    // ---------- 5. Земля (снег) ----------
    const snow = g.createLinearGradient(0, groundY, 0, H + M);
    snow.addColorStop(0, T.ground[0]);
    snow.addColorStop(0.22, T.ground[1]);
    snow.addColorStop(0.62, T.ground[2]);
    snow.addColorStop(1, T.ground[3]);
    g.fillStyle = snow;
    g.fillRect(-M, groundY, W + M * 2, H - groundY + M * 2);
    g.fillStyle = T.groundTop;
    g.fillRect(-M, groundY, W + M * 2, 1.6);

    // детали земли: зимой — сугробы и искорки, весной/летом — цветы и трава, осенью — опавшие листья
    if (T.season === 'winter') {
      const drifts = [
        [W * 0.06, groundY + 46, W * 0.2, 96, 16, 'rgba(255,255,255,0.22)'],
        [W * 0.36, groundY + 66, W * 0.22, 110, 18, 'rgba(118,148,190,0.22)'],
        [W * 0.66, groundY + 40, W * 0.2, 100, 14, 'rgba(255,255,255,0.18)'],
        [W * 0.88, groundY + 78, W * 0.16, 90, 16, 'rgba(110,140,180,0.24)'],
        [W * 0.2, groundY + 100, W * 0.26, 120, 20, 'rgba(110,140,180,0.2)'],
      ];
      drifts.forEach(([x, y, rx, ry, rot, col]) => {
        g.fillStyle = col;
        g.beginPath();
        g.ellipse(x, y, rx, ry, rot * 0.01, 0, TAU);
        g.fill();
      });
      for (let i = 0; i < 90; i++) {
        g.fillStyle = `rgba(255,255,255,${R(0.25, 0.8)})`;
        g.fillRect(R(-M, W + M), R(groundY + 8, H - 30), R(0.8, 2), R(0.8, 2));
      }
    } else if (T.season === 'autumn') {
      const lcols = ['#d94c16', '#e8682f', '#e7b25a', '#c9431a', '#8c4a1f', '#f0b24a'];
      for (let i = 0; i < 150; i++) {
        const x = R(-M, W + M), y = R(groundY + 6, H - 6);
        g.save();
        g.translate(x, y);
        g.rotate(R(0, Math.PI));
        g.globalAlpha = R(0.45, 0.9);
        g.fillStyle = lcols[(rng() * lcols.length) | 0];
        g.beginPath();
        g.ellipse(0, 0, R(2.4, 5), R(1.4, 2.6), 0, 0, TAU);
        g.fill();
        g.restore();
      }
      g.strokeStyle = 'rgba(120,85,40,0.5)';
      g.lineWidth = 1.3;
      for (let i = 0; i < 60; i++) {
        const x = R(-M, W + M), y = R(groundY + 10, H - 8);
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x + R(-3, 3), y - R(4, 9));
        g.stroke();
      }
    } else {
      // трава и цветы (весна/лето)
      const fcols = T.season === 'spring' ? ['#ffffff', '#ffe07a', '#ffc0d8', '#ff9ec4', '#fff3b0'] : ['#ffe066', '#ff8f6b', '#ffffff', '#ffb3d1', '#ffd23f'];
      g.strokeStyle = T.season === 'spring' ? 'rgba(45,120,55,0.55)' : 'rgba(35,105,45,0.6)';
      g.lineWidth = 1.4;
      for (let i = 0; i < 130; i++) {
        const x = R(-M, W + M), y = R(groundY + 8, H - 4);
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x + R(-3, 3), y - R(4, 10));
        g.stroke();
      }
      for (let i = 0; i < 110; i++) {
        const x = R(-M, W + M), y = R(groundY + 8, H - 6);
        g.fillStyle = fcols[(rng() * fcols.length) | 0];
        g.beginPath();
        g.arc(x, y, R(1.6, 3.2), 0, TAU);
        g.fill();
        g.fillStyle = 'rgba(255,210,90,0.85)';
        g.beginPath();
        g.arc(x, y, R(0.7, 1.3), 0, TAU);
        g.fill();
      }
      g.fillStyle = 'rgba(255,255,255,0.12)';
      for (let i = 0; i < 4; i++) {
        g.beginPath();
        g.ellipse(R(0, W), R(groundY + 30, groundY + 110), R(W * 0.12, W * 0.24), 16, 0, 0, TAU);
        g.fill();
      }
    }

    // ---------- 6. Ближний город (справа) ----------
    const cityStart = Math.round(W * 0.42);
    let cx = cityStart;
    while (cx < W + M + 20) {
      const w = R(34, 74);
      const tall = rng() < 0.17;
      const grow = Math.min(1, (cx - cityStart) / Math.max(1, W - cityStart));
      const h = tall ? R(165, 240) : R(48, 118) + grow * R(24, 112);
      const top = groundY - h;
      const b = g.createLinearGradient(cx, top, cx + w, groundY);
      b.addColorStop(0, T.cityWall[0]);
      b.addColorStop(0.55, T.cityWall[1]);
      b.addColorStop(1, T.cityWall[2]);
      g.fillStyle = b;
      g.fillRect(cx, top, w, h + 5);
      // блик по левой кромке
      g.fillStyle = T.cityEdge;
      g.fillRect(cx, top, 2, h);
      if (T.roofSnow) {
        // снег на крыше (зимой)
        g.fillStyle = 'rgba(216,232,251,0.94)';
        g.fillRect(cx - 1.5, top - 3, w + 3, 4);
        g.fillStyle = 'rgba(160,190,225,0.8)';
        g.fillRect(cx + R(4, 12), top + 1, R(6, 16), 2.2);
      } else {
        // бортик крыши (весна/лето/осень)
        g.fillStyle = 'rgba(255,255,255,0.28)';
        g.fillRect(cx - 1.5, top - 2.5, w + 3, 2.5);
        g.fillStyle = 'rgba(0,0,0,0.12)';
        g.fillRect(cx, top, w, 2);
      }
      // окна
      for (let wy = top + 10; wy < groundY - 12; wy += 11) {
        for (let wx = cx + 6; wx < cx + w - 7; wx += 8.5) {
          const rr = rng();
          if (rr < T.winLit) {
            const ccol = rng() < 0.2 ? '#ffb350' : rng() < 0.3 ? '#ffe9a8' : '#ffd07a';
            g.fillStyle = 'rgba(255,180,80,' + T.winGlow + ')';
            g.fillRect(wx - 2, wy - 2, 9, 10.5);
            g.fillStyle = ccol;
            g.fillRect(wx, wy, 5, 6.5);
            if (T.skyFx && rng() < 0.06 && flickers.length < 16) flickers.push({ x: wx, y: wy });
          } else if (rr < T.winLit + 0.14) {
            g.fillStyle = T.unlitWin;
            g.fillRect(wx, wy, 5, 6.5);
          }
        }
      }
      // детали крыши
      if (tall) {
        const ax = cx + w * 0.5;
        g.strokeStyle = '#22385c';
        g.lineWidth = 2;
        g.beginPath();
        g.moveTo(ax, top - 2);
        g.lineTo(ax, top - 20);
        g.stroke();
        if (T.roofSnow) {
          g.fillStyle = 'rgba(216,232,251,0.9)';
          g.fillRect(cx + w * 0.22, top - 5, w * 0.2, 3);
        }
        beacons.push({ x: ax, y: top - 21, ph: rng() * TAU });
      } else if (rng() < 0.35) {
        const tx = cx + R(8, w - 18);
        g.fillStyle = T.cityWall[1];
        g.fillRect(tx, top - 11, 12, 9);
        g.fillStyle = T.roofSnow ? 'rgba(216,232,251,0.9)' : 'rgba(255,255,255,0.3)';
        g.fillRect(tx - 1, top - 13, 14, 3);
      }
      // тень у основания
      g.fillStyle = 'rgba(8,18,40,0.18)';
      g.beginPath();
      g.ellipse(cx + w / 2, groundY + 3, w * 0.62, 5, 0, 0, TAU);
      g.fill();
      cx += w + R(1, 7);
    }

    // ---------- 7. Домики и ёлки (слева) ----------
    function drawPine(x, baseY, h) {
      g.fillStyle = '#2a2118';
      g.fillRect(x - 2.5, baseY - h * 0.2, 5, h * 0.2 + 3);
      const tiers = 3;
      for (let i = 0; i < tiers; i++) {
        const cy = baseY - h * 0.16 - (h * 0.84) * (i / tiers);
        const w = h * 0.42 * (1 - i * 0.26);
        const th = h * 0.48 * (1 - i * 0.15);
        g.beginPath();
        g.moveTo(x, cy - th);
        g.lineTo(x + w, cy);
        g.lineTo(x - w, cy);
        g.closePath();
        g.fillStyle = lin(g, 0, cy - th, 0, cy, [[0, T.pine[0]], [1, T.pine[1]]]);
        g.fill();
        if (T.pineSnow) {
          // снежная шапка яруса (зимой)
          g.beginPath();
          g.moveTo(x, cy - th + 1);
          g.lineTo(x + w * 0.58, cy - th * 0.22);
          g.quadraticCurveTo(x, cy - th * 0.44, x - w * 0.58, cy - th * 0.22);
          g.closePath();
          g.fillStyle = 'rgba(234,244,254,0.94)';
          g.fill();
        } else {
          // светлая кромка хвои
          g.strokeStyle = 'rgba(255,255,255,0.16)';
          g.lineWidth = 1.2;
          g.beginPath();
          g.moveTo(x, cy - th + 2);
          g.lineTo(x + w * 0.5, cy - th * 0.25);
          g.stroke();
        }
      }
      g.fillStyle = 'rgba(10,20,44,0.22)';
      g.beginPath();
      g.ellipse(x, baseY + 3, h * 0.3, 4.5, 0, 0, TAU);
      g.fill();
    }

    function drawWindow(wx, wy, ww, wh, lit) {
      if (lit) {
        const gl = g.createRadialGradient(wx + ww / 2, wy + wh / 2, 1, wx + ww / 2, wy + wh / 2, 46);
        gl.addColorStop(0, 'rgba(255,196,110,0.4)');
        gl.addColorStop(0.5, 'rgba(255,170,80,0.12)');
        gl.addColorStop(1, 'rgba(255,160,70,0)');
        g.fillStyle = gl;
        g.beginPath();
        g.arc(wx + ww / 2, wy + wh / 2, 46, 0, TAU);
        g.fill();
      }
      const fcol = T.night ? '#1c2233' : '#5a4030';
      g.fillStyle = fcol;
      g.fillRect(wx - 2, wy - 2, ww + 4, wh + 4);
      if (lit) {
        g.fillStyle = lin(g, 0, wy, 0, wy + wh, [[0, '#fff0b8'], [1, '#ffb24d']]);
      } else {
        g.fillStyle = lin(g, 0, wy, 0, wy + wh, [[0, '#d8eefc'], [1, '#8fbde6']]);
      }
      g.fillRect(wx, wy, ww, wh);
      if (!lit) {
        g.fillStyle = 'rgba(255,255,255,0.45)';
        g.beginPath();
        g.moveTo(wx, wy);
        g.lineTo(wx + ww * 0.6, wy);
        g.lineTo(wx, wy + wh * 0.7);
        g.closePath();
        g.fill();
      }
      g.strokeStyle = fcol;
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(wx + ww / 2, wy);
      g.lineTo(wx + ww / 2, wy + wh);
      g.moveTo(wx, wy + wh / 2);
      g.lineTo(wx + ww, wy + wh / 2);
      g.stroke();
      g.fillStyle = T.houseWinLit ? 'rgba(244,249,255,0.95)' : 'rgba(235,225,210,0.9)';
      g.fillRect(wx - 3, wy + wh + 2, ww + 6, 2.6);
    }

    function drawHouse(x, w, h) {
      const baseY = groundY + 4;
      // стена
      g.fillStyle = lin(g, 0, baseY - h, 0, baseY, [[0, T.houseWall[0]], [1, T.houseWall[1]]]);
      g.fillRect(x, baseY - h, w, h);
      g.strokeStyle = 'rgba(0,0,0,0.18)';
      g.lineWidth = 1;
      for (let yy = baseY - h + 7; yy < baseY; yy += 7) {
        g.beginPath();
        g.moveTo(x, yy);
        g.lineTo(x + w, yy);
        g.stroke();
      }
      // крыша
      const rh = h * 0.82;
      g.beginPath();
      g.moveTo(x - 9, baseY - h);
      g.lineTo(x + w / 2, baseY - h - rh);
      g.lineTo(x + w + 9, baseY - h);
      g.closePath();
      g.fillStyle = lin(g, 0, baseY - h - rh, 0, baseY - h, [[0, T.houseRoof[0]], [1, T.houseRoof[1]]]);
      g.fill();
      if (T.roofSnow) {
        // снежный покров крыши (зимой)
        g.strokeStyle = '#eff6fe';
        g.lineWidth = 5.5;
        g.lineJoin = 'round';
        g.lineCap = 'round';
        g.beginPath();
        g.moveTo(x - 7, baseY - h - 1.5);
        g.lineTo(x + w / 2, baseY - h - rh - 1.5);
        g.lineTo(x + w + 7, baseY - h - 1.5);
        g.stroke();
        g.strokeStyle = 'rgba(165,194,228,0.9)';
        g.lineWidth = 1.5;
        g.beginPath();
        g.moveTo(x - 7, baseY - h + 2.2);
        g.lineTo(x + w / 2, baseY - h - rh + 2.2);
        g.lineTo(x + w + 7, baseY - h + 2.2);
        g.stroke();
      } else {
        // черепица / светлая кромка крыши
        g.strokeStyle = 'rgba(255,255,255,0.22)';
        g.lineWidth = 2;
        g.lineJoin = 'round';
        g.beginPath();
        g.moveTo(x - 7, baseY - h - 1.5);
        g.lineTo(x + w / 2, baseY - h - rh - 1.5);
        g.lineTo(x + w + 7, baseY - h - 1.5);
        g.stroke();
      }
      // труба
      const chx = x + w * 0.72;
      const chy = baseY - h - rh * 0.48;
      g.fillStyle = T.night ? '#2c3142' : '#7a5238';
      g.fillRect(chx, chy - 12, 9, 20);
      g.fillStyle = T.roofSnow ? '#eef5fd' : 'rgba(255,255,255,0.35)';
      g.fillRect(chx - 1.5, chy - 14, 12, 3.5);
      // окна и дверь
      drawWindow(x + w * 0.14, baseY - h * 0.64, 15, 17, T.houseWinLit);
      drawWindow(x + w * 0.56, baseY - h * 0.64, 15, 17, T.houseWinLit);
      g.fillStyle = T.door;
      g.fillRect(x + w * 0.36, baseY - h * 0.52, 13, h * 0.52);
      g.fillStyle = T.houseWinLit ? 'rgba(255,180,90,0.5)' : 'rgba(255,235,200,0.35)';
      g.fillRect(x + w * 0.36, baseY - h * 0.52, 13, 1.6);
      if (T.season === 'winter') {
        // сугроб у стены (зимой)
        g.fillStyle = 'rgba(238,246,255,0.95)';
        g.beginPath();
        g.ellipse(x + w * 0.3, baseY + 2, w * 0.26, 6, 0, Math.PI, TAU);
        g.fill();
        g.beginPath();
        g.ellipse(x + w * 0.86, baseY + 2, w * 0.2, 5, 0, Math.PI, TAU);
        g.fill();
      } else {
        // кустик-цветы у стены
        const bcol = T.season === 'autumn' ? '#b5652b' : '#3f8f4a';
        const fcol2 = T.season === 'autumn' ? '#e7b25a' : (T.season === 'spring' ? '#ffc0d8' : '#ffe066');
        g.fillStyle = bcol;
        g.beginPath();
        g.ellipse(x + w * 0.26, baseY - 2, w * 0.14, 6, 0, 0, TAU);
        g.ellipse(x + w * 0.86, baseY - 1, w * 0.11, 5, 0, 0, TAU);
        g.fill();
        g.fillStyle = fcol2;
        for (let k = 0; k < 5; k++) {
          g.beginPath();
          g.arc(x + w * (0.16 + k * 0.07), baseY - 6 - (k % 2) * 2, 2, 0, TAU);
          g.fill();
        }
      }
      // тень
      g.fillStyle = 'rgba(10,20,44,0.2)';
      g.beginPath();
      g.ellipse(x + w / 2, baseY + 5, w * 0.56, 5, 0, 0, TAU);
      g.fill();
    }

    drawPine(10, groundY + 6, 62);
    drawHouse(26, 102, 52);
    drawPine(140, groundY + 6, 84);
    drawHouse(158, 76, 42);
    drawPine(244, groundY + 6, 56);
    drawHouse(256, 92, 48);
    drawPine(356, groundY + 8, 88);
    drawPine(384, groundY + 6, 50);
    drawPine(414, groundY + 7, 70);

    // лиственные деревья (весной — в цвету, летом — зелёные, осенью — рыжие)
    T.trees.forEach((tr) => {
      const tx = tr.x, tby = groundY + tr.base + 2, th = tr.h;
      g.fillStyle = T.night ? '#2a241f' : '#6b4a2f';
      g.fillRect(tx - th * 0.04, tby - th * 0.4, th * 0.08, th * 0.4);
      const cyy = tby - th * 0.62, rr = th * 0.34;
      g.fillStyle = tr.crown;
      g.beginPath();
      g.arc(tx - rr * 0.42, cyy + rr * 0.18, rr * 0.72, 0, TAU);
      g.arc(tx + rr * 0.42, cyy + rr * 0.15, rr * 0.74, 0, TAU);
      g.arc(tx, cyy - rr * 0.25, rr * 0.8, 0, TAU);
      g.fill();
      g.fillStyle = tr.dots;
      for (let k = 0; k < 16; k++) {
        const a = k * 2.4, rad = rr * (0.22 + 0.55 * (((k * 37) % 100) / 100));
        g.beginPath();
        g.arc(tx + Math.cos(a) * rad * 1.2, cyy + Math.sin(a) * rad * 0.85 - rr * 0.15, rr * 0.11 + 0.8, 0, TAU);
        g.fill();
      }
      g.fillStyle = T.night ? 'rgba(8,16,36,0.22)' : 'rgba(20,50,25,0.18)';
      g.beginPath();
      g.ellipse(tx, tby + 3, rr * 0.9, 4.5, 0, 0, TAU);
      g.fill();
    });

    // маленький заборчик
    g.strokeStyle = T.fence;
    g.lineWidth = 2.4;
    for (let px = 356; px <= 420; px += 11) {
      g.beginPath();
      g.moveTo(px, groundY + 2);
      g.lineTo(px, groundY - 8);
      g.stroke();
      if (T.roofSnow) {
        g.fillStyle = 'rgba(238,246,255,0.95)';
        g.beginPath();
        g.arc(px, groundY - 9, 2.6, 0, TAU);
        g.fill();
      }
    }
    g.beginPath();
    g.moveTo(352, groundY - 3);
    g.lineTo(424, groundY - 3);
    g.stroke();

    // ---------- 8. Передний сугроб (нижняя кромка) ----------
    const bank = [[-M, H - 34]];
    {
      let bx = -M;
      let by = H - 34;
      while (bx < W + M) {
        const nx = bx + R(70, 140);
        const ny = H - 34 + R(-11, 11);
        bank.push([(bx + nx) / 2, Math.min(by, ny) - R(2, 12)]);
        bank.push([nx, ny]);
        bx = nx;
        by = ny;
      }
    }
    const traceBankTop = () => {
      g.beginPath();
      g.moveTo(bank[0][0], bank[0][1]);
      for (let i = 1; i < bank.length; i++) g.lineTo(bank[i][0], bank[i][1]);
    };
    g.beginPath();
    g.moveTo(-M, H + M);
    g.lineTo(bank[0][0], bank[0][1]);
    for (let i = 1; i < bank.length; i++) g.lineTo(bank[i][0], bank[i][1]);
    g.lineTo(W + M, H + M);
    g.closePath();
    g.fillStyle = lin(g, 0, H - 46, 0, H + 10, [[0, T.bank[0]], [0.45, T.bank[1]], [1, T.bank[2]]]);
    g.fill();
    // подсвеченная кромка сугроба
    traceBankTop();
    g.strokeStyle = T.bankEdge;
    g.lineWidth = 3;
    g.stroke();

    return { canvas: c, M, W: W + M * 2, H: H + M * 2, beacons, twinkles, flickers };
  }

  /* =====================================================================
   *  ИГРА — состояние, ввод, логика. Рендер — в следующей части.
   * ===================================================================== */
  const FONT = '"Segoe UI","Inter","Roboto","Helvetica Neue",system-ui,-apple-system,Arial,sans-serif';
  const PLANE_K = 0.78; // масштаб спрайта игрока в мировых координатах

  class Game {
    constructor(container, options) {
      ensureStyles();
      this.opts = Object.assign(
        {
          showMenu: false,       // показывать титульный экран в режиме «витрины»
          showGameOver: true,    // показывать экран «Игра окончена»
          startOnSpace: false,   // стартовать по Пробелу из режима «витрины»
          startOnClick: false,   // стартовать по клику по канвасу из «витрины»
          autoStart: false,      // сразу начать бой
          hideAttractUI: false,  // прятать кнопки звука/паузы в режиме «витрины»
          muted: null,           // null — взять из localStorage
          bestScoreKey: 'aviation_best_v1',
          onStart: null,
          onGameOver: null,
        },
        options || {}
      );

      if (!container) container = document.body;
      this.container = container;

      const storedMuted = storageGet('aviation_muted', null);
      this.sound = new SoundEngine();
      this.sound.muted = this.opts.muted != null ? !!this.opts.muted : storedMuted === '1';
      this.best = parseInt(storageGet(this.opts.bestScoreKey, '0'), 10) || 0;

      this.art = buildArt();
      this.theme = getAviaTheme();   // сезон и время суток для фона боя

      // служебные поля
      this.W = 1280;
      this.H = 720;
      this.groundY = 570;
      this.scale = 1;
      this.minY = 84;
      this.maxY = 540;
      this.t = 0;
      this.state = 'attract';
      this.screen = null;
      this.keys = {};
      this.touch = null;
      this.parts = [];
      this.texts = [];
      this.pBullets = [];
      this.eBullets = [];
      this.enemies = [];
      this.pvo = [];
      this.decor = [];
      this.snow = [];
      this.playerMissile = null;
      this.missileReady = true;
      this.player = this.makePlayer();
      this.bg = null;
      this.ss = { t: 5, x: 0, y: 0, vx: 0, vy: 0, life: 0, maxLife: 1 };
      this._flickT = 0;
      this._flickOn = null;
      this.decorT = 2.2;
      this.shake = 0;
      this.flash = 0;
      this.flashColor = '255,255,255';
      this.timeScale = 1;
      this.slowT = 0;
      this.banner = null;
      this.paused = false;

      this.resetRun();
      this.state = 'attract';
      this.t = 0;

      this._buildDom();
      if (this.container === document.body) {
        this.root.style.position = 'fixed';
      } else {
        const cs = global.getComputedStyle(this.container);
        if (cs && cs.position === 'static') this.container.style.position = 'relative';
      }
      this._bind();
      this.resize();
      this._updateIcons();

      if (this.opts.showMenu) this.showScreen('menu');
      if (this.opts.autoStart) this.start();

      this._last = null;
      this._raf = global.requestAnimationFrame((ts) => this._loop(ts));
    }

    // ------------------------------------------------------------ DOM
    _buildDom() {
      const root = document.createElement('div');
      root.className = 'avg-root';
      root.innerHTML =
        '<canvas class="avg-canvas" aria-label="Зимний воздушный бой"></canvas>' +
        '<div class="avg-ui">' +
        '  <div class="avg-top">' +
        '    <button type="button" class="avg-icon-btn" data-avg="mute" aria-label="Звук (M)" title="Звук (M)"></button>' +
        '    <button type="button" class="avg-icon-btn" data-avg="pause" aria-label="Пауза (P)" title="Пауза (P)"></button>' +
        '  </div>' +
        '  <div class="avg-screen avg-menu" data-screen="menu">' +
        '    <div class="avg-kicker">Равока · ночной патруль</div>' +
        '    <h1 class="avg-title">ЗИМНИЙ <em>ПАТРУЛЬ</em></h1>' +
        '    <p class="avg-sub">Город под снегом спит. Вражеские звенья идут с востока — не дай им пройти. В воздухе только одна ракета, зато она сама найдёт цель.</p>' +
        '    <button type="button" class="avg-btn" data-avg="start">В бой</button>' +
        '    <div class="avg-keys">' +
        '      <span class="avg-key"><b>WASD / ← ↑ ↓ →</b>манёвр</span>' +
        '      <span class="avg-key"><b>ПРОБЕЛ</b>огонь и ракета</span>' +
        '      <span class="avg-key"><b>P</b>пауза</span>' +
        '      <span class="avg-key"><b>M</b>звук</span>' +
        '    </div>' +
        '  </div>' +
        '  <div class="avg-screen avg-pause" data-screen="pause">' +
        '    <div class="avg-kicker">Передышка</div>' +
        '    <h2 class="avg-title avg-sm">ПАУЗА</h2>' +
        '    <button type="button" class="avg-btn" data-avg="resume">Продолжить</button>' +
        '    <div class="avg-keys">' +
        '      <span class="avg-key"><b>WASD / стрелки</b>манёвр</span>' +
        '      <span class="avg-key"><b>ПРОБЕЛ</b>огонь и ракета</span>' +
        '      <span class="avg-key"><b>P / ESC</b>продолжить</span>' +
        '    </div>' +
        '  </div>' +
        '  <div class="avg-screen avg-over" data-screen="over">' +
        '    <div class="avg-kicker">Борт сбит</div>' +
        '    <h2 class="avg-title avg-sm">ИГРА ОКОНЧЕНА</h2>' +
        '    <div class="avg-stat">' +
        '      <div><div class="avg-stat-label">Счёт</div><div class="avg-stat-v" data-avg="final-score">0</div></div>' +
        '      <div><div class="avg-stat-label">Рекорд</div><div class="avg-stat-v avg-gold" data-avg="best-score">0</div></div>' +
        '    </div>' +
        '    <button type="button" class="avg-btn avg-btn-warm" data-avg="restart">В бой снова</button>' +
        '    <div class="avg-keys"><span class="avg-key"><b>Enter / R</b>ещё раз</span></div>' +
        '  </div>' +
        '</div>';
      this.root = root;
      this.container.appendChild(root);

      this.canvas = root.querySelector('canvas');
      this.ctx = this.canvas.getContext('2d', { alpha: false });
      this.screens = {};
      root.querySelectorAll('[data-screen]').forEach((el) => {
        this.screens[el.getAttribute('data-screen')] = el;
      });
      this.elMute = root.querySelector('[data-avg="mute"]');
      this.elPause = root.querySelector('[data-avg="pause"]');
      this.elFinal = root.querySelector('[data-avg="final-score"]');
      this.elBest = root.querySelector('[data-avg="best-score"]');
    }

    _bind() {
      const h = (this._h = {
        keydown: (e) => this._onKeyDown(e),
        keyup: (e) => this._onKeyUp(e),
        resize: () => this.resize(),
        vis: () => {
          if (document.hidden && this.state === 'playing') this.pause();
        },
        unlock: () => {
          this.sound.ensure();
        },
      });
      global.addEventListener('keydown', h.keydown);
      global.addEventListener('keyup', h.keyup);
      global.addEventListener('resize', h.resize);
      global.addEventListener('pointerdown', h.unlock, true);
      document.addEventListener('visibilitychange', h.vis);

      this._onCanvasDown = (e) => this._onPointerDown(e);
      this._onCanvasMove = (e) => this._onPointerMove(e);
      this._onCanvasUp = (e) => this._onPointerUp(e);
      this.canvas.addEventListener('pointerdown', this._onCanvasDown);
      this.canvas.addEventListener('pointermove', this._onCanvasMove);
      this.canvas.addEventListener('pointerup', this._onCanvasUp);
      this.canvas.addEventListener('pointercancel', this._onCanvasUp);
      this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());

      this._onRootClick = (e) => {
        const btn = e.target && e.target.closest ? e.target.closest('[data-avg]') : null;
        if (!btn) return;
        const act = btn.getAttribute('data-avg');
        if (btn.blur) btn.blur();
        this.sound.ensure();
        if (act === 'start' || act === 'restart') {
          this.sound.ui();
          this.restart();
        } else if (act === 'resume') {
          this.resume();
        } else if (act === 'pause') {
          this.togglePause();
        } else if (act === 'mute') {
          this.toggleMute();
        }
      };
      this.root.addEventListener('click', this._onRootClick);

      if (global.ResizeObserver) {
        this._ro = new global.ResizeObserver(() => this.resize());
        this._ro.observe(this.root);
      }
    }

    // ------------------------------------------------------------ размеры
    resize() {
      const cw = this.root.clientWidth || global.innerWidth || 1280;
      const ch = this.root.clientHeight || global.innerHeight || 720;
      if (cw < 40 || ch < 40) return;
      const dpr = Math.min(global.devicePixelRatio || 1, 2);
      const pw = Math.round(cw * dpr);
      const ph = Math.round(ch * dpr);
      if (this.canvas.width === pw && this.canvas.height === ph) return;

      const aspect = cw / ch;
      let W, H;
      if (aspect >= 1.28) {
        H = 720;
        W = Math.round(H * aspect);
      } else {
        W = 940;
        H = Math.round(W / aspect);
      }
      this.W = W;
      this.H = H;
      this.groundY = H - 150;
      this.minY = 92;
      this.maxY = this.groundY - 40;
      this.scale = cw / W;

      this.canvas.width = pw;
      this.canvas.height = ph;

      const res = clamp(Math.max(pw / W, 1), 1, 2.5);
      this.bg = buildBackground(W, H, this.groundY, res, this.theme || getAviaTheme());
      this.initSnow();

      // удерживаем самолёт в новых границах
      const p = this.player;
      if (p) {
        p.x = clamp(p.x, 56, W * 0.62);
        p.y = clamp(p.y, this.minY, this.maxY);
      }
      this.decor.forEach((d) => {
        d.y = clamp(d.y, 60, this.groundY - 120);
      });
    }

    initSnow() {
      const W = this.W;
      const H = this.H;
      const th = this.theme || getAviaTheme();
      const n = Math.max(20, Math.round(clamp((W * H) / 6800, 80, 230) * (th.partCount || 1)));
      this.snow = [];
      for (let i = 0; i < n; i++) {
        const z = Math.random();
        const zz = Math.pow(z, 1.7);
        this.snow.push({
          x: rand(-20, W + 20),
          y: rand(-10, H),
          z: zz,
          r: lerp(0.7, 3.6, zz),
          vy: lerp(24, 96, zz) * (th.particles === 'snow' ? 1 : 0.62),
          vx: -lerp(6, 34, zz) * (th.particles === 'snow' ? 1 : 1.5),
          ph: rand(0, TAU),
          sp: rand(0.5, 1.6),
          rot: rand(0, TAU),
          vr: rand(-1.6, 1.6),
          col: th.partCols[(Math.random() * th.partCols.length) | 0],
        });
      }
    }

    // ------------------------------------------------------------ состояние
    makePlayer() {
      return {
        x: this.W * 0.2,
        y: this.H * 0.46,
        vx: 0,
        vy: 0,
        hp: 100,
        maxHp: 100,
        bank: 0,
        prop: 0,
        invuln: 0,
        alive: true,
        hitFlash: 0,
      };
    }

    resetRun() {
      this.enemies.length = 0;
      this.pvo.length = 0;
      this.pBullets.length = 0;
      this.eBullets.length = 0;
      this.parts.length = 0;
      this.texts.length = 0;
      this.decor = [];
      this.player = this.makePlayer();
      this.playerMissile = null;
      this.missileReady = true;
      this.fireTimer = 0;
      this.shootSide = 0;
      this.touch = null;
      this.keys = {};
      this.score = 0;
      this.displayScore = 0;
      this.combo = 0;
      this.comboT = 0;
      this.lives = 3;
      this.runT = 0;
      this.diff = 1;
      this.wave = 1;
      this.spawnT = 1.4;
      this.pvoT = 26;
      this.waveT = 26;
      this.respawnT = 0;
      this.shake = 0;
      this.flash = 0;
      this.timeScale = 1;
      this.slowT = 0;
      this.banner = null;
    }

    start() {
      this.sound.ensure();
      if (this.state === 'playing') return;
      if (this.state === 'paused') return this.resume();
      this.resetRun();
      this.state = 'playing';
      this.showScreen(null);
      this.banner = { text: 'В БОЙ!', sub: 'Держи небо чистым', t: 0, dur: 1.5, color: '#ffffff' };
      this.sound.resume();
      this.sound.start();
      this._updateIcons();
      if (typeof this.opts.onStart === 'function') {
        try { this.opts.onStart(); } catch (e) { console.error(e); }
      }
    }

    restart() {
      this.state = 'attract';
      this.resetRun();
      this.start();
    }

    pause() {
      if (this.state !== 'playing') return;
      this.state = 'paused';
      this.sound.pause();
      this.sound.setEngine(0, 0);
      this.sound.suspend();
      this.showScreen('pause');
      this._updateIcons();
    }

    resume() {
      if (this.state !== 'paused') return;
      this.state = 'playing';
      this.showScreen(null);
      this.sound.resume();
      this.sound.ui();
      this._updateIcons();
    }

    togglePause() {
      if (this.state === 'playing') this.pause();
      else if (this.state === 'paused') this.resume();
    }

    toggleMute() {
      this.setMuted(!this.sound.muted);
    }

    setMuted(m) {
      this.sound.ensure();
      this.sound.setMuted(m);
      storageSet('aviation_muted', m ? '1' : '0');
      this._updateIcons();
      if (!m) this.sound.ui();
    }

    showScreen(name) {
      this.screen = name;
      Object.keys(this.screens).forEach((k) => {
        this.screens[k].classList.toggle('is-on', k === name);
      });
    }

    _updateIcons() {
      if (!this.elMute) return;
      this.elMute.innerHTML = this.sound.muted ? ICON_SOUND_OFF : ICON_SOUND_ON;
      this.elPause.innerHTML = this.state === 'paused' ? ICON_PLAY : ICON_PAUSE;
      this.elPause.hidden = !(this.state === 'playing' || this.state === 'paused');
      this.elMute.hidden = this.state === 'attract' && this.opts.hideAttractUI;
    }

    gameOver() {
      if (this.state !== 'playing') return;
      this.state = 'gameover';
      this.sound.setEngine(0, 0);
      this.sound.gameOver();
      const s = Math.round(this.score);
      if (s > this.best) {
        this.best = s;
        storageSet(this.opts.bestScoreKey, s);
      }
      if (this.elFinal) this.elFinal.textContent = fmtScore(s);
      if (this.elBest) this.elBest.textContent = fmtScore(this.best);
      if (this.opts.showGameOver) this.showScreen('over');
      this._updateIcons();
      if (typeof this.opts.onGameOver === 'function') {
        try { this.opts.onGameOver(s); } catch (e) { console.error(e); }
      }
    }

    destroy() {
      if (this._raf) global.cancelAnimationFrame(this._raf);
      const h = this._h;
      if (h) {
        global.removeEventListener('keydown', h.keydown);
        global.removeEventListener('keyup', h.keyup);
        global.removeEventListener('resize', h.resize);
        global.removeEventListener('pointerdown', h.unlock, true);
        document.removeEventListener('visibilitychange', h.vis);
      }
      if (this._ro) this._ro.disconnect();
      if (this.root && this.root.parentNode) this.root.parentNode.removeChild(this.root);
      this.sound.destroy();
    }

    // ------------------------------------------------------------ ввод
    _onKeyDown(e) {
      const tgt = e.target;
      if (tgt && (tgt.tagName === 'INPUT' || tgt.tagName === 'TEXTAREA' || tgt.tagName === 'SELECT' || tgt.isContentEditable)) return;
      const code = e.code;
      this.sound.ensure();

      if (this.state === 'playing' && (code === 'Space' || code.indexOf('Arrow') === 0)) e.preventDefault();

      if (this.state === 'attract') {
        if (this.opts.startOnSpace && (code === 'Space' || code === 'Enter') && !e.repeat) {
          e.preventDefault();
          this.start();
        }
        return;
      }
      if (this.state === 'gameover') {
        if ((code === 'Enter' || code === 'KeyR') && !e.repeat) {
          e.preventDefault();
          this.restart();
        }
        return;
      }
      if (code === 'KeyP' || code === 'Escape') {
        if (!e.repeat) this.togglePause();
        return;
      }
      if (code === 'KeyM') {
        if (!e.repeat) this.toggleMute();
        return;
      }
      if (this.state === 'paused') {
        if ((code === 'Space' || code === 'Enter') && !e.repeat) {
          e.preventDefault();
          this.resume();
        }
        return;
      }
      // playing
      this.keys[code] = true;
      if (code === 'Space' && !e.repeat) this.tryLaunchMissile();
    }

    _onKeyUp(e) {
      this.keys[e.code] = false;
    }

    _toWorld(e) {
      const r = this.canvas.getBoundingClientRect();
      return {
        x: ((e.clientX - r.left) / Math.max(1, r.width)) * this.W,
        y: ((e.clientY - r.top) / Math.max(1, r.height)) * this.H,
      };
    }

    _onPointerDown(e) {
      this.sound.ensure();
      if (this.state === 'attract') {
        if (this.opts.startOnClick) this.start();
        return;
      }
      if (this.state !== 'playing') return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      e.preventDefault();
      const w = this._toWorld(e);
      const lift = e.pointerType === 'touch' ? 48 : 0;
      this.touch = { id: e.pointerId, x: w.x, y: w.y - lift, lift };
      try { this.canvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      this.tryLaunchMissile();
    }

    _onPointerMove(e) {
      if (!this.touch || e.pointerId !== this.touch.id) return;
      const w = this._toWorld(e);
      this.touch.x = w.x;
      this.touch.y = w.y - this.touch.lift;
    }

    _onPointerUp(e) {
      if (this.touch && e.pointerId === this.touch.id) this.touch = null;
    }

    // ------------------------------------------------------------ цикл
    _loop(ts) {
      this._raf = global.requestAnimationFrame((t) => this._loop(t));
      if (this._last == null) this._last = ts;
      let dt = (ts - this._last) / 1000;
      this._last = ts;
      if (!(dt > 0)) dt = 0;
      if (dt > 0.05) dt = 0.05;
      try {
        this.update(dt);
        this.render();
      } catch (err) {
        if (!this._errShown) {
          this._errShown = true;
          console.warn('[AviaGame]', err);
        }
      }
    }

    update(dt) {
      if (this.state === 'paused') return;
      this.t += dt;
      this.updateSkyFx(dt);
      this.updateSnow(dt);

      if (this.state === 'attract') {
        this.updateAttract(dt);
        return;
      }
      if (this.state === 'gameover') {
        this.updateParticles(dt);
        this.updateTexts(dt);
        this.updateDecor(dt);
        this.shake *= Math.exp(-5 * dt);
        if (this.shake < 0.05) this.shake = 0;
        this.flash *= Math.exp(-7 * dt);
        if (this.flash < 0.004) this.flash = 0;
        this.sound.setEngine(0, 0);
        return;
      }

      // ---- playing ----
      if (this.slowT > 0) {
        this.slowT -= dt;
        this.timeScale += (1 - this.timeScale) * (1 - Math.exp(-2.4 * dt));
      } else {
        this.timeScale = 1;
      }
      const wdt = dt * this.timeScale;

      this.runT += dt;
      this.diff = 1 + this.runT / 42 + this.score / 8000;

      if (this.banner) {
        this.banner.t += dt;
        if (this.banner.t > this.banner.dur) this.banner = null;
      }
      if (this.comboT > 0) {
        this.comboT -= dt;
        if (this.comboT <= 0) this.combo = 0;
      }

      // спавн врагов
      this.spawnT -= wdt;
      if (this.spawnT <= 0) this.spawnWave();
      // ПВО
      this.pvoT -= wdt;
      if (this.pvoT <= 0) this.spawnPvo();
      // волны
      this.waveT -= wdt;
      if (this.waveT <= 0) {
        this.wave++;
        this.waveT = 26;
        this.showBanner('ВОЛНА ' + this.wave, 'Противник плотнее — держись', 2.0, '#bfe4ff');
      }

      const p = this.player;
      if (!p.alive) {
        this.respawnT -= dt;
        if (this.respawnT <= 0) {
          if (this.lives > 0) this.respawnPlayer();
          else this.gameOver();
        }
      } else {
        this.updatePlayer(wdt);
      }

      this.updateBullets(wdt);
      this.updateEnemies(wdt);
      this.updateMissiles(wdt);
      this.updatePvo(wdt);
      this.updateParticles(wdt);
      this.updateTexts(dt);

      this.shake *= Math.exp(-5 * dt);
      if (this.shake < 0.05) this.shake = 0;
      this.flash *= Math.exp(-7 * dt);
      if (this.flash < 0.004) this.flash = 0;

      this.displayScore += (this.score - this.displayScore) * (1 - Math.exp(-8 * dt));
      if (Math.abs(this.score - this.displayScore) < 0.6) this.displayScore = this.score;

      const spd = Math.min(1, Math.hypot(p.vx, p.vy) / 440);
      this.sound.setEngine(p.alive ? 0.82 + spd * 0.18 : 0, spd);
    }

    showBanner(text, sub, dur, color) {
      this.banner = { text, sub: sub || '', t: 0, dur: dur || 1.6, color: color || '#ffffff' };
    }

    // ------------------------------------------------------------ аттракт
    updateAttract(dt) {
      this.updateParticles(dt);
      this.updateTexts(dt);
      this.updateDecor(dt);
      this.shake *= Math.exp(-5 * dt);
      if (this.shake < 0.05) this.shake = 0;
      this.flash *= Math.exp(-7 * dt);
      this.sound.setEngine(0, 0);

      this.decorT -= dt;
      if (this.decorT <= 0 && this.decor.length < 2) {
        this.decorT = rand(5.5, 9.5);
        const n = 2 + (Math.random() < 0.4 ? 1 : 0);
        const baseY = rand(this.H * 0.2, this.H * 0.46);
        const vx = rand(150, 190);
        for (let i = 0; i < n; i++) {
          this.decor.push({
            x: -140 - i * 86,
            y: clamp(baseY + (i % 2 ? 34 : -10) + i * 10, 70, this.groundY - 140),
            vx: vx + rand(-4, 4),
            prop: rand(0, TAU),
            smokeT: rand(0, 0.1),
            scale: 0.62,
            ph: rand(0, TAU),
          });
        }
      }
    }

    updateDecor(dt) {
      for (let i = this.decor.length - 1; i >= 0; i--) {
        const d = this.decor[i];
        d.x += d.vx * dt;
        d.prop += dt * 36;
        d.y += Math.sin(this.t * 0.9 + d.ph) * 6 * dt;
        d.smokeT -= dt;
        if (d.smokeT <= 0) {
          d.smokeT = 0.05;
          this.addSmoke(d.x - 64 * d.scale, d.y + 1, -20 + rand(-6, 6), rand(-6, 6), 3.2, 1.1, 18, 'smokeWhite', 0.22);
        }
        if (d.x > this.W + 220) this.decor.splice(i, 1);
      }
    }

    updateSnow(dt) {
      const W = this.W;
      const H = this.H;
      for (const f of this.snow) {
        f.ph += f.sp * dt;
        f.rot += f.vr * dt;
        f.x += (f.vx + Math.sin(f.ph) * 22) * dt;
        f.y += f.vy * dt;
        if (f.y > H + 12) {
          f.y = -12;
          f.x = rand(-20, W + 20);
        }
        if (f.x < -24) f.x += W + 48;
        else if (f.x > W + 24) f.x -= W + 48;
      }
    }

    updateSkyFx(dt) {
      if (this.theme && !this.theme.skyFx) return;   // звёзды, падающие звёзды и мерцание окон — только ночью и вечером
      const ss = this.ss;
      if (ss.life > 0) {
        ss.life -= dt;
        ss.x += ss.vx * dt;
        ss.y += ss.vy * dt;
      } else {
        ss.t -= dt;
        if (ss.t <= 0) {
          ss.t = rand(6, 15);
          ss.life = rand(0.5, 0.85);
          ss.maxLife = ss.life;
          ss.x = rand(this.W * 0.12, this.W * 0.9);
          ss.y = rand(20, this.H * 0.22);
          ss.vx = -rand(520, 760);
          ss.vy = rand(150, 300);
        }
      }
      const fl = this.bg && this.bg.flickers;
      if (fl && fl.length) {
        this._flickT -= dt;
        if (this._flickT <= 0) {
          this._flickT = rand(0.2, 0.8);
          this._flickOn = Math.random() < 0.5 ? null : pick(fl);
        }
      }
    }

    // ------------------------------------------------------------ игрок
    updatePlayer(dt) {
      const p = this.player;
      const W = this.W;
      const k = this.keys;
      p.invuln = Math.max(0, p.invuln - dt);
      p.hitFlash = Math.max(0, p.hitFlash - dt * 6);

      let ix = 0;
      let iy = 0;
      if (k.KeyA || k.ArrowLeft) ix -= 1;
      if (k.KeyD || k.ArrowRight) ix += 1;
      if (k.KeyW || k.ArrowUp) iy -= 1;
      if (k.KeyS || k.ArrowDown) iy += 1;

      const SPDX = 470;
      const SPDY = 430;
      let tvx = ix * SPDX;
      let tvy = iy * SPDY;
      if (this.touch) {
        const dx = this.touch.x - p.x;
        const dy = this.touch.y - p.y;
        const d = Math.hypot(dx, dy);
        if (d > 5) {
          const s = Math.min(1, d / 70);
          tvx = (dx / d) * SPDX * s;
          tvy = (dy / d) * SPDY * s;
        } else {
          tvx = 0;
          tvy = 0;
        }
      } else if (ix && iy) {
        tvx *= 0.7071;
        tvy *= 0.7071;
      }

      const kk = 1 - Math.exp(-12 * dt);
      p.vx += (tvx - p.vx) * kk;
      p.vy += (tvy - p.vy) * kk;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.x = clamp(p.x, 56, W * 0.62);
      p.y = clamp(p.y, this.minY, this.maxY);

      const targetBank = clamp(p.vy / SPDY, -1, 1) * 0.2 + 0.02;
      p.bank += (targetBank - p.bank) * (1 - Math.exp(-9 * dt));
      p.prop += dt * (34 + Math.min(30, Math.hypot(p.vx, p.vy) * 0.05));

      this.fireTimer -= dt;
      const firing = !!k.Space || !!this.touch;
      if (firing && this.fireTimer <= 0) {
        this.fireTimer = 0.085;
        this.playerShoot();
      }
    }

    playerShoot() {
      const p = this.player;
      const guns = [[23, -16], [20, 17]];
      const g = guns[this.shootSide];
      this.shootSide ^= 1;
      const gx = p.x + g[0];
      const gy = p.y + g[1];
      this.pBullets.push({
        x: gx,
        y: gy,
        vx: 1500 + rand(-30, 30),
        vy: rand(-14, 14) + p.vy * 0.15,
        life: 1.3,
        dmg: 1,
      });
      this.muzzleFlash(gx + 6, gy, 15);
      if (Math.random() < 0.5) {
        this.parts.push({ k: 'd', x: gx - 8, y: gy + 2, vx: -rand(80, 160), vy: rand(-60, 20), rot: rand(0, TAU), vr: rand(-14, 14), size: 2.4, life: 0.4, maxLife: 0.4, col: '#ffcf6a' });
      }
      this.sound.gun();
    }

    tryLaunchMissile() {
      if (this.state !== 'playing' || !this.player.alive) return;
      if (this.playerMissile || !this.missileReady) return;
      this.launchMissile();
    }

    launchMissile() {
      const p = this.player;
      const m = {
        x: p.x + 6,
        y: p.y + 22,
        angle: 0.12,
        speed: 240,
        target: null,
        life: 3.6,
        smokeT: 0,
      };
      m.target = this.pickMissileTarget(m.x, m.y);
      this.playerMissile = m;
      this.missileReady = false;
      this.sound.missileLaunch();
      this.shake = Math.max(this.shake, 2.6);
      for (let i = 0; i < 7; i++) {
        this.addSmoke(p.x + 6 - i * 5, p.y + 24 + rand(-3, 3), rand(-60, -10), rand(-16, 16), 7 + i * 1.6, 0.5, 26, 'smokeWhite', 0.5);
      }
      this.addPuff(m.x, m.y, 0, 0, 14, 90, 0.12, 'fireHot', 0.9, true, 0, 0);
    }

    pickMissileTarget(x, y) {
      let best = null;
      let bestD = Infinity;
      for (const e of this.enemies) {
        if (e.dead) continue;
        const d = Math.hypot(e.x - x, e.y - y);
        if (d < bestD && e.x > -30) {
          bestD = d;
          best = e;
        }
      }
      for (const t of this.pvo) {
        if (t.dead) continue;
        const d = Math.hypot(t.x - x, t.y - y);
        if (d < bestD) {
          bestD = d;
          best = t;
        }
      }
      return best;
    }

    updateMissiles(dt) {
      const m = this.playerMissile;
      if (!m) return;
      m.life -= dt;
      if (m.life <= 0) {
        this.explodeMissile(m.x, m.y);
        return;
      }
      let tgt = m.target;
      if (tgt && (tgt.dead || tgt.hp <= 0)) {
        tgt = m.target = this.pickMissileTarget(m.x, m.y);
      }
      if (tgt) {
        const tx = tgt.x + (tgt.vx || 0) * 0.14;
        const ty = tgt.y + (tgt.vy || 0) * 0.14;
        const desired = Math.atan2(ty - m.y, tx - m.x);
        let d = desired - m.angle;
        while (d > Math.PI) d -= TAU;
        while (d < -Math.PI) d += TAU;
        const maxTurn = 5.4 * dt;
        m.angle += clamp(d, -maxTurn, maxTurn);
      } else {
        let d = -m.angle;
        while (d > Math.PI) d -= TAU;
        while (d < -Math.PI) d += TAU;
        m.angle += clamp(d, -1.6 * dt, 1.6 * dt);
      }
      m.speed = Math.min(660, m.speed + 950 * dt);
      m.x += Math.cos(m.angle) * m.speed * dt;
      m.y += Math.sin(m.angle) * m.speed * dt;

      m.smokeT -= dt;
      while (m.smokeT <= 0) {
        m.smokeT += 0.017;
        const bx = m.x - Math.cos(m.angle) * 15;
        const by = m.y - Math.sin(m.angle) * 15;
        this.addSmoke(bx, by, -Math.cos(m.angle) * 26 + rand(-14, 14), -Math.sin(m.angle) * 26 + rand(-14, 14), 6.5, 0.6, 24, 'smokeWhite', 0.42);
      }

      if (tgt) {
        const rr = (tgt.r || 24) * 0.85 + 12;
        if ((m.x - tgt.x) ** 2 + (m.y - tgt.y) ** 2 < rr * rr) {
          this.explodeMissile(m.x, m.y);
          return;
        }
      }
      for (const e of this.enemies) {
        if (e.dead) continue;
        if ((m.x - e.x) ** 2 + (m.y - e.y) ** 2 < (e.r * 0.85 + 10) ** 2) {
          this.explodeMissile(m.x, m.y);
          return;
        }
      }
      if (m.x > this.W + 90 || m.x < -90 || m.y < -90 || m.y > this.H + 90) {
        this.playerMissile = null;
        this.missileReady = true;
      }
    }

    explodeMissile(x, y) {
      this.playerMissile = null;
      this.missileReady = true;
      this.explodeFx(x, y, 1.2, 'big');
      this.addRing(x, y, 12, 300, 0.5, 4, '255,220,150');
      this.shake = Math.max(this.shake, 11);
      this.flash = Math.max(this.flash, 0.07);
      this.flashColor = '255,240,210';
      this.sound.explosion(1.25);
      this.airburst(x, y, 100, 6);
    }

    airburst(x, y, R, dmg) {
      const R2 = R * R;
      for (let i = this.eBullets.length - 1; i >= 0; i--) {
        const b = this.eBullets[i];
        if (b.kind === 'flak') continue;
        if ((b.x - x) ** 2 + (b.y - y) ** 2 < R2) {
          this.addSpark(b.x, b.y, 2);
          this.eBullets[i] = this.eBullets[this.eBullets.length - 1];
          this.eBullets.pop();
        }
      }
      for (const e of this.enemies) {
        if (e.dead) continue;
        const rr = R + e.r;
        if ((e.x - x) ** 2 + (e.y - y) ** 2 < rr * rr) this.damageEnemy(e, dmg);
      }
      for (const t of this.pvo) {
        if (t.dead) continue;
        const rr = R + t.r * 0.6;
        if ((t.x - x) ** 2 + (t.y - y) ** 2 < rr * rr) this.damagePvo(t, 99);
      }
    }

    // ------------------------------------------------------------ пули
    updateBullets(dt) {
      const W = this.W;
      for (let i = this.pBullets.length - 1; i >= 0; i--) {
        const b = this.pBullets[i];
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        b.life -= dt;
        let dead = b.life <= 0 || b.x > W + 60 || b.y < -40 || b.y > this.groundY + 50;
        if (!dead) {
          for (const e of this.enemies) {
            if (e.dead) continue;
            const dx = b.x - e.x;
            const dy = b.y - e.y;
            const rr = e.r * 0.9 + 3;
            if (dx * dx + dy * dy < rr * rr) {
              this.damageEnemy(e, b.dmg);
              this.addSpark(b.x, b.y, 2);
              dead = true;
              break;
            }
          }
        }
        if (!dead) {
          for (const t of this.pvo) {
            if (t.dead) continue;
            const dx = b.x - t.x;
            const dy = b.y - (t.y - 6);
            if (dx * dx + dy * dy < (t.r + 6) ** 2) {
              this.damagePvo(t, b.dmg);
              this.addSpark(b.x, b.y, 2);
              dead = true;
              break;
            }
          }
        }
        if (dead) {
          this.pBullets[i] = this.pBullets[this.pBullets.length - 1];
          this.pBullets.pop();
        }
      }

      const p = this.player;
      for (let i = this.eBullets.length - 1; i >= 0; i--) {
        const b = this.eBullets[i];
        b.age += dt;
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        let dead = false;
        if (b.kind === 'flak') {
          b.trailT -= dt;
          if (b.trailT <= 0) {
            b.trailT = 0.026;
            this.addSmoke(b.x, b.y, rand(-8, 8), rand(-8, 8), 3.4, 0.45, 26, 'smokeDark', 0.36);
          }
          const ddx = b.tx - b.x;
          const ddy = b.ty - b.y;
          const passed = ddx * b.vx + ddy * b.vy <= 0;
          if (passed || b.age > 3.2 || b.x < -40 || b.x > W + 40 || b.y > this.groundY + 20) {
            dead = true;
            this.flakBurst(b);
          }
        } else if (b.x < -60 || b.x > W + 60 || b.y < -60 || b.y > this.H + 40 || b.age > 5) {
          dead = true;
        } else if (p.alive && p.invuln <= 0) {
          const dx = p.x - b.x;
          const dy = p.y - b.y;
          const rr = b.r + 14;
          if (dx * dx + dy * dy < rr * rr) {
            this.damagePlayer(b.dmg);
            this.addSpark(b.x, b.y, 3);
            dead = true;
          }
        }
        if (dead) {
          this.eBullets[i] = this.eBullets[this.eBullets.length - 1];
          this.eBullets.pop();
        }
      }
    }

    flakBurst(b) {
      this.explodeFx(b.x, b.y, 0.5, 'flak');
      this.addRing(b.x, b.y, 6, 150, 0.32, 2.5, '255,170,90');
      this.sound.flak();
      this.shake = Math.max(this.shake, 3.2);
      const p = this.player;
      if (p.alive && p.invuln <= 0) {
        const dx = p.x - b.x;
        const dy = p.y - b.y;
        if (dx * dx + dy * dy < (b.explodeR + 10) ** 2) this.damagePlayer(b.dmg);
      }
    }

    // ------------------------------------------------------------ враги
    enemyConfig(type, diff) {
      const d = Math.min(diff, 3.6);
      if (type === 'bomber') {
        return { sprite: 'bomber', scale: 0.98, hp: 8 + Math.floor(d * 1.3), r: 46, vx: -(48 + d * 8), score: 260, fireRate: 2.2, amp: 14 };
      }
      if (type === 'drone') {
        return { sprite: 'drone', scale: 0.86, hp: 1, r: 20, vx: -(200 + d * 24), score: 60, fireRate: 0, amp: 46 };
      }
      return { sprite: 'fighter', scale: 0.92, hp: 2 + Math.floor(d * 1.1), r: 30, vx: -(88 + d * 18), score: 100, fireRate: Math.max(0.72, 1.55 - d * 0.13), amp: 30 };
    }

    spawnEnemy(type, x, y) {
      const c = this.enemyConfig(type, this.diff);
      const e = Object.assign(
        { type, x, y, baseY: y, t: 0, phase: rand(0, TAU), fireT: rand(0.55, 1.4), vy: 0, dead: false, hitFlash: 0, smokeT: 0 },
        c
      );
      e.maxHp = e.hp;
      this.enemies.push(e);
      return e;
    }

    spawnWave() {
      const d = this.diff;
      this.spawnT = Math.max(0.95, 2.55 - this.runT * 0.016 - d * 0.12) + rand(0, 0.35);
      if (this.enemies.length > 13) return;
      let count = 1 + Math.floor(Math.random() * (d < 1.6 ? 1.8 : 2.6));
      count = Math.min(3, count);
      const roll = Math.random();
      let type = 'fighter';
      if (this.runT > 14 && roll > 0.78) type = 'drone';
      else if (this.runT > 26 && roll < 0.22) type = 'bomber';

      const baseY = rand(this.minY + 40, this.maxY - 50);
      const colX = this.W + 60;
      for (let i = 0; i < count; i++) {
        const yy = clamp(baseY + (i - (count - 1) / 2) * 66 + rand(-10, 10), this.minY + 24, this.maxY - 16);
        this.spawnEnemy(type, colX + i * 78 + rand(0, 20), yy);
      }
      if (count >= 2 && this.runT > 20 && type === 'fighter' && Math.random() < 0.35) {
        this.spawnEnemy('drone', colX + count * 78 + 30, rand(this.minY + 40, this.maxY - 40));
      }
    }

    updateEnemies(dt) {
      const p = this.player;
      for (let i = this.enemies.length - 1; i >= 0; i--) {
        const e = this.enemies[i];
        e.t += dt;
        e.hitFlash = Math.max(0, e.hitFlash - dt * 7);
        if (e.dead) {
          this.enemies.splice(i, 1);
          continue;
        }
        e.x += e.vx * dt;
        if (e.type === 'drone') {
          const ny = e.baseY + Math.sin(e.t * 3.2 + e.phase) * e.amp;
          e.vy = (ny - e.y) / Math.max(dt, 1e-4);
          e.y = ny;
        } else if (e.type === 'fighter') {
          const wantY = (p.alive ? p.y : e.baseY) + Math.sin(e.t * 1.4 + e.phase) * 30;
          const step = clamp(wantY - e.y, -1, 1) * 28 * dt;
          e.y += step;
          e.vy = step / Math.max(dt, 1e-4);
          e.y = clamp(e.y, this.minY, this.maxY);
        } else {
          const ny = e.baseY + Math.sin(e.t * 0.9 + e.phase) * e.amp;
          e.vy = (ny - e.y) / Math.max(dt, 1e-4);
          e.y = ny;
        }

        if (e.type !== 'drone') {
          e.fireT -= dt;
          if (e.fireT <= 0 && e.x < this.W - 30 && e.x > 120 && p.alive) {
            e.fireT = e.fireRate * rand(0.85, 1.25);
            if (e.type === 'fighter') {
              this.enemyShoot(e, 0);
            } else {
              this.enemyShoot(e, -10);
              this.enemyShoot(e, 12);
            }
          }
        }

        if (e.x < -110) {
          this.enemies.splice(i, 1);
          continue;
        }

        if (p.alive && p.invuln <= 0) {
          const dx = p.x - e.x;
          const dy = p.y - e.y;
          if (dx * dx + dy * dy < (e.r * 0.72 + 16) ** 2) {
            this.damageEnemy(e, 3);
            this.damagePlayer(30);
          }
        }
      }
    }

    enemyShoot(e, offset) {
      const p = this.player;
      const k = e.scale;
      const sx = e.x - 46 * k;
      const sy = e.y + (offset || 0) * k;
      const sp = e.type === 'bomber' ? 330 : 400 + this.diff * 14;
      const lead = Math.max(0, (sx - p.x) / sp);
      const tx = p.x + p.vx * lead * 0.55;
      const ty = p.y + p.vy * lead * 0.55;
      const a = Math.atan2(ty - sy, tx - sx) + rand(-0.05, 0.05);
      this.eBullets.push({
        kind: e.type === 'bomber' ? 'heavy' : 'bolt',
        x: sx,
        y: sy,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        r: e.type === 'bomber' ? 7 : 5,
        dmg: e.type === 'bomber' ? 12 : 8,
        age: 0,
      });
      this.muzzleFlash(sx, sy, 13);
      this.sound.enemyGun();
    }

    damageEnemy(e, dmg) {
      if (e.dead) return;
      e.hp -= dmg;
      e.hitFlash = 1;
      if (e.hp <= 0) {
        this.killEnemy(e);
      } else {
        this.sound.hit();
      }
    }

    killEnemy(e) {
      if (e.dead) return;
      e.dead = true;
      const big = e.type === 'bomber' ? 1.55 : e.type === 'drone' ? 0.55 : 0.95;
      this.explodeFx(e.x, e.y, big, e.type === 'bomber' ? 'big' : 'normal');
      this.addDebris(e.x, e.y, e.type === 'bomber' ? 8 : 5, e.vx * 0.4);
      this.shake = Math.max(this.shake, big * 6.5);
      this.sound.explosion(big);
      this.awardKill(e.score, e.x, e.y);
    }

    awardKill(base, x, y) {
      this.combo = Math.min(9, this.combo + 1);
      this.comboT = 2.8;
      const mult = 1 + Math.max(0, this.combo - 1) * 0.25;
      const gain = Math.round(base * mult);
      this.score += gain;
      this.addText(x, y - 16, '+' + gain, '#ffe6a6', 16 + Math.min(6, this.combo));
      if (this.combo >= 2) {
        this.addText(x, y - 36, '×' + mult.toFixed(2).replace('.', ','), '#ffb35c', 14);
      }
    }

    // ------------------------------------------------------------ ПВО
    spawnPvo() {
      if (this.pvo.length >= 2) {
        this.pvoT = 10;
        return;
      }
      this.pvoT = rand(26, 36);
      const x = rand(Math.max(this.W * 0.5, 480), this.W - 80);
      this.pvo.push({
        kind: 'pvo',
        x,
        y: this.groundY + 10,
        hp: 2,
        maxHp: 2,
        r: 32,
        angle: -Math.PI / 2,
        fireT: 2.2,
        burst: 0,
        burstT: 0,
        flash: 0,
        dead: false,
        hitFlash: 0,
        t: rand(0, 6),
        vx: 0,
        vy: 0,
        score: 150,
      });
      this.showBanner('ПВО В СЕКТОРЕ!', 'Пулемёт её не достанет — жми ПРОБЕЛ: ракета сама найдёт цель', 2.8, '#ffa06a');
      this.sound.siren();
    }

    updatePvo(dt) {
      const p = this.player;
      for (let i = this.pvo.length - 1; i >= 0; i--) {
        const t = this.pvo[i];
        if (t.dead) {
          this.pvo.splice(i, 1);
          continue;
        }
        t.t += dt;
        t.hitFlash = Math.max(0, t.hitFlash - dt * 6);
        t.flash = Math.max(0, t.flash - dt * 9);

        let want = t.angle;
        if (p.alive) {
          const tx = p.x + p.vx * 0.25;
          const ty = p.y + p.vy * 0.25;
          want = clamp(Math.atan2(ty - (t.y - 10), tx - t.x), -Math.PI + 0.12, -0.12);
        }
        let d = want - t.angle;
        while (d > Math.PI) d -= TAU;
        while (d < -Math.PI) d += TAU;
        t.angle += clamp(d, -1.5 * dt, 1.5 * dt);

        if (t.burst > 0) {
          t.burstT -= dt;
          if (t.burstT <= 0) {
            this.pvoShoot(t);
            t.burst--;
            t.burstT = 0.17;
          }
        } else if (p.alive) {
          t.fireT -= dt;
          if (t.fireT <= 0 && t.x < this.W - 10) {
            t.fireT = Math.max(1.5, 2.9 - this.diff * 0.2) + rand(0, 0.5);
            t.burst = 2;
            t.burstT = 0;
          }
        }

        if (p.alive && p.invuln <= 0) {
          const dx = p.x - t.x;
          const dy = p.y - (t.y - 8);
          if (dx * dx + dy * dy < (t.r + 6) ** 2) this.damagePlayer(26);
        }
      }
    }

    pvoShoot(t) {
      const p = this.player;
      const bx = t.x + Math.cos(t.angle) * 34;
      const by = t.y - 10 + Math.sin(t.angle) * 34;
      const dist = Math.hypot(p.x - bx, p.y - by);
      const tt = dist / 430;
      const tx = clamp(p.x + p.vx * tt * 0.8 + rand(-28, 28), 20, this.W - 20);
      const ty = clamp(p.y + p.vy * tt * 0.8 + rand(-22, 22), 20, this.groundY - 10);
      const a = Math.atan2(ty - by, tx - bx);
      this.eBullets.push({
        kind: 'flak',
        x: bx,
        y: by,
        vx: Math.cos(a) * 430,
        vy: Math.sin(a) * 430,
        tx,
        ty,
        r: 6,
        dmg: 16,
        explodeR: 62,
        age: 0,
        trailT: 0,
      });
      t.flash = 1;
      this.muzzleFlash(bx, by, 17);
      this.addSmoke(bx, by, Math.cos(a) * 40, Math.sin(a) * 40, 8, 0.4, 30, 'smokeWhite', 0.45);
      this.sound.enemyGun();
    }

    damagePvo(t, dmg) {
      if (t.dead) return;
      t.hp -= dmg;
      t.hitFlash = 1;
      if (t.hp <= 0) {
        t.dead = true;
        this.explodeFx(t.x, t.y - 8, 1.35, 'big');
        this.addDebris(t.x, t.y - 10, 8, 0);
        this.addDebris(t.x, t.y - 10, 4, 0);
        this.shake = Math.max(this.shake, 12);
        this.sound.explosion(1.35);
        this.awardKill(t.score, t.x, t.y - 40);
      } else {
        this.addSpark(t.x, t.y - 10, 3);
        this.sound.hit();
      }
    }

    // ------------------------------------------------------------ игрок: урон
    damagePlayer(dmg) {
      const p = this.player;
      if (!p.alive || p.invuln > 0) return;
      p.hp -= dmg;
      p.hitFlash = 1;
      p.invuln = 0.4;
      this.shake = Math.max(this.shake, 5 + dmg * 0.22);
      this.flash = Math.max(this.flash, 0.12);
      this.flashColor = '255,90,60';
      this.sound.playerHit();
      this.addText(p.x, p.y - 46, '-' + dmg, '#ff9480', 15);
      this.addSpark(p.x + 10, p.y, 6, 220);
      if (p.hp <= 0) {
        p.hp = 0;
        this.killPlayer();
      }
    }

    killPlayer() {
      const p = this.player;
      p.alive = false;
      this.lives--;
      this.slowT = 0.95;
      this.timeScale = 0.32;
      this.explodeFx(p.x, p.y, 1.9, 'huge');
      this.addDebris(p.x, p.y, 12, 0);
      this.addRing(p.x, p.y, 14, 420, 0.6, 5, '255,230,190');
      this.shake = 26;
      this.flash = 0.5;
      this.flashColor = '255,224,196';
      this.sound.explosion(1.9);
      this.playerMissile = null;
      this.missileReady = true;
      this.eBullets.length = 0; // после гибели экран чистый — честный респаун
      if (this.lives > 0) {
        this.respawnT = 1.8;
      } else {
        this.respawnT = 1.6;
        this.showBanner('БОРТ СБИТ', '', 1.5, '#ff9480');
      }
    }

    respawnPlayer() {
      const p = this.player;
      p.alive = true;
      p.hp = p.maxHp;
      p.x = this.W * 0.18;
      p.y = clamp(this.H * 0.45, this.minY + 20, this.maxY - 20);
      p.vx = 0;
      p.vy = 0;
      p.bank = 0;
      p.invuln = 2.4;
      p.hitFlash = 0;
      this.playerMissile = null;
      this.missileReady = true;
      this.touch = null;
      // расчищаем вражеские пули рядом с точкой возрождения
      for (let i = this.eBullets.length - 1; i >= 0; i--) {
        const b = this.eBullets[i];
        if ((b.x - p.x) ** 2 + (b.y - p.y) ** 2 < 280 * 280) {
          this.eBullets[i] = this.eBullets[this.eBullets.length - 1];
          this.eBullets.pop();
        }
      }
      this.addRing(p.x, p.y, 6, 220, 0.45, 2.5, '140,235,255');
    }

    // ------------------------------------------------------------ частицы
    addPuff(x, y, vx, vy, size, grow, life, spr, alpha, add, buoy, drag) {
      if (this.parts.length > 1000) {
        for (let i = 0; i < this.parts.length; i++) {
          if (this.parts[i].k === 'p') {
            this.parts[i] = this.parts[this.parts.length - 1];
            this.parts.pop();
            break;
          }
        }
      }
      this.parts.push({
        k: 'p',
        x,
        y,
        vx,
        vy,
        size,
        grow,
        life,
        maxLife: life,
        spr,
        alpha,
        add: !!add,
        buoy: buoy == null ? -14 : buoy,
        drag: drag == null ? 1.3 : drag,
      });
    }

    addSmoke(x, y, vx, vy, size, life, grow, spr, alpha, add) {
      this.addPuff(x, y, vx, vy, size, grow == null ? 26 : grow, life, spr || 'smokeDark', alpha == null ? 0.45 : alpha, add, -18, 1.4);
    }

    addSpark(x, y, n, speed) {
      for (let i = 0; i < n; i++) {
        const a = rand(0, TAU);
        const s = rand(50, speed || 260);
        this.parts.push({
          k: 's',
          x,
          y,
          vx: Math.cos(a) * s,
          vy: Math.sin(a) * s,
          life: rand(0.18, 0.5),
          maxLife: 0.5,
          w: rand(1.2, 2.4),
          col: Math.random() < 0.5 ? '255,216,130' : '255,150,70',
        });
      }
    }

    addRing(x, y, r, vr, life, w, col) {
      this.parts.push({ k: 'r', x, y, r, vr, life, maxLife: life, w, col });
    }

    addDebris(x, y, n, vx0) {
      for (let i = 0; i < n; i++) {
        const a = rand(0, TAU);
        const s = rand(60, 270);
        this.parts.push({
          k: 'd',
          x: x + rand(-8, 8),
          y: y + rand(-8, 8),
          vx: Math.cos(a) * s + (vx0 || 0) * 0.5,
          vy: Math.sin(a) * s - rand(20, 90),
          rot: rand(0, TAU),
          vr: rand(-10, 10),
          size: rand(3, 8),
          life: rand(0.7, 1.5),
          maxLife: 1.5,
          col: Math.random() < 0.4 ? '#ff8a3c' : '#2c3648',
        });
      }
    }

    addText(x, y, text, col, size) {
      this.texts.push({ x, y, text, col, size: size || 15, life: 1.1, maxLife: 1.1 });
    }

    muzzleFlash(x, y, size) {
      this.parts.push({ k: 'm', x, y, size: size || 12, life: 0.05, maxLife: 0.05 });
    }

    explodeFx(x, y, size, kind) {
      // вспышка
      this.addPuff(x, y, 0, 0, 26 * size, 300 * size, 0.15, 'fireHot', 0.95, true, 0, 0);
      this.addRing(x, y, 8, 150 * size, 0.42, 3.2 * size, '255,210,140');
      if (size > 0.8) this.addRing(x, y, 4, 84 * size, 0.5, 2, '255,255,255');
      // огонь
      const nf = Math.round(5 * size + 2);
      for (let i = 0; i < nf; i++) {
        const a = rand(0, TAU);
        const s = rand(20, 115) * size;
        this.addPuff(
          x + Math.cos(a) * 6 * size,
          y + Math.sin(a) * 6 * size,
          Math.cos(a) * s,
          Math.sin(a) * s,
          rand(9, 18) * size,
          rand(50, 92) * size,
          rand(0.32, 0.62),
          Math.random() < 0.5 ? 'fireHot' : 'fire',
          0.9,
          true,
          -30,
          2.2
        );
      }
      // дым
      const ns = Math.round(5 * size + 2);
      for (let i = 0; i < ns; i++) {
        const a = rand(0, TAU);
        const s = rand(12, 62) * size;
        this.addPuff(
          x + Math.cos(a) * 8,
          y + Math.sin(a) * 8,
          Math.cos(a) * s - 20,
          Math.sin(a) * s - 22,
          rand(14, 24) * size,
          rand(26, 46) * size,
          rand(0.75, 1.45),
          Math.random() < 0.35 ? 'smokeWhite' : 'smokeDark',
          0.5,
          false,
          -24,
          1.1
        );
      }
      // искры
      const nsp = Math.round(14 * size + 6);
      for (let i = 0; i < nsp; i++) {
        const a = rand(0, TAU);
        const s = rand(90, 430) * size;
        this.parts.push({
          k: 's',
          x,
          y,
          vx: Math.cos(a) * s,
          vy: Math.sin(a) * s,
          life: rand(0.25, 0.7),
          maxLife: 0.7,
          w: rand(1.2, 2.6),
          col: Math.random() < 0.5 ? '255,214,130' : '255,150,70',
        });
      }
    }

    updateParticles(dt) {
      const parts = this.parts;
      for (let i = parts.length - 1; i >= 0; i--) {
        const q = parts[i];
        q.life -= dt;
        if (q.life <= 0) {
          parts[i] = parts[parts.length - 1];
          parts.pop();
          continue;
        }
        if (q.k === 'p') {
          const dr = Math.exp(-q.drag * dt);
          q.vx *= dr;
          q.vy = q.vy * dr + q.buoy * dt;
          q.x += q.vx * dt;
          q.y += q.vy * dt;
          q.size += q.grow * dt;
        } else if (q.k === 's') {
          const dr = Math.exp(-1.6 * dt);
          q.vx *= dr;
          q.vy = q.vy * dr + 260 * dt;
          q.x += q.vx * dt;
          q.y += q.vy * dt;
        } else if (q.k === 'r') {
          q.r += q.vr * dt;
        } else if (q.k === 'd') {
          q.vy += 420 * dt;
          q.vx *= Math.exp(-0.4 * dt);
          q.x += q.vx * dt;
          q.y += q.vy * dt;
          q.rot += q.vr * dt;
        }
      }
    }

    updateTexts(dt) {
      const t = this.texts;
      for (let i = t.length - 1; i >= 0; i--) {
        const q = t[i];
        q.life -= dt;
        q.y -= 38 * dt;
        if (q.life <= 0) {
          t[i] = t[t.length - 1];
          t.pop();
        }
      }
    }
  }

  /* =====================================================================
   *  РЕНДЕР
   * ===================================================================== */
  Object.assign(Game.prototype, {
    render() {
      const ctx = this.ctx;
      if (!ctx || !this.bg) return;
      const W = this.W;
      const H = this.H;
      const scale = this.scale;

      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = '#04091b';
      ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);

      // параллакс: чуть смещаем фон за самолётом + медленный дрейф
      const p = this.player;
      const parX = clamp(-(p.x / W - 0.2) * 34, -16, 16) + Math.sin(this.t * 0.06) * 4;
      const sh = this.shake;
      const ox = sh > 0.1 ? rand(-sh, sh) : 0;
      const oy = sh > 0.1 ? rand(-sh, sh) : 0;
      // масштаб с учётом DPR канваса (иначе на телефонах с pixelRatio 2 картинка рисуется в левом верхнем углу в полразмера)
      const _dpr = this.canvas.width / Math.max(1, this.root.clientWidth || global.innerWidth || W);
      const _s = scale * (_dpr > 0 ? _dpr : 1);
      ctx.setTransform(_s, 0, 0, _s, ox * _s, oy * _s);

      const bg = this.bg;
      ctx.drawImage(bg.canvas, -bg.M + parX, -bg.M, bg.W, bg.H);

      // «живое» окно, которое иногда гаснет
      if (this._flickOn) {
        ctx.fillStyle = 'rgba(8,16,34,0.72)';
        ctx.fillRect(this._flickOn.x + parX, this._flickOn.y, 5, 6.5);
      }

      this.drawBackgroundFx(ctx, parX);
      this.drawSnow(ctx, false);
      this.drawDecor(ctx);

      const inGame = this.state !== 'attract';
      if (inGame) {
        for (const t of this.pvo) this.drawPvo(ctx, t);
        for (const e of this.enemies) this.drawEnemy(ctx, e);
        for (const b of this.eBullets) this.drawEnemyBullet(ctx, b);
        this.drawMissile(ctx);
        this.drawPlayer(ctx);
        for (const b of this.pBullets) this.drawPlayerBullet(ctx, b);
      }

      this.drawParticles(ctx);
      this.drawTexts(ctx);
      this.drawSnow(ctx, true);

      if (this.flash > 0.004) {
        ctx.fillStyle = 'rgba(' + this.flashColor + ',' + Math.min(0.65, this.flash).toFixed(3) + ')';
        ctx.fillRect(-60, -60, W + 120, H + 120);
      }

      this.drawVignette(ctx);
      if (inGame) this.drawHud(ctx);
    },

    drawBackgroundFx(ctx, parX) {
      const bg = this.bg;
      const t = this.t;
      // мерцающие звёзды
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (const s of bg.twinkles) {
        const a = 0.25 + 0.65 * Math.sin(t * s.sp + s.ph);
        if (a <= 0.03) continue;
        ctx.fillStyle = 'rgba(214,234,255,' + a.toFixed(3) + ')';
        ctx.beginPath();
        ctx.arc(s.x + parX, s.y, s.r, 0, TAU);
        ctx.fill();
      }
      ctx.restore();

      // красные маяки на крышах
      for (const b of bg.beacons) {
        const on = Math.sin(t * 2.4 + b.ph) > 0.3;
        const a = on ? 1 : 0.12;
        this.drawGlow(ctx, b.x + parX, b.y, 10, '255,70,60', a * 0.8);
        ctx.fillStyle = 'rgba(255,130,110,' + (0.35 + a * 0.65).toFixed(3) + ')';
        ctx.beginPath();
        ctx.arc(b.x + parX, b.y, 1.8, 0, TAU);
        ctx.fill();
      }

      // падающая звезда
      const ss = this.ss;
      if (ss.life > 0) {
        const k = clamp(ss.life / ss.maxLife, 0, 1);
        const x2 = ss.x - ss.vx * 0.1;
        const y2 = ss.y - ss.vy * 0.1;
        const g = ctx.createLinearGradient(ss.x, ss.y, x2, y2);
        g.addColorStop(0, 'rgba(255,255,255,' + (0.9 * k).toFixed(3) + ')');
        g.addColorStop(1, 'rgba(160,210,255,0)');
        ctx.strokeStyle = g;
        ctx.lineWidth = 1.8;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(ss.x, ss.y);
        ctx.lineTo(x2, y2);
        ctx.stroke();
      }
    },

    drawSnow(ctx, near) {
      const th = this.theme || getAviaTheme();
      if (th.particles !== 'snow') {
        // весной — лепестки, летом — зелёные листочки, осенью — осенние листья
        for (const f of this.snow) {
          const isNear = f.z >= 0.72;
          if (isNear !== near) continue;
          const leaf = th.particles !== 'petals';
          ctx.save();
          ctx.translate(f.x, f.y);
          ctx.rotate(f.rot);
          ctx.globalAlpha = near ? 0.55 + f.z * 0.4 : 0.25 + f.z * 0.3;
          ctx.fillStyle = f.col || '#ffffff';
          const pw = f.r * (leaf ? 1.9 : 1.5), ph = f.r * (leaf ? 0.95 : 0.75);
          ctx.beginPath();
          ctx.ellipse(0, 0, pw, ph, 0, 0, TAU);
          ctx.fill();
          if (leaf) {
            ctx.strokeStyle = 'rgba(0,0,0,0.18)';
            ctx.lineWidth = 0.8;
            ctx.beginPath();
            ctx.moveTo(-pw * 0.7, 0);
            ctx.lineTo(pw * 0.7, 0);
            ctx.stroke();
          }
          ctx.restore();
        }
        return;
      }
      for (const f of this.snow) {
        const isNear = f.z >= 0.72;
        if (isNear !== near) continue;
        if (near) {
          if (f.z > 0.9 && f.r > 2.4) {
            // крупная узорная снежинка
            ctx.save();
            ctx.translate(f.x, f.y);
            ctx.rotate(f.rot);
            ctx.strokeStyle = 'rgba(238,246,255,' + (0.5 + f.z * 0.4).toFixed(3) + ')';
            ctx.lineWidth = 1.1;
            ctx.lineCap = 'round';
            const rr = f.r * 1.5;
            ctx.beginPath();
            for (let i = 0; i < 6; i++) {
              const a = (i * Math.PI) / 3;
              ctx.moveTo(0, 0);
              ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
              const bx = Math.cos(a) * rr * 0.62;
              const by = Math.sin(a) * rr * 0.62;
              ctx.moveTo(bx, by);
              ctx.lineTo(bx + Math.cos(a + 0.8) * rr * 0.3, by + Math.sin(a + 0.8) * rr * 0.3);
              ctx.moveTo(bx, by);
              ctx.lineTo(bx + Math.cos(a - 0.8) * rr * 0.3, by + Math.sin(a - 0.8) * rr * 0.3);
            }
            ctx.stroke();
            ctx.restore();
          } else {
            ctx.fillStyle = 'rgba(234,243,255,' + (0.3 + f.z * 0.55).toFixed(3) + ')';
            ctx.beginPath();
            ctx.arc(f.x, f.y, f.r, 0, TAU);
            ctx.fill();
            if (f.z > 0.82) {
              ctx.fillStyle = 'rgba(234,243,255,0.07)';
              ctx.beginPath();
              ctx.arc(f.x, f.y, f.r * 2.4, 0, TAU);
              ctx.fill();
            }
          }
        } else {
          ctx.fillStyle = 'rgba(220,235,252,' + (0.12 + f.z * 0.5).toFixed(3) + ')';
          ctx.beginPath();
          ctx.arc(f.x, f.y, Math.max(0.5, f.r * 0.8), 0, TAU);
          ctx.fill();
        }
      }
    },

    drawGlow(ctx, x, y, r, rgb, alpha) {
      if (!(alpha > 0.01)) return;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, 'rgba(' + rgb + ',' + Math.min(1, 0.85 * alpha).toFixed(3) + ')');
      g.addColorStop(0.4, 'rgba(' + rgb + ',' + Math.min(1, 0.3 * alpha).toFixed(3) + ')');
      g.addColorStop(1, 'rgba(' + rgb + ',0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, TAU);
      ctx.fill();
      ctx.restore();
    },

    drawLight(ctx, x, y, r, rgb, alpha) {
      this.drawGlow(ctx, x, y, r, rgb, alpha);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = 'rgba(' + rgb + ',' + Math.min(1, 0.45 + 0.55 * alpha).toFixed(3) + ')';
      ctx.beginPath();
      ctx.arc(x, y, Math.max(1.1, r * 0.2), 0, TAU);
      ctx.fill();
      ctx.restore();
    },

    drawHealthBar(ctx, x, y, w, h, frac, rgb1, rgb2) {
      ctx.save();
      ctx.fillStyle = 'rgba(4,10,22,0.62)';
      rrPath(ctx, x - 1.5, y - 1.5, w + 3, h + 3, 3.5);
      ctx.fill();
      const fw = Math.max(2, w * clamp(frac, 0, 1));
      const g = ctx.createLinearGradient(x, 0, x + w, 0);
      g.addColorStop(0, 'rgb(' + rgb1 + ')');
      g.addColorStop(1, 'rgb(' + rgb2 + ')');
      ctx.fillStyle = g;
      rrPath(ctx, x, y, fw, h, 2.5);
      ctx.fill();
      ctx.restore();
    },

    drawFlame(ctx, x, y, power, seed, k) {
      k = k || 1;
      const len = (20 + power * 26) * k * (0.86 + 0.14 * Math.sin(seed * 37));
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const g = ctx.createLinearGradient(x, 0, x - len, 0);
      g.addColorStop(0, 'rgba(190,238,255,0.95)');
      g.addColorStop(0.25, 'rgba(255,192,92,0.85)');
      g.addColorStop(0.7, 'rgba(255,100,40,0.42)');
      g.addColorStop(1, 'rgba(255,60,20,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(x, y - 6 * k);
      ctx.quadraticCurveTo(x - len * 0.5, y - 3.6 * k, x - len, y);
      ctx.quadraticCurveTo(x - len * 0.5, y + 3.6 * k, x, y + 6 * k);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(255,250,232,0.9)';
      ctx.beginPath();
      ctx.moveTo(x, y - 2.8 * k);
      ctx.quadraticCurveTo(x - len * 0.28, y - 1.6 * k, x - len * 0.46, y);
      ctx.quadraticCurveTo(x - len * 0.28, y + 1.6 * k, x, y + 2.8 * k);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    },

    // вращающийся винт: диск смаза + лопасти + жёлтые кончики (в координатах арта, центр в 0,0)
    drawPropLocal(ctx, angle) {
      ctx.fillStyle = 'rgba(220,236,255,0.10)';
      ctx.beginPath();
      ctx.ellipse(0, 0, 5.5, 46, 0, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = 'rgba(220,236,255,0.26)';
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.lineCap = 'round';
      for (let j = 0; j < 3; j++) {
        const a = angle + j * (Math.PI / 3);
        const dx = Math.cos(a) * 4.5;
        const dy = Math.sin(a) * 46;
        ctx.strokeStyle = 'rgba(18,36,56,' + (0.55 - j * 0.15).toFixed(3) + ')';
        ctx.lineWidth = 2.6 - j * 0.6;
        ctx.beginPath();
        ctx.moveTo(dx, dy);
        ctx.lineTo(-dx, -dy);
        ctx.stroke();
      }
      const dx0 = Math.cos(angle) * 4.5;
      const dy0 = Math.sin(angle) * 46;
      ctx.strokeStyle = '#ffd166';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(dx0 * 0.82, dy0 * 0.84);
      ctx.lineTo(dx0 * 1.03, dy0 * 1.02);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-dx0 * 0.82, -dy0 * 0.84);
      ctx.lineTo(-dx0 * 1.03, -dy0 * 1.02);
      ctx.stroke();
    },

    drawDecor(ctx) {
      const s = this.art.player;
      for (const d of this.decor) {
        const k = d.scale;
        if (d.x < -200 || d.x > this.W + 240) continue;
        ctx.save();
        ctx.translate(d.x, d.y);
        ctx.rotate(Math.sin(this.t * 0.9 + d.ph) * 0.04);
        ctx.drawImage(s.canvas, -s.ox * k, -s.oy * k, s.w * k, s.h * k);
        ctx.save();
        ctx.translate(94 * k, 0);
        ctx.scale(k, k);
        this.drawPropLocal(ctx, d.prop);
        ctx.restore();
        const blink = 0.5 + 0.5 * Math.sin(this.t * 5 + d.ph);
        this.drawLight(ctx, -15 * k, -56 * k, 8 * k, '255,74,74', blink > 0.6 ? 0.95 : 0.25);
        this.drawLight(ctx, -18 * k, 61 * k, 8 * k, '84,255,170', blink < 0.4 ? 0.95 : 0.25);
        ctx.restore();
      }
    },

    drawPlayer(ctx) {
      const p = this.player;
      if (!p.alive) return;
      const k = PLANE_K;
      const s = this.art.player;
      ctx.save();
      ctx.translate(p.x, p.y + Math.sin(this.t * 2.3) * 2.2);
      ctx.rotate(p.bank);
      if (p.invuln > 0) ctx.globalAlpha = 0.55 + 0.45 * Math.abs(Math.sin(this.t * 22));

      // тёплый огонёк выхлопа
      this.drawFlame(ctx, -63 * k, 1.8 * k, 0.38 + 0.16 * Math.sin(this.t * 31), this.t * 3.1, k * 0.8);

      ctx.drawImage(s.canvas, -s.ox * k, -s.oy * k, s.w * k, s.h * k);

      if (p.hitFlash > 0.02) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = Math.min(1, p.hitFlash) * 0.85;
        ctx.drawImage(s.flash, -s.ox * k, -s.oy * k, s.w * k, s.h * k);
        ctx.restore();
      }

      // винт
      ctx.save();
      ctx.translate(94 * k, 0);
      ctx.scale(k, k);
      this.drawPropLocal(ctx, p.prop);
      ctx.restore();

      // бортовые огни: красный — верхнее крыло, зелёный — нижнее, белый — киль
      const blink = 0.5 + 0.5 * Math.sin(this.t * 5 + 1.2);
      this.drawLight(ctx, -15 * k, -56 * k, 10 * k, '255,74,74', blink > 0.6 ? 0.95 : 0.25);
      this.drawLight(ctx, -18 * k, 61 * k, 10 * k, '84,255,170', blink < 0.4 ? 0.95 : 0.25);
      this.drawLight(ctx, -68 * k, -43 * k, 7 * k, '255,255,255', 0.35 + 0.4 * blink);
      ctx.restore();
    },

    drawMissile(ctx) {
      const m = this.playerMissile;
      if (!m) return;
      ctx.save();
      ctx.translate(m.x, m.y);
      ctx.rotate(m.angle);
      // пламя
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const fl = 22 + Math.sin(this.t * 58) * 5;
      const fg = ctx.createLinearGradient(-10, 0, -10 - fl, 0);
      fg.addColorStop(0, 'rgba(255,250,224,0.95)');
      fg.addColorStop(0.4, 'rgba(255,170,70,0.8)');
      fg.addColorStop(1, 'rgba(255,80,20,0)');
      ctx.fillStyle = fg;
      ctx.beginPath();
      ctx.moveTo(-9, -4.6);
      ctx.lineTo(-10 - fl, 0);
      ctx.lineTo(-9, 4.6);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      // корпус
      ctx.lineJoin = 'round';
      const body = ctx.createLinearGradient(0, -4.5, 0, 4.5);
      body.addColorStop(0, '#ffffff');
      body.addColorStop(0.5, '#d9e6f3');
      body.addColorStop(1, '#8ea8c4');
      ctx.fillStyle = body;
      ctx.strokeStyle = '#0c2136';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(15, 0);
      ctx.lineTo(6, -4);
      ctx.lineTo(-9, -4);
      ctx.lineTo(-9, 4);
      ctx.lineTo(6, 4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ff7a3c';
      ctx.beginPath();
      ctx.moveTo(15, 0);
      ctx.lineTo(6.5, -3.6);
      ctx.lineTo(6.5, 3.6);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#2d7d95';
      ctx.beginPath();
      ctx.moveTo(-9, -4);
      ctx.lineTo(-15.5, -8.5);
      ctx.lineTo(-12, -4);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-9, 4);
      ctx.lineTo(-15.5, 8.5);
      ctx.lineTo(-12, 4);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      this.drawGlow(ctx, m.x - Math.cos(m.angle) * 14, m.y - Math.sin(m.angle) * 14, 15, '255,170,90', 0.55 + 0.2 * Math.sin(this.t * 40));
    },

    drawPlayerBullet(ctx, b) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.lineCap = 'round';
      const len = 28;
      const g = ctx.createLinearGradient(b.x - len, b.y, b.x + 4, b.y);
      g.addColorStop(0, 'rgba(255,170,60,0)');
      g.addColorStop(0.5, 'rgba(255,190,90,0.7)');
      g.addColorStop(1, 'rgba(255,250,220,1)');
      ctx.strokeStyle = g;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(b.x - len, b.y - b.vy * 0.012);
      ctx.lineTo(b.x + 3, b.y);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.95)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(b.x - len * 0.45, b.y);
      ctx.lineTo(b.x + 3, b.y);
      ctx.stroke();
      ctx.restore();
    },

    drawEnemyBullet(ctx, b) {
      if (b.kind === 'flak') {
        const pulse = 0.75 + 0.25 * Math.sin(this.t * 26 + b.x * 0.05);
        this.drawGlow(ctx, b.x, b.y, 18, '255,150,70', 0.6 + 0.3 * pulse);
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = '#fff1cf';
        ctx.beginPath();
        ctx.arc(b.x, b.y, 3.8, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,180,90,' + (0.5 + 0.4 * pulse).toFixed(3) + ')';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(b.x, b.y, 6.5, 0, TAU);
        ctx.stroke();
        ctx.restore();
        return;
      }
      const heavy = b.kind === 'heavy';
      this.drawGlow(ctx, b.x, b.y, heavy ? 20 : 13, heavy ? '255,130,60' : '255,86,64', 0.75);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.lineCap = 'round';
      const sp = Math.hypot(b.vx, b.vy) || 1;
      const tl = heavy ? 26 : 16;
      const tx = b.x - (b.vx / sp) * tl;
      const ty = b.y - (b.vy / sp) * tl;
      const g = ctx.createLinearGradient(tx, ty, b.x, b.y);
      g.addColorStop(0, 'rgba(255,90,50,0)');
      g.addColorStop(1, heavy ? 'rgba(255,190,90,0.9)' : 'rgba(255,170,120,0.9)');
      ctx.strokeStyle = g;
      ctx.lineWidth = heavy ? 4.2 : 3;
      ctx.beginPath();
      ctx.moveTo(tx, ty);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      ctx.fillStyle = heavy ? '#ffe2b0' : '#fff0de';
      ctx.beginPath();
      ctx.arc(b.x, b.y, heavy ? 4.6 : 3, 0, TAU);
      ctx.fill();
      ctx.restore();
    },

    drawEnemy(ctx, e) {
      if (e.dead) return;
      if (e.x < -150 || e.x > this.W + 170) return;
      const art = this.art[e.sprite];
      const k = e.scale;
      ctx.save();
      ctx.translate(e.x, e.y);
      let tilt;
      if (e.type === 'drone') tilt = Math.cos(e.t * 3.2 + e.phase) * 0.26;
      else if (e.type === 'bomber') tilt = Math.sin(e.t * 0.9 + e.phase) * 0.05;
      else tilt = -clamp(e.vy / 150, -0.24, 0.24);
      ctx.rotate(tilt);
      ctx.rotate(Math.PI);
      ctx.scale(1, -1); // арт нарисован носом вправо — отражаем, чтобы самолёт летел влево
      if (e.type !== 'drone') this.drawFlame(ctx, -72 * k, 0, e.type === 'bomber' ? 1.05 : 0.85, this.t * 2 + e.phase, k);
      ctx.drawImage(art.canvas, -art.ox * k, -art.oy * k, art.w * k, art.h * k);
      if (e.hitFlash > 0.02) {
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = Math.min(1, e.hitFlash) * 0.85;
        ctx.drawImage(art.flash, -art.ox * k, -art.oy * k, art.w * k, art.h * k);
      }
      ctx.restore();

      if (e.type === 'drone') {
        this.drawLight(ctx, e.x - 25 * k, e.y, 11 * k, '255,80,64', 0.55 + 0.45 * Math.sin(this.t * 12 + e.phase));
      }
      if (e.hp < e.maxHp) {
        const bw = e.type === 'bomber' ? 58 : 40;
        this.drawHealthBar(ctx, e.x - bw / 2, e.y - e.r - 16, bw, 5, e.hp / e.maxHp, '255,96,72', '255,180,90');
      }
    },

    drawPvo(ctx, t) {
      if (t.dead) return;
      if (t.x < -90 || t.x > this.W + 90) return;
      const art = this.art.pvo;
      ctx.save();
      ctx.translate(t.x, t.y);
      ctx.drawImage(art.canvas, -art.ox, -art.oy, art.w, art.h);
      // вращающийся радар
      ctx.save();
      ctx.translate(30, 3);
      ctx.rotate(this.t * 1.7 + t.t);
      ctx.strokeStyle = '#9fb0ca';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, -11);
      ctx.stroke();
      ctx.fillStyle = '#c3d1e6';
      ctx.strokeStyle = '#16233a';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.ellipse(0, -14, 4.5, 7.5, 0, 0, TAU);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      // спаренные стволы
      ctx.save();
      ctx.translate(0, -10);
      ctx.rotate(t.angle);
      const rec = t.flash > 0 ? 4.5 * t.flash : 0;
      ctx.fillStyle = '#a7b8d0';
      ctx.strokeStyle = '#0a1522';
      ctx.lineWidth = 1.5;
      [-5, 5].forEach((oy) => {
        rrPath(ctx, 4 - rec, oy - 3, 40, 6, 2.5);
        ctx.fill();
        ctx.stroke();
      });
      ctx.fillStyle = '#38465e';
      ctx.fillRect(38 - rec, -8.5, 5, 7);
      ctx.fillRect(38 - rec, 1.5, 5, 7);
      ctx.restore();
      ctx.restore();

      const tipX = t.x + Math.cos(t.angle) * 46;
      const tipY = t.y - 10 + Math.sin(t.angle) * 46;
      this.drawLight(ctx, tipX, tipY, 9, '255,70,60', 0.4 + 0.6 * (0.5 + 0.5 * Math.sin(this.t * 6 + t.t)));
      if (t.hitFlash > 0.02) this.drawGlow(ctx, t.x, t.y - 10, 42, '255,255,255', t.hitFlash * 0.6);
      if (t.hp < t.maxHp) this.drawHealthBar(ctx, t.x - 26, t.y - 62, 52, 5, t.hp / t.maxHp, '255,96,72', '255,180,90');
    },

    drawParticles(ctx) {
      const parts = this.parts;
      const puffs = this.art.puffs;
      // обычные: дым, обломки
      for (let i = 0; i < parts.length; i++) {
        const q = parts[i];
        if (q.k === 'p') {
          if (q.add) continue;
          const a = q.alpha * Math.min(1, (q.life / q.maxLife) * 1.8);
          if (a <= 0.01) continue;
          ctx.globalAlpha = a;
          ctx.drawImage(puffs[q.spr], q.x - q.size, q.y - q.size, q.size * 2, q.size * 2);
        } else if (q.k === 'd') {
          const a = Math.min(1, (q.life / q.maxLife) * 1.6);
          ctx.globalAlpha = a;
          ctx.save();
          ctx.translate(q.x, q.y);
          ctx.rotate(q.rot);
          ctx.fillStyle = q.col;
          ctx.fillRect(-q.size / 2, -q.size / 3, q.size, q.size * 0.66);
          ctx.fillStyle = 'rgba(255,255,255,0.25)';
          ctx.fillRect(-q.size / 2, -q.size / 3, q.size, 1);
          ctx.restore();
        }
      }
      ctx.globalAlpha = 1;
      // аддитивные: огонь, искры, кольца, вспышки
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < parts.length; i++) {
        const q = parts[i];
        if (q.k === 'p' && q.add) {
          const a = q.alpha * Math.min(1, (q.life / q.maxLife) * 1.8);
          if (a <= 0.01) continue;
          ctx.globalAlpha = a;
          ctx.drawImage(puffs[q.spr], q.x - q.size, q.y - q.size, q.size * 2, q.size * 2);
        } else if (q.k === 's') {
          const a = clamp(q.life / q.maxLife, 0, 1);
          ctx.globalAlpha = 1;
          ctx.strokeStyle = 'rgba(' + q.col + ',' + a.toFixed(3) + ')';
          ctx.lineWidth = q.w;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(q.x, q.y);
          ctx.lineTo(q.x - q.vx * 0.022, q.y - q.vy * 0.022);
          ctx.stroke();
        } else if (q.k === 'r') {
          const a = clamp(q.life / q.maxLife, 0, 1);
          ctx.globalAlpha = 1;
          ctx.strokeStyle = 'rgba(' + q.col + ',' + (a * 0.85).toFixed(3) + ')';
          ctx.lineWidth = Math.max(0.6, q.w * a);
          ctx.beginPath();
          ctx.arc(q.x, q.y, q.r, 0, TAU);
          ctx.stroke();
        } else if (q.k === 'm') {
          const a = clamp(q.life / q.maxLife, 0, 1);
          ctx.globalAlpha = a;
          ctx.drawImage(puffs.fireHot, q.x - q.size, q.y - q.size, q.size * 2, q.size * 2);
        }
      }
      ctx.restore();
      ctx.globalAlpha = 1;
    },

    drawTexts(ctx) {
      if (!this.texts.length) return;
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (const q of this.texts) {
        const a = clamp(q.life / (q.maxLife * 0.55), 0, 1);
        ctx.globalAlpha = a;
        ctx.font = '800 ' + q.size + 'px ' + FONT;
        ctx.lineWidth = 3.5;
        ctx.strokeStyle = 'rgba(4,10,24,0.7)';
        ctx.strokeText(q.text, q.x, q.y);
        ctx.fillStyle = q.col;
        ctx.fillText(q.text, q.x, q.y);
      }
      ctx.restore();
    },

    drawVignette(ctx) {
      const W = this.W;
      const H = this.H;
      const vg = ctx.createRadialGradient(W * 0.5, H * 0.47, Math.min(W, H) * 0.42, W * 0.5, H * 0.5, Math.max(W, H) * 0.78);
      vg.addColorStop(0, 'rgba(2,6,16,0)');
      vg.addColorStop(1, 'rgba(2,6,16,0.52)');
      ctx.fillStyle = vg;
      ctx.fillRect(-60, -60, W + 120, H + 120);
    },

    drawHud(ctx) {
      const W = this.W;
      const H = this.H;
      const p = this.player;
      const t = this.t;
      ctx.save();
      ctx.textBaseline = 'alphabetic';
      ctx.textAlign = 'left';

      // ---------- счёт
      const sc = fmtScore(this.displayScore);
      ctx.save();
      ctx.shadowColor = 'rgba(0,8,24,0.7)';
      ctx.shadowBlur = 8;
      ctx.shadowOffsetY = 2;
      if ('letterSpacing' in ctx) ctx.letterSpacing = '3px';
      ctx.fillStyle = 'rgba(150,200,255,0.85)';
      ctx.font = '600 12px ' + FONT;
      ctx.fillText('СЧЁТ', 26, 32);
      if ('letterSpacing' in ctx) ctx.letterSpacing = '1px';
      ctx.fillStyle = '#ffffff';
      ctx.font = '800 36px ' + FONT;
      ctx.fillText(sc, 24, 68);
      if ('letterSpacing' in ctx) ctx.letterSpacing = '2px';
      ctx.fillStyle = 'rgba(170,205,240,0.6)';
      ctx.font = '600 12px ' + FONT;
      ctx.fillText('РЕКОРД ' + fmtScore(Math.max(this.best, this.score)), 26, 90);
      ctx.restore();
      if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';

      // ---------- серия
      if (this.combo >= 2) {
        const a = clamp(this.comboT / 0.6, 0, 1);
        const mult = 1 + (this.combo - 1) * 0.25;
        ctx.save();
        ctx.globalAlpha = a;
        ctx.font = '800 15px ' + FONT;
        ctx.fillStyle = '#ffb35c';
        ctx.shadowColor = 'rgba(0,0,0,0.6)';
        ctx.shadowBlur = 6;
        ctx.fillText('СЕРИЯ  ×' + mult.toFixed(2).replace('.', ','), 26, 114);
        ctx.restore();
      }

      // ---------- борта и корпус (справа, с отступом от кнопок)
      const rightX = W - 118;
      const barW = 190;
      const barH = 12;
      const bx = rightX - barW;
      const by = 70;
      const s = this.art.player;
      for (let i = 0; i < this.lives; i++) {
        const ix = rightX - 20 - i * 36;
        ctx.save();
        ctx.globalAlpha = 0.95;
        ctx.drawImage(s.canvas, ix - 21, 6, 46, 35);
        ctx.restore();
      }
      ctx.save();
      ctx.shadowColor = 'rgba(0,8,24,0.7)';
      ctx.shadowBlur = 6;
      ctx.fillStyle = 'rgba(150,200,255,0.85)';
      ctx.font = '600 12px ' + FONT;
      if ('letterSpacing' in ctx) ctx.letterSpacing = '3px';
      ctx.fillText('КОРПУС', bx, 62);
      if ('letterSpacing' in ctx) ctx.letterSpacing = '1px';
      ctx.textAlign = 'right';
      ctx.fillStyle = '#ffffff';
      ctx.font = '800 13px ' + FONT;
      ctx.fillText(Math.ceil(p.hp) + '%', rightX, 62);
      ctx.restore();
      ctx.save();
      rrPath(ctx, bx - 1.5, by - 1.5, barW + 3, barH + 3, 8);
      ctx.fillStyle = 'rgba(6,14,32,0.6)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(170,210,255,0.28)';
      ctx.lineWidth = 1;
      ctx.stroke();
      const frac = clamp(p.hp / p.maxHp, 0, 1);
      if (frac > 0.005) {
        const fw = Math.max(6, barW * frac);
        const g = ctx.createLinearGradient(bx, 0, bx + barW, 0);
        if (frac > 0.5) {
          g.addColorStop(0, '#41e0c8');
          g.addColorStop(1, '#1fb3a2');
        } else if (frac > 0.25) {
          g.addColorStop(0, '#ffd166');
          g.addColorStop(1, '#ff9a3c');
        } else {
          g.addColorStop(0, '#ff7a66');
          g.addColorStop(1, '#e0352b');
        }
        rrPath(ctx, bx, by, fw, barH, 6);
        ctx.fillStyle = g;
        ctx.shadowColor = frac > 0.5 ? 'rgba(60,230,205,0.55)' : frac > 0.25 ? 'rgba(255,190,90,0.5)' : 'rgba(255,90,70,0.6)';
        ctx.shadowBlur = 8;
        ctx.fill();
        ctx.shadowBlur = 0;
        ctx.fillStyle = 'rgba(255,255,255,0.22)';
        rrPath(ctx, bx + 1, by + 1.5, Math.max(0, fw - 2), barH * 0.38, 4);
        ctx.fill();
        if (p.hitFlash > 0.02) {
          ctx.fillStyle = 'rgba(255,255,255,' + Math.min(0.7, p.hitFlash * 0.7).toFixed(3) + ')';
          rrPath(ctx, bx, by, fw, barH, 6);
          ctx.fill();
        }
      }
      ctx.restore();

      // ---------- статус ракеты (слева снизу)
      const ready = this.missileReady && !this.playerMissile;
      const inFlight = !!this.playerMissile;
      const rx = 22;
      const ry = H - 56;
      const rw = 190;
      const rh = 38;
      ctx.save();
      rrPath(ctx, rx, ry, rw, rh, 12);
      ctx.fillStyle = 'rgba(6,14,32,0.55)';
      ctx.fill();
      ctx.strokeStyle = ready ? 'rgba(110,240,215,0.5)' : 'rgba(160,195,235,0.22)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      // иконка ракеты
      ctx.save();
      ctx.translate(rx + 25, ry + rh / 2);
      ctx.rotate(-0.5);
      ctx.fillStyle = ready ? '#8ff5e2' : 'rgba(160,185,215,0.65)';
      ctx.beginPath();
      ctx.moveTo(11, 0);
      ctx.lineTo(2, -4.5);
      ctx.lineTo(-9, -4.5);
      ctx.lineTo(-9, 4.5);
      ctx.lineTo(2, 4.5);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-9, -4.5);
      ctx.lineTo(-14, -8);
      ctx.lineTo(-12, -4.5);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-9, 4.5);
      ctx.lineTo(-14, 8);
      ctx.lineTo(-12, 4.5);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      ctx.font = '700 12.5px ' + FONT;
      if ('letterSpacing' in ctx) ctx.letterSpacing = '2px';
      ctx.fillStyle = ready ? 'rgba(143,245,226,' + (0.8 + 0.2 * Math.sin(t * 5)).toFixed(3) + ')' : 'rgba(190,210,235,0.78)';
      ctx.fillText(ready ? 'РАКЕТА ГОТОВА' : inFlight ? 'РАКЕТА В ПОЛЁТЕ' : 'ПЕРЕЗАРЯДКА', rx + 46, ry + rh / 2 + 4.5);
      if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
      ctx.restore();

      // ---------- подсказка в начале боя
      if (this.runT < 11) {
        const a = clamp((11 - this.runT) / 2, 0, 1) * 0.8;
        ctx.save();
        ctx.globalAlpha = a;
        ctx.font = '600 13px ' + FONT;
        ctx.textAlign = 'center';
        ctx.fillStyle = '#cfe2f6';
        ctx.shadowColor = 'rgba(0,8,24,0.7)';
        ctx.shadowBlur = 6;
        ctx.fillText('WASD / стрелки — манёвр   ·   ПРОБЕЛ — огонь и ракета   ·   можно вести самолёт мышью   ·   P — пауза', W / 2, H - 70);
        ctx.restore();
      }

      // ---------- баннер
      if (this.banner) {
        const b = this.banner;
        const aIn = clamp(b.t / 0.22, 0, 1);
        const aOut = clamp((b.dur - b.t) / 0.42, 0, 1);
        const a = Math.min(aIn, aOut);
        const pop = 1 + 0.14 * Math.max(0, 1 - b.t / 0.3);
        ctx.save();
        ctx.globalAlpha = a;
        ctx.translate(W / 2, 150);
        ctx.scale(pop, pop);
        ctx.textAlign = 'center';
        ctx.shadowColor = 'rgba(0,8,24,0.8)';
        ctx.shadowBlur = 16;
        ctx.fillStyle = b.color || '#ffffff';
        ctx.font = '900 40px ' + FONT;
        if ('letterSpacing' in ctx) ctx.letterSpacing = '6px';
        ctx.fillText(b.text, 0, 0);
        if ('letterSpacing' in ctx) ctx.letterSpacing = '1px';
        if (b.sub) {
          ctx.font = '600 14px ' + FONT;
          ctx.fillStyle = 'rgba(214,230,248,0.92)';
          ctx.fillText(b.sub, 0, 28);
        }
        ctx.restore();
      }
      ctx.restore();
    },
  });

  /* =====================================================================
   *  Публичный API и авто-инициализация
   * ===================================================================== */
  const AviaGame = {
    version: '3.0.0',
    create(container, options) {
      return new Game(container, options);
    },
    autoInit() {
      document.querySelectorAll('[data-avia-game]').forEach((el) => {
        if (el.__avia) return;
        let o = {};
        try {
          o = JSON.parse(el.getAttribute('data-avia-options') || '{}');
        } catch (e) { /* ignore */ }
        el.__avia = AviaGame.create(el, o);
      });
    },
  };

  global.AviaGame = AviaGame;

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => AviaGame.autoInit());
  } else {
    AviaGame.autoInit();
  }
})(window);
