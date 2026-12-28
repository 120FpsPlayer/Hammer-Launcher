package pl.hammershop.client.screens;

import pl.hammershop.client.Hammer;
import pl.hammershop.client.api.Platform;
import pl.hammershop.client.core.Session;
import pl.hammershop.client.ui.Aura;
import pl.hammershop.client.ui.Draw;
import pl.hammershop.client.ui.Font;
import pl.hammershop.client.ui.Theme;
import pl.hammershop.client.ui.Ui;
import pl.hammershop.client.ui.UiScreen;

import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.List;

/**
 * The card „Twoja sesja”: what you did in this world since you joined – on the Hammer backdrop, so the whole screen is
 * a picture worth keeping. „Zapisz jako obrazek” hides the buttons for a moment and takes an ordinary screenshot.
 */
public class SessionScreen extends UiScreen {
    static final int CLEAN_FRAMES = 3;
    private boolean shotWanted;
    private int cleanFrames;
    private String message;
    private float messageAt = -10f;
    private final String date = LocalDate.now().format(DateTimeFormatter.ofPattern("dd.MM.yyyy"));

    /** 20 times per second while the card is open: the picture is taken between two frames, as F2 does. */
    public void tick(Platform p) {
        if (!shotWanted || cleanFrames < CLEAN_FRAMES) return;
        shotWanted = false;
        messageAt = state.age();
        message = Hammer.t("summary.saving");
        p.screenshot(text -> {
            message = text;
            messageAt = state.age();
        });
    }

    @Override
    public boolean hidesHud() {
        return true;
    }

    @Override
    public void render(Ui ui) {
        Draw d = ui.d;
        Session s = Hammer.session();
        long now = System.currentTimeMillis();
        float in = ui.enter(0f, 0.45f);
        Backdrop.menu(ui, false);
        d.fill(0, 0, ui.w, ui.h, 0x66080503);

        float pw = Math.min(560, ui.w - 48);
        float ph = 292;
        float px = (ui.w - pw) / 2f;
        float py = Math.max(14, (ui.h - ph - 46) / 2f) + (1 - in) * 16;

        // the card, with its aura
        d.glow(ui.w / 2f, py + ph / 2f, pw * 0.72f, Draw.alpha(Theme.accent(), 0.10f * in));
        d.shadow(px, py, pw, ph, 26, 0xB3000000);
        d.panel(px, py, pw, ph, 16, Theme.PANEL, Theme.LINE_STRONG);
        d.rgradient(px + 1, py + 1, pw - 2, 64, 15, Draw.alpha(Theme.accent(), 0.16f), Draw.alpha(Theme.accent(), 0f));
        Aura.halo(ui, px + 40, py + 36, 30, in, true);
        d.logo(px + 22, py + 18, 36, Draw.alpha(0xFFFFFFFF, in));
        d.text(Hammer.t("summary.title"), px + 70, py + 16, 18, Theme.TEXT, Font.BOLD);
        // streamer mode: no server address, and the name picked for the stream instead of the nick (or no name at all)
        String world = Hammer.worldLabel(s.world());
        String who = Hammer.ownName();
        String sub = (world.isEmpty() ? "" : world + "  ·  ") + (who == null || who.isEmpty() ? "" : who + "  ·  ") + date;
        d.text(d.ellipsis(sub, pw - 100, 8.5f, Font.MEDIUM), px + 71, py + 39, 8.5f, Theme.MUTED, Font.MEDIUM);

        // the tiles: 4 × 2
        List<String[]> tiles = s.tiles(now);
        int cols = 4;
        float gap = 10;
        float tx = px + 22, ty = py + 76;
        float tw = (pw - 44 - gap * (cols - 1)) / cols;
        float th = 84;
        for (int i = 0; i < tiles.size(); i++) {
            String[] t = tiles.get(i);
            float x = tx + (i % cols) * (tw + gap);
            float y = ty + (i / cols) * (th + gap);
            float a = ui.enter(0.08f + i * 0.04f, 0.4f);
            float lift = (1 - a) * 8;
            d.panel(x, y + lift, tw, th, 11, Draw.alpha(Theme.CARD, a), Draw.alpha(Theme.LINE, a));
            d.rrect(x + 10, y + lift + 10, 24, 24, 8, Draw.alpha(Theme.accent(), 0.15f * a));
            d.icon(t[0], x + 16, y + lift + 16, 12, Draw.alpha(Theme.accent(), a));
            d.text(d.ellipsis(t[1], tw - 18, 15, Font.BOLD), x + 10, y + lift + 41, 15, Draw.alpha(Theme.TEXT, a), Font.BOLD);
            d.text(d.ellipsis(Hammer.t(t[2]), tw - 18, 7.5f, Font.MEDIUM), x + 10.5f, y + lift + 63, 7.5f, Draw.alpha(Theme.DIM, a), Font.MEDIUM);
        }
        d.textCentered("Hammer Client " + Hammer.version() + "  ·  hammerclient.com", ui.w / 2f, py + ph - 19, 7.5f, Theme.DIM, Font.MEDIUM);

        if (shotWanted) {
            cleanFrames++;
            return;
        }
        // under the card: save as a picture, close
        float by = py + ph + 14;
        float bw = 178;
        if (ui.button("summary.save", Hammer.t("summary.save"), "image", ui.w / 2f - bw - 5, by, bw, 30, Ui.Style.HERO)) {
            shotWanted = true;
            cleanFrames = 0;
        }
        if (ui.button("summary.close", Hammer.t("summary.close"), "close", ui.w / 2f + 5, by, bw, 30, Ui.Style.SECONDARY)) {
            Hammer.back(this);
            return;
        }
        if (message != null && ui.time - messageAt < 6f) d.textCentered(d.ellipsis(message, ui.w - 40, 8, Font.MEDIUM), ui.w / 2f, by + 37, 8, Theme.OK, Font.MEDIUM);
    }
}
