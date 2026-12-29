package pl.hammershop.client.module.feature;

import pl.hammershop.client.core.TntClock;
import pl.hammershop.client.core.TntLabel;
import pl.hammershop.client.module.Module;
import pl.hammershop.client.module.Setting;

/**
 * „Licznik TNT”: over every lit TNT one sees, how long until it goes off ({@link TntClock}, drawn as {@link TntLabel} says). Only
 * what the game itself keeps for the TNT it draws: never through a block, gone with F1, and nothing goes to the server.
 */
public final class TntTimer extends Module {
    private final Setting.Bool tenths = bool("tnt_tenths", true);
    private final Setting.Bool bar = bool("tnt_bar", true);
    private final Setting.Bool carts = bool("tnt_carts", true);
    private final Setting.Slider size = slider("tnt_size", 1f, 0.5f, 2f, 0.1f, "x");
    private final Setting.Slider range = slider("tnt_range", 40, 8, 64, 4, "");
    private final Setting.Bool ownColor = bool("tnt_own_color", false);
    private final Setting.Color color = color("tnt_color", 0xFFFFD23A, true);

    public TntTimer() {
        super("tnttimer", "bomb", Category.COMBAT, true);
        color.shown = ownColor::on;
        color.chromaPremium = true;
    }

    public boolean tenths() {
        return tenths.on();
    }

    public boolean bar() {
        return bar.on();
    }

    /** Minecarts with TNT too. */
    public boolean carts() {
        return carts.on();
    }

    public float size() {
        return size.value();
    }

    /** Blocks from the camera. */
    public float range() {
        return range.value();
    }

    /** The colour (RGB) with so many ticks left. */
    public int color(float ticks) {
        return ownColor.on() ? color.argb() & 0xFFFFFF : TntLabel.tint(ticks);
    }

    @Override
    public void onDisable() {
        TntClock.clear();
    }
}
