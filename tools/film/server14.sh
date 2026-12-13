#!/bin/bash
# The world server of TikTok #14 (Mojang's 1.21.11 server, port 25605, offline mode, seed in work/server14/seed.txt).
# Always run inside the shared lock (it is a Minecraft process). Commands go through work/server14/in.fifo.
#   ./server14.sh start [view-distance]     ./server14.sh stop      ./server14.sh cmd "time set 6000"
F="$(cd "$(dirname "$0")" && pwd)"; SV=$F/work/server14; cd $SV
case "$1" in
start)
  SEED=$(cat seed.txt 2>/dev/null || echo 14122026); VD=${2:-12}
  printf 'online-mode=false\nlevel-seed=%s\ngenerate-structures=true\ndifficulty=peaceful\nspawn-protection=0\nview-distance=%s\nsimulation-distance=4\nmax-tick-time=-1\nmotd=film14\nlevel-name=world\nserver-port=25605\nspawn-monsters=false\nsync-chunk-writes=false\nallow-flight=true\nplayer-idle-timeout=0\nenforce-secure-profile=false\nbroadcast-console-to-ops=false\nnetwork-compression-threshold=-1\npause-when-empty-seconds=-1\ngamemode=creative\nforce-gamemode=false\n' "$SEED" "$VD" > server.properties
  echo eula=true > eula.txt
  [ -p in.fifo ] || mkfifo in.fifo
  : > server.log
  nohup sh -c "tail -f $SV/in.fifo | /usr/lib/jvm/java-21-openjdk-amd64/bin/java -Dfilm14=1 -Xmx3G -jar server.jar nogui" > server.log 2>&1 &
  for i in $(seq 1 200); do grep -q "Done (" server.log 2>/dev/null && break; sleep 2; done
  grep -q "Done (" server.log && echo "server up" || { echo "server did not start"; tail -5 server.log; exit 1; }
  ;;
stop)
  echo save-all flush > in.fifo; sleep 4; echo stop > in.fifo
  for i in $(seq 1 60); do pgrep -f "Dfilm14=1" >/dev/null || break; sleep 1; done
  pkill -f "tail -f $SV/in.fifo"; pkill -9 -f "Dfilm14=1" 2>/dev/null
  echo "server stopped"
  ;;
cmd)
  shift; for c in "$@"; do echo "$c" > in.fifo; sleep 0.3; done
  ;;
esac
