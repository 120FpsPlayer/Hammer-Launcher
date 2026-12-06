#!/bin/bash
# Scouting by hand (normal clock): ./scout.sh name "cmd1" "cmd2" …  runs the commands, waits, saves work/probe/<name>.jpg (540×960)
F="$(cd "$(dirname "$0")" && pwd)"
source "$F/mcx.sh"
name="$1"; shift
for c in "$@"; do mc_cmd "$c"; done
sleep "${WAIT:-4}"
ffmpeg -v error -y -f x11grab -video_size 1080x1920 -i "$DISPLAY" -frames:v 1 -vf scale=540:960 -q:v 3 "$F/work/probe/$name.jpg"
