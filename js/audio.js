// Toàn bộ âm thanh được tổng hợp bằng WebAudio, không cần file ngoài.
(function () {
  'use strict';
  const CG = window.CG, { rand } = CG;

  CG.createAudio = function (listener) {
    let ac = null, master = null, noiseBuf = null, muted = false, nextBird = 0;

    function init() {
      if (ac) { if (ac.state === 'suspended') ac.resume(); return; }
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      ac = new AC();
      master = ac.createGain();
      master.gain.value = muted ? 0 : 0.8;
      const comp = ac.createDynamicsCompressor();
      master.connect(comp).connect(ac.destination);
      noiseBuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      // Gió thảo nguyên.
      const wind = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(), lfo = ac.createOscillator(), lg = ac.createGain();
      wind.buffer = noiseBuf; wind.loop = true;
      f.type = 'lowpass'; f.frequency.value = 380;
      g.gain.value = 0.05; lfo.frequency.value = 0.13; lg.gain.value = 0.025;
      lfo.connect(lg).connect(g.gain);
      wind.connect(f).connect(g).connect(master);
      wind.start(); lfo.start();
    }

    // Đầu ra có hướng trái/phải và nhỏ dần theo khoảng cách.
    function out(pos, vol) {
      const g = ac.createGain();
      let v = vol, pan = 0;
      if (pos) {
        const dx = pos.x - listener.x, dz = pos.z - listener.z, d = Math.hypot(dx, dz);
        v = vol / (1 + d * 0.035);
        pan = d > 0.5 ? (dx * Math.cos(listener.yaw) - dz * Math.sin(listener.yaw)) / d : 0;
      }
      g.gain.value = v;
      if (ac.createStereoPanner) {
        const p = ac.createStereoPanner();
        p.pan.value = CG.clamp(pan * 0.85, -1, 1);
        g.connect(p).connect(master);
      } else g.connect(master);
      return g;
    }
    function tone(dst, type, f0, f1, t, dur, vol) {
      const o = ac.createOscillator(), g = ac.createGain();
      o.type = type;
      o.frequency.setValueAtTime(f0, t);
      o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol, t + Math.min(0.012, dur * 0.2));
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g).connect(dst);
      o.start(t); o.stop(t + dur + 0.02);
    }
    function hiss(dst, type, f0, f1, t, dur, vol, q) {
      const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
      s.buffer = noiseBuf;
      f.type = type; f.Q.value = q || 0.8;
      f.frequency.setValueAtTime(f0, t);
      f.frequency.exponentialRampToValueAtTime(f1, t + dur);
      g.gain.setValueAtTime(vol, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      s.connect(f).connect(g).connect(dst);
      s.start(t, rand(0, 1)); s.stop(t + dur + 0.02);
    }
    const on = (fn) => (...a) => { if (ac && !muted) fn(ac.currentTime, ...a); };

    return {
      init,
      get muted() { return muted; },
      setMuted(m) { muted = m; if (master) master.gain.value = m ? 0 : 0.8; },
      ambient: on((t, hour) => {
        if (t < nextBird) return;
        if (hour > 1.3) { // đêm: dế kêu, thỉnh thoảng có cú
          nextBird = t + rand(0.7, 1.9);
          const p = { x: listener.x + rand(-30, 30), z: listener.z + rand(-30, 30) };
          if (Math.random() < 0.07) { const o = out(p, 0.3); tone(o, 'sine', 390, 350, t, 0.22, 0.7); tone(o, 'sine', 370, 310, t + 0.38, 0.5, 0.7); return; }
          const c = out(p, 0.06), f0 = rand(4100, 4700);
          for (let i = 0; i < 5; i++) tone(c, 'sine', f0, f0, t + i * 0.055, 0.04, 0.8);
          return;
        }
        nextBird = t + rand(2.5, 7);
        const d = out({ x: listener.x + rand(-40, 40), z: listener.z + rand(-40, 40) }, 0.09), n = 2 + Math.floor(rand(0, 4)), f = rand(2200, 3600);
        for (let i = 0; i < n; i++) tone(d, 'sine', f * rand(0.9, 1.1), f * rand(1.1, 1.4), t + i * 0.13, 0.1, 0.8);
      }),
      shot: on((t) => {
        const d = out(null, 0.9);
        hiss(d, 'lowpass', 5200, 260, t, 0.42, 1);
        hiss(d, 'bandpass', 1500, 500, t + 0.05, 0.75, 0.22);
        tone(d, 'sine', 150, 38, t, 0.26, 1);
      }),
      pump: on((t) => { const d = out(null, 0.3); hiss(d, 'bandpass', 2200, 1200, t, 0.06, 1, 3); hiss(d, 'bandpass', 1500, 2600, t + 0.12, 0.06, 1, 3); }),
      shell: on((t) => { const d = out(null, 0.32); hiss(d, 'bandpass', 3000, 1700, t, 0.05, 1, 4); tone(d, 'square', 320, 180, t + 0.03, 0.04, 0.25); }),
      empty: on((t) => tone(out(null, 0.25), 'square', 900, 500, t, 0.03, 0.6)),
      rustle: on((t, pos, k) => { const d = out(pos, 0.6 * (k || 1)); for (let i = 0; i < 5; i++) hiss(d, 'highpass', 2600, 4200, t + i * 0.11 + rand(0, 0.04), 0.09, rand(0.3, 0.8)); }),
      cluck: on((t, pos) => { const d = out(pos, 0.42), n = 2 + Math.floor(rand(0, 3)), f = rand(420, 560); for (let i = 0; i < n; i++) tone(d, 'sawtooth', f * (i === n - 1 ? 1.5 : 1), f * 0.7, t + i * 0.12, i === n - 1 ? 0.18 : 0.07, 0.4); }),
      squawk: on((t, pos) => { const d = out(pos, 0.6), f = rand(700, 950); tone(d, 'sawtooth', f, f * 1.5, t, 0.08, 0.5); tone(d, 'sawtooth', f * 1.5, f * 0.5, t + 0.08, 0.28, 0.5); }),
      bossCrow: on((t, pos) => { const d = out(pos, 1.1); [[190, 240, 0.18], [240, 340, 0.2], [340, 300, 0.2], [330, 130, 0.75]].reduce((x, [a, b, l]) => { tone(d, 'sawtooth', a, b, x, l, 0.5); tone(d, 'square', a / 2, b / 2, x, l, 0.2); return x + l * 0.9; }, t); }),
      bossHit: on((t, pos) => { const d = out(pos, 0.8); tone(d, 'sawtooth', 260, 120, t, 0.2, 0.6); }),
      hiss: on((t, pos, k) => { const d = out(pos, 0.75 * (k || 1)); [0, 0.24].forEach((o) => { hiss(d, 'bandpass', 5200, 7600, t + o, 0.2, 0.9, 1.6); hiss(d, 'highpass', 6500, 8500, t + o, 0.16, 0.35); }); }),
      snakeDie: on((t, pos) => { const d = out(pos, 0.7); hiss(d, 'bandpass', 7000, 1400, t, 0.4, 0.9, 1.4); tone(d, 'sawtooth', 520, 90, t, 0.22, 0.3); }),
      block: on((t) => { const d = out(null, 0.4); tone(d, 'triangle', 1250, 880, t, 0.35, 0.8); tone(d, 'square', 2100, 1700, t, 0.1, 0.25); }),
      stomp: on((t, pos) => tone(out(pos, 0.9), 'sine', 75, 32, t, 0.22, 1)),
      twinkle: on((t, pos) => { const d = out(pos, 0.4); [1318, 1568, 2093, 2637].forEach((f, i) => tone(d, 'triangle', f, f, t + i * 0.07, 0.2, 0.5)); }),
      weak: on((t) => { const d = out(null, 0.3); tone(d, 'triangle', 1500, 2100, t, 0.09, 0.9); tone(d, 'triangle', 2250, 2250, t + 0.07, 0.16, 0.7); }),
      poof: on((t, pos) => { const d = out(pos, 0.9); hiss(d, 'lowpass', 1800, 240, t, 0.7, 0.9, 0.6); tone(d, 'sine', 210, 60, t, 0.25, 0.7); }),
      jump: on((t) => hiss(out(null, 0.16), 'bandpass', 500, 1300, t, 0.14, 0.8, 0.8)),
      land: on((t) => { const d = out(null, 0.28); tone(d, 'sine', 110, 50, t, 0.1, 0.9); hiss(d, 'lowpass', 900, 300, t, 0.09, 0.5, 0.7); }),
      wade: on((t, pos) => hiss(out(pos, 0.3), 'bandpass', 700, 1500, t, 0.3, 0.8, 0.7)),
      splash: on((t, pos) => hiss(out(pos, 0.7), 'bandpass', 900, 2400, t, 0.4, 0.8, 0.6)),
      ding: on((t, n) => { const f = 620 * Math.pow(2, Math.min(n, 14) / 12); tone(out(null, 0.2), 'triangle', f, f, t, 0.16, 0.8); }),
      power: on((t) => { const d = out(null, 0.3); [523, 659, 784, 1047].forEach((f, i) => tone(d, 'triangle', f, f, t + i * 0.06, 0.22, 0.7)); }),
      hurt: on((t) => { const d = out(null, 0.7); tone(d, 'sawtooth', 220, 55, t, 0.5, 0.6); hiss(d, 'lowpass', 900, 120, t, 0.4, 0.7); }),
      tick: on((t) => tone(out(null, 0.2), 'square', 1050, 1050, t, 0.05, 0.5)),
      end: on((t) => { const d = out(null, 0.35); [784, 659, 523, 392].forEach((f, i) => tone(d, 'triangle', f, f, t + i * 0.17, 0.3, 0.7)); })
    };
  };
})();
