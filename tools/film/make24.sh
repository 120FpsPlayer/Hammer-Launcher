#!/bin/bash
# One of the six from its timeline to the finished film: pictures, cover, film, sheets to look at.   ./make24.sh <24…29> "<title>"
cd "$(dirname "$0")"; N=$1; rm -rf work/frames$N; env -u DISPLAY nice -n ${NICE:-10} node render.js --film=$N > work/render$N.log 2>&1 || { tail -5 work/render$N.log; exit 1; }
env -u DISPLAY nice -n ${NICE:-10} node render.js --film=$N --cover >> work/render$N.log 2>&1; ffmpeg -v error -y -i work/cover$N.png -q:v 2 hammer-tiktok-$N-okladka.jpg
CRF=${CRF:-22} nice -n ${NICE:-10} ./build.sh hammer-tiktok-$N work/frames$N work/audio/track$N.wav "$2" > work/build$N.log 2>&1 || { tail -5 work/build$N.log; exit 1; }
[ "${KEEP:-0}" = 1 ] || rm -rf work/frames$N; ls -la hammer-tiktok-$N.mp4 | awk '{print "gotowe", $9, $5}'
