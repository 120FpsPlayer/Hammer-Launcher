#!/bin/bash
# The world-map session of TikTok #10 (inside the shared lock, started with flock -o): normal clock, see mc10-map.py.
F="$(cd "$(dirname "$0")" && pwd)"; cd "$F"
./mc10-start.sh 1080 1920 "" 12 2 film || { ./mc10-stop.sh; exit 1; }
sleep 20
DISPLAY=:91 python3 mc10-map.py
sleep 2
./mc10-stop.sh
