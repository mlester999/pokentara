/**
 * Central background-music track definitions.
 *
 * Every Phase 1 track is original, procedurally synthesized development
 * audio (WebAudio oscillators — no files, no third-party or ripped assets),
 * clearly replaceable later by produced music without touching scene code.
 * Maps reference tracks only by id (see @pokentara/world-art areaMusic).
 */

export interface MusicTrackDef {
  id: string;
  /** Tempo of the generative pattern in beats per minute. */
  bpm: number;
  /** Root pitch in Hz. */
  rootHz: number;
  /** Scale degrees in semitones above the root used by the melody. */
  scale: readonly number[];
  /** Deterministic seed so a track always plays the same pattern. */
  seed: number;
  /** Melody oscillator voice. */
  melodyWave: OscillatorType;
  /** Sustained pad chord, semitones above the root (played an octave down). */
  padChord: readonly number[];
  padWave: OscillatorType;
  /** Probability that a pattern step plays a note (density). */
  noteDensity: number;
  /** Overall track gain before the music/master categories apply. */
  gain: number;
}

export const musicTracks: readonly MusicTrackDef[] = [
  {
    // Dawnroot Crossing, daytime: airy minor-pentatonic plucks over a soft
    // open-fifth pad — calm outdoor wandering.
    id: 'dawnroot-day',
    bpm: 84,
    rootHz: 220, // A3
    scale: [0, 3, 5, 7, 10, 12, 15],
    seed: 811,
    melodyWave: 'triangle',
    padChord: [0, 7, 12],
    padWave: 'sine',
    noteDensity: 0.42,
    gain: 0.5,
  },
  {
    // Dawnroot Lodge: slower, warmer major-pentatonic tones over a close
    // triad pad — small candle-lit room.
    id: 'dawnroot-lodge',
    bpm: 64,
    rootHz: 174.61, // F3
    scale: [0, 4, 7, 9, 12, 16],
    seed: 92,
    melodyWave: 'sine',
    padChord: [0, 4, 7],
    padWave: 'sine',
    noteDensity: 0.34,
    gain: 0.45,
  },
];

export function getMusicTrackDef(trackId: string): MusicTrackDef | null {
  return musicTracks.find((track) => track.id === trackId) ?? null;
}
