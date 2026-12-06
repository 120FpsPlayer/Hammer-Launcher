#!/bin/bash
# Helpers to drive the running game on the virtual display with xdotool.  source mcx.sh
export DISPLAY="${DISPLAY:-:77}"
mc_win() { xdotool search --class "Minecraft" 2>/dev/null | tail -1; }
mc_focus() { local w; w=$(mc_win); [ -n "$w" ] && xdotool windowfocus "$w" 2>/dev/null; }
# mc_cmd "time set 1000"  – opens the chat with /, types the command, Enter
mc_cmd() { xdotool key --clearmodifiers slash; sleep "${MC_CHAT_WAIT:-0.6}"; xdotool type --delay 12 "$1"; sleep 0.15; xdotool key Return; sleep "${MC_CMD_WAIT:-0.5}"; }
mc_key() { xdotool key "$@"; }
mc_shot() { ffmpeg -v error -y -f x11grab -video_size "${MC_SIZE:-720x1280}" -i "$DISPLAY" -frames:v 1 "$1"; }
