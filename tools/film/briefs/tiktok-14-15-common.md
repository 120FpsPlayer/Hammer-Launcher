# TikToks #14 and #15 – what both share (read this first, then your own brief)

## Who and why
The owner of Hammer Launcher (Polish, writes fast; judges by what he sees) asked on **Sunday 13 December 2026**:
„zrob mi 2 nowe tiktokyi, wyslij je tutaj i okladki tez, i opis obu tez” – two new TikToks, each with its own cover
and its own description. Two films are made **at the same time** by two agents on one machine; you make one of them.
The quality bar is the trailers made before (#4 „HAMMER DROP”, #5 „WŁĄCZ HAMMER CLIENT”, #10 „MAPA ŚWIATA POD M”,
#11 „SMUGA ZA TOBĄ”, #13 „ZNAJOMY WSZEDŁ DO GRY”). A screen recording with captions and no music is **not** good enough.

## Read first
- `/home/user/ironfront/CLAUDE.md` – the section **„Videos – the quality the owner expects”** is binding (format,
  feel, honesty, safe area, sound, checks). Also its rules: no tokens, keys, e-mail addresses, personal data, model
  names or tool names anywhere in the picture, sound, file names, comments or metadata.
- `/home/user/ironfront/tools/film/README.md` – every film's section, above all #5 (the slow clock), #10 and #11
  (the newest game footage: two ways of slow motion, the drivers, the lock) – and the briefs in
  `/home/user/ironfront/tools/film/briefs/` (`tiktok-10-13-common.md`, `tiktok-10.md`, `tiktok-11.md` show the level of
  detail of a finished plan).
- Your own brief: `tiktok-14.md` or `tiktok-15.md` (next to this file).

## Your folder – and what you must not touch
- `<SCRATCH>` = `/tmp/claude-0/-home-user-ironfront/74a3d6d2-4947-5fca-a8ba-2e680893065b/scratchpad`.
  Work in **your own copy of the pipeline**: `cp -r /home/user/ironfront/tools/film <SCRATCH>/film<N>` (the copy
  carries `node_modules`; `work/` and `takes/` start almost empty). New files only: `render/film<N>.js`,
  `render/film<N>.html`, `audio<N>.py`, `mc<N>*.py`, `takes<N>.py`, `rec-*<N>.js` …; `render.js` gets a `--film=<N>`
  entry. Keep the files of #4–#13 as they are. Copy helpers from the newest films (`render/film11.js`, `film13.js`,
  `film10.js`: stickers, type, windows, finishing, end card, hit glow, the Hammer+ chip …) instead of starting from
  scratch, but **your film must look and sound different from #4–#13 and from the other new film** (palette, music
  genre, hook idea – see your brief).
- The earlier films' work folders are there to look at (read-only for you): `<SCRATCH>/film10`, `film11`, `film12`,
  `film13` (their `takes/clips`, `out/`, scripts and logs show exactly what worked).
- The repo checkout `/home/user/ironfront` is **read-only** for you (PUBLIC on GitHub): never change, build, commit or
  push anything there. Copies of `hammer-launcher` / `hammer-client` go into your `work/src<N>/` when a recording needs
  them.
- Never upload anything anywhere (no TikTok, no Hammer AI, no other service): the main session reviews your film and
  hands it to the owner.

## One machine, two films – share it fairly
4 cores, 15 GB RAM, no GPU, about **19 GB of free disk for both**. Rules:
- **Disk:** at the end your folder holds at most **3 GB**; while filming never more than about 7 GB – convert each raw
  grab right after its take and delete the raw file (as `batch11.sh` does). Watch `df -h /`.
- **CPU:** run every render, ffmpeg and audio job under `nice -n 15` (game recordings run at normal priority).
- **Only one Minecraft at a time across both films:** every game session – from starting the server / client to
  killing them – runs inside `flock -o <SCRATCH>/mc.lock <your script>` (it waits while the other film is filming).
  Keep a session short: prepare everything before you take the lock; film; kill Java; release. Never hold the lock
  while you think, render or convert.
- X displays, ports and game instances (do not use the other film's): film14 → display `:95`, server port 25605,
  instance `<SCRATCH>/live/mc-1.21.11` (server jar `<SCRATCH>/live/server-1.21.11/server.jar`, Java 21);
  film15 → display `:96`, port 25606, instance `<SCRATCH>/live/mc-1.21.8` (`<SCRATCH>/live/server-1.21.8/server.jar`,
  Java 21). Never kill another film's processes: `pkill -f` only with your own display, port or folder in the pattern,
  or kill by pid.
- Playwright + Chromium are preinstalled (`require('playwright')`) – never install them. ffmpeg, python3 (numpy,
  scipy, Pillow, pyloudnorm), node 22, faketime, xdotool, ImageMagick, Noto Color Emoji are there. Run `render.js`
  with `DISPLAY` unset (with a dead `DISPLAY` Chromium cannot make a WebGL context).

## Minecraft + Hammer Client footage
- The working base is `<SCRATCH>/live/` (the live tests of this week): `run.js` (installs / starts Minecraft with
  Hammer Client through the launcher's own services; `MC_VERSION=<v> node run.js start --server=… --width= --height=`),
  `run-plus.js` (the same with Hammer+ reported active and the cosmetics from the env: `PET`, `HALO`, `WINGS`, `HAT`,
  `TRAIL`; `PLUS=0` = no Hammer+), the prepared instances `mc-<v>` (`instance-dir.txt` holds the game folder) and
  `server-<v>/server.jar`. Examples of complete sessions (server + client + commands through a fifo + `xdotool` keys +
  screenshots): `swiat.sh` + `swiatcfg.py` (the „Świat” tab: sky effects, clouds, fog …), `fxw.sh` + `fxwcfg.py`
  (weather, ambience, landing wave, a sky from the config), `emote.sh` + `mock/emotemock.py` (emotes: a fake website on
  https://localhost:8443 for the sign-in and the emote endpoints), `party*.sh`. Film #11's own versions are the best
  starting point for filming: `<SCRATCH>/film11/{mc11.py,takes11.py,session11.sh,batch11.sh,xvfb11.sh,cfg11.py,
  run11.js,run-plus11.js,mc-convert11.sh,world11.py,gen11.sh}` (also in the repo's `tools/film/`), and for the slowed
  clock `<SCRATCH>/film10/{mc10.py,mc10-start.sh,mc10-takes.py,run10.js,mc-convert10.sh}`. **Copy** what you need into
  your folder and change the copies (display, port, instance, paths).
- `CLIENT_DIR=/home/user/ironfront/hammer-client/build/dist` holds the Hammer Client **2.8.1** jars for every version
  (built on the branch; the published one is 2.8.0 in launcher 1.0.8 – what your film shows is the same in both).
  Do not rebuild the mod. No version numbers in the picture.
- The machine renders in software – slow. For smooth 60 fps use slow motion: `/tick rate 1` (film #11: the world, the
  player and every particle 20× slower, the screen grabbed at 15 fps, 5 grabs averaged into one 60 fps frame) – but it
  does **not** slow what the mod animates on the real clock – or the **slowed clock** of #5 / #10 (faketime `x0.04` on
  the whole game process: everything in sync). Find out first which clock your subject runs on (read the code, then a
  short test take) and pick the way that gives smooth, correct motion. Never show FPS numbers (they would be lies here).
- Use a real generated world with nice terrain (not the flat test world); film #10's and #11's worlds can be generated
  again from their seeds (`gen10.sh`, `gen11.sh`) or pick your own seed / biomes. Pre-generate the chunks you film.
- No HUD clutter: no FPS, RAM, ping, coordinates; nothing personal. The account name in the game is a placeholder nick
  (check what Tab, chat, the name tag and F3 would show and keep them out of the picture). No chat lines of commands in
  the takes (clear the chat or hide it: `chatVisibility` / F1 where the shot allows).

## The cover – frame 0 of the film
TikTok can only take a **frame of the video** as the cover (`coverMs`). So:
- **Frame 0 of your film is its cover**, designed as one: a big, short Polish headline (2–5 words) and a strong
  picture, readable as a small tile in the profile grid (TikTok crops the grid tile to 3:4 around the centre – keep the
  headline inside x 100–980, y 480–1440) and in the phone layout (the safe area). From frame 1 on the hook moves – the
  cover must not look like a frozen frame: the hook starts **from** the cover's composition, so nothing jumps.
- `node render.js --film=<N> --cover` must give exactly frame 0: `out/cover<N>.jpg` (1080×1920, JPG q≈92). Check it
  with `cover-check.py` (grid + phone sheet) and look at it yourself.
- The two new covers must be clearly different from each other and from #10–#13 (look at
  `<SCRATCH>/film1{0,1,2,3}/out/cover*.jpg`).

## Format and checks (CLAUDE.md „Videos”)
1080×1920, 60 fps, **18–26 s**, H.264 + AAC, `+faststart` (`build.sh`; raise CRF if the file would pass 40 MB); sound
designed in code, our own music on a fixed BPM grid matching the cuts (no samples of anyone's music), about −14 LUFS,
true peak below −1 dBTP after AAC (`audio-check.py`); big Polish text with correct diacritics (ą ć ę ł ń ó ś ź ż,
„…”, –), teen-gamer tone, readable with the sound off; text in the safe area (x 130–950, y 230–1230; below y 780
nothing wider than x 130–810) – check with `phone-sheet.py`; an end card with `hammerclient.com`. No pure white
full-screen flash. **Honest**: only what the code really does (verify every claim in the code and say it plainly), no
FPS numbers, no fake counts / reviews / prices, no real people or real nicks, no other games' or brands' names or
logos, Hammer+ things labelled „Hammer+”, free things may say „za darmo”.
Before you report: contact sheets (`review.sh`), the phone overlay, the audio check, the cover check, and **watch the
frames yourself** – fix what is off (cuts on the beat, no empty or broken frames, no unreadable text, no stray UI, no
stutter in the footage).

## Deliver – in `<SCRATCH>/film<N>/out/`
- `hammer-launcher-tiktok-<N>.mp4`, `cover<N>.jpg`, `telefon<N>.jpg` (phone sheet of 6–8 key frames), the review
  sheets, `caption<N>.txt` – the TikTok description in Polish: a hook in the first line, `hammerclient.com`, 3–6
  hashtags (#minecraft #hammerlauncher …), no false claims.
- `README-<N>.md` – a section for the repo's `tools/film/README.md` in the style of the others (files, how the footage
  was recorded, what is real and what is drawn, render and mix commands, the grid constants).
- `brief` files are already written; do not change them.
- Your final answer (short, English): what the film shows beat by beat, its length and size, the paths above,
  `coverMs: 0`, the caption, the loudness / true-peak numbers, what the main session should look at, and anything
  that is **not** published yet. Report honestly what did not work and what you chose instead.
Aim to be done in about four to five hours; when a piece of footage will not work, choose another honest way and say so.
