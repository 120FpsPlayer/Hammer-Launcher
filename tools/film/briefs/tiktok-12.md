# TikTok #12 – „PRZENIEŚ SWOJE PACZKI” (launcher: import from CurseForge / Prism / MultiMC, shortcuts)

Read `tiktok-10-13-common.md` first – everything there holds. Your folder: `<SCRATCH>/film12`, display `:93`, port
25603. **Published** (launcher 1.0.5). No Minecraft needed – launcher footage and motion graphics.

## The idea
Many players have their modpacks in the CurseForge App, Prism Launcher or MultiMC and fear switching. Hammer Launcher
**finds those instances by itself and copies them over** – mods, settings, worlds, resource and shader packs,
options, server list – and the originals stay untouched. Plus: a desktop shortcut per instance, and the `.mrpack`
import button. Message: „przejście na Hammer Launcher bez przepisywania modów”.

## The facts – check each in the code before it goes on screen
- `hammer-launcher/src/main/importer.js` (header comment: what is copied – `mods`, `config`, `saves`,
  `resourcepacks`, `shaderpacks`, `options.txt`, `servers.dat`; same Minecraft version and loader; the originals are
  only read, never changed or moved; CurseForge and Prism are found in their usual folders, MultiMC – pick its folder
  with „Wybierz folder…”), `src/renderer/views/importer.js` (the window, its texts, the „Importuj” button, the toast
  „Importuję instancję – jest już na liście, pasek pokazuje postęp kopiowania.”), `views/instances.js` (buttons „Z
  innego launchera” and „Importuj .mrpack”).
- `src/main/shortcuts.js`: „Skrót na pulpicie” in the instance menu (a shortcut that starts the launcher and that
  instance) and the Windows taskbar **Jump List** („Graj: …”, „Dołącz: …”). These are Windows parts that cannot be
  recorded here: show the launcher's real menu item, and draw the result in the film's own style (a stylised desktop
  icon, a stylised menu – never a copy of Windows' interface, no Windows logo), only what the code does.
- Do not claim speed numbers („w 5 sekund”), sizes or how many mods; „jednym kliknięciem” only if it is literally one
  click in the flow – it is not (open the window, tick, „Importuj”), so prefer „w kilka kliknięć” / „sam je znajdzie”.
- No CurseForge / Prism / MultiMC logos; their names may appear as plain text (the launcher's own UI names them).

## Recording
`rec-launcher9.js`-style recorder in a copy of the launcher (`work/src12/`); the preview mock
(`hammer-launcher/scripts/preview.js`) has no importer data – add to **your copy's** mock a few found instances with
made-up names (e.g. „Survival z ekipą”, „Moja paczka 1.20.1”, „Technika i magia”, loaders Forge / Fabric / NeoForge,
generic icons), the scan result, the import progress, the new instance appearing on the list. Replace the mock's
third-party things you would film (e.g. a „Fabulously Optimized” instance, „Hypixel” server) with neutral ones.
Crop below the title bar and right of the sidebar; blur game versions where they are not the point.

## Shape (≈20–24 s) – a suggestion, make it better
- **Cover = frame 0:** stacks of chunky voxel „crates” / modpack boxes flying from three portal-like doors into the
  Hammer Launcher window, headline „PRZENIEŚ SWOJE PACZKI” (or „MASZ MODY W CURSEFORGE?”), orange + electric blue.
- Hook: a voxel crate labelled „MODY” bursts through a wall on the beat; three source names light up (CurseForge,
  Prism Launcher, MultiMC as text); the real launcher: „Z innego launchera” → the list of found instances → tick →
  „Importuj” → the instance on the list with its progress bar; a checklist of what comes along (mody, światy,
  ustawienia, paczki zasobów i shaderów, lista serwerów) ticking on the beat; „oryginały zostają nietknięte”;
  „Skrót na pulpicie” → a stylised icon lands on a stylised desktop; `.mrpack` button; end card hammerclient.com.

## Look and sound – different from the other films
- Palette: **Hammer orange + electric blue on graphite**, blueprint grid lines, crates as 3D voxels (three.js like the
  hammer in engine.js), shipping-label stickers.
- Music: **midtempo bass / breakbeat** at about 105 BPM: heavy chopped breaks, a growling reese bass, metallic hits,
  a vinyl scratch-like transition (synthesised), crate thuds and conveyor clicks as sound design.
- Your cover is orange / blue with crates – different from the other three.
