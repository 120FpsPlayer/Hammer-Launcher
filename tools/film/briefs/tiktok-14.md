# TikTok #14 – „ZMIEŃ NIEBO” (Hammer Client: the module „Niebo” – 24 skies – and „Efekty na niebie”)

Read `tiktok-14-15-common.md` first – everything there holds. Your folder: `<SCRATCH>/film14`, display `:95`, port
25605, instance `<SCRATCH>/live/mc-1.21.11`. **Published:** all of this is in Hammer Client 2.8.0, which came with
launcher 1.0.8 (12 December) – the owner can post the film right away.

## The idea
In Hammer Client you swap the whole sky of Minecraft: a galaxy, an aurora, a black hole with a spinning disc, a
blood moon … 24 skies, picked in the game. Make it look **breathtaking**: wide shots of beautiful terrain under each
sky, the sky switching on the beat while the camera keeps moving – the same camera move recorded once per sky, so a
hard cut changes only the sky (that is the hook and the drop).

## The facts – check each in the code before it goes on screen
- Code: `hammer-client/common/src/main/java/pl/hammershop/client/core/Skies.java` (the skies, `IDS`, `FREE = 6`,
  `effects(...)`), `module/feature/World.java` (the modules of the tab „Świat”: `sky`, `skyfx`, `clouds`, `fog`,
  `weather` …), `versions/src/main/.../fabric` (the sky renderer and mixins), texts in
  `common/src/main/resources/assets/hammerclient/lang/pl_pl.json` (`hammerclient.option.sky_*`,
  `hammerclient.module.sky*`, `hammerclient.module.skyfx*`).
- **24 skies**, the first six for everyone, the rest with **Hammer+** (the module's own note: „6 nieb dla każdego,
  reszta z Hammer+”). Names in the game: free – Błękit, Zachód słońca, Gwiaździsta noc, Galaktyka, Zorza polarna,
  Piekielny ogień; Hammer+ – Kosmos, Czarna dziura, Zaćmienie, Retro, Mgławica, Krwawy księżyc, Złota godzina, Świt,
  Pastele, Lodowe, Burza, Toksyczne, Głębia oceanu, Obca planeta, Tęcza, Wiśniowe, Ametyst, Neon. Use the exact names;
  every Hammer+ sky on screen carries a „👑 HAMMER+” chip, the free ones may say „ZA DARMO”.
- „Widzisz je tylko Ty” (the sky is drawn only in your game – the module's description says so). Do not claim other
  players see your sky.
- **Where it is set: in the game**, the Hammer Client panel (Right Shift) → tab **„Świat”** → „Niebo”. Not in the
  launcher – never show or say „w launcherze wybierasz niebo” (the launcher's sky card was removed on purpose).
- „Efekty na niebie” (module `skyfx`): „Spadające gwiazdy nocą, tęcza po deszczu i zorza polarna – nad zwykłym
  niebem i nad każdym niebem Hammer”; its note: „Deszcz meteorów i zorza z Hammer+. Tęcza pojawia się, gdy przestanie
  padać.” So: shooting stars and the rainbow are free, the meteor shower and the aurora effect are Hammer+ – check the
  `premiumFrom` lines in `World.java` and label accordingly.
- The same tab also has Chmury, Mgła, Własna pogoda, Pora dnia – one short beat at most („+ chmury, mgła, pogoda…”),
  this film is about the sky.
- Works on every game version the launcher's Hammer Client supports; say no version numbers. The module's note also
  says „Shadery Iris mają własne niebo” – do not show or promise skies together with shaders.

## Footage
- Start from `<SCRATCH>/live/swiat.sh`, `swiatcfg.py`, `fxw.sh`, `fxwcfg.py` (how a sky and the sky effects are set in
  `config/hammerclient.json`: module `sky` with the value `sky`, module `skyfx` with `skyfx_meteors`, `skyfx_rainbow`,
  `skyfx_aurora`) and from film #11's filming scripts. `sky.sh` / `skypick.py` are older (they wrote the sky into the
  launcher's file – that way is gone); the sky is now read from the mod's own config when the game starts – check in
  `Config.java` whether a running game reads `hammerclient.json` again; if not, a sky is changed in the game through
  the real panel (xdotool: Right Shift, tab „Świat”, Niebo) or by one game start per sky. Hammer+ skies need Hammer+
  reported active (`run-plus.js`).
- The sky animates on the clock passed as `seconds` (stars twinkle, the black hole's disc spins, meteors fly) – find
  out in the renderer whether that is the real clock or the game's ticks and choose `/tick rate` or the slowed clock so
  both the camera move and the sky's own motion are smooth.
- Earlier stills (what the skies look like in the game): `<SCRATCH>/live/out-sky/*.png`, `<SCRATCH>/live/out-swiat/*.png`.
- Shots worth having: a slow camera move (a pan up from the horizon or a glide over water / mountains) repeated under
  8–12 of the best-looking skies with identical framing; a night shot with shooting stars; the rainbow after rain; the
  real panel with the tab „Świat” and the sky list being picked (the sky changing behind it, if the panel shows the
  world behind). A player standing on a cliff seen from behind (third person) under the black hole makes a strong
  cover – check that the name tag and HUD are out of the picture.
- Pick places where the sky fills most of a 9:16 frame: a low horizon, water for reflections of colour is a plus (the
  game's water only tints, do not promise reflections), mountains or a village silhouette at the bottom third.

## Shape (≈20–24 s) – a suggestion, make it better
- **Cover = frame 0:** the black hole (or the galaxy) over a dark landscape, headline „ZMIEŃ NIEBO” (2 words, huge) and
  a small line „24 NIEBA W MINECRAFCIE”. From frame 1 it moves.
- Hook (0–2 s): the normal blue sky „ZWYKŁE NIEBO?” → the hit → the black hole; then the sky switches on every beat.
- The montage: one sky per beat or half-bar with its exact name big; free ones first („6 ZA DARMO”), then the Hammer+
  ones with the chip; a slower bar for the showpieces (Czarna dziura, Galaktyka, Zorza polarna, Krwawy księżyc).
- „EFEKTY NA NIEBIE”: shooting stars, the rainbow after rain, the aurora (labelled as the code says).
- „WYBIERASZ W GRZE” – the real panel, tab „Świat” (key cap „PRAWY SHIFT”).
- „WIDZISZ JE TYLKO TY” (one short line), then the big hit and the end card: „ZMIEŃ NIEBO / HAMMER CLIENT W HAMMER
  LAUNCHERZE / hammerclient.com / POBIERZ ZA DARMO”; the last half second winds back into frame 0 (a loop).

## Look and sound – different from the other films
- Palette: **deep space** – near-black indigo with star white and a warm accretion gold; the accent colour of the type
  follows the sky that is on screen (each sky name in that sky's own colours). Thin orbit lines, tiny star glints,
  a slow parallax of dust; no parchment, no neon grid, no comic halftone (that is #15's).
- Music: **melodic techno / synthwave at about 124–128 BPM**: a rolling arpeggiated analog bass, wide shimmering
  pads, a gated-reverb snare, a plucked lead; a riser and a short silence before each big sky; a deep sub hit and a
  reversed cymbal on the black hole; glassy „twinkle” ticks on the sky switches. Not drum & bass, phonk, hardstyle,
  jersey club, bass house, trap, future bass, breakbeat or garage – those are taken (#4–#13).
- Your cover is dark space with a black hole / galaxy – different from #15's bright comic cover.
