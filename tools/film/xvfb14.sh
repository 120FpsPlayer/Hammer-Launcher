#!/bin/bash
# The virtual screen :95 (1080×1920) of TikTok #14 – started OUTSIDE the shared game lock.
F="$(cd "$(dirname "$0")" && pwd)"
pgrep -f "Xvfb :95 " > /dev/null || (nohup Xvfb :95 -screen 0 1080x1920x24 -nolisten tcp > $F/work/xvfb14.log 2>&1 &)
sleep 1; pgrep -af "Xvfb :95 "
