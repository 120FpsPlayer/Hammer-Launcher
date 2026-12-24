#!/bin/bash
# The world server of TikToks #16 / #17 (Mojang's 1.21.11 server, port 25607, offline mode, on this machine only).
#   ./server16.sh start [clock]   clock 0.05 = the server's clock is slowed like the game's, so a mob dies in step with the picture
#   ./server16.sh stop            ./server16.sh cmd "time set 6000" …
F="$(cd "$(dirname "$0")" && pwd)"; SV=$F/live/server; cd $SV
case "$1" in
start)
  printf 'online-mode=false\nlevel-seed=14122026\ngenerate-structures=true\ndifficulty=easy\nspawn-protection=0\nview-distance=%s\nsimulation-distance=4\nmax-tick-time=-1\nmotd=film\nlevel-name=world\nserver-port=25607\nspawn-monsters=false\nsync-chunk-writes=false\nallow-flight=true\nplayer-idle-timeout=0\nenforce-secure-profile=false\nbroadcast-console-to-ops=false\nnetwork-compression-threshold=-1\npause-when-empty-seconds=-1\ngamemode=creative\nforce-gamemode=false\nfunction-permission-level=4\n' "${VD:-10}" > server.properties
  echo eula=true > eula.txt; mkdir -p world/datapacks; rm -rf world/datapacks/film16; cp -r $F/datapack16 world/datapacks/film16
  [ -p in.fifo ] || mkfifo in.fifo
  : > server.log
  FT=""; [ -n "$2" ] && [ "$2" != 1 ] && FT="env LD_PRELOAD=/usr/lib/x86_64-linux-gnu/faketime/libfaketimeMT.so.1 FAKETIME=+0\ x$2 FAKETIME_DONT_RESET=1"
  setsid sh -c "tail -f $SV/in.fifo | $FT /usr/lib/jvm/java-21-openjdk-amd64/bin/java -Dfilm16=1 -Xmx2500M -jar server.jar nogui" > server.log 2>&1 &
  echo $! > $F/work/server.pgid
  for i in $(seq 1 200); do grep -q "Done (" server.log 2>/dev/null && break; sleep 1; done
  grep -q "Done (" server.log && echo "server up" || { echo "server did not start"; tail -5 server.log; exit 1; } ;;
stop)
  pgrep -f 'Dfilm16=[1]' >/dev/null || { echo 'no server'; exit 0; }
  timeout 5 sh -c 'echo save-all > in.fifo'; sleep 3; timeout 5 sh -c 'echo stop > in.fifo'
  for i in $(seq 1 40); do pgrep -f "Dfilm16=[1]" >/dev/null || break; sleep 1; done
  [ -f $F/work/server.pgid ] && kill -- -$(cat $F/work/server.pgid) 2>/dev/null; rm -f $F/work/server.pgid; echo "server stopped" ;;
cmd) shift; for c in "$@"; do echo "$c" > in.fifo; sleep 0.3; done ;;
esac
