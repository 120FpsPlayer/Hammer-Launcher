package pl.hammershop.client.core;

import pl.hammershop.client.Hammer;
import pl.hammershop.client.module.Modules;
import pl.hammershop.client.module.feature.FxModules;
import pl.hammershop.client.module.feature.MoodsModule;

/**
 * Where the game version and the „Efekty” modules meet. The game hands in plain facts – „the player hit this entity
 * here”, „this is the player this tick”, „this entity is dying”, „the camera of this frame” – and gets back the quads
 * to draw ({@link #frame}) and the sounds to play ({@link Sounds}). Nothing here touches the game: no keys, no
 * packets, no reading of anything the game does not show.
 */
public final class FxHub {
    private FxHub() {
    }

    /** Sounds an effect can play at a place (the game's own, built-in sounds). */
    public interface Sounds {
        int THUNDER = 0, BLAST = 1, ORB = 2, POP = 3, DING = 4, GLASS = 5, ANVIL = 6, CRIT = 7, WHOOSH = 8, BIG_BLAST = 9, LEVEL_UP = 10;
        /** „Wejście z efektem”. */
        int MIRROR = 11, LAUNCH = 12, TWINKLE = 13, BOOM = 14, FIRE = 15, HISS = 16, SWEEP = 17, BEACON = 18;
        /** The first of the sixteen note blocks ({@link EmoteTunes}: harp, bass, snare, hat, …). */
        int NOTES = 19;

        void play(int sound, double x, double y, double z, float volume, float pitch);
    }

    /** Set by the game version at start; null = silent. */
    public static Sounds sounds;

    public static final Kills KILLS = new Kills();
    public static final Fx.Pen PEN = new Fx.Pen();
    public static final NeonGrid.Ground GROUND = new NeonGrid.Ground();
    /** „Efekty trafienia” sound choice → {@link Sounds}. */
    private static final int[] HIT_SOUNDS = {-1, Sounds.DING, Sounds.ORB, Sounds.POP, Sounds.GLASS, Sounds.ANVIL, Sounds.CRIT, Sounds.BLAST};
    private static final int[] KILL_SOUNDS = {Sounds.THUNDER, Sounds.POP, Sounds.ORB, Sounds.BLAST, Sounds.WHOOSH, Sounds.BIG_BLAST, Sounds.GLASS, Sounds.LEVEL_UP};
    private static final float[] KILL_PITCH = {1.25f, 0.7f, 1.5f, 1f, 1.6f, 0.65f, 1.5f, 1.3f}, KILL_VOLUME = {0.45f, 0.8f, 0.6f, 0.8f, 0.5f, 0.7f, 0.5f, 0.45f};

    // ───────────── the modules that are on ─────────────

    private static <M extends pl.hammershop.client.module.Module> M on(M m) {
        return m != null && Hammer.config() != null && m.enabled() ? m : null;
    }

    public static FxModules.KillEffects kills() {
        return on(Modules.killEffects);
    }

    public static FxModules.HitEffects hits() {
        return on(Modules.hitEffects);
    }

    public static FxModules.SwordTrailModule swordTrail() {
        return on(Modules.swordTrail);
    }

    public static FxModules.JumpRing jumpRing() {
        return on(Modules.jumpRing);
    }

    public static FxModules.Dissolve dissolve() {
        return on(Modules.dissolve);
    }

    public static FxModules.NeonGridModule grid() {
        return on(Modules.neonGrid);
    }

    public static FxModules.Aura aura() {
        return on(Modules.aura);
    }

    public static FxModules.ColorFilter colorFilter() {
        return on(Modules.colorFilter);
    }

    public static MoodsModule moods() {
        return on(Modules.moods);
    }

    /** The launcher's graphics preset reaches every effect module (once per preset picked). */
    public static void launcherGraphics(String preset) {
        for (pl.hammershop.client.module.Module m : Modules.ALL) if (m instanceof FxModules.Effect e) e.launcherGraphics(preset);
    }

    private static boolean graphicsRead;

    /** Every tick, in a world or not: the launcher's preset once, and the colour filter of this moment. */
    public static void tick() {
        if (Hammer.config() == null) return;
        if (!graphicsRead) {
            graphicsRead = true;
            launcherGraphics(Hammer.config().lastingGraphics());
        }
        filter();
    }

    /** The game should tell about the player's hits (kill effects, hit effects, „Rozpad” of own kills). */
    public static boolean wantsHits() {
        return kills() != null || hits() != null || dissolve() != null;
    }

    /** Any module that needs the tick or the frame is on, or something is still fading. */
    public static boolean busy() {
        return Fx.active() || Styles208Live.lit() || kills() != null || hits() != null || swordTrail() != null || jumpRing() != null || dissolve() != null || grid() != null || aura() != null || moods() != null;
    }

    // ───────────── hits and kills ─────────────

    /** Entities the player killed a moment ago („Rozpad” of own kills only). */
    private static final int[] MINE = new int[Kills.MAX];
    private static final long[] MINE_AT = new long[Kills.MAX];
    private static int mineNext;

    /**
     * The player's own attack on a living entity (the game's attack call): the spot the hit lands (hx, hy, hz), the
     * entity's feet, size and kind, whether the hit is a critical one by the game's own rule, and the player's eyes.
     */
    public static void hit(int id, long now, double hx, double hy, double hz, double x, double y, double z, float w, float h, String type, boolean player, boolean crit,
                           double eyeX, double eyeY, double eyeZ) {
        if (wantsHits()) KILLS.hit(id, now, x, y, z, w, h, type, player);
        FxModules.HitEffects m = hits();
        if (m == null) return;
        FxScenes.hit(m.style(), hx, hy, hz, eyeX - hx, eyeY - hy, eyeZ - hz, crit && m.crit(), m.amount(), m.color());
        int sound = HIT_SOUNDS[Math.max(0, Math.min(HIT_SOUNDS.length - 1, m.sound()))];
        if (sound >= 0 && sounds != null) sounds.play(sound, hx, hy, hz, m.volume(), crit ? 1.25f : 0.95f + Fx.random().nextFloat() * 0.15f);
    }

    private static final Kills.Sink SINK = (id, x, y, z, w, h, type, player) -> {
        long now = System.currentTimeMillis();
        MINE[mineNext] = id;
        MINE_AT[mineNext] = now;
        mineNext = (mineNext + 1) % MINE.length;
        if (player) Clips.event("kill");
        FxModules.KillEffects m = kills();
        if (m == null || !m.counts(player)) return;
        int[] c = FxScenes.colors(player ? "player" : type);
        int style = FxScenes.kill(m.style(), now, x, y, z, w, h, m.amount(), m.color(), c[0], c[1]);
        if (m.sound() && sounds != null) sounds.play(KILL_SOUNDS[style], x, y + h * 0.5, z, KILL_VOLUME[style], KILL_PITCH[style]);
    };

    /** After the game has told {@link #KILLS} what it shows of every target this tick. */
    public static void pollKills(long now) {
        KILLS.poll(now, SINK);
    }

    private static boolean mine(int id, long now) {
        for (int i = 0; i < MINE.length; i++) if (MINE[i] == id && now - MINE_AT[i] < 3000 && MINE_AT[i] != 0) return true;
        return false;
    }

    /** „Rozpad” is on and every mob dying near the player dissolves (else only the player's own kills). */
    public static boolean dissolvesAll() {
        FxModules.Dissolve m = dissolve();
        return m != null && !m.mineOnly();
    }

    /** The game shows entity `id` dying: tick `deathTick` (1 … 20) of its death. True when it dissolves. */
    public static boolean dying(int id, long now, double x, double y, double z, float w, float h, String type, boolean player, int deathTick) {
        FxModules.Dissolve m = dissolve();
        if (m == null || deathTick < 1 || deathTick > 20 || m.mineOnly() && !mine(id, now)) return false;
        int[] c = FxScenes.colors(player ? "player" : type);
        FxScenes.dissolve(x, y, z, w, h, c[0], c[1], m.amount(), deathTick / 20f);
        return true;
    }

    /** The game's own smoke of entity `id` is left out: it dissolves instead. */
    public static boolean hidesSmoke(int id) {
        FxModules.Dissolve m = dissolve();
        return m != null && m.hideSmoke() && (!m.mineOnly() || mine(id, System.currentTimeMillis()));
    }

    // ───────────── the player, every tick ─────────────

    private static boolean wasGround = true;
    private static double airFrom;
    private static int auraTick;

    /**
     * The player this tick: feet, vertical speed, on the ground, `skip` (flying, swimming, climbing, riding – no
     * rings), the jump key held, and how big a fall „Fala przy lądowaniu” answers itself (0 = it is off).
     */
    public static void player(long now, double x, double y, double z, double vy, boolean onGround, boolean skip, boolean jumpKey, float waveFall, boolean thirdPerson, boolean invisible) {
        FxModules.JumpRing ring = jumpRing();
        if (ring != null && !skip && !invisible) {
            if (wasGround && !onGround && jumpKey && vy > 0.2) {
                FxScenes.jump(ring.style(), x, y - Math.max(0, vy), z, ring.size(), ring.color(), ring.color2(), ring.sparks(), false);
            } else if (!wasGround && onGround && ring.landing()) {
                double fall = airFrom - y;
                // the landing wave shows its own ring for a real fall
                if (fall > 0.6 && !(waveFall > 0 && fall >= waveFall)) FxScenes.jump(ring.style(), x, y, z, ring.size(), ring.color(), ring.color2(), ring.sparks(), true);
            }
        }
        if (onGround || skip) airFrom = y;
        else airFrom = Math.max(airFrom, y);
        wasGround = onGround || skip;

        FxModules.Aura aura = aura();
        if (aura != null && !invisible && (thirdPerson || aura.firstPerson())) aura(aura, now, x, y, z, thirdPerson);
    }

    /** „Aura”: what joins the player's side this tick. */
    private static void aura(FxModules.Aura m, long now, double x, double y, double z, boolean thirdPerson) {
        java.util.Random r = Fx.random();
        auraTick++;
        int c0 = m.color(), c1 = m.color2();
        float amount = m.amount();
        double t = now / 1000.0;
        switch (m.style()) {
            case FxModules.Aura.RINGS -> {
                // a ring of energy leaves the feet and climbs
                int every = Math.max(4, Math.round(14 / amount));
                if (auraTick % every == 0) {
                    int n = 10;
                    double turn = r.nextDouble() * Math.PI * 2;
                    for (int i = 0; i < n; i++) {
                        double a = turn + Math.PI * 2 * i / n;
                        int p = Fx.spawn(Fx.SPECK, x + Math.cos(a) * 0.62, y + 0.05, z + Math.sin(a) * 0.62, -Math.sin(a) * 0.9, 1.25, Math.cos(a) * 0.9, 0.07f, 1.5f, i % 2 == 0 ? c0 : c1, c1);
                        Fx.tune(p, 0f, 0.15f, 0f, -0.5f);
                    }
                }
            }
            case FxModules.Aura.CIRCLE -> {
                if (auraTick % 12 == 0) Fx.ring(Fx.RING_RUNES, x, y + 0.01, z, 1.05f, 1.0f, c0, c1);
                if (auraTick % Math.max(2, Math.round(6 / amount)) == 0) {
                    double a = r.nextDouble() * Math.PI * 2, rad = 0.3 + r.nextDouble() * 0.7;
                    int p = Fx.spawn(Fx.STAR, x + Math.cos(a) * rad, y + 0.05, z + Math.sin(a) * rad, 0, 0.7 + r.nextDouble() * 0.6, 0, 0.06f + r.nextFloat() * 0.04f, 1.1f, 0xFFFFFF, c0);
                    Fx.tune(p, 0f, 0.2f, 1.5f, 0f);
                }
            }
            case FxModules.Aura.FLAME -> {
                int n = Math.max(1, Math.round(2 * amount));
                for (int i = 0; i < n; i++) {
                    double a = r.nextDouble() * Math.PI * 2, rad = 0.35 + r.nextDouble() * 0.2;
                    int p = Fx.spawn(Fx.SPECK, x + Math.cos(a) * rad, y + r.nextDouble() * 0.5, z + Math.sin(a) * rad, Math.cos(a) * 0.15, 1.3 + r.nextDouble() * 0.9, Math.sin(a) * 0.15,
                            0.09f + r.nextFloat() * 0.05f, 0.7f + r.nextFloat() * 0.4f, Fx.mix(c0, 0xFFFFFF, 0.4f), c1);
                    Fx.tune(p, -0.6f, 0.4f, 0f, -0.8f);
                }
            }
            default -> {
                // lights that circle the body, each leaving a short tail
                int orbs = Math.max(2, Math.round(3 * amount));
                for (int i = 0; i < orbs; i++) {
                    double a = t * 2.6 + Math.PI * 2 * i / orbs, h = 1.0 + 0.55 * Math.sin(t * 1.7 + i * 2.1);
                    int p = Fx.spawn(i % 2 == 0 ? Fx.ORB : Fx.SPECK, x + Math.cos(a) * 0.8, y + h, z + Math.sin(a) * 0.8, 0, 0, 0, i % 2 == 0 ? 0.11f : 0.1f, 0.42f, i % 2 == 0 ? c0 : c1, i % 2 == 0 ? c1 : c0);
                    Fx.tune(p, 0f, 0f, 0f, -0.85f);
                }
            }
        }
    }

    /** The mood's own specks round the camera, every tick. */
    public static void air(double camX, double camY, double camZ) {
        MoodsModule m = moods();
        Moods.Mood mood = m == null ? null : m.current();
        if (mood != null) FxScenes.air(mood.air, camX, camY, camZ, m.specks());
    }

    /** The colour filter of this tick (the game's post effect reads {@link ColorGrade#active}). */
    public static void filter() {
        FxModules.ColorFilter m = colorFilter();
        ColorGrade.active(m == null ? null : m.effect());
    }

    /** The player left the world: nothing stays behind. */
    public static void leftWorld() {
        Styles208Live.noLights();
        if (!Fx.active() && KILLS.count() == 0) return;
        Fx.clear();
        KILLS.clear();
        SwordTrail.clear();
        wasGround = true;
    }

    // ───────────── the frame ─────────────

    /** The grid wants the ground round the player found: its radius (blocks), or 0. */
    public static int gridRadius() {
        FxModules.NeonGridModule m = grid();
        return m == null ? 0 : Math.max(4, Math.min(NeonGrid.MAX_R, m.radius()));
    }

    /**
     * The quads of this frame into {@link #PEN}: the camera, the player's swing (the game's arm animation 0 … 1, 0 =
     * none; which arm; first person or not; the feet and the body's turn as drawn this frame; whether a weapon is
     * held). Returns the vertices written.
     */
    public static int frame(long now, double camX, double camY, double camZ, float yaw, float pitch,
                            float swing, boolean left, boolean firstPerson, double px, double py, double pz, float bodyYaw, boolean weapon) {
        Fx.Pen p = PEN;
        p.begin(camX, camY, camZ, yaw, pitch);
        Fx.step(now);
        Styles208Live.lights(p, Hammer.style("crystal"), now);
        FxModules.NeonGridModule grid = grid();
        if (grid != null) NeonGrid.build(p, GROUND, px, py, pz, grid.color(), grid.color2(), grid.width(), grid.pulse(), grid.strength(), grid.glow(), now / 1000.0);
        FxModules.SwordTrailModule trail = swordTrail();
        if (trail != null) {
            boolean show = trail.in(firstPerson) && (weapon || !trail.weaponOnly());
            SwordTrail.update(now, show ? swing : 0f);
            if (SwordTrail.active(now)) {
                SwordTrail.draw(p, now, firstPerson, left, px, py, pz, bodyYaw, trail.style(), trail.color(), trail.color2(), trail.length(), trail.width(), trail.glow(), trail.sparks());
            }
        } else SwordTrail.clear();
        Fx.draw(p);
        return p.vertices;
    }
}
