#!/bin/bash
# The finished pictures of shots24.py, one shot after another → takes/clips/3d-<shot>.   ./r24.sh <threads> <shot> …      (pause: pkill -STOP -f shots24.py)
cd "$(dirname "$0")"; T=$1; shift
for s in "$@"; do THREADS=$T nice -n 19 /opt/bl/v/bin/python shots24.py $s --scale=${SCALE:-.62} --spp=${SPP:-10} > ../work/story/r-$s.log 2>&1; echo "$s $(date +%T) $(tail -1 ../work/story/r-$s.log | cut -c1-80)"; done
