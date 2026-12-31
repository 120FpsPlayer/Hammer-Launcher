package pl.hammershop.client.screens;

import pl.hammershop.client.Hammer;
import pl.hammershop.client.api.Platform;
import pl.hammershop.client.core.Clips;
import pl.hammershop.client.core.Replay;
import pl.hammershop.client.ui.Draw;
import pl.hammershop.client.ui.Font;
import pl.hammershop.client.ui.Glass;
import pl.hammershop.client.ui.Input;
import pl.hammershop.client.ui.Theme;
import pl.hammershop.client.ui.Ui;
import pl.hammershop.client.ui.UiScreen;

import java.util.List;

/**
 * „Powtórka”: the world with everybody where they were, a camera one drags round, and a bar with the time – where the blows fell, slower and
 * quicker, a step at a time. H hides all of it (for a clip), Esc is the way back.
 */
public final class ReplayScreen extends UiScreen {
    private static final float BAR_H = 62;
    private final Object back; // the game's screen it was opened from (the death screen), null: the game itself
    private List<Replay.Moment> moments = List.of();
    private int shown;
    private boolean hidden, dragging, seeking, resume;
    private float lastX, lastY, dragged;
    private long recordAt; // the clip: what is played now ends with it
    private String error = "";

    public ReplayScreen(Object back) {
        this.back = back;
    }

    @Override
    public void opened() {
        Platform p = Hammer.platform();
        if (moments.isEmpty()) moments = Hammer.replay().moments(p);
        if (moments.isEmpty()) error = Hammer.t("replay.empty");
        else Hammer.replay().open(p, moments.get(shown = Math.min(shown, moments.size() - 1)));
    }

    @Override
    public void closed() {
        Hammer.replay().close(Hammer.platform());
    }

    @Override
    public boolean blursWorld() {
        return false;
    }

    /** In a world of one's own the game waits; on a server it goes on. */
    @Override
    public boolean pausesGame() {
        return true;
    }

    /** Back to the game – or to the death screen it was opened from. */
    private void leave() {
        Hammer.replay().close(Hammer.platform());
        if (back != null) Hammer.platform().showAgain(back);
        else Hammer.back(this);
    }

    @Override
    public boolean escape() {
        if (hidden) {
            hidden = false;
            recordAt = 0;
            return false;
        }
        leave();
        return false;
    }

    @Override
    public void render(Ui ui) {
        Draw d = ui.d;
        Replay r = Hammer.replay();
        Platform p = Hammer.platform();
        if (!error.isEmpty()) {
            float w = Math.min(ui.w - 40, d.textWidth(error, 9.5f, Font.BOLD) + 60);
            Glass.popup(d, ui.w / 2 - w / 2, ui.h / 2 - 34, w, 68, 12);
            d.textCentered(error, ui.w / 2, ui.h / 2 - 22, 9.5f, Theme.TEXT, Font.BOLD);
            if (ui.button("replay.close", Hammer.t("menu.back"), "back", ui.w / 2 - 50, ui.h / 2 + 2, 100, 22, Ui.Style.HERO)) leave();
            return;
        }
        if (r.interrupted()) {
            leave();
            p.actionBar(Hammer.t("replay.interrupted"));
            return;
        }
        r.frame(p);
        Vignette.draw(d, ui.w, ui.h, 0x000000, 0.22f);
        if (recordAt != 0 && !r.playing()) {
            // the last picture stays for a moment, then the launcher saves what it saw
            if (recordAt == 1) recordAt = System.currentTimeMillis() + 500;
            else if (System.currentTimeMillis() >= recordAt) {
                recordAt = 0;
                hidden = false;
                Clips.replay();
            }
        }
        float barW = Math.min(ui.w - 24, 520), bx = (ui.w - barW) / 2, by = ui.h - BAR_H - 12;
        float topH = 24;
        boolean overUi = !hidden && (ui.hover(bx, by, barW, BAR_H) || ui.my < topH + 14);

        // ── the camera: a drag goes round, the wheel nearer and further, a click hides and shows ──
        if (ui.scroll != 0 && !overUi) r.closer(ui.scroll * 0.4f);
        if (ui.pressed && !overUi) {
            dragging = true;
            dragged = 0;
            lastX = ui.mx;
            lastY = ui.my;
            ui.pressed = false;
        }
        if (dragging) {
            if (ui.down) {
                r.turnBy(ui.mx - lastX, ui.my - lastY);
                dragged += Math.abs(ui.mx - lastX) + Math.abs(ui.my - lastY);
                lastX = ui.mx;
                lastY = ui.my;
            } else {
                dragging = false;
                if (dragged < 3 && recordAt == 0) {
                    if (hidden) hidden = false;
                    else r.toggle();
                }
            }
        }
        r.dragging(dragging);
        if (ui.keyPressed(32)) r.toggle();
        if (ui.keyPressed(Input.KEY_LEFT)) r.step(-2);
        if (ui.keyPressed(Input.KEY_RIGHT)) r.step(2);
        if (ui.keyPressed('R')) r.again();
        if (ui.keyPressed('F')) r.setFoe(!r.onFoe());
        if (ui.keyPressed('H')) hidden = !hidden;
        if (hidden) return;

        top(ui, r, p);
        bar(ui, r, bx, by, barW);
    }

    /** On the HUD, for a few seconds after a kill or an own death: which key shows it again. */
    public static void hint(Draw d, float w, float h) {
        if (pl.hammershop.client.module.Modules.replay == null || !pl.hammershop.client.module.Modules.replay.hint()) return;
        long now = System.currentTimeMillis();
        Replay.Moment m = Hammer.replay().fresh(now);
        if (m == null) return;
        float t = (now - m.at) / 1000f, in = Math.min(1, t / 0.25f) * Math.min(1, (6 - t) / 0.5f);
        if (in <= 0.01f) return;
        String text = Hammer.t(m.what == Replay.What.DEATH ? "replay.hint.death" : "replay.hint.kill", Hammer.platform().keyName(pl.hammershop.client.api.Keys.REPLAY.id));
        float tw = d.textWidth(text, 8, Font.BOLD) + 32, x = (w - tw) / 2, y = h - 74 + 6 * (1 - in);
        d.shadow(x, y, tw, 20, 8, Draw.alpha(0xFF000000, 0.35f * in));
        d.panel(x, y, tw, 20, 10, Draw.alpha(Theme.PANEL_SOLID, 0.92f * in), Draw.alpha(Theme.LINE_STRONG, in));
        d.icon("replay", x + 10, y + 5.5f, 9, Draw.alpha(Theme.accent(), in));
        d.textIn(text, x + 23, y, 20, 8, Draw.alpha(Theme.TEXT, in), Font.BOLD);
    }

    /** What can be watched: a kill, the own death, the last seconds. */
    private void top(Ui ui, Replay r, Platform p) {
        Draw d = ui.d;
        float x = 12, y = 10, h = 22;
        for (int i = 0; i < moments.size(); i++) {
            Replay.Moment m = moments.get(i);
            String name = m.what == Replay.What.DEATH ? Hammer.t("replay.death") : m.what == Replay.What.KILL ? m.whom.isEmpty() ? Hammer.t("replay.kill.plain") : Hammer.t("replay.kill", m.whom) : Hammer.t("replay.last", Math.round(m.length()));
            String icon = m.what == Replay.What.DEATH ? "skull" : m.what == Replay.What.KILL ? "attack" : "replay";
            float w = d.textWidth(name, 8, Font.BOLD) + 34;
            boolean on = i == shown;
            float a = ui.hoverAnim("replay.m" + i, ui.hover(x, y, w, h));
            Glass.tile(d, x, y, w, h, 11, a, on ? 1 : 0, 1);
            d.icon(icon, x + 10, y + 6.5f, 9, on ? Theme.accentLight() : Theme.MUTED);
            d.textIn(name, x + 23, y, h, 8, on ? Theme.TEXT : Theme.MUTED, Font.BOLD);
            if (ui.click(x, y, w, h) && !on) {
                p.clickSound();
                shown = i;
                r.open(p, m);
            }
            x += w + 6;
        }
        if (ui.iconButton("replay.x", "close", ui.w - 34, y, 22, Hammer.t("menu.back"))) leave();
    }

    private void bar(Ui ui, Replay r, float x, float y, float w) {
        Draw d = ui.d;
        d.shadow(x, y, w, BAR_H, 16, 0x70000000);
        if (Glass.on()) Glass.popup(d, x, y, w, BAR_H, 13);
        else d.panel(x, y, w, BAR_H, 13, 0xEB161009, Theme.LINE_STRONG);

        // ── the time ──
        float tx = x + 16, tw = w - 32, ty = y + 15;
        boolean hot = ui.hover(tx - 6, ty - 9, tw + 12, 18);
        if (ui.pressed && hot) {
            seeking = true;
            resume = r.playing();
            ui.pressed = false;
        }
        if (seeking) {
            r.seek((ui.mx - tx) / tw);
            if (r.playing()) r.toggle();
            if (!ui.down) {
                seeking = false;
                if (resume) r.toggle();
            }
        }
        float at = r.progress(), thick = hot || seeking ? 5 : 4;
        d.rrect(tx, ty - thick / 2, tw, thick, thick / 2, 0x40FFFFFF);
        if (at > 0) d.rrect(tx, ty - thick / 2, Math.max(thick, tw * at), thick, thick / 2, Theme.accent());
        for (Replay.Event e : r.moment().events()) {
            float ex = tx + tw * r.moment().place(e);
            boolean big = e.what() == Replay.What.KILL || e.what() == Replay.What.DEATH;
            int colour = e.what() == Replay.What.HIT ? 0xFFFFD166 : e.what() == Replay.What.KILL ? 0xFF8BE36A : 0xFFFF6B5E;
            if (big) {
                d.circle(ex, ty, 6, 0xFF1A120B);
                d.icon("skull", ex - 4.5f, ty - 4.5f, 9, colour);
            } else d.rrect(ex - 0.9f, ty - 5, 1.8f, 10, 0.9f, colour);
        }
        d.glow(tx + tw * at, ty, 12, Draw.alpha(Theme.accent(), 0.5f));
        d.circle(tx + tw * at, ty, hot || seeking ? 5 : 4.2f, 0xFFFFFFFF);

        // ── the hands: back, play, on; how fast; the camera; a clip ──
        float row = y + 29, s = 24;
        float bx = x + 12;
        if (ui.iconButton("replay.again", "previous", bx, row, s, Hammer.t("replay.again"))) r.again();
        bx += s + 4;
        boolean over = ui.hover(bx, row, s + 6, s);
        float a = ui.hoverAnim("replay.play", over);
        d.glow(bx + (s + 6) / 2, row + s / 2, 20, Draw.alpha(Theme.accent(), 0.2f + 0.2f * a));
        d.rrect(bx, row, s + 6, s, 8, Draw.mix(Theme.accent(), 0xFFFFFFFF, 0.12f * a));
        d.icon(r.playing() ? "hold" : "play", bx + (s + 6) / 2 - 5.5f, row + s / 2 - 5.5f, 11, Theme.INK);
        if (ui.click(bx, row, s + 6, s)) {
            Hammer.platform().clickSound();
            r.toggle();
        }
        bx += s + 14;
        String time = String.format(java.util.Locale.ROOT, "%.1f / %.1f s", r.seconds(), r.moment().length());
        d.textIn(time, bx, row, s, 8, Theme.TEXT, Font.MEDIUM);
        bx += 66;
        for (float v : Replay.SPEEDS) {
            String label = v == 1 ? "1×" : v == 0.5f ? "0.5×" : "0.25×";
            boolean on = Math.abs(r.speed() - v) < 0.01f;
            float cw = 30, h = ui.hoverAnim("replay.s" + label, ui.hover(bx, row + 2, cw, s - 4));
            d.rrect(bx, row + 2, cw, s - 4, 7, on ? Draw.alpha(Theme.accent(), 0.9f) : Draw.alpha(0xFFFFFFFF, 0.07f + 0.08f * h));
            d.textCentered(label, bx + cw / 2, row + 7.2f, 8, on ? Theme.INK : Theme.TEXT, Font.BOLD);
            if (ui.click(bx, row + 2, cw, s - 4)) {
                Hammer.platform().clickSound();
                r.setSpeed(v);
            }
            bx += cw + 4;
        }
        float rx = x + w - 12;
        if (Clips.ready()) {
            String clip = Hammer.t("replay.clip");
            float cw = d.textWidth(clip, 8, Font.BOLD) + 34;
            rx -= cw;
            if (ui.button("replay.clip", clip, "video", rx, row, cw, s, Ui.Style.HERO)) {
                hidden = true;
                recordAt = 1;
                r.again();
            }
            rx -= 6;
        }
        rx -= s;
        if (ui.iconButton("replay.hide", "hidden", rx, row, s, Hammer.t("replay.hide"))) hidden = true;
        rx -= s + 4;
        if (chosen(ui, "replay.orbit", "reset", rx, row, s, r.orbit(), Hammer.t("replay.orbit"))) r.setOrbit(!r.orbit());
        if (r.hasFoe()) {
            rx -= s + 4;
            if (chosen(ui, "replay.foe", "target", rx, row, s, r.onFoe(), Hammer.t("replay.foe"))) r.setFoe(!r.onFoe());
        }
    }

    /** A small button that stays lit while its thing is on. */
    private static boolean chosen(Ui ui, String id, String icon, float x, float y, float s, boolean on, String tip) {
        if (on) ui.d.rrect(x, y, s, s, 7, Draw.alpha(Theme.accent(), 0.28f));
        return ui.iconButton(id, icon, x, y, s, tip);
    }
}
