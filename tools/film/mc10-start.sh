#!/bin/bash
# Starts film 10's game: Xvfb on :91 (its own display), Minecraft 1.21.1 + Hammer Client 2.7.1 through the launcher's
# services (run10.js), singleplayer world „Survival z ziomkami”, and waits until the player is in the world.
# Must run inside the shared lock (one Minecraft at a time on this machine) – see film10-session.sh.
#   ./mc10-start.sh <width> <height> <clock or ""> <renderDistance> <guiScale> <config mode>
set -u
F="$(cd "$(dirname "$0")" && pwd)"
W=$1; H=$2; CLOCK=${3:-}; RD=${4:-10}; GS=${5:-3}; MODE=${6:-film}
I="$F/work/mc/instances/film"
export DISPLAY=:91 LIBGL_ALWAYS_SOFTWARE=1 XDG_RUNTIME_DIR=/tmp/claude-0/xdg
mkdir -p /tmp/claude-0/xdg
pkill -f "Xvfb :91" 2>/dev/null; sleep 1
nohup Xvfb :91 -screen 0 ${W}x${H}x24 -nolisten tcp > "$F/work/xvfb91.log" 2>&1 &
sleep 1.5
printf 'version:3955\nlang:pl_pl\nonboardAccessibility:false\nguiScale:%s\nrenderDistance:%s\nsimulationDistance:6\npauseOnLostFocus:false\nmaxFps:60\nnarrator:0\ntutorialStep:none\nskipMultiplayerWarning:true\njoinedFirstServer:true\nparticles:0\nfov:0.75\nmouseSensitivity:0.0\nbobView:false\nentityShadows:true\ngraphicsMode:1\nao:true\nbiomeBlendRadius:2\nchatScale:1.0\nchatWidth:1.0\nchatOpacity:1.0\nautoJump:false\nrealmsNotifications:false\nsoundCategory_master:0.0\nkey_key.hammerclient.chunks:key.keyboard.j\n' "$GS" "$RD" > "$I/options.txt"
python3 "$F/mc10-config.py" "$I" "$MODE"
rm -f "$F/work/mc/game.log"
cd "$F" && nohup node run10.js start "--world=Survival z ziomkami" --width=$W --height=$H ${CLOCK:+--clock=$CLOCK} > "$F/work/mc-start.log" 2>&1 &
for i in $(seq 1 400); do
  grep -qE "joined the game|dołączył do gry" "$F/work/mc/game.log" 2>/dev/null && break
  grep -qiE "crashed|Mixin apply.*failed|MixinTransformerError|InvalidInjectionException" "$F/work/mc/game.log" "$F/work/mc-start.log" 2>/dev/null && { echo CRASH; tail -20 "$F/work/mc/game.log"; exit 2; }
  sleep 3
done
grep -qE "joined the game|dołączył do gry" "$F/work/mc/game.log" || { echo "did not join"; tail -8 "$F/work/mc/game.log"; tail -5 "$F/work/mc-start.log"; exit 3; }
echo "JOINED $(date +%T)"
