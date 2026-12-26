#!/bin/bash
# The owner's own recordings (30 fps, his screen) → upright 60 fps clips of #21.   ./cut21.sh <folder with a.mp4 b.mp4 c.mp4>
#   Left out: the desktop, other people's nicks, the chat, the scoreboard, the FPS / ping corner, the death.
S="$1"; cd "$(dirname "$0")" || exit 1
F="606:1078:656:0"      # recordings without a HUD: the whole height
G="496:882:711:60"      # with a HUD: below the server's bar, above the hearts
cut() { mkdir -p "takes/clips/$1"; rm -f "takes/clips/$1"/*; ffmpeg -v error -y -ss "$3" -t "$4" -i "$S/$2.mp4" -threads 2 \
  -vf "crop=$5,minterpolate=fps=60:mi_mode=mci:mc_mode=aobmc:me_mode=bidir:vsbmc=1,scale=1080:1920:flags=lanczos,unsharp=5:5:0.6" -q:v 3 "takes/clips/$1/%04d.jpg"; echo "$1 $(ls "takes/clips/$1" | wc -l)"; }
wide() { mkdir -p "takes/clips/$1"; rm -f "takes/clips/$1"/*; ffmpeg -v error -y -ss "$3" -t "$4" -i "$S/$2.mp4" -vf "scale=1918:1078,drawbox=x=370:y=136:w=132:h=27:color=0x110d08:t=fill" -q:v 2 "takes/clips/$1/%04d.jpg"; echo "$1 $(ls "takes/clips/$1" | wc -l)"; }
(cut night21 b 1.6 3.6 $F; cut burn21 b 52.2 2.2 $F; cut viol21 c 68.9 3.2 $G) &
(cut rush21 c 2.4 5.0 $G; cut planet21 b 58.0 1.9 $F; cut forest21 a 0.2 2.2 $G) &
(cut run21 b 60.8 4.6 $F; cut run21c c 8.3 3.0 $G) &
(cut violb21 c 77.0 3.8 $G; wide panel21 b 26.0 4.6; wide panelc21 c 25.4 2.0) &
wait
