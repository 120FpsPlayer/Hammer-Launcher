package pl.hammershop.client.screens;

import pl.hammershop.client.Hammer;
import pl.hammershop.client.core.EmoteRig;
import pl.hammershop.client.core.Emotes;
import pl.hammershop.client.core.Moves;
import pl.hammershop.client.core.Styles;
import pl.hammershop.client.ui.Draw;
import pl.hammershop.client.ui.Font;
import pl.hammershop.client.ui.Theme;
import pl.hammershop.client.ui.Ui;

/** „Chód i poza” in the module panel: two panes with the little figure of the emote wheel, walking and standing the way the player picked. */
public final class MovesPanel {
    public static final float HEIGHT = 96;
    private static final float GAP = 8;
    private static final EmoteFigure.Look LOOK = new EmoteFigure.Look(0xFFF2DCC2, 0xFFE8892F, 0xFF4E3726, 0xFF20150D, PlusBadge.GOLD);
    private static final EmoteFigure.Look NONE = new EmoteFigure.Look(0xFFA59C93, 0xFF7A7067, 0xFF4D4640, 0xFF26211D, 0xFF8F8478);
    /** The game's own steps while walking: pairs a second. */
    private static final float PACE = 0.863f * 20 * Moves.CYCLES;
    private static final float[] POSE = new float[Emotes.SIZE], RIG = new float[EmoteRig.SIZE];

    private MovesPanel() {
    }

    public static void draw(Ui ui, float x, float y, float w) {
        float pane = (w - GAP) / 2;
        pane(ui, Styles.WALK, x, y, pane);
        pane(ui, Styles.POSE, x + pane + GAP, y, pane);
    }

    private static void pane(Ui ui, String slot, float x, float y, float w) {
        Draw d = ui.d;
        String id = Styles.own(slot);
        boolean walk = Styles.WALK.equals(slot), moving = Hammer.animations();
        float h = HEIGHT - 8, fig = Math.min(w * 0.42f, 70);
        d.rrect(x, y, w, h, 9, id == null ? 0xFF33261D : Draw.mix(0xFF382A20, Theme.accent(), 0.35f));
        d.rgradient(x + 0.75f, y + 0.75f, w - 1.5f, h - 1.5f, 8.25f, 0xFF241A14, 0xFF15100D);
        float cx = x + fig / 2 + 4, cy = y + h / 2 + 1;
        d.glow(cx, cy, fig * 0.62f, Draw.alpha(Theme.accent(), id == null ? 0.07f : 0.2f));
        // (the shadow under the feet)
        d.rrect(cx - 13, y + h - 12.5f, 26, 4, 2, 0x50000000);
        EmoteRig.stand(RIG);
        if (id != null) {
            if (walk) Moves.walk(id, moving ? ui.time * PACE * Moves.rate(id) : Moves.still(id), 1, 0.35f, 0, 0, 0, POSE);
            else Moves.pose(id, moving ? ui.time : Moves.still(id), 0, 0, POSE);
            Moves.lay(POSE, 1, 1, RIG);
        }
        EmoteFigure.joints(d, RIG, cx, cy, h * 0.74f, -0.5f + (moving && id != null ? 0.16f * (float) Math.sin(ui.time * 0.9f) : 0), id == null ? NONE : LOOK, id == null ? 0.55f : 1);
        float tx = x + fig + 12, room = x + w - 10 - tx, ty = y + h / 2 - 17;
        d.text(d.ellipsis(Hammer.t("moves." + slot).toUpperCase(java.util.Locale.ROOT), room, 7, Font.BOLD), tx, ty, 7, Theme.accentLight(), Font.BOLD);
        if (id != null) {
            d.text(d.ellipsis(Hammer.t("moves." + id), room, 10.5f, Font.BOLD), tx, ty + 11, 10.5f, Theme.TEXT, Font.BOLD);
            return;
        }
        ty += 12;
        for (String line : d.wrap(Hammer.t("moves.none"), room, 7.5f, Font.MEDIUM, 3)) {
            d.text(line, tx, ty, 7.5f, Theme.DIM, Font.MEDIUM);
            ty += 10;
        }
    }
}
