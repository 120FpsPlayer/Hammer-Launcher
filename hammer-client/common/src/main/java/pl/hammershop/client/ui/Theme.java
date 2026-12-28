package pl.hammershop.client.ui;

import pl.hammershop.client.Hammer;

/**
 * Colours of the Hammer UI: warm dark panels and an accent the player can change. The words and grounds have two sets –
 * one for the solid panels of the classic look, one for glass, where a ground is a film over the picture behind and the
 * quiet words are paler so they read on any colour. {@link #refresh} picks the set before a frame is drawn.
 */
public final class Theme {
    public static int TEXT;
    public static int MUTED;
    public static int DIM;
    public static final int INK = 0xFF2A1405;
    public static final int BG = 0xFF0E0B09;
    /** The ground of a window and of a dropdown: {@link Draw#panel} turns these two into a pane of glass. */
    public static int PANEL;
    public static int PANEL_SOLID;
    public static int CARD;
    public static int CARD_HOVER;
    public static int FIELD;
    public static int LINE;
    public static int LINE_STRONG;
    /** The well behind a list or a side bar in a window. */
    public static int WELL;
    /** What a switched-off switch and the empty part of a slider look like. */
    public static int GROOVE;

    private static int set = -1;

    static {
        refresh();
    }

    /** The colours of the look that is on now (cheap – called before every frame). */
    public static void refresh() {
        boolean glass = Glass.on();
        if (set == (glass ? 1 : 0)) return;
        set = glass ? 1 : 0;
        TEXT = glass ? 0xFFFFF8F0 : 0xFFF7EFE7;
        MUTED = glass ? 0xE0FFF2E4 : 0xFFB9A797;
        DIM = glass ? 0xB4FFEEDD : 0xFF85725F;
        PANEL = 0xF5161009;
        PANEL_SOLID = 0xFF17110B;
        CARD = glass ? 0x1CFFFFFF : 0xFF1F1811;
        CARD_HOVER = glass ? 0x33FFFFFF : 0xFF2A2017;
        FIELD = glass ? 0x47120A16 : 0xFF120D08;
        LINE = glass ? 0x3DFFFFFF : 0x26FFC48C;
        LINE_STRONG = glass ? 0x73FFFFFF : 0x4DFFC48C;
        WELL = glass ? 0x2E120A16 : 0xFF120D08;
        GROOVE = glass ? 0x48180E1E : 0xFF3A2E24;
    }

    public static final int OK = 0xFF5EE08D;
    public static final int WARN = 0xFFFFC857;
    public static final int ERR = 0xFFFF7A7A;
    public static final int DISCORD = 0xFF5865F2;
    public static final int DISCORD_LIGHT = 0xFF7983F5;

    /** id, main, light, dark */
    public static final String[] ACCENT_IDS = {"orange", "gold", "red", "pink", "purple", "blue", "cyan", "green"};
    private static final int[][] ACCENTS = {
            {0xFFFF9F43, 0xFFFFC27E, 0xFFF07A1C},
            {0xFFFFC83D, 0xFFFFE08A, 0xFFE0A106},
            {0xFFFF6B6B, 0xFFFFA3A3, 0xFFD83A3A},
            {0xFFFF7EB6, 0xFFFFB3D4, 0xFFE0468C},
            {0xFFB18CFF, 0xFFD3BFFF, 0xFF7C4DFF},
            {0xFF5CA8FF, 0xFFA3CEFF, 0xFF2979E0},
            {0xFF4DD9E6, 0xFF9CECF3, 0xFF14A8B8},
            {0xFF5EE08D, 0xFFA5F0BF, 0xFF2BB35F},
    };

    private Theme() {
    }

    private static int[] accentSet() {
        String id = Hammer.config() != null ? Hammer.config().accent : "orange";
        for (int i = 0; i < ACCENT_IDS.length; i++) if (ACCENT_IDS[i].equals(id)) return ACCENTS[i];
        return ACCENTS[0];
    }

    public static int accent() {
        return accentSet()[0];
    }

    public static int accentLight() {
        return accentSet()[1];
    }

    public static int accentDark() {
        return accentSet()[2];
    }

    public static int accentOf(String id) {
        for (int i = 0; i < ACCENT_IDS.length; i++) if (ACCENT_IDS[i].equals(id)) return ACCENTS[i][0];
        return ACCENTS[0][0];
    }
}
