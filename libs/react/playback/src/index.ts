export * from './lib/ott-react-playback';
export { stringsFor, violinFingering, midiToNoteName } from './lib/fingering';
export type { Fingering, OpenString } from './lib/fingering';
export { renderNotes, waveformPeaks, decodeAudioUrl } from './lib/synth';
export {
  detectKey,
  estimateTempo,
  quantize,
  nearestNoteValue,
  NOTE_VALUES,
  ALL_KEYS,
} from './lib/music';
export type { KeyInfo, Tempo, NoteValue } from './lib/music';
export { canMerge, mergeNotes } from './lib/edits';
export { StepPlayer } from './lib/step-player';
export type { StepPlayerProps } from './lib/step-player';
export { splitPhrases, describeNote } from './lib/lesson';
