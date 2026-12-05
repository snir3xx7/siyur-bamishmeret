import { describe, expect, it } from 'vitest';
import { spatialFor, trimFor } from '../../src/audio/audio';
import LOUDNESS from '../../src/config/loudness.json';

describe('איזון הסאונד', () => {
  it('כל קובץ רקע מאוזן לעוצמת יעד אחידה (פער של פחות מ־1 דציבל)', () => {
    const after = Object.entries(LOUDNESS as Record<string, number>).map(([n, i]) => i + 20 * Math.log10(trimFor(n)));
    expect(Math.max(...after) - Math.min(...after)).toBeLessThan(1);
  });
  it('הגשם (הקובץ החזק) מונמך, והזמזום (החלש) מוגבר', () => {
    expect(trimFor('rain')).toBeLessThan(1);
    expect(trimFor('building-hum')).toBeGreaterThan(1);
    expect(trimFor('לא-קיים')).toBe(1);
  });
  it('דמות משמאל נשמעת משמאל, מימין מימין, ובלי מיקום – מהמרכז', () => {
    expect(spatialFor({ x: 10, y: 80 }).pan).toBeLessThan(0);
    expect(spatialFor({ x: 90, y: 80 }).pan).toBeGreaterThan(0);
    expect(spatialFor(undefined)).toEqual({ pan: 0, gain: 1 });
    expect(Math.abs(spatialFor({ x: 0, y: 50 }).pan)).toBeLessThanOrEqual(0.6);
  });
  it('דמות רחוקה (גבוה בתמונה) שקטה מעט יותר מדמות קרובה', () => {
    expect(spatialFor({ x: 50, y: 40 }).gain).toBeLessThan(spatialFor({ x: 50, y: 95 }).gain);
  });
});
