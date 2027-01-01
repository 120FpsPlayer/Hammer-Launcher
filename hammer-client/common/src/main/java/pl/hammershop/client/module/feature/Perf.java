package pl.hammershop.client.module.feature;

import pl.hammershop.client.Hammer;
import pl.hammershop.client.module.Module;
import pl.hammershop.client.module.Modules;
import pl.hammershop.client.module.Setting;

import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import java.util.concurrent.ThreadLocalRandom;

/**
 * The „Wydajność” tab: switches that leave far things undrawn on the player's own screen – the same kind of saving as
 * the game's own „Odległość bytów” – and „Tryb turbo”, one switch for a sensible set of them. Nothing here shows
 * anything the game hides and nothing is sent to the server.
 */
public final class Perf {
    private Perf() {
    }

    /** Kinds of entities the platform tells apart; {@link #NONE} is never hidden (players, bosses, the rest). */
    public static final int NONE = -1;
    public static final int ITEM = 0;
    public static final int XP = 1;
    public static final int STAND = 2;
    public static final int FRAME = 3;
    public static final int MOB = 4;
    /** Kinds of block entities ({@link #NONE}: beacons, end portals and the like stay). */
    public static final int CHEST = 0;
    public static final int SIGN = 1;
    public static final int OTHER = 2;

    // How much was left out since the HUD last asked / in the round before (the „Statystyki FPS” HUD). The game and
    // other mods may ask about one entity several times a frame (seen live with the launcher's performance mods on
    // 26.4.1), so every entity and every block counts once.
    private static final int SEEN_MAX = 4096;
    private static final java.util.Set<Long> SEEN = java.util.concurrent.ConcurrentHashMap.newKeySet();
    private static int entitiesNow;
    private static int blocksNow;
    private static int entitiesLast;
    private static int blocksLast;

    public static void hidEntity(int id) {
        if (SEEN.size() < SEEN_MAX && SEEN.add(id & 0xFFFFFFFFL)) entitiesNow++;
    }

    public static void hidBlock(int x, int y, int z) {
        long key = 1L << 62 | (x & 0x3FFFFFFL) << 36 | (z & 0x3FFFFFFL) << 10 | (y & 0x3FFL);
        if (SEEN.size() < SEEN_MAX && SEEN.add(key)) blocksNow++;
    }

    /** Once a frame (the HUD asks): closes the counters. */
    public static void frame() {
        entitiesLast = entitiesNow;
        blocksLast = blocksNow;
        entitiesNow = 0;
        blocksNow = 0;
        SEEN.clear();
    }

    public static int hiddenEntities() {
        return entitiesLast;
    }

    public static int hiddenBlocks() {
        return blocksLast;
    }

    private static boolean beyond(Setting.Bool on, Setting.Slider at, double distSq) {
        if (!on.on()) return false;
        float d = at.value();
        return distSq > (double) d * d;
    }

    /** „Limit bytów”: dropped items, XP orbs, armour stands, item frames and mobs further than N blocks are not drawn. */
    public static final class EntityLimit extends Module {
        private final Setting.Bool items = bool("limit_items", true);
        private final Setting.Slider itemsAt = slider("limit_items_at", 24f, 8f, 96f, 4f, " bl");
        private final Setting.Bool xp = bool("limit_xp", true);
        private final Setting.Slider xpAt = slider("limit_xp_at", 16f, 8f, 96f, 4f, " bl");
        private final Setting.Bool stands = bool("limit_stands", true);
        private final Setting.Slider standsAt = slider("limit_stands_at", 32f, 8f, 96f, 4f, " bl");
        private final Setting.Bool frames = bool("limit_frames", true);
        private final Setting.Slider framesAt = slider("limit_frames_at", 32f, 8f, 96f, 4f, " bl");
        private final Setting.Bool mobs = bool("limit_mobs", true);
        private final Setting.Slider mobsAt = slider("limit_mobs_at", 48f, 16f, 128f, 4f, " bl");

        public EntityLimit() {
            super("entitylimit", "ghost", Category.PERFORMANCE, false);
        }

        /** Is an entity of this kind, this far from the camera (squared), left undrawn? */
        public boolean hides(int kind, double distSq) {
            return switch (kind) {
                case ITEM -> beyond(items, itemsAt, distSq);
                case XP -> beyond(xp, xpAt, distSq);
                case STAND -> beyond(stands, standsAt, distSq);
                case FRAME -> beyond(frames, framesAt, distSq);
                case MOB -> beyond(mobs, mobsAt, distSq);
                default -> false;
            };
        }
    }

    /** „Limit skrzyń i tabliczek”: chests, signs and other blocks drawn one by one, further than N blocks, are not drawn. */
    public static final class BlockLimit extends Module {
        private final Setting.Bool chests = bool("limit_chests", true);
        private final Setting.Slider chestsAt = slider("limit_chests_at", 32f, 8f, 64f, 4f, " bl");
        private final Setting.Bool signs = bool("limit_signs", true);
        private final Setting.Slider signsAt = slider("limit_signs_at", 24f, 8f, 64f, 4f, " bl");
        private final Setting.Bool others = bool("limit_others", true);
        private final Setting.Slider othersAt = slider("limit_others_at", 32f, 8f, 64f, 4f, " bl");

        public BlockLimit() {
            super("blocklimit", "chest", Category.PERFORMANCE, false);
        }

        public boolean hides(int kind, double distSq) {
            return switch (kind) {
                case CHEST -> beyond(chests, chestsAt, distSq);
                case SIGN -> beyond(signs, signsAt, distSq);
                case OTHER -> beyond(others, othersAt, distSq);
                default -> false;
            };
        }
    }

    /** „Nazwy graczy z daleka”: name tags further than N blocks are not drawn (holograms on armour stands stay). */
    public static final class NameLimit extends Module {
        private final Setting.Slider distance = slider("name_distance", 32f, 8f, 64f, 4f, " bl");
        private final Setting.Bool mobs = bool("name_mobs", true);

        public NameLimit() {
            super("namelimit", "nametag", Category.PERFORMANCE, false);
        }

        public boolean hides(boolean player, double distSq) {
            if (!player && !mobs.on()) return false;
            float d = distance.value();
            return distSq > (double) d * d;
        }
    }

    /** „Bez animacji tekstur”: water, lava, fire and portals stand still – the block textures are not redrawn every tick. */
    public static final class NoAnimations extends Module {
        public NoAnimations() {
            super("noanimations", "film", Category.PERFORMANCE, false);
        }
    }

    /**
     * „Rozdzielczość świata”: the world in fewer pixels than the screen has, brought back to its size with sharp edges, and the HUD in
     * full – the greatest relief there is for a graphics card that is slow at filling pixels, at every field of view. Above a hundred
     * it is the other way round: more pixels than the screen has, so no edge is jagged – for a strong card.
     */
    public static final class WorldSize extends Module {
        private final Setting.Slider size = slider("world_size", 75f, 50f, 200f, 5f, "%");
        private final Setting.Slider sharp = slider("world_sharp", 100f, 0f, 100f, 25f, "%");
        /** Only for measuring: this size in per cent (0: as it should be). */
        public static int forced;

        public WorldSize() {
            super("worldsize", "display", Category.PERFORMANCE, false);
        }

        /** On by itself (75 %) while the launcher's „Słaby komp / laptop” is on – until the player says something else here. */
        @Override
        public boolean enabled() {
            Boolean e = data().enabled;
            return e != null ? e : Hammer.config().turbo;
        }

        @Override
        public boolean onByDefault() {
            return Hammer.config() != null && Hammer.config().turbo;
        }

        /** What the player has set: 1 = as large as the screen. */
        public float scale() {
            return forced > 0 ? forced / 100f : enabled() ? size.value() / 100f : 1f;
        }

        /** How sharp the edges are made, 0–1. */
        public float sharpness() {
            return enabled() ? sharp.value() / 100f : 1f;
        }

        /** In per cent, for the tuner: 100 = switched off. */
        public int percent() {
            return enabled() ? Math.round(size.value()) : 100;
        }

        public void set(int percent) {
            if (percent == 100) {
                setEnabled(false);
                return;
            }
            size.set((float) percent);
            setEnabled(true);
        }
    }

    /**
     * „Strażnik FPS” ({@link pl.hammershop.client.core.FpsGuard}): the game stays at the FPS the player asked for. Nothing
     * happens while it is fast enough; when it is not, particles, far items, far mobs and chests go first, then the fog comes
     * nearer – and everything comes back when there is room again. Players are always drawn.
     */
    public static final class Guard extends Module {
        private static final int[] FPS = {60, 0, 75, 90, 120, 144, 165, 180, 240};
        private final Setting.Choice target = choice("guard_target", 0, "guard_60", "guard_screen", "guard_75", "guard_90", "guard_120", "guard_144", "guard_165", "guard_180", "guard_240");
        private final Setting.Bool particles = bool("guard_particles", true);
        private final Setting.Bool distances = bool("guard_distances", true);
        private final Setting.Bool effects = bool("guard_effects", true);
        private final Setting.Bool size = bool("guard_size", true);
        private final Setting.Bool fog = bool("guard_fog", true);
        private final Setting.Slider nearest = slider("guard_nearest", 6f, 4f, 16f, 1f, " ch");
        private final pl.hammershop.client.core.FpsGuard guard = new pl.hammershop.client.core.FpsGuard();
        /** Only for measuring: this step all the time (-1: as it should be). */
        public static int forced = -1;
        private int screen = 60, limit;
        private int asked;
        private String place = "";

        public Guard() {
            super("fpsguard", "shield", Category.PERFORMANCE, false);
            nearest.shown = fog::on;
            size.shown = () -> Modules.worldSize != null;
        }

        /** On from the start where the launcher has set the game up for FPS, until the player says something else. */
        @Override
        public boolean enabled() {
            Boolean e = data().enabled;
            return e != null ? e : Hammer.config().guard;
        }

        @Override
        public boolean onByDefault() {
            return Hammer.config().guard;
        }

        @Override
        public void onDisable() {
            guard.reset();
        }

        /** The FPS it holds now. */
        public int target() {
            int fps = FPS[target.get()];
            return fps == 0 ? Math.max(30, Math.min(360, screen)) : fps;
        }

        /** The launcher's „Słaby komp / laptop”: every frame the screen can show. */
        private int wanted() {
            return !target.changed() && Hammer.config().turbo ? Math.max(target(), Math.min(144, screen)) : target();
        }

        public void frame(pl.hammershop.client.api.Platform p) {
            if (asked++ % 200 == 0) { // (the window moved to another screen, another limit in the settings)
                screen = p.screenHz();
                limit = p.frameLimit();
            }
            pl.hammershop.client.api.Game g = p.game();
            String here = g.worldKey() + "|" + g.dimension();
            if (!here.equals(place)) {
                place = here;
                guard.reset();
            }
            boolean plays = p.windowActive() && !g.menuOpen() && p.inGameFocus() && !Hammer.away() && !pl.hammershop.client.core.Benchmark.running();
            guard.frame(System.nanoTime(), plays, wanted(), limit);
            if (guard.level() > 0 && !told) tell(p);
        }

        /** One look at so many frames per second (tests). */
        public void sees(float fps) {
            guard.look(fps, target(), 0);
        }

        /** Said once, ever: what is happening and where it is switched off. */
        private boolean told = false;

        private void tell(pl.hammershop.client.api.Platform p) {
            told = true;
            pl.hammershop.client.core.Config c = Hammer.config();
            if (c.guardTold) return;
            c.guardTold = true;
            c.markDirty();
            p.localChat(pl.hammershop.client.core.Lang.t("guard.first", wanted()));
        }

        private int level() {
            return forced >= 0 ? forced : enabled() ? guard.level() : 0;
        }

        private boolean on() {
            int l = level();
            if (l != shownLevel) shape = pl.hammershop.client.core.FpsGuard.at(shownLevel = l);
            return l > 0;
        }

        private int shownLevel = -1;
        private pl.hammershop.client.core.FpsGuard.Shape shape = pl.hammershop.client.core.FpsGuard.at(0);

        /** Steps taken away now (the HUD, tests). */
        public int steps() {
            return level();
        }

        public boolean keepParticle() {
            return !on() || !particles.on() || shape.particles() >= 1f || ThreadLocalRandom.current().nextFloat() < shape.particles();
        }

        public boolean limits() {
            return on() && distances.on();
        }

        public boolean hides(int kind, double distSq) {
            if (!limits()) return false;
            float d = kind == MOB ? shape.mobs() : shape.smallThings();
            return d > 0 && distSq > (double) d * d;
        }

        public boolean hidesBlock(double distSq) {
            if (!limits()) return false;
            float d = shape.blocks();
            return d > 0 && distSq > (double) d * d;
        }

        /** The heavy parts of Hammer's own looks are drawn in their light form. */
        public boolean lightEffects() {
            return on() && effects.on() && shape.light();
        }

        /** What the size of the world's picture is multiplied with. */
        public float worldScale() {
            return on() && size.on() ? shape.size() : 1f;
        }

        /** What the fog's distance is multiplied with, for a view of so many blocks. */
        public float fogScale(float view) {
            float to = on() && fog.on() ? shape.fog(size.on() && Hammer.scalesWorld()) : 1f;
            if (forced >= 0) return to; // (measured: at once)
            if (to < 1f && view > 0) to = Math.min(1f, Math.max(to, nearest.value() * 16f / view));
            return guard.fogTowards(to, System.nanoTime());
        }
    }

    /** „Mniej FPS w menu”: with the pause menu or the options open the game draws fewer frames. */
    public static final class MenuFps extends Module {
        private final Setting.Slider fps = slider("menu_fps", 60f, 15f, 120f, 5f, " FPS");

        public MenuFps() {
            super("menufps", "pause", Category.PERFORMANCE, false);
        }

        public int limit(int vanilla, boolean menuOpen) {
            return menuOpen ? Math.min(vanilla, Math.round(fps.value())) : vanilla;
        }
    }

    /**
     * „Tryb turbo”: one switch that turns the limits on and the heavy Hammer effects off. What it changed is kept in
     * the profile (next to its settings), so switching it off – also after a restart – gives exactly that back; a
     * module the player has changed by hand in the meantime is left as the player set it.
     */
    public static final class Turbo extends Module {
        /** The effects that cost the most frames; other parts of the client may add their own modules' ids. */
        public static final Set<String> HEAVY = new LinkedHashSet<>(List.of("sky", "wetworld", "ambience", "motionblur", "skyfx", "raindrops", "footprints", "breath", "landingwave", "blockanims"));
        public static final List<String> LIMITS = List.of("entitylimit", "blocklimit", "namelimit");
        /**
         * "<mode>|sky-,entitylimit+," – the mode it was made with, then every module turbo switched off (-) or on (+); with ~
         * one it switched off that only a mood („Klimaty”) had on: it comes back only while that mood is still there.
         */
        public static final String SAVED = "turbo_saved";
        /** Kept beside it while the launcher's „Słaby komp / laptop” is on: "on" – that switched turbo on, "own" – it was on already. */
        public static final String LAUNCHER = "turbo_launcher";

        private final Setting.Bool limits = bool("turbo_limits", true);
        private final Setting.Bool effects = bool("turbo_effects", true);
        private final Setting.Slider particles = slider("turbo_particles", 0.5f, 0f, 1f, 0.05f, "%");
        private final Setting.Bool animations = bool("turbo_animations", false);

        public Turbo() {
            super("turbo", "turbo", Category.PERFORMANCE, false);
        }

        private String mode() {
            return (limits.on() ? "L" : "l") + (effects.on() ? "E" : "e");
        }

        @Override
        public void onEnable() {
            engage();
        }

        @Override
        public void onDisable() {
            release();
        }

        @Override
        public void tick() {
            // one of its two switches changed while it is on: give back, then take again with the new choice
            Object saved = data().values.get(SAVED);
            if (!(saved instanceof String s) || !s.startsWith(mode() + "|")) engage();
        }

        /**
         * The launcher's „Słaby komp / laptop” (Config.turbo), looked at once when the modules start: the mode switched
         * on → turbo goes on, once – a player who switches it off here plays without it; the mode gone → what it
         * switched on goes off again.
         */
        public void launcher(boolean mode) {
            Object before = data().values.get(LAUNCHER);
            if (mode == (before != null)) return;
            if (mode) {
                data().values.put(LAUNCHER, enabled() ? "own" : "on");
                setEnabled(true);
            } else {
                data().values.remove(LAUNCHER);
                if ("on".equals(before)) setEnabled(false);
            }
            Hammer.config().markDirty();
        }

        private void engage() {
            Object old = data().values.get(SAVED);
            if (old instanceof String s && s.startsWith(mode() + "|")) return; // already taken (the game was restarted)
            if (old != null) release();
            StringBuilder sb = new StringBuilder(mode()).append('|');
            if (limits.on()) for (String id : LIMITS) set(id, true, sb);
            if (effects.on()) for (String id : HEAVY) set(id, false, sb);
            data().values.put(SAVED, sb.toString());
            Hammer.config().markDirty();
        }

        /** Switches a module and notes it – only when that really changes something. */
        private static void set(String id, boolean on, StringBuilder sb) {
            Module m = Modules.byId(id);
            if (m == null || m.enabled() == on) return;
            sb.append(id).append(on ? '+' : lent(id) ? '~' : '-').append(',');
            m.setEnabled(on);
        }

        private static boolean lent(String id) {
            return Modules.moods != null && Modules.moods.lent(id);
        }

        private void release() {
            Object old = data().values.remove(SAVED);
            if (!(old instanceof String s)) return;
            for (String part : s.substring(s.indexOf('|') + 1).split(",")) {
                if (part.length() < 2) continue;
                boolean turnedOn = part.endsWith("+");
                String id = part.substring(0, part.length() - 1);
                if (part.endsWith("~") && !lent(id)) continue; // (the mood is gone, and the player has it off)
                Module m = Modules.byId(id);
                // still as turbo left it → back to what it was; changed by hand since → the player's choice stays
                if (m != null && m.enabled() == turnedOn) m.setEnabled(!turnedOn);
            }
            Hammer.config().markDirty();
        }

        /** The ids turbo is holding switched off / on right now (tests, the HUD). */
        public List<String> held() {
            Object saved = data().values.get(SAVED);
            if (!(saved instanceof String s)) return List.of();
            List<String> out = new java.util.ArrayList<>();
            for (String part : s.substring(s.indexOf('|') + 1).split(",")) if (part.length() >= 2) out.add(part);
            return out;
        }

        /** One more thinning of the particles while turbo is on (on top of the „Cząsteczki” module). */
        public boolean keepParticle() {
            float a = particles.value();
            return a >= 0.999f || ThreadLocalRandom.current().nextFloat() < a;
        }

        /** (with the launcher's „Słaby komp / laptop” always – the mode goes for every frame there is) */
        public boolean freezesTextures() {
            return animations.on() || Hammer.config().turbo;
        }
    }

    /** „Mój nick pod F5”: your own name tag over your head in third person, as the others see it. */
    public static final class OwnName extends Module {
        public OwnName() {
            super("ownname", "idcard", Category.VISUAL, false);
        }
    }
}
