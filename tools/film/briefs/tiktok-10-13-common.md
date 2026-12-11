# TikToks #10–#13 – what all four share (read this first, then your own brief)

## Who and why
The owner of Hammer Launcher (Polish, writes fast; judges by what he sees) asked on **Friday 11 December 2026**, late
evening: „okej teraz przez noc pracuj i zrob mi z 4 tiktoki abym mogl stawiac na bierzaco, i zeby byle 4 rozne i kazda
ze swoja okladka!” – four TikToks made overnight, **each different**, **each with its own cover**, to post one by one
over the next days. Four films are made **at the same time** by four agents on one machine; you make one of them.
The quality bar is the trailers made before: #4 „HAMMER DROP”, #5 „WŁĄCZ HAMMER CLIENT”, #6 „+1 DZIEŃ ZA ZNAJOMEGO”,
#8 giveaway, #9 „TWÓJ SERWER. WSZĘDZIE.” A screen recording with captions and no music is **not** good enough.

## Read first
- `/home/user/ironfront/CLAUDE.md` – the section **„Videos – the quality the owner expects”** is binding (format,
  feel, honesty, safe area, sound, checks). Also its rules: no tokens, keys, e-mail addresses, personal data, model
  names or tool names anywhere in the picture, sound, file names or metadata.
- `tools/film/README.md` (every film's section – how footage is recorded, what is real / drawn, render and mix) and
  the briefs `tiktok-5.md` (game footage on a slow clock), `tiktok-8.md`, `tiktok-9.md` (newest helpers).
- Your own brief: `tiktok-10.md`, `tiktok-11.md`, `tiktok-12.md` or `tiktok-13.md`.

## Your folder – and what you must not touch
- Work in **your own copy of the pipeline**: `cp -r /home/user/ironfront/tools/film <SCRATCH>/film<N>` where
  `<SCRATCH>` = `/tmp/claude-0/-home-user-ironfront/74a3d6d2-4947-5fca-a8ba-2e680893065b/scratchpad` (the copy carries
  `node_modules`; `work/` and `takes/` start almost empty). New files only: `render/film<N>.js`, `render/film<N>.html`,
  `audio<N>.py`, `rec-*<N>.js`, `mc<N>-*.py` …; `render.js` gets a `--film=<N>` entry. Keep #4–#9's files as they are.
  Copy helpers from `render/film9.js` / `film8.js` (stickers, windows, finishing, end card, hit glow …) instead of
  starting from scratch, but **your film must look and sound different from #4–#9 and from the other three**
  (palette, music genre, hook idea – see your brief).
- The repo checkout `/home/user/ironfront` is **read-only** for you (PUBLIC on GitHub): never change, commit or push
  anything there. Copies of `hammer-launcher`, `hammershop-bot`, `hammer-client` go into your `work/src<N>/` when a
  recording needs them (symlink the repo's `node_modules` or `npm ci` in the copy).
- Never upload anything anywhere (no TikTok, no Hammer AI): the main session reviews your film and uploads the draft.

## One machine, four films – share it fairly
4 cores, 15 GB RAM, no GPU, about **19 GB of free disk for all four**. Rules:
- **Disk:** at the end your folder holds at most **3 GB** – delete raw grabs, intermediate frames and test renders you
  no longer need (keep the final mp4, cover, review sheets, scripts, and the converted clips you used). Watch `df -h`.
- **CPU:** run every render, ffmpeg and audio job under `nice -n 15` (game recordings run at normal priority).
- **Only one Minecraft at a time across all films:** every game session – from starting the server / client to
  killing them – runs inside `flock <SCRATCH>/mc.lock <your script>` (it waits while another film is filming).
  Keep a session short (prepare everything before you take the lock; film; kill Java; release).
- X displays and ports: film10 → `:91` / port 25601, film11 → `:92` / 25602, film12 → `:93` / 25603, film13 → `:94` /
  25604 (also for a Playwright or Xvfb you start). Never kill another film's processes (`pkill -f` only with your
  own display or folder in the pattern).
- Playwright + Chromium are preinstalled (`require('playwright')`) – never install them. ffmpeg, python3 (numpy,
  scipy, Pillow, pyloudnorm), node 22, faketime, xdotool, ImageMagick, Noto Color Emoji are there.

## Minecraft + Hammer Client footage (films #10, #11, maybe #13)
- A working base exists in `<SCRATCH>/live/` (live tests of Hammer Client 2.7.1 done today): `run.js` (installs /
  starts Minecraft with Hammer Client through the launcher's own services; `MC_VERSION=<v> node run.js prepare`, then
  `… start --server=… --width= --height=`), `run-plus.js` (the same, with Hammer+ reported active and the cosmetics
  from the env: `TRAIL=sparkle|flame|hearts|snow|rainbow`, `PET=…`), prepared instances `mc-1.21.1`, `mc-1.21.8`,
  `mc-1.21.11`, `mc-26.2`, `mc-26.3`, `mc-26.4` and server folders `server-<v>/server.jar`; `fx2.sh` is a complete
  example (server + client + commands through a fifo + `xdotool` keys + screenshots; 26.x needs the env it sets:
  `LIBGL_ALWAYS_SOFTWARE=1 VK_ICD_FILENAMES=/opt/lavapipe/lvp_icd.json` and `--jvm="-Drenderpearl.vulkan.allowcpudevice=true"`).
  `CLIENT_DIR=/home/user/ironfront/hammer-client/build/dist` holds the Hammer Client **2.7.1** jars for every version.
  **Copy** the scripts you need into your folder and change the copies; the instances in `live/` may be used (only
  under the lock – rewrite their `options.txt` / `config/hammerclient.json` for your session, as fx2.sh does).
- The machine renders in software – slow. For smooth 60 fps use the **slow clock** of #5 (README „How a module shot
  is recorded”: faketime `x0.04` on the whole game, grabs averaged five into one) or `/tick rate` as #4 did; a world
  in **singleplayer** runs its server inside the slowed process. Never show FPS numbers (they would be lies here).
- Use a real generated world with nice terrain (not the flat test world): pick a seed / biome that looks good.
- No HUD clutter: no FPS, RAM, ping, coordinates of the machine; nothing personal (the account name in the game is a
  placeholder nick – check what Tab, chat and the F3 screen would show and keep them out of the picture).

## The launcher / website footage
As #6–#9: the launcher's own renderer with the mock backend (`rec-launcher9.js` is the newest recorder: virtual
clock, paused between frames, 2× scale), the website from a copy of the bot (`rec-site9.js`). Crop below the title
bar (a developer's handle) and right of the sidebar (account, launcher version); blur game versions; no third-party
server names or addresses (the mock has some – replace them in your copy), no real people's nicks (use clearly made-up
ones), no real modpack names or logos.

## The cover – this time it is frame 0 of the film
TikTok can only take a **frame of the video** as the cover (the draft says which: `coverMs`). So:
- **Frame 0 of your film is its cover**, designed as one: a big, short Polish headline (2–5 words) and a strong
  picture, readable as a small tile in the profile grid (TikTok crops the grid tile to 3:4 around the centre – keep the
  headline inside x 100–980, y 480–1440) and in the phone layout (the safe area). From frame 1 on the hook moves – the
  cover must not look like a frozen frame inside the film: the hook starts **from** the cover's composition (the
  headline punches, breaks, flies, the camera pushes in …), so nothing jumps.
- `node render.js --film=<N> --cover` must give exactly frame 0 (or render frame 0 and copy it): `out/cover<N>.jpg`
  (1080×1920, JPG q≈92). Check it with `cover-check.py` (grid + phone sheet) and look at it yourself.
- Each of the four covers must be clearly different from the other three (colour, picture, headline).

## Format and checks (CLAUDE.md „Videos”)
1080×1920, 60 fps, **18–26 s**, H.264 + AAC, `+faststart` (`build.sh`; `CRF=19` if it would pass 40 MB); sound
designed in code, our own music on a fixed BPM grid matching the cuts, about −14 LUFS, true peak below −1 dBTP after
AAC (`audio-check.py`); big Polish text with correct diacritics, teen-gamer tone, readable with the sound off; text in
the safe area (x 130–950, y 230–1230; below y 780 nothing wider than x 130–810) – check with `phone-sheet.py`; an end
card with `hammerclient.com`. **Honest**: only what the code really does (verify every claim in the code and say it
plainly), no FPS numbers, no fake counts / reviews / prices, no real people, Hammer+ things labelled „Hammer+”.
Before you report: contact sheets (`review.sh`), the phone overlay, the audio check, the cover check, and **watch the
frames yourself** – fix what is off (cut on the beat, no empty or broken frames, no unreadable text, no stray UI).

## Deliver – in `<SCRATCH>/film<N>/out/`
- `hammer-launcher-tiktok-<N>.mp4`, `cover<N>.jpg`, `telefon<N>.jpg` (phone sheet of 6–8 key frames), the review
  sheets, `caption<N>.txt` – the TikTok description in Polish: a hook in the first line, `hammerclient.com`, 3–6
  hashtags (#minecraft #hammerlauncher …), no false claims.
- `README-<N>.md` – a section for the repo's `tools/film/README.md` in the style of the others (files, how the footage
  was recorded, what is real and what is drawn, render and mix commands, the grid constants).
- Your final answer (short, English): what the film shows beat by beat, its length, the paths above, `coverMs: 0`,
  the caption, what the main session must check, and anything that is **not** published yet (see your brief).
Aim to be done in about five hours; when a piece of footage will not work, choose another honest way and say so.
