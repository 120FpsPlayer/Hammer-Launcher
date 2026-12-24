#!/bin/bash
# Once, before the first session of TikToks #16 / #17 (in a copy of this folder): the game, Mojang's server jar in live/server/,
# the packet list for the stand-in players and a throw-away certificate for the stand-in website (this machine only).
cd "$(dirname "$0")"; J=/usr/lib/jvm/java-21-openjdk-amd64/bin; mkdir -p work takes/raw takes/clips live/server live/reports mock16
MC_VERSION=1.21.11 node run16.js prepare && ./build_remote.sh && python3 gen_pack16.py
( cd live/reports && $J/java -DbundlerMainClass=net.minecraft.data.Main -jar ../server/server.jar --reports --output out > /dev/null && mv out/reports/packets.json . )
( cd mock16 && openssl req -x509 -newkey rsa:2048 -nodes -keyout key.pem -out cert.pem -days 365 -subj /CN=localhost -addext subjectAltName=DNS:localhost 2> /dev/null && rm -f trust.jks && $J/keytool -importcert -noprompt -alias mock -file cert.pem -keystore trust.jks -storepass changeit 2> /dev/null )
