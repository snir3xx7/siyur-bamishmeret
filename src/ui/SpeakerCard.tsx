import { useEffect, useRef, useState } from 'react';
import { audio } from '../audio/audio';
import { moodOf } from '../engine/game';
import type { GameState, Scenario } from '../engine/types';
import { moodLabel, spriteMood } from '../scene/SceneView';

const asset = (p: string) => `${import.meta.env.BASE_URL}${p}`;

/**
 * „מי מדבר עכשיו”: תקריב של הדמות שמדברת, עם פנים שזזות וגלי קול לפי עוצמת ההקלטה בזמן אמת.
 * בלי קול (מושתק / תמליל בלבד) – התקריב מוצג בשקט, ליד מה שהדמות אמרה.
 */
export function SpeakerCard({ sc, st }: { sc: Scenario; st: GameState }) {
  const ref = useRef<HTMLDivElement>(null);
  const said = st.lastLines.map((l) => l.speaker).filter((id) => sc.characters.some((c) => c.id === id && c.sprite));
  const [live, setLive] = useState<string | null>(null);

  useEffect(() => {
    let raf = 0;
    let cur: string | null = null;
    let lvl = 0;
    const tick = () => {
      const who = audio.currentSpeaker();
      const isChar = who && sc.characters.some((c) => c.id === who && c.sprite) ? who : null;
      if (isChar !== cur) {
        cur = isChar;
        setLive(isChar);
      }
      // החלקה: עלייה מהירה, דעיכה איטית – כמו תנועת פה וראש
      const target = isChar ? audio.level() : 0;
      lvl += (target - lvl) * (target > lvl ? 0.6 : 0.18);
      ref.current?.style.setProperty('--lvl', lvl.toFixed(3));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [sc]);

  const id = live ?? said[said.length - 1];
  const c = id ? sc.characters.find((x) => x.id === id) : undefined;
  if (!c?.sprite) return null;
  const mood = moodOf(sc, st, c.id);
  return (
    <div ref={ref} className={`speaker-card ${live ? 'live' : ''}`} data-mood={mood} data-testid="speaker-card" aria-hidden="true">
      <div className="sc-face">
        <img key={`${c.id}-${mood}`} src={asset(`${c.sprite}-${spriteMood(mood, c.spriteMoods)}.webp`)} alt="" />
      </div>
      <div className="sc-meta">
        <b>{c.name}</b>
        <small>{moodLabel(mood, c.gender)}</small>
      </div>
      <span className="sc-wave">
        {[0.55, 0.9, 1, 0.75, 0.45].map((k, i) => (
          <i key={i} style={{ ['--k' as string]: k }} />
        ))}
      </span>
    </div>
  );
}
