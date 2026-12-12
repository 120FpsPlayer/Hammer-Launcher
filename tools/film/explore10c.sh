#!/bin/bash
# The third exploration pass (inside the shared lock): the holes of the second, 26 s per stop.
F="$(cd "$(dirname "$0")" && pwd)"; cd "$F"
./mc10-start.sh 540 960 "" 12 2 explore || { ./mc10-stop.sh; exit 1; }
sleep 20
STOPS="1100,-270 1340,-370 880,-210 890,-40 1070,420 890,320 1300,400 1340,600 1060,540 900,800 1150,800 1400,800 1200,150" DISPLAY=:91 python3 explore10b.py 26
sleep 3
./mc10-stop.sh
