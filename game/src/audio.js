// Tiny generated WebAudio bleeps — no audio files, no network.
let ctx = null;
let muted = false;

export function setMuted(value) { muted = value; }
export function isMuted() { return muted; }

function ensure() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

export function tone(freq, dur = 0.12, type = 'sine', gain = 0.08, delay = 0) {
  if (muted) return;
  const ac = ensure();
  if (!ac) return;
  const t0 = ac.currentTime + delay;
  const osc = ac.createOscillator();
  const g = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(gain, t0 + 0.015);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(g).connect(ac.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
}

export const sfx = {
  step() { tone(220 + Math.random() * 40, 0.05, 'triangle', 0.025); },
  bump() { tone(110, 0.09, 'square', 0.03); },
  coin() { tone(880, 0.09, 'sine', 0.07); tone(1318, 0.14, 'sine', 0.06, 0.07); },
  lantern() { tone(659, 0.12, 'sine', 0.07); tone(988, 0.18, 'sine', 0.07, 0.09); },
  key() { [523, 659, 784].forEach((f, i) => tone(f, 0.14, 'triangle', 0.07, i * 0.08)); },
  win() { [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.22, 'triangle', 0.08, i * 0.11)); },
  lose() { [392, 330, 262].forEach((f, i) => tone(f, 0.25, 'sine', 0.07, i * 0.14)); },
  click() { tone(740, 0.06, 'triangle', 0.05); },
};
