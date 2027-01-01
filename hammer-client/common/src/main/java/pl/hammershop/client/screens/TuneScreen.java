package pl.hammershop.client.screens;

import pl.hammershop.client.Hammer;
import pl.hammershop.client.core.Tuner;
import pl.hammershop.client.ui.Draw;
import pl.hammershop.client.ui.Font;
import pl.hammershop.client.ui.Theme;
import pl.hammershop.client.ui.Ui;
import pl.hammershop.client.ui.UiScreen;

import java.util.ArrayList;
import java.util.List;

/**
 * „Dostrój do mojego komputera” ({@link Tuner}): first the question how fast it should be – a click begins, the window goes and the
 * game tries its settings –, then what it was, what it is now and what was changed for it, with „Cofnij”.
 */
public class TuneScreen extends UiScreen {
    private final Tuner.Result result;

    public TuneScreen() {
        this(Tuner.lately());
    }

    TuneScreen(Tuner.Result result) {
        this.result = result;
    }

    @Override
    public void render(Ui ui) {
        Draw d = ui.d;
        float in = ui.enter(0f, 0.3f);
        Backdrop.dim(ui, 0.6f * in);
        List<String[]> rows = result == null ? List.of() : rows(result);
        float pw = Math.min(430, ui.w - 32), ph = Math.min(result == null ? 268 : 196 + rows.size() * 17f, ui.h - 24);
        float px = (ui.w - pw) / 2f, py = (ui.h - ph) / 2f + (1 - in) * 14;
        d.shadow(px, py, pw, ph, 22, 0x99000000);
        d.panel(px, py, pw, ph, 14, Theme.PANEL, Theme.LINE_STRONG);
        float x = px + 18, w = pw - 36;
        d.rrect(x, py + 16, 28, 28, 9, Draw.alpha(Theme.accent(), 0.16f));
        d.icon("rocket", x + 7.5f, py + 23.5f, 13, Theme.accent());
        d.text(Hammer.t(result == null ? "tuner.title" : "tuner.done"), x + 38, py + 15, 13.5f, Theme.TEXT, Font.BOLD);
        d.text(d.ellipsis(Hammer.t(result == null ? "tuner.sub" : result.changed() ? "tuner.done.sub" : "tuner.done.same"), w - 74, 8, Font.MEDIUM), x + 38, py + 32, 8, Theme.DIM, Font.MEDIUM);
        if (ui.iconButton("close", "close", px + pw - 40, py + 17, 24, Hammer.t("menu.back"))) {
            Hammer.back(this);
            return;
        }
        if (result == null) ask(ui, x, py + 60, w);
        else tell(ui, rows, x, py + 60, w, py + ph);
    }

    // ───────────── how fast? ─────────────

    private void ask(Ui ui, float x, float y, float w) {
        int hz = Hammer.platform().screenHz();
        if (goal(ui, "smooth", "heart", Hammer.t("tuner.goal.60"), Hammer.t("tuner.goal.60.sub"), x, y, w, 60)) return;
        y += 46;
        if (hz > 66) {
            if (goal(ui, "screen", "display", Hammer.t("tuner.goal.screen", hz), Hammer.t("tuner.goal.screen.sub"), x, y, w, hz)) return;
            y += 46;
        }
        if (goal(ui, "most", "rocket", Hammer.t("tuner.goal.most"), Hammer.t("tuner.goal.most.sub"), x, y, w, Tuner.MOST)) return;
        y += 50;
        ui.d.icon("info", x + 1, y + 1, 9, Theme.DIM);
        float line = y;
        for (String s : ui.d.wrap(Hammer.t("tuner.note"), w - 18, 8, Font.MEDIUM, 4)) {
            ui.d.text(s, x + 16, line, 8, Theme.DIM, Font.MEDIUM);
            line += 11;
        }
    }

    private boolean goal(Ui ui, String id, String icon, String title, String sub, float x, float y, float w, int fps) {
        Draw d = ui.d;
        float h = 40;
        boolean hover = ui.hover(x, y, w, h);
        float a = ui.hoverAnim("goal." + id, hover);
        d.panel(x, y, w, h, 10, Draw.mix(Theme.CARD, Theme.CARD_HOVER, a), Draw.mix(Theme.LINE, Draw.alpha(Theme.accent(), 0.8f), a));
        d.icon(icon, x + 13, y + 13, 14, Draw.mix(Theme.MUTED, Theme.accent(), a));
        d.text(title, x + 40, y + 8, 10.5f, Theme.TEXT, Font.BOLD);
        d.text(d.ellipsis(sub, w - 66, 7.8f, Font.MEDIUM), x + 40, y + 23, 7.8f, Theme.MUTED, Font.MEDIUM);
        d.icon("right", x + w - 20 + a * 2, y + 15, 10, Draw.alpha(Theme.accent(), 0.5f + 0.5f * a));
        ui.mark("goal." + id, x, y, w, h);
        if (!ui.click(x, y, w, h)) return false;
        Hammer.platform().show(null);
        if (!Tuner.start(Hammer.platform(), fps)) Hammer.platform().localChat(Hammer.t("tuner.not_here"));
        return true;
    }

    // ───────────── what came of it ─────────────

    /** {what, how much it brings} */
    static List<String[]> rows(Tuner.Result r) {
        List<String[]> out = new ArrayList<>();
        for (Tuner.Found f : r.taken()) out.add(new String[] {leverName(f.lever().id()), "+" + Math.round(100 * (1 / (1 - f.gain()) - 1)) + "%"});
        if (r.now().containsKey("renderDistance")) out.add(new String[] {Hammer.t("tuner.view", r.old().get("renderDistance"), r.now().get("renderDistance")), ""});
        return out;
    }

    private static String leverName(String id) {
        return id.startsWith("m.") ? Hammer.t("tuner.lever.ours", Hammer.t("module." + id.substring(2))) : Hammer.t("tuner.lever." + id);
    }

    private void tell(Ui ui, List<String[]> rows, float x, float y, float w, float bottom) {
        Draw d = ui.d;
        Tuner.Result r = result;
        long before = Math.round(r.before()[0]), after = Math.round(r.after()[0]);
        float in = ui.enter(0.1f, 0.5f);
        // the two numbers, both measured a moment ago
        String a = String.valueOf(before), b = String.valueOf(after);
        float aw = d.textWidth(a, 17, Font.BOLD), bw = d.textWidth(b, 30, Font.BOLD);
        float cx = x;
        if (r.changed()) {
            d.text(a, cx, y + 13, 17, Theme.DIM, Font.BOLD);
            d.icon("next", cx + aw + 9, y + 15, 12, Draw.alpha(Theme.accent(), in));
            cx += aw + 32;
        }
        d.glow(cx + bw / 2f, y + 16, 34, Draw.alpha(Theme.accent(), 0.22f * in));
        d.text(b, cx, y, 30, Theme.accentLight(), Font.BOLD);
        d.text("FPS", cx + bw + 6, y + 16, 11, Theme.MUTED, Font.BOLD);
        if (r.changed() && before > 0) {
            String more = "+" + Math.round(100.0 * after / before - 100) + "%";
            float mw = d.textWidth(more, 11, Font.BOLD) + 18;
            d.rrect(x + w - mw, y + 8, mw, 20, 10, Draw.alpha(Theme.OK, 0.18f));
            d.textCentered(more, x + w - mw / 2f, y + 12.5f, 11, Theme.OK, Font.BOLD);
        }
        y += 38;
        d.text(Hammer.t("tuner.low", Math.round(r.before()[1]), Math.round(r.after()[1])), x, y, 8, Theme.DIM, Font.MEDIUM);
        y += 17;
        for (String[] row : rows) {
            d.icon("check", x + 1, y + 1.5f, 8, Theme.OK);
            d.text(d.ellipsis(row[0], w - 70, 9, Font.MEDIUM), x + 15, y, 9, Theme.TEXT, Font.MEDIUM);
            if (!row[1].isEmpty()) d.text(row[1], x + w - d.textWidth(row[1], 9, Font.BOLD), y, 9, Theme.accentLight(), Font.BOLD);
            y += 17;
        }
        String more = !r.reached() ? Hammer.t(r.goal() > 0 ? "tuner.short" : "tuner.fine", r.goal()) : Hammer.t("tuner.fine");
        for (String s : d.wrap(more, w, 8, Font.MEDIUM, 2)) {
            d.text(s, x, y + 2, 8, Theme.MUTED, Font.MEDIUM);
            y += 11;
        }
        float by = bottom - 42;
        if (!r.changed()) {
            if (ui.button("tuner.ok", Hammer.t("tuner.ok"), "check", x + w / 2f - 70, by, 140, 28, Ui.Style.HERO)) Hammer.back(this);
            return;
        }
        float each = (w - 8) / 2f;
        if (ui.button("tuner.undo", Hammer.t("tuner.undo"), "reset", x, by, each, 28, Ui.Style.SECONDARY)) {
            Tuner.undo(Hammer.platform());
            Hammer.back(this);
            return;
        }
        if (ui.button("tuner.keep", Hammer.t("tuner.keep"), "check", x + each + 8, by, each, 28, Ui.Style.HERO)) Hammer.back(this);
    }
}
