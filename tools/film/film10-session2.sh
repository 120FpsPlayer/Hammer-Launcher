#!/bin/bash
# The second slow-clock session of TikTok #10 (inside the shared lock, started with flock -o): mini, chunks and death
# again – with the bigger minimap, the chunk borders seen from a corner of home's chunk, and without the map point
# named „Punkt z mapy %d” that the first session's right click had left in the world.
F="$(cd "$(dirname "$0")" && pwd)"; cd "$F"
./mc10-start.sh 1080 1920 0.04 8 2 film || { ./mc10-stop.sh; exit 1; }
sleep 30
DISPLAY=:91 python3 mc10-takes.py mini chunks death
sleep 2
./mc10-stop.sh
