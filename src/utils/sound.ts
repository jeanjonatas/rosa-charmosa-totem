// Zero-dependency Web Audio synthesizer for festive, refined studio sounds

let audioCtx: AudioContext | null = null;

function getCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return null;
    audioCtx = new Ctx();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

export function unlockAudio(): void {
  getCtx();
}

function playTone(
  freq: number,
  duration: number,
  type: OscillatorType = 'sine',
  gainPeak = 0.14,
  delay = 0
): void {
  const ctx = getCtx();
  if (!ctx) return;
  const now = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + duration + 0.02);
}

export function playStartChime(muted: boolean): void {
  if (muted) return;
  playTone(523.25, 0.35, 'triangle', 0.1, 0);
  playTone(659.25, 0.38, 'triangle', 0.1, 0.07);
  playTone(783.99, 0.45, 'sine', 0.11, 0.14);
  playTone(987.77, 0.55, 'sine', 0.09, 0.21);
}

export function playNextPoseCue(muted: boolean): void {
  if (muted) return;
  // Bright two-note cue letting the guest know it's time to switch pose
  playTone(659.25, 0.28, 'sine', 0.1, 0);
  playTone(987.77, 0.42, 'triangle', 0.11, 0.11);
}

export function playCountdownBeat(secondsLeft: number, muted: boolean): void {
  if (muted) return;
  const freqs: Record<number, number> = {
    5: 440,
    4: 493.88,
    3: 587.33,
    2: 659.25,
    1: 880.0,
  };
  const baseFreq = freqs[secondsLeft] ?? 587.33;
  playTone(baseFreq, 0.32, 'triangle', 0.14, 0);
  playTone(baseFreq * 2, 0.24, 'sine', 0.06, 0.015);
}

export function playShutterFlash(muted: boolean, finale = true): void {
  if (muted) return;
  const ctx = getCtx();
  if (!ctx) return;

  const bufferSize = Math.floor(ctx.sampleRate * 0.09);
  const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < bufferSize; i++) {
    const env = Math.exp(-i / (ctx.sampleRate * 0.015));
    data[i] = (Math.random() * 2 - 1) * env;
  }
  const noise = ctx.createBufferSource();
  noise.buffer = buffer;

  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = 1800;
  filter.Q.value = 1.2;

  const gain = ctx.createGain();
  gain.gain.value = 0.24;

  noise.connect(filter);
  filter.connect(gain);
  gain.connect(ctx.destination);
  noise.start();

  if (finale) {
    playTone(783.99, 0.45, 'sine', 0.1, 0.09);
    playTone(987.77, 0.45, 'sine', 0.1, 0.16);
    playTone(1174.66, 0.55, 'triangle', 0.11, 0.23);
    playTone(1567.98, 0.75, 'sine', 0.09, 0.31);
  }
}
