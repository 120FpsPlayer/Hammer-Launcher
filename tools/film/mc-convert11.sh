#!/bin/bash
# TikTok #11: turns slow-motion takes (15 grabs per real second at /tick rate 1 → 300 grabs per game second) into 60 fps
# frames: every film frame is the average of 5 grabs (natural motion blur). Also writes a contact sheet.
#   ./mc-convert11.sh <take> [more takes]        N=1 ./mc-convert11.sh <take>   (no averaging, for takes at normal speed)
#   PICK=1 ./mc-convert11.sh <take>              the middle grab of every five instead of their average: sharp, for a
#                                               take of an interface that scrolls (averaged text turns into a double image)
F="$(cd "$(dirname "$0")" && pwd)"
N="${N:-5}"
for t in "$@"; do
  out="$F/takes/clips/$t"; mkdir -p "$out"; find "$out" -name '*.jpg' -delete
  if [ -n "$PICK" ]; then VF="select='eq(mod(n\,$N)\,2)',format=yuvj444p"; else VF="tmix=frames=$N,select='not(mod(n+1\,$N))',format=yuvj444p"; fi
  ffmpeg -v error -y -i "$F/takes/raw/$t.mkv" -vf "$VF" -fps_mode passthrough -q:v 2 "$out/%04d.jpg"
  n=$(ls "$out" | wc -l)
  ffmpeg -v error -y -pattern_type glob -i "$out/*.jpg" -vf "select='not(mod(n\,12))',scale=216:384,tile=12x4" -frames:v 1 -q:v 4 "$F/work/probe/sheet-$t.jpg"
  echo "$t: $n frames"
done
