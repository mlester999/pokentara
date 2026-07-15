/**
 * Original synthesized one-shot sound effects. Each effect is a tiny
 * oscillator/noise gesture with a strict envelope — quiet, short and
 * deliberately unobtrusive. Interface sounds share the sound-effect
 * category (the simpler architecture chosen for Phase 1).
 */

export const SFX_IDS = [
  'menu-open',
  'menu-close',
  'confirm',
  'door',
  'dialogue-open',
  'dialogue-close',
] as const;

export type SfxId = (typeof SFX_IDS)[number];

function tone(
  ctx: AudioContext,
  destination: AudioNode,
  opts: {
    wave: OscillatorType;
    fromHz: number;
    toHz?: number;
    peak: number;
    durationS: number;
    delayS?: number;
  },
): void {
  const start = ctx.currentTime + (opts.delayS ?? 0);
  const osc = ctx.createOscillator();
  osc.type = opts.wave;
  osc.frequency.setValueAtTime(opts.fromHz, start);
  if (opts.toHz !== undefined) {
    osc.frequency.linearRampToValueAtTime(opts.toHz, start + opts.durationS);
  }
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0, start);
  gain.gain.linearRampToValueAtTime(opts.peak, start + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + opts.durationS);
  osc.connect(gain);
  gain.connect(destination);
  osc.start(start);
  osc.stop(start + opts.durationS + 0.05);
  osc.onended = () => {
    osc.disconnect();
    gain.disconnect();
  };
}

/** Short filtered-noise burst (door thud body, soft whooshes). */
function noiseBurst(
  ctx: AudioContext,
  destination: AudioNode,
  opts: { peak: number; durationS: number; filterHz: number },
): void {
  const length = Math.max(1, Math.floor(ctx.sampleRate * opts.durationS));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  let seed = 1337;
  for (let i = 0; i < length; i++) {
    // Tiny deterministic LCG noise — no Math.random in the audio path.
    seed = (seed * 1664525 + 1013904223) >>> 0;
    data[i] = (seed / 0xffffffff) * 2 - 1;
  }
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = opts.filterHz;
  const gain = ctx.createGain();
  const start = ctx.currentTime;
  gain.gain.setValueAtTime(opts.peak, start);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + opts.durationS);
  source.connect(filter);
  filter.connect(gain);
  gain.connect(destination);
  source.start(start);
  source.onended = () => {
    source.disconnect();
    filter.disconnect();
    gain.disconnect();
  };
}

/** Synthesize one effect into the effects bus. */
export function synthesizeEffect(ctx: AudioContext, destination: AudioNode, id: SfxId): void {
  switch (id) {
    case 'menu-open':
      tone(ctx, destination, { wave: 'sine', fromHz: 520, toHz: 690, peak: 0.16, durationS: 0.1 });
      break;
    case 'menu-close':
      tone(ctx, destination, { wave: 'sine', fromHz: 690, toHz: 500, peak: 0.14, durationS: 0.09 });
      break;
    case 'confirm':
      tone(ctx, destination, { wave: 'triangle', fromHz: 880, peak: 0.14, durationS: 0.06 });
      break;
    case 'door':
      // Low latch thud plus a soft air whoosh.
      tone(ctx, destination, { wave: 'sine', fromHz: 150, toHz: 82, peak: 0.3, durationS: 0.16 });
      noiseBurst(ctx, destination, { peak: 0.1, durationS: 0.24, filterHz: 900 });
      break;
    case 'dialogue-open':
      tone(ctx, destination, {
        wave: 'sine',
        fromHz: 440,
        toHz: 555,
        peak: 0.1,
        durationS: 0.09,
        delayS: 0.02,
      });
      break;
    case 'dialogue-close':
      tone(ctx, destination, { wave: 'sine', fromHz: 555, toHz: 430, peak: 0.09, durationS: 0.08 });
      break;
  }
}
