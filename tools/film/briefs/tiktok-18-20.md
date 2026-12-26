# TikTok #18 – #20: the three talking films

The owner, 25 and 26 December: two films of another client as the idea and the tempo („zrób mi 3 takie tiktoki tylko że pod mój launcher”),
the third his own: „hostuj swój własny serwer przez Hammer Launcher! już dziś”. Idea and tempo only – our own actor (Hammer Bot, the
launcher's robot skin), our own block world, words, music. Nothing of theirs and no picture of the game is in them.

* Every film: frame 0 is the cover, the first line is shouted within a second, one word of the caption per beat of the voice, a new
  picture every 2–4 s, readable with the sound off, the last frames run into the first (a loop).
* **The voice** is made in code (`audiotalk.py`, formants, one syllable per vowel): no recorded voice, no speech model. The clock of a
  film (`render/timelineNN.json`) comes from the same syllables as the picture, so mouth, caption and sound cannot drift apart.

## #18 „ODPOWIADAM HEJTEROM” (26 s, 150 BPM)
„to wirus??” – Windows warns because the installer has no paid signature yet; the file can be checked by oneself on the site (SHA-512,
„Sprawdź plik sam”). „kradnie konta xd” – the sign-in is Microsoft's own page, the launcher never sees the password; the key to the
account lies encrypted on the player's own computer. „pewnie cheaty” – no X-ray, killaura or autoclicker. „pewnie płatne” – the launcher
costs nothing, Hammer+ is extras and gives no advantage. „to pokaż kod” – it is on GitHub, for reading (never „open source”).

## #19 „KIEDY NON PREMIUM?!” (23.3 s, 140 BPM)
The answer is no: Minecraft has to be bought, those are Mojang's rules, and a launcher that breaks them can disappear. Then what costs
nothing for who has the game: FPS mods, 100+ modules, versions from 1.8.9, no adverts. Beware of look-alikes: only hammerclient.com.
Never a word on how to play without buying.

## #20 „WŁASNY SERWER. ZA DARMO.” (18.8 s, 128 BPM) – **to post only after 2.0.6 is out**
The page „Mój serwer” is the launcher's real one (`rec-launcher20.js`: the preview's backend, made-up players, our example address
moj-survival.hammerclient.com – given to nobody). Honest: it runs on the player's own computer, while that is on; the address comes through
the player's own free playit.gg account (say so in the description).
