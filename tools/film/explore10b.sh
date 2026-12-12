#!/bin/bash
# One game session (inside the shared lock): start small and fast, fly the exploration route, stop.
F="$(cd "$(dirname "$0")" && pwd)"; cd "$F"
./mc10-start.sh 540 960 "" 12 2 explore || { ./mc10-stop.sh; exit 1; }
sleep 20
DISPLAY=:91 python3 explore10b.py ${1:-12}
sleep 3
./mc10-stop.sh
