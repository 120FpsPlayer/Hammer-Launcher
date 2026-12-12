#!/bin/bash
# All trail sessions of TikTok #11, one after another: each game session alone under the shared lock (flock -o: the
# lock's descriptor is not inherited), then – outside the lock – the takes are turned into 60 fps frames and the raw
# grabs deleted (disk). Xvfb :92 runs outside the lock (./xvfb11.sh).
#   ./batch11.sh rainbow sparkle flame hearts snow
F="$(cd "$(dirname "$0")" && pwd)"; S="$(dirname "$F")"; cd "$F"
declare -A GLINT=([sparkle]=ffc83a [flame]=ff6a2a [hearts]=ff4fc8 [snow]=38d8ff [rainbow]=5cff7a)
./xvfb11.sh > /dev/null
for T in "$@"; do
  echo "=== $T ($(date +%T))"
  FOV=65 flock -o $S/mc.lock ./session11.sh $T ${GLINT[$T]} takes11.py $T ${KINDS:-}
  for k in run beauty idle glint; do
    [ -f takes/raw/$k-$T.mkv ] || continue
    nice -n 15 ./mc-convert11.sh $k-$T && rm -f takes/raw/$k-$T.mkv
  done
  df -h . | tail -1
done
echo "batch done"
