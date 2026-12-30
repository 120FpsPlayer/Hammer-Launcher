#!/bin/bash
# One game session of TikToks #16 / #17: the server, the stand-in website, Minecraft 1.21.11 + Hammer Client started through
# the launcher's own services – then a python script drives the takes.   CLOCK=0.05 ./session16.sh <script.py> [args …]
#   CLOCK=1 normal speed (scouting), PLUS=0 without Hammer+
set -u; export PLAYER_NAME=${PLAYER_NAME:-NowyGracz}
F="$(cd "$(dirname "$0")" && pwd)"; cd $F; V=1.21.11; CLOCK=${CLOCK:-1}; I=$F/live/mc-$V/instances/film; W=${W:-1080}; H=${H:-2040}
exec 9>/tmp/hammer-heavy.lock; flock 9
end() { [ -f work/game.pgid ] && kill -9 -- -$(cat work/game.pgid) 2>/dev/null; [ -f work/mock.pgid ] && kill -- -$(cat work/mock.pgid) 2>/dev/null; rm -f work/game.pgid work/mock.pgid; ./server16.sh stop 9>&-; echo "session over $(date +%T)"; }
trap 'end; exit 143' TERM INT
./xvfb16.sh $W $H > /dev/null 9>&-
( cd mock16; rm -f state.json; : > requests.log; setsid python3 emotemock.py 8497 requests.log > mock.out 2>&1 9>&- & echo $! > $F/work/mock.pgid )
./server16.sh start $CLOCK 9>&- || { end; exit 5; }
python3 ${CFGPY:-cfg16.py} $I ${CFG:-} || exit 1
export DISPLAY=:97 LIBGL_ALWAYS_SOFTWARE=1 XDG_RUNTIME_DIR=/tmp/film16-xdg; mkdir -p $XDG_RUNTIME_DIR
: > live/mc-$V/game.log; rm -f $I/config/film.txt
CL=""; [ "$CLOCK" != 1 ] && CL="--clock=$CLOCK"
FAKE_TOKEN=$(printf 'x%.0s' $(seq 1 40)) PLAYER_NAME=$PLAYER_NAME SHOP_API=https://localhost:8497 MC_VERSION=$V setsid node run-plus16.js start --server=127.0.0.1:25607 --width=$W --height=$H $CL \
  --jvm="-Djavax.net.ssl.trustStore=$F/mock16/trust.jks -Djavax.net.ssl.trustStorePassword=changeit" > work/start16.log 2>&1 9>&- &
echo $! > work/game.pgid
for i in $(seq 1 240); do grep -q "joined the game" live/server/server.log && break; grep -qiE "Crash report|crashed" live/mc-$V/game.log work/start16.log 2>/dev/null && break; sleep 1; done
if grep -q "joined the game" live/server/server.log; then echo "in the world, clock $CLOCK $(date +%T)"; SLOW=$(python3 -c "print(1/float('$CLOCK'))") python3 "$@"; rc=$?
else echo "the game did not reach the world"; tail -15 live/mc-$V/game.log; tail -5 work/start16.log; rc=3; fi
end; exit $rc
