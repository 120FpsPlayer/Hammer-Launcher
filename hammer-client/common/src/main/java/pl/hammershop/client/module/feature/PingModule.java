package pl.hammershop.client.module.feature;

import pl.hammershop.client.Hammer;
import pl.hammershop.client.api.Keys;
import pl.hammershop.client.core.Lang;
import pl.hammershop.client.module.Module;
import pl.hammershop.client.module.Setting;

/** „Pingi”: a key marks the block one looks at, friends on the same server see it ({@link pl.hammershop.client.core.Pings}). */
public final class PingModule extends Module {
    private final Setting.Bool friends = bool("ping_friends", true);
    private final Setting.Slider life = slider("ping_life", 10, 4, 30, 1, " s");
    private final Setting.Slider size = slider("ping_size", 1f, 0.6f, 1.8f, 0.1f, "x");
    private final Setting.Bool distance = bool("ping_distance", true);
    private final Setting.Bool arrows = bool("ping_arrows", true);
    private final Setting.Bool maps = bool("ping_maps", true);
    private final Setting.Bool sound = bool("ping_sound", true);
    private final Setting.Choice colors = choice("pings_colors", 0, "ping_by_kind", "ping_by_person");
    private final Setting.Bool ownColor = bool("ping_own_color", false);
    private final Setting.Color color = color("ping_color", 0xFFFFA24A, true);

    public PingModule() {
        super("pings", "pin", Category.GAMEPLAY, true);
        color.shown = ownColor::on;
        color.chromaPremium = true;
        colors.shown = friends::on;
    }

    @Override
    public String note() {
        return Lang.t("module.pings.note", Hammer.platform().keyName(Keys.PING.id));
    }

    /** Friends' pings are shown. */
    public boolean friends() {
        return friends.on();
    }

    public long lifeMs() {
        return Math.round(life.value() * 1000);
    }

    public float size() {
        return size.value();
    }

    public boolean distance() {
        return distance.on();
    }

    /** At the edge of the screen for what is out of sight. */
    public boolean arrows() {
        return arrows.on();
    }

    /** Also on the compass and the minimap. */
    public boolean maps() {
        return maps.on();
    }

    public boolean sound() {
        return sound.on();
    }

    /** Every friend a colour of their own (else the kind says the colour). */
    public boolean byPerson() {
        return colors.get() == 1;
    }

    public boolean ownColor() {
        return ownColor.on();
    }

    public int color() {
        return color.argb() | 0xFF000000;
    }
}
