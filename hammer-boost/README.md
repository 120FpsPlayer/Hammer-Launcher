# Hammer Boost

A Windows app for more FPS and a steadier ping in every game (Fortnite, CS2, VALORANT…): it looks at the computer, switches on the settings of Windows that
really help *this* computer, runs games with full power and takes everything back. Part of Hammer Client, an app of its own (Electron, no dependencies at
run time). All rights reserved – see `LICENSE.md` in the root.

## What it does
| Page | |
| --- | --- |
| Wejście | before anything else: three free days, 1 month, a monthly subscription, 1 year, or a code; the same page when the time is over – with a button that takes every change back |
| Start | laid out like „Graj” in the launcher: the waves behind it (they race while BOOST works or a game starts), the computer and what holds it back (60 Hz on a 165 Hz screen, XMP off, the cable in the wrong socket…), the dock with the game, how much is done and BOOST / GRAJ |
| Gry | games of Steam, Epic, Riot, Battle.net, Ubisoft, Xbox, Roblox, Hammer Launcher and any .exe; ping to their servers, graphics presets (Fortnite), tips |
| Tweaki | every setting with a switch, an honest word on how much it gives, and exactly what it writes; „Tego nie ruszamy” = the myths |
| Ping | one server live, „Gdzie jest lag?” (router → provider → internet → server), ping while the line is full, DNS (what stood there before comes back, also a Pi-hole) |
| Porządki | what starts with Windows, what runs now (and is closed when a game starts), files nobody needs |
| Test FPS | real frames before and after (Intel's PresentMon), what limits the game – card or processor |
| Cofnij | every change one by one or all at once |

## Rules
- **Honest**: `gain` in `src/main/tweaks.js` says what a tweak really gives. No invented points, no „+200 FPS”, no RAM cleaners.
- **Safe**: only settings of Windows; nothing in a game's memory or files except Fortnite's own settings file (with a copy). Defender, updates, the firewall and memory
  protection are never switched off. The app runs without administrator rights; what needs them goes through one question of Windows (`elevated.js`).
- **Everything goes back**: before a change the old value is in `journal.json` (also „there was none”); a value somebody changed later is left alone. Each network card has its own entry, a question Windows did not answer is never taken for „there was none”, and what the elevated helper
  changed while the app was being closed is found at the next start (`elevate.leftovers`). Taking back works **without access too** (`OPEN_ALWAYS` in `app.js`).
- **Light**: while a game runs, and after 20 seconds behind another window, nothing is drawn; the list of programs is not read then either.

## Where is what
- `src/main/access.js` – who may use the app: no account, the computer is a SHA-256 of Windows' own id; asks `/api/boost/*` of the website (`hammershop-bot/src/web/boost.js` = the rules, `boostpay.js` = requests and Stripe, `boostadmin.js` = /admin → „Hammer+ i płatności” → „Hammer Boost”). The answer is sealed by
  Windows (DPAPI) and counts 14 days without the internet; a website that is not there (or does not know the app yet) → the free days start here and are told later. The repository is public, so somebody who can program can get round it – do not build anything heavier without being asked.
- `src/main/app.js` – all parts together without Electron; `api` = all the window may ask for. `main.js` – the window, the tray, `hb://`.
- `tweaks.js` (the list) → `ops.js` (how each kind is read, done, taken back) → `engine.js` (journal) → `elevated.js` (the second copy with rights).
- `facts.js` – the computer and the judge · `src/ps/*.ps1` – what only PowerShell knows · `games.js`, `session.js`, `powerplan.js`, `net.js`, `clean.js`, `startup.js`, `fpstest.js`, `gameconfig.js`.
- `src/catalog/catalog.json` – games, servers, tips, myths: **data, not code**, written by `node scripts/gen-catalog.js`. Later the website sends the same file, edited in /admin
  (`catalog.js` `merge` takes only what has the right shape; it can never bring a new change of Windows; `hiddenTweaks` hides one). The app would keep it as `boost/catalog.json`.
- `src/renderer` – the window. **It wears Hammer Launcher's glass** (the owner, 31 December: „przyciski i wygląd HUD i GUI takie same … szklany jak w launcherze, tylko bez minecraftowego stylu”): `styles.css` takes the
  tokens, panels, buttons, switches, the rail and the dock from the launcher's `glass.css` / `layout.css`, the letters (Montserrat), the icons, the hammer in the title bar and the app's own icon are the very same files too. A change of the glass there belongs here as well.
  `js/stage.js` – the background: **waves of silk and glass that flow all the time**, worked out by the graphics card (WebGL 2, no pictures). `MOODS` holds one row of numbers per page – slope, swing, twist, width, speed, colours –
  and the same waves glide from one row to the next; BOOST makes them race. About 30 pictures a second when calm, up to 60 while something happens, fewer points on a card that does not keep up, one still picture without movement or a real
  graphics card, a plain warm evening without WebGL. **No objects in it** (the owner, 31 December, of a rocket and a gamepad modelled in Blender: „nie że rakieta czy jakiś pad … tylko takie dopasowane ruchome fajne tło”).
  `node scripts/film.js film.mp4` shows how it moves, on any computer.

## Working on it
```
npm install
npm test                 # everything but Windows itself; the window in Chromium with a made-up computer (scripts/fake.js)
npm run preview          # pictures of every page → preview/
```
`.github/workflows/hammer-boost.yml` does the rest on a real Windows: `scripts/check-windows.js` switches every tweak on and off and looks into the registry, starts a „game”,
measures ping and frames; `scripts/check-player.js` asks the same from an account without administrator rights; `scripts/check-app.js` installs the finished installer, starts the free days, presses BOOST, takes everything back and uninstalls it. The installer is the artifact **Hammer-Boost-Windows**.

Credits: icons Font Awesome Free (CC BY 4.0), letters Montserrat (OFL), PresentMon (Intel, MIT).
