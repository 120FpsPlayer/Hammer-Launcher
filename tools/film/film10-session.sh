#!/bin/bash
# The filming session of TikTok #10 (inside the shared lock, started with flock -o so nothing here keeps the lock):
# the game in the 1080×1920 window with the slowed clock, all takes in one go, then stop.
#   flock -o <SCRATCH>/mc.lock ./film10-session.sh [takes…]
F="$(cd "$(dirname "$0")" && pwd)"; cd "$F"
./mc10-start.sh 1080 1920 0.04 8 2 film || { ./mc10-stop.sh; exit 1; }
sleep 30
[ $# -eq 0 ] && set -- lost zoom drag ppm list chat mini chunks death
DISPLAY=:91 python3 mc10-takes.py "$@"
sleep 2
./mc10-stop.sh
