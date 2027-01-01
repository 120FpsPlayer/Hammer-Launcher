package pl.hammershop.client.core;

import com.google.gson.JsonObject;
import pl.hammershop.client.Hammer;
import pl.hammershop.client.api.Platform;
import pl.hammershop.client.ui.Draw;
import pl.hammershop.client.ui.Font;
import pl.hammershop.client.ui.Theme;
import pl.hammershop.client.ui.Ui;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.Arrays;

/**
 * The FPS test the launcher starts: with -Dhammerclient.benchmark=&lt;seconds&gt; the client waits until the world has
 * loaded, measures every frame for that long (slowly turning the camera in singleplayer so the whole surroundings
 * are drawn), writes the result to config/hammerclient/benchmark.json and – with -Dhammerclient.benchmark.quit=true
 * – closes the game.
 *
 * Only frames of a game in front count: behind another window the game slows itself down (our „Mniej FPS w tle”, Dynamic FPS),
 * and a player who clicked back into the launcher got a result of a few FPS. The test stops while the game is behind and says
 * so ({@link #WAIT} seconds in all, then it measures anyway and the result carries „behind”). Nobody touches the mouse during a
 * test either, and the game's own limit of 30 FPS after a minute without input would come into the middle of it: see
 * FramerateMixin and {@link pl.hammershop.client.Hammer#framerateLimit}.
 */
public final class Benchmark {
    private static final int SECONDS = seconds(System.getProperty("hammerclient.benchmark"));
    private static final boolean QUIT = Boolean.parseBoolean(System.getProperty("hammerclient.benchmark.quit", "false"));
    /** Time for the chunks around the player to load before measuring starts. */
    private static final float WARMUP = number("hammerclient.benchmark.warmup", 6f);
    /** Several settings taking turns in this one game ({@link BenchPlan}); null for the ordinary test. */
    private static final BenchPlan PLAN = BenchPlan.parse(System.getProperty("hammerclient.benchmark.plan"), number("hammerclient.benchmark.slice", 3f),
            number("hammerclient.benchmark.settle", 0.6f), (int) number("hammerclient.benchmark.rounds", 4f));
    /** Frames longer than this (ms) are written to the log one by one, for whoever looks for what makes them long. */
    private static final float SLOW = number("hammerclient.benchmark.slow", Float.MAX_VALUE);
    private static final boolean STILL = Boolean.parseBoolean(System.getProperty("hammerclient.benchmark.still", "false"));
    /** How long the test waits for the game to come to the front, all pauses together. */
    static final float WAIT = 45f;
    /** Frames right after it came back do not count: the first ones still belong to the slow game. */
    private static final long CALM = 700_000_000L;

    private static long worldSince;
    private static long startedAt;
    private static long last;
    private static float[] times = new float[4096];
    private static int count;
    private static boolean done;
    private static String result;
    private static long resultAt;
    private static final Front FRONT = new Front();

    private Benchmark() {
    }

    public static int seconds(String value) {
        if (value == null || value.isBlank()) return 0;
        try {
            int s = Integer.parseInt(value.trim());
            return s <= 0 ? 0 : Math.max(5, Math.min(180, s));
        } catch (NumberFormatException e) {
            return 0;
        }
    }

    private static float number(String property, float usual) {
        try {
            return Float.parseFloat(System.getProperty(property, String.valueOf(usual)));
        } catch (NumberFormatException e) {
            return usual;
        }
    }

    /** A test was asked for and has not finished yet. */
    public static boolean running() {
        return Tuner.running() || SECONDS > 0 && !done;
    }

    private static String shown;
    private static float progress;

    /**
     * Every frame of the game while in a world – once for each picture on the screen, wherever the HUD is drawn: a mod that draws
     * the HUD less often than the world (Gnetum, 60 times a second) made the test show 58 FPS in a game that ran at 500.
     */
    public static void frame(Platform p) {
        if (SECONDS <= 0) return;
        long now = System.nanoTime();
        if (done) {
            shown = result != null && now - resultAt < 9_000_000_000L ? result : null;
            progress = 1f;
            return;
        }
        if (worldSince == 0) {
            worldSince = now;
            last = now;
            p.testing(true);
            return;
        }
        float dt = (now - last) / 1e9f;
        last = now;
        float inWorld = (now - worldSince) / 1e9f;
        if (inWorld < WARMUP) {
            say(Lang.t("benchmark.warmup"), inWorld / WARMUP);
            return;
        }
        if (!FRONT.counts(p.windowActive(), now, dt)) {
            if (startedAt != 0) startedAt += (long) (dt * 1e9f); // (the clock of the test stands still meanwhile)
            say(Lang.t(FRONT.away ? "benchmark.behind" : "benchmark.warmup"), FRONT.away ? 1f - FRONT.waited / WAIT : 1f);
            return;
        }
        if (startedAt == 0) {
            startedAt = now;
            Log.info("Test FPS: mierzę");
            return;
        }
        if (dt > 0) {
            if (count == times.length) times = Arrays.copyOf(times, count * 2);
            times[count++] = dt;
            if (dt * 1000f > SLOW) {
                java.time.Instant t = java.time.Instant.now();
                Log.info("Test FPS: wolna klatka " + Math.round(dt * 10_000f) / 10f + " ms, koniec " + t.getEpochSecond() + "." + String.format("%06d", t.getNano() / 1000));
            }
        }
        if (p.game().singleplayer() && !STILL) p.turnPlayer(dt * 360f / (PLAN != null ? 12 : SECONDS));
        float elapsed = (now - startedAt) / 1e9f;
        if (PLAN != null) {
            say(Lang.t("benchmark.running", (int) Math.ceil(Math.max(0, PLAN.seconds() - elapsed))), elapsed / PLAN.seconds());
            if (PLAN.frame(p, dt)) {
                for (String line : PLAN.lines()) Log.info("Test FPS – " + line);
                finish(p, elapsed);
            }
            return;
        }
        say(Lang.t("benchmark.running", (int) Math.ceil(Math.max(0, SECONDS - elapsed))), elapsed / SECONDS);
        if (elapsed >= SECONDS) finish(p, elapsed);
    }

    private static void say(String text, float share) {
        shown = text;
        progress = share;
    }

    /** With the HUD: how far the test is, then its result for a few seconds. */
    public static void render(Draw d) {
        if (Tuner.running()) {
            float[] at = Tuner.progress();
            banner(d, Lang.t("tuner.running", (int) Math.ceil(at[1])), at[0]);
            return;
        }
        if (SECONDS <= 0) return;
        if (startedAt != 0 && !done) huds++;
        if (shown != null) banner(d, shown, progress);
    }

    /** How many times the HUD was drawn while the frames were counted. */
    private static int huds;

    /** Is the game in front, so that this frame counts? */
    static final class Front {
        /** Seconds the test has waited so far. */
        float waited;
        /** It waits right now. */
        boolean away;
        /** The waiting is used up and the game was still behind: the result is lower than the game really runs. */
        boolean behind;
        private long calmUntil;

        boolean counts(boolean front, long now, float dt) {
            away = !front && waited < WAIT;
            if (away) {
                waited += dt;
                calmUntil = now + CALM;
                return false;
            }
            if (!front) behind = true;
            return now >= calmUntil;
        }
    }

    /** {average, 1% low, lowest, highest} frames per second of these frame times (seconds each). */
    public static double[] summary(float[] frameTimes, int n) {
        if (n <= 0) return new double[] {0, 0, 0, 0};
        float[] sorted = Arrays.copyOf(frameTimes, n);
        Arrays.sort(sorted);
        double sum = 0;
        for (float t : sorted) sum += t;
        int worst = Math.max(1, n / 100);
        double worstSum = 0;
        for (int i = n - worst; i < n; i++) worstSum += sorted[i];
        return new double[] {n / sum, worst / worstSum, 1.0 / sorted[n - 1], 1.0 / sorted[0]};
    }

    private static double round1(double v) {
        return Math.round(v * 10.0) / 10.0;
    }

    private static void finish(Platform p, float elapsed) {
        done = true;
        p.testing(false);
        double[] s = summary(times, count);
        if (elapsed > 0) Log.info("Test FPS: HUD rysowany " + Math.round(huds / elapsed) + " razy na sekundę");
        JsonObject o = new JsonObject();
        o.addProperty("version", Hammer.version());
        o.addProperty("mc", p.minecraftVersion());
        o.addProperty("seconds", round1(elapsed));
        o.addProperty("frames", count);
        o.addProperty("avg", round1(s[0]));
        o.addProperty("low1", round1(s[1]));
        o.addProperty("min", round1(s[2]));
        o.addProperty("max", round1(s[3]));
        if (FRONT.behind) o.addProperty("behind", true);
        o.addProperty("finishedAt", System.currentTimeMillis());
        try {
            Path dir = p.configDir().resolve("hammerclient");
            Files.createDirectories(dir);
            Path tmp = dir.resolve("benchmark.json.tmp");
            Files.writeString(tmp, o.toString(), StandardCharsets.UTF_8);
            Files.move(tmp, dir.resolve("benchmark.json"), StandardCopyOption.REPLACE_EXISTING);
        } catch (Exception e) {
            Log.warn("Nie udało się zapisać wyniku testu FPS", e);
        }
        Log.info("Test FPS: średnio " + round1(s[0]) + ", 1% low " + round1(s[1]) + ", klatek " + count);
        result = Lang.t("benchmark.result", Math.round(s[0]), Math.round(s[1]));
        resultAt = System.nanoTime();
        if (QUIT) p.quit();
    }

    private static final pl.hammershop.client.ui.Sketch SKETCH = new pl.hammershop.client.ui.Sketch();
    private static final pl.hammershop.client.ui.SketchBook BOOK = new pl.hammershop.client.ui.SketchBook();
    private static String painted;
    private static long paintedAt;

    /** Drawn anew four times a second only: the line that says how fast the game is must not make it slower. */
    private static void banner(Draw d, String text, float progress) {
        if (!Hammer.platform().keepsHud()) {
            paint(d, text, progress);
            return;
        }
        long now = System.nanoTime();
        String as = text + d.g.width() + "x" + d.g.height() + "@" + d.g.guiScale() + d.g.glass();
        if (!as.equals(painted) || now - paintedAt > 250_000_000L) {
            painted = as;
            paintedAt = now;
            paint(new Draw(SKETCH.begin(d.g)), text, progress);
            BOOK.compose(java.util.List.of(SKETCH));
        }
        BOOK.draw(d.g);
    }

    private static void paint(Draw d, String text, float progress) {
        float s = Ui.uiScale(d.g);
        d.push();
        d.scale(s);
        float w = d.g.width() / s;
        float tw = d.textWidth(text, 9, Font.BOLD);
        float cw = tw + 52;
        float x = (w - cw) / 2f;
        float y = 64; // below the top-centre HUD stack (compass, target)
        d.shadow(x, y, cw, 30, 10, 0x73000000);
        d.panel(x, y, cw, 30, 9, 0xEB140E08, Draw.alpha(Theme.accent(), 0.7f));
        d.icon("fps", x + 11, y + 8, 13, Theme.accent());
        d.textIn(text, x + 32, y, 27, 9, Theme.TEXT, Font.BOLD);
        d.rrect(x + 10, y + 25, (cw - 20) * Math.max(0f, Math.min(1f, progress)), 1.5f, 0.75f, Theme.accent());
        d.pop();
    }
}
