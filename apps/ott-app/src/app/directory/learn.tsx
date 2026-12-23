'use client';
import { StepPlayer } from '@old-time-tunes/ott-react-playback';
import type { TuneRecord } from '@ot-tunes/library';
import { useAwake } from '../lib/use-awake';
import { spellingKey, stringsOf } from '../tune/how-its-played';
import { keepPlace, placeIn } from '../tune/place';

/** The one-note player for a recording on a tune's page. Loaded only when someone asks to learn it. */
export default function Learn({
  tune,
  url,
}: {
  tune: TuneRecord;
  url: string;
}) {
  const stayAwake = useAwake();
  return (
    <div onPointerDownCapture={stayAwake}>
      <StepPlayer
        notes={tune.transcription}
        audioUrl={url}
        tuneKey={spellingKey(tune)}
        tempo={tune.grid}
        strings={stringsOf(tune)}
        startAtNote={placeIn(tune.id)}
        onMove={(n) => keepPlace(tune.id, n)}
      />
    </div>
  );
}
