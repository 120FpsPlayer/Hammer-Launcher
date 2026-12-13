#!/bin/bash
# One game session of TikTok #15, run under the shared lock (only one Minecraft on the machine at a time):
#   flock -o <scratch>/mc.lock ./session15.sh <clock or 1> <width> <height> <script.py> [args …]
# Xvfb :96 must already run (./xvfb15.sh <width> <height>, OUTSIDE the lock). Settings (cfg15.py), then Minecraft 1.21.8 +
# Hammer Client through the launcher's own services with Hammer+ reported active (run-plus15.js; no pet, no trail),
# singleplayer world Film15. clock 0.04 = the whole game process 25× slower (libfaketime), 1 = the normal clock.
# Then the python script drives the takes and the game is killed (only this session's own processes).
set -u
F="$(cd "$(dirname "$0")" && pwd)"; S="$(dirname "$F")"; V=1.21.8
CLOCK=$1; W=$2; H=$3; shift 3
I=$(cat $S/live/mc-$V/instance-dir.txt)
python3 $F/cfg15.py $I fov=${FOV:-50} gui=${GUI:-2} || exit 1
[ -d $I/saves/Film15 ] || python3 $F/world15.py $I || exit 1
pgrep -f "Xvfb :96 -screen 0 ${W}x${H}x24" > /dev/null || { echo "Xvfb :96 ${W}x${H} is not running – start ./xvfb15.sh $W $H first (outside the lock)"; exit 4; }
export DISPLAY=:96 LIBGL_ALWAYS_SOFTWARE=1 XDG_RUNTIME_DIR=$F/work/xdg
mkdir -p $XDG_RUNTIME_DIR
LOG=$S/live/mc-$V/game.log
: > $LOG
cd $F
CL=""; [ "$CLOCK" != "1" ] && CL="--clock=$CLOCK"
PET=none TRAIL= FAKE_TOKEN=$(printf 'x%.0s' $(seq 1 40)) SHOP_API=https://localhost:8496 MC_VERSION=$V LIVE_DIR=$S/live \
  node run-plus15.js start --world=Film15 --width=$W --height=$H $CL > work/start15.log 2>&1 &
NODE=$!
ok=0
for i in $(seq 1 300); do
  grep -qE "joined the game|dołączył do gry" $LOG 2>/dev/null && { ok=1; break; }
  grep -qiE "Crash report|crashed" $LOG work/start15.log 2>/dev/null && break
  kill -0 $NODE 2>/dev/null || break
  sleep 3
done
if [ $ok = 1 ]; then
  echo "game in the world (clock $CLOCK, ${W}x${H}) $(date +%T)"
  SLOW=$(python3 -c "print(1/float('$CLOCK'))") python3 "$@"
  rc=$?
else
  echo "the game did not reach the world"; tail -20 $LOG; tail -5 work/start15.log; rc=3
fi
JAVA=$(pgrep -P $NODE)
pkill -9 -P $NODE 2>/dev/null; kill -9 $NODE 2>/dev/null
for i in $(seq 1 20); do { [ -z "$JAVA" ] || ! kill -0 $JAVA 2>/dev/null; } && break; sleep 0.5; done
sleep 1
echo "session over $(date +%T)"
exit $rc
