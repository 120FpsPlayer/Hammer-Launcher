#!/bin/bash
# The virtual screen :97 of TikToks #16 and #17 (1080×2040: the film uses 1080×1920 of it, the game's hotbar stays outside).
F="$(cd "$(dirname "$0")" && pwd)"; W=${1:-1080}; H=${2:-2040}
pgrep -f "Xvfb :97 -screen 0 ${W}x${H}x24" > /dev/null || { [ -f $F/work/xvfb.pid ] && kill $(cat $F/work/xvfb.pid) 2>/dev/null; sleep 1; nohup Xvfb :97 -screen 0 ${W}x${H}x24 -nolisten tcp > $F/work/xvfb16.log 2>&1 & echo $! > $F/work/xvfb.pid; }
sleep 1; pgrep -af "Xvfb :97 "
