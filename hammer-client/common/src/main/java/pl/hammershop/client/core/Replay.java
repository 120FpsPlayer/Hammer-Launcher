package pl.hammershop.client.core;

import pl.hammershop.client.Hammer;
import pl.hammershop.client.api.Game;
import pl.hammershop.client.api.Platform;
import pl.hammershop.client.module.Modules;
import pl.hammershop.client.module.feature.ReplayModule;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * „Powtórki”: the last seconds once more, with a camera that goes round. Twenty times a second it writes down where everybody the game shows
 * stands and what they do (the game's own numbers, nothing of the world); a kill and an own death are kept apart, in memory only. Playing it,
 * the game's {@link Stage} draws figures of them in the place of the real ones.
 *
 * <p>The line that is not crossed: the camera is the game's own third-person one – it goes round the player's own figure (or the middle between it
 * and the one they fought, {@link #FOE_RANGE} blocks at most), {@link #MAX_DISTANCE} blocks away, never through a block. So nobody sees more
 * than F5 showed at that moment. While it runs the game goes on: a hit, and it is over ({@link #tick}).
 */
public final class Replay {
    /** What a body does at one moment: the places in {@link Frame#v}. */
    public static final int X = 0, Y = 1, Z = 2, YAW = 3, PITCH = 4, BODY = 5, HEAD = 6, WALK = 7, PACE = 8, SWING = 9, HURT = 10, DEATH = 11, SWIM = 12, AGE = 13, USE = 14, EYES = 15, NUMBERS = 16;
    /** Bodies at most, and how far away they are still written down (blocks). */
    public static final int MOST = 48;
    public static final double RANGE = 40, NEAR = 12;
    public static final float MIN_DISTANCE = 1.5f, MAX_DISTANCE = 8f;
    static final double FOE_RANGE = 7, STILL_HERE = 48;
    /** What is kept of a kill or a death: so many ticks after it. */
    static final int AFTER_KILL = 40, AFTER_DEATH = 24;
    static final int LEAD = 20 * 7;
    static final int KEEP_KILL_TICKS = 20 * 60 * 5;
    public static final float[] SPEEDS = {0.25f, 0.5f, 1f};

    /** One twentieth of a second of a body. data, gear: the game's own words for its state and what it wears – the same object while nothing changed. */
    public static final class Frame {
        final int tick;
        final double[] v;
        final Object data, gear;

        Frame(int tick, double[] v, Object data, Object gear) {
            this.tick = tick;
            this.v = v;
            this.data = data;
            this.gear = gear;
        }
    }

    /** Somebody (or something) that was there. kind: what the game makes the figure of. */
    public static final class Body {
        public final int id;
        public final Object kind;
        public final String name;
        public final boolean self, player;
        final List<Frame> frames = new ArrayList<>();

        Body(int id, Object kind, String name, boolean self, boolean player) {
            this.id = id;
            this.kind = kind;
            this.name = name;
            this.self = self;
            this.player = player;
        }

        Body copy(int from) {
            Body b = new Body(id, kind, name, self, player);
            for (Frame f : frames) if (f.tick >= from) b.frames.add(f);
            return b;
        }

        /** The last frame at or before this moment, −1: not there then. */
        int at(double tick) {
            int low = 0, high = frames.size() - 1, found = -1;
            while (low <= high) {
                int mid = low + high >>> 1;
                if (frames.get(mid).tick <= tick) {
                    found = mid;
                    low = mid + 1;
                } else high = mid - 1;
            }
            return found;
        }
    }

    /** Written down by the game every tick ({@link Stage#look}). */
    public interface Pen {
        void write(int id, Object kind, String name, boolean self, boolean player, double[] v, Object data, Object gear);
    }

    /** The game's side: what is seen now, and the figures. */
    public interface Stage {
        void look(Pen pen);

        /** A figure for this body, null: this one cannot be shown. */
        Object figure(Body b);

        /** How it stands in the next picture. */
        void pose(Object figure, double[] v, Object data, Object gear);

        /** Instead of the real ones the world shows these now; null: the real ones again. */
        void show(List<Object> figures);

        /** Nothing solid between these two points. */
        boolean clear(double x, double y, double z, double tx, double ty, double tz);

        /** The world the player is in now (compared only). */
        Object world();
    }

    public enum What { HIT, HURT, KILL, DEATH }

    /** Something on the bar: when, what, and – for a hit or a kill – on whom. */
    public record Event(int tick, What what, int who) {
    }

    /** A stretch of time one can watch: `from` … `to` (ticks), who was there, what happened. */
    public static final class Moment {
        public final What what; // KILL, DEATH – null: simply the last seconds
        public final String whom;
        public final long at;
        final Object world;
        final int from, to;
        final List<Body> bodies;
        final List<Event> events;

        Moment(What what, String whom, long at, Object world, int from, int to, List<Body> bodies, List<Event> events) {
            this.what = what;
            this.whom = whom;
            this.at = at;
            this.world = world;
            this.from = from;
            this.to = to;
            this.bodies = bodies;
            this.events = events;
        }

        public float length() {
            return (to - from) / 20f;
        }

        public List<Event> events() {
            return events;
        }

        /** Where on the bar (0 … 1). */
        public float place(Event e) {
            return to <= from ? 0 : Math.max(0, Math.min(1, (e.tick - from) / (float) (to - from)));
        }

        Body self() {
            for (Body b : bodies) if (b.self) return b;
            return null;
        }
    }

    // ───────────── writing down ─────────────

    private final Map<Integer, Body> bodies = new LinkedHashMap<>();
    private final List<Event> events = new ArrayList<>();
    private final Map<Integer, Integer> hits = new HashMap<>(); // whom the player hit, and when last
    private int tick;
    private Object world;
    private boolean hurting, dying;
    private int keepAt = -1; // a kill or a death is put away at this tick
    private What keepWhat;
    private String keepWhom = "";
    private Moment kill, death;
    private boolean broken;

    /** 20 times a second. */
    public void tick(Platform p) {
        ReplayModule m = Modules.replay;
        Stage stage = p.replayStage();
        if (stage == null || broken || m == null || !m.enabled() || !p.game().inWorld()) {
            if (moment != null) close(p);
            if (!bodies.isEmpty()) forget();
            return;
        }
        try {
            Object here = stage.world();
            if (here != world) {
                forget();
                kill = death = null;
                world = here;
            }
            tick++;
            stage.look(this::write);
            tidy(m.seconds() * 20);
            if (moment != null) watch(p);
        } catch (RuntimeException | LinkageError e) {
            broken = true;
            close(p);
            forget();
            Log.warn("Powtórki wyłączone do końca gry – coś poszło nie tak", e);
        }
    }

    private void write(int id, Object kind, String name, boolean self, boolean player, double[] v, Object data, Object gear) {
        Body b = bodies.get(id);
        if (b == null) {
            // (the ones of twenty seconds ago still count: somebody new right beside the player finds room all the same)
            if (bodies.size() >= MOST && !self && !player && (bodies.size() >= 2 * MOST || !near(v))) return;
            bodies.put(id, b = new Body(id, kind, name, self, player));
        }
        Frame last = b.frames.isEmpty() ? null : b.frames.get(b.frames.size() - 1);
        // the same words are kept once
        if (last != null && last.data != null && last.data.equals(data)) data = last.data;
        b.frames.add(new Frame(tick, v, data, gear));
        if (self) {
            boolean hurt = v[HURT] > 0, dead = v[DEATH] > 0;
            if (hurt && !hurting) events.add(new Event(tick, What.HURT, id));
            if (dead && !dying) {
                events.add(new Event(tick, What.DEATH, id));
                keep(What.DEATH, "", AFTER_DEATH);
            }
            hurting = hurt;
            dying = dead;
        } else if (v[DEATH] > 0 && (last == null || last.v[DEATH] <= 0)) {
            Integer hit = hits.remove(id);
            if (hit != null && tick - hit <= Kills.WINDOW_MS / 50) {
                events.add(new Event(tick, What.KILL, id));
                if (player || keepWhat == null) keep(What.KILL, name, AFTER_KILL);
            }
        }
    }

    private boolean near(double[] v) {
        for (Body b : bodies.values()) {
            if (!b.self) continue;
            double[] m = b.frames.get(b.frames.size() - 1).v;
            return (v[X] - m[X]) * (v[X] - m[X]) + (v[Y] - m[Y]) * (v[Y] - m[Y]) + (v[Z] - m[Z]) * (v[Z] - m[Z]) < NEAR * NEAR;
        }
        return false;
    }

    /** The player hit this one now (the game's own attack call). */
    public void hit(int id) {
        if (bodies.isEmpty()) return;
        hits.put(id, tick);
        events.add(new Event(tick, What.HIT, id));
    }

    private void keep(What what, String whom, int after) {
        if (keepWhat == What.DEATH && what == What.KILL) return; // the own death matters more
        keepWhat = what;
        keepWhom = whom;
        keepAt = tick + after;
    }

    private void tidy(int length) {
        if (keepAt >= 0 && tick >= keepAt) {
            Moment made = cut(keepWhat, keepWhom, length);
            if (keepWhat == What.DEATH) death = made;
            else kill = made;
            keepAt = -1;
            keepWhat = null;
            told = 0;
        }
        int oldest = tick - length - 2;
        if (tick % 20 != 0) return;
        for (Iterator<Body> it = bodies.values().iterator(); it.hasNext(); ) {
            Body b = it.next();
            int n = 0;
            while (n < b.frames.size() && b.frames.get(n).tick < oldest) n++;
            if (n > 0) b.frames.subList(0, n).clear();
            if (b.frames.isEmpty()) it.remove();
        }
        events.removeIf(e -> e.tick < oldest);
        hits.values().removeIf(t -> tick - t > 200);
        if (kill != null && System.currentTimeMillis() - kill.at > KEEP_KILL_TICKS * 50L) kill = null;
        if (death != null && System.currentTimeMillis() - death.at > KEEP_KILL_TICKS * 50L) death = null;
    }

    private Moment cut(What what, String whom, int length) {
        int from = tick - length;
        List<Body> all = new ArrayList<>();
        for (Body b : bodies.values()) {
            Body c = b.copy(from);
            if (!c.frames.isEmpty()) all.add(c);
        }
        int first = tick;
        for (Body b : all) if (b.self) first = b.frames.get(0).tick;
        List<Event> what2 = new ArrayList<>();
        for (Event e : events) if (e.tick >= first) what2.add(e);
        return new Moment(what, whom, System.currentTimeMillis(), world, first, tick, all, what2);
    }

    private void forget() {
        bodies.clear();
        events.clear();
        hits.clear();
        hurting = dying = false;
        keepAt = -1;
        keepWhat = null;
        world = null;
    }

    // ───────────── what can be watched ─────────────

    /** The kill, the death that were kept (the newest first), then the last seconds. */
    public List<Moment> moments(Platform p) {
        List<Moment> out = new ArrayList<>();
        ReplayModule m = Modules.replay;
        if (m == null || !m.enabled() || broken || p.replayStage() == null) return out;
        if (keepAt >= 0) { // it has only just happened: with what there is
            Moment now = cut(keepWhat, keepWhom, m.seconds() * 20);
            if (keepWhat == What.DEATH) death = now;
            else kill = now;
        }
        for (Moment k : new Moment[] {death, kill}) if (k != null && reachable(p, k)) out.add(k);
        if (out.size() == 2 && out.get(1).at > out.get(0).at) out.add(0, out.remove(1));
        Moment last = bodies.isEmpty() ? null : cut(null, "", m.seconds() * 20);
        if (last != null && last.length() >= 1 && last.self() != null) out.add(last);
        return out;
    }

    /** Is there anything to watch ({@link #moments}, without making it). */
    public boolean any(Platform p) {
        ReplayModule m = Modules.replay;
        if (m == null || !m.enabled() || broken || p.replayStage() == null) return false;
        if (keepAt >= 0 || death != null && reachable(p, death) || kill != null && reachable(p, kill)) return true;
        for (Body b : bodies.values()) if (b.self) return b.frames.size() > 20;
        return false;
    }

    /** It happened here: in this world, and near enough for the blocks round it to be there. */
    private boolean reachable(Platform p, Moment m) {
        Body self = m.self();
        if (self == null || !m.world.equals(world) || self.frames.isEmpty()) return false;
        Frame f = self.frames.get(self.frames.size() - 1);
        Game g = p.game();
        double dx = f.v[X] - g.x(), dy = f.v[Y] - g.y(), dz = f.v[Z] - g.z();
        return dx * dx + dy * dy + dz * dz < STILL_HERE * STILL_HERE;
    }

    private long told;

    /** A kill or a death was kept a moment ago: what the short hint on the screen says ("" – nothing). */
    public Moment fresh(long now) {
        Moment m = death != null && (kill == null || death.at > kill.at) ? death : kill;
        return m != null && moment == null && now - m.at < 6000 && told != m.at ? m : null;
    }

    // ───────────── playing ─────────────

    private Moment moment;
    private final List<Object> figures = new ArrayList<>();
    private final Map<Object, Body> cast = new LinkedHashMap<>();
    private final double[] now = new double[NUMBERS];
    private double at; // where in the moment, ticks from its beginning
    private boolean playing;
    private float speed = 1;
    private float yaw, pitch, distance = 4.5f;
    private double fx, fy, fz; // what the camera goes round
    private boolean foe = true, orbit;
    private double slide; // 0 – round the own figure, 1 – round the middle between the two
    private int cameraBefore;
    private boolean hudBefore;
    private double health;

    public boolean active() {
        return moment != null;
    }

    public Moment moment() {
        return moment;
    }

    /** Starts one of {@link #moments}. */
    public void open(Platform p, Moment m) {
        Stage stage = p.replayStage();
        if (stage == null || m == null) return;
        boolean first = moment == null;
        if (first) {
            Arrival.cancel(p);
            if (Modules.freelook != null) Modules.freelook.onDisable();
            cameraBefore = p.cameraMode();
            hudBefore = p.hudHidden();
            health = p.game().health();
        }
        moment = m;
        told = m.at;
        cast.clear();
        for (Body b : m.bodies) {
            Object f = stage.figure(b);
            if (f != null) cast.put(f, b);
        }
        at = start(m);
        playing = true;
        speed = 1;
        slide = 0;
        Body self = m.self();
        if (first) {
            yaw = (float) self.frames.get(0).v[YAW] + 155;
            pitch = 14;
        }
        lastAt = System.nanoTime();
        p.setCameraMode(1);
        p.setHudHidden(true);
        pose(stage);
    }

    /** Where it begins to play: a kill, a death some seconds before it – what was long before is on the bar for whoever wants it. */
    static double start(Moment m) {
        if (m.what == null) return 0;
        int when = -1;
        for (Event e : m.events) if (e.what == m.what) when = e.tick;
        return when < 0 ? 0 : Math.max(0, when - LEAD - m.from);
    }

    /** Over: the real ones are there again, the camera and the HUD as they were. */
    public void close(Platform p) {
        if (moment == null) return;
        moment = null;
        cast.clear();
        figures.clear();
        Stage stage = p.replayStage();
        if (stage != null) stage.show(null);
        p.setHudHidden(hudBefore);
        p.setCameraMode(cameraBefore);
    }

    /** The real game goes on meanwhile: a hit ends it, and so does being carried away. */
    private void watch(Platform p) {
        double h = p.game().health();
        if (h < health - 0.01 && h > 0) hitWhile = true;
        health = h;
        if (p.cameraMode() != 1) p.setCameraMode(1);
        if (!reachable(p, moment)) hitWhile = true;
    }

    private boolean hitWhile;

    /** Something happened to the player meanwhile – asked once by the screen, which then closes. */
    public boolean interrupted() {
        boolean b = hitWhile;
        hitWhile = false;
        return b;
    }

    private long lastAt;

    /** Once per picture: the time goes on and everybody is put where they were. */
    public void frame(Platform p) {
        Stage stage = p.replayStage();
        if (moment == null || stage == null) return;
        long t = System.nanoTime();
        double dt = Math.min(0.3, (t - lastAt) / 1e9);
        lastAt = t;
        int length = moment.to - moment.from;
        if (playing) {
            at += dt * 20 * speed;
            if (at >= length) {
                at = length;
                playing = false;
            }
        }
        if (orbit && !dragged) yaw += dt * 22;
        slide += ((foe ? 1 : 0) - slide) * (1 - Math.exp(-dt * 5));
        pose(stage);
    }

    private void pose(Stage stage) {
        figures.clear();
        double tick = moment.from + at;
        for (Map.Entry<Object, Body> e : cast.entrySet()) {
            Body b = e.getValue();
            Frame f = between(b, tick, now);
            if (f == null) continue;
            stage.pose(e.getKey(), now, f.data, f.gear);
            figures.add(e.getKey());
        }
        stage.show(new ArrayList<>(figures));
        aim(stage, tick);
    }

    private final double[] mine = new double[NUMBERS], theirs = new double[NUMBERS];

    /** What the camera goes round: the own eyes – or, near a fight, the middle between the two. */
    private void aim(Stage stage, double tick) {
        Body self = moment.self();
        if (self == null || between(self, tick, mine) == null) return;
        double ex = mine[X], ey = mine[Y] + mine[EYES], ez = mine[Z];
        fx = ex;
        fy = ey;
        fz = ez;
        if (slide < 0.01) return;
        Body other = foeAt(tick);
        if (other == null || between(other, tick, theirs) == null) return;
        double mx = (mine[X] + theirs[X]) / 2, my = (ey + theirs[Y] + theirs[EYES]) / 2, mz = (mine[Z] + theirs[Z]) / 2;
        double dx = theirs[X] - mine[X], dy = theirs[Y] - mine[Y], dz = theirs[Z] - mine[Z], away = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (away > FOE_RANGE || !stage.clear(ex, ey, ez, mx, my, mz)) return;
        // it fades out before the limit, so the camera never jumps
        double k = slide * Math.min(1, (FOE_RANGE - away) / 2);
        fx = ex + (mx - ex) * k;
        fy = ey + (my - ey) * k;
        fz = ez + (mz - ez) * k;
    }

    /** Whom the player fights round this moment: the last one hit before it, else the first after. */
    Body foeAt(double tick) {
        int who = -1;
        for (Event e : moment.events) {
            if (e.what != What.HIT && e.what != What.KILL) continue;
            if (e.tick <= tick || who < 0) who = e.who;
        }
        for (Body b : moment.bodies) if (b.id == who) return b;
        return who < 0 ? near() : null;
    }

    private Body nearest;
    private Moment nearestOf;

    /** Nobody was hit (a death without a blow back): whoever stood nearest at the last wound – a player before a creature. */
    private Body near() {
        if (nearestOf == moment) return nearest;
        nearestOf = moment;
        nearest = null;
        int when = -1;
        for (Event e : moment.events) if (e.what == What.HURT || e.what == What.DEATH) when = e.tick;
        Body self = moment.self();
        double[] a = new double[NUMBERS], b = new double[NUMBERS];
        if (when < 0 || self == null || between(self, when, a) == null) return null;
        double best = FOE_RANGE * FOE_RANGE;
        for (Body c : moment.bodies) {
            Frame f = c.self ? null : between(c, when, b);
            if (f == null || f.gear == null) continue; // (an arrow, a thing on the ground)
            double d = (a[X] - b[X]) * (a[X] - b[X]) + (a[Y] - b[Y]) * (a[Y] - b[Y]) + (a[Z] - b[Z]) * (a[Z] - b[Z]);
            if (c.player) d /= 16;
            if (d >= best) continue;
            best = d;
            nearest = c;
        }
        return nearest;
    }

    /** The body at this moment, between two of its frames, into `out`; null: it was not there. The frame says what it wore. */
    static Frame between(Body b, double tick, double[] out) {
        int i = b.at(tick);
        if (i < 0) return null;
        Frame f = b.frames.get(i), g = i + 1 < b.frames.size() ? b.frames.get(i + 1) : null;
        if (g == null || g.tick - f.tick > 4) {
            if (tick - f.tick > 1.5) return null; // gone, or away for a while
            g = f;
        }
        double k = g == f ? 0 : (tick - f.tick) / (g.tick - f.tick);
        double[] v = f.v, w = g.v;
        double dx = w[X] - v[X], dy = w[Y] - v[Y], dz = w[Z] - v[Z];
        double move = dx * dx + dy * dy + dz * dz > 64 ? 0 : k; // (a teleport is no walk)
        for (int n = X; n <= Z; n++) out[n] = v[n] + (w[n] - v[n]) * move;
        for (int n = YAW; n <= HEAD; n++) out[n] = v[n] + turn(w[n] - v[n]) * k;
        for (int n = WALK; n < NUMBERS; n++) out[n] = v[n] + (w[n] - v[n]) * k;
        // a blow goes on to its end, and the next one starts at its beginning
        double swing = w[SWING] - v[SWING];
        if (swing < 0) swing += 1;
        out[SWING] = (v[SWING] + swing * k) % 1;
        out[HURT] = v[HURT];
        out[USE] = v[USE];
        if (w[WALK] < v[WALK]) out[WALK] = v[WALK];
        return f;
    }

    private static double turn(double d) {
        return ((d + 180) % 360 + 360) % 360 - 180;
    }

    // ───────────── the player's hand on it ─────────────

    private boolean dragged;

    public void turnBy(float dx, float dy) {
        yaw += dx * 0.4f;
        pitch = Math.max(-80, Math.min(89, pitch + dy * 0.3f));
    }

    public void dragging(boolean on) {
        dragged = on;
    }

    public void closer(float by) {
        distance = Math.max(MIN_DISTANCE, Math.min(MAX_DISTANCE, distance - by));
    }

    public boolean playing() {
        return playing;
    }

    /** Play or stop; at the end it starts from the beginning. */
    public void toggle() {
        if (moment == null) return;
        if (!playing && at >= moment.to - moment.from - 0.5) at = start(moment);
        playing = !playing;
    }

    public void again() {
        at = moment == null ? 0 : start(moment);
        playing = true;
    }

    /** 0 … 1. */
    public float progress() {
        return moment == null || moment.to <= moment.from ? 0 : (float) (at / (moment.to - moment.from));
    }

    public void seek(float to) {
        if (moment != null) at = Math.max(0, Math.min(1, to)) * (moment.to - moment.from);
    }

    /** By so many ticks – and it stops there. */
    public void step(int ticks) {
        if (moment == null) return;
        playing = false;
        at = Math.max(0, Math.min(moment.to - moment.from, at + ticks));
    }

    public float seconds() {
        return (float) (at / 20);
    }

    public float speed() {
        return speed;
    }

    public void setSpeed(float s) {
        speed = s;
    }

    public boolean onFoe() {
        return foe;
    }

    public void setFoe(boolean on) {
        foe = on;
    }

    /** There is somebody to look at besides oneself. */
    public boolean hasFoe() {
        return moment != null && foeAt(moment.from) != null;
    }

    public boolean orbit() {
        return orbit;
    }

    public void setOrbit(boolean on) {
        orbit = on;
    }

    // ───────────── the camera ─────────────

    public float yaw() {
        return yaw;
    }

    public float pitch() {
        return pitch;
    }

    public float distance() {
        return distance;
    }

    /** The point it goes round, axis 0 … 2. */
    public double focus(int axis) {
        return axis == 0 ? fx : axis == 1 ? fy : fz;
    }

    /** Forgets everything (the tests, another game). */
    public void clear() {
        moment = null;
        cast.clear();
        figures.clear();
        kill = death = null;
        forget();
        tick = 0;
        broken = false;
        hitWhile = false;
    }
}
