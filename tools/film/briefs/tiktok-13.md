# TikTok #13 – „ZNAJOMY WSZEDŁ DO GRY” (launcher: friends, the note above a full-screen game, join in one click)

Read `tiktok-10-13-common.md` first – everything there holds. Your folder: `<SCRATCH>/film13`, display `:94`, port
25604. **Partly not published yet:** the note above a full-screen game is in launcher **1.0.6** (built, not yet
published – the owner publishes it himself); the friends page and „Dołącz” are older. Say in your report: post after
1.0.6 is out. A player asked for exactly this on the owner's Discord: while playing another game (CS) he wanted to see
when a friend starts Minecraft.

## The idea
You play another game full screen; a friend starts Minecraft – **a small Hammer note slides in at the corner, above
your game, with a soft chime, without taking the mouse away**. Click it: the launcher opens your friends, you see
where they play, and you **join their world in one click**. Message: „nie przegapisz, gdy ekipa wchodzi”.

## The facts – check each in the code before it goes on screen
- The note: `hammer-launcher/src/main/overlaynote.js` (a window that never takes focus, above everything, also above a
  full-screen game; bottom-right of the screen under the mouse; ~7 s; a click opens the launcher), the page
  `src/renderer/note.html`, `note.css`, `js/note.js` (texts, the chime `assets/audio/notify.ogg`, the progress bar),
  `src/main/main.js` (`friendWatch`: when a friend starts playing; at most once every few minutes per friend).
  Record the real note page with Playwright (its URL takes `title`, `body`, `sound`, `ms` – read `noteUrl` in
  overlaynote.js) on a transparent / chosen background; play its real chime in the mix.
- Friends: `src/renderer/views/friends.js` – friends by Minecraft nick, invitations both ways, statuses („W launcherze”,
  „W grze · …”, „W grze · świat dla znajomych …”), „Dołącz do świata, który otworzył dla znajomych” (one click),
  privacy („Widoczny dla znajomych”, „Pokazuj serwer, na którym grasz”), „Powiadamiaj, gdy znajomy zacznie grać”
  (settings text in `views/settings.js`). Hosting a world for friends works without a server (e4mc) – check
  `hammer-launcher/src/main` for the hosting code before you say how it works. The launcher must run in the
  background (tray) for the note.
- The game the player is in: **never show a real other game** (no CS, no Valve / Riot / any brand). Show a
  stylised, clearly drawn full-screen scene of our own (e.g. a dark voxel arena made with three.js in the film's style,
  crosshair-like HUD drawn by us) and say „nad inną grą na pełnym ekranie”.
- Friends' nicks: clearly made up (replace the mock's names in your copy – e.g. „Ziomek_Buduje”, „KumpelZKlasy”),
  heads as generic voxel heads (no real skins).

## Recording
The launcher with the mock (`rec-launcher9.js` style, copy in `work/src13/`; the mock in
`hammer-launcher/scripts/preview.js` already has friends in every state – rename them, drop the third-party server
address). The note page with Playwright at 2× (record its own animation on the virtual clock). Optional: a short
Minecraft shot of joining the friend's world (two players would need two clients – skip it unless it is easy;
then use the `:94` display and the mc.lock).

## Shape (≈20–24 s) – a suggestion, make it better
- **Cover = frame 0:** the drawn dark full-screen „other game” with the real Hammer note in the corner, big headline
  „ZNAJOMY WSZEDŁ DO GRY” (or „EKIPA WCHODZI!”), a green online dot glowing.
- Hook: crosshair, a shot sound… the note slides in with its real chime on the beat, a zoom to it, „nawet nad grą na
  pełnym ekranie”; click → the launcher's friends page; the friend „W grze · świat dla znajomych”; „Dołącz” → the
  join; the switches (powiadomienia, prywatność – „Ty decydujesz, co widać”); end card hammerclient.com.

## Look and sound – different from the other films
- Palette: **night blue / indigo with the online green** and warm orange accents (the note's own colours), soft glass
  cards, notification pings as rings.
- Music: **UK garage / 2-step** at about 132 BPM: shuffled skippy drums, warm organ / chord stabs, a bouncy sub bass,
  vocal-like synth chops (no words); the note's real chime sits on the beat as the hook.
- Your cover is blue / green with the note – different from the other three.
