import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadScenario } from './helpers';
import { withProcedure } from '../../src/engine/procedure';
import FACES from '../../src/config/faces.json';

const ids = readdirSync(join(__dirname, '../../public/scenarios')).filter((f) => f.endsWith('.json') && f !== 'index.json').map((f) => f.replace('.json', ''));

describe('פריסה בטלפון', () => {
  it('מספרי הנקודות לא מסתירים זה את זה (רוחב 375px, סמן 28px)', () => {
    const W = 375, H = (W * 9) / 16;
    for (const id of ids) {
      const hs = withProcedure(loadScenario(id)).hotspots;
      for (let i = 0; i < hs.length; i++)
        for (let j = i + 1; j < hs.length; j++) {
          const d = Math.hypot(((hs[i].x - hs[j].x) * W) / 100, ((hs[i].y - hs[j].y) * H) / 100);
          expect(d, `${id}: ${hs[i].id} / ${hs[j].id}`).toBeGreaterThanOrEqual(30);
        }
    }
  });

  it('לכל איור דמות יש מיקום פנים לתקריב', () => {
    for (const id of ids)
      for (const c of loadScenario(id).characters)
        for (const m of c.sprite ? c.spriteMoods ?? ['calm', 'tense', 'upset'] : [])
          expect(FACES, `${c.sprite}-${m}`).toHaveProperty(`${c.sprite!.split('/').pop()}-${m}`);
  });
});
