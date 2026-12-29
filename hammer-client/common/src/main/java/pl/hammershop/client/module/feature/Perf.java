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
