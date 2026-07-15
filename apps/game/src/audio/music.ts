/**
 * Generative music playback for one track: a sustained pad chord plus a
 * deterministic, seeded melody pattern scheduled ahead of the audio clock.
 * The pattern loops forever until the track is stopped; stopping fades the
 * track's own gain node and then releases every oscillator and timer, so a
 * stopped track can never keep playing or leak.
 */
import { mulberry32 } from '@pokentara/world-art';
import type { MusicTrackDef } from './tracks';

const PATTERN_STEPS = 32;
const SCHEDULER_INTERVAL_MS = 120;
const SCHEDULE_AHEAD_S = 0.35;

interface PatternStep {
  play: boolean;
  /** Index into the track scale. */
  degree: number;
  /** Octave offset (0 or 1). */
  octave: number;
  /** Velocity multiplier. */
  velocity: number;
}

function buildPattern(def: MusicTrackDef): PatternStep[] {
  const rng = mulberry32(def.seed);
  const steps: PatternStep[] = [];
  for (let i = 0; i < PATTERN_STEPS; i++) {
    // Downbeats are likelier to sound than off-beats for a musical pulse.
    const density = i % 4 === 0 ? def.noteDensity + 0.25 : def.noteDensity;
    steps.push({
      play: rng() < density,
      degree: Math.floor(rng() * def.scale.length),
      octave: rng() < 0.3 ? 1 : 0,
      velocity: 0.6 + rng() * 0.4,
    });
  }
  return steps;
}

function semitoneToHz(rootHz: number, semitones: number): number {
  return rootHz * Math.pow(2, semitones / 12);
}

export interface ActiveTrack {
  readonly id: string;
  /** Ramp this track's own gain (used for crossfades). */
  setGain(target: number, rampMs: number): void;
  /** Fade out over `fadeMs` and then release every node and timer. */
  stop(fadeMs: number): void;
}

export function startMusicTrack(
  ctx: AudioContext,
  destination: AudioNode,
  def: MusicTrackDef,
  fadeInMs: number,
): ActiveTrack {
  const trackGain = ctx.createGain();
  trackGain.gain.value = 0;
  trackGain.connect(destination);
  const now = ctx.currentTime;
  trackGain.gain.setValueAtTime(0, now);
  trackGain.gain.linearRampToValueAtTime(def.gain, now + Math.max(0.01, fadeInMs / 1000));

  // Sustained pad chord one octave below the melody root, gently breathing
  // through a very slow LFO so held tones never feel static.
  const padGain = ctx.createGain();
  padGain.gain.value = 0.32;
  padGain.connect(trackGain);
  const padOscs: OscillatorNode[] = [];
  for (const semitone of def.padChord) {
    const osc = ctx.createOscillator();
    osc.type = def.padWave;
    osc.frequency.value = semitoneToHz(def.rootHz / 2, semitone);
    osc.connect(padGain);
    osc.start();
    padOscs.push(osc);
  }
  const lfo = ctx.createOscillator();
  lfo.frequency.value = 0.06;
  const lfoDepth = ctx.createGain();
  lfoDepth.gain.value = 0.08;
  lfo.connect(lfoDepth);
  lfoDepth.connect(padGain.gain);
  lfo.start();

  // Melody scheduler: seeded pattern, eighth-note grid, scheduled slightly
  // ahead of the audio clock and looping by step modulo.
  const pattern = buildPattern(def);
  const stepDurS = 60 / def.bpm / 2;
  let nextNoteTime = ctx.currentTime + 0.05;
  let stepIndex = 0;
  let stopped = false;

  const scheduleStep = (step: PatternStep, time: number) => {
    const osc = ctx.createOscillator();
    osc.type = def.melodyWave;
    const semis = def.scale[step.degree]! + step.octave * 12;
    osc.frequency.value = semitoneToHz(def.rootHz, semis);
    const noteGain = ctx.createGain();
    noteGain.gain.setValueAtTime(0, time);
    noteGain.gain.linearRampToValueAtTime(0.22 * step.velocity, time + 0.015);
    noteGain.gain.exponentialRampToValueAtTime(0.0001, time + stepDurS * 2.2);
    osc.connect(noteGain);
    noteGain.connect(trackGain);
    osc.start(time);
    osc.stop(time + stepDurS * 2.4);
    osc.onended = () => {
      osc.disconnect();
      noteGain.disconnect();
    };
  };

  const scheduler = window.setInterval(() => {
    if (stopped) return;
    while (nextNoteTime < ctx.currentTime + SCHEDULE_AHEAD_S) {
      const step = pattern[stepIndex % PATTERN_STEPS]!;
      if (step.play) scheduleStep(step, nextNoteTime);
      nextNoteTime += stepDurS;
      stepIndex += 1;
    }
  }, SCHEDULER_INTERVAL_MS);

  let releaseTimer: number | null = null;

  return {
    id: def.id,
    setGain(target: number, rampMs: number) {
      if (stopped) return;
      const at = ctx.currentTime;
      trackGain.gain.cancelScheduledValues(at);
      trackGain.gain.setValueAtTime(trackGain.gain.value, at);
      trackGain.gain.linearRampToValueAtTime(target, at + Math.max(0.01, rampMs / 1000));
    },
    stop(fadeMs: number) {
      if (stopped) return;
      stopped = true;
      window.clearInterval(scheduler);
      const at = ctx.currentTime;
      trackGain.gain.cancelScheduledValues(at);
      trackGain.gain.setValueAtTime(trackGain.gain.value, at);
      trackGain.gain.linearRampToValueAtTime(0, at + Math.max(0.01, fadeMs / 1000));
      releaseTimer = window.setTimeout(() => {
        for (const osc of padOscs) osc.stop();
        lfo.stop();
        padGain.disconnect();
        lfoDepth.disconnect();
        trackGain.disconnect();
        if (releaseTimer !== null) window.clearTimeout(releaseTimer);
      }, fadeMs + 100);
    },
  };
}
