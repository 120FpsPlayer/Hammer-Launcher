package pl.hammershop.client.module.feature;

import pl.hammershop.client.core.Skies;
import pl.hammershop.client.module.Module;
import pl.hammershop.client.module.Setting;

/**
 * Niebo: one of our own skies ({@link Skies}) instead of the game's – a galaxy, an aurora, hellfire, a sunset, a black
 * hole … The first {@link Skies#FREE} are for everyone, the rest need Hammer+ – or the sky itself, unlocked with a code
 * in the launcher (the launcher file's "unlocked.skies"). Only on your screen; the time of day,
 * the time changer and the rain still change it. Picked in the module panel (the „Świat” tab).
 */
public final class SkyModule extends Module {
    private final Setting.Choice sky = choice("sky", 3, Skies.IDS);
    private final Setting.Bool night = bool("sky_night", true);
    private final Setting.Bool fog = bool("sky_fog", true);
    private final Setting.Bool clouds = bool("sky_clouds", true);

    public SkyModule() {
        super("sky", "sky", Category.WORLD, false);
        sky.premiumFrom = Skies.FREE;
        // a sky unlocked with a code in the launcher ("unlocked.skies") is the player's own, with or without Hammer+
        sky.owned = i -> pl.hammershop.client.Hammer.config() != null && pl.hammershop.client.Hammer.config().owns(pl.hammershop.client.core.Config.UNLOCKED_SKIES, Skies.IDS[i]);
    }

    /** The picked sky's id (a Hammer+ one falls back to the default once it is neither covered by Hammer+ nor owned). */
    public String sky() {
        return Skies.IDS[Math.max(0, Math.min(Skies.IDS.length - 1, sky.get()))];
    }

    public Setting.Choice choice() {
        return sky;
    }

    /** Picks a sky by id; false for an unknown one or a Hammer+ one the player neither has Hammer+ for nor owns. */
    public boolean pick(String id) {
        int i = Skies.index(id);
        if (i < 0 || sky.locked(i)) return false;
        sky.set(i);
        return true;
    }

    /** Day skies get dark at night and show stars. */
    public boolean darkenAtNight() {
        return night.on();
    }

    /** The fog and the far terrain fade to the sky's horizon instead of the game's blue. */
    public boolean fog() {
        return fog.on();
    }

    /** The game's own clouds: kept over the day skies when switched on, never over the night and space ones. */
    public boolean gameClouds() {
        return clouds.on() && Skies.cloudy(sky());
    }
}
