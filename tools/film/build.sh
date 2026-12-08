#!/bin/bash
# Frames + soundtrack → the finished film.   ./build.sh [name] [frames dir] [track.wav] [title]
#   defaults: hammer-launcher-tiktok-4, work/frames, work/audio/track.wav (TikTok #4)
#   TikTok #5: ./build.sh hammer-launcher-tiktok-5 work/frames5 work/audio/track5.wav "Hammer Client – start 6 grudnia"
#   1080×1920, 60 fps, H.264 High, AAC 256 kb/s. No tool names in the file: the encoder's note in the stream is
#   removed and the file is copied once more without tags (the first pass always writes an "encoder" tag).
F="$(cd "$(dirname "$0")" && pwd)"
NAME="${1:-hammer-launcher-tiktok-4}"
FRAMES="${2:-work/frames}"
TRACK="${3:-work/audio/track.wav}"
TITLE="${4:-Hammer Launcher – start 6 grudnia}"
TMP="$F/work/encode-tmp.mp4"
CRF="${CRF:-17}"   # CRF=19 ./build.sh … for a smaller file (TikTok #9: 51 → under 40 MB, no visible loss)
ffmpeg -v error -y -framerate 60 -i "$F/$FRAMES/f%05d.jpg" -i "$F/$TRACK" \
  -c:v libx264 -profile:v high -level 4.2 -preset slow -crf "$CRF" -maxrate 26M -bufsize 52M -pix_fmt yuv420p -g 60 -bf 2 \
  -color_primaries bt709 -color_trc bt709 -colorspace bt709 -color_range tv \
  -vf "scale=in_range=pc:out_range=tv:flags=bicubic,format=yuv420p" \
  -c:a aac -b:a 256k -ar 48000 -shortest -bsf:v filter_units=remove_types=6 -map_metadata -1 -fflags +bitexact -flags:v +bitexact -flags:a +bitexact "$TMP" || exit 1
ffmpeg -v error -y -i "$TMP" -c copy -map_metadata -1 -map_metadata:s:v -1 -map_metadata:s:a -1 -fflags +bitexact \
  -metadata title="$TITLE" -movflags +faststart "$F/$NAME.mp4" || exit 1
ffprobe -v error -show_entries format=duration,size,bit_rate:stream=codec_name,profile,width,height,r_frame_rate,sample_rate,channels:format_tags:stream_tags -of default=nw=1 "$F/$NAME.mp4"
