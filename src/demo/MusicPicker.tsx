import { useEffect, useRef, useState } from 'react';
import { MUSIC } from '../config';
import { renderSong, toWav } from '../story/music';
import { SONGS } from '../story/songs';

/** Dev only (/?music): listen to each background song and compare. */
const PREVIEW_SECONDS = 32;

export default function MusicPicker() {
  const [playing, setPlaying] = useState<string | null>(null);
  const [loading, setLoading] = useState<string | null>(null);
  const [saved, setSaved] = useState('');
  const ctx = useRef<AudioContext | null>(null);
  const src = useRef<AudioBufferSourceNode | null>(null);
  const cache = useRef(new Map<string, AudioBuffer>());

  const render = async (id: string) => {
    let b = cache.current.get(id);
    if (!b) {
      b = await renderSong(PREVIEW_SECONDS, id);
      cache.current.set(id, b);
    }
    return b;
  };

  const stop = () => {
    src.current?.stop();
    src.current = null;
    setPlaying(null);
  };

  const play = async (id: string) => {
    stop();
    ctx.current ??= new AudioContext();
    setLoading(id);
    const buf = await render(id);
    setLoading(null);
    const s = ctx.current.createBufferSource();
    s.buffer = buf;
    s.connect(ctx.current.destination);
    s.onended = () => src.current === s && stop();
    s.start();
    src.current = s;
    setPlaying(id);
  };

  const saveAll = async () => {
    for (const s of SONGS) {
      setSaved(`Saving ${s.name}…`);
      const wav = toWav(await render(s.id));
      await fetch(`/__dev/save?name=music-${s.id}.wav`, { method: 'POST', body: wav });
    }
    setSaved('Saved all');
  };

  useEffect(() => () => stop(), []);

  return (
    <div className="legal" style={{ maxWidth: 560 }}>
      <h1>Pick the music</h1>
      <p>Each preview is the first {PREVIEW_SECONDS} seconds: a one-bar intro, then the main loop. In the story it loops; in the video it fades out at the end.</p>
      <div style={{ display: 'grid', gap: 12, margin: '20px 0' }}>
        {SONGS.map((s, i) => (
          <div key={s.id} className="panel" style={{ display: 'flex', alignItems: 'center', gap: 14, padding: 14, background: 'rgba(255,255,255,.06)', borderRadius: 14 }}>
            <button className="btn btn-hot" style={{ minWidth: 92 }} onClick={() => (playing === s.id ? stop() : play(s.id))} disabled={!!loading}>
              {loading === s.id ? '…' : playing === s.id ? '■ Stop' : '▶ Play'}
            </button>
            <div>
              <b>
                {i + 1}. {s.name}
              </b>
              {s.id === MUSIC && <span style={{ opacity: 0.6 }}> · in use now</span>}
              <div style={{ opacity: 0.75, fontSize: 14 }}>
                {s.vibe} {s.bpm} BPM.
              </div>
            </div>
          </div>
        ))}
      </div>
      <button className="link" onClick={saveAll}>
        Save all as WAV files
      </button>{' '}
      <span>{saved}</span>
    </div>
  );
}
