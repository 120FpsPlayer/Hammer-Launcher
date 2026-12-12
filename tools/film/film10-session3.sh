#!/bin/bash
# The third slow-clock session of TikTok #10 (inside the shared lock, started with flock -o): the chunk borders again,
# from above the middle of home's chunk (over the cherry trees, looking down across the far corner).
F="$(cd "$(dirname "$0")" && pwd)"; cd "$F"
./mc10-start.sh 1080 1920 0.04 8 2 film || { ./mc10-stop.sh; exit 1; }
sleep 30
DISPLAY=:91 CHUNKS_AT="1048.5 121 552.5 -45 34" python3 mc10-takes.py chunks
sleep 2
./mc10-stop.sh
