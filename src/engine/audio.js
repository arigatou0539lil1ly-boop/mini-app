let actx = null;
let noiseBuf = null;
let muted = false;

export function setMuted(m) { muted = m; }
export function isMuted() { return muted; }

export function ensureAudio() {
  if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)();
  if (actx.state === 'suspended') actx.resume();
  if (!noiseBuf) {
    const len = actx.sampleRate * 1.5;
    noiseBuf = actx.createBuffer(1, len, actx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  }
}

function playOsc(tp, f0, f1, t0, dur, vol) {
  const o = actx.createOscillator(), g = actx.createGain();
  o.type = tp;
  o.frequency.setValueAtTime(f0, t0);
  if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t0 + dur);
  g.gain.setValueAtTime(.001, t0);
  g.gain.linearRampToValueAtTime(vol, t0 + .004);
  g.gain.exponentialRampToValueAtTime(.001, t0 + dur);
  o.connect(g);
  g.connect(actx.destination);
  o.start(t0);
  o.stop(t0 + dur + .01);
}

function playNoise(ftype, freq0, freq1, q, t0, dur, vol) {
  const s = actx.createBufferSource();
  s.buffer = noiseBuf;
  const flt = actx.createBiquadFilter();
  flt.type = ftype;
  flt.Q.value = q;
  flt.frequency.setValueAtTime(freq0, t0);
  if (freq1 !== freq0) flt.frequency.exponentialRampToValueAtTime(Math.max(40, freq1), t0 + dur);
  const g = actx.createGain();
  g.gain.setValueAtTime(.001, t0);
  g.gain.linearRampToValueAtTime(vol, t0 + .005);
  g.gain.exponentialRampToValueAtTime(.001, t0 + dur);
  s.connect(flt);
  flt.connect(g);
  g.connect(actx.destination);
  s.start(t0);
  s.stop(t0 + dur + .01);
}

export function playCrowdCheer(big = false) {
  if (muted) return;
  try {
    ensureAudio();
    const now = actx.currentTime;
    const dur = big ? 1.35 : 0.85;
    playNoise('bandpass', 950, 1400, 0.7, now, dur, big ? 0.22 : 0.14);
    for (let i = 0; i < (big ? 10 : 6); i++) {
      const t = now + 0.05 + i * 0.09 + Math.random() * 0.04;
      playNoise('highpass', 1800, 2600, 1.0, t, 0.06, 0.1);
    }
  } catch (_) {}
}

export function tone(type) {
  if (muted) return;
  try {
    ensureAudio();
    const now = actx.currentTime;
    if (type === 'super') {
      playOsc('triangle', 320, 68, now, .16, .34);
      playOsc('sine', 960, 1420, now, .09, .2);
      [1046.5, 1318.5, 1567.98, 2093].forEach((f, i) => playOsc('sine', f, f, now + .035 + i * .035, .28, .13));
    } else if (type === 'just_putt') {
      playOsc('sine', 360, 165, now, .055, .18);
      playOsc('sine', 783.99, 783.99, now + .04, .14, .11);
      playOsc('sine', 1046.5, 1046.5, now + .09, .22, .13);
    } else if (type === 'driver') {
      playOsc('triangle', 290, 66, now, .13, .3);
      playOsc('sine', 680, 240, now, .045, .14);
    } else if (type === 'iron') {
      playOsc('sine', 430, 112, now, .09, .24);
      playOsc('triangle', 760, 290, now, .035, .12);
    } else if (type === 'putt') {
      playOsc('sine', 320, 150, now, .055, .16);
    } else if (type === 'pin') {
      playOsc('sine', 1850, 1420, now, .08, .22);
      playOsc('triangle', 920, 600, now, .12, .16);
    } else if (type === 'lip') {
      playOsc('sine', 980, 720, now, .06, .18);
      playOsc('triangle', 420, 260, now + .04, .1, .14);
    } else if (type === 'miss') {
      playOsc('sawtooth', 125, 48, now, .11, .15);
      playOsc('triangle', 280, 145, now + .04, .11, .18);
      playOsc('triangle', 200, 88, now + .13, .16, .16);
    } else if (type === 'tree') {
      playOsc('triangle', 320, 95, now, .06, .24);
      playOsc('sine', 640, 280, now, .035, .14);
      playNoise('highpass', 2400, 1600, .9, now + .01, .16, .15);
    } else if (type === 'bunker') {
      playNoise('bandpass', 900, 420, 1.1, now, .24, .32);
      playOsc('sine', 105, 38, now, .09, .18);
    } else if (type === 'water') {
      playNoise('bandpass', 1300, 320, 1.0, now, .34, .34);
      playOsc('sine', 240, 640, now + .07, .12, .16);
      playOsc('sine', 340, 780, now + .13, .09, .1);
    } else if (type === 'cup') {
      playOsc('sine', 1380, 1180, now, .055, .22);
      playOsc('sine', 1760, 1520, now + .065, .05, .18);
      playOsc('sine', 1120, 940, now + .125, .055, .15);
      playOsc('triangle', 210, 120, now + .15, .08, .18);
      [587.33, 783.99, 987.77, 1174.66].forEach((f, i) => playOsc('sine', f, f, now + .22 + i * .055, .28, .12));
    }
  } catch (_) {}
}
