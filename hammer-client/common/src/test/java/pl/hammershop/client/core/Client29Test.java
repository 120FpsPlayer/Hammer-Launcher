package pl.hammershop.client.core;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import pl.hammershop.client.module.hud.Compass;
import pl.hammershop.client.module.hud.InfoHuds;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** The numbers behind the 2.9 modules: chat calculator, session, timer, AFK, to-do list, compass strip, world day, photo filters. */
class Client29Test {
    @BeforeAll
    static void polish() {
        Lang.load("pl_pl");
    }

    // ───────────── Kalkulator w czacie ─────────────

    private static double calc(String text) {
        Calc.Result r = Calc.eval(text);
        assertNotNull(r, text + " is an expression");
        assertTrue(r.ok(), text + ": " + r.error());
        return r.value();
    }

    @Test
    void calculatorWorksThingsOut() {
        assertEquals(579, calc("64*9+3"));
        assertEquals(14, calc("2+3*4"), "times before plus");
        assertEquals(20, calc("(2+3)*4"));
        assertEquals(2.5, calc("5/2"));
        assertEquals(2.5, calc("1,5 + 1"), "a decimal comma");
        assertEquals(2.5, calc("1.5+1"));
        assertEquals(-6, calc("-2*3"));
        assertEquals(512, calc("2^9"));
        assertEquals(512, calc("2^3^2"), "powers from the right");
        assertEquals(192, calc("3s"), "3 stacks");
        assertEquals(200, calc("3s+8"));
        assertEquals(2000, calc("2k"));
        assertEquals(576, calc("9 x 64"), "x is times");
        assertEquals(32, calc("64:2"), ": is divided by");
        assertEquals(12, calc("3 × 4"));
        assertEquals(4, calc("sqrt(16)"));
        assertEquals(Math.PI * 2, calc("2*pi"), 1e-9);
        assertEquals(1, calc("10 % 3"));
    }

    @Test
    void whatIsNoSumGoesToTheChat() {
        for (String text : new String[] {")", ":)", "D", "", "   ", "= super", "hej wszystkim", "2+", "(2+3", "2 3", "abc+1", "1+1; drop", "x".repeat(200), null}) {
            assertNull(Calc.eval(text), text + " is ordinary chat");
            assertNull(Calc.answer(text), String.valueOf(text));
        }
    }

    @Test
    void calculatorAnswers() {
        assertEquals("64*9+3 = 579  (9 stacków + 3)", Calc.answer("64*9+3"));
        assertEquals("2+2 = 4", Calc.answer(" 2+2 "), "below a stack: no stacks");
        assertEquals("5/2 = 2,5", Calc.answer("5/2"));
        assertEquals("1/3 = 0,3333", Calc.answer("1/3"));
        assertEquals("64 = 64  (1 stack)", Calc.answer("64"));
        assertEquals("128+64 = 192  (3 stacki)", Calc.answer("128+64"));
        assertEquals("27s = 1728  (1 skrzynia)", Calc.answer("27s"));
        assertEquals("3700 = 3700  (2 skrzynie + 3 stacki + 52)", Calc.answer("3700"));
        assertEquals("5*1728 = 8640  (5 skrzyń)", Calc.answer("5*1728"));
        assertTrue(Calc.answer("1/0").contains("dzielenie przez zero"), Calc.answer("1/0"));
        assertTrue(Calc.answer("9^99").contains("za duży"), Calc.answer("9^99"));
        assertArrayEquals(new long[] {2, 3, 52}, Calc.split(3700));
        assertEquals("2 × 64 + 2", Calc.shortStacks(130));
        assertEquals("2 × 64", Calc.shortStacks(128));
        assertEquals("", Calc.shortStacks(63));
        // deep brackets and long input never hang or throw
        assertNull(Calc.eval("(".repeat(60) + "1" + ")".repeat(60)));
    }

    // ───────────── Podsumowanie sesji ─────────────

    @Test
    void sessionCountsWhatThePlayerDid() {
        Session s = new Session();
        long t = 1_000_000;
        s.tick("sp:Mój świat", 0, 64, 0, false, t);
        for (int i = 1; i <= 100; i++) s.tick("sp:Mój świat", i * 0.2, 64, 0, false, t + i * 50);
        assertEquals(20.0, s.walked(), 1e-6, "100 steps of 0.2");
        assertEquals(0.0, s.flown(), 1e-9);
        // flying counts in 3D and apart from walking
        for (int i = 1; i <= 10; i++) s.tick("sp:Mój świat", 20 + i * 0.3, 64 + i * 0.4, 0, true, t + 5000 + i * 50);
        assertEquals(5.0, s.flown(), 1e-6);
        assertEquals(20.0, s.walked(), 1e-6);
        // falling is no walking; a teleport is no distance at all
        s.tick("sp:Mój świat", 23, 63, 0, false, t + 6000);
        s.tick("sp:Mój świat", 5000, 70, 5000, false, t + 6050);
        assertEquals(20.0, s.walked(), 1e-6);
        s.placed();
        s.placed();
        s.broke();
        s.died();
        s.killed();
        s.picked(64);
        s.picked(3);
        assertEquals(2, s.placedBlocks());
        assertEquals(1, s.brokenBlocks());
        assertEquals(1, s.deaths());
        assertEquals(1, s.kills());
        assertEquals(67, s.pickedUp());
        assertEquals(70_000, s.playedMs(t + 70_000));
        assertEquals("Mój świat", Session.worldName(s.world()));
        List<String[]> tiles = s.tiles(t + 70_000);
        assertEquals(8, tiles.size());
        assertEquals("1 min", tiles.get(0)[1]);
        assertEquals("20 m", tiles.get(1)[1]);
        assertEquals("67", tiles.get(5)[1]);
        for (String[] tile : tiles) {
            assertTrue(pl.hammershop.client.ui.Draw.hasIcon(tile[0]), tile[0]);
            assertTrue(Lang.has(tile[2]), tile[2]);
        }
    }

    @Test
    void aShortBreakKeepsTheSession() {
        Session s = new Session();
        s.tick("mc.serwer.pl", 0, 64, 0, false, 0);
        s.placed();
        s.left(60_000);
        assertEquals(60_000, s.playedMs(90_000), "the clock stops in the menu");
        // back within two minutes (a reconnect): the same session goes on
        s.tick("mc.serwer.pl", 0, 64, 0, false, 60_000 + Session.REJOIN_MS - 1);
        assertEquals(1, s.placedBlocks());
        s.left(60_000 + Session.REJOIN_MS + 10_000);
        // another world: a new one
        s.tick("sp:Inny", 0, 64, 0, false, 60_000 + Session.REJOIN_MS + 11_000);
        assertEquals(0, s.placedBlocks());
        assertEquals("sp:Inny", s.world());
        s.left(500_000);
        // the same world after a long break: a new one too
        s.tick("sp:Inny", 0, 64, 0, false, 500_000 + Session.REJOIN_MS + 1);
        assertEquals(0, s.playedMs(500_000 + Session.REJOIN_MS + 1));
        assertFalse(s.worthShowing(500_000 + Session.REJOIN_MS + 1000), "a second played is nothing to show");
        assertEquals("45 s", Session.duration(45_000));
        assertEquals("12 min", Session.duration(12 * 60_000 + 5000));
        assertEquals("1 h 3 min", Session.duration(63 * 60_000));
        assertEquals("87 m", Session.distance(87.4));
        assertEquals("3,41 km", Session.distance(3412));
    }

    // ───────────── Minutnik, AFK ─────────────

    @Test
    void timerCountsDownPausesAndRings() {
        Countdown c = new Countdown();
        assertFalse(c.set());
        c.press(0, 60_000);
        assertTrue(c.running());
        assertEquals(45_000, c.remaining(15_000));
        assertEquals(0.75f, c.share(15_000), 1e-4f);
        assertFalse(c.tick(15_000));
        c.press(20_000, 60_000); // pause
        assertFalse(c.running());
        assertTrue(c.set());
        assertEquals(40_000, c.remaining(999_000), "paused: time stands still");
        assertFalse(c.tick(999_000));
        c.press(100_000, 60_000); // on
        assertEquals(40_000, c.remaining(100_000));
        assertFalse(c.tick(139_999));
        assertTrue(c.tick(140_000), "rings once");
        assertFalse(c.tick(140_050));
        assertEquals(50, c.sinceRang(140_050));
        assertFalse(c.set());
        c.press(200_000, 120_000); // again, with the length set by then
        assertEquals(120_000, c.remaining(200_000));
        assertEquals(-1, c.sinceRang(200_000));
        c.reset();
        assertFalse(c.set());
    }

    @Test
    void afkAfterNoInput() {
        Afk a = new Afk();
        a.input(1000);
        assertFalse(a.away(1000 + 299_999, 300_000));
        assertTrue(a.away(1000 + 300_000, 300_000));
        assertEquals(0f, a.fade(1000 + 300_000, 300_000));
        assertEquals(0.5f, a.fade(1000 + 300_500, 300_000), 1e-4f);
        assertEquals(1f, a.fade(1000 + 400_000, 300_000));
        assertEquals(399_000, a.awayFor(400_000));
        a.input(400_000);
        assertFalse(a.away(400_001, 300_000), "back at the first key");
        assertEquals(0f, a.fade(400_001, 300_000));
    }

    // ───────────── Lista zadań ─────────────

    @Test
    void toDoListPerWorld() throws Exception {
        Path dir = Files.createTempDirectory("hammer-todo");
        Todo.load(dir);
        assertTrue(Todo.of("sp:Dom").isEmpty());
        assertTrue(Todo.add("sp:Dom", "  Zbierz   32 żelaza  "));
        assertTrue(Todo.add("sp:Dom", "Zbuduj dom"));
        assertFalse(Todo.add("sp:Dom", "   "), "nothing typed");
        assertTrue(Todo.add("mc.serwer.pl", "Kup działkę"));
        assertEquals("Zbierz 32 żelaza", Todo.of("sp:Dom").get(0).text);
        assertEquals(2, Todo.open("sp:Dom"));
        Todo.toggle(Todo.of("sp:Dom").get(0));
        assertEquals(1, Todo.open("sp:Dom"));
        assertEquals(Todo.MAX_TEXT, Todo.clean("a".repeat(100)).length());
        assertEquals("ab", Todo.clean("a\nb\u0000"), "no line breaks or control characters");
        for (int i = 0; i < 20; i++) Todo.add("sp:Dom", "zadanie " + i);
        assertEquals(Todo.LIMIT, Todo.of("sp:Dom").size(), "at most a dozen");
        Todo.save();
        // read again: the same lists
        Todo.load(dir);
        assertEquals(Todo.LIMIT, Todo.of("sp:Dom").size());
        assertTrue(Todo.of("sp:Dom").get(0).done);
        assertEquals("Kup działkę", Todo.of("mc.serwer.pl").get(0).text);
        assertEquals(1, Todo.clearDone("sp:Dom"));
        Todo.remove("mc.serwer.pl", Todo.of("mc.serwer.pl").get(0));
        assertTrue(Todo.of("mc.serwer.pl").isEmpty());
        // a broken file is an empty list, never an error
        Files.writeString(dir.resolve("hammerclient").resolve("todo.json"), "{\"sp:Dom\": [1, {\"text\": 5}, null, \"x\"], \"a\": 3");
        Todo.load(dir);
        assertTrue(Todo.of("sp:Dom").isEmpty());
        Files.writeString(dir.resolve("hammerclient").resolve("todo.json"), "{\"sp:Dom\": [null, {\"text\": \"zostaje\"}, {\"text\": \"  \"}, {\"done\": true}], \"pusty\": null}");
        Todo.load(dir);
        assertEquals(1, Todo.of("sp:Dom").size());
        assertEquals("zostaje", Todo.of("sp:Dom").get(0).text);
        Todo.load(Files.createTempDirectory("hammer-todo-empty"));
    }

    // ───────────── Pasek kompasu, Dzień świata ─────────────

    @Test
    void compassBearings() {
        assertEquals(180f, Compass.bearing(0f), "yaw 0 looks south");
        assertEquals(0f, Compass.bearing(180f), "north");
        assertEquals(270f, Compass.bearing(90f), "west");
        assertEquals(90f, Compass.bearing(-90f), "east");
        assertEquals(0f, Compass.bearingTo(0, -10), 1e-4f, "a point to the north (−z)");
        assertEquals(90f, Compass.bearingTo(10, 0), 1e-4f, "east (+x)");
        assertEquals(180f, Compass.bearingTo(0, 10), 1e-4f);
        assertEquals(270f, Compass.bearingTo(-10, 0), 1e-4f);
        assertEquals(20f, Compass.side(10f, 350f), 1e-4f, "across north: 20° to the right");
        assertEquals(-20f, Compass.side(350f, 10f), 1e-4f);
        assertEquals(-180f, Compass.side(180f, 0f), 1e-4f);
        // on the strip: the middle for straight ahead, the edges for the ends of what it shows
        assertEquals(50f, Compass.onStrip(0f, 100f), 1e-4f);
        assertEquals(75f, Compass.onStrip(Compass.VISIBLE / 4f, 100f), 1e-4f);
        assertEquals(94f, Compass.onStrip(Compass.VISIBLE / 2f, 100f), 1e-4f, "kept a little inside the strip");
        assertEquals(6f, Compass.onStrip(-Compass.VISIBLE / 2f, 100f), 1e-4f);
    }

    @Test
    void worldDayAndNight() {
        assertEquals(1, InfoHuds.Day.number(0), "the first day");
        assertEquals(42, InfoHuds.Day.number(24000L * 41 + 6000));
        assertFalse(InfoHuds.Day.night(6000));
        assertTrue(InfoHuds.Day.night(13000));
        assertTrue(InfoHuds.Day.night(22999));
        assertFalse(InfoHuds.Day.night(23000));
        assertEquals(350, InfoHuds.Day.secondsUntilChange(6000), "noon: 7000 ticks to night");
        assertEquals(500, InfoHuds.Day.secondsUntilChange(24000L * 3 + 13000), "night falls: 10000 ticks to morning");
        assertEquals(700, InfoHuds.Day.secondsUntilChange(23000), "morning: the whole day ahead");
        assertEquals(0, InfoHuds.Day.moonPhase(0));
        assertEquals(1, InfoHuds.Day.moonPhase(24000));
        assertEquals(0, InfoHuds.Day.moonPhase(24000L * 8));
    }

    // ───────────── Tryb foto: the filters ─────────────

    @Test
    void photoFiltersKeepGreyGreyAndTintTheRest() {
        assertEquals("photo_none", PhotoMode.FILTERS[0]);
        float[] grey = {0.5f, 0.5f, 0.5f}, red = {0.8f, 0.2f, 0.2f};
        assertArrayEquals(grey, PhotoMode.through(0, grey), 1e-5f);
        assertArrayEquals(red, PhotoMode.through(0, red), 1e-5f, "no filter changes nothing");
        int vivid = index("photo_vivid"), warm = index("photo_warm"), cool = index("photo_cool"), sepia = index("photo_sepia"), mono = index("photo_mono");
        assertArrayEquals(grey, PhotoMode.through(vivid, grey), 1e-4f, "more colour leaves grey alone");
        float[] v = PhotoMode.through(vivid, red);
        assertTrue(v[0] > red[0] && v[1] < red[1], "red gets redder");
        float[] m = PhotoMode.through(mono, red);
        assertEquals(m[0], m[1], 1e-5f);
        assertEquals(m[1], m[2], 1e-5f);
        float[] w = PhotoMode.through(warm, grey), c = PhotoMode.through(cool, grey), s = PhotoMode.through(sepia, grey);
        assertTrue(w[0] > w[2], "warm: more red than blue");
        assertTrue(c[2] > c[0], "cool: more blue than red");
        assertTrue(s[0] > s[1] && s[1] > s[2], "sepia: brown");
        for (int i = 0; i < PhotoMode.FILTERS.length; i++) {
            for (float[] in : new float[][] {{0, 0, 0}, {1, 1, 1}, {1, 0, 0}, {0, 1, 0}, {0, 0, 1}}) {
                for (float out : PhotoMode.through(i, in)) assertTrue(out >= 0f && out <= 1f, PhotoMode.FILTERS[i]);
            }
            assertTrue(Lang.has("option." + PhotoMode.FILTERS[i]), PhotoMode.FILTERS[i]);
        }
    }

    private static int index(String filter) {
        for (int i = 0; i < PhotoMode.FILTERS.length; i++) if (PhotoMode.FILTERS[i].equals(filter)) return i;
        throw new AssertionError(filter);
    }

    @Test
    void theEffectFilesHoldTheFiltersNumbers() throws Exception {
        // versions/…/post_effect/photo_<name>.json are written by tools/gen_photo_filters.py from the same numbers
        Path effects = Path.of("..", "versions", "src", "main", "resources", "assets", "hammerclient", "post_effect");
        for (int i = 1; i < PhotoMode.FILTERS.length; i++) {
            Path file = effects.resolve(PhotoMode.FILTERS[i] + ".json");
            assertTrue(Files.exists(file), file + " – every filter but the first has its effect");
            JsonObject pass = JsonParser.parseString(Files.readString(file)).getAsJsonObject().getAsJsonArray("passes").get(0).getAsJsonObject();
            assertEquals("hammerclient:post/photo", pass.get("fragment_shader").getAsString());
            JsonArray rows = pass.getAsJsonObject("uniforms").getAsJsonArray("PhotoConfig");
            float[][] look = PhotoMode.look(i);
            String[] names = {"Red", "Green", "Blue"};
            for (int r = 0; r < 3; r++) {
                JsonObject row = rows.get(r).getAsJsonObject();
                assertEquals(names[r], row.get("name").getAsString());
                for (int c = 0; c < 3; c++) assertEquals(look[r][c], row.getAsJsonArray("value").get(c).getAsFloat(), 2e-5f, PhotoMode.FILTERS[i] + " " + names[r] + "[" + c + "]");
            }
        }
        assertFalse(Files.exists(effects.resolve("photo_none.json")));
        assertTrue(Files.readString(effects.resolve("..").resolve("shaders").resolve("post").resolve("photo.fsh")).contains("PhotoConfig"));
    }
}
