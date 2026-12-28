package pl.hammershop.client.core;

import com.google.gson.JsonObject;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import pl.hammershop.client.Hammer;
import pl.hammershop.client.api.Game;
import pl.hammershop.client.module.Modules;
import pl.hammershop.client.module.Setting;
import pl.hammershop.client.preview.FakePlatform;

import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** „Wejście z efektem”: when it plays, that each plays once, the newcomers, the sounds and that every show keeps to its share. */
class EntrancesTest {
    private static final String OTHER = "abcdefabcdefabcdefabcdefabcdefab", ME = "0123456789abcdef0123456789abcdef";

    /** Only what the entrances ask the game about. */
    private static final class There implements Sprays.World {
        Object level = "a", connection = "c";
        boolean spectator;

        @Override
        public boolean look(double[] out) {
            return false;
        }

        @Override
        public boolean wall(int x, int y, int z, int face) {
            return false;
        }

        @Override
        public boolean loaded(int x, int z) {
            return true;
        }

        @Override
        public int light(int x, int y, int z) {
            return 0;
        }

        @Override
        public long home() {
            return 5;
        }

        @Override
        public Object level() {
            return level;
        }

        @Override
        public Object connection() {
            return connection;
        }

        @Override
        public boolean spectator() {
            return spectator;
        }

        @Override
        public void hiss(double x, double y, double z, float volume, float pitch) {
        }
    }

    @TempDir
    Path dir;
    private FakePlatform platform;
    private There there;
    private final List<Integer> heard = new ArrayList<>();
    private FxHub.Sounds before;

    @BeforeEach
    void start() {
        platform = new FakePlatform(dir);
        Hammer.init(platform);
        Lang.load("pl_pl");
        there = new There();
        Sprays.world = there;
        Show.clear();
        Entrances.clear();
        before = FxHub.sounds;
        FxHub.sounds = (sound, x, y, z, volume, pitch) -> heard.add(sound);
        Hammer.config().api = ""; // nothing leaves the test
        Hammer.config().plusActive = true;
        Hammer.config().plusUntil = 0;
        Hammer.config().styles = Map.of(Styles.ENTRANCE, "entrance_portal");
        set("camera", false); // (the flight has tests of its own)
    }

    /** Frames of `seconds` at 60 a second, a tick every third; the time of the last one comes back. */
    private long fly(long nanos, float seconds) {
        for (int i = 0; i < Math.round(seconds * 60); i++) {
            nanos += 16_666_667L;
            Arrival.frame(nanos);
            if (i % 3 == 0) Entrances.tick();
        }
        return nanos;
    }

    @Test
    void theCameraFliesOutAndTheShowBeginsOnItsWayBack() {
        set("camera", true);
        ticks(Entrances.SEEN_TICKS - 1);
        assertEquals(0, platform.camera, "the world has to be there first");
        ticks(1);
        assertTrue(Arrival.outside());
        assertEquals(1, platform.camera);
        assertTrue(platform.hudHidden, "nothing between the player and the picture");
        assertEquals(Arrival.NEAR, Arrival.distance(), 1e-3, "out of the player's own eyes");
        assertTrue(Arrival.within(), "inside the own wings: they are not drawn");
        assertEquals(0, Arrival.round(), 1e-3);
        long t = fly(1_000_000_000L, Arrival.OUT + Arrival.STAY / 2);
        assertEquals(Arrival.FAR, Arrival.distance(), 0.01);
        assertFalse(Arrival.within(), "seen from outside with everything worn");
        assertTrue(Arrival.round() > 140 && Arrival.round() < 175, "it looks the player in the face: " + Arrival.round());
        assertEquals(0, Entrances.plays(), "not yet");
        assertEquals(List.of(FxHub.Sounds.WHOOSH), heard);
        t = fly(t, Arrival.STAY / 2);
        assertEquals(1, Entrances.plays(), "as it starts to fly in");
        float before = Arrival.distance();
        t = fly(t, Arrival.IN * 0.6f);
        assertTrue(Arrival.distance() < before);
        assertTrue(Arrival.fov(70) > 74, "the lens opens on the way in");
        t = fly(t, Arrival.IN * 0.4f + 0.05f);
        assertFalse(Arrival.outside());
        assertEquals(0, platform.camera, "in one's own eyes again");
        assertFalse(platform.hudHidden);
        assertEquals(1, Entrances.plays(), "and it still goes on");
        fly(t, Arrival.SETTLE + 0.1f);
        assertFalse(Arrival.active());
        assertFalse(Arrival.within());
        assertEquals(70, Arrival.fov(70), 1e-9);
        assertEquals(4f, Arrival.cameraDistance(4f));
        assertEquals(33f, Arrival.yaw(33f));
    }

    @Test
    void theFlightIsSmoothAndNeverFurtherThanItSays() {
        set("camera", true);
        ticks(Entrances.SEEN_TICKS);
        long t = 1_000_000_000L;
        float d = Arrival.distance(), r = Arrival.round();
        for (int i = 0; Arrival.outside() && i < 1000; i++) {
            Arrival.frame(t += 16_666_667L);
            if (!Arrival.outside()) break;
            assertTrue(Arrival.distance() <= Arrival.FAR + 1e-3 && Arrival.distance() >= Arrival.NEAR - 1e-3);
            assertTrue(Math.abs(Arrival.distance() - d) < 0.26f, "no jump: " + d + " → " + Arrival.distance());
            assertTrue(Math.abs(Arrival.round() - r) < 6.5f, "no jump round: " + r + " → " + Arrival.round());
            assertTrue(Arrival.above() >= -1e-4 && Arrival.above() <= 1.0001f);
            d = Arrival.distance();
            r = Arrival.round();
        }
        assertEquals(Arrival.NEAR, d, 0.16, "it ends where the eyes are");
        assertEquals(0, r, 1);
        assertEquals(0, platform.camera);
        // a world that stutters: a frame of two seconds does not eat the flight
        Entrances.clear();
        ticks(Entrances.SEEN_TICKS);
        Arrival.frame(5_000_000_000L);
        Arrival.frame(7_000_000_000L);
        assertTrue(Arrival.outside() && Arrival.distance() < 1.6f, "one long frame counts for a twentieth of a second");
    }

    @Test
    void whateverThePlayerDoesEndsTheFlight() {
        set("camera", true);
        // a click: back within a moment, and the show begins
        ticks(Entrances.SEEN_TICKS);
        long t = fly(1_000_000_000L, 1);
        platform.clicking = true;
        t = fly(t, 0.05f);
        platform.clicking = false;
        assertEquals(1, Entrances.plays());
        fly(t, Arrival.QUICK + 0.05f);
        assertEquals(0, platform.camera);
        assertFalse(platform.hudHidden);
        // a screen: at once
        Entrances.clear();
        platform.camera = 0;
        ticks(Entrances.SEEN_TICKS);
        assertEquals(1, platform.camera);
        platform.shown = new pl.hammershop.client.screens.EmotesScreen();
        ticks(1);
        assertEquals(0, platform.camera);
        assertFalse(platform.hudHidden);
        platform.shown = null;
        // F5: the camera is the player's
        Entrances.clear();
        ticks(Entrances.SEEN_TICKS);
        platform.camera = 2;
        ticks(1);
        assertEquals(2, platform.camera);
        assertFalse(Arrival.active() || platform.hudHidden);
        // … and who looks from outside already, or has the HUD hidden, gets the show without a flight
        Entrances.clear();
        ticks(Entrances.SEEN_TICKS);
        assertFalse(Arrival.active());
        assertEquals(1, Entrances.plays());
        platform.camera = 0;
        Entrances.clear();
        platform.hudHidden = true;
        ticks(Entrances.SEEN_TICKS);
        assertFalse(Arrival.active());
        assertTrue(platform.hudHidden);
        platform.hudHidden = false;
        // another world in the middle of it
        Entrances.clear();
        ticks(Entrances.SEEN_TICKS);
        assertTrue(Arrival.active());
        platform.inWorld = false;
        ticks(1);
        assertFalse(Arrival.active() || platform.hudHidden);
        assertEquals(0, platform.camera);
        assertEquals(0, Entrances.plays());
        platform.inWorld = true;
        // photo mode in the middle of it: what it puts back afterwards is the first person and the HUD
        Entrances.clear();
        ticks(Entrances.SEEN_TICKS);
        assertTrue(Arrival.active());
        Hammer.photo().open(platform, platform);
        assertFalse(Arrival.active());
        Hammer.photo().close(platform);
        assertEquals(0, platform.camera);
        assertFalse(platform.hudHidden);
    }

    @AfterEach
    void end() {
        Sprays.world = null;
        FxHub.sounds = before;
        Entrances.clear();
        Show.clear();
    }

    private void ticks(int n) {
        for (int i = 0; i < n; i++) Entrances.tick();
    }

    @Test
    void theScenesAreTheOnesOfTheList() {
        // the ones of the Sklep, then one of every season
        assertEquals(Styles.ids(Styles.ENTRANCE), List.of(EntranceScenes.IDS));
        for (String id : EntranceScenes.IDS) {
            int kind = EntranceScenes.kind(id);
            float length = EntranceScenes.length(kind);
            assertTrue(length >= 2.5f && length <= 3.8f, id + " lasts " + length);
            assertTrue(EntranceScenes.best(kind) < length);
            assertNotEquals("entrance." + id, Hammer.t("entrance." + id), id + " has a name");
            float[] cues = EntranceScenes.cues(kind);
            assertTrue(cues.length >= 4 && cues.length % 4 == 0, id + " can be heard");
            for (int k = 0; k < cues.length; k += 4) {
                assertTrue(cues[k] >= 0 && cues[k] < length, id);
                assertTrue(cues[k + 2] > 0 && cues[k + 2] <= 0.7f, id + " is not loud");
                assertTrue(cues[k + 3] >= 0.5f && cues[k + 3] <= 2f, id);
            }
        }
    }

    @Test
    void everyShowKeepsToItsShareAndThreeFitIntoAFrame() {
        Fx.Pen pen = new Fx.Pen();
        double[][] cameras = {{0, 2.6, 5}, {3, 1.7, -2}, {0, 1.62, 0}, {-12, 6, 9}};
        for (int kind = 0; kind < EntranceScenes.count(); kind++) {
            int most = 0, few = 0;
            for (double[] c : cameras) {
                boolean eyes = c[0] == 0 && c[2] == 0;
                for (float t = 0; t < EntranceScenes.length(kind); t += 0.02f) {
                    for (int low = 0; low < 2; low++) {
                        pen.begin(c[0], c[1], c[2], 160, 12);
                        EntranceScenes.draw(pen, kind, t, 0, 0, 0, 0.4f, 17, eyes, low == 1);
                        assertTrue(pen.vertices <= EntranceScenes.SHARE, EntranceScenes.IDS[kind]);
                        assertEquals(0, pen.dropped, EntranceScenes.IDS[kind] + " at " + t + " wants more than its share");
                        assertEquals(0, pen.vertices % 4);
                        for (int i = 0; i < pen.vertices * 3; i++) assertTrue(Float.isFinite(pen.xyz[i]), EntranceScenes.IDS[kind] + " at " + t);
                        if (low == 1) few = Math.max(few, pen.vertices);
                        else most = Math.max(most, pen.vertices);
                    }
                }
            }
            assertTrue(most > 700, EntranceScenes.IDS[kind] + " is worth looking at: " + most);
            assertTrue(few < most && few < 3300, EntranceScenes.IDS[kind] + " is lighter on a slow computer: " + few + " of " + most);
            pen.begin(0, 2, 5, 180, 10);
            EntranceScenes.draw(pen, kind, EntranceScenes.length(kind) + 0.01f, 0, 0, 0, 0, 17, false, false);
            assertEquals(0, pen.vertices, "over means over");
        }
        assertTrue(Entrances.MAX_DRAWN * EntranceScenes.SHARE + 1900 <= Fx.BUDGET);
    }

    @Test
    void theCameraStaysClearInOnesOwnEyes() {
        // nothing solid right before the eyes: whatever is closer than a block is thin
        Fx.Pen pen = new Fx.Pen();
        for (int kind = 0; kind < EntranceScenes.count(); kind++) {
            for (float t = 0; t < EntranceScenes.length(kind); t += 0.05f) {
                pen.begin(0, 1.62, 0, 0, 0);
                EntranceScenes.draw(pen, kind, t, 0, 0, 0, EntranceScenes.facing(pen, 0, 0), 17, true, false);
                for (int v = 0; v < pen.vertices; v++) {
                    float x = pen.xyz[v * 3], y = pen.xyz[v * 3 + 1], z = pen.xyz[v * 3 + 2];
                    if (x * x + y * y + z * z < 0.16f) assertTrue(pen.argb[v] >>> 24 < 90, EntranceScenes.IDS[kind] + " at " + t);
                }
            }
        }
    }

    @Test
    void joiningPlaysItOnceAfterASecond() {
        ticks(Entrances.SEEN_TICKS - 1);
        assertEquals(0, Entrances.plays(), "the world has to be seen first");
        assertFalse(Show.busy());
        ticks(1);
        assertEquals(1, Entrances.plays());
        assertTrue(Show.busy());
        assertEquals(FxHub.Sounds.MIRROR, heard.get(0));
        assertTrue(Show.frame(System.currentTimeMillis() + 900, platform.px, platform.py + 2, platform.pz + 5, 180, 5, false, platform.px, platform.py, platform.pz, 0) > 700);
        ticks(100);
        assertEquals(1, Entrances.plays(), "once");
        // another server right after it: not within twenty seconds
        there.level = "b";
        ticks(60);
        assertEquals(0, Entrances.plays());
    }

    @Test
    void onlyAnotherServerCounts() {
        assertTrue(Entrances.joined(false, true, false), "the first world");
        assertFalse(Entrances.joined(true, false, false), "the Nether: a world of another name");
        assertTrue(Entrances.joined(true, false, true), "a world anew under the same name: the lobby sent the player on");
        assertTrue(Entrances.joined(true, true, false), "another connection");
    }

    @Test
    void nothingPlaysWithoutAPickWhenWatchingOrSwitchedOff() {
        Hammer.config().styles = Map.of();
        ticks(40);
        assertEquals(0, Entrances.plays(), "none picked");
        Entrances.clear();
        Hammer.config().styles = Map.of(Styles.ENTRANCE, "entrance_portal");
        there.spectator = true;
        ticks(40);
        assertEquals(0, Entrances.plays(), "a spectator is not seen by the others");
        Entrances.clear();
        there.spectator = false;
        Modules.entrance.setEnabled(false);
        ticks(40);
        assertEquals(0, Entrances.plays(), "the module is off");
        assertFalse(Entrances.showOthers());
        Entrances.clear();
        Modules.entrance.setEnabled(true);
        platform.solo = true;
        set("singleplayer", false);
        ticks(40);
        assertEquals(0, Entrances.plays(), "not in one's own world");
        Entrances.clear();
        set("singleplayer", true);
        set("sound", false);
        ticks(40);
        assertEquals(1, Entrances.plays());
        assertTrue(heard.isEmpty(), "silent");
        Entrances.clear();
        // Hammer+ is over and it was not bought
        Hammer.config().plusActive = false;
        ticks(40);
        assertEquals(0, Entrances.plays());
    }

    @Test
    void anyoneCanTryAnyOfThem() {
        Hammer.config().plusActive = false;
        Hammer.config().styles = Map.of();
        ticks(40);
        for (int kind = 0; kind < EntranceScenes.count(); kind++) {
            Entrances.tryOut(kind);
            assertEquals(kind == 0 ? 0 : 1, Entrances.plays(), "the panel closes first");
            wait(380);
            ticks(1);
            assertEquals(1, Entrances.plays(), "a new one takes the place of the last");
        }
        platform.inWorld = false;
        ticks(1);
        assertEquals(0, Entrances.plays());
        Entrances.tryOut(1);
        platform.inWorld = true;
    }

    @Test
    void othersPlayWhereTheyStandOnceAndInStep() {
        ticks(40);
        int own = Entrances.plays();
        long now = System.currentTimeMillis();
        platform.around = List.of(new Game.Nearby(OTHER, "Kolega", platform.px + 6, platform.py, platform.pz));
        heard.clear();
        answer(now, "entrance_meteor", 1200);
        ticks(1);
        assertEquals(own + 1, Entrances.plays());
        assertTrue(heard.isEmpty(), "what sounded before we knew is not heard late");
        // the poll tells the same one every second
        answer(now + 1000, "entrance_meteor", 2210);
        answer(now + 2000, "entrance_meteor", 3190);
        ticks(2);
        assertEquals(own + 1, Entrances.plays());
        // unknown, nearly over, far away
        String b = OTHER.replace('a', 'b'), c = OTHER.replace('a', 'c');
        Entrances.accept(List.of(b), object(b, "entrance_dragon", 10), now);
        platform.around = List.of(new Game.Nearby(b, "B", platform.px, platform.py, platform.pz));
        Entrances.accept(List.of(b), object(b, "entrance_beam", 3300), now);
        Entrances.accept(List.of(c), object(c, "entrance_beam", 0), now);
        Entrances.accept(List.of(c), null, now);
        ticks(2);
        assertEquals(own + 1, Entrances.plays());
        // „Wejścia innych graczy” off
        set("others", false);
        assertFalse(Entrances.showOthers());
        platform.around = List.of(new Game.Nearby(c, "C", platform.px, platform.py, platform.pz));
        Entrances.accept(List.of(c), object(c, "entrance_beam", 0), now);
        ticks(1);
        assertEquals(own + 1, Entrances.plays());
    }

    @Test
    void aCrowdNeverRunsMoreThanEight() {
        long now = System.currentTimeMillis();
        List<Game.Nearby> crowd = new ArrayList<>();
        for (int i = 0; i < 20; i++) crowd.add(new Game.Nearby(String.format("%032x", i + 1), "Gracz" + i, platform.px + i, platform.py, platform.pz));
        platform.around = crowd;
        ticks(25);
        for (Game.Nearby n : crowd) Entrances.accept(List.of(n.uuid()), object(n.uuid(), "entrance_fireworks", 700), now);
        ticks(1);
        assertEquals(Entrances.MAX_PLAYS, Entrances.plays());
        int vertices = Show.frame(now + 300, platform.px, platform.py + 2, platform.pz + 6, 180, 0, false, platform.px, platform.py, platform.pz, 0);
        assertTrue(vertices > 0 && vertices <= Entrances.MAX_DRAWN * EntranceScenes.SHARE);
        assertEquals(0, Show.PEN.dropped);
    }

    @Test
    void newcomersAreAskedAboutForAFewSeconds() {
        List<String> near = new ArrayList<>();
        for (int i = 0; i < 12; i++) near.add(String.format("%032x", i + 1));
        near.add(ME);
        long now = 1_000_000;
        List<String> ask = new ArrayList<>(List.of(near.get(0)));
        Entrances.addNewcomers(near, ME, ask, now);
        assertEquals(1 + Entrances.MAX_NEW, ask.size());
        assertFalse(ask.contains(ME));
        assertEquals(ask.size(), ask.stream().distinct().count());
        ask.clear();
        Entrances.addNewcomers(near, ME, ask, now + Entrances.NEW_MS);
        assertEquals(Entrances.MAX_NEW, ask.size());
        ask.clear();
        Entrances.addNewcomers(near, ME, ask, now + Entrances.NEW_MS + 1);
        assertTrue(ask.isEmpty(), "known by now, or without Hammer Client");
        near.add(OTHER);
        Entrances.addNewcomers(near, ME, ask, now + Entrances.NEW_MS + 1000);
        assertEquals(List.of(OTHER), ask);
        set("others", false);
        ask.clear();
        near.add(OTHER.replace('a', 'b'));
        Entrances.addNewcomers(near, ME, ask, now + Entrances.NEW_MS + 2000);
        assertTrue(ask.isEmpty(), "nobody is asked about with others' ones off");
    }

    private static void answer(long now, String id, long ago) {
        Entrances.accept(List.of(OTHER), object(OTHER, id, ago), now);
    }

    private static JsonObject object(String uuid, String id, long ago) {
        return Json.parse("{\"" + uuid + "\":{\"entrance\":\"" + id + "\",\"ago\":" + ago + "}}").getAsJsonObject();
    }

    private static void set(String id, boolean on) {
        for (Setting<?> s : Modules.entrance.settings) if (s.id.equals(id)) ((Setting.Bool) s).set(on);
    }

    private static void wait(int ms) {
        try {
            Thread.sleep(ms);
        } catch (InterruptedException e) {
            throw new IllegalStateException(e);
        }
    }
}
