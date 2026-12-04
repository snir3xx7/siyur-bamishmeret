# לולאות וידאו לזירות עם Grok (שלב 3)

**המטרה:** במקום תמונת זירה קפואה, הזירה „נושמת”: גשם יורד, אורות מהבהבים, עלים זזים. הדמויות נשארות שכבה נפרדת מעל הרקע, ולכן הלולאה צריכה להיות **בלי אנשים**.

## איך מכינים (לכל זירה)

1. פותחים ב־Grok את יצירת הווידאו מתמונה (Image → Video).
2. מעלים את תמונת הלילה של הזירה מהתיקייה `public/img/`, למשל `accident-street-night.webp`.
   - אם Grok לא מקבל קובצי webp, אפשר להמיר את התמונה ל־png עם הפקודה בסוף המסמך.
3. מדביקים את ההנחיה הכללית, ומוסיפים אחריה את השורה של הזירה מהטבלה.
4. מורידים את הסרטון ושומרים אותו בתיקייה `art-src/loops/` בשם `<שם-הקובץ>-night.mp4`, למשל `accident-street-night.mp4`.
5. אני ממיר את הסרטון ללולאה קלה (כ־400KB) ומחבר אותה למשחק.

## כללים חשובים

- **המצלמה לא זזה בכלל.** נקודות הלחיצה מסומנות על מיקומים קבועים בתמונה, ותזוזה הכי קטנה של המצלמה תזיז הכול.
- **אין אנשים, טקסט, לוגו או כתוביות.** הדמויות של המשחק מוצגות מעל הרקע.
- הסרטון באורך 5–6 שניות, בלי חיתוכים, ובתנועה עדינה בלבד.
- אם בתוצאה מופיע אדם, או שהמצלמה זזה, מייצרים שוב.

## הנחיה כללית (להדביק תמיד)

```
Animate this exact image as a subtle, seamless ambient loop. LOCKED static camera: no zoom, no pan, no shake, no parallax.
Keep the composition, buildings, cars and every object exactly where they are. Do NOT add any people, faces, text, logos or subtitles.
Only small natural motion: light flicker, reflections, weather, leaves. Realistic night footage, 16:9, 6 seconds, smooth start and end so it can loop.
```

## שורה לכל זירה

| קובץ | תרחיש | להוסיף להנחיה |
|---|---|---|
| accident-street-night | תאונה בגשם | `Steady rain falling, raindrops rippling in puddles, wet asphalt reflections shimmering, street lamps softly flickering.` |
| pub-street-night | קטטה ליד בר | `Neon sign of the bar gently buzzing and flickering, warm light spilling on the pavement, light breeze moving a paper cup.` |
| parking-night | חניון חסום | `Fluorescent parking lights humming with a slight flicker, faint dust in the light beams.` |
| apartment-door-night | פריצה | `Stairwell timer light dimming slightly, faint light under the door, very still and quiet.` |
| living-room-night | צעקות בבית | `TV light flickering softly on the walls, curtain moving slightly from a window draft.` |
| building-entrance-night | ריח גז | `Entrance lamp flickering, light haze in the air, leaves of a nearby plant moving slightly.` |
| kiosk-street-night | בקשת הזדהות | `Kiosk fridge lights glowing, small moths around the lamp, light breeze moving a hanging sign.` |
| market-night | ילד אבד בשוק | `Market stall canopies gently moving in the wind, string lights swaying, hanging goods swinging slightly.` |
| park-night | קשיש נעדר | `Tree leaves swaying in a light wind, park lamp softly flickering, grass moving.` |
| stairwell-night | רעש בבניין | `Stairwell light pulsing slightly, faint colored party light reflecting from an upper floor.` |
| night-garden-night | נוער בגינה | `Trees and bushes moving in the breeze, park lamp light flickering, a swing moving slowly.` |
| school-street-night | מרדף | `Traffic light changing colors, street lamps glowing, distant car headlights reflections passing on the road.` |
| minimarket-night | גניבה ממינימרקט | `Shop window lights and fridge lights glowing, a hanging promo sign swinging gently.` |
| busstop-night | חפץ חשוד | `Bus stop advertising panel light flickering, light wind moving a plastic bag on the ground.` |
| yard-night | ויכוח שכנים | `Laundry on a line moving in the breeze, yard lamp flickering, leaves moving.` |

**כדאי להתחיל מ־2–3 זירות:** תאונה בגשם, קטטה ליד בר וחפץ חשוד. אם התוצאה טובה, ממשיכים לשאר הזירות.

## המרת תמונה ל־png (אם Grok לא מקבל webp)

```bash
cd ~/ai-video-agent/siyur-bamishmeret && mkdir -p art-src/grok-in && for f in public/img/*-night.webp; do ffmpeg -v error -y -i "$f" "art-src/grok-in/$(basename "${f%.webp}").png"; done
```
