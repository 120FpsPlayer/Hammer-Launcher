package pl.hammershop.client.module.feature;

import pl.hammershop.client.Hammer;
import pl.hammershop.client.core.Config;
import pl.hammershop.client.core.EntranceScenes;
import pl.hammershop.client.core.Seasons;
import pl.hammershop.client.core.Entrances;
import pl.hammershop.client.core.Styles;
import pl.hammershop.client.module.Module;
import pl.hammershop.client.module.PanelHeader;
import pl.hammershop.client.module.Setting;
import pl.hammershop.client.screens.SpraysScreen;
import pl.hammershop.client.ui.Draw;
import pl.hammershop.client.ui.Font;
import pl.hammershop.client.ui.Theme;
import pl.hammershop.client.ui.Ui;

import java.util.List;

/**
 * „Wejście z efektem”: the player who joins a server appears with a show ({@link Entrances}). Which one is worn is picked
 * in the launcher (Skórka); here are the switches and a wall of all twelve – a click plays one at the player's feet,
 * also one they do not have: only their own screen shows it then.
 */
public final class EntranceModule extends Module implements PanelHeader {
    /** The picture atlas (textures/entrances.png): the shows in the order of {@link Styles#ENTRANCES}. */
    public static final int TILE = 128, COLS = 6;

    private final Setting.Bool others = bool("others", true);
    private final Setting.Bool sound = bool("sound", true);
    private final Setting.Bool camera = bool("camera", true);
    private final Setting.Bool singleplayer = bool("singleplayer", true);

    public EntranceModule() {
        super("entrance", "portal", Category.GAMEPLAY, true);
    }

    /** „Wejścia innych graczy”. */
    public boolean others() {
        return others.on();
    }

    public boolean sound() {
        return sound.on();
    }

    /** „Animacja kamery”: the camera flies out and back into the eyes ({@link pl.hammershop.client.core.Arrival}). */
    public boolean camera() {
        return camera.on();
    }

    /** „Także w jednym graczu”: the own one plays in a world of one's own too. */
    public boolean singleplayer() {
        return singleplayer.on();
    }

    // ───────────── the wall of pictures in the module panel ─────────────

    private static final float GAP = 6, LABEL = 15, LINE = 20;

    private static float tile(float w) {
        return (w - GAP * (COLS - 1)) / COLS;
    }

    private List<String> shown = Styles.ENTRANCES;

    /** What the wall shows: every entrance of the Sklep – and those of the seasons the player has won. */
    private List<String> shown() {
        Config c = Hammer.config();
        int n = Styles.ENTRANCES.size();
        for (int i = 0; c != null && i < EntranceScenes.count(); i++) if (Seasons.of(Styles.ENTRANCE, EntranceScenes.id(i)) > 0 && c.owns(Styles.ENTRANCE, EntranceScenes.id(i))) n++;
        if (n != shown.size()) {
            List<String> all = new java.util.ArrayList<>(Styles.ENTRANCES);
            for (int i = 0; i < EntranceScenes.count(); i++) if (Seasons.of(Styles.ENTRANCE, EntranceScenes.id(i)) > 0 && c.owns(Styles.ENTRANCE, EntranceScenes.id(i))) all.add(EntranceScenes.id(i));
            shown = List.copyOf(all);
        }
        return shown;
    }

    @Override
    public float headerHeight(float w) {
        int rows = (shown().size() + COLS - 1) / COLS;
        return LINE + rows * (tile(w) + LABEL) + (rows - 1) * GAP;
    }

    @Override
    public void header(Ui ui, float x, float y, float w) {
        Draw d = ui.d;
        List<String> ids = shown();
        Config c = Hammer.config();
        boolean plus = Hammer.plus(), world = Hammer.game().inWorld();
        String worn = Styles.own(Styles.ENTRANCE);
        String line = worn == null ? Hammer.t("entrance.none") : Hammer.t("entrance.worn", Hammer.t("entrance." + worn));
        String how = Hammer.t(world ? "entrance.try" : "entrance.try_world");
        float hw = d.textWidth(how, 8, Font.MEDIUM);
        d.icon(worn == null ? "info" : "portal", x + 1, y + 1, 10, Theme.accentLight());
        d.text(d.ellipsis(line, w - hw - 30, 8.5f, Font.MEDIUM), x + 16, y + 1, 8.5f, worn == null ? Theme.DIM : Theme.TEXT, Font.MEDIUM);
        d.textRight(how, x + w, y + 1.5f, 8, Theme.DIM, Font.MEDIUM);
        y += LINE;
        float size = tile(w);
        int texW = TILE * COLS, texH = TILE * ((EntranceScenes.count() + COLS - 1) / COLS);
        for (int i = 0; i < ids.size(); i++) {
            String id = ids.get(i);
            int pic = EntranceScenes.kind(id); // its place in the picture: every scene there is, in their own order
            float tx = x + (i % COLS) * (size + GAP), ty = y + (i / COLS) * (size + LABEL + GAP);
            boolean hot = ui.hover(tx, ty, size, size + LABEL), on = id.equals(worn), mine = c != null && c.mayUse(plus, Styles.ENTRANCE, id);
            float a = ui.hoverAnim("entrance." + id, hot && world);
            float edge = on ? 1.5f : 0.75f;
            d.rrect(tx, ty, size, size + LABEL, 8, on ? Theme.accent() : Draw.mix(0xFF382A20, 0xFF7A5636, a));
            d.rgradient(tx + edge, ty + edge, size - 2 * edge, size + LABEL - 2 * edge, 8 - edge, Draw.mix(0xFF241A14, 0xFF3A271A, a), 0xFF15100D);
            d.glow(tx + size / 2f, ty + size * 0.55f, size * (0.5f + 0.08f * a), Draw.alpha(Theme.accent(), 0.10f + 0.14f * a));
            // the picture comes a little closer under the mouse
            float grow = 2 * a;
            d.region("entrances", texW, texH, (pic % COLS) * TILE, (pic / COLS) * TILE, TILE, TILE, tx + 1 - grow, ty + 1 - grow, size - 2 + 2 * grow, size - 2 + 2 * grow, 0xFFFFFFFF);
            if (!mine) SpraysScreen.chip(d, c != null && c.plusCovers(Styles.ENTRANCE, id) ? "Hammer+" : Hammer.t("plus.shop_badge"), tx + size / 2f, ty + size - 2, 1, 1 - a);
            if (a > 0.02f) {
                String play = Hammer.t("entrance.play");
                float pw = d.textWidth(play, 7.5f, Font.BOLD) + 14, px = tx + (size - pw) / 2f, py = ty + size - 20 - 2 * a;
                d.rrect(px, py, pw, 15, 7.5f, Draw.alpha(Theme.accent(), a));
                d.textCentered(play, tx + size / 2f, py + 3, 7.5f, Draw.alpha(Theme.INK, a), Font.BOLD);
            }
            d.textCentered(d.ellipsis(Hammer.t("entrance." + id), size - 6, 7.5f, Font.MEDIUM), tx + size / 2f, ty + size + 2, 7.5f, on ? Theme.accentLight() : Theme.TEXT, Font.MEDIUM);
            if (ui.click(tx, ty, size, size + LABEL) && world) {
                Hammer.platform().clickSound();
                Entrances.tryOut(EntranceScenes.kind(id));
                Hammer.config().saveIfDirty();
                Hammer.platform().show(null); // the show is in the world, not in the panel
            }
        }
    }
}
