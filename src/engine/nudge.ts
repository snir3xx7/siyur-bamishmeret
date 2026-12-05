import { currentHint, visibleHotspots } from './game';
import type { GameState, Hotspot, Scenario } from './types';

/** רמז עדין כשהחניך מתעכב: קודם שאלה קצרה („מה לגבי…?”), ואם עדיין תקוע – הרמז של התרחיש */
export interface Nudge {
  text: string;
  /** נקודה בזירה להדגשה (לחיצה על הרמז בוחרת אותה) */
  hotspot?: string;
  level: 1 | 2;
}

const WITNESS = /(^|\s)העד|עדה|עדים|שהתקשר|השכנ|השכן|צילם|צילמה/;
/** כלים ונהלים (מצלמת גוף, פנקס) – לא „נקודה בזירה” לשאלה „מה לגבי…?” */
const TOOLS = new Set(['h-cam', 'h-doc']);

export function visited(h: Hotspot, st: GameState): boolean {
  return h.choices.some((c) => (st.chosen[c.id] ?? 0) > 0);
}

function question(sc: Scenario, h: Hotspot): string {
  const short = h.label.split(' – ')[0];
  if (h.kind === 'radio') return 'אולי כדאי לבדוק משהו מול המשל״ט?';
  if (h.kind === 'character') {
    const c = sc.characters.find((x) => x.id === h.character) ?? sc.characters.find((x) => x.name.split(' ')[0] === short);
    const f = c?.gender === 'f';
    const role = h.label.split(' – ')[1] ?? c?.role ?? '';
    if (/מדווח/.test(role)) return `${short} ${f ? 'דיווחה' : 'דיווח'} על האירוע. מה בדיוק ${f ? 'היא ראתה' : 'הוא ראה'}?`;
    if (WITNESS.test(role)) return `אולי יש עדים? ${short} – ${role}. ${f ? 'מה היא ראתה?' : 'מה הוא ראה?'}`;
    return `עוד לא דיברת עם ${short}${role ? ` (${role})` : ''}. ${f ? 'מה היא יכולה לספר?' : 'מה הוא יכול לספר?'}`;
  }
  return h.kind === 'area' ? `מה לגבי ${short}? כדאי להסתכל מקרוב.` : `מה לגבי ${short}?`;
}

/**
 * level 1: הנקודה הראשונה בזירה שעוד לא טופלה (סדר הנקודות = סדר העדיפות בתרחיש).
 * level 2 (או כשהכול כבר נבדק): הרמז המלא של התרחיש לפי המצב.
 */
export function nextNudge(sc: Scenario, st: GameState, level: 1 | 2): Nudge | undefined {
  if (st.stage !== 'scene') return undefined;
  const open = visibleHotspots(sc, st).filter((h) => h.choices.length && !TOOLS.has(h.id) && !visited(h, st));
  const hint = currentHint(sc, st);
  if (level === 1 && open.length) return { text: question(sc, open[0]), hotspot: open[0].id, level: 1 };
  if (hint) return { text: hint, hotspot: open[0]?.id, level: 2 };
  if (open.length) return { text: question(sc, open[0]), hotspot: open[0].id, level: 1 };
  if (!st.updates.length) return { text: 'אולי כדאי לעדכן את המשל״ט במה שגילית?', level: 2 };
  return { text: 'נראה שטיפלת בכל הזירה. אפשר לסיים את הטיפול בזירה.', level: 2 };
}
