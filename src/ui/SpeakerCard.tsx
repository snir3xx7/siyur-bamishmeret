import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { audio } from '../audio/audio';
import { moodOf } from '../engine/game';
import type { GameState, Scenario } from '../engine/types';
import { moodLabel, spriteMood } from '../scene/SceneView';
import FACES from '../config/faces.json';

const FACE_PX = 72;
/** מיקום התמונה כך שהפנים (שזוהו מראש ב־scripts/ai-art/detect-faces.py) ימלאו את העיגול */
function faceStyle(file: string, px = FACE_PX): CSSProperties {
  const f = (FACES as Record<string, number[]>)[file];
  if (!f) return { left: '50%', top: '2%', width: '260%', transform: 'translateX(-50%)' };
  const [cx, cy, s, aspect] = f;
  const H = px / (s * 2.3);
  const W = H * aspect;
  return { height: `${H}px`, width: `${W}px`, left: `${px / 2 - cx * W}px`, top: `${px / 2 - cy * H}px` };
}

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
  const file = `${c.sprite.split('/').pop()}-${spriteMood(mood, c.spriteMoods)}`;
  return (
    <div ref={ref} className={`speaker-card ${live ? 'live' : ''}`} data-mood={mood} data-testid="speaker-card" aria-hidden="true">
      <div className="sc-face">
        <img key={file} src={asset(`${c.sprite}-${spriteMood(mood, c.spriteMoods)}.webp`)} alt="" style={faceStyle(file)} />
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
