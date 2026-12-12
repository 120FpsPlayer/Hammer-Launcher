#!/bin/bash
# The world of TikTok #11: a normal generated world on the Mojang server (seed $1), kept running until
# work/server11/stop appears (commands go through work/server11/in.fifo). Run it under the shared lock:
#   flock <scratch>/mc.lock ./gen11.sh <seed>
set -u
F="$(cd "$(dirname "$0")" && pwd)"
SV=$F/work/server11; SEED=${1:-11122026}
cd $SV; rm -f stop ready
printf 'online-mode=false\nlevel-type=minecraft\\:normal\nlevel-seed=%s\ngenerate-structures=true\ndifficulty=peaceful\nspawn-protection=0\nview-distance=6\nsimulation-distance=4\nmax-tick-time=-1\nmotd=film11\nlevel-name=world\nserver-port=25602\nspawn-monsters=false\nsync-chunk-writes=false\n' "$SEED" > server.properties
echo eula=true > eula.txt
[ -p in.fifo ] || mkfifo in.fifo
sh -c "tail -f $SV/in.fifo | /usr/lib/jvm/java-21-openjdk-amd64/bin/java -Dfilm11=1 -Xmx3G -jar server.jar nogui" > server.log 2>&1 &
for i in $(seq 1 200); do grep -q "Done (" server.log 2>/dev/null && break; sleep 2; done
touch ready
for i in $(seq 1 900); do [ -e stop ] && break; sleep 2; done
echo save-all flush > in.fifo; sleep 4; echo stop > in.fifo
for i in $(seq 1 60); do pgrep -f "Dfilm11=1" >/dev/null || break; sleep 1; done
pkill -f "tail -f $SV/in.fifo"; pkill -9 -f "Dfilm11=1" 2>/dev/null
rm -f ready
echo stopped
