package pl.hammershop.client.screens;

import pl.hammershop.client.Hammer;
import pl.hammershop.client.api.Keys;
import pl.hammershop.client.api.Platform;
import pl.hammershop.client.core.Pings;
import pl.hammershop.client.ui.Draw;
import pl.hammershop.client.ui.Font;
import pl.hammershop.client.ui.Glass;
import pl.hammershop.client.ui.Input;
import pl.hammershop.client.ui.Theme;
import pl.hammershop.client.ui.UiScreen;
import pl.hammershop.client.ui.Ui;

/**
 * Pingi: the wheel of the six kinds ({@link Pings#KINDS}) round the middle of the screen – hold the key, point, let go; or tap
 * and click, or press 1–6. The mark goes where the player looked when the key went down. The world goes on behind it.
 */
public class PingsScreen extends UiScreen {
    /** When the wheel was first seen (0 = not yet): on a slow computer the first frame comes long after the key. */
    private long openedAt;
    private boolean released;

    @Override
    public boolean pausesGame() {
        return false;
    }

    @Override
    public boolean blursWorld() {
        return false;
    }

    @Override
    public boolean hidesHud() {
        return true;
    }

    @Override
    public void render(Ui ui) {
        Draw d = ui.d;
        Platform p = Hammer.platform();
        boolean anim = Hammer.animations();
        float in = ui.enter(0f, 0.16f);
        if (Hammer.game().inWorld()) Backdrop.dim(ui, 0.22f * in);
        else Backdrop.menu(ui, false);

        int n = Pings.KINDS.size();
        float step = (float) (2 * Math.PI / n);
        float cx = ui.w / 2f;
        float cy = ui.h / 2f;
        float r = Math.max(46, Math.min(78, ui.h * 0.17f)) * (0.88f + 0.12f * in);
        float icon = r * 0.42f;

        float dx = ui.mx - cx;
        float dy = ui.my - cy;
        float dist = (float) Math.hypot(dx, dy);
        int hovered = -1;
        if (dist > r * 0.38f) {
            double a = Math.atan2(dy, dx) + Math.PI / 2;
            if (a < 0) a += 2 * Math.PI;
            hovered = (int) Math.round(a / step) % n;
        }

        for (int k = 0; k < n; k++) {
            if (ui.keyPressed(Input.KEY_1 + k) || ui.keyPressed(Input.KEY_PAD_1 + k)) {
                pick(Pings.KINDS.get(k));
                return;
            }
        }

        // a dark disc with a warm rim, the pings round it, the one pointed at bigger and lit
        d.glow(cx, cy, r * 1.9f, Draw.alpha(0xFF000000, 0.5f * in));
        d.glow(cx, cy, r * 1.45f, Draw.alpha(Theme.accent(), 0.08f * in));
        float edge = r + icon * 0.9f, hub = r * 0.36f;
        if (Glass.on()) {
            Glass.disc(d, cx, cy, edge, in);
            d.rrect(cx - edge, cy - edge, 2 * edge, 2 * edge, edge, Draw.alpha(0xFF120A16, 0.22f * in)); // (the coloured pings stand out better)
        } else {
            d.circle(cx, cy, edge, Draw.alpha(0xFF0E0A07, 0.82f * in));
            d.ring(cx, cy, edge, Draw.alpha(Draw.mix(Theme.LINE_STRONG, Theme.accent(), 0.4f), in));
        }
        d.frame(cx - hub, cy - hub, 2 * hub, 2 * hub, hub, 1, Draw.alpha(Theme.LINE_STRONG, 0.8f * in));
        for (int k = 0; k < n; k++) {
            String id = Pings.KINDS.get(k);
            float h = ui.hoverAnim("ping." + k, hovered == k);
            double a = -Math.PI / 2 + k * step;
            float ix = cx + (float) Math.cos(a) * r;
            float iy = cy + (float) Math.sin(a) * r;
            if (h > 0.01f) {
                d.glow(ix, iy, icon * 1.3f, Draw.alpha(Theme.accentLight(), 0.35f * h * in));
                d.circle(ix, iy, icon * 0.78f, Draw.alpha(Theme.accent(), 0.22f * h * in));
            }
            float bob = anim && hovered == k ? (float) Math.sin(ui.time * 7) * 1.2f : 0;
            float size = icon * 0.86f * (1 + 0.24f * h);
            int c = Pings.colorOf(id);
            d.circle(ix, iy + bob, size * 0.86f, Draw.alpha(c, (0.55f + 0.45f * h) * in));
            d.circle(ix, iy + bob, size * 0.86f - 1.1f, Draw.alpha(0xFF14100D, 0.94f * in));
            d.icon(Pings.iconOf(id), ix - size / 2f, iy + bob - size / 2f, size, Draw.alpha(Draw.mix(c, 0xFFFFFFFF, 0.25f + 0.35f * h), in));
            // its key, on the edge of its own disc
            float kx = ix + size * 0.66f, ky = iy + bob + size * 0.66f;
            d.circle(kx, ky, 5.2f, Draw.alpha(c, (0.55f + 0.45f * h) * in));
            d.circle(kx, ky, 4.5f, Draw.alpha(0xFF14100D, in));
            d.textCentered(String.valueOf(k + 1), kx, ky - 3.4f, 6f, Draw.alpha(Theme.TEXT, 0.9f * in), Font.BOLD);
        }

        // the middle: the one pointed at, its name under the wheel; otherwise the title and how to pick
        String key = p.keyName(Keys.PING.id);
        float below = cy + r + icon * 0.9f + 10;
        if (hovered >= 0) {
            String id = Pings.KINDS.get(hovered);
            d.textCentered(Hammer.t("pings.kind." + id), cx, cy - d.lineHeight(9, Font.BOLD) / 2f, 9, Draw.alpha(Theme.TEXT, in), Font.BOLD);
            d.textCentered(Hammer.t(released ? "pings.click" : "pings.release", key), cx, below, 7.5f, Draw.alpha(Theme.DIM, in), Font.MEDIUM);
        } else {
            d.textCentered(Hammer.t("pings.title"), cx, cy - d.lineHeight(9, Font.BOLD) / 2f, 9, Draw.alpha(Theme.TEXT, in), Font.BOLD);
            d.textCentered(Hammer.t("pings.hint"), cx, below, 7.5f, Draw.alpha(Theme.MUTED, in), Font.MEDIUM);
        }

        if (hovered >= 0 && ui.click(0, 0, ui.w, ui.h)) {
            pick(Pings.KINDS.get(hovered));
            return;
        }
        // (a key already up in the first frame was a tap, however long that frame took)
        long now = System.currentTimeMillis();
        boolean first = openedAt == 0;
        if (first) openedAt = now;
        if (!released && !p.keyDownNow(Keys.PING.id)) {
            released = true;
            if (!first && now - openedAt > 200) {
                if (hovered >= 0) pick(Pings.KINDS.get(hovered));
                else Hammer.back(this);
            }
        }
    }

    private void pick(String id) {
        Hammer.platform().clickSound();
        Pings.ping(id);
        Hammer.back(this);
    }
}
