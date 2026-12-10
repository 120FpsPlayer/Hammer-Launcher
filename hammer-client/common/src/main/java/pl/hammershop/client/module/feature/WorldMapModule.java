package pl.hammershop.client.module.feature;

import pl.hammershop.client.Hammer;
import pl.hammershop.client.api.Keys;
import pl.hammershop.client.core.WorldMap;
import pl.hammershop.client.module.Module;
import pl.hammershop.client.module.Setting;

/**
 * The world map under M: everything you have seen from above, remembered per server and dimension, with your
 * waypoints. Drag to move, the mouse wheel zooms, a right click adds a waypoint there.
 */
public final class WorldMapModule extends Module {
    private final Setting.Bool remember = bool("worldmap_remember", true);
    private final Setting.Bool points = bool("worldmap_waypoints", true);
    private final Setting.Bool grid = bool("worldmap_grid", false);
    private final Setting.Bool caves = bool("worldmap_caves", true);

    public WorldMapModule() {
        super("worldmap", "map", Category.GAMEPLAY, true);
    }

    @Override
    public String note() {
        return Hammer.t("module.worldmap.note", Hammer.platform().keyName(Keys.MAP.id));
    }

    /** Called every frame in a world while the module is on. */
    public void frame() {
        WorldMap.remember(remember.on());
        WorldMap.frame(Hammer.platform(), caves.on());
    }

    public boolean waypoints() {
        return points.on();
    }

    /** Chunk lines when zoomed in. */
    public boolean grid() {
        return grid.on();
    }
}
