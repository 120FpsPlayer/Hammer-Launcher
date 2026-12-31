package pl.hammershop.client.core;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;

/**
 * The light shows and the tunes of the emotes ({@link EmoteScenes}, {@link EmoteTunes}): every emote has both, no show asks for more than its
 * share, all that is written are real numbers near the player, and the tunes stay on the note block's two octaves and inside their emote.
 */
class EmoteScenesTest {
    private static List<String> all() {
        List<String> ids = new ArrayList<>(Emotes.IDS);
        ids.addAll(Emotes.DUO);
        ids.addAll(Emotes.CREW);
        ids.addAll(Emotes.SEASON);
        return ids;
    }

    @AfterEach
    void silent() {
        FxHub.sounds = null;
    }

    private static int draw(Fx.Pen pen, String id, float t, int role, int count, boolean few) {
        pen.begin(3, 66, -4, 30, 12);
        EmoteScenes.draw(pen, id, t, role, count, Emotes.crew(id) ? 1.6f : 0.6f, 0, 64, 0, 40, 7, few);
        return pen.vertices;
    }

    @Test
    void everyEmoteHasAShowOfItsOwnAndNoneIsTooBig() {
        Fx.Pen pen = new Fx.Pen();
        StringBuilder sizes = new StringBuilder();
        for (String id : all()) {
            int count = Emotes.crew(id) ? 5 : Emotes.duo(id) ? 2 : 1, most = 0, simple = 0;
            float len = Emotes.length(id) / 1000f;
            for (int role = 0; role < count; role++) {
                for (float t = 0; t < len; t += 0.05f) {
                    int n = draw(pen, id, t, role, count, false);
                    most = Math.max(most, n);
                    assertEquals(0, pen.dropped, id + " at " + t + " s wants more than its share");
                    for (int i = 0; i < n * 3; i++) assertTrue(Math.abs(pen.xyz[i]) < 14, id + " at " + t + " s: a corner at " + pen.xyz[i]);
                    simple = Math.max(simple, draw(pen, id, t, role, count, true));
                }
            }
            assertTrue(most > 500, id + " has hardly a show: " + most);
            assertTrue(simple < most * 0.88, id + ": a weak computer draws as much (" + simple + " of " + most + ")");
            sizes.append(id).append(' ').append(most).append('/').append(simple).append("  ");
        }
        System.out.println(sizes);
        // the same moment is the same picture
        int a = draw(pen, "guitar", 2.3f, 0, 1, false);
        float[] first = java.util.Arrays.copyOf(pen.xyz, a * 3);
        assertEquals(a, draw(pen, "guitar", 2.3f, 0, 1, false));
        assertEquals(java.util.Arrays.hashCode(first), java.util.Arrays.hashCode(java.util.Arrays.copyOf(pen.xyz, a * 3)));
    }

    @Test
    void theBeginningAndTheEndAreDark() {
        Fx.Pen pen = new Fx.Pen();
        for (String id : all()) {
            float len = Emotes.length(id) / 1000f;
            for (float t : new float[]{0.001f, len - 0.02f}) {
                int n = draw(pen, id, t, 0, Emotes.crew(id) ? 3 : 1, false);
                int bright = 0;
                for (int i = 0; i < n; i++) if ((pen.argb[i] >>> 24) > 110) bright++;
                assertTrue(bright < 90, id + ": a show must not pop in or out (" + bright + " bright corners at " + t + " s)");
            }
            assertEquals(0, draw(pen, id, len + 0.1f, 0, 1, false));
        }
        assertEquals(0, draw(pen, "nosuch", 0.5f, 0, 1, false));
    }

    @Test
    void theLauncherDrawsTheSameShows() throws Exception {
        // tools/scenes2js.js makes the launcher's copy: it says from which file, and the launcher's test compares it with what the tool gives now
        Path js = Path.of("..", "..", "hammer-launcher", "src", "renderer", "assets", "emotes", "scenes.js");
        String text = Files.readString(js);
        for (String id : all()) assertTrue(text.contains("case '" + id + "':"), id + " – run: node hammer-client/tools/scenes2js.js");
    }

    @Test
    void theTunesAreOnTheNoteBlockAndInTime() {
        Set<String> quiet = Set.of("boom", "s1forging"); // (an explosion and an anvil are loud enough)
        for (String id : all()) {
            EmoteTunes.Note[] notes = EmoteTunes.of(id);
            assertEquals(quiet.contains(id), notes.length == 0, id);
            float len = Emotes.length(id) / 1000f, before = -1;
            for (EmoteTunes.Note n : notes) {
                assertTrue(n.pitch() >= 0 && n.pitch() <= 25, id + ": " + n);
                assertTrue(n.instrument() >= 0 && n.instrument() < 16 && n.volume() > 0 && n.volume() <= 1, id + ": " + n);
                assertTrue(n.t() >= before && n.t() < len, id + ": " + n);
                before = n.t();
            }
        }
        assertEquals(1f, EmoteTunes.speed(12), 1e-6);
        assertEquals(2f, EmoteTunes.speed(24), 1e-5);
        assertTrue(EmoteTunes.speed(25) <= 2.2f);
    }

    @Test
    void whatIsSeenStruckIsHeard() {
        List<Integer> heard = new ArrayList<>();
        FxHub.sounds = (sound, x, y, z, volume, pitch) -> heard.add(sound - FxHub.Sounds.NOTES);
        for (int tick = 0; tick < 116; tick++) EmoteTunes.play("drums", tick * 0.05f - 0.05f, tick * 0.05f, 0, 0.6f, 0, 64, 0);
        long struck = java.util.Arrays.stream(BandEmotes.DRUM_HITS).filter(q -> q.drum() == BandEmotes.KICK || q.drum() == BandEmotes.TOM_LEFT || q.drum() == BandEmotes.TOM_RIGHT || q.drum() == BandEmotes.FLOOR_TOM).count();
        assertEquals(struck, heard.stream().filter(i -> i == EmoteTunes.DRUM).count());
        // in a band everybody plays their own part, and nobody anybody else's
        for (int role = 0; role < 5; role++) {
            heard.clear();
            for (int tick = 0; tick < 192; tick++) EmoteTunes.play("teamband", tick * 0.05f - 0.05f, tick * 0.05f, role, 0.6f, 0, 64, 0);
            assertFalse(heard.isEmpty(), "role " + role);
            assertEquals(role == 0, heard.contains(EmoteTunes.GUITAR));
            assertEquals(role == 2, heard.contains(EmoteTunes.BIT));
        }
        heard.clear();
        EmoteTunes.play("drums", 0, 5, 0, 0, 0, 64, 0);
        assertTrue(heard.isEmpty(), "switched off: silence");
    }

    /** At night the lamps reach the dancer – never the other way round, and the light of the sky is left as it is. */
    @Test
    void theOneWhoDancesIsLit() {
        int night = 2 << 20, torch = 15 << 4 | 4 << 20;
        assertEquals(13 << 4 | 2 << 20, EmoteShow.lit(night, "dance", 1.5f));
        assertEquals(torch, EmoteShow.lit(torch, "dance", 1.5f), "brighter already");
        assertEquals(night, EmoteShow.lit(night, "dance", 0), "it fades in");
    }
}
