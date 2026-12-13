#!/bin/bash
# Starts the virtual screen :96 of TikTok #15 (default 1080×1920) – OUTSIDE the shared game lock.
#   ./xvfb15.sh [width height]      a different size restarts the screen
F="$(cd "$(dirname "$0")" && pwd)"
W=${1:-1080}; H=${2:-1920}
if pgrep -f "Xvfb :96 -screen 0 ${W}x${H}x24" > /dev/null; then :; else
  pkill -f "Xvfb :96 " 2>/dev/null; sleep 1
  (nohup Xvfb :96 -screen 0 ${W}x${H}x24 -nolisten tcp > $F/work/xvfb15.log 2>&1 &)
fi
sleep 1; pgrep -af "Xvfb :96 "
