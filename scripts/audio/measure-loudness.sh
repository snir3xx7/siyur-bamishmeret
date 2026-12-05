#!/bin/zsh
# מודד עוצמה נתפסת (LUFS) של קבצי הרקע והאפקטים, וכותב את src/config/loudness.json.
# קבצים קצרים מדי למדידה (פחות מ-0.4 שניות) לא נכתבים, ומקבלים עוצמה רגילה.
cd "${0:A:h}/../.."
out=src/config/loudness.json
print -n "{" > $out; sep=""
for f in public/audio/*.mp3; do
  n=${f:t:r}
  i=$(ffmpeg -hide_banner -nostats -i $f -af ebur128 -f null - 2>&1 | grep -E "^\s+I:" | tail -1 | awk '{print $2}')
  [[ -z $i || $i == -70.0 ]] && continue
  print -n "$sep\n  \"$n\": $i" >> $out; sep=","
done
print "\n}" >> $out
cat $out
