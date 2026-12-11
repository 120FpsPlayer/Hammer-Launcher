# TikTok #10 – „MAPA ŚWIATA POD M” (Hammer Client: world map, minimap, waypoints, chunk borders)

Read `tiktok-10-13-common.md` first – everything there holds. Your folder: `<SCRATCH>/film10`, display `:91`, port
25601. **Published** (Hammer Client 2.7.0 is out with launcher 1.0.5) – this film can go up first.

## The idea
Every Minecraft player knows the moment: far from home, no idea where the base is. Hammer Client fixes it – **press M
and the whole world you have seen is a map**. Show it with real footage, fast and satisfying, ending with
hammerclient.com. Audience: Polish teens who play survival with friends.

## The facts – check each in the code before it goes on screen
`hammer-client/common/src/main/java/pl/hammershop/client/core/WorldMap.java`, `Waypoints.java`, `ChatWaypoints.java`,
the minimap and chunk-border modules, `api/Keys.java` (default keys), texts in
`common/src/main/resources/assets/hammerclient/lang/pl_pl.json`:
- **Mapa świata** – „Pełna mapa pod M: wszystko, co widziałeś z góry, z waypointami. Odkryte tereny zapamiętuje osobno
  dla każdego serwera.” Drag to move, wheel to zoom, **right click = a waypoint** („Dodano waypoint …”), „Do mnie”.
  It draws only what the game has loaded around you („Tu jeszcze nie byłeś – mapa rysuje się sama, gdy chodzisz.”) –
  so explore first (fly, elytra / creative) before you film the map, so it is full and beautiful.
- **Minimapa** – terrain around you with waypoints and an arrow where you look (in the Nether: caves at your height).
- **Waypointy** – mark home, a mine, a portal (list under its key – check the default), seen only by you, saved per
  server and world; **send a point to the chat** and click coordinates from others to add them; a „Śmierć” point.
- **Granice chunków** – „ładniejsze niż F3+G: siatka co 2 bloki, sąsiednie chunki i Twoje kolory”.
- Free modules of Hammer Client (not Hammer+). Do not say „za darmo” unless the website / launcher texts say it.

## Shape (≈20–24 s) – a suggestion, make it better
- **Cover = frame 0:** a dense, beautiful world-map frame (the real map, zoomed so it reads as a map) with the
  headline „ZGUBIŁEŚ BAZĘ?” (or similar, 2–4 words) and a big key cap **M**. From frame 1 the hook moves.
- Hook (0–2 s): first person in thick terrain – „gdzie ja jestem…” – the key cap M slams down on the beat → the map
  opens (real), the camera zooms out over the explored land.
- Montage on the beat: drag + zoom on the map, right click → waypoint „Dom” appears, minimap in the corner with the
  arrow, walking back toward the waypoint marker, sending a waypoint to chat and a friend's coordinates clicked,
  chunk borders on (the grid in your colours), the „Śmierć” point (optional).
- Recap of the four modules with a word per beat; end card: „Hammer Client w Hammer Launcherze · hammerclient.com”.

## Look and sound – different from the other films
- Palette: **deep emerald / teal with old-map parchment gold** (paper texture, ink lines, compass rose, dotted travel
  path drawn over footage). The hammer may appear as a small mark, not the hook.
- Music: **epic trap** – 140 BPM in halftime: taiko and big toms, a sliding 808, pizzicato strings and a short brass
  stab on the title hits, risers into the drop; a page-turn / paper whoosh on the map opening, a pin „clunk” for each
  waypoint. All synthesised in code.
- Covers of the four films are different: yours is green/gold with the map.
