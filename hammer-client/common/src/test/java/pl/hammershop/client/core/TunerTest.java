package pl.hammershop.client.core;

import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import pl.hammershop.client.Hammer;
import pl.hammershop.client.preview.FakePlatform;

import java.nio.file.Files;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** „Dostrój do mojego komputera” on computers that are only numbers: it takes what helps, no more than is needed, and tells the truth. */
class TunerTest {
    static FakePlatform platform;

    @BeforeAll
    static void init() throws Exception {
        platform = new FakePlatform(Files.createTempDirectory("hammer-tuner"));
        Hammer.init(platform);
    }

    private static final Map<String, String> RICH = Map.of("maxFps", "120", "vsync", "true", "renderDistance", "12", "simulationDistance", "12", "entityShadows", "true", "particles", "0", "clouds", "fancy", "entityDistance", "1.0", "glass", "70");

    /** A computer: how long a frame takes with these settings, in ms. */
    interface Computer {
        double frame(Map<String, String> set);
    }

    /** The whole way through, a frame at a time; the settings are in `now`. */
    private static Tuner.Result tune(Computer pc, int goal, double noise) {
        Map<String, String> now = new LinkedHashMap<>(RICH);
        platform.video = now;
        Random random = new Random(11);
        assertTrue(Tuner.start(platform, goal));
        Tuner t = tuner();
        int frames = 0;
        boolean end = false;
        while (!end && frames++ < 400_000) end = step(t, (float) (pc.frame(now) * (1 + noise * (random.nextDouble() * 2 - 1)) / 1000));
        assertTrue(end, "it comes to an end");
        Tuner.Result r = result(t);
        Tuner.cancel(platform);
        platform.video = null;
        for (String k : RICH.keySet()) if (!r.now().containsKey(k) && !k.equals("glass")) assertEquals(RICH.get(k), now.get(k), k + " is as it was");
        for (Map.Entry<String, String> e : r.now().entrySet()) if (!e.getKey().equals("glass")) assertEquals(e.getValue(), now.get(e.getKey()), e.getKey());
        Hammer.config().glassBlur = 70;
        return r;
    }

    private static Tuner tuner() {
        try {
            var f = Tuner.class.getDeclaredField("running");
            f.setAccessible(true);
            return (Tuner) f.get(null);
        } catch (ReflectiveOperationException e) {
            throw new AssertionError(e);
        }
    }

    private static boolean step(Tuner t, float dt) {
        return t.step(platform, dt);
    }

    private static Tuner.Result result(Tuner t) {
        return t.result();
    }

    /** A weak card: clouds and the view cost the most, shadows a little, particles nothing here. */
    private static double weakCard(Map<String, String> s) {
        double ms = 6 + Integer.parseInt(s.get("renderDistance")) * 0.9;
        ms += switch (s.get("clouds")) { case "fancy" -> 2.2; case "fast" -> 1.2; default -> 0; };
        if ("true".equals(s.get("entityShadows"))) ms += 0.5;
        if (Hammer.config().glassBlur > 0) ms += 0.8;
        return ms;
    }

    @Test
    void withAGoalNothingIsTakenThatIsNotNeeded() {
        Tuner.Result r = tune(TunerTest::weakCard, 50, 0.04);
        assertTrue(r.reached(), r.toString());
        assertTrue(r.before()[0] > 46 && r.before()[0] < 52, "before: " + r.before()[0]);
        assertFalse(r.now().containsKey("renderDistance"), "the far land stays: " + r.now());
        assertTrue(r.now().size() <= 2, "a little is enough: " + r.now());
        assertTrue(r.taken().stream().noneMatch(f -> f.lever().id().startsWith("particles")), "particles bring nothing here");
    }

    @Test
    void aHigherGoalShortensTheViewToo() {
        Tuner.Result r = tune(TunerTest::weakCard, 75, 0.04);
        assertTrue(r.reached(), r.toString());
        int view = Integer.parseInt(r.now().get("renderDistance"));
        assertTrue(view >= 6 && view <= 8, "as far as it goes: " + view);
        assertEquals("12", r.old().get("renderDistance"));
    }

    @Test
    void everyFrameThereIs() {
        Tuner.Result r = tune(TunerTest::weakCard, Tuner.MOST, 0.04);
        assertEquals("off", r.now().get("clouds"));
        assertEquals("false", r.now().get("entityShadows"));
        assertEquals("0", r.now().get("glass"));
        assertFalse(r.now().containsKey("particles"), "what brings nothing stays nice: " + r.now());
        assertTrue(r.after()[0] > r.before()[0] * 1.3, r.before()[0] + " → " + r.after()[0]);
    }

    /** A card that is slow at filling pixels: the world in fewer of them is what helps – and it is what is kept, in our own switch. */
    @Test
    void theWorldInFewerPixels() {
        Map<String, String> now = new LinkedHashMap<>(RICH);
        now.put("world", "100");
        platform.video = now;
        var size = pl.hammershop.client.module.Modules.worldSize;
        size.setEnabled(false);
        assertTrue(Tuner.start(platform, 60));
        Tuner t = tuner();
        boolean end = false;
        int asked = 0;
        for (int i = 0; i < 400_000 && !end; i++) {
            double s = Hammer.worldScale();
            if (s < 1) asked++;
            end = step(t, (float) ((3 + 16 * s * s) / 1000));
        }
        assertTrue(end && asked > 100);
        Tuner.Result r = result(t);
        Tuner.cancel(platform);
        platform.video = null;
        assertTrue(r.reached(), r.toString());
        assertEquals("85", r.now().get("world"), "no more than is needed: " + r.now());
        assertEquals("100", r.old().get("world"));
        assertEquals(0.85f, size.scale(), 1e-6, "the module holds it from now on");
        assertEquals(0.86f, Hammer.worldScale(), 1e-6, "in steps of two per cent, so the picture is not made anew for nothing");
        size.set(100);
        assertFalse(size.enabled(), "taken back: the module is off again");
        assertEquals(1f, Hammer.worldScale());
    }

    /** The launcher's „Słaby komp / laptop”: three quarters by itself – until the player says something else here. */
    @Test
    void theWeakModeDrawsTheWorldSmaller() {
        var size = pl.hammershop.client.module.Modules.worldSize;
        Boolean was = size.data().enabled;
        try {
            size.data().enabled = null;
            size.resetSettings();
            size.data().enabled = null;
            assertEquals(1f, Hammer.worldScale());
            Hammer.config().turbo = true;
            assertTrue(size.enabled());
            assertEquals(0.76f, Hammer.worldScale(), 1e-6);
            size.set(100);
            assertEquals(1f, Hammer.worldScale(), "switched off by hand it stays off");
        } finally {
            Hammer.config().turbo = false;
            size.data().enabled = was;
        }
    }

    /** The game itself gets slower the whole time (chunks come in, the sun sets): no setting is praised or blamed for that. */
    @Test
    void whatDriftsIsNotTakenForAGain() {
        for (double drift : new double[] {0.3, -0.2}) {
            int[] n = {0};
            Tuner.Result r = tune(s -> 10 * (1 + drift * Math.min(1, n[0]++ / 5000.0)), Tuner.MOST, 0.03);
            assertFalse(r.changed(), drift + ": " + r.now());
        }
    }

    @Test
    void theTurnsGoThereAndBack() {
        List<Integer> row = new ArrayList<>();
        for (int at = 0; at < 9; at++) for (int r = 0; r < 3; r++) for (int t = 0; t < 3; t++) if (BenchPlan.slot(r, t, 3) == at) row.add(t);
        assertEquals(List.of(0, 1, 2, 2, 1, 0, 0, 1, 2), row);
    }

    @Test
    void aComputerThatIsFastEnoughStaysAsItIs() {
        Tuner.Result r = tune(s -> 4, 144, 0.1);
        assertFalse(r.changed(), r.now().toString());
        assertTrue(r.reached());
        assertTrue(r.taken().isEmpty());
    }

    @Test
    void whatTheProcessorHoldsBackIsSaidHonestly() {
        // the server's or the processor's 18 ms, whatever is drawn
        Tuner.Result r = tune(s -> Math.max(18, weakCard(s) * 0.7), 120, 0.05);
        assertFalse(r.reached());
        assertFalse(r.changed(), "nothing is taken for nothing: " + r.now());
        assertEquals(r.before()[0], r.after()[0], 1e-6);
    }

    /** The game may be closed in the middle of it, or killed: what it was only trying out must never be what is kept. */
    @Test
    void nothingIsWrittenWhileSettingsAreOnlyTried() throws Exception {
        platform.video = new LinkedHashMap<>(RICH);
        Hammer.config().glassBlur = 70;
        Hammer.config().save();
        java.nio.file.Path file;
        try (var all = Files.walk(platform.configDir())) {
            file = all.filter(f -> f.getFileName().toString().equals("hammerclient.json")).findFirst().orElseThrow();
        }
        String before = Files.readString(file);
        assertTrue(Tuner.start(platform, 0));
        Tuner t = tuner();
        boolean tried = false;
        for (int i = 0; i < 20_000 && !tried; i++) {
            step(t, 0.01f);
            tried = Hammer.config().glassBlur == 0;
        }
        assertTrue(tried, "the glass is switched off for a moment");
        Hammer.config().save();
        assertEquals(before, Files.readString(file), "the file is as it was");
        Tuner.cancel(platform);
        platform.video = null;
        Hammer.config().glassBlur = 65;
        Hammer.config().save();
        assertTrue(Files.readString(file).contains("65"), "and afterwards it is written again");
        Hammer.config().glassBlur = 70;
        Hammer.config().save();
    }

    @Test
    void stoppedInTheMiddleAllIsAsItWas() {
        Map<String, String> now = new LinkedHashMap<>(RICH);
        platform.video = now;
        assertTrue(Tuner.start(platform, 60));
        Tuner t = tuner();
        for (int i = 0; i < 900; i++) step(t, 0.01f);
        assertFalse(now.equals(RICH), "a setting is being tried");
        assertFalse(Tuner.start(platform, 60), "one at a time");
        Tuner.cancel(platform);
        assertEquals(RICH, now);
        assertEquals(70, Hammer.config().glassBlur);
        assertFalse(Tuner.running());
        platform.video = null;
    }

    @Test
    void onlyWhatMakesSenseIsTried() {
        List<String> ids = new ArrayList<>();
        for (Tuner.Lever l : Tuner.levers(Map.of("clouds", "off", "entityShadows", "false", "particles", "2", "entityDistance", "0.5", "renderDistance", "8", "simulationDistance", "12"), false, List.of("sky"))) ids.add(l.id());
        assertEquals(List.of("m.sky"), ids, "the rest is as light as it gets, and the server's distance is not ours");
        assertTrue(Tuner.levers(RICH, true, List.of()).size() >= 8);
    }
}
