package pl.hammershop.client.module.feature;

import pl.hammershop.client.Hammer;
import pl.hammershop.client.api.Game;
import pl.hammershop.client.api.Keys;
import pl.hammershop.client.api.Platform;
import pl.hammershop.client.core.Lang;
import pl.hammershop.client.core.PhotoMode;
import pl.hammershop.client.core.Waypoints;
import pl.hammershop.client.module.Module;
import pl.hammershop.client.module.Setting;

/** Hammer Client 2.9: photo mode, the session summary, the death point, AFK mode, the chat calculator and the pause panel. */
public final class Extras {
    private Extras() {
    }

    /** „Tryb foto”: see {@link PhotoMode}. The numbers here are what the photo screen's sliders change. */
    public static final class Photo extends Module {
        public final Setting.Slider distance = slider("photo_distance", 4f, PhotoMode.MIN_DISTANCE, PhotoMode.MAX_DISTANCE, 0.1f, " m");
        public final Setting.Slider fov = slider("photo_fov", 70f, 20f, 110f, 1f, "°");
        public final Setting.Choice filter = choice("photo_filter", 0, PhotoMode.FILTERS);
        public final Setting.Slider vignette = slider("photo_vignette", 0.3f, 0f, 1f, 0.05f, "%");
        public final Setting.Bool mark = bool("photo_mark", true);
        public final Setting.Bool bars = bool("photo_bars", false);
        public final Setting.Bool grid = bool("photo_grid", false);

        public Photo() {
            super("photo", "camera", Category.VISUAL, true);
        }

        @Override
        public String note() {
            return Lang.t("module.photo.note", Hammer.platform().keyName(Keys.PHOTO.id));
        }

        @Override
        public void onDisable() {
            Hammer.photo().close(Hammer.platform());
        }

        /** The filter to show: none where this game version cannot colour the picture. */
        public int filterIndex() {
            return Hammer.platform().supports(Platform.Feature.PHOTO_FILTERS) ? filter.get() : 0;
        }
    }

    /** „Podsumowanie sesji”: the card „Twoja sesja” (its key, the pause panel, and after you leave a world). */
    public static final class Summary extends Module {
        private final Setting.Bool onLeave = bool("summary_on_leave", true);

        public Summary() {
            super("summary", "chart", Category.GAMEPLAY, true);
        }

        @Override
        public String note() {
            return Lang.t("module.summary.note", Hammer.platform().keyName(Keys.SESSION.id));
        }

        /** Show the card on the main menu after leaving a world. */
        public boolean onLeave() {
            return onLeave.on();
        }
    }

    /**
     * „Punkt śmierci”: where you died is kept as a waypoint (one per dimension) – the chat tells the coordinates and
     * the distance once you are back, the compass strip, the minimap and the world map show the way, and the marker
     * goes away when you reach the place.
     */
    public static final class DeathPoint extends Module {
        private final Setting.Bool chat = bool("death_chat", true);
        private final Setting.Bool clear = bool("death_clear", true);
        /** Blocks from the point at which it counts as reached. */
        static final double REACHED = 3.5;
        private long diedAt;

        public DeathPoint() {
            super("deathpoint", "skull", Category.GAMEPLAY, true);
        }

        private String lastDim = "";

        /** The player just died in this dimension (the point was just made). */
        public void died(String dimension) {
            lastDim = dimension == null ? "" : dimension;
            diedAt = System.currentTimeMillis();
        }

        /**
         * The chat line after a respawn. `distance` is null when the death was in another dimension (`dimension` is its
         * name). While streamer mode hides the coordinates the line never carries them: only how far it is, or the
         * dimension.
         */
        public static String chatText(String where, String distance, String dimension, boolean hideCoords) {
            if (distance != null) return hideCoords ? Lang.t("death.chat_hidden", distance) : Lang.t("death.chat", where, distance);
            return hideCoords ? Lang.t("death.chat_dim_hidden", dimension) : Lang.t("death.chat_dim", where, dimension);
        }

        /** Alive again: where it happened and how far it is from here. */
        public void respawned(Platform p) {
            if (!chat.on()) return;
            Game g = p.game();
            Waypoints.Point point = null;
            for (Waypoints.Point w : Waypoints.of(g.worldKey())) if (w.death && w.dim.equals(lastDim)) point = w;
            if (point == null) return;
            boolean same = point.dim.equals(g.dimension());
            p.localChat(chatText(point.x + ", " + point.y + ", " + point.z, same ? Waypoints.distanceText(Waypoints.distance(g, point)) : null,
                    Waypoints.dimensionName(point.dim), Hammer.streamerCoords()));
        }

        @Override
        public void tick() {
            if (!clear.on() || System.currentTimeMillis() - diedAt < 3000) return;
            Game g = Hammer.game();
            if (!g.inWorld() || g.health() <= 0) return;
            String world = g.worldKey(), dim = g.dimension();
            for (Waypoints.Point w : Waypoints.of(world)) {
                if (!w.death || !w.dim.equals(dim) || Waypoints.distance(g, w) > REACHED) continue;
                Waypoints.remove(world, w);
                Hammer.platform().actionBar(Lang.t("death.reached"));
                return;
            }
        }
    }

    /** „Tryb AFK”: see {@link pl.hammershop.client.core.Afk}. */
    public static final class AfkMode extends Module {
        private final Setting.Slider after = slider("afk_after", 5f, 1f, 30f, 1f, " min");
        private final Setting.Slider fps = slider("afk_fps", 10f, 5f, 60f, 5f, " FPS");
        private final Setting.Bool dim = bool("afk_dim", true);

        public AfkMode() {
            super("afk", "afk", Category.PERFORMANCE, false);
        }

        public long afterMs() {
            return Math.round(after.value()) * 60_000L;
        }

        public boolean away() {
            return Hammer.afk().away(System.currentTimeMillis(), afterMs());
        }

        /** The frame limit for this frame: the game's own, or the low one while away. */
        public int limit(int vanilla) {
            return away() ? Math.min(vanilla, Math.round(fps.value())) : vanilla;
        }

        public boolean dims() {
            return dim.on();
        }
    }

    /** „Kalkulator w czacie”: see {@link pl.hammershop.client.core.Calc}. */
    public static final class Calculator extends Module {
        public Calculator() {
            super("calculator", "calculator", Category.GAMEPLAY, true);
        }
    }

    /** „Menu pauzy Hammer”: the side panel on the game's pause menu (see PauseOverlay). */
    public static final class PauseMenu extends Module {
        private final Setting.Bool session = bool("pause_session", true);
        private final Setting.Bool switches = bool("pause_switches", true);

        public PauseMenu() {
            super("pausemenu", "pause", Category.GAMEPLAY, true);
        }

        public boolean session() {
            return session.on();
        }

        public boolean switches() {
            return switches.on();
        }
    }
}
