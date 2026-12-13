# TikTok #15 – „GITARA W MINECRAFCIE?!” (Hammer Client: emotes with props and effects)

Read `tiktok-14-15-common.md` first – everything there holds. Your folder: `<SCRATCH>/film15`, display `:96`, port
25606, instance `<SCRATCH>/live/mc-1.21.8`. **Published:** the emote props and effects are in Hammer Client 2.7.2
(launcher 1.0.7, 12 December) and in 2.8.0 (launcher 1.0.8) – the owner can post the film right away.

## The idea
Your Minecraft character plays the guitar – with a real guitar in its hands and notes flying off the strings. Then
it boxes in boxing gloves, cheers under fireworks and confetti, cries real tears, sparks like a robot … Hammer Client
has an emote wheel with 24 emotes, and other Hammer Client players see them. Make it **fun and loud**: a character on
a „stage” in a good-looking place, close enough that the guitar and the gloves are clearly seen, cuts on the beat.

## The facts – check each in the code before it goes on screen
- Code: `hammer-client/common/src/main/java/pl/hammershop/client/core/Emotes.java` (the list, `FREE`, `allowed`),
  `core/EmoteEffects.java` (props and effects per emote), `module/feature/EmotesModule.java`,
  `screens/EmotesScreen.java`, `screens/EmoteFigure.java`, `hammer-client/tools/gen_cosmetics.py` (items of the slot
  `prop`: the guitar, the gloves), `versions/src/main/.../fabric` (how the pose and the prop are drawn on the player),
  texts in `common/src/main/resources/assets/hammerclient/lang/pl_pl.json` (`hammerclient.emote.*`).
- **24 emotes** in the wheel: 3 free for everyone – **Tak, Nie, Nie wiem** – and 21 with **Hammer+**: Machanie,
  Taniec, Oklaski, Radość, Ukłon, Facepalm, Tam!, Dab, Floss, Robot, Gitara, Zombie, Salut, T-pose, Beka, Płacz,
  Kopniak, Hmm…, Boks, Pajacyki, Kurczak. Use the exact names; every Hammer+ emote on screen carries a „👑 HAMMER+”
  chip. Say „3 emotki za darmo” once, plainly.
- **Props** (2.7.2): a guitar in the hands during „Gitara”, boxing gloves during „Boks”. **Effects**: notes from the
  guitar and over a dance (with disco lights), a burst of sparks and confetti over „Radość”, tears („Płacz”), robot
  sparks („Robot”), hits on claps / punches / kicks, enchanting letters while thinking („Hmm…”), feathers for
  „Kurczak”. Read `EmoteEffects.java` for the exact list and show only what it really does.
- How it is opened: the emote wheel – check the default key and the paging in `EmotesModule.java` / `Keys.java`
  (the notes say: the wheel under **H**, picks with the mouse or the keys 1–8); show the real wheel.
- „Inni gracze Hammer Client też je widzą” – true (emotes go through the website; since 2.7.2 also on non-premium
  servers and in a world opened to friends). Say exactly that, nothing more: no player counts, no „wszyscy widzą”.
- Emote dances are our own moves – do not name other games, their dances or brands on screen or in the caption.

## Footage
- Start from `<SCRATCH>/live/emote.sh` + `mock/emotemock.py` (the fake website the game signs in to, so emotes can be
  played) and `run-plus.js` (Hammer+ reported active – needed for the 21 Hammer+ emotes; `WINGS=` / `HAT=` / `HALO=`
  give the character cosmetics if you want them – then the shot is labelled Hammer+ anyway), and from film #11's
  filming scripts (third person, slow motion, the grab and the convert). Earlier pictures of the props in the game:
  `<SCRATCH>/live/party/close-guitar.png`, `fx-close.png` (small in the frame there – film much closer).
- The character is the player itself in third person, seen from the front (F5 twice) or with Hammer Client's Freelook
  from the side / front, as film #11 did (`cfg11.py`: Freelook as a toggle). The harness account has a placeholder
  nick and a default skin; your own name tag is not drawn in third person – still check every take for name tags,
  chat lines and HUD. No second player is needed (one Minecraft at a time).
- Find out which clock the emote poses, the props and the particles run on (the pose is the mod's animation – real
  clock or ticks? the particles are the game's) and choose `/tick rate` or the slowed clock so the motion is smooth
  **and** the particles keep their natural speed relative to the pose. Do a short test take of „Gitara” first and
  look at it frame by frame before filming everything.
- Shots worth having: „Gitara” close (waist up, the guitar big, notes flying), „Boks” (gloves, hit sparks), „Radość”
  (the burst and the confetti – wide enough to see it rain), „Taniec” (notes + disco lights, best at dusk / night so
  the lights glow), „Płacz”, „Robot”, „Kurczak”, „Hmm…”, the three free ones quickly („Tak”, „Nie”, „Nie wiem”), the
  real emote wheel opening and „Gitara” being picked. Places: a wooden stage / a hill at sunset / a village square at
  night with torches – a real generated world, built a little with commands if it helps (a small stage is fine).
- Frame for 9:16: the character fills the middle of the frame, feet above y≈1400 (TikTok's caption sits below), the
  headline above the head.

## Shape (≈20–24 s) – a suggestion, make it better
- **Cover = frame 0:** the character mid-strum with the guitar, notes in the air, headline „GITARA W MINECRAFCIE?!”
  (huge, comic style) and a small „EMOTKI · HAMMER CLIENT”. From frame 1 it moves.
- Hook (0–2 s): the strum hits on the beat, notes burst out; „TAK. Z PRAWDZIWĄ GITARĄ.”
- The montage, one emote per bar or half-bar with its exact name big and its effect named small: BOKS („w
  rękawicach”), RADOŚĆ („konfetti!”), TANIEC („nuty i światła”), PŁACZ, ROBOT, KURCZAK, HMM…; a fast run on the 8ths
  through more of them (Dab, Floss, Zombie, Salut, T-pose, Pajacyki …).
- „KOŁO EMOTEK” – the real wheel (key cap from the code), „24 EMOTKI”, „3 ZA DARMO · RESZTA 👑 HAMMER+”.
- „INNI GRACZE HAMMER CLIENT TEŻ JE WIDZĄ”, the big hit and the end card: „ZAGRAJ TO! / EMOTKI W HAMMER CLIENT /
  HAMMER LAUNCHER · hammerclient.com / POBIERZ ZA DARMO”; the last half second winds back into frame 0 (a loop).

## Look and sound – different from the other films
- Palette: **comic / concert poster** – sunny yellow, hot red and black ink: halftone dots, thick ink outlines,
  comic burst shapes behind the words, speech-bubble stickers, spotlight beams; the game picture a little warmer and
  punchier. No deep-space indigo (that is #14's), no neon violet (#11), no parchment (#10).
- Music: **pop-punk / garage rock at about 170–176 BPM, made in code**: a distorted power-chord guitar (Karplus–Strong
  strings through a waveshaper and a cabinet-like filter), a picked bass, a live-sounding kit (kick, snare on 2 and 4,
  open hats, tom fills, crash on the hits), a simple shouty lead riff on a second guitar, claps in the breakdown; the
  guitar in the picture strums with the riff on the hook. Sound effects in the grid: glove thuds on „Boks”, a party
  popper on „Radość”, a robot blip, a chicken-like squeak made from a filtered saw (no animal recordings). Not drum &
  bass, phonk, hardstyle, jersey club, bass house, trap, future bass, breakbeat, garage (2-step) or techno – taken.
- Your cover is bright yellow / red comic with the guitar – different from #14's dark space cover.
