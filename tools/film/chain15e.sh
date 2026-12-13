#!/bin/bash
# TikTok #15: the filming sessions one after another, each under the shared lock (released in between), the raw grabs
# converted and deleted after every session (post15.sh). The last one films the night takes and then, with the screen
# restarted at 1920×1080, the emote wheel.
cd "$(dirname "$0")"
L="$(cd .. && pwd)/mc.lock"
flock -o $L ./session15.sh 0.04 1080 2400 takes15.py dab floss salute jacks laugh cheer think tpose kick cry > work/s1.log 2>&1
./post15.sh > work/post-s1.log 2>&1
flock -o $L bash -c './session15.sh 0.04 1080 2400 takes15.py dance zombie > work/s2.log 2>&1; ./xvfb15.sh 1920 1080 > work/xvfb-w.log 2>&1; ./session15.sh 0.04 1920 1080 wheel15.py > work/w.log 2>&1'
./post15.sh > work/post-s2.log 2>&1
echo chain done > work/chain.done
