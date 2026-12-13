#!/bin/bash
# TikTok #14: converts finished takes while a session films (outside the lock, at low priority): for every
# takes/raw/<take>.done → mc-convert14.sh <take> (60 fps frames + a contact sheet), then the raw grab is deleted.
#   ./convq14.sh &        ends when work/convq.stop exists and nothing is left
F="$(cd "$(dirname "$0")" && pwd)"
rm -f "$F/work/convq.stop"
while true; do
  did=0
  for d in "$F"/takes/raw/*.done; do
    [ -f "$d" ] || continue
    t=$(basename "$d" .done)
    "$F/mc-convert14.sh" "$t" >> "$F/work/convq.log" 2>&1 && rm -f "$F/takes/raw/$t.mkv" "$d"
    did=1
  done
  [ $did = 0 ] && [ -f "$F/work/convq.stop" ] && break
  sleep 3
done
echo "convq done" >> "$F/work/convq.log"
