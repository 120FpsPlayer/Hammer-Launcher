package pl.hammershop.client.module.feature;

import pl.hammershop.client.module.Module;
import pl.hammershop.client.module.Setting;

/**
 * A picture in an item's tooltip: the slots of a shulker box with what is inside (instead of the game's short text
 * list), and the picture of a filled map.
 */
public final class ItemPreview extends Module {
    /** The game's colours of the 16 dyes (by dye id), as the shulker boxes are painted. */
    private static final int[] DYES = {
        0xF9FFFE, 0xF9801D, 0xC74EBD, 0x3AB3DA, 0xFED83D, 0x80C71F, 0xF38BAA, 0x474F52,
        0x9D9D97, 0x169C9C, 0x8932B8, 0x3C44AA, 0x835432, 0x5E7C16, 0xB02E26, 0x1D1D21,
    };
    /** An undyed shulker box. */
    private static final int PLAIN = 0x8E5F8E;

    private final Setting.Bool shulkers = bool("shulkers", true);
    private final Setting.Bool boxColor = bool("box_color", true);
    private final Setting.Bool maps = bool("maps", true);

    public ItemPreview() {
        super("itempreview", "box", Category.VISUAL, true);
    }

    public boolean shulkers() {
        return enabled() && shulkers.on();
    }

    public boolean maps() {
        return enabled() && maps.on();
    }

    /** The colour (RGB) behind the slots for a box painted with dye `dye` (0–15), or -1 for an undyed box. */
    public int boxColor(int dye) {
        if (!boxColor.on()) return 0x000000;
        return dye >= 0 && dye < DYES.length ? DYES[dye] : PLAIN;
    }

    /** Rows of 9 slots that show every item when the last one is in slot `last` (0-based, -1 = empty): 3 to 6. */
    public static int rows(int last) {
        return Math.max(3, Math.min(6, (last + 9) / 9));
    }
}
