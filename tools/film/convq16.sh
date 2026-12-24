#!/bin/bash
# Turns finished takes into 60 fps frames while the session goes on: five grabs averaged per film frame (natural motion
# blur) → takes/clips/<take>/0001.jpg … (1080×2040); then the raw grab is deleted.   ./convq16.sh  (ends on work/convq.stop)
cd "$(dirname "$0")"; rm -f work/convq.stop
while :; do
  d=$(ls takes/raw/*.done 2>/dev/null | head -1)
  if [ -z "$d" ]; then [ -f work/convq.stop ] && break; sleep 2; continue; fi
  t=$(basename "$d" .done); o=takes/clips/$t; mkdir -p $o; find $o -name '*.jpg' -delete
  nice -n 15 ffmpeg -v error -y -i takes/raw/$t.mkv -vf "tmix=frames=5,select='not(mod(n+1\,5))',format=yuvj444p" -fps_mode passthrough -q:v 2 $o/%04d.jpg
  nice -n 15 ffmpeg -v error -y -pattern_type glob -i "$o/*.jpg" -vf "select='not(mod(n\,12))',scale=180:340,tile=12x2" -frames:v 1 -q:v 4 work/probe/sheet-$t.jpg
  echo "$t: $(ls $o | wc -l) frames"; rm -f takes/raw/$t.mkv $d
done
