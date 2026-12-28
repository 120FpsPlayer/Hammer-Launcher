package pl.hammershop.client.screens;

import pl.hammershop.client.Hammer;
import pl.hammershop.client.api.Keys;
import pl.hammershop.client.api.Platform;
import pl.hammershop.client.core.Config;
import pl.hammershop.client.core.Sprays;
import pl.hammershop.client.core.Styles;
import pl.hammershop.client.module.Modules;
import pl.hammershop.client.ui.Draw;
import pl.hammershop.client.ui.Font;
import pl.hammershop.client.ui.Theme;
import pl.hammershop.client.ui.Ui;
import pl.hammershop.client.ui.UiScreen;

import java.util.List;

/**
 * The graffiti picker (hold the graffiti key): a wall of bricks with every picture, the free ones first, and beside it
 * the one pointed at – big, in the light of its own colours, with its name. A click (or letting the key go over a
 * picture) picks it; a tap on the key then sprays it. Pictures the player may not use yet are darker behind a lock, with
 * the same „Hammer+” and „Sklep” marks as the emotes. „Zmyj moje graffiti” takes all of one's own off the walls.
 */
public final class SpraysScreen extends UiScreen {
    private static final int COLS = 6;
    private static final float NOTE_S = 2.6f;

    private final long openedAt = System.currentTimeMillis();
    /** The key was let go once: from then on only a click picks. */
    private boolean released;
    /** Where the mouse was when the screen opened: letting the key go picks only once it was moved. */
    private float startX = Float.NaN, startY;
    private boolean moved;
    /** The locked picture picked last and when (ui.time): a short note instead. */
    private String note;
    private float noteAt = -10;
    private String shown;
    private float shownAt = -10;

    public SpraysScreen() {
        this(false);
    }

    /** `clicked`: opened from the emote wheel or a button – no key is held, so letting one go picks nothing. */
    public SpraysScreen(boolean clicked) {
        released = clicked;
    }

    /** The locked picture whose note was shown last, or null. */
    public String note() {
        return note;
    }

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
        Config c = Hammer.config();
        boolean plus = Hammer.plus();
        boolean anim = Hammer.animations();
        float in = ui.enter(0f, 0.2f);
        if (Hammer.game().inWorld()) Backdrop.dim(ui, 0.5f * in);
        else Backdrop.menu(ui, false);
        if (Float.isNaN(startX)) {
            startX = ui.mx;
            startY = ui.my;
        }
        if (Math.hypot(ui.mx - startX, ui.my - startY) > 4) moved = true;

        List<String> ids = Styles.SPRAYS;
        int rows = (ids.size() + COLS - 1) / COLS;
        float gap = 5, pad = 14, head = 38, foot = 38;
        float w = Math.min(ui.w - 16, 590), h = Math.min(ui.h - 12, 352);
        boolean side = w >= 400;
        float sideW = side ? Math.min(176, w * 0.31f) : 0;
        float gridH = h - head - foot;
        float gridW = w - pad * 2 - (side ? sideW + 12 : 0);
        float tile = Math.min((gridW - gap * (COLS - 1)) / COLS, (gridH - gap * (rows - 1)) / rows);
        gridW = tile * COLS + gap * (COLS - 1);
        gridH = tile * rows + gap * (rows - 1);
        w = gridW + pad * 2 + (side ? sideW + 12 : 0);
        h = gridH + head + foot;
        float x = (ui.w - w) / 2f, y = (ui.h - h) / 2f + (1 - in) * 8;
        String chosen = Sprays.chosen();
        String key = p.keyName(Keys.SPRAY.id);

        d.glow(ui.w / 2f, ui.h / 2f, w * 0.75f, Draw.alpha(0xFF000000, 0.5f * in));
        d.shadow(x, y, w, h, 16, Draw.alpha(0xFF000000, 0.6f * in));
        d.panel(x, y, w, h, 14, Draw.alpha(0xFF17100B, 0.97f * in), Draw.alpha(Draw.mix(Theme.LINE_STRONG, Theme.accent(), 0.4f), in));

        // the head: what this is, its key, how many of one's own are on walls
        d.glow(x + pad + 9, y + head / 2f, 22, Draw.alpha(Theme.accent(), 0.22f * in));
        d.icon("palette", x + pad, y + (head - 16) / 2f, 16, Draw.alpha(Theme.accentLight(), in));
        float tx = x + pad + 24;
        tx = d.textIn(Hammer.t("spray.title"), tx, y, head, 13, Draw.alpha(Theme.TEXT, in), Font.BOLD);
        float kw = Math.max(17, d.textWidth(key, 8, Font.BOLD) + 10);
        float hintW = d.textWidth(Hammer.t("spray.how"), 7.5f, Font.MEDIUM);
        if (x + w - pad - hintW - kw - 6 > x + pad + 100) {
            float kx = x + w - pad - hintW - kw - 6;
            d.panel(kx, y + (head - 15) / 2f, kw, 15, 4, Draw.alpha(0xFF2A2017, in), Draw.alpha(Theme.LINE_STRONG, in));
            d.textCentered(key, kx + kw / 2f, y + (head - d.lineHeight(8, Font.BOLD)) / 2f, 8, Draw.alpha(Theme.accentLight(), in), Font.BOLD);
            d.textIn(Hammer.t("spray.how"), kx + kw + 6, y, head, 7.5f, Draw.alpha(Theme.MUTED, in), Font.MEDIUM);
        }

        // the wall
        float gx = x + pad, gy = y + head;
        bricks(d, gx - 5, gy - 5, gridW + 10, gridH + 10, in);
        int hovered = -1;
        for (int i = 0; i < ids.size(); i++) {
            if (ui.hover(gx + (i % COLS) * (tile + gap), gy + (i / COLS) * (tile + gap), tile, tile)) hovered = i;
        }
        float since = ui.time - noteAt;
        boolean noting = note != null && since < NOTE_S;
        for (int i = 0; i < ids.size(); i++) {
            String id = ids.get(i);
            float px = gx + (i % COLS) * (tile + gap), py = gy + (i / COLS) * (tile + gap);
            boolean locked = !Styles.maySpray(c, id, plus);
            boolean on = id.equals(chosen);
            float hot = ui.hoverAnim("spray." + i, hovered == i);
            // the pictures come up one after another as the screen opens
            float own = anim ? Math.max(0, Math.min(1, (ui.time - i * 0.012f) / 0.16f)) * in : in;
            int color = 0xFF000000 | Sprays.colors(id)[0];
            plate(d, px, py, tile, on, hot, own);
            if (hot > 0.01f) d.glow(px + tile / 2, py + tile / 2, tile * 0.72f, Draw.alpha(color, 0.42f * hot * own));
            float shake = noting && id.equals(note) && since < 0.45f && anim ? (float) Math.sin(since * 55) * 2.4f * (1 - since / 0.45f) : 0;
            float s = tile * (0.92f + 0.1f * hot);
            picture(d, id, px + (tile - s) / 2f + shake, py + (tile - s) / 2f, s, Draw.alpha(locked ? 0xFF6E6A66 : 0xFFFFFFFF, own));
            if (locked) {
                chip(d, Sprays.inPlus(id) ? "Hammer+" : Hammer.t("plus.shop_badge"), px + tile / 2f, py + tile - 2, Math.max(0.6f, Math.min(1f, tile / 56f)), own);
            }
            if (on) {
                tick(d, px, py, tile, own);
            } else if (hot > 0.01f) d.frame(px, py, tile, tile, 7, 1.2f, Draw.alpha(locked ? PlusBadge.GOLD : Theme.accentLight(), 0.8f * hot * own));
        }

        // beside the wall: the picture pointed at (or the picked one), big
        String big = noting ? note : hovered >= 0 ? ids.get(hovered) : chosen;
        if (big != null && !big.equals(shown)) {
            shown = big;
            shownAt = ui.time;
        }
        float lineY;
        float lineX;
        if (side && big != null) {
            float sx = gx + gridW + 17, sw = x + w - pad - sx;
            float turn = anim ? Math.min(1, (ui.time - shownAt) / 0.18f) : 1;
            float art = Math.min(sw, gridH - 74) * (0.93f + 0.07f * turn);
            float mx = sx + sw / 2f, my = gy + Math.min(sw, gridH - 74) / 2f;
            int[] col = Sprays.colors(big);
            float breath = anim ? 0.5f + 0.5f * (float) Math.sin(ui.time * 1.8) : 0.5f;
            d.glow(mx, my, art * 0.72f, Draw.alpha(0xFF000000 | col[0], (0.28f + 0.07f * breath) * in));
            d.glow(mx + art * 0.18f, my + art * 0.2f, art * 0.5f, Draw.alpha(0xFF000000 | col[1], 0.2f * in));
            picture(d, big, mx - art / 2f, my - art / 2f, art, Draw.alpha(Styles.maySpray(c, big, plus) ? 0xFFFFFFFF : 0xFFB8B4B0, in * (0.4f + 0.6f * turn)));
            lineX = mx;
            lineY = gy + Math.min(sw, gridH - 74) + 6;
            d.textCentered(d.ellipsis(Hammer.t("spray." + big), sw, 14, Font.BOLD), mx, lineY, 14, Draw.alpha(Theme.TEXT, in), Font.BOLD);
            lineY += 21;
            boolean locked = !Styles.maySpray(c, big, plus);
            String text;
            int color = Theme.MUTED;
            if (locked) {
                text = Hammer.t(Sprays.inPlus(big) ? "spray.locked" : "spray.shop");
                color = PlusBadge.GOLD_LIGHT;
            } else if (hovered >= 0 && !big.equals(chosen)) text = Hammer.t("spray.pick");
            else text = Hammer.t("spray.picked_now", key);
            for (String line : d.wrap(text, sw, 7.5f, Font.MEDIUM, 3)) {
                d.textCentered(line, lineX, lineY, 7.5f, Draw.alpha(color, in), Font.MEDIUM);
                lineY += 11;
            }
        }

        // the foot: washing one's own off, and without Hammer+ the way to more
        float fy = y + h - foot, bh = 22, by = fy + (foot - bh) / 2f + 1;
        int mine = Sprays.mine();
        String wash = Hammer.t("spray.wash") + (mine > 0 ? " (" + mine + ")" : "");
        float bw = d.textWidth(wash, 8.5f, Font.BOLD) + 40;
        if (ui.button("spray.wash", wash, "eraser", x + pad, by, bw, bh, Ui.Style.SECONDARY, mine > 0)) {
            Sprays.wash();
            p.clickSound();
        }
        boolean shop = !plus && c != null && !c.plusShopUrl().isEmpty();
        if (shop) {
            String label = Hammer.t("plus.get");
            float sw = d.textWidth(label, 8.5f, Font.BOLD) + 40;
            float bx = x + w - pad - sw;
            if (ui.button("spray.plus", label, "crown", bx, by, sw, bh, Ui.Style.HERO)) {
                p.openUrl(c.plusShopUrl());
                Hammer.back(this);
                return;
            }
            String more = Hammer.t("spray.more");
            float badge = PlusBadge.width(d, 14), moreW = d.textWidth(more, 8, Font.BOLD) + badge + 6;
            if (bx - 10 - moreW > x + pad + bw + 10) {
                PlusBadge.draw(d, bx - 10 - moreW, by + (bh - 14) / 2f, 14, in);
                d.textIn(more, bx - 10 - moreW + badge + 6, by, bh, 8, Draw.alpha(Theme.TEXT, in), Font.BOLD);
            }
        } else if (!side && big != null) {
            d.textRight(Hammer.t("spray." + big), x + w - pad, by + (bh - d.lineHeight(9, Font.BOLD)) / 2f, 9, Draw.alpha(Theme.TEXT, in), Font.BOLD);
        }

        if (hovered >= 0 && ui.click(gx, gy, gridW, gridH)) {
            pick(ui, ids.get(hovered));
            return;
        }
        // the key let go over a picture picks it, like on the emote wheel; let go without having moved, the wall stays open
        if (!released && !p.keyDownNow(Keys.SPRAY.id)) {
            released = true;
            if (moved && hovered >= 0 && System.currentTimeMillis() - openedAt > 230) pick(ui, ids.get(hovered));
        }
    }

    private void pick(Ui ui, String id) {
        if (!Styles.maySpray(Hammer.config(), id, Hammer.plus())) {
            note = id;
            noteAt = ui.time;
            released = true;
            return;
        }
        Platform p = Hammer.platform();
        p.clickSound();
        if (Modules.graffiti != null) Modules.graffiti.pick(id);
        p.actionBar(Hammer.t("spray.picked", Hammer.t("spray." + id), p.keyName(Keys.SPRAY.id)));
        Hammer.back(this);
    }

    /** The plate a picture lies on: a shade on the bricks, a lit one with a gold edge for the picked picture. */
    private static void plate(Draw d, float x, float y, float size, boolean on, float hot, float alpha) {
        if (on) {
            d.rrect(x, y, size, size, 7, Draw.alpha(Theme.accent(), alpha));
            d.rgradient(x + 1.5f, y + 1.5f, size - 3, size - 3, 5.5f, Draw.alpha(0xFF6B4526, alpha), Draw.alpha(0xFF3A2416, alpha));
        } else d.rrect(x, y, size, size, 7, Draw.alpha(0xFF000000, (0.24f + 0.1f * hot) * alpha));
    }

    private static void tick(Draw d, float x, float y, float size, float alpha) {
        d.circle(x + size - 7, y + 7, 6, Draw.alpha(Theme.accent(), alpha));
        d.check(x + size - 11, y + 3, 8, Draw.alpha(0xFF1B0F07, alpha));
    }

    // ───────────── the same wall in the module panel ─────────────

    private static final int PANEL_COLS = 8;
    private static final float PANEL_GAP = 5, PANEL_LINE = 20;

    private static float panelTile(float w) {
        return (w - 12 - PANEL_GAP * (PANEL_COLS - 1)) / PANEL_COLS;
    }

    public static float panelHeight(float w) {
        int rows = (Styles.SPRAYS.size() + PANEL_COLS - 1) / PANEL_COLS;
        return PANEL_LINE + 12 + rows * panelTile(w) + (rows - 1) * PANEL_GAP;
    }

    /** The wall above the options of „Graffiti”: a click picks a picture. */
    public static void panel(Ui ui, float x, float y, float w) {
        Draw d = ui.d;
        Config c = Hammer.config();
        boolean plus = Hammer.plus();
        List<String> ids = Styles.SPRAYS;
        String chosen = Sprays.chosen(), key = Hammer.platform().keyName(Keys.SPRAY.id), pointed = null;
        float size = panelTile(w), gx = x + 6, gy = y + PANEL_LINE + 6;
        bricks(d, x, y + PANEL_LINE, w, panelHeight(w) - PANEL_LINE, 1);
        for (int i = 0; i < ids.size(); i++) {
            String id = ids.get(i);
            float px = gx + (i % PANEL_COLS) * (size + PANEL_GAP), py = gy + (i / PANEL_COLS) * (size + PANEL_GAP);
            boolean locked = !Styles.maySpray(c, id, plus), over = ui.hover(px, py, size, size), on = id.equals(chosen);
            float hot = ui.hoverAnim("panelspray." + i, over);
            if (over) pointed = id;
            plate(d, px, py, size, on, hot, 1);
            if (hot > 0.01f) d.glow(px + size / 2, py + size / 2, size * 0.72f, Draw.alpha(0xFF000000 | Sprays.colors(id)[0], 0.42f * hot));
            float s = size * (0.92f + 0.1f * hot);
            picture(d, id, px + (size - s) / 2f, py + (size - s) / 2f, s, locked ? 0xFF6E6A66 : 0xFFFFFFFF);
            if (locked) chip(d, Sprays.inPlus(id) ? "Hammer+" : Hammer.t("plus.shop_badge"), px + size / 2f, py + size - 2, Math.max(0.6f, Math.min(1f, size / 56f)), 1);
            if (on) tick(d, px, py, size, 1);
            if (ui.click(px, py, size, size) && !locked && Modules.graffiti != null) {
                Hammer.platform().clickSound();
                Modules.graffiti.pick(id);
            }
        }
        boolean locked = pointed != null && !Styles.maySpray(c, pointed, plus);
        String name = Hammer.t("spray." + (pointed != null ? pointed : chosen));
        String line = locked ? name + " – " + Hammer.t(Sprays.inPlus(pointed) ? "spray.in_plus" : "spray.in_shop") : Hammer.t(pointed == null || pointed.equals(chosen) ? "spray.now" : "spray.take", name);
        d.icon(locked ? "lock" : "palette", x + 1, y + 1, 10, locked ? PlusBadge.GOLD : Theme.accentLight());
        d.text(line, x + 16, y + 1, 8.5f, locked ? PlusBadge.GOLD_LIGHT : Theme.TEXT, Font.MEDIUM);
        d.textRight(Hammer.t("spray.key", key), x + w, y + 1.5f, 8, Theme.DIM, Font.MEDIUM);
    }

    /** The „🔒 Hammer+” / „🔒 Sklep” mark at the foot of a locked picture (as under a locked emote), centred on cx. */
    public static void chip(Draw d, String label, float cx, float bottom, float s, float alpha) {
        float text = 6.5f * s, h = 11.5f * s, w = d.textWidth(label, text, Font.BOLD) + 18 * s;
        float x = cx - w / 2f, y = bottom - h;
        d.shadow(x, y, w, h, 4 * s, Draw.alpha(0xFF000000, 0.5f * alpha));
        d.panel(x, y, w, h, h / 2f, Draw.alpha(0xFF241A08, 0.95f * alpha), Draw.alpha(PlusBadge.GOLD, 0.6f * alpha));
        d.icon("lock", x + 5 * s, y + 2.4f * s, 6.6f * s, Draw.alpha(PlusBadge.GOLD, alpha));
        d.textIn(label, x + 13.5f * s, y, h, text, Draw.alpha(PlusBadge.GOLD_LIGHT, alpha), Font.BOLD);
    }

    /** One picture `size` across – from the size of the texture (256, 128 or 64 px) that is nearest to its pixels. */
    static void picture(Draw d, String id, float x, float y, float size, int argb) {
        float real = size * d.unit();
        int px = real > 150 ? 256 : real > 76 ? 128 : 64;
        d.region("sprays/" + id, 256, 384, px == 64 ? 128 : 0, px == 256 ? 0 : 256, px, px, x, y, size, size, argb);
    }

    /** A wall of dark bricks with a light on it. */
    private static void bricks(Draw d, float x, float y, float w, float h, float in) {
        d.rrect(x - 1, y - 1, w + 2, h + 2, 9, Draw.alpha(Theme.LINE_STRONG, 0.8f * in));
        d.rrect(x, y, w, h, 8, Draw.alpha(0xFF0C0807, in));
        float bw = 30, bh = 13;
        int row = 0;
        for (float by = y + 2; by < y + h - 3; by += bh, row++) {
            float hh = Math.min(bh - 1.4f, y + h - 2 - by);
            for (float bx = x + 2 - (row % 2 == 0 ? 0 : bw / 2); bx < x + w - 3; bx += bw) {
                float l = Math.max(bx, x + 2), r = Math.min(bx + bw - 1.4f, x + w - 2);
                if (r - l < 1) continue;
                int k = (int) (bx * 13 + row * 57) & 7;
                float mid = 1 - Math.abs((by - y) / h - 0.35f);
                d.rrect(l, by, r - l, hh, 1.6f, Draw.alpha(Draw.mix(0xFF35211A, 0xFF4B2E22, k / 7f), (0.5f + 0.4f * mid) * in));
            }
        }
        d.glow(x + w * 0.4f, y + h * 0.3f, w * 0.55f, Draw.alpha(Theme.accent(), 0.07f * in));
    }
}
