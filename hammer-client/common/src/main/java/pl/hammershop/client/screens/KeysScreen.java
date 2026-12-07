package pl.hammershop.client.screens;

import pl.hammershop.client.Hammer;
import pl.hammershop.client.api.Platform;
import pl.hammershop.client.ui.Aura;
import pl.hammershop.client.ui.Draw;
import pl.hammershop.client.ui.Font;
import pl.hammershop.client.ui.Theme;
import pl.hammershop.client.ui.Ui;
import pl.hammershop.client.ui.UiScreen;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/**
 * Every key of the game in one list – Minecraft's, ours and other mods' – grouped by category: click a key, press the
 * new one. Keys used twice are marked, each one can go back to its default, or all of them at once.
 */
public class KeysScreen extends UiScreen {
    private String search = "";
    private String message;
    private float messageAt = -10f;
    /** The binding we waited for in the last frame – when it stops waiting with a new key, that is said below. */
    private String waitedFor;
    private String waitedKey;

    @Override
    public boolean escape() {
        // (in the game Esc never gets here while a key is awaited – the game side cancels it first)
        Platform p = Hammer.platform();
        if (p.capturingKey() != null) {
            p.captureKey(null);
            return false;
        }
        return true;
    }

    @Override
    public void closed() {
        Hammer.platform().captureKey(null);
    }

    @Override
    public void render(Ui ui) {
        Draw d = ui.d;
        Platform p = Hammer.platform();
        float in = ui.enter(0f, 0.3f);
        if (Hammer.game().inWorld()) Backdrop.dim(ui, 0.62f * in);
        else Backdrop.menu(ui, false);

        float pw = Math.min(620, ui.w - 32);
        float ph = Math.min(450, ui.h - 28);
        float px = (ui.w - pw) / 2f;
        float py = (ui.h - ph) / 2f + (1 - in) * 14;
        d.shadow(px, py, pw, ph, 22, 0x99000000);
        Aura.panel(ui, px, py, pw, ph, 14, in);
        d.panel(px, py, pw, ph, 14, Theme.PANEL, Theme.LINE_STRONG);
        Aura.edge(ui, px, py, pw, ph, 14, in);

        List<Platform.KeyBind> all = p.keyBinds();
        String waiting = p.capturingKey();
        noticeNewKey(ui, all, waiting);

        // header
        float x = px + 18;
        float w = pw - 36;
        d.rrect(x, py + 16, 28, 28, 9, Draw.alpha(Theme.accent(), 0.16f));
        d.icon("keystrokes", x + 7.5f, py + 23.5f, 13, Theme.accent());
        d.text(Hammer.t("keys.title"), x + 38, py + 15, 13.5f, Theme.TEXT, Font.BOLD);
        d.text(d.ellipsis(Hammer.t("keys.sub"), w - 80, 8, Font.MEDIUM), x + 38, py + 32, 8, Theme.DIM, Font.MEDIUM);
        if (ui.iconButton("close", "close", px + pw - 40, py + 17, 24, Hammer.t("menu.close"))) {
            Hammer.back(this);
            return;
        }

        // search + reset all
        float ay = py + 58;
        float resetW = 150;
        String before = search;
        search = ui.textField("keys.search", search, Hammer.t("keys.search"), "search", x, ay, w - resetW - 10, 28);
        if (!before.equals(search)) ui.resetScroll("keys.list");
        boolean changed = false;
        for (Platform.KeyBind b : all) if (!b.isDefault()) changed = true;
        if (ui.button("keys.reset_all", Hammer.t("keys.reset_all"), "reset", x + w - resetW, ay, resetW, 28, Ui.Style.SECONDARY, changed)) {
            p.resetKey(null);
            say(ui, Hammer.t("keys.reset_done"));
            all = p.keyBinds();
        }

        // the list, by category
        List<Platform.KeyBind> list = filter(all, search);
        float top = ay + 40;
        float height = ph - (top - py) - 34;
        float rowH = 30;
        float headH = 22;
        if (list.isEmpty()) {
            d.icon("search", x + w / 2f - 12, top + height / 2f - 34, 24, Theme.DIM);
            d.textCentered(Hammer.t("keys.nothing"), x + w / 2f, top + height / 2f, 10, Theme.MUTED, Font.BOLD);
        } else {
            float content = 4;
            String cat = null;
            for (Platform.KeyBind b : list) {
                if (!b.category().equals(cat)) {
                    content += headH;
                    cat = b.category();
                }
                content += rowH;
            }
            ui.beginScroll("keys.list", x - 4, top, w + 8, height, content);
            float y = top + 2;
            cat = null;
            for (Platform.KeyBind b : list) {
                if (!b.category().equals(cat)) {
                    cat = b.category();
                    d.text(cat.toUpperCase(Locale.ROOT), x + 2, y + 7, 7.5f, Theme.accentLight(), Font.BOLD);
                    y += headH;
                }
                row(ui, b, x, y, w, rowH - 4);
                y += rowH;
            }
            ui.endScroll();
        }

        // footer: what is going on
        float fy = py + ph - 24;
        d.fill(x, fy - 6, w, 1, Theme.LINE);
        int conflicts = 0;
        for (Platform.KeyBind b : all) if (b.conflict() != null) conflicts++;
        boolean showMessage = message != null && ui.time - messageAt < 3f;
        if (waiting != null) {
            float pulse = 0.65f + 0.35f * (float) Math.sin(ui.time * 6);
            d.text(d.ellipsis(Hammer.t("keys.waiting", nameOf(all, waiting)), w, 7.5f, Font.BOLD), x, fy, 7.5f, Draw.alpha(Theme.accentLight(), pulse), Font.BOLD);
        } else if (showMessage) d.text(d.ellipsis(message, w, 7.5f, Font.MEDIUM), x, fy, 7.5f, Theme.OK, Font.MEDIUM);
        else if (conflicts > 0) {
            d.icon("warning", x, fy - 0.5f, 8, Theme.WARN);
            d.text(Hammer.t("keys.conflicts", conflicts), x + 12, fy, 7.5f, Theme.WARN, Font.MEDIUM);
        } else d.text(Hammer.t("keys.hint"), x, fy, 7.5f, Theme.DIM, Font.MEDIUM);
    }

    private void say(Ui ui, String text) {
        message = text;
        messageAt = ui.time;
    }

    /** When a key was just pressed for the awaited binding, say what it is now. */
    private void noticeNewKey(Ui ui, List<Platform.KeyBind> all, String waiting) {
        if (waitedFor != null && waiting == null) {
            for (Platform.KeyBind b : all) {
                if (!b.id().equals(waitedFor)) continue;
                String now = b.unbound() ? Hammer.t("keys.none") : b.key();
                if (!now.equals(waitedKey)) say(ui, Hammer.t("keys.done", b.name(), now));
            }
        }
        waitedFor = waiting;
        waitedKey = null;
        if (waiting != null) for (Platform.KeyBind b : all) if (b.id().equals(waiting)) waitedKey = b.unbound() ? Hammer.t("keys.none") : b.key();
    }

    private static String nameOf(List<Platform.KeyBind> all, String id) {
        for (Platform.KeyBind b : all) if (b.id().equals(id)) return b.name();
        return id;
    }

    /** Bindings whose action, key or category contains the search text. */
    public static List<Platform.KeyBind> filter(List<Platform.KeyBind> all, String search) {
        String q = search.trim().toLowerCase(Locale.ROOT);
        if (q.isEmpty()) return all;
        List<Platform.KeyBind> out = new ArrayList<>();
        for (Platform.KeyBind b : all) {
            if (b.name().toLowerCase(Locale.ROOT).contains(q) || b.key().toLowerCase(Locale.ROOT).contains(q) || b.category().toLowerCase(Locale.ROOT).contains(q)) out.add(b);
        }
        return out;
    }

    private static void row(Ui ui, Platform.KeyBind b, float x, float y, float w, float h) {
        Draw d = ui.d;
        boolean hot = ui.hover(x, y, w, h);
        d.rrect(x, y, w, h, 8, Draw.alpha(0xFFFFFFFF, hot ? 0.045f : 0.022f));
        float left = chip(ui, b, x + w - 8, y + 3, h - 6);
        d.textIn(d.ellipsis(b.name(), left - x - 20, 8.5f, Font.MEDIUM), x + 12, y, h, 8.5f, Theme.TEXT, Font.MEDIUM);
    }

    /**
     * The key of one binding as a button – click it, then press the new key – with a reset button when it is not the
     * default and a warning when another binding has the same key. Drawn right-aligned to `right`; returns where the
     * leftmost part starts.
     */
    static float chip(Ui ui, Platform.KeyBind b, float right, float y, float h) {
        Draw d = ui.d;
        Platform p = Hammer.platform();
        boolean waiting = b.id().equals(p.capturingKey());
        boolean conflict = b.conflict() != null && !waiting;
        String label = waiting ? Hammer.t("keys.press") : b.unbound() ? Hammer.t("keys.none") : b.key();
        float kw = Math.max(70, d.textWidth(label, 8, Font.BOLD) + 24);
        float x = right - kw;
        boolean hot = ui.hover(x, y, kw, h);
        float a = ui.hoverAnim("keychip." + b.id(), hot || waiting);
        if (waiting) {
            float pulse = 0.5f + 0.5f * (float) Math.sin(ui.time * 6);
            d.shadow(x, y, kw, h, 5 + 4 * pulse, Draw.alpha(Theme.accent(), 0.3f + 0.3f * pulse));
            d.rgradient(x, y, kw, h, 6, Theme.accentLight(), Theme.accentDark());
            d.textCentered(label, x + kw / 2f, y + (h - d.lineHeight(8, Font.BOLD)) / 2f, 8, Theme.INK, Font.BOLD);
        } else {
            int line = conflict ? Draw.mix(Theme.ERR, 0xFFFFFFFF, 0.2f * a) : Draw.mix(Theme.LINE_STRONG, Theme.accent(), a);
            d.panel(x, y, kw, h, 6, Draw.mix(conflict ? 0xFF3A1A16 : 0xFF2A2017, 0xFF3A2C1F, a * 0.6f), line);
            if (a > 0.01f) d.rrect(x + 1, y + 1, kw - 2, (h - 2) / 2f, 5, Draw.alpha(0xFFFFFFFF, 0.04f * a));
            int color = b.unbound() ? Theme.DIM : conflict ? 0xFFFFC9C9 : Theme.TEXT;
            d.textCentered(label, x + kw / 2f, y + (h - d.lineHeight(8, Font.BOLD)) / 2f, 8, color, Font.BOLD);
        }
        if (hot && conflict) ui.tooltip(Hammer.t("keys.conflict", b.conflict()));
        if (ui.click(x, y, kw, h)) {
            p.clickSound();
            p.captureKey(waiting ? null : b.id());
        }
        float left = x;
        if (!b.isDefault() && !waiting) {
            left -= 24;
            if (ui.iconButton("keyreset." + b.id(), "reset", left, y + (h - 20) / 2f, 20, Hammer.t("keys.reset"))) p.resetKey(b.id());
        }
        if (conflict) {
            left -= 16;
            d.icon("warning", left, y + (h - 10) / 2f, 10, Theme.WARN);
            if (ui.hover(left - 2, y, 14, h)) ui.tooltip(Hammer.t("keys.conflict", b.conflict()));
        }
        return left;
    }
}
