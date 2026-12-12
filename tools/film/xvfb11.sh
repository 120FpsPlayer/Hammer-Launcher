#!/bin/bash
# Starts the virtual screen :92 (1080×1920) of TikTok #11 – OUTSIDE the shared game lock, so it never holds the lock.
F="$(cd "$(dirname "$0")" && pwd)"
pgrep -f "Xvfb :92 " > /dev/null || (nohup Xvfb :92 -screen 0 1080x1920x24 -nolisten tcp > $F/work/xvfb11.log 2>&1 &)
sleep 1; pgrep -af "Xvfb :92 "
