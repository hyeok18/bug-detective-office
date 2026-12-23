// 브라운의 꽥 소리 합성기. 소리 파일 없이 Web Audio로 직접 만든다.
// 프리셋마다 음높이 곡선, 입 모양(포먼트: "우" → "에"), 걸걸함(진폭 떨림), 바람 소리를 다르게 준다.

const QUACK_PRESETS = {
  R4: { group: "real", file: "assets/sounds/quack-R4.mp3", name: "진짜 오리 꽥 (녹음)", desc: "실제 오리 울음에서 꽥 한 번만 잘라 냄" },
  R5: { group: "real", file: "assets/sounds/quack-R5.mp3", name: "진짜 오리 꾸에엑 (녹음)", desc: "조금 길게 끄는 실제 오리 울음" },
  R6: { group: "real", file: "assets/sounds/quack-R6.mp3", name: "진짜 오리 꽥꽥꽥 (녹음)", desc: "실제 오리가 연달아 우는 소리" },
  R1: {
    group: "real", name: "현실 꽥", desc: "지금 소리에 오리 특유의 거친 떨림을 더함",
    dur: 0.24, pitch: [[0, 470], [0.025, 560], [0.24, 340]], form: [[0, 1050, 2400]], q: [5, 7],
    rasp: 72, raspDepth: 0.35, sub: 0.25, noise: 0.05, drive: 0.25, vib: 0, attack: 0.006, hold: 0.09,
  },
  R2: {
    group: "real", name: "청둥오리 꽥", desc: "콧소리가 더 세고 끝이 '액' 하고 갈라짐",
    dur: 0.26, pitch: [[0, 430], [0.03, 500], [0.26, 290]], form: [[0, 1150, 2700], [0.12, 1250, 2900]], q: [7, 9],
    rasp: 85, raspDepth: 0.5, sub: 0.4, noise: 0.09, drive: 0.4, vib: 0, attack: 0.005, hold: 0.1,
  },
  R3: {
    group: "real", name: "꽥꽥꽥 (점점 낮게)", desc: "진짜 오리처럼 세 번, 갈수록 낮고 약하게",
    repeat: 3, gap: 0.06, stepMul: 0.9, stepVol: 0.8,
    dur: 0.19, pitch: [[0, 480], [0.02, 560], [0.19, 360]], form: [[0, 1100, 2500]], q: [6, 8],
    rasp: 75, raspDepth: 0.4, sub: 0.3, noise: 0.06, drive: 0.3, vib: 0, attack: 0.005, hold: 0.07,
  },
  now: {
    group: "real", name: "지금 소리", desc: "짧고 콧소리 나는 꽥 (비교용)",
    dur: 0.3, pitch: [[0, 310], [0.04, 420], [0.26, 240]], form: [[0, 1050, 2400]],
    rasp: 0, raspDepth: 0, noise: 0, drive: 0, vib: 0, attack: 0.015, hold: 0.12,
  },
  A: {
    group: "old",
    name: "꾸에엑 (기본)", desc: "우에서 에로 입이 벌어지는 꾸에엑",
    dur: 0.48, pitch: [[0, 250], [0.07, 360], [0.2, 390], [0.48, 210]],
    form: [[0, 420, 900], [0.07, 440, 950], [0.2, 680, 1900]],
    rasp: 45, raspDepth: 0.55, noise: 0.08, drive: 0.35, vib: 0, attack: 0.02, hold: 0.26,
  },
  B: {
    group: "old",
    name: "걸걸한 꾸에에엑", desc: "목이 쉰 듯 거칠고 낮은 소리",
    dur: 0.62, pitch: [[0, 210], [0.09, 300], [0.25, 310], [0.62, 160]],
    form: [[0, 380, 820], [0.09, 420, 900], [0.28, 640, 1750]],
    rasp: 31, raspDepth: 0.85, noise: 0.16, drive: 0.7, vib: 0, attack: 0.025, hold: 0.34,
  },
  C: {
    group: "old",
    name: "높고 찢어지는 꾸엑!", desc: "놀란 듯 짧고 날카로운 소리",
    dur: 0.36, pitch: [[0, 380], [0.05, 560], [0.14, 590], [0.36, 300]],
    form: [[0, 520, 1200], [0.05, 560, 1300], [0.14, 760, 2350]],
    rasp: 62, raspDepth: 0.45, noise: 0.1, drive: 0.45, vib: 0, attack: 0.01, hold: 0.16,
  },
  D: {
    group: "old",
    name: "늘어지는 꾸에에에엑", desc: "길게 끌다가 떨리며 내려가는 소리",
    dur: 0.95, pitch: [[0, 240], [0.1, 340], [0.35, 330], [0.95, 150]],
    form: [[0, 400, 880], [0.1, 430, 930], [0.32, 660, 1850]],
    rasp: 40, raspDepth: 0.65, noise: 0.1, drive: 0.5, vib: 7, attack: 0.03, hold: 0.55,
  },
  E: {
    group: "old",
    name: "두 번 꾸엑꾸엑", desc: "짧은 꾸엑을 연달아 두 번",
    repeat: 2, gap: 0.07,
    dur: 0.27, pitch: [[0, 270], [0.05, 380], [0.12, 400], [0.27, 230]],
    form: [[0, 430, 920], [0.05, 450, 960], [0.13, 700, 1950]],
    rasp: 48, raspDepth: 0.55, noise: 0.08, drive: 0.4, vib: 0, attack: 0.012, hold: 0.12,
  },
};

function _curve(param, pts, t0) {
  param.setValueAtTime(pts[0][1], t0);
  for (let i = 1; i < pts.length; i++) param.linearRampToValueAtTime(pts[i][1], t0 + pts[i][0]);
}
function _noiseBuffer(ctx, sec) {
  const b = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * sec), ctx.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return b;
}
function _driveCurve(k) {
  const n = 1024, c = new Float32Array(n);
  for (let i = 0; i < n; i++) { const x = (i / (n - 1)) * 2 - 1; c[i] = k > 0 ? Math.tanh(x * (1 + k * 6)) / Math.tanh(1 + k * 6) : x; }
  return c;
}

// 녹음 파일 프리셋: 한 번 받아 두고 재사용한다. (녹음 출처: BigSoundBank "Ducks", CC0)
const _quackBuffers = {};
async function _loadQuack(ctx, url) {
  if (!_quackBuffers[url]) _quackBuffers[url] = fetch(url).then((r) => r.arrayBuffer()).then((a) => new Promise((ok, no) => ctx.decodeAudioData(a, ok, no)));
  return _quackBuffers[url];
}
function preloadQuack(ctx, presetId) { const p = QUACK_PRESETS[presetId]; if (p && p.file) _loadQuack(ctx, p.file).catch(() => {}); }

// ctx: AudioContext 또는 OfflineAudioContext, dest: 연결할 곳, t: 시작 시각
function playQuack(ctx, presetId = "A", dest = ctx.destination, t = ctx.currentTime) {
  const p = QUACK_PRESETS[presetId] || QUACK_PRESETS.A;
  if (p.file) {
    return _loadQuack(ctx, p.file).then((buf) => {
      const src = ctx.createBufferSource(); src.buffer = buf;
      src.playbackRate.value = 0.96 + Math.random() * 0.08; // 매번 살짝 다르게
      const g = ctx.createGain(); g.gain.value = 0.9;
      src.connect(g); g.connect(dest); src.start(Math.max(t, ctx.currentTime));
    }).catch(() => {});
  }
  const reps = p.repeat || 1;
  const jitter = 0.95 + Math.random() * 0.1; // 매번 살짝 다르게
  for (let r = 0; r < reps; r++) {
    const t0 = t + r * (p.dur + (p.gap || 0));
    const stepMul = p.stepMul ? Math.pow(p.stepMul, r) : (r ? 1.06 : 1);
    const pitch = p.pitch.map(([s, f]) => [s, f * jitter * stepMul]);
    const out = ctx.createGain(); out.gain.value = 0.55 * (p.stepVol ? Math.pow(p.stepVol, r) : 1); out.connect(dest);
    const env = ctx.createGain(); env.gain.value = 0;
    // 입 모양 필터 두 개 (F1, F2)
    const f1 = ctx.createBiquadFilter(); f1.type = "bandpass"; f1.Q.value = p.q ? p.q[0] : 4;
    const f2 = ctx.createBiquadFilter(); f2.type = "bandpass"; f2.Q.value = p.q ? p.q[1] : 6;
    _curve(f1.frequency, p.form.map(([s, a]) => [s, a]), t0);
    _curve(f2.frequency, p.form.map(([s, , b]) => [s, b]), t0);
    const g1 = ctx.createGain(); g1.gain.value = 1.0;
    const g2 = ctx.createGain(); g2.gain.value = 0.7;
    const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 3800;
    const shaper = ctx.createWaveShaper(); shaper.curve = _driveCurve(p.drive || 0);
    // 걸걸함: 진폭을 빠르게 떨게 한다
    const am = ctx.createGain(); am.gain.value = 1 - (p.raspDepth || 0) / 2;
    if (p.rasp) {
      const lfo = ctx.createOscillator(); lfo.type = "square"; lfo.frequency.value = p.rasp * jitter;
      const lg = ctx.createGain(); lg.gain.value = (p.raspDepth || 0) / 2;
      lfo.connect(lg); lg.connect(am.gain); lfo.start(t0); lfo.stop(t0 + p.dur + 0.05);
    }
    const voices = [["sawtooth", 1, 0.9], ["square", 1.007, 0.35]];
    if (p.sub) voices.push(["square", 0.5, p.sub]); // 반 옥타브 아래 성분: 오리 목소리의 갈라짐
    for (const [type, mul, vol] of voices) {
      const o = ctx.createOscillator(); o.type = type;
      _curve(o.frequency, pitch.map(([s, f]) => [s, f * mul]), t0);
      if (p.vib) {
        const v = ctx.createOscillator(); v.frequency.value = p.vib;
        const vg = ctx.createGain(); vg.gain.value = pitch[1][1] * 0.04;
        v.connect(vg); vg.connect(o.frequency); v.start(t0 + 0.15); v.stop(t0 + p.dur);
      }
      const g = ctx.createGain(); g.gain.value = vol; o.connect(g); g.connect(am);
      o.start(t0); o.stop(t0 + p.dur + 0.05);
    }
    am.connect(shaper);
    shaper.connect(f1); shaper.connect(f2); f1.connect(g1); f2.connect(g2); g1.connect(lp); g2.connect(lp);
    if (p.noise) {
      const n = ctx.createBufferSource(); n.buffer = _noiseBuffer(ctx, p.dur + 0.05);
      const nb = ctx.createBiquadFilter(); nb.type = "bandpass"; nb.frequency.value = 2600; nb.Q.value = 1.2;
      const ng = ctx.createGain(); ng.gain.value = p.noise * 3;
      n.connect(nb); nb.connect(ng); ng.connect(lp); n.start(t0); n.stop(t0 + p.dur + 0.05);
    }
    lp.connect(env); env.connect(out);
    env.gain.setValueAtTime(0, t0);
    env.gain.linearRampToValueAtTime(1, t0 + p.attack);
    env.gain.setValueAtTime(1, t0 + p.hold);
    env.gain.exponentialRampToValueAtTime(0.001, t0 + p.dur);
  }
}
