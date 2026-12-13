#!/bin/bash
# Pre-generates an area of film 14's world (force-loaded in blocks of 16×16 chunks, saved, released).
#   flock -o <SCRATCH>/mc.lock ./gen14.sh <x0> <z0> <x1> <z1>
set -u
F="$(cd "$(dirname "$0")" && pwd)"; cd $F
X0=$1; Z0=$2; X1=$3; Z1=$4
./server14.sh start 6 || exit 1
L=work/server14/server.log
cmd() { echo "$1" > work/server14/in.fifo; }
cmd "gamerule advance_time false"; cmd "gamerule advance_weather false"; cmd "gamerule spawn_mobs false"
CX0=$((X0 >> 4)); CZ0=$((Z0 >> 4)); CX1=$((X1 >> 4)); CZ1=$((Z1 >> 4))
t0=$(date +%s)
for ((cz = CZ0; cz <= CZ1; cz += 16)); do
  for ((cx = CX0; cx <= CX1; cx += 16)); do
    ex=$((cx + 15 < CX1 ? cx + 15 : CX1)); ez=$((cz + 15 < CZ1 ? cz + 15 : CZ1))
    cmd "forceload add $((cx * 16)) $((cz * 16)) $((ex * 16)) $((ez * 16))"
    # wait for this block: its far corner reports loaded
    for i in $(seq 1 120); do
      n0=$(grep -c "LOADED-OK" $L); cmd "execute if loaded $((ex * 16)) 0 $((ez * 16)) run say LOADED-OK"; sleep 1
      n1=$(grep -c "LOADED-OK" $L); [ $n1 -gt $n0 ] && break
    done
    cmd "forceload remove all"
  done
  echo "row $cz done $(( $(date +%s) - t0 )) s"
done
cmd "save-all flush"; sleep 6
./server14.sh stop
echo "generated in $(( $(date +%s) - t0 )) s"
