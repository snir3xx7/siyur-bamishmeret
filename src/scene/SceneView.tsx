import { useRef, useState } from 'react';
import { PixiLayer, pixiWanted } from './PixiLayer';
import { evalCond } from '../engine/conditions';
import { lightsOf, moodOf, visibleHotspots } from '../engine/game';
import type { GameState, LightsMode, Mood, Scenario, SceneDef, ScenePropDef, Shift } from '../engine/types';
import { Car, Patrol, Person, Prop } from './Figures';
import { loopFor } from '../config/loops';
import { askTilt, DepthCanvas, useDepthSampler } from './DepthView';

const MOOD_TEXT: Record<Mood, [string, string]> = {
  calm: ['נראה רגוע', 'נראית רגועה'],
  tense: ['נראה מתוח, ידיים שלובות', 'נראית מתוחה, ידיים שלובות'],
  upset: ['נסער, מדבר בקול ומצביע', 'נסערת, מדברת בקול ומצביעה'],
  hurt: ['נראה כואב, אוחז במקום הפגיעה', 'נראית כואבת, אוחזת במקום הפגיעה'],
};
export function moodLabel(mood: Mood, gender: 'f' | 'm' = 'm') {
  return MOOD_TEXT[mood][gender === 'f' ? 1 : 0];
}

export const LIGHTS_LABEL: Record<LightsMode, string> = {
  off: 'אורות ניידת כבויים',
  steady: 'אורות ניידת פעילים – אור קבוע',
  reflect: 'אורות ניידת פעילים – השתקפות על הכביש',
};

/** גרסת התאורה של הרקע למשמרת */
export function bgVariant(scene: Pick<SceneDef, 'bgByShift'>, shift: Shift): 'day' | 'night' {
  return scene.bgByShift?.[shift] ?? (shift === 'night' ? 'night' : 'day');
}
export function bgUrl(base: string, shift: Shift, scene: Pick<SceneDef, 'bgByShift'> = {}) {
  return `${import.meta.env.BASE_URL}${base}-${bgVariant(scene, shift)}.webp`;
}
const asset = (p: string) => `${import.meta.env.BASE_URL}${p}`;

/** מצב שיש לו איור: hurt→tense→calm */
export function spriteMood(mood: Mood, have?: Mood[]): Mood {
  if (!have || have.includes(mood)) return mood;
  const order: Mood[] = mood === 'hurt' ? ['tense', 'upset', 'calm'] : mood === 'upset' ? ['tense', 'calm'] : ['calm', 'tense'];
  return order.find((m) => have.includes(m)) ?? have[0];
}

const PAINTED_PROPS = new Set(['car-red', 'car-silver', 'patrol', 'bag']);

/** שלט בעברית מעל הרקע המאויר (מודלי ציור לא כותבים עברית) */
function Sign({ text, kind }: { text: string; kind: NonNullable<ScenePropDef['sign']> }) {
  return (
    <div className={`sign sign-${kind}`} dir="rtl">
      {kind === 'stop' ? <span>{text}</span> : text}
    </div>
  );
}

interface Props {
  sc: Scenario;
  st: GameState;
  selected: string | null;
  onSelect: (hotspotId: string) => void;
  animate: boolean;
  lightsAnim: boolean;
  showLabels: boolean;
  /** שורת קשר של ניידת אחרת (רקע) */
  chatter?: string;
  /** נקודה שהרמז האוטומטי מצביע עליה */
  nudgeId?: string;
  /** אפקט עומק (2.5D) */
  depth3d?: boolean;
}

export function SceneView({ sc, st, selected, onSelect, animate, lightsAnim, showLabels, chatter, nudgeId, depth3d = true }: Props) {
  const [imgFailed, setImgFailed] = useState(false);
  const camRef = useRef<HTMLDivElement>(null);
  const [pixiOn, setPixiOn] = useState(false);
  const [loopOn, setLoopOn] = useState(false);
  const [depthOn, setDepthOn] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);

  // איורים שלא נטענו – נופלים לציור הווקטורי
  const [broken, setBroken] = useState<Record<string, boolean>>({});
  const markBroken = (k: string) => setBroken((b) => (b[k] ? b : { ...b, [k]: true }));
  const shift = st.config.shift;
  const scene = sc.scene;
  const lights = lightsOf(sc, st);
  const saveData = typeof navigator !== 'undefined' && (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
  const loop = animate && !saveData ? loopFor(scene.background, bgVariant(scene, shift)) : undefined;
  const depthUrl = depth3d && pixiWanted(animate) && !saveData && !imgFailed && scene.painted ? asset(`${scene.background.replace(/^img\//, 'img/depth/')}-${bgVariant(scene, shift)}.webp`) : undefined;
  const depthAt = useDepthSampler(depthUrl);
  /** עומק יחסי בנקודה (‎--z לתזוזה יחד עם הרקע) */
  const zAt = (x: number, y: number) => (depthAt ? { ['--z' as string]: depthAt(x, Math.min(99, y)).toFixed(3) } : {});
  const ctx = { sc, st };
  const hotspots = visibleHotspots(sc, st);
  const props = (scene.props ?? []).filter((p) => evalCond(ctx, p.when));
  const chars = sc.characters.filter((c) => evalCond(ctx, c.when));
  const patrol = props.find((p) => p.kind === 'patrol');
  const speakers = new Set(st.lastLines.map((l) => l.speaker));
  const radioIn = speakers.has('dispatch');
  const focus = hotspots.find((h) => h.id === selected);
  const event = st.lastEvent ? sc.events?.find((e) => e.id === st.lastEvent) : undefined;
  const usePixi = !!scene.painted && pixiWanted(animate);

  return (
    <div
      className={`scene ${depthOn ? 'depth-on' : ''} ${animate ? 'anim-ok' : ''} ${scene.painted ? 'painted' : ''} light-${shift} ${usePixi && pixiOn ? 'pixi-on' : ''} ${loopOn ? 'loop-on' : ''}`}
      role="group"
      aria-label={`זירת האירוע: ${sc.location.name}`}
      onPointerDown={depthOn ? askTilt : undefined}
    >
      {/* „מצלמה”: התקרבות עדינה לנקודה שנבחרה (רק כשתנועה מותרת) */}
      <div
        ref={camRef}
        className={`cam ${animate && focus ? 'focused' : ''}`}
        style={focus ? { transformOrigin: `${focus.x}% ${focus.y}%` } : undefined}
        data-testid="scene-cam"
      >
      {!imgFailed ? (
        <>
          <img className="bg" src={bgUrl(scene.background, shift, scene)} alt="" onError={() => setImgFailed(true)} />
          {/* הזירה „חיה”: לולאת וידאו מעל התמונה (נכנסת בהדרגה רק כשהיא כבר מתנגנת) */}
          {loop && (
            <video
              ref={videoRef}
              className={`bg bg-loop ${loopOn ? 'on' : ''}`}
              src={asset(loop)}
              autoPlay
              muted
              loop
              playsInline
              preload="auto"
              aria-hidden="true"
              onPlaying={() => setLoopOn(true)}
              onError={() => setLoopOn(false)}
            />
          )}
          {depthUrl && depthAt && (
            <DepthCanvas img={bgUrl(scene.background, shift, scene)} depth={depthUrl} video={videoRef} videoOn={loopOn} camRef={camRef} onActive={setDepthOn} />
          )}
        </>
      ) : (
        <div className="bg-fallback" style={{ background: scene.fallbackColor }}>
          <p>
            התמונה לא נטענה. תיאור הזירה: {scene.alt}
          </p>
        </div>
      )}
      <p className="sr-only">{scene.alt}</p>

      {/* תאורת ניידת – השתקפות מקומית על האספלט בלבד, ללא הבזק מסך */}
      {lights !== 'off' && scene.reflect && (
        <div
          className={`lights-reflect ${lights} ${lightsAnim && lights === 'reflect' ? 'anim' : ''}`}
          style={{ left: `${scene.reflect.x}%`, top: `${scene.reflect.y}%`, width: `${scene.reflect.w}%`, height: `${scene.reflect.h}%`, ...zAt(scene.reflect.x + scene.reflect.w / 2, scene.reflect.y + scene.reflect.h / 2) }}
        >
          <div className="r" />
          <div className="b" />
        </div>
      )}

      {props
        .filter((p) => p.kind !== 'patrol')
        .map((p) => {
          const painted = scene.painted && PAINTED_PROPS.has(p.kind) && !broken[p.kind];
          const w = (p.kind.startsWith('car') ? 24 : p.kind.includes('glow') ? 14 : p.kind === 'sign' ? 0 : p.kind === 'bag' ? 7 : p.kind === 'tape' ? 30 : 4) * (p.scale ?? 1);
          if (p.kind === 'sign')
            return (
              <div key={p.id} className="actor sign-wrap" style={{ left: `${p.x}%`, top: `${p.y}%`, fontSize: `${(p.scale ?? 1) * 1.05}cqw`, ...zAt(p.x, p.y + 4) }} aria-hidden="true">
                <Sign text={p.text ?? ''} kind={p.sign ?? 'street'} />
              </div>
            );
          return (
            <div key={p.id} className={`actor ${painted ? 'painted-prop' : ''}`} style={{ left: `${p.x}%`, top: `${p.y}%`, width: `${w}%`, transform: `translate(-50%, -100%) ${p.flip ? 'scaleX(-1)' : ''}`, ...zAt(p.x, p.y - 1) }}>
              {painted ? (
                <img src={asset(`img/props/${p.kind}.webp`)} alt="" onError={() => markBroken(p.kind)} />
              ) : p.kind === 'car-red' ? <Car color="#b3262e" dent="side" /> : p.kind === 'car-silver' ? <Car color="#b8bec6" dent="front" /> : <Prop kind={p.kind} />}
            </div>
          );
        })}

      {chars.map((c) => {
        const mood = moodOf(sc, st, c.id);
        const h = (c.look.height ?? 1) * (c.scale ?? 1);
        return (
          <div
            key={c.id}
            className={`actor person ${speakers.has(c.id) ? 'speaking' : ''} ${c.sprite && !broken[c.id] ? 'has-sprite' : ''}`}
            // איור: גובה קבוע (כמו הדמות הווקטורית ‎8.2% רוחב × יחס 225/110 × 16/9 ≈ 29.8% גובה)
            style={c.sprite && !broken[c.id]
              ? { left: `${c.x}%`, top: `${c.y}%`, height: `${29.8 * h}%`, ...zAt(c.x, c.y - 1) }
              : { left: `${c.x}%`, top: `${c.y}%`, width: `${8.2 * h}%`, ...zAt(c.x, c.y - 1) }}
            data-mood={mood}
            data-testid={`char-${c.id}`}
          >
            {/* מפתח לפי מצב: שינוי מצב רוח מפעיל תגובה קצרה של הדמות */}
            <div className="mood-wrap" key={mood}>
              {c.sprite && !broken[c.id] ? (
                <img className="sprite" src={asset(`${c.sprite}-${spriteMood(mood, c.spriteMoods)}.webp`)} alt="" onError={() => markBroken(c.id)} />
              ) : (
                <Person look={c.look} mood={mood} />
              )}
            </div>
          </div>
        );
      })}

      {usePixi && (
        <PixiLayer
          camRef={camRef}
          night={shift === 'night' || (shift === 'evening' && bgVariant(scene, shift) === 'night')}
          evening={shift === 'evening' && bgVariant(scene, shift) === 'day'}
          lightSide={patrol && lights !== 'off' && shift !== 'morning' ? (patrol.x < 50 ? 'left' : 'right') : null}
          flash={lightsAnim}
          rain={scene.weather === 'rain'}
          onActive={setPixiOn}
        />
      )}

      {patrol && (
        <div className={`actor ${scene.painted && !broken.patrol ? 'painted-prop' : ''}`} style={{ left: `${patrol.x}%`, top: `${patrol.y}%`, width: `${25 * (patrol.scale ?? 1)}%`, transform: `translate(-50%, -100%) ${patrol.flip ? 'scaleX(-1)' : ''}`, ...zAt(patrol.x, patrol.y - 1) }}>
          {scene.painted && !broken.patrol ? (
            <>
              <img src={asset('img/props/patrol.webp')} alt="" onError={() => markBroken('patrol')} />
              {lights !== 'off' && <div className={`bar-glow ${lightsAnim ? 'anim' : ''}`} />}
            </>
          ) : (
            <Patrol lights={lights} />
          )}
        </div>
      )}

      {/* ברקע מאויר התאורה כבר בציור; גוון רק כשמשתמשים בגרסת יום לערב */}
      {(!scene.painted || (shift === 'evening' && bgVariant(scene, shift) === 'day')) && <div className={`tint ${shift}`} />}
      {scene.weather === 'rain' && <div className={`rain ${animate ? 'anim' : ''}`} />}
      {/* בערב ובלילה: אור כחול־אדום מהניידת נשפך על צד הזירה */}
      {patrol && lights !== 'off' && shift !== 'morning' && (
        <div className={`edge-flash ${patrol.x < 50 ? 'left' : 'right'} ${lightsAnim ? 'anim' : ''}`} data-testid="edge-flash" aria-hidden="true">
          <span className="b" />
          <span className="r" />
        </div>
      )}

      {hotspots.map((h, i) => {
        const owner = chars.find((c) => c.id === h.character) ?? chars.find((c) => h.kind === 'character' && Math.abs(c.x - h.x) < 6);
        return (
        <button
          key={h.id}
          type="button"
          className={`marker ${nudgeId === h.id ? 'ping' : ''}`}
          style={{ left: `${h.x}%`, top: `${h.y}%`, ...(owner ? zAt(owner.x, owner.y - 1) : zAt(h.x, h.y)) }}
          aria-pressed={selected === h.id}
          aria-label={`${i + 1}. ${h.label}`}
          tabIndex={-1}
          onClick={() => onSelect(h.id)}
        >
          {i + 1}
          {showLabels && <span className="lbl">{h.label.split(' – ')[0]}</span>}
        </button>
        );
      })}
      {/* בועת דיבור מעל הסמנים – כדי שמספר הנקודה לא יסתיר אותה */}
      {chars
        .filter((c) => speakers.has(c.id))
        .map((c) => {
          const head = c.y - 29.8 * (c.look.height ?? 1) * (c.scale ?? 1);
          const spot = hotspots.find((h) => h.character === c.id || (Math.abs(h.x - c.x) < 6 && h.y < head + 10 && h.y > head - 10));
          const top = spot ? `calc(${Math.min(spot.y, head)}% - 18px)` : `${head}%`;
          return (
            <span key={c.id} className="talk" style={{ left: `${c.x}%`, top, ...zAt(c.x, c.y - 1) }} aria-hidden="true" data-testid={`talk-${c.id}`}>
              <b>{c.name.split(' ')[0]}</b>
              <i /><i /><i />
            </span>
          );
        })}
      </div>

      <div className={`radio-led ${radioIn ? 'rx' : ''}`} data-testid="radio-led" aria-hidden="true">
        <span className="led" />
        {radioIn ? 'הודעת משל״ט' : 'קשר'}
      </div>
      {chatter && !radioIn && (
        <div className="radio-feed" key={chatter} data-testid="radio-feed" aria-hidden="true">
          📻 {chatter}
        </div>
      )}

      {event && (
        <div className="event-banner" role="status" data-testid="event-banner">
          {event.id.startsWith('rp-') ? '📻 קריאה בקשר' : '⚠ התפתחות בזירה'}
        </div>
      )}

      {st.cam?.on && (
        <div className="scene-rec" aria-hidden="true" data-testid="scene-rec">
          <i /> REC
        </div>
      )}

      {lights !== 'off' && (
        <div className="lights-label" role="status">
          <span className="dot" style={{ background: 'var(--red)' }} />
          <span className="dot" style={{ background: 'var(--blue)' }} />
          {LIGHTS_LABEL[lights]}
        </div>
      )}

    </div>
  );
}
