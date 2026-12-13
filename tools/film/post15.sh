#!/bin/bash
# TikTok #15: converts the raw takes that are there (takes/raw/<take>.mkv → takes/clips/<take>/) and deletes the raw grabs.
#   ./post15.sh            every raw take found
# Per take: N grabs per film frame (5 = real speed; 4.2017 = „Gitara” a little slower, 5.494 = „Boks” a little faster,
# so one strum / one punch is one beat of 21 frames) and the grabs left out at the start. The clips keep the whole
# 1080×2400 window (the player's eyes are always in its middle); the film cuts its 1080×1920 picture from the row y0 of
# render/timeline15.json.
cd "$(dirname "$0")"
declare -A N SKIP
for t in guitar-a guitar-b guitar-c; do N[$t]=4.2017; SKIP[$t]=15.5; done
N[boxing]=5.494; SKIP[boxing]=73.2
for raw in takes/raw/*.mkv; do
  [ -f "$raw" ] || continue
  t=$(basename "$raw" .mkv)
  if [ "$t" = wheel ]; then
    nice -n 15 python3 convert15.py wheel n=5 skip=14.4 crop=420,0,1080,1080 size=1080x1080 || continue
  else
    nice -n 15 python3 convert15.py "$t" n=${N[$t]:-5} skip=${SKIP[$t]:-45.5} size=1080x2400 || continue
  fi
  rm -f "$raw"
done
du -sh takes/clips | tail -1
