#!/bin/bash
# לולאת וידאו חלקה לרקע זירה: מיסוך אזורים (תמונה קפואה מהפריים הראשון), מעבר חלק סוף→התחלה, ודחיסה לרשת.
# שימוש: scripts/make-loop.sh <raw.mp4> <out.mp4> [mask "x:y:w:h" ...]   (קואורדינטות בפריים המקורי)
set -e
IN=$1; OUT=$2; shift 2
F=0.8   # אורך המעבר בשניות
D=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$IN")
FC="[0:v]setpts=PTS-STARTPTS,format=yuv420p[v0];"
CUR=v0; i=0
for m in "$@"; do
  IFS=: read x y w h <<< "$m"
  FC+="[1:v]trim=end_frame=1,loop=loop=200:size=1:start=0,setpts=N/24/TB,crop=$w:$h:$x:$y[m$i];[$CUR][m$i]overlay=$x:$y:eof_action=pass[v$((i+1))];"
  CUR=v$((i+1)); i=$((i+1))
done
FC+="[$CUR]split=3[a][b][c];"
FC+="[a]trim=0:$F,setpts=PTS-STARTPTS[head];"
FC+="[b]trim=$F:$(echo "$D-$F"|bc),setpts=PTS-STARTPTS[mid];"
FC+="[c]trim=$(echo "$D-$F"|bc):$D,setpts=PTS-STARTPTS[tail];"
FC+="[tail][head]xfade=transition=fade:duration=$F:offset=0[x];"
FC+="[mid][x]concat=n=2:v=1,scale=1280:720:flags=lanczos,format=yuv420p[out]"
ffmpeg -v error -y -i "$IN" -ss 0 -i "$IN" -filter_complex "$FC" -map "[out]" -an -c:v libx264 -preset slow -crf 27 -profile:v high -movflags +faststart -r 24 "$OUT"
ls -la "$OUT"
