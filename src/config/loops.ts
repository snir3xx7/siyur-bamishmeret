/**
 * לולאות וידאו לרקע הזירה (גשם, אורות, עלים – בלי אנשים, מצלמה קבועה), לפי תמונת הרקע ותאורת הלילה.
 * נוצרות מתמונת הזירה (Wan מקומי / Grok – docs/video/grok-loops.md) ונשמרות ב-public/video/loops.
 * אם הסרטון לא נטען, או שהמשתמש ביקש פחות תנועה – נשארת התמונה.
 */
export const LOOPS: Record<string, string> = {
  'img/accident-street': 'video/loops/accident-street-night.mp4',
  'img/pub-street': 'video/loops/pub-street-night.mp4',
  'img/park': 'video/loops/park-night.mp4',
};

export function loopFor(background: string, variant: 'day' | 'night'): string | undefined {
  return variant === 'night' ? LOOPS[background] : undefined;
}
