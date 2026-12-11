# TikTok #11 – „SMUGA ZA TOBĄ” (Hammer+: trails and the glint colour)

Read `tiktok-10-13-common.md` first – everything there holds. Your folder: `<SCRATCH>/film11`, display `:92`, port
25602. **Not published yet:** the clearly visible trails are in Hammer Client **2.7.1**, which comes with launcher
**1.0.6** (built, not yet published – the owner publishes it himself). Say so in your report: the owner posts this
film after 1.0.6 is out. Film with the 2.7.1 jars in `CLIENT_DIR`.

## The idea
Hammer+ players leave a **trail** behind their character – sparks, fire, hearts, snowflakes or a rainbow – and other
Hammer Client players see it too. Make it look **gorgeous**: third-person shots of a character running / sprinting /
jumping through beautiful places with each trail, at sunset or night so the particles glow.

## The facts – check each in the code before it goes on screen
- Trails: `hammer-client/common/src/main/java/pl/hammershop/client/core/Trails.java`, `Cosmetics.java`,
  `hammer-client/tools/gen_cosmetics.py` (TRAILS: ids `sparkle`, `flame`, `hearts`, `snow`, `rainbow`); the launcher's
  picker: „Smuga” on the **Skórka** page (`hammer-launcher/src/renderer/views/skin.js`, `cosmeticTrail`), names in the
  launcher (Iskierki, Ogień, Serduszka, Śnieżynki, Tęcza – check the exact words in skin.js / the cosmetics data). In
  2.7.1: specks along the whole step while walking, a soft glow at the feet when standing still (every 4 ticks).
  The Skórka page says to look in third person (**F5**).
- **Kolor połysku** (module „Kolor połysku”, Hammer+): enchanted items and armour shine in your colour instead of
  purple.
- Other players see the trails when they also play Hammer Client (the cosmetics go through the website / bot). Say
  „inni gracze Hammer Client też ją widzą” – nothing more (no player counts).
- **Hammer+** is paid / a code (check the website's Hammer+ page for how it is described); label every cosmetic shot
  „Hammer+”. No prices unless taken from the website text exactly as it is now – better none.
- Footage: `<SCRATCH>/live/run-plus.js` starts the game with Hammer+ reported active and `TRAIL=<id>` (see `fx2.sh`:
  third person, Auto chodzenie with Y keeps walking). Use a real generated world (cherry grove, snowy slopes,
  desert / badlands at sunset, the Nether for Ogień …), **slow clock** for smooth motion, camera behind / beside the
  player, no HUD. The trail picker in the launcher: record the Skórka page with the mock (`rec-launcher9.js` style,
  Hammer+ on, clicking through the five trails).

## Shape (≈20–24 s) – a suggestion, make it better
- **Cover = frame 0:** the character sprinting toward the camera-ish with a blazing rainbow trail at golden hour,
  headline „SMUGA ZA TOBĄ” (or similar, 2–4 words) + a small „Hammer+” badge. From frame 1 it moves.
- Hook (0–2 s): the run continues, the trail switches on the beat.
- Five trails, one per bar, each in a place that fits it, with its name big („ISKIERKI”, „OGIEŃ”, „SERDUSZKA”,
  „ŚNIEŻYNKI”, „TĘCZA”); the standing-still glow; the glint colour on a sword; the launcher's Skórka picker („wybierasz
  w launcherze”); „inni gracze Hammer Client też ją widzą”; end card with hammerclient.com and „Hammer+”.

## Look and sound – different from the other films
- Palette: **neon violet / magenta / cyan**, light leaks and lens glints, chromatic edges on the hits; the rainbow
  only where the rainbow trail is.
- Music: **future bass / hyperpop** at about 155 BPM: sidechained supersaw chords, sparkly arps and pitched-up vocal-
  like synth chops (formants, no words), glitch fills, a big wobbly drop; a sparkle shimmer on each trail change.
- Your cover is violet / rainbow with the character – different from the other three.
