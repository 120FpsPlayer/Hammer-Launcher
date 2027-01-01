package pl.hammershop.client.core;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import pl.hammershop.client.Hammer;
import pl.hammershop.client.api.Platform;
import pl.hammershop.client.module.Module;
import pl.hammershop.client.module.Modules;
import pl.hammershop.client.module.feature.Perf;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * „Dostrój do mojego komputera”. Presets guess from the name of a graphics card; this one looks. The settings take turns in
 * the game that runs, on the player's own computer and in the place they stand in, each against the same picture a moment
 * before ({@link BenchPlan}) – and only what really brings frames is taken, the least missed first, until the goal is
 * reached. The view distance comes last, a step at a time. In the end the old settings and the new ones take turns once more,
 * so what the player reads („82 → 118 FPS”) was measured and not worked out. „Cofnij” gives everything back.
 */
public final class Tuner {
    /** One thing to try. loss: how much the picture loses, 1 (hardly seen) … 9. */
    public record Lever(String id, int loss, Map<String, String> set) {
    }

    /** What it brought: the share of the frame's time it saves, and how sure that is (the error of the mean). */
    public record Found(Lever lever, double gain, double error) {
        boolean real() {
            return gain >= 0.012 && gain >= 1.5 * error;
        }
    }

    /** How it ended. before / after: {average, 1% low}; old: what the changed settings were. */
    public record Result(int goal, double[] before, double[] after, List<Found> taken, List<Found> useless, Map<String, String> old, Map<String, String> now) {
        public boolean changed() {
            return !now.isEmpty();
        }

        public boolean reached() {
            return goal <= 0 || after[0] >= goal * 0.97;
        }
    }

    /** As fast as it goes, whatever it looks like. */
    public static final int MOST = 0;
    private static final int TRY_ROUNDS = 3, CHECK_ROUNDS = 3;
    private static final float TRY = 1.5f, SETTLE = 0.6f, VIEW = 2.2f, VIEW_SETTLE = 1.4f, CHECK = 2f;
    /** The view never gets shorter than this by itself (chunks): with a goal, and for every frame there is. */
    static final int SHORTEST = 6, SHORTEST_MOST = 5;
    /** What is predicted from single numbers comes out a little worse together. */
    private static final double ROOM = 1.06;

    private enum Phase { TRY, VIEW, CHECK }

    private final int goal;
    private final Map<String, String> was;
    private final List<Lever> levers;
    private final boolean solo;
    private Phase phase = Phase.TRY;
    private BenchPlan plan;
    private final float all;
    private float done, clock;
    private List<Found> found = List.of();
    private List<Found> taken = List.of();
    private int view;
    private long last;
    private Result result;

    private static Tuner running;
    private static Result lately;
    private static boolean news;
    /** The launcher's „Dostrój do mojego komputera” started this game: the goal; null = an ordinary game. */
    private static final Integer AUTO = Integer.getInteger("hammerclient.tune");
    /** Time for the world to come in and for Java to warm up before the launcher's tuning begins. */
    private static final float AUTO_AFTER = Integer.getInteger("hammerclient.tune.after", 20);
    private static float inWorld;
    private static boolean autoDone;

    Tuner(int goal, Map<String, String> was, List<Lever> levers, boolean solo) {
        this.goal = goal;
        this.was = was;
        this.levers = levers;
        this.solo = solo;
        view = number(was.get("renderDistance"), 0);
        List<BenchPlan.Turn> turns = new ArrayList<>();
        turns.add(new BenchPlan.Turn("teraz", open(Map.of())));
        for (Lever l : levers) turns.add(new BenchPlan.Turn(l.id, open(l.set)));
        plan = new BenchPlan(turns, TRY, SETTLE, TRY_ROUNDS);
        all = plan.seconds() + 5 * (VIEW + VIEW_SETTLE) + CHECK_ROUNDS * 2 * (CHECK + 1.2f);
    }

    // ───────────── from outside ─────────────

    public static boolean running() {
        return running != null;
    }

    /** The last result of this game, until something else is tuned or it is taken back. */
    public static Result lately() {
        return lately;
    }

    /** Begins here and now; false when there is nothing to measure (no world, no settings to read). */
    public static boolean start(Platform p, int goal) {
        if (running != null || !p.game().inWorld()) return false;
        Map<String, String> was = p.videoNow();
        if (was.isEmpty()) return false;
        boolean solo = p.game().singleplayer();
        running = new Tuner(goal, was, levers(was, solo, ours()), solo);
        lately = null;
        p.testing(true);
        Log.info("Dostrajanie: cel " + (goal <= 0 ? "jak najwięcej" : goal + " FPS") + ", teraz " + was);
        return true;
    }

    /** Everything as it was before; also when the world is left in the middle of it. */
    public static void cancel(Platform p) {
        if (running == null) return;
        running.plan.stop(p);
        running = null;
        p.testing(false);
        Log.info("Dostrajanie przerwane – ustawienia bez zmian");
    }

    /** „Cofnij”: the settings from before the last tuning. */
    public static void undo(Platform p) {
        Result r = lately;
        lately = null;
        if (r == null) return;
        keep(p, r.old);
    }

    /** A result nobody has seen yet (once). */
    public static Result news() {
        if (!news) return null;
        news = false;
        return lately;
    }

    /** Once a frame. */
    public static void frame(Platform p, float passed) {
        if (AUTO != null && !autoDone && running == null && p.windowActive() && (inWorld += passed) >= AUTO_AFTER) {
            autoDone = true;
            if (!start(p, AUTO)) p.quit();
        }
        Tuner t = running;
        if (t == null) return;
        long now = System.nanoTime();
        float dt = t.last == 0 ? 0 : (now - t.last) / 1e9f;
        t.last = now;
        if (dt <= 0 || dt > 1) return;
        if (!p.windowActive()) return; // (behind another window the game slows itself down: the clock stands still)
        if (t.solo) p.turnPlayer(dt * 360f / 12);
        if (!t.step(p, dt)) return;
        running = null;
        p.testing(false);
        lately = t.result;
        t.report(p);
        if (AUTO != null) p.quit(); // (the launcher tells what came of it)
        else news = true;
    }

    /** {0–1, seconds left}. */
    public static float[] progress() {
        Tuner t = running;
        if (t == null) return new float[] {1, 0};
        float d = Math.min(t.all, t.done + t.clock);
        return new float[] {d / t.all, t.all - d};
    }

    // ───────────── the way through ─────────────

    /** true = the end. */
    boolean step(Platform p, float dt) {
        clock += dt;
        if (!plan.frame(p, dt)) return false;
        done += plan.seconds();
        clock = 0;
        switch (phase) {
            case TRY -> {
                found = measured(plan, levers);
                double base = plan.turns.get(0).summary()[0];
                taken = choose(found, base, goal);
                for (String line : plan.lines()) Log.info("Dostrajanie – " + line);
                double hoped = base / rest(taken);
                int shortest = goal <= 0 ? SHORTEST_MOST : SHORTEST;
                if ((goal <= 0 || hoped < goal * ROOM) && view > shortest) {
                    List<BenchPlan.Turn> turns = new ArrayList<>();
                    for (int v = view; v >= shortest && turns.size() < 6; v -= v > 12 ? 4 : 2) turns.add(new BenchPlan.Turn("widok " + v, open(with(taken, v))));
                    plan = new BenchPlan(turns, VIEW, VIEW_SETTLE, 1);
                    phase = Phase.VIEW;
                } else check();
            }
            case VIEW -> {
                for (String line : plan.lines()) Log.info("Dostrajanie – " + line);
                view = pickView(plan, goal, view);
                check();
            }
            case CHECK -> {
                Map<String, String> now = with(taken, view);
                now.entrySet().removeIf(e -> e.getValue().equals(was.get(e.getKey())));
                double[] before = plan.turns.get(0).summary(), after = plan.turns.get(1).summary();
                for (String line : plan.lines()) Log.info("Dostrajanie – " + line);
                // less than two per cent, all of it together: then the picture stays as it was
                if (after[0] < before[0] * 1.02) {
                    now = new LinkedHashMap<>();
                    taken = List.of();
                    after = before;
                }
                Map<String, String> old = new LinkedHashMap<>();
                for (String k : now.keySet()) old.put(k, was.get(k));
                List<Found> useless = new ArrayList<>(found);
                useless.removeAll(taken);
                useless.removeIf(Found::real);
                keep(p, now);
                result = new Result(goal, new double[] {before[0], before[1]}, new double[] {after[0], after[1]}, taken, useless, old, now);
                return true;
            }
        }
        return false;
    }

    Result result() {
        return result;
    }

    private void check() {
        Map<String, String> now = with(taken, view);
        boolean far = !String.valueOf(view).equals(was.get("renderDistance"));
        List<BenchPlan.Turn> turns = List.of(new BenchPlan.Turn("przedtem", open(Map.of())), new BenchPlan.Turn("teraz", open(now)));
        // (with a longer view the chunks have to come back first)
        plan = new BenchPlan(turns, CHECK, far ? 3f : 0.8f, far ? 2 : CHECK_ROUNDS);
        phase = Phase.CHECK;
    }

    /** A turn without a limit on the frames – or every setting would look the same. */
    private static Map<String, String> open(Map<String, String> set) {
        Map<String, String> out = new LinkedHashMap<>();
        out.put("maxFps", "260");
        out.put("vsync", "false");
        out.put("guard", "0");
        out.putAll(set);
        return out;
    }

    private Map<String, String> with(List<Found> taken, int view) {
        Map<String, String> out = new LinkedHashMap<>();
        for (Found f : taken) out.putAll(f.lever.set);
        if (view > 0 && !String.valueOf(view).equals(was.get("renderDistance"))) out.put("renderDistance", String.valueOf(view));
        return out;
    }

    /** Sets them for good: the game's own options in options.txt, ours in the profile. */
    private static void keep(Platform p, Map<String, String> set) {
        Map<String, String> options = new LinkedHashMap<>();
        for (Map.Entry<String, String> e : set.entrySet()) {
            if (e.getKey().startsWith("m.")) {
                Module m = Modules.byId(e.getKey().substring(2));
                if (m != null) m.setEnabled("1".equals(e.getValue()));
            } else if (e.getKey().equals("world")) {
                if (Modules.worldSize != null) Modules.worldSize.set(number(e.getValue(), 100));
            } else if (e.getKey().equals("glass")) {
                Hammer.config().glassBlur = number(e.getValue(), Hammer.config().glassBlur);
                Hammer.config().markDirty();
            } else options.put(e.getKey(), e.getValue());
        }
        if (!options.isEmpty()) p.gameOptions(options);
    }

    // ───────────── what is tried ─────────────

    /** Our own heavy looks that are on now. */
    private static List<String> ours() {
        List<String> out = new ArrayList<>();
        for (String id : Perf.Turbo.HEAVY) {
            Module m = Modules.byId(id);
            if (m != null && m.enabled()) out.add(id);
        }
        return out;
    }

    /** What makes sense to try, from how the game is set now. */
    static List<Lever> levers(Map<String, String> was, boolean solo, List<String> ours) {
        List<Lever> out = new ArrayList<>();
        String clouds = was.getOrDefault("clouds", "off");
        if (clouds.equals("fancy")) out.add(new Lever("clouds_flat", 1, Map.of("clouds", "fast")));
        if (!clouds.equals("off")) out.add(new Lever("clouds_off", 3, Map.of("clouds", "off")));
        if ("true".equals(was.get("entityShadows"))) out.add(new Lever("shadows", 2, Map.of("entityShadows", "false")));
        int particles = number(was.get("particles"), 2);
        if (particles == 0) out.add(new Lever("particles_fewer", 1, Map.of("particles", "1")));
        if (particles < 2) out.add(new Lever("particles_least", 3, Map.of("particles", "2")));
        double entities = decimal(was.get("entityDistance"));
        if (entities > 0.8) out.add(new Lever("entities_near", 2, Map.of("entityDistance", "0.75")));
        if (entities > 0.55) out.add(new Lever("entities_nearest", 4, Map.of("entityDistance", "0.5")));
        if (solo && number(was.get("simulationDistance"), 0) > 6) out.add(new Lever("simulation", 1, Map.of("simulationDistance", "6")));
        // (the world in fewer pixels and made sharp again, the HUD in all of them: what a slow graphics card feels most)
        int world = number(was.get("world"), 0);
        if (world > 85) out.add(new Lever("world_85", 2, Map.of("world", "85")));
        if (world > 75) out.add(new Lever("world_75", 4, Map.of("world", "75")));
        if (world > 65) out.add(new Lever("world_65", 6, Map.of("world", "65")));
        if (number(was.get("glass"), 0) > 0) out.add(new Lever("glass", 2, Map.of("glass", "0")));
        for (int i = 0; i < Math.min(4, ours.size()); i++) out.add(new Lever("m." + ours.get(i), 4, Map.of("m." + ours.get(i), "0")));
        return out;
    }

    // ───────────── what it brought ─────────────

    /** Every lever against the picture right before and right after it, round by round. */
    static List<Found> measured(BenchPlan plan, List<Lever> levers) {
        List<Found> out = new ArrayList<>();
        float[] base = plan.turns.get(0).slices();
        int all = plan.turns.size();
        for (int i = 0; i < levers.size(); i++) {
            float[] turn = plan.turns.get(i + 1).slices();
            int n = Math.min(base.length, turn.length);
            double[] gains = new double[n];
            for (int r = 0; r < n; r++) {
                // the base lies on both sides of this turn, nearer or further: what drifts is evened out
                int at = BenchPlan.slot(r, i + 1, all), before = -1, after = -1;
                for (int k = 0; k < base.length; k++) {
                    if (BenchPlan.slot(k, 0, all) < at) before = k;
                    else if (after < 0) after = k;
                }
                double b;
                if (before < 0 || after < 0) b = base[before < 0 ? after : before];
                else {
                    int from = BenchPlan.slot(before, 0, all), to = BenchPlan.slot(after, 0, all);
                    b = base[before] + (base[after] - base[before]) * (at - from) / (double) (to - from);
                }
                gains[r] = b > 0 ? 1 - turn[r] / b : 0;
            }
            double mean = Arrays.stream(gains).average().orElse(0), spread = 0;
            for (double g : gains) spread += (g - mean) * (g - mean);
            out.add(new Found(levers.get(i), mean, n > 1 ? Math.sqrt(spread / (n - 1) / n) : 1));
        }
        return out;
    }

    /** The share of the frame's time that is left with all of these. */
    static double rest(List<Found> with) {
        double left = 1;
        for (Found f : with) left *= 1 - Math.max(0, Math.min(0.9, f.gain));
        return left;
    }

    /**
     * What is taken for `goal` FPS (0: all that helps) in a game that runs at `base`: the most frames for the least loss, one of
     * a kind, and nothing more than is needed.
     */
    static List<Found> choose(List<Found> all, double base, int goal) {
        List<Found> real = new ArrayList<>();
        for (Found f : all) if (f.real()) real.add(f);
        if (goal > 0 && base >= goal * ROOM) return List.of();
        real.sort(Comparator.comparingDouble((Found f) -> goal <= 0 ? -f.gain : -f.gain / f.lever.loss));
        List<Found> taken = new ArrayList<>();
        Set<String> keys = new HashSet<>();
        for (Found f : real) {
            if (goal > 0 && base / rest(taken) >= goal * ROOM) break;
            String key = f.lever.set.keySet().iterator().next();
            if (keys.add(key)) taken.add(f);
            else if (goal <= 0 || base / rest(taken) < goal * ROOM) {
                // the same setting once more, a stronger step of it
                for (int i = 0; i < taken.size(); i++) {
                    if (taken.get(i).lever.set.containsKey(key) && f.gain > taken.get(i).gain + 0.005) taken.set(i, f);
                }
            }
        }
        if (goal > 0) {
            // what has become needless goes back, the most visible first
            List<Found> seen = new ArrayList<>(taken);
            seen.sort(Comparator.comparingInt((Found f) -> -f.lever.loss));
            for (Found f : seen) {
                List<Found> without = new ArrayList<>(taken);
                without.remove(f);
                if (base / rest(without) >= goal * ROOM) taken = without;
            }
        }
        return taken;
    }

    /** The longest view that reaches the goal; where none does, the one after which a shorter view hardly helps any more. */
    private static int pickView(BenchPlan plan, int goal, int view) {
        int best = view;
        double first = plan.turns.get(0).summary()[0], bestFps = first;
        for (BenchPlan.Turn t : plan.turns) {
            int v = number(t.set.get("renderDistance"), view);
            double fps = t.summary()[0];
            if (goal > 0 && fps >= goal * ROOM) return v;
            // (two chunks have to bring at least four per cent, or the far land is worth more)
            if (fps > bestFps * (1 + 0.02 * (best - v))) {
                best = v;
                bestFps = fps;
            }
        }
        return best;
    }

    // ───────────── for the launcher ─────────────

    private void report(Platform p) {
        Result r = result;
        JsonObject o = new JsonObject();
        o.addProperty("v", 1);
        o.addProperty("mc", p.minecraftVersion());
        o.addProperty("version", Hammer.version());
        o.addProperty("goal", r.goal);
        o.add("before", pair(r.before));
        o.add("after", pair(r.after));
        o.add("taken", list(r.taken));
        o.add("useless", list(r.useless));
        o.add("old", map(r.old));
        o.add("now", map(r.now));
        o.addProperty("finishedAt", System.currentTimeMillis());
        try {
            Path dir = p.configDir().resolve("hammerclient");
            Files.createDirectories(dir);
            Path tmp = dir.resolve("tuned.json.tmp");
            Files.writeString(tmp, o.toString(), StandardCharsets.UTF_8);
            Files.move(tmp, dir.resolve("tuned.json"), StandardCopyOption.REPLACE_EXISTING);
        } catch (Exception e) {
            Log.warn("Nie udało się zapisać wyniku dostrajania", e);
        }
        Log.info("Dostrajanie gotowe: " + Math.round(r.before[0]) + " → " + Math.round(r.after[0]) + " FPS, zmienione " + r.now);
    }

    private static JsonArray pair(double[] v) {
        JsonArray a = new JsonArray();
        for (double d : v) a.add(new com.google.gson.JsonPrimitive(Math.round(d * 10) / 10.0));
        return a;
    }

    private static JsonArray list(List<Found> found) {
        JsonArray a = new JsonArray();
        for (Found f : found) {
            JsonObject o = new JsonObject();
            o.addProperty("id", f.lever.id);
            o.addProperty("gain", Math.round(f.gain * 1000) / 1000.0);
            a.add(o);
        }
        return a;
    }

    private static JsonObject map(Map<String, String> m) {
        JsonObject o = new JsonObject();
        for (Map.Entry<String, String> e : m.entrySet()) o.addProperty(e.getKey(), e.getValue());
        return o;
    }

    private static int number(String s, int none) {
        try {
            return s == null ? none : (int) Math.round(Double.parseDouble(s));
        } catch (NumberFormatException e) {
            return none;
        }
    }

    private static double decimal(String s) {
        try {
            return s == null ? 0 : Double.parseDouble(s);
        } catch (NumberFormatException e) {
            return 0;
        }
    }
}
