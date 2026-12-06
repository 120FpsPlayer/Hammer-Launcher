#!/bin/bash
# Starts the virtual display (if needed) and the game in the film world.
#   ./mc-start.sh [world] [width] [height] [clock]      clock 0.05 = the game's clock runs 20× slower (see mc.js)
F="$(cd "$(dirname "$0")" && pwd)"
W="${2:-720}"; H="${3:-1280}"
export DISPLAY=:77 LIBGL_ALWAYS_SOFTWARE=1
pgrep -f "Xvfb :77" > /dev/null || (nohup Xvfb :77 -screen 0 ${W}x${H}x24 -nolisten tcp > "$F/work/xvfb.log" 2>&1 &)
sleep 1
cd "$F" && nohup node mc.js start ${1:+--world=$1} --width=$W --height=$H ${4:+--clock=$4} > work/mc-start.log 2>&1 &
