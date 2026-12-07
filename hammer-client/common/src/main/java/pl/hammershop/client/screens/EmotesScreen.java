package pl.hammershop.client.screens;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import pl.hammershop.client.Hammer;
import pl.hammershop.client.api.Keys;
import pl.hammershop.client.api.Platform;
import pl.hammershop.client.core.Config;
import pl.hammershop.client.core.Emotes;
import pl.hammershop.client.ui.Aura;
import pl.hammershop.client.ui.Draw;
import pl.hammershop.client.ui.Font;
import pl.hammershop.client.ui.Input;
import pl.hammershop.client.ui.Theme;
import pl.hammershop.client.ui.Ui;
import pl.hammershop.client.ui.UiScreen;

import java.io.InputStream;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.List;

/**
 * The emote wheel (Hammer+): a ring of eight slices around the Hammer logo, each with a little 3D figure that shows the
 * moves and its number. Hold the emote key, point at a slice, let go – or tap the key and click, or press 1–8. The slice
 * pointed at lights up and its figure dances; its name is under the wheel. While an emote plays, „Zatrzymaj” waits in
 * the middle. Without Hammer+ the figures still dance, behind a lock, with the way to Hammer+ under the wheel.
 */
public class EmotesScreen extends UiScreen {
    private static final int STOP = -2;
    private static final EmoteFigure.Look PLUS_LOOK = new EmoteFigure.Look(0xFFF2DCC2, 0xFFE8892F, 0xFF4E3726, 0xFF20150D, PlusBadge.GOLD);
    private static final EmoteFigure.Look LOCKED_LOOK = new EmoteFigure.Look(0xFFA59C93, 0xFF7A7067, 0xFF4D4640, 0xFF26211D, 0xFF8F8478);
    private final long openedAt = System.currentTimeMillis();
    /** The key was let go once: from then on an emote is picked with a click. */
    private boolean released;
    private final float[] pose = new float[Emotes.SIZE];

    @Override
    public boolean pausesGame() {
        return false;
    }

    @Override
    public boolean blursWorld() {
        return false;
    }

    @Override
    public void render(Ui ui) {
        Draw d = ui.d;
        Platform p = Hammer.platform();
        boolean plus = Emotes.available();
        boolean anim = Hammer.animations();
        float in = ui.enter(0f, 0.22f);
        if (Hammer.game().inWorld()) Backdrop.dim(ui, 0.36f * in);
        else Backdrop.menu(ui, false);

        List<String> ids = Emotes.IDS;
        int n = ids.size();
        float step = (float) (2 * Math.PI / n);
        // the title above, the ring, the name under it – all above the hotbar and the hearts when in the game
        float reserve = Hammer.game().inWorld() ? 46 / Math.max(0.01f, d.scale()) : 0;
        float room = ui.h - reserve - 10;
        float size = Math.max(60, Math.min(Math.min(190, ui.h * 0.335f), (room - 32 - 46) / 2f));
        float cx = ui.w / 2f;
        float cy = 6 + Math.max(0, (room - (32 + 2 * size + 46)) / 2f) + 32 + size;
        float outer = size * (0.9f + 0.1f * in);
        float inner = outer * Art.INNER;
        float dx = ui.mx - cx;
        float dy = ui.my - cy;
        float dist = (float) Math.hypot(dx, dy);
        boolean playing = Emotes.own() != null;
        int hovered = -1;
        if (dist > inner * 0.86f && (plus || dist < outer + 6)) {
            double a = Math.atan2(dy, dx) + Math.PI / 2;
            if (a < 0) a += 2 * Math.PI;
            hovered = (int) Math.round(a / step) % n;
        } else if (playing && plus && dist <= inner * 0.86f) hovered = STOP;

        // 1–8 on the keyboard (or the number pad) plays that slice at once
        for (int k = 0; k < Math.min(9, n); k++) {
            if (ui.keyPressed(Input.KEY_1 + k) || ui.keyPressed(Input.KEY_PAD_1 + k)) {
                pick(ids.get(k));
                return;
            }
        }

        // the ring: shade and a warm glow behind it, the slice pointed at lit in the accent colour, sparks on its rim
        d.glow(cx, cy, outer * 1.5f, Draw.alpha(0xFF000000, 0.55f * in));
        d.glow(cx, cy, outer * 1.22f, Draw.alpha(Theme.accent(), 0.07f * in));
        Art.ring(d, cx, cy, outer, in);
        float[] lit = new float[n];
        for (int k = 0; k < n; k++) {
            lit[k] = ui.hoverAnim("emote." + ids.get(k), hovered == k);
            if (lit[k] > 0.01f) Art.slice(d, k, cx, cy, outer, Draw.alpha(Theme.accent(), lit[k] * in));
        }
        if (hovered >= 0 && anim) embers(ui, cx, cy, outer, -Math.PI / 2 + hovered * step, step, in);
        orbit(ui, cx, cy, outer + 6, in);

        // the figures and their numbers
        float mid = (outer + inner) / 2f + outer * 0.015f;
        for (int k = 0; k < n; k++) {
            String id = ids.get(k);
            boolean hot = hovered == k;
            float h = lit[k];
            double a = -Math.PI / 2 + k * step;
            float sx = cx + (float) Math.cos(a) * mid;
            float sy = cy + (float) Math.sin(a) * mid;
            // the figure pointed at plays its emote, the others hold their most telling moment
            float len = Emotes.length(id) / 1000f;
            float t = hot ? (ui.time % len) : len * 0.42f + (anim ? (float) Math.sin(ui.time * 1.3 + k) * 0.12f : 0);
            Emotes.pose(id, t, pose);
            if (!hot) pose[Emotes.WEIGHT] = 1;
            if (h > 0.01f) d.glow(sx, sy, (outer - inner) * 0.55f, Draw.alpha(Theme.accentLight(), 0.2f * h * in));
            float yaw = -0.45f + (hot && anim ? 0.28f * (float) Math.sin(ui.time * 1.5f) : 0);
            float tall = (outer - inner) * 0.68f * (1 + 0.07f * h);
            EmoteFigure.draw(d, pose, sx, sy, tall, yaw, plus ? PLUS_LOOK : LOCKED_LOOK, (0.8f + 0.2f * h) * in);
            if (!plus) {
                float lx = sx + tall * 0.3f;
                float ly = sy + tall * 0.34f;
                d.circle(lx, ly, 7.5f, Draw.alpha(0xFF241A08, in));
                d.icon("lock", lx - 4, ly - 4, 8, Draw.alpha(PlusBadge.GOLD, in));
            }
            double na = a - step * 0.36;
            float nr = outer - Math.max(10, outer * 0.08f);
            d.textCentered(String.valueOf(k + 1), cx + (float) Math.cos(na) * nr, cy + (float) Math.sin(na) * nr - 4.5f, 8.5f,
                Draw.alpha(Draw.mix(Theme.DIM, Theme.accentLight(), h), in), Font.BOLD);
        }

        // the middle: the Hammer logo floating in its halo; while an emote plays, the stop button under it
        float bob = anim ? (float) Math.sin(ui.time * 1.6) * outer * 0.012f : 0;
        Aura.halo(ui, cx, cy, inner * 0.95f, in, true);
        float logo = inner * (playing && plus ? 0.9f : 1.2f);
        float logoY = cy - logo / 2f + bob - (playing && plus ? inner * 0.24f : 0);
        d.logo(cx - logo / 2f, logoY, logo, Draw.alpha(0xFFFFFFFF, in));
        if (!plus) {
            d.circle(cx + logo * 0.3f, cy + logo * 0.3f, 9, Draw.alpha(0xFF241A08, in));
            d.icon("lock", cx + logo * 0.3f - 5, cy + logo * 0.3f - 5, 10, Draw.alpha(PlusBadge.GOLD, in));
        } else if (playing) {
            float hs = ui.hoverAnim("emote.stop", hovered == STOP);
            String label = Hammer.t("emotes.stop");
            float bw = d.textWidth(label, 8, Font.BOLD) + 32;
            float bh = 20;
            float bx = cx - bw / 2f;
            float by = cy + inner * 0.22f;
            if (hs > 0.01f) d.shadow(bx, by, bw, bh, 6, Draw.alpha(Theme.ERR, 0.3f * hs * in));
            d.panel(bx, by, bw, bh, bh / 2f, Draw.alpha(Draw.mix(0xFF2A1712, 0xFF5A2018, hs), in), Draw.alpha(Draw.mix(Theme.LINE_STRONG, Theme.ERR, hs), in));
            d.icon("close", bx + 10, by + 6, 8, Draw.alpha(Draw.mix(Theme.MUTED, 0xFFFFC9C9, hs), in));
            d.textIn(label, bx + 22, by, bh, 8, Draw.alpha(Theme.TEXT, in), Font.BOLD);
            if (hovered == STOP && ui.click(0, 0, ui.w, ui.h)) {
                Emotes.stop();
                Hammer.back(this);
                return;
            }
        }

        // above the wheel: what this is and its key
        String title = Hammer.t("emotes.title");
        String key = p.keyName(Keys.EMOTES.id);
        float kw = Math.max(16, d.textWidth(key, 7.5f, Font.BOLD) + 10);
        float pw = d.textWidth(title, 9, Font.BOLD) + kw + 44;
        float px = cx - pw / 2f;
        float py = cy - outer - 32;
        d.shadow(px, py, pw, 22, 8, Draw.alpha(0xFF000000, 0.35f * in));
        d.panel(px, py, pw, 22, 11, Draw.alpha(Theme.PANEL_SOLID, 0.92f * in), Draw.alpha(Theme.LINE_STRONG, in));
        d.icon("emote", px + 10, py + 6, 10, Draw.alpha(Theme.accent(), in));
        d.textIn(title, px + 25, py, 22, 9, Draw.alpha(Theme.TEXT, in), Font.BOLD);
        float kx = px + pw - kw - 8;
        d.panel(kx, py + 4, kw, 14, 4, Draw.alpha(0xFF2A2017, in), Draw.alpha(Theme.LINE_STRONG, in));
        d.textCentered(key, kx + kw / 2f, py + 4 + (14 - d.lineHeight(7.5f, Font.BOLD)) / 2f, 7.5f, Draw.alpha(Theme.MUTED, in), Font.BOLD);

        // under the wheel: the name of the emote pointed at, or the way to Hammer+
        float below = cy + outer + 12;
        if (!plus) {
            String text = Hammer.t("emotes.locked");
            float bw = PlusBadge.width(d, 14);
            float tw = d.textWidth(text, 9.5f, Font.BOLD);
            float rx = cx - (bw + 8 + tw) / 2f;
            PlusBadge.draw(d, rx, below, 14, in);
            d.textIn(text, rx + bw + 8, below, 14, 9.5f, Draw.alpha(Theme.TEXT, in), Font.BOLD);
            Config c = Hammer.config();
            if (c != null && !c.plusShopUrl().isEmpty() && ui.button("emotes.plus", Hammer.t("plus.get"), "crown", cx - 60, below + 22, 120, 24, Ui.Style.HERO)) {
                p.openUrl(c.plusShopUrl());
                Hammer.back(this);
                return;
            }
        } else if (hovered >= 0) {
            d.textCentered(Hammer.t("emote." + ids.get(hovered)), cx, below, 17, Draw.alpha(Theme.TEXT, in), Font.BOLD);
            d.textCentered(Hammer.t(released ? "emotes.click" : "emotes.release", key), cx, below + 24, 7.5f, Draw.alpha(Theme.DIM, in), Font.MEDIUM);
        } else if (hovered == STOP) {
            d.textCentered(Hammer.t("emotes.stop"), cx, below, 17, Draw.alpha(Theme.TEXT, in), Font.BOLD);
        } else {
            d.textCentered(Hammer.t("emotes.hint"), cx, below + 4, 8, Draw.alpha(Theme.MUTED, in), Font.MEDIUM);
        }

        // a click on a slice plays it (without Hammer+: the way to it)
        if (hovered >= 0 && ui.click(0, 0, ui.w, ui.h)) {
            pick(ids.get(hovered));
            return;
        }

        // let go of the key on an emote → it plays; a quick tap leaves the wheel open for a click
        if (!released && !p.keyDownNow(Keys.EMOTES.id)) {
            released = true;
            if (System.currentTimeMillis() - openedAt > 230) {
                if (hovered >= 0 && plus) {
                    pick(ids.get(hovered));
                    return;
                }
                if (hovered == STOP) {
                    Emotes.stop();
                    Hammer.back(this);
                    return;
                }
                if (plus) Hammer.back(this); // held and let go in the middle: nothing picked
            }
        }
    }

    private void pick(String id) {
        Platform p = Hammer.platform();
        if (!Emotes.available()) {
            Config c = Hammer.config();
            if (c != null && !c.plusShopUrl().isEmpty()) p.openUrl(c.plusShopUrl());
            Hammer.back(this);
            return;
        }
        p.clickSound();
        Emotes.play(id);
        Hammer.back(this);
    }

    /** Sparks drifting along the lit slice's rim, from one side to the other, and a few rising off it. */
    private static void embers(Ui ui, float cx, float cy, float r, double centre, float step, float in) {
        Draw d = ui.d;
        for (int j = 0; j < 6; j++) {
            float f = (float) ((ui.time * 0.45 + j / 6.0) % 1.0);
            double a = centre - step / 2 + step * (0.08 + 0.84 * f);
            float lift = (j % 2 == 0 ? 0 : 1) * f * r * 0.05f;
            float k = (float) Math.sin(Math.PI * f);
            float x = cx + (float) Math.cos(a) * (r - 2 + lift);
            float y = cy + (float) Math.sin(a) * (r - 2 + lift);
            d.glow(x, y, 3 + 4 * k, Draw.alpha(Theme.accentLight(), 0.5f * k * in));
            d.circle(x, y, 0.9f, Draw.alpha(0xFFFFF1DC, 0.8f * k * in));
        }
    }

    /** Two sparks running round the wheel's rim, a long trail behind each – the panel's aura, on a circle. */
    private static void orbit(Ui ui, float cx, float cy, float r, float in) {
        if (!Hammer.animations()) return;
        Draw d = ui.d;
        for (int s = 0; s < 2; s++) {
            double head = ui.time * 0.55 + s * Math.PI;
            for (int k = 0; k < 16; k++) {
                double a = head - k * 0.045;
                float fade = 1 - k / 16f;
                d.glow(cx + (float) Math.cos(a) * r, cy + (float) Math.sin(a) * r, 3.5f + 5 * fade, Draw.alpha(Theme.accentLight(), (s == 0 ? 0.55f : 0.3f) * fade * in));
            }
        }
    }

    /**
     * The wheel's pictures (tools/gen_emote_wheel.py): the ring at two sizes and the eight slice highlights, all drawn
     * in one space scaled from the picture's own pixels, so the lit slice sits exactly on the ring.
     */
    static final class Art {
        static final float INNER;
        private static final int W;
        private static final int H;
        /** Ring sizes, smallest first: {r, u, v}. */
        private static final int[][] RING;
        private static final int SLICE_R;
        private static final int SLICE_W;
        private static final int SLICE_H;
        /** Slice cells: {u, v, w, h, x, y}, x and y from the centre. */
        private static final int[][] CELLS;

        static {
            try (InputStream s = EmotesScreen.class.getResourceAsStream("/assets/hammerclient/emote_wheel.json")) {
                JsonObject o = JsonParser.parseReader(new InputStreamReader(s, StandardCharsets.UTF_8)).getAsJsonObject();
                INNER = o.get("inner").getAsFloat();
                W = o.get("width").getAsInt();
                H = o.get("height").getAsInt();
                JsonArray ring = o.getAsJsonArray("ring");
                RING = new int[ring.size()][];
                for (int i = 0; i < RING.length; i++) {
                    JsonObject r = ring.get(i).getAsJsonObject();
                    RING[i] = new int[] {r.get("r").getAsInt(), r.get("u").getAsInt(), r.get("v").getAsInt()};
                }
                JsonObject sl = o.getAsJsonObject("slices");
                SLICE_R = sl.get("r").getAsInt();
                SLICE_W = sl.get("width").getAsInt();
                SLICE_H = sl.get("height").getAsInt();
                JsonArray cells = sl.getAsJsonArray("cells");
                CELLS = new int[cells.size()][];
                for (int i = 0; i < CELLS.length; i++) {
                    JsonObject c = cells.get(i).getAsJsonObject();
                    CELLS[i] = new int[] {c.get("u").getAsInt(), c.get("v").getAsInt(), c.get("w").getAsInt(), c.get("h").getAsInt(), c.get("x").getAsInt(), c.get("y").getAsInt()};
                }
            } catch (Exception e) {
                throw new IllegalStateException("emote_wheel.json", e);
            }
        }

        private Art() {
        }

        /** The ring with its centre at (cx, cy), `r` units to its outer edge – from the picture nearest its real size. */
        static void ring(Draw d, float cx, float cy, float r, float alpha) {
            float real = r * d.unit();
            int[] level = RING[RING.length - 1];
            for (int[] l : RING) {
                if (l[0] >= real * 0.8f) {
                    level = l;
                    break;
                }
            }
            int size = level[0] * 2;
            d.push();
            d.translate(cx - r, cy - r);
            d.scale(r / level[0]);
            d.g.image("emote_wheel", 0, 0, size, size, level[1], level[2], size, size, W, H, Draw.alpha(0xFFFFFFFF, alpha));
            d.pop();
        }

        /** Slice k lit in `argb` (k = 0 at the top, then clockwise) on the ring drawn with the same centre and size. */
        static void slice(Draw d, int k, float cx, float cy, float r, int argb) {
            if (k < 0 || k >= CELLS.length || (argb >>> 24) == 0) return;
            int[] c = CELLS[k];
            d.push();
            d.translate(cx - r, cy - r);
            d.scale(r / SLICE_R);
            d.g.image("emote_slices", SLICE_R + c[4], SLICE_R + c[5], c[2], c[3], c[0], c[1], c[2], c[3], SLICE_W, SLICE_H, argb);
            d.pop();
        }
    }
}
