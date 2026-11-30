/** Synthesized mechanical typewriter sounds via Web Audio API. */

let ctx = null;
let muted = false;
let master = null;

export function isMuted() {
  return muted;
}

export function setMuted(value) {
  muted = Boolean(value);
  if (master) {
    master.gain.value = muted ? 0 : 0.85;
  }
}

export function ensureAudio() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.85;
    master.connect(ctx.destination);
  }
  if (ctx.state === "suspended") {
    ctx.resume().catch(() => {});
  }
  return ctx;
}

function noiseBuffer(duration, density = 1) {
  const audio = ensureAudio();
  if (!audio) return null;
  const length = Math.floor(audio.sampleRate * duration);
  const buffer = audio.createBuffer(1, length, audio.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    const envelope = Math.pow(1 - i / length, 2.2);
    data[i] = (Math.random() * 2 - 1) * envelope * density;
  }
  return buffer;
}

function playBuffer(buffer, opts = {}) {
  const audio = ensureAudio();
  if (!audio || !buffer || muted) return;
  const src = audio.createBufferSource();
  src.buffer = buffer;
  const filter = audio.createBiquadFilter();
  filter.type = opts.filterType || "bandpass";
  filter.frequency.value = opts.freq || 1800;
  filter.Q.value = opts.q || 0.8;
  const gain = audio.createGain();
  const now = audio.currentTime;
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(opts.gain || 0.5, now + 0.004);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + (opts.dur || 0.08));
  src.connect(filter);
  filter.connect(gain);
  gain.connect(master);
  src.start(now);
  src.stop(now + (opts.dur || 0.1) + 0.02);
}

function thud(freq, dur, gainVal) {
  const audio = ensureAudio();
  if (!audio || muted) return;
  const osc = audio.createOscillator();
  const gain = audio.createGain();
  const now = audio.currentTime;
  osc.type = "triangle";
  osc.frequency.setValueAtTime(freq, now);
  osc.frequency.exponentialRampToValueAtTime(freq * 0.45, now + dur);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(gainVal, now + 0.005);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
  osc.connect(gain);
  gain.connect(master);
  osc.start(now);
  osc.stop(now + dur + 0.02);
}

/** Short metallic strike for printable characters. */
export function playStrike() {
  playBuffer(noiseBuffer(0.045, 1), {
    filterType: "bandpass",
    freq: 2200 + Math.random() * 600,
    q: 1.1,
    gain: 0.42,
    dur: 0.055,
  });
  thud(140 + Math.random() * 40, 0.05, 0.18);
}

/** Softer, lower clunk for spacebar. */
export function playSpace() {
  playBuffer(noiseBuffer(0.06, 0.85), {
    filterType: "lowpass",
    freq: 900,
    q: 0.6,
    gain: 0.35,
    dur: 0.07,
  });
  thud(90, 0.07, 0.22);
}

/** Carriage return / lever pull. */
export function playReturn() {
  const audio = ensureAudio();
  if (!audio || muted) return;
  playBuffer(noiseBuffer(0.12, 0.7), {
    filterType: "bandpass",
    freq: 700,
    q: 0.5,
    gain: 0.3,
    dur: 0.14,
  });
  thud(70, 0.12, 0.28);
  // sliding whirr
  const osc = audio.createOscillator();
  const gain = audio.createGain();
  const now = audio.currentTime;
  osc.type = "sawtooth";
  osc.frequency.setValueAtTime(420, now);
  osc.frequency.exponentialRampToValueAtTime(160, now + 0.22);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(0.08, now + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);
  const filter = audio.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.value = 800;
  osc.connect(filter);
  filter.connect(gain);
  gain.connect(master);
  osc.start(now);
  osc.stop(now + 0.26);
}

/** Soft tick for backspace. */
export function playBackspace() {
  playBuffer(noiseBuffer(0.03, 0.6), {
    filterType: "highpass",
    freq: 2800,
    q: 0.7,
    gain: 0.22,
    dur: 0.04,
  });
  thud(200, 0.035, 0.1);
}
