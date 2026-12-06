#!/bin/bash
# Slow-motion takes (15 fps real time at /tick rate 1) → 60 fps frames: every 5 recorded frames are averaged into one
# (natural motion blur), scaled 720×1280 → 1080×1920 (3× nearest, then area: clean pixels).
#   ./mc-convert.sh canyon cherry …      →  takes/clips/<name>/00001.jpg …  and a small preview mp4
F="$(cd "$(dirname "$0")" && pwd)"
for name in "$@"; do
  mkdir -p "$F/takes/clips/$name"
  ffmpeg -v error -y -i "$F/takes/raw/$name.mkv" -vf "tmix=frames=5,select='not(mod(n+1\,5))',setpts=N/60/TB,scale=iw*3:ih*3:flags=neighbor,scale=1080:1920:flags=area" \
    -r 60 -q:v 2 -start_number 0 "$F/takes/clips/$name/%05d.jpg"
  n=$(ls "$F/takes/clips/$name" | wc -l)
  ffmpeg -v error -y -framerate 60 -i "$F/takes/clips/$name/%05d.jpg" -vf "select='not(mod(n\,$(( n / 12 + 1 ))))',scale=216:384,tile=12x1" -frames:v 1 "$F/takes/clips/$name-sheet.jpg"
  echo "$name: $n klatek"
done
