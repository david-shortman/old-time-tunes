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
export {
  MODES,
  howSure,
  keyName,
  missingTelltale,
  readKey,
  runnerUp,
  sameKey,
} from './lib/modal-keys';
export type { KeyGuess, ModalKey, ModeName } from './lib/modal-keys';
export {
  ENOUGH_NOTES,
  allChords,
  capoFor,
  chordName,
  chordsIn,
  findChords,
  findKey,
  listen,
  placeAt,
  sameChord,
} from './lib/chord-chart';
export type {
  ByHand,
  Cell,
  Chart,
  ChartPart,
  Chord,
  Listened,
} from './lib/chord-chart';
export { countOf } from './lib/bars';
export type { Layout, LayoutChoice } from './lib/bars';
export { lookAhead } from './lib/look-ahead';
export type { Ahead } from './lib/look-ahead';
export { songSoFar, steady } from './lib/song-so-far';
export type { Song, SongPart } from './lib/song-so-far';
export { addMark, findKeyFromMarks, marksAsText } from './lib/marks';
export type { Mark, MarkKind } from './lib/marks';
export { Follower } from './lib/follower';
export type { Understood } from './lib/follower';
export * from './lib/settle';
export * from './lib/same-tune';
