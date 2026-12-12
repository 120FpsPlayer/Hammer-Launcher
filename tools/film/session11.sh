#!/bin/bash
# One game session of TikTok #11, run under the shared lock (only one Minecraft on the machine at a time):
#   flock -o <scratch>/mc.lock ./session11.sh <trail> <glint RRGGBB|off> <script.py> [args …]
# (-o: the lock's descriptor is not passed on, so nothing started here can keep the lock after the session.)
# Xvfb :92 (1080×1920) must already run – it is started OUTSIDE the lock (./xvfb11.sh). The settings (cfg11.py), Minecraft 1.21.8 + Hammer Client 2.7.1 started through the
# launcher's own services with Hammer+ reported active and the trail <trail> (run-plus11.js), singleplayer world
# Film11; then the python script drives the takes; then the game is killed (nothing else of other films is touched).
set -u
F="$(cd "$(dirname "$0")" && pwd)"; S="$(dirname "$F")"; V=1.21.8
TRAIL=$1; GLINT=$2; shift 2
I=$(cat $S/live/mc-$V/instance-dir.txt)
python3 $F/cfg11.py $I glint=$GLINT fov=${FOV:-80} || exit 1
[ -d $I/saves/Film11 ] || python3 $F/world11.py $I
pgrep -f "Xvfb :92 " > /dev/null || { echo "Xvfb :92 is not running – start ./xvfb11.sh first (outside the lock)"; exit 4; }
export DISPLAY=:92 LIBGL_ALWAYS_SOFTWARE=1 XDG_RUNTIME_DIR=/tmp/claude-0/xdg11
mkdir -p $XDG_RUNTIME_DIR
LOG=$S/live/mc-$V/game.log
: > $LOG
cd $F
PET=none TRAIL=$TRAIL FAKE_TOKEN=$(printf 'x%.0s' $(seq 1 40)) SHOP_API=https://localhost:8443 MC_VERSION=$V \
  node run-plus11.js start --world=Film11 --width=1080 --height=1920 > work/start11.log 2>&1 &
NODE=$!
ok=0
for i in $(seq 1 120); do
  grep -qE "joined the game|dołączył do gry" $LOG 2>/dev/null && { ok=1; break; }
  grep -qiE "Crash report|crashed" $LOG work/start11.log 2>/dev/null && break
  sleep 3
done
if [ $ok = 1 ]; then
  sleep 6
  echo "game in the world ($TRAIL, glint $GLINT)"
  python3 "$@"
  rc=$?
else
  echo "the game did not reach the world"; tail -20 $LOG; rc=3
fi
JAVA=$(pgrep -P $NODE)
pkill -9 -P $NODE 2>/dev/null; kill -9 $NODE 2>/dev/null
for i in $(seq 1 20); do { [ -z "$JAVA" ] || ! kill -0 $JAVA 2>/dev/null; } && break; sleep 0.5; done
sleep 1
exit $rc
