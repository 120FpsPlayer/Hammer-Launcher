#!/bin/bash
cd "$(dirname "$0")"; unset JAVA_TOOL_OPTIONS _JAVA_OPTIONS; J=/usr/lib/jvm/java-21-openjdk-amd64/bin; I=live/mc-1.21.11; rm -rf remote16/out; mkdir -p remote16/out
$J/javac --release 21 -cp $I/instances/film/mods/hammer-client.jar:$(find $I/libraries -name 'fabric-loader*.jar' | head -1) -d remote16/out remote16/FilmRemote.java && cp remote16/fabric.mod.json remote16/out/ && $J/jar cf $I/instances/film/mods/film-remote.jar -C remote16/out . && echo "remote built"
