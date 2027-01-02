package pl.hammershop.client.core;

import pl.hammershop.client.Hammer;
import pl.hammershop.client.api.Platform;
import pl.hammershop.client.module.Module;
import pl.hammershop.client.module.Modules;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * An FPS test of several settings in one game: they take turns – a few seconds each, round after round – so that the same
 * world, the same warmed-up Java and the same moment stand behind every number. Two starts of the game differ by a fifth
 * from each other; two turns in one game by a percent or two.
 *
 * A plan is text: {@code "teraz; bez-hud: hud=0; fov110: fov=110; widok8: renderDistance=8"}. What a turn does not name is as
 * the player has it. Keys: {@code hud} (0 / 1), {@code guard} (the step „Strażnik FPS” stands at), {@code glass} (the blur behind our glass, 0–100), {@code world} (the size of the
 * world's picture in per cent), {@code f5} (the camera: 0 from the
 * eyes, 1 from behind, 2 from the front), {@code m.<id>} (a module of ours, 0 / 1), {@code x.<name>} (a switch of {@link #flag}, for
 * measuring our own code) and every key of {@link Platform#tryOptions}.
 */
public final class BenchPlan {
    /** One turn: its name, what it sets, the frame times it has collected (seconds). */
    public static final class Turn {
        public final String name;
        public final Map<String, String> set;
        float[] times = new float[2048];
        int count;
        /** Where each of its turns began in `times`. */
        private final List<Integer> starts = new ArrayList<>();

        Turn(String name, Map<String, String> set) {
            this.name = name;
            this.set = set;
        }

        void open() {
            starts.add(count);
        }

        /** The mean time of a frame (seconds) in each round. */
        public float[] slices() {
            float[] out = new float[starts.size()];
            for (int i = 0; i < out.length; i++) {
                int from = starts.get(i), to = i + 1 < out.length ? starts.get(i + 1) : count;
                float sum = 0;
                for (int k = from; k < to; k++) sum += times[k];
                out[i] = to > from ? sum / (to - from) : 0;
            }
            return out;
        }

        void add(float dt) {
            if (count == times.length) times = Arrays.copyOf(times, count * 2);
            times[count++] = dt;
        }

        /** {average, 1% low, lowest, highest} frames per second. */
        public double[] summary() {
            return Benchmark.summary(times, count);
        }

        public int frames() {
            return count;
        }
    }

    /** Our own code under test: on unless a turn says otherwise. */
    private static final Map<String, Boolean> FLAGS = new java.util.concurrent.ConcurrentHashMap<>();

    /** Is this piece of ours switched on in the turn that runs (always outside a test)? */
    public static boolean flag(String name) {
        return FLAGS.isEmpty() || FLAGS.getOrDefault(name, true);
    }

    /** A turn runs: what is set now is only being tried. */
    public static boolean running() {
        return !FLAGS.isEmpty();
    }

    public final List<Turn> turns;
    private final float slice;
    private final float settle;
    private final int rounds;
    private int at = -1;
    private int step = -1;
    private int round;
    private float clock;
    private final Map<String, String> changed = new LinkedHashMap<>();
    private Boolean hud;
    private Integer glass;
    private Integer camera;
    private final Map<String, Boolean> modules = new LinkedHashMap<>();

    BenchPlan(List<Turn> turns, float slice, float settle, int rounds) {
        this.turns = turns;
        this.slice = slice;
        this.settle = settle;
        this.rounds = rounds;
    }

    /** null when the text holds no turn. */
    public static BenchPlan parse(String text, float slice, float settle, int rounds) {
        if (text == null || text.isBlank()) return null;
        List<Turn> out = new ArrayList<>();
        for (String part : text.split(";")) {
            if (part.isBlank()) continue;
            int colon = part.indexOf(':');
            Map<String, String> set = new LinkedHashMap<>();
            if (colon >= 0) {
                for (String one : part.substring(colon + 1).split(",")) {
                    int eq = one.indexOf('=');
                    if (eq > 0) set.put(one.substring(0, eq).trim(), one.substring(eq + 1).trim());
                }
            }
            out.add(new Turn((colon >= 0 ? part.substring(0, colon) : part).trim(), set));
        }
        return out.isEmpty() ? null : new BenchPlan(out, Math.max(0.5f, slice), Math.max(0f, settle), Math.max(1, rounds));
    }

    public float seconds() {
        return turns.size() * rounds * (slice + settle);
    }

    /** Where in the whole row turn t of round r stands: every second round goes backwards. */
    static int slot(int r, int t, int turns) {
        return r * turns + ((r & 1) == 0 ? t : turns - 1 - t);
    }

    /** One frame that took `dt` seconds. true = the plan is through (everything is as it was before it). */
    boolean frame(Platform p, float dt) {
        clock += dt;
        if (at >= 0 && clock > settle) turns.get(at).add(dt);
        if (at >= 0 && clock < settle + slice) return false;
        clock = 0;
        undo(p);
        if (++step == turns.size()) {
            step = 0;
            if (++round == rounds) {
                at = -1;
                FLAGS.clear();
                return true;
            }
        }
        // (there and back: what one turn leaves to the next – a fog on its way, chunks still coming in – falls on each of them)
        at = slot(round, step, turns.size()) - round * turns.size();
        turns.get(at).open();
        apply(p, turns.get(at));
        return false;
    }

    /** Stopped in the middle: everything as it was. */
    void stop(Platform p) {
        undo(p);
        at = -1;
        FLAGS.clear();
    }

    private void apply(Platform p, Turn t) {
        Map<String, String> options = new LinkedHashMap<>();
        FLAGS.clear();
        FLAGS.put("", true); // (a test runs: flags are asked for by name)
        for (Map.Entry<String, String> e : t.set.entrySet()) {
            String key = e.getKey(), value = e.getValue();
            boolean on = !"0".equals(value) && !"false".equals(value);
            if (key.equals("hud")) {
                hud = Hammer.config().hudVisible;
                Hammer.config().hudVisible = on;
            } else if (key.equals("guard")) {
                pl.hammershop.client.module.feature.Perf.Guard.forced = Integer.parseInt(value);
            } else if (key.equals("glass")) {
                glass = Hammer.config().glassBlur;
                Hammer.config().glassBlur = Integer.parseInt(value);
            } else if (key.equals("world")) {
                pl.hammershop.client.module.feature.Perf.WorldSize.forced = Integer.parseInt(value);
            } else if (key.equals("f5")) {
                camera = p.cameraMode();
                p.setCameraMode(Integer.parseInt(value));
            } else if (key.startsWith("x.")) {
                FLAGS.put(key.substring(2), on);
            } else if (key.startsWith("m.")) {
                Module m = Modules.byId(key.substring(2));
                if (m == null || m.enabled() == on) continue;
                modules.put(key.substring(2), m.enabled());
                m.setEnabled(on);
            } else options.put(key, value);
        }
        if (!options.isEmpty()) changed.putAll(p.tryOptions(options));
    }

    private void undo(Platform p) {
        pl.hammershop.client.module.feature.Perf.Guard.forced = -1;
        pl.hammershop.client.module.feature.Perf.WorldSize.forced = 0;
        if (hud != null) Hammer.config().hudVisible = hud;
        hud = null;
        if (glass != null) Hammer.config().glassBlur = glass;
        glass = null;
        if (camera != null) p.setCameraMode(camera);
        camera = null;
        for (Map.Entry<String, Boolean> e : modules.entrySet()) Modules.byId(e.getKey()).setEnabled(e.getValue());
        modules.clear();
        if (!changed.isEmpty()) p.tryOptions(new LinkedHashMap<>(changed));
        changed.clear();
    }

    /** "name: 143.2 FPS (6.98 ms), 1% low 98.1" per turn. */
    List<String> lines() {
        List<String> out = new ArrayList<>();
        for (Turn t : turns) {
            double[] s = t.summary();
            out.add(String.format(java.util.Locale.ROOT, "%s: %.1f FPS (%.3f ms), 1%% low %.1f, klatek %d", t.name, s[0], s[0] > 0 ? 1000 / s[0] : 0, s[1], t.count));
        }
        return out;
    }
}
