# TikTok #4 – „HAMMER DROP”: a hype trailer that hits hard

## Who and why
The owner is launching **Hammer Launcher** (a free Minecraft launcher for Windows with its own Fabric
mod „Hammer Client”) on **6 December 2026**. Today is 2 December. He posts on TikTok. His words for this video:
„coś naprawdę dopalonego, nie żeby były same screeny, ale żeby było dowalone naprawdę… chcę, aby ten film naprawdę się
wybił… na końcu: dołącz do naszego Discorda przez naszą stronę w bio… i że start 6 grudnia… i okładka jak zwykle”.
His earlier three TikToks (a calm premiere teaser, a „POV: Minecraft laguje” meme, a cosmetics glow-up) were mostly
launcher screens inside a card with captions. This one must feel like a **game trailer**: real motion, impact, energy.

## Starting point – nothing is left from before
The container was replaced: every earlier recording, render script and music tool is gone. You build the pipeline
again, in `a scratch folder outside the repo` (all your files
go there; `…/film/work/` for temp). Repo: the checkout (PUBLIC on GitHub) – **read it, never change, commit or
push it**; copy a script to your folder if you need a modified version. Machine: 4 cores, 15 GB RAM, ~60 GB disk, no
GPU. Installed: ffmpeg (x11grab), Xvfb, node 22 + Playwright with Chromium (`require('playwright')`, never install
it), python3 (pip works – numpy/scipy/Pillow are fine), Java 21. apt and npm registries are reachable; Mojang, Fabric
and Modrinth download hosts are allowed. No other internet.

What the repo gives you:
- **Real launcher recordings**, ready to use: `hammershop-bot/web/public/assets/launcher/clips/` → `graj.mp4`,
  `optymalizacja.mp4`, `mody.mp4`, `skorka.mp4`, `motywy.mp4` (+ .webm). Check their size/quality first; if too small,
  record better ones:
- **The launcher UI in a browser with a fake bridge**: `hammer-launcher/scripts/preview.js` (run `npm ci` in
  `hammer-launcher` first; read the script – it serves `src/renderer` with mock data and takes screenshots; drive it
  with Playwright yourself to record interactions at 1920×1080 or larger, deviceScaleFactor 2 for sharp zooms).
  In the mock: the version says „v2.6.0” (the real one is 2.11.5 – hide or avoid it), the news item says the launcher
  already launched (hide/blur – it contradicts „start 6 grudnia”), and any CPU/GPU names must not be readable.
- **The real game**: `hammer-launcher/scripts/live-check.js` installs a real Fabric instance with Hammer Client and
  starts Minecraft under Xvfb with software OpenGL (see `.github/workflows/hammer-launcher.yml`, jobs „Test na żywo”
  and „Hammer Client w grze”: `LIBGL_ALWAYS_SOFTWARE=1`, `xvfb-run -a -s "-screen 0 1280x720x24"`, `MC_VERSION`,
  `HAMMER_CLIENT_ONLY=1`, `KEEP=1`; the mod is built with `./gradlew dist` in `hammer-client`, Java 21 for 1.21.x).
  Software rendering is slow – ideas that work: a small window (854×480) and low render distance; a world generated
  once with the Mojang server jar and copied into `saves/` + `--quickPlaySingleplayer`; `/tick rate 5` (the game runs
  4× slower, you record at the low real fps and speed the clip up 4× → smooth real-speed motion); xdotool (apt) for
  keys and mouse; `-Dhammerclient.benchmark=<s>` turns the camera slowly by itself in singleplayer
  (`hammer-client/common/…/core/Benchmark.java`). Hammer Client's own menu, HUD and mod panel are great footage.
- **Hammer+ cosmetics in game need a signed code. The signing key is not on this machine. Never create, replace or
  work around keys.** Show cosmetics through the launcher's 3D skin preview („Skórka” page in the preview build – the
  mock has Hammer+), `clips/skorka.mp4`, or the renders `kosm-*.webp` / `cape-*.png` in the assets folder.
- **Brand**: the voxel hammer logo (`hammershop-bot/web/public/assets/launcher/logo-mark-big.webp`, `logo-app.png`;
  `hammer-client/tools/gen_logo.py` holds the voxel model – build a real 3D hammer from it), colours `#0f0b08`
  (background), `#ff9a3c` (orange), warm yellow `#ffd23c`, white; font Montserrat 800/900
  (`hammershop-bot/web/public/assets/fonts/*.woff2`, `hammer-client/tools/fonts/*.ttf`).

## The video
**1080×1920, 60 fps, 16–22 s, H.264 High + AAC, about −14 LUFS (true peak ≤ −1 dBTP).** Polish, natural
teenage-gamer tone, correct diacritics. It must work with the sound off (text carries it) and hit harder with it on.

The concept (improve it where you see something stronger – but keep it a hard-hitting trailer):
1. **Hook, 0–1.3 s – stop the scroll.** A 3D voxel hammer swings down and **smashes the screen**: glass cracks
   radiate from the hit, shards fly, white flash, heavy screen shake, chromatic split, a deep impact + glass sound.
   Through the broken glass: real gameplay in motion. One short line slams in with the hit, e.g. „TWÓJ MINECRAFT.
   NA STERYDACH.” – or better.
2. **Montage on the beat, ~1.3–11 s.** A new shot every beat or two, never a static frame: real gameplay moving
   (sprinting, a fly-over, a camera turn at sunset, water, a village – what you can record), and the launcher shown
   as **live recordings inside a 3D-tilted floating window with a moving camera** (push-ins, parallax, a cursor that
   clicks, light sweeps, depth-of-field blur behind), never a flat full-screen screenshot. Full-width **kinetic
   words** slam in with each cut, one idea per shot: „WIĘCEJ FPS” · „1 KLIK” · „1000+ MODÓW” · „HAMMER CLIENT W
   GRZE” · „PELERYNY · SKRZYDŁA · AUREOLE” · „MOTYWY” · „ZA DARMO”. Transitions with weight: whip pans, hammer
   hits, zoom punches, speed ramps, RGB split and shake on the hits, embers and sparks, speed lines, motion blur.
   A short build-up (riser, snare roll, cuts getting faster) into a second, bigger hammer hit.
3. **Title hit, ~11–13 s.** The hammer strikes and the logo lands: „HAMMER LAUNCHER”.
4. **End card, at least 4 s, calm enough to read.** Big: „START 6 GRUDNIA”. Under it, clearly:
   „Dołącz do naszego Discorda 👉 link na naszej stronie w bio” (a Discord mark like the `i-discord` icon in
   `hammershop-bot/web/pages/layout.html`), then „hammerclient.com”. Keep something moving (embers, a slow hammer
   float, a light sweep). The last half second cuts back so the video loops into the hook.

**Honest.** No invented FPS numbers or measurements – „więcej FPS” as words only. „1000+ modów” means mods from
Modrinth (true). The launcher is free; cosmetics are Hammer+ (paid) – if cosmetics get a shot, the word „Hammer+”
is on it. Only features that exist: FPS boost / „Zoptymalizuj wszystko”, mods from Modrinth, Hammer Client menu,
HUD, zoom and 50+ modules, capes / wings / halo / hats, animated themes. No other brands, no copyrighted music or
sounds – **compose the track and every sound yourself in code** (make it hit: something like hard drum & bass or
hybrid trap at 150–175 BPM, a big sub, risers, impacts, whooshes, a glass shatter; different from a slow phonk or a
bouncy future bass). Every cut and hit lands on the grid.

**TikTok safe zones.** All text and everything that matters inside **x 130–950, y 230–1230**. Below y ≈ 1250 the
caption and buttons cover the picture; the right edge below y ≈ 780 has the icon column (keep text ≤ 680 px wide
there); the top 210 px has the search bar. Full-bleed footage and effects behind are welcome everywhere.

**Privacy.** No hardware names, usernames of this machine, file paths, e-mail addresses or tool/model names anywhere
in the picture or the metadata.

## The cover
`1080×1920` JPG (quality ≈ 92) that pops in a profile grid: TikTok's grid shows about the centre 3:4
(y 240–1680) – everything important inside it and inside x 90–990, readable at 360 px wide. Style of the earlier
covers the owner liked: full-bleed picture, a huge outlined Montserrat 900 headline (white + yellow, thick dark
outline, drop shadow), a tilted orange sticker, the hammer and „Hammer Launcher” near the bottom of the crop. For this
one: the 3D hammer smashing through cracked glass with gameplay behind, headline like „6 GRUDNIA” / „NADCHODZI”
(or stronger), sticker „ZA DARMO”.

## Deliverables (in the scratch folder)
- `hammer-launcher-tiktok-4.mp4`
- `hammer-launcher-tiktok-4-okladka.jpg`
- `hammer-launcher-tiktok-4-telefon.jpg` – a check sheet: six key moments, each with the TikTok interface drawn on
  top (search bar, right icon column, caption block) and 100 px cropped per side like a tall phone
- `hammer-launcher-tiktok-4-okladka-kontrola.jpg` – the cover's 3:4 crop at 360 px between two dummy tiles, plus
  the phone view
- a Polish post caption (mentions 6 grudnia and the Discord link in bio) + 6–8 hashtags

## Working rules
- Get one shot of each kind working early (hook, a gameplay shot, a tilted-window shot, the end card) before
  polishing. If real gameplay cannot be recorded after a serious try, say so plainly in the report and lean on the
  3D hammer, the launcher recordings in 3D windows and kinetic type – never fake gameplay with drawings.
- Watch your own output: contact sheets of the whole video (every ~0.25 s), the phone sheet, the cover check. Fix
  what is cramped, cut off, unreadable, off the beat or dull. Listen with numbers: loudness, true peak, no clipping.
- Keep sources tidy so another video can be made tomorrow: a renderer script, the audio script, a short
  `README-pipeline.md` (how to record the launcher, the game, render and mix), and keep the raw recordings in
  `…/film/takes/`.
- Final message = report: the concept in two lines, the shot list with timings, what is real footage and what is
  motion graphics, anything that did not work, file paths, the caption and hashtags.
