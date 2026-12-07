package pl.hammershop.client.screens;

import pl.hammershop.client.Hammer;
import pl.hammershop.client.core.CrosshairPixels;
import pl.hammershop.client.module.feature.Crosshair;
import pl.hammershop.client.ui.Draw;
import pl.hammershop.client.ui.Font;
import pl.hammershop.client.ui.Theme;
import pl.hammershop.client.ui.Ui;
import pl.hammershop.client.ui.UiScreen;

import java.util.ArrayDeque;

/**
 * Hammer+: draw your own crosshair pixel by pixel. Left button paints, right erases, a mirror copies every stroke to
 * the other side (or all four quarters). Start from scratch or from one of the ready-made shapes, see it at real size
 * over a bright and a dark background, and share it as a code. Every change is saved at once; „Używaj” switches the
 * crosshair to the drawing.
 */
public class CrosshairEditorScreen extends UiScreen {
    private static final int UNDO = 40;
    private static final String[] MIRRORS = {"crosshair.mirror_off", "crosshair.mirror_x", "crosshair.mirror_4"};

    private final Crosshair module;
    private final CrosshairPixels draft;
    private final ArrayDeque<CrosshairPixels> undo = new ArrayDeque<>();
    private int brush = 1;
    private int mirror = 2;
    private boolean stroke;
    private String message;
    private boolean messageBad;
    private float messageAt = -10f;

    public CrosshairEditorScreen(Crosshair module) {
        this.module = module;
        this.draft = new CrosshairPixels(module.pixels());
        if (draft.empty()) {
            CrosshairPixels start = CrosshairPixels.preset(module.custom() ? "cross" : module.style(), module.sizeValue(), module.gapValue(), 1);
            copy(start);
            save(); // so „Używaj” never switches to an empty drawing
        }
    }

    @Override
    public void render(Ui ui) {
        Draw d = ui.d;
        float in = ui.enter(0f, 0.3f);
        Backdrop.dim(ui, 0.62f * in);

        float pw = Math.min(600, ui.w - 32);
        float ph = Math.min(400, ui.h - 28);
        float px = (ui.w - pw) / 2f;
        float py = (ui.h - ph) / 2f + (1 - in) * 14;
        d.shadow(px, py, pw, ph, 22, 0x99000000);
        d.panel(px, py, pw, ph, 12, Theme.PANEL, Theme.LINE_STRONG);

        float x = px + 18;
        d.icon("brush", x + 2, py + 20, 13, Theme.accent());
        d.text(Hammer.t("crosshair.editor"), x + 22, py + 16, 13.5f, Theme.TEXT, Font.BOLD);
        d.text(Hammer.t("crosshair.editor.sub"), x + 22, py + 33, 8, Theme.DIM, Font.MEDIUM);
        if (ui.iconButton("close", "close", px + pw - 40, py + 17, 24, Hammer.t("menu.back"))) {
            Hammer.back(this);
            return;
        }

        // ── the grid ──
        float top = py + 58;
        float footer = 40;
        float cell = (float) Math.floor(Math.min(16, (ph - (top - py) - footer - 8) / CrosshairPixels.SIZE));
        float gs = cell * CrosshairPixels.SIZE;
        grid(ui, x, top, cell);

        // ── the tools on the right ──
        float rx = x + gs + 22;
        float rw = px + pw - 18 - rx;
        float y = top;
        d.text(Hammer.t("crosshair.colors"), rx, y, 8, Theme.MUTED, Font.BOLD);
        y += 13;
        palette(ui, rx, y);
        y += 30;

        d.text(Hammer.t("crosshair.mirror"), rx, y + 6, 8, Theme.MUTED, Font.BOLD);
        String[] labels = new String[MIRRORS.length];
        for (int i = 0; i < labels.length; i++) labels[i] = Hammer.t(MIRRORS[i]);
        mirror = ui.choice("mirror", labels, mirror, rx + rw - 130, y, 130, 22);
        y += 32;

        d.text(Hammer.t("crosshair.start_from"), rx, y, 8, Theme.MUTED, Font.BOLD);
        y += 13;
        y = presets(ui, rx, y, rw) + 10;

        preview(ui, rx, y, rw, Math.max(44, top + gs - y));

        // ── footer ──
        float fy = py + ph - 36;
        d.fill(x, fy - 8, pw - 36, 1, Theme.LINE);
        float bx = x;
        if (ui.button("undo", Hammer.t("crosshair.undo"), "reset", bx, fy, 78, 26, Ui.Style.SECONDARY, !undo.isEmpty())) {
            copy(undo.pop());
            save();
        }
        bx += 84;
        if (ui.button("clear", Hammer.t("crosshair.clear"), "trash", bx, fy, 84, 26, Ui.Style.SECONDARY, !draft.empty())) {
            remember();
            draft.clear();
            save();
        }
        bx += 90;
        if (ui.button("copy", Hammer.t("crosshair.copy_code"), "copy", bx, fy, 96, 26, Ui.Style.SECONDARY, !draft.empty())) {
            Hammer.platform().setClipboard(draft.code(module.colorSetting().get()));
            say(ui, Hammer.t("crosshair.copied"), false);
        }
        bx += 102;
        if (ui.button("paste", Hammer.t("crosshair.paste_code"), "paste", bx, fy, 96, 26, Ui.Style.SECONDARY)) paste(ui);

        boolean using = module.custom() && module.enabled();
        if (ui.button("use", Hammer.t(using ? "crosshair.in_use" : "crosshair.use"), "check", px + pw - 18 - 104, fy, 104, 26, Ui.Style.PRIMARY, !draft.empty() && !using)) {
            module.useCustom();
            module.setEnabled(true);
            say(ui, Hammer.t("crosshair.used"), false);
        }

        if (message != null && ui.time - messageAt < 3f) {
            d.textRight(message, px + pw - 18, py + 40, 8, messageBad ? Theme.ERR : Theme.OK, Font.BOLD);
        }
    }

    private void grid(Ui ui, float x, float y, float cell) {
        Draw d = ui.d;
        int n = CrosshairPixels.SIZE;
        float gs = cell * n;
        d.rrect(x - 4, y - 4, gs + 8, gs + 8, 8, Theme.FIELD);
        for (int gy = 0; gy < n; gy++) {
            for (int gx = 0; gx < n; gx++) {
                boolean dark = ((gx + gy) & 1) == 0;
                d.fill(x + gx * cell, y + gy * cell, cell, cell, dark ? 0xFF2A2420 : 0xFF332C27);
            }
        }
        // the aim point's row and column, so the middle is easy to find
        int c = CrosshairPixels.CENTER;
        d.fill(x + c * cell, y, cell, gs, 0x14FFFFFF);
        d.fill(x, y + c * cell, gs, cell, 0x14FFFFFF);
        int color = module.colorSetting().get() | 0xFF000000;
        for (int gy = 0; gy < n; gy++) {
            for (int gx = 0; gx < n; gx++) {
                int v = draft.get(gx, gy);
                if (v != 0) d.fill(x + gx * cell, y + gy * cell, cell, cell, v == 1 ? color : CrosshairPixels.PALETTE[v]);
            }
        }
        d.frame(x + c * cell - 0.5f, y + c * cell - 0.5f, cell + 1, cell + 1, 0, 1, 0x66FFFFFF);

        // painting: a stroke starts with a press on the grid and goes on while the button is held
        boolean over = ui.hover(x, y, gs, gs);
        if (over && (ui.pressed || ui.rightPressed)) {
            remember();
            stroke = true;
            ui.pressed = false;
        }
        if (!ui.down && !ui.rightDown) stroke = false;
        if (stroke && over) {
            int gx = (int) Math.floor((ui.mx - x) / cell);
            int gy = (int) Math.floor((ui.my - y) / cell);
            int value = ui.rightDown ? 0 : brush;
            if (draft.get(gx, gy) != value || needsMirror(gx, gy, value)) {
                draft.paint(gx, gy, value, mirror);
                save();
            }
        }
        if (over && !stroke) {
            int gx = (int) Math.floor((ui.mx - x) / cell);
            int gy = (int) Math.floor((ui.my - y) / cell);
            d.frame(x + gx * cell, y + gy * cell, cell, cell, 0, 1, 0xAAFFFFFF);
        }
    }

    private boolean needsMirror(int gx, int gy, int value) {
        int mx = CrosshairPixels.SIZE - 1 - gx;
        int my = CrosshairPixels.SIZE - 1 - gy;
        if (mirror >= 1 && draft.get(mx, gy) != value) return true;
        return mirror >= 2 && (draft.get(gx, my) != value || draft.get(mx, my) != value);
    }

    private void palette(Ui ui, float x, float y) {
        Draw d = ui.d;
        int own = module.colorSetting().get() | 0xFF000000;
        for (int i = 0; i < CrosshairPixels.PALETTE.length; i++) {
            float sx = x + i * 24;
            boolean sel = brush == i;
            boolean hot = ui.hover(sx, y, 20, 20);
            float a = ui.hoverAnim("pal" + i, hot || sel);
            d.rrect(sx - 1.5f, y - 1.5f, 23, 23, 6, sel ? Theme.accent() : Draw.alpha(0xFFFFFFFF, 0.08f + a * 0.1f));
            if (i == 0) {
                d.rrect(sx, y, 20, 20, 5, Theme.FIELD);
                d.icon("eraser", sx + 4, y + 4, 12, Theme.MUTED);
            } else {
                d.rrect(sx, y, 20, 20, 5, i == 1 ? own : CrosshairPixels.PALETTE[i]);
                if (i == 1) d.icon("palette", sx + 5, y + 5, 10, Draw.alpha(0xFF000000, 0.55f));
            }
            if (hot) ui.tooltip(Hammer.t(i == 0 ? "crosshair.eraser" : i == 1 ? "crosshair.own_color" : "crosshair.color"));
            if (ui.click(sx, y, 20, 20)) {
                Hammer.platform().clickSound();
                brush = i;
            }
        }
    }

    /** The ready-made shapes as small tiles; a click puts one on the grid. Returns the y under them. */
    private float presets(Ui ui, float x, float y, float w) {
        Draw d = ui.d;
        String[] ids = module.presets();
        float tile = 34;
        int perRow = Math.max(1, (int) ((w + 6) / (tile + 6)));
        int own = module.colorSetting().get() | 0xFF000000;
        for (int i = 0; i < ids.length; i++) {
            float tx = x + (i % perRow) * (tile + 6);
            float ty = y + (i / perRow) * (tile + 6);
            boolean hot = ui.hover(tx, ty, tile, tile);
            float a = ui.hoverAnim("pre" + i, hot);
            d.rrect(tx, ty, tile, tile, 7, Draw.mix(Theme.CARD, Theme.CARD_HOVER, a));
            CrosshairPixels p = CrosshairPixels.preset(ids[i], module.sizeValue(), module.gapValue(), 1);
            d.push();
            d.translate(tx + tile / 2f, ty + tile / 2f);
            Crosshair.drawPixels(d, p, own, 0, 1.6f, 0);
            d.pop();
            if (hot) ui.tooltip(Hammer.t("option." + ids[i]));
            if (ui.click(tx, ty, tile, tile)) {
                Hammer.platform().clickSound();
                remember();
                copy(CrosshairPixels.preset(ids[i], module.sizeValue(), module.gapValue(), 1));
                save();
            }
        }
        int rows = (ids.length + perRow - 1) / perRow;
        return y + rows * (tile + 6) - 6;
    }

    /** The drawing at its real size in the game, over a bright sky and over a dark cave. */
    private void preview(Ui ui, float x, float y, float w, float h) {
        Draw d = ui.d;
        float half = (w - 6) / 2f;
        d.rgradient(x, y, half, h, 6, 0xFF7EB6FF, 0xFFCFE6FF);
        d.rgradient(x + half + 6, y, half, h, 6, 0xFF26211D, 0xFF0F0D0B);
        module.renderDrawing(d, x + half / 2f, y + h / 2f, draft);
        module.renderDrawing(d, x + half + 6 + half / 2f, y + h / 2f, draft);
        d.text(Hammer.t("crosshair.real_size"), x + 6, y + 4, 7, 0x99000000, Font.BOLD);
    }

    private void paste(Ui ui) {
        CrosshairPixels.Decoded got = CrosshairPixels.decode(Hammer.platform().clipboard());
        if (got == null) {
            say(ui, Hammer.t("crosshair.bad_code"), true);
            return;
        }
        remember();
        copy(got.pixels());
        module.colorSetting().set(got.color());
        save();
        say(ui, Hammer.t("crosshair.pasted"), false);
    }

    private void copy(CrosshairPixels from) {
        for (int yy = 0; yy < CrosshairPixels.SIZE; yy++) for (int xx = 0; xx < CrosshairPixels.SIZE; xx++) draft.set(xx, yy, from.get(xx, yy));
    }

    private void remember() {
        if (!undo.isEmpty() && undo.peek().equals(draft)) return;
        undo.push(new CrosshairPixels(draft));
        while (undo.size() > UNDO) undo.removeLast();
    }

    private void save() {
        module.setPixels(draft);
    }

    private void say(Ui ui, String text, boolean bad) {
        message = text;
        messageBad = bad;
        messageAt = ui.time;
    }
}
