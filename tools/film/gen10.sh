#!/bin/bash
# Generates (part of) a film-world candidate with the Mojang server jar, port 25601 (film 10's port).
# Run it under the shared Minecraft lock:   flock <SCRATCH>/mc.lock ./gen10.sh <level> <seed> <x0> <z0> <x1> <z1>
# Every 16×16-chunk block of the area is force-loaded (fully generated), then saved; the server stops.
set -u
F="$(cd "$(dirname "$0")" && pwd)"
LEVEL=$1; SEED=$2; X0=$3; Z0=$4; X1=$5; Z1=$6
S="$F/work/server"; cd "$S" || exit 1
JAVA="$F/work/mc/runtime/java-runtime-delta/bin/java"
printf 'online-mode=false\nserver-port=25601\nlevel-name=%s\nlevel-seed=%s\ngenerate-structures=true\ndifficulty=peaceful\nspawn-protection=0\nview-distance=6\nsimulation-distance=4\nmotd=Film\nspawn-monsters=false\nmax-tick-time=-1\nenable-command-block=false\n' "$LEVEL" "$SEED" > server.properties
echo eula=true > eula.txt
rm -f in.fifo; mkfifo in.fifo
tail -f "$S/in.fifo" | "$JAVA" -Xmx3G -jar "$S/server.jar" nogui > server.log 2>&1 &
SPID=$!
cmd() { echo "$1" > in.fifo; }
for i in $(seq 1 200); do grep -q "Done (" server.log 2>/dev/null && break; sleep 2; done
grep -q "Done (" server.log || { echo "server did not start"; tail -5 server.log; exit 1; }
cmd "gamerule doDaylightCycle false"
# force-load in blocks of 16×16 chunks (the command's limit is 256 chunks)
CX0=$((X0 >> 4)); CZ0=$((Z0 >> 4)); CX1=$((X1 >> 4)); CZ1=$((Z1 >> 4))
for ((cz = CZ0; cz <= CZ1; cz += 16)); do
  for ((cx = CX0; cx <= CX1; cx += 16)); do
    ex=$((cx + 15 < CX1 ? cx + 15 : CX1)); ez=$((cz + 15 < CZ1 ? cz + 15 : CZ1))
    cmd "forceload add $((cx * 16)) $((cz * 16)) $((ex * 16)) $((ez * 16))"
    sleep 0.3
  done
done
# wait until the far corners and the middle report loaded
t0=$(date +%s)
for i in $(seq 1 400); do
  : > /dev/null
  n0=$(grep -c "LOADED-OK" server.log)
  for p in "$X0 $Z0" "$X1 $Z1" "$X0 $Z1" "$X1 $Z0" "$(((X0 + X1) / 2)) $(((Z0 + Z1) / 2))"; do
    set -- $p; cmd "execute if loaded $1 0 $2 run say LOADED-OK"
  done
  sleep 6
  n1=$(grep -c "LOADED-OK" server.log)
  [ $((n1 - n0)) -ge 5 ] && break
done
echo "generated in $(( $(date +%s) - t0 )) s"
cmd "save-all flush"; sleep 8
cmd "forceload remove all"; sleep 1
cmd "stop"
for i in $(seq 1 60); do pgrep -f "$S/server.jar" > /dev/null || break; sleep 1; done
pkill -f "tail -f $S/in.fifo" 2>/dev/null
echo "done $LEVEL"
