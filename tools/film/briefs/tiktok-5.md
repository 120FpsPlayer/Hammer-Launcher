# TikTok #5 – „HAMMER CLIENT”: the mod in the game, just as hard-hitting

## Who and why
Same owner, same launch: **Hammer Launcher** starts on **Sunday 6 December 2026** (today is 3 December). He loved
TikTok #4 („HAMMER DROP”) and asks for the next one: „taki sam dowalony jak wcześniej, tylko że o czymś innym” –
the same punch, a different subject. Format: **TikTok again** (vertical), with a cover.

Earlier TikToks: a calm premiere teaser, „POV: Minecraft laguje”, a cosmetics glow-up, and #4 – a general hype
trailer (hammer smashes the glass, launcher windows, 1 klik / więcej FPS / mody / peleryny, title, end card).
**#5 is about Hammer Client – the mod inside the game.** Nothing in the earlier videos showed it properly.

## Starting point
Your whole pipeline from #4 is still here: the scratch folder (`README.md`, `render/engine.js`,
`audio.py`, `rec-launcher.js`, `mc*.py/sh`, `takes/`, `work/mc` with Minecraft 1.21.1 + Fabric + Hammer Client, the
film world, the 3D voxel hammer). Reuse everything; keep #4's files intact (new `render/film5.js` or similar, new
arrangement in the audio script, new deliverable names). Everything in `briefs/tiktok-4.md` still holds unless this
file says otherwise: tech specs (1080×1920, 60 fps, H.264 High + AAC, about −14 LUFS, true peak ≤ −1 dBTP), TikTok
safe zones, privacy, honesty, repo read-only, no keys, self-review with contact sheets / phone sheet / cover check.

## What Hammer Client really has (55 modules – „50+ MODUŁÓW” is true)
Licznik FPS · CPS · Klawisze · Koordynaty · Kompas · Pancerz · Efekty · Ping · Zegar · Podgląd ekwipunku · Licznik
przedmiotów · Combo · Zasięg ciosu · Prędkość · Nasycenie · Adres serwera · TPS serwera · Pamięć RAM · Licznik dni ·
Poziom światła · Czas sesji · Stoper · Wykres FPS · Przedmiot w ręce · Doświadczenie · Powietrze · Siła ataku · Gracze
online · Godzina w świecie · Pogoda · Obrót · Kalkulator portalu · Chunk · Znaczek Hammer w Tab · Logo Hammer ·
Zabójstwa i śmierci · Waypointy · Czat · Ping w liczbach · Mniej zasłaniania · **Przybliżenie (zoom)** · **Swobodna
kamera (freelook)** · Przełączany sprint · Przełączane skradanie · Ostrzeżenie o wytrzymałości · **Własny celownik** ·
Cel · Licznik życia · Co to za blok · Ostrzeżenie o życiu · **Fullbright** · Pora dnia · Bezchmurne niebo · Bez
trzęsienia kamery · Stały FOV. Plus its own main menu, the module panel, the HUD editor (drag modules anywhere,
profiles) and the Waypoints screen. Read `hammer-client/` (copy in `work/src/`) for how each one looks and is switched on.

## The video (improve the concept where you see something stronger – keep it a trailer that hits)
**18–24 s.** Polish, teenage-gamer tone, correct diacritics, works with sound off.

1. **Hook, 0–1.5 s – vanilla → Hammer Client.** Plain Minecraft, no HUD, a dull beat… then the hammer slams (a big
   switch / the screen / the HUD itself) and Hammer Client switches on: modules **fly in from every side and snap
   into place** (Klawisze, CPS, Kompas, Pancerz, Koordynaty…), the custom crosshair appears, a cave goes from dark to
   Fullbright – one strong line, e.g. „TWÓJ MINECRAFT. TYLKO LEPSZY.” or better. It has to stop the scroll.
2. **Montage on the beat, ~1.5–14 s – one module per shot, all real footage of the game:**
   **ZOOM** (a real punch-in from a wide view onto something far away) · **SWOBODNA KAMERA** (sprinting forward while
   the camera swings around the player) · **WAYPOINTY** (markers with distance in the world) · **WŁASNY HUD** (the HUD
   editor: modules dragged around, live) · **55 MODUŁÓW** (the module panel scrolling, toggles flipping on the beat,
   a counter running up) · **FULLBRIGHT** (dark → bright) · **WŁASNY CELOWNIK** – pick what records well. Kinetic words
   slam in with each cut, transitions with weight (whip pans, zoom punches, hammer hits, RGB split, shake, sparks,
   speed lines). Mix the full-screen game with 3D-tilted floating frames where it adds depth. A build-up into a second,
   bigger hit.
3. **Title hit, ~14–16 s:** „HAMMER CLIENT” lands – with „w Hammer Launcher” under it (the mod comes with the free
   launcher; that is how people get it).
4. **End card, at least 4 s:** „START 6 GRUDNIA” big; „Dołącz do naszego Discorda 👉 link na naszej stronie w bio” with
   the Discord mark; „hammerclient.com”. Something keeps moving; the last half second loops back into the hook.
   (Optional touch: 6 December is Mikołajki in Poland – a small „na Mikołajki” or a gift wink is fine if it fits.)

**Music:** compose a new track in code, clearly different from #4's drum & bass – e.g. **Brazilian phonk / funk**
(~130 BPM, distorted 808, cowbell riff, hard claps) or hardstyle – your call, it must hit. All sounds yours.

## Rules specific to this one
- **Real game only** for every module shot – record what the mod really does in Minecraft 1.21.1 under Xvfb with
  your slow-motion tricks. Never draw a fake HUD over footage. Motion graphics (type, hammer, effects, frames) on top
  are fine. If one module cannot be filmed well, drop it rather than fake it.
- **No FPS numbers on screen** (software rendering + slow motion – any number would lie): keep Licznik FPS, Wykres FPS,
  Pamięć RAM, TPS and Ping modules off in every take. No version numbers, no usernames, no paths.
- **Hammer+:** do not switch it on in the game (don't write the Hammer+ flag into `hammerclient-launcher.json`).
  Show the free modules – they are the point. If a Hammer+ option is visible it stays locked, as it really is.
- The repo has moved on since #4 (mod 2.4.3 – only key handling and settings robustness changed); your 2.4.2 build in
  `work/mc` is fine to use.

## Deliverables (in the scratch folder)
- `hammer-launcher-tiktok-5.mp4`
- `hammer-launcher-tiktok-5-okladka.jpg` – same cover style the owner likes (full-bleed real game shot with the HUD,
  huge outlined Montserrat 900 headline in white + yellow, tilted orange sticker, hammer + name near the bottom of the
  3:4 crop) – e.g. „55 MODUŁÓW” / „HAMMER CLIENT”, sticker „ZA DARMO”
- `hammer-launcher-tiktok-5-telefon.jpg`, `hammer-launcher-tiktok-5-okladka-kontrola.jpg` (as in #4)
- the Polish post caption (mentions 6 grudnia and the Discord link in bio) + 6–8 hashtags
- update `README.md` with anything new (new takes, how a module shot is recorded)

Final message = the same kind of report as #4: concept in two lines, shot list with timings, what is real footage and
what is motion graphics, what did not work, file paths, caption and hashtags.
