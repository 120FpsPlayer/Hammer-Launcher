package pl.hammershop.client.core;

import pl.hammershop.client.api.Platform;

import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * „Kuźnia stylów” at work: 20 times a second, a few milliseconds at most, it brings the pictures the game draws from in
 * line with the styles the player wears – a changed one at once, one whose colours move again and again, one that is taken
 * off back to the game's own. A picture pack with big pictures only takes a few moments longer; the game never waits.
 */
public final class Styles208Live {
    /** The most time painting takes in one tick (nanoseconds). */
    private static final long BUDGET = 3_500_000;
    /** Pictures bigger than this (pixels, all frames together) are left as they are. */
    private static final int MAX_PIXELS = 1 << 20;
    /** Moving colours are painted again every so many ticks. */
    private static final int EVERY = 2;

    private static final class Job {
        final Styles208Things.Thing thing;
        final Styles208Things.Paint paint;
        /** What the game's picture shows now (null: its own). */
        Styles208.Spec shown;
        Styles208Paint.Range range;
        boolean missing;

        Job(Styles208Things.Thing thing, Styles208Things.Paint paint) {
            this.thing = thing;
            this.paint = paint;
        }
    }

    private static final Map<String, Job> JOBS = new LinkedHashMap<>();
    /** Pictures that show something else than they should. */
    private static final ArrayDeque<Job> WAITING = new ArrayDeque<>();
    private static final List<Job> MOVING = new ArrayList<>();
    private static Map<String, Styles208.Spec> want = Map.of();
    private static int version = Integer.MIN_VALUE, generation = Integer.MIN_VALUE, ticks, next, again = -1;
    private static boolean broken;

    private Styles208Live() {
    }

    /** One tick: `worn` is what every thing should look like, `v` goes up when that changes. */
    public static void tick(Platform platform, Map<String, Styles208.Spec> worn, int v) {
        if (broken || platform == null || !platform.supports(Platform.Feature.STYLES)) return;
        Platform.Textures textures = platform.textures();
        if (textures == null) return;
        try {
            tick(textures, worn, v, System.currentTimeMillis());
        } catch (Throwable t) {
            broken = true; // never again until the game is closed: the game keeps its pictures
            Log.warn("Kuźnia stylów: nie udało się zmienić obrazków gry", t);
        }
    }

    static void tick(Platform.Textures textures, Map<String, Styles208.Spec> worn, int v, long now) {
        ticks++;
        int g = textures.generation();
        if (g != generation) {
            // new pictures: nothing of ours is on them. Some of them (armour, crystals) come a moment after the others
            boolean first = generation == Integer.MIN_VALUE;
            generation = g;
            for (Job j : JOBS.values()) {
                j.shown = null;
                j.range = null;
                j.missing = false;
            }
            version = Integer.MIN_VALUE;
            if (!first) again = ticks + 40;
        }
        if (again == ticks) {
            for (Job j : JOBS.values()) j.shown = null;
            version = Integer.MIN_VALUE;
        }
        if (v != version) {
            version = v;
            want = worn;
            plan();
        }
        if (WAITING.isEmpty() && MOVING.isEmpty()) return;
        long until = System.nanoTime() + BUDGET;
        float time = now % 3_600_000L / 1000f;
        while (!WAITING.isEmpty() && System.nanoTime() < until) {
            Job j = WAITING.poll();
            paint(textures, j, want.get(j.thing.id()), time);
        }
        if (MOVING.isEmpty() || ticks % EVERY != 0) return;
        // round and round, so each gets its turn also when there are more than fit into one tick
        for (int n = 0; n < MOVING.size() && System.nanoTime() < until; n++) {
            next = (next + 1) % MOVING.size();
            Job j = MOVING.get(next);
            paint(textures, j, want.get(j.thing.id()), time);
        }
    }

    private static void plan() {
        WAITING.clear();
        MOVING.clear();
        for (Styles208Things.Thing t : Styles208Things.things()) {
            Styles208.Spec s = want.get(t.id());
            if (s != null && !paints(t, s)) s = null;
            for (Styles208Things.Paint p : t.paints()) {
                Job j = JOBS.get(p.id());
                if (j == null) {
                    if (s == null) continue;
                    JOBS.put(p.id(), j = new Job(t, p));
                }
                if (j.missing) continue;
                if (!java.util.Objects.equals(j.shown, s)) WAITING.add(j);
                if (s != null && s.alive()) MOVING.add(j);
            }
        }
    }

    /** The style changes the picture (a size, a glow or a turning crystal alone do not). */
    static boolean paints(Styles208Things.Thing t, Styles208.Spec s) {
        return s.paints() || t.id().equals("fire") && Styles208Scene.sunk(s) > 0;
    }

    private static void paint(Platform.Textures textures, Job j, Styles208.Spec spec, float time) {
        if (spec != null && !paints(j.thing, spec)) spec = null;
        if (spec == null) {
            if (j.shown != null || again == ticks) textures.paint(j.paint.id(), null);
            j.shown = null;
            return;
        }
        Platform.Picture p = textures.picture(j.paint.id()), rock = j.paint.rock() == null ? null : textures.picture(j.paint.rock());
        if (p == null || p.levels()[0].length > MAX_PIXELS || j.paint.rock() != null && (rock == null || rock.w() != p.w() || rock.levels().length < p.levels().length)) {
            j.missing = true; // not in this version (or an ore whose rock is of another size): the game's own stays
            return;
        }
        if (j.range == null) j.range = Styles208Paint.range(j.thing, j.paint.layout(), p.levels()[0], p.rowW(), p.w(), p.h(), rock == null ? null : rock.levels()[0]);
        int[][] out = new int[p.levels().length][];
        for (int level = 0; level < out.length; level++) {
            int w = Math.max(1, p.w() >> level), h = Math.max(1, p.h() >> level), row = Math.max(1, p.rowW() >> level);
            int[] px = p.levels()[level];
            out[level] = spec.paints() ? Styles208Paint.paint(j.thing, j.paint.layout(), spec, px, row, w, h, rock == null ? null : rock.levels()[level], j.range, time) : px;
            if (j.thing.id().equals("fire")) out[level] = Styles208Scene.lower(out[level], row, h, Styles208Scene.sunk(spec));
        }
        if (textures.paint(j.paint.id(), out)) j.shown = spec;
        else j.missing = true;
    }

    // ───────────── asked by the game while it draws ─────────────

    /** Item name („diamond_sword”) → the thing it is dressed by. */
    private static final Map<String, String> ITEMS = items();

    private static Map<String, String> items() {
        Map<String, String> out = new HashMap<>();
        for (Styles208Things.Thing t : Styles208Things.things()) {
            if (!t.glows() && !t.sizes()) continue;
            for (Styles208Things.Paint p : t.paints()) if (p.id().startsWith("item/")) out.putIfAbsent(p.id().substring(5), t.id());
        }
        out.put("crossbow", "bow");
        out.put("shield", "shield");
        return out;
    }

    /** The thing („sword”, „totem” …) an item in a hand is, by its name in the game – null for one without a size or a glow to set. */
    public static String held(String item) {
        return ITEMS.get(item);
    }

    /** Which of the three kinds of particles a particle of the game is, by its name – null for all others. */
    public static String particle(String name) {
        return switch (name) {
            case "crit", "enchanted_hit", "sweep_attack", "damage_indicator" -> "p_hit";
            case "totem_of_undying" -> "p_totem";
            case "explosion", "explosion_emitter", "poof", "gust", "small_gust" -> "p_boom";
            default -> null;
        };
    }

    // ───────────── the light round End Crystals ─────────────

    private static final int MAX_LIGHTS = 48;
    private static final double[] LIGHTS = new double[MAX_LIGHTS * 3];
    private static int lights;

    /** Every tick, before the crystals near are told anew. */
    public static void noLights() {
        lights = 0;
    }

    /** An End Crystal near the player, by its middle. */
    public static void light(double x, double y, double z) {
        if (lights >= MAX_LIGHTS) return;
        LIGHTS[lights * 3] = x;
        LIGHTS[lights * 3 + 1] = y;
        LIGHTS[lights * 3 + 2] = z;
        lights++;
    }

    /** Something here has to be drawn this frame. */
    public static boolean lit() {
        return lights > 0;
    }

    /** The soft light behind and round every crystal in its style's colour; a block in front hides it like the crystal. */
    public static void lights(Fx.Pen pen, Styles208.Spec s, long now) {
        if (s == null || s.glow() <= 0) return;
        float strong = s.glow() / 100f, k = s.size() / 100f, breath = 0.88f + 0.12f * (float) Math.sin(now % 100_000 / 1000.0 * 2.2);
        for (int i = 0; i < lights; i++) {
            float x = pen.relX(LIGHTS[i * 3]), y = pen.relY(LIGHTS[i * 3 + 1]), z = pen.relZ(LIGHTS[i * 3 + 2]);
            pen.glow(x, y, z, 1.75f * k, s.light(), 0.34f * strong * breath);
            pen.glow(x, y, z, 1.10f * k, Fx.mix(s.light(), 0xFFFFFF, 0.35f), 0.42f * strong * breath);
        }
    }

    /** For the tests: everything forgotten, as when the game starts. */
    static void reset() {
        JOBS.clear();
        WAITING.clear();
        MOVING.clear();
        want = Map.of();
        version = generation = Integer.MIN_VALUE;
        ticks = next = lights = 0;
        again = -1;
        broken = false;
    }
}
