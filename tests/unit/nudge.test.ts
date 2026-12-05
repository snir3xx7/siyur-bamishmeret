import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadScenario, play } from './helpers';
import { nextNudge } from '../../src/engine/nudge';
import { withProcedure } from '../../src/engine/procedure';
import { visibleHotspots } from '../../src/engine/game';

describe('רמז כשמתעכבים', () => {
  const sc = withProcedure(loadScenario('accident-rain'));

  it('לא מופיע לפני ההגעה לזירה', () => {
    expect(nextNudge(sc, play(sc, []), 1)).toBeUndefined();
  });

  it('רמה 1: שאלה קצרה על הנקודה הראשונה שלא נבדקה', () => {
    const st = play(sc, ['GO', 'ARRIVE']);
    const n = nextNudge(sc, st, 1)!;
    expect(n.level).toBe(1);
    expect(n.text).toMatch(/^מה לגבי אזור התאונה/);
    expect(n.hotspot).toBe(visibleHotspots(sc, st)[0].id);
  });

  it('עד שלא דיברו איתו – „אולי יש עדים?”', () => {
    const st = play(sc, ['GO', 'ARRIVE']);
    const hs = visibleHotspots(sc, st);
    const witness = hs.find((h) => h.label.includes('העד'))!;
    // מסמנים את כל השאר כנבדקים
    const chosen = { ...st.chosen };
    for (const h of hs) if (h !== witness) chosen[h.choices[0].id] = 1;
    const n = nextNudge(sc, { ...st, chosen }, 1)!;
    expect(n.text).toContain('אולי יש עדים?');
    expect(n.hotspot).toBe(witness.id);
  });

  it('רמה 2: הרמז המלא של התרחיש', () => {
    const st = play(sc, ['GO', 'ARRIVE']);
    const n = nextNudge(sc, st, 2)!;
    expect(n.level).toBe(2);
    expect(n.text.length).toBeGreaterThan(10);
  });

  it('כל התרחישים: יש רמז בזירה', () => {
    const dir = join(__dirname, '../../public/scenarios');
    for (const f of readdirSync(dir).filter((x) => x.endsWith('.json') && !x.startsWith('index'))) {
      const s = withProcedure(loadScenario(f.replace('.json', '')));
      if (!s.hotspots) continue;
      const st = play(s, ['GO', 'ARRIVE']);
      expect(nextNudge(s, st, 1), f).toBeTruthy();
    }
  });
});
