#!/bin/bash
# Scouting a seed without a client: starts the server, asks where the biomes are, stops.  flock -o <lock> ./loc14.sh
F="$(cd "$(dirname "$0")" && pwd)"; cd $F
./server14.sh start 6 || exit 1
for b in jagged_peaks frozen_peaks stony_peaks snowy_slopes meadow cherry_grove grove windswept_hills ice_spikes frozen_ocean badlands lukewarm_ocean deep_ocean warm_ocean snowy_taiga mushroom_fields; do
  ./server14.sh cmd "execute positioned 0 100 0 run locate biome minecraft:$b"; sleep 1.5
done
sleep 3
grep -E "The nearest|Could not" work/server14/server.log
./server14.sh stop
