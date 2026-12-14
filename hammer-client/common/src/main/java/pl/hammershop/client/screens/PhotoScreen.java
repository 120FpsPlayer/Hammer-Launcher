package pl.hammershop.client.screens;

import pl.hammershop.client.Hammer;
import pl.hammershop.client.api.Platform;
import pl.hammershop.client.core.PhotoMode;
import pl.hammershop.client.module.Modules;
import pl.hammershop.client.module.Setting;
import pl.hammershop.client.module.feature.Extras;
import pl.hammershop.client.ui.Draw;
import pl.hammershop.client.ui.Font;
import pl.hammershop.client.ui.Input;
import pl.hammershop.client.ui.Theme;
import pl.hammershop.client.ui.Ui;
import pl.hammershop.client.ui.UiScreen;

/**
 * „Tryb foto”: the world stays sharp behind a small panel – drag to circle your character, the wheel for the distance,
 * sliders for the tilt and the lens, colour filters, a vignette, cinema bars and the little „Hammer Client” mark.
 * Enter (or a click on the picture) hides the panel for a moment and takes an ordinary screenshot.
 */
public class PhotoScreen extends UiScreen {
    static final float PANEL_W = 188;
    private boolean folded;
    private boolean dragging;
    private float lastX;
    private float lastY;
    private float dragged;

    @Override
    public void opened() {
        Hammer.photo().open(Hammer.platform(), Hammer.game());
    }

    @Override
    public void closed() {
        Hammer.photo().close(Hammer.platform());
    }

    @Override
    public boolean blursWorld() {
        return false;
    }

    /** The height of one cinema bar on a w × h screen: the picture between the bars is 2.39 : 1. */
    public static float barHeight(float w, float h) {
        float bar = (h - w / 2.39f) / 2f;
        return bar >= h * 0.04f ? bar : h * 0.11f;
    }

    @Override
    public void render(Ui ui) {
        Extras.Photo m = Modules.photo;
        if (m == null) return;
        PhotoMode photo = Hammer.photo();
        Draw d = ui.d;
        boolean clean = photo.hidingPanel();

        // ── what ends up in the picture ──
        float vignette = m.vignette.value();
        if (vignette > 0) Vignette.draw(d, ui.w, ui.h, 0x000000, vignette);
        float bar = m.bars.on() ? barHeight(ui.w, ui.h) : 0f;
        if (bar > 0) {
            d.fill(0, 0, ui.w, bar, 0xFF000000);
            d.fill(0, ui.h - bar, ui.w, bar, 0xFF000000);
        }
        if (m.mark.on()) {
            String name = "Hammer Client";
            float tw = d.textWidth(name, 9, Font.BOLD);
            float mx = ui.w - tw - 34, my = ui.h - bar - 24;
            d.logo(mx, my - 1, 14, 0xD9FFFFFF);
            d.text(name, mx + 18.6f, my + 2.6f, 9, 0x8C000000, Font.BOLD);
            d.text(name, mx + 18, my + 2, 9, 0xD9FFFFFF, Font.BOLD);
        }
        if (clean) {
            photo.cleanFrame();
            return;
        }

        // ── everything below is only for the photographer ──
        if (m.grid.on()) {
            int line = 0x40FFFFFF;
            for (int i = 1; i <= 2; i++) {
                d.fill(ui.w * i / 3f, bar, 0.75f, ui.h - 2 * bar, line);
                d.fill(0, bar + (ui.h - 2 * bar) * i / 3f, ui.w, 0.75f, line);
            }
        }
        long since = photo.sinceShot();
        if (since >= 0 && since < 260) d.fill(0, 0, ui.w, ui.h, Draw.alpha(0xFFFFFFFF, 0.55f * (1f - since / 260f)));

        float px = ui.w - PANEL_W - 12, py = 12;
        float ph = folded ? 38 : panelHeight();
        boolean overPanel = ui.mx >= px - 4 && ui.my >= py - 4 && ui.my <= py + ph + 4;
        if (!panel(ui, m, photo, px, py, ph)) return;

        // the wheel: closer / further
        if (ui.scroll != 0 && !overPanel) {
            float dist = Math.max(PhotoMode.MIN_DISTANCE, Math.min(PhotoMode.MAX_DISTANCE, m.distance.value() - ui.scroll * 0.4f));
            m.distance.set(dist);
        }
        // a drag circles the player; a click that did not move takes the picture
        if (ui.pressed && !overPanel) {
            dragging = true;
            dragged = 0;
            lastX = ui.mx;
            lastY = ui.my;
            ui.pressed = false;
        }
        if (dragging) {
            float dx = ui.mx - lastX, dy = ui.my - lastY;
            if (ui.down) {
                photo.turn(dx, dy);
                dragged += Math.abs(dx) + Math.abs(dy);
                lastX = ui.mx;
                lastY = ui.my;
            } else {
                dragging = false;
                if (dragged < 3f) shoot(photo);
            }
        }
        if (ui.keyPressed(Input.KEY_ENTER)) shoot(photo);
        if (ui.keyPressed(Input.KEY_LEFT)) photo.turn(-12f, 0);
        if (ui.keyPressed(Input.KEY_RIGHT)) photo.turn(12f, 0);
        if (ui.keyPressed(Input.KEY_Q)) photo.setRoll(photo.roll() - 5f);
        if (ui.keyPressed(Input.KEY_E)) photo.setRoll(photo.roll() + 5f);

        // the hint and, after a picture, what the game said about it
        String saved = since >= 0 && since < 5000 ? (photo.shotMessage() != null ? photo.shotMessage() : Hammer.t("photo.saving")) : null;
        String hint = saved != null ? saved : Hammer.t("photo.hint");
        float hw = Math.min(ui.w - PANEL_W - 48, d.textWidth(hint, 7.5f, Font.MEDIUM) + 30);
        float hy = ui.h - bar - 30;
        d.rrect(12, hy, hw, 18, 9, saved != null ? 0xB3102A16 : 0x99100B07);
        d.icon(saved != null ? "ok" : "camera", 19, hy + 4.5f, 9, saved != null ? Theme.OK : Theme.accentLight());
        d.textIn(d.ellipsis(hint, hw - 30, 7.5f, Font.MEDIUM), 33, hy, 18, 7.5f, saved != null ? 0xFFD9FFE6 : Theme.TEXT, Font.MEDIUM);
    }

    private static void shoot(PhotoMode photo) {
        if (photo.hidingPanel()) return;
        Hammer.platform().clickSound();
        photo.shoot();
    }

    private static boolean filters() {
        return Hammer.platform().supports(Platform.Feature.PHOTO_FILTERS);
    }

    private static float panelHeight() {
        return 40 + 4 * 27 + (filters() ? 84 : 0) + 3 * 21 + 8 + 28 + 6 + 22 + 10;
    }

    /** The panel on the right; false = the screen was closed from it. */
    private boolean panel(Ui ui, Extras.Photo m, PhotoMode photo, float x, float y, float h) {
        Draw d = ui.d;
        float in = ui.enter(0f, 0.3f);
        x += (1 - in) * 20;
        d.shadow(x, y, PANEL_W, h, 16, 0x80000000);
        d.panel(x, y, PANEL_W, h, 12, 0xEB161009, Theme.LINE_STRONG);
        d.rrect(x + 10, y + 8, 22, 22, 7, Draw.alpha(Theme.accent(), 0.16f));
        d.icon("camera", x + 15.5f, y + 13.5f, 11, Theme.accent());
        d.text(Hammer.t("photo.title"), x + 39, y + 12.5f, 11, Theme.TEXT, Font.BOLD);
        if (ui.iconButton("photo.close", "close", x + PANEL_W - 30, y + 9, 20, Hammer.t("menu.back"))) {
            Hammer.back(this);
            return false;
        }
        if (ui.iconButton("photo.fold", folded ? "down" : "hidden", x + PANEL_W - 54, y + 9, 20, Hammer.t(folded ? "photo.unfold" : "photo.fold"))) folded = !folded;
        if (folded) return true;

        float ix = x + 12, iw = PANEL_W - 24, row = y + 40;
        row = slider(ui, m.distance, ix, row, iw);
        // the tilt is not kept between pictures: a crooked horizon next time would be a surprise
        d.text(Hammer.t("photo.roll"), ix, row, 8, Theme.MUTED, Font.MEDIUM);
        d.textRight(Math.round(photo.roll()) + "°", ix + iw, row, 8, Theme.accentLight(), Font.BOLD);
        float roll = ui.slider("photo.roll", photo.roll(), -PhotoMode.MAX_ROLL, PhotoMode.MAX_ROLL, 1f, ix, row + 10, iw);
        if (Math.abs(roll - photo.roll()) > 0.001f) photo.setRoll(roll);
        row += 27;
        row = slider(ui, m.fov, ix, row, iw);
        row = slider(ui, m.vignette, ix, row, iw);

        if (filters()) {
            d.text(m.filter.label(), ix, row + 1, 8, Theme.MUTED, Font.MEDIUM);
            String[] labels = m.filter.labels();
            int now = m.filter.get();
            float cw = (iw - 4) / 2f; // two in a row: „Czarno-białe” has to fit
            for (int i = 0; i < labels.length; i++) {
                float cx = ix + (i % 2) * (cw + 4), cy = row + 14 + (i / 2) * 22;
                boolean on = i == now;
                boolean hot = ui.hover(cx, cy, cw, 18);
                float a = ui.hoverAnim("photo.f" + i, hot);
                if (on) d.rrect(cx, cy, cw, 18, 6, Theme.accent());
                else d.panel(cx, cy, cw, 18, 6, Draw.alpha(0xFFFFFFFF, 0.03f + 0.05f * a), Theme.LINE);
                d.textCentered(d.ellipsis(labels[i], cw - 6, 7.5f, Font.BOLD), cx + cw / 2f, cy + 4.6f, 7.5f, on ? Theme.INK : Theme.TEXT, Font.BOLD);
                if (ui.click(cx, cy, cw, 18)) {
                    Hammer.platform().clickSound();
                    m.filter.set(i);
                }
            }
            row += 84;
        }
        row = toggle(ui, m.mark, ix, row, iw);
        row = toggle(ui, m.bars, ix, row, iw);
        row = toggle(ui, m.grid, ix, row, iw);
        row += 8;
        if (ui.button("photo.shoot", Hammer.t("photo.shoot"), "camera", ix, row, iw, 28, Ui.Style.HERO)) shoot(photo);
        row += 34;
        if (ui.button("photo.reset", Hammer.t("photo.reset"), "reset", ix, row, iw, 22, Ui.Style.SECONDARY)) {
            m.resetSettings();
            photo.setRoll(0);
        }
        return true;
    }

    private static float slider(Ui ui, Setting.Slider s, float x, float y, float w) {
        ui.d.text(s.label(), x, y, 8, Theme.MUTED, Font.MEDIUM);
        ui.d.textRight(s.text(), x + w, y, 8, Theme.accentLight(), Font.BOLD);
        float v = ui.slider("photo." + s.id, s.value(), s.min, s.max, s.step, x, y + 10, w);
        if (Math.abs(v - s.value()) > 0.0001f) s.set(v);
        return y + 27;
    }

    private static float toggle(Ui ui, Setting.Bool b, float x, float y, float w) {
        ui.d.textIn(b.label(), x, y, 18, 8, Theme.TEXT, Font.MEDIUM);
        boolean v = ui.toggle("photo." + b.id, b.on(), x + w - Ui.TOGGLE_W, y + 1);
        if (v != b.on()) b.set(v);
        return y + 21;
    }
}
