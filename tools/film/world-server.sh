#!/bin/bash
# Runs the Mojang server jar once to generate / scout the film world. Commands are written to work/server/in.fifo:
#   echo "locate structure minecraft:village_plains" > work/server/in.fifo ;  echo stop > work/server/in.fifo
F="$(cd "$(dirname "$0")" && pwd)"
cd "$F/work/server" || exit 1
[ -p in.fifo ] || mkfifo in.fifo
JAVA="$F/work/mc/runtime/java-runtime-delta/bin/java"
tail -f in.fifo | "$JAVA" -Xmx3G -jar server.jar nogui > server.log 2>&1
