#!/bin/bash
# One game session of TikTok #14, run under the shared lock (only one Minecraft on the machine at a time):
#   [CLOCK=0.04] [PLUS=0] [VD=12] flock -o <scratch>/mc.lock ./session14.sh "<cfg14.py args>" <script.py> [args …]
# Xvfb :95 (1080×1920) must already run (./xvfb14.sh, outside the lock). Starts the world server (port 25605), writes the
# settings (cfg14.py), starts Minecraft 1.21.11 + Hammer Client through the launcher's own services with Hammer+ reported
# active (run-plus14.js; CLOCK=0.04 → the whole game on a 25× slower clock), joins the server, runs the python script
# (the takes), then kills the game and stops the server. Nothing of another film is touched.
set -u
F="$(cd "$(dirname "$0")" && pwd)"; S="$(dirname "$F")"; V=1.21.11
CFG=$1; shift
I=$(cat $S/live/mc-$V/instance-dir.txt)
pgrep -f "Xvfb :95 " > /dev/null || { echo "Xvfb :95 is not running – start ./xvfb14.sh first (outside the lock)"; exit 4; }
cd $F
./server14.sh start ${VD:-12} || exit 5
python3 $F/cfg14.py $I $CFG || exit 1
export DISPLAY=:95 LIBGL_ALWAYS_SOFTWARE=1 XDG_RUNTIME_DIR=${TMPDIR:-/tmp}/film14-xdg
mkdir -p $XDG_RUNTIME_DIR
LOG=$S/live/mc-$V/game.log
: > $LOG
FAKE_TOKEN=$(printf 'x%.0s' $(seq 1 40)) SHOP_API=https://localhost:8443 MC_VERSION=$V \
  node run-plus14.js start --server=127.0.0.1:25605 --width=1080 --height=1920 ${CLOCK:+--clock=$CLOCK} > work/start14.log 2>&1 &
NODE=$!
ok=0
for i in $(seq 1 200); do
  grep -q "joined the game" work/server14/server.log 2>/dev/null && { ok=1; break; }
  grep -qiE "Crash report|crashed" $LOG work/start14.log 2>/dev/null && break
  kill -0 $NODE 2>/dev/null || break
  sleep 3
done
if [ $ok = 1 ]; then
  echo "game in the world ($CFG${CLOCK:+, clock $CLOCK}) $(date +%T)"
  python3 "$@"
  rc=$?
else
  echo "the game did not reach the world"; tail -20 $LOG; tail -5 work/start14.log; rc=3
fi
JAVA=$(pgrep -P $NODE)
pkill -9 -P $NODE 2>/dev/null; kill -9 $NODE 2>/dev/null
for i in $(seq 1 20); do { [ -z "$JAVA" ] || ! kill -0 $JAVA 2>/dev/null; } && break; sleep 0.5; done
./server14.sh stop
exit $rc
