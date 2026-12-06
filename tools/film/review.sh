#!/bin/bash
# Contact sheets of the whole film, one frame every 0.25 s (15 frames): work/review/sheet-1.jpg …
#   ./review.sh [frames dir] [frame count] [out dir]    defaults: work/frames 1092 work/review (TikTok #4)
#   TikTok #5: ./review.sh work/frames5 1344 work/review5
F="$(cd "$(dirname "$0")" && pwd)"
FR="${1:-work/frames}"; TOTAL="${2:-1092}"; OUT="${3:-work/review}"
mkdir -p "$F/$OUT"
i=1
for ((start = 0; start < TOTAL; start += 360)); do
  files=""
  for ((f = start; f < start + 360 && f < TOTAL; f += 15)); do files="$files $F/$FR/f$(printf %05d $f).jpg"; done
  python3 "$F/sheet.py" "$F/$OUT/sheet-$i.jpg" 8 270 $files
  i=$((i + 1))
done
