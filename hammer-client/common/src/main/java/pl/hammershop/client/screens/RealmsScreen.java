package pl.hammershop.client.screens;

import pl.hammershop.client.Hammer;
import pl.hammershop.client.api.Platform;
import pl.hammershop.client.api.Platform.RealmEntry;
import pl.hammershop.client.core.ServerText;
import pl.hammershop.client.ui.Aura;
import pl.hammershop.client.ui.Draw;
import pl.hammershop.client.ui.Font;
import pl.hammershop.client.ui.Input;
import pl.hammershop.client.ui.Theme;
import pl.hammershop.client.ui.Ui;
import pl.hammershop.client.ui.UiScreen;

import java.util.List;

/**
 * The player's Realms in the Hammer look: big cards over the game's own Realms list.
 *
 * It is a skin and nothing more. The list is the one the game's own Realms screen gets from the game's data fetcher
 * ({@link Platform.RealmBook}); „Dołącz” is the game's own play path with all its checks and questions. Buying,
 * renewing, invitations, settings of a Realm and everything else stay on the game's screen – „Klasyczny ekran
 * Realms” is always one click away.
 */
public final class RealmsScreen extends UiScreen {
    private static final String LIST = "realms.list";
    /** After this many seconds without an answer the screen says so and points to the game's own screen. */
    private static final float SLOW = 8f;

    private final Platform.RealmBook book;
    /** The picked Realm (its id), -1 = none yet. */
    private long picked = -1;
    private boolean reveal;
    private long clicked = -1;
    private float clickedAt = -10f;
    private float waited;

    public RealmsScreen(UiScreen parent) {
        this.parent = parent;
        this.book = Hammer.platform().realms();
    }

    @Override
    public void opened() {
        waited = 0;
        book.open();
    }

    @Override
    public void closed() {
        book.close();
    }

    public long picked() {
        return picked;
    }

    private static int indexOf(List<RealmEntry> list, long id) {
        for (int i = 0; i < list.size(); i++) if (list.get(i).id() == id) return i;
        return -1;
    }

    private void classic() {
        Hammer.platform().clickSound();
        Hammer.platform().showVanilla(Platform.Vanilla.REALMS, parent);
    }

    @Override
    public void render(Ui ui) {
        Draw d = ui.d;
        Scene.behind(ui, Scene.Place.REALMS);
        book.tick();
        List<RealmEntry> all = book.list();
        boolean loading = book.status() == 0;
        String trouble = book.trouble();
        waited = loading ? waited + ui.dt : 0;
        int at = indexOf(all, picked);
        if (at < 0 && !all.isEmpty()) {
            at = 0;
            picked = all.get(0).id();
        }
        float m = Math.max(16, ui.w * 0.022f);
        float right = ui.w - m;

        // ── keyboard: arrows pick, Enter joins ──
        if (!state.typing() && !all.isEmpty()) {
            int cols = columns(ui.w - 2 * m);
            int step = ui.keyCount(Input.KEY_RIGHT) - ui.keyCount(Input.KEY_LEFT) + cols * (ui.keyCount(Input.KEY_DOWN) - ui.keyCount(Input.KEY_UP));
            if (step != 0) {
                at = Math.max(0, Math.min(all.size() - 1, at + step));
                picked = all.get(at).id();
                reveal = true;
            }
            if (ui.keyPressed(Input.KEY_ENTER) && all.get(at).canPlay()) {
                play(at);
                return;
            }
        }

        // ── head ──
        float in = ui.enter(0f, 0.35f);
        d.push();
        d.translate(0, -10 * (1 - in));
        if (ui.iconButton("realms.back", "back", m, 16, 28, Hammer.t("servers.back"))) {
            d.pop();
            Hammer.back(this);
            return;
        }
        d.rrect(m + 36, 16, 28, 28, 9, Draw.alpha(Theme.accent(), 0.16f));
        d.icon("portal", m + 43, 23, 14, Theme.accentLight());
        d.text(Hammer.t("title.realms"), m + 74, 15, 15, Theme.TEXT, Font.BOLD);
        String count;
        if (trouble != null) count = Hammer.t("title.realms.sub");
        else if (loading) count = Hammer.t("realms.loading");
        else if (all.isEmpty()) count = Hammer.t("title.realms.sub");
        else {
            int open = 0;
            for (RealmEntry e : all) if ("open".equals(e.state()) && !e.expired()) open++;
            count = Hammer.t("realms.count." + ServerText.plural(all.size()), all.size()) + "  ·  " + Hammer.t("realms.count.open", open);
        }
        d.text(count, m + 74, 34, 8, Theme.MUTED, Font.MEDIUM);
        // invitations, buying, a Realm's settings: the game's own screen
        String more = Hammer.t(ui.w >= 700 ? "realms.manage" : "realms.manage.short");
        float moreW = d.textWidth(more, 9, Font.BOLD) + 46;
        if (ui.button("realms.manage", more, "sliders", right - moreW, 16, moreW, 28, Ui.Style.SECONDARY)) {
            d.pop();
            classic();
            return;
        }
        if (ui.hover(right - moreW, 16, moreW, 28)) ui.tooltip(Hammer.t("realms.manage.tip"));
        // invitations have a button of their own, lit while some wait
        if (trouble == null) {
            int waiting = book.invites();
            String inv = Hammer.t("realms.invites") + (waiting > 0 ? "  " + waiting : "");
            float iw = d.textWidth(inv, 9, Font.BOLD) + 46, ix = right - moreW - 8 - iw;
            if (ix > m + 240) {
                if (waiting > 0 && Hammer.animations()) d.glow(ix + iw / 2f, 30, iw * 0.6f, Draw.alpha(Theme.accent(), 0.16f + 0.08f * (float) Math.sin(ui.time * 3)));
                if (ui.button("realms.invites", inv, "bell", ix, 16, iw, 28, waiting > 0 ? Ui.Style.PRIMARY : Ui.Style.SECONDARY)) {
                    d.pop();
                    Hammer.platform().clickSound();
                    book.showInvites();
                    return;
                }
            }
        }
        d.pop();

        // ── foot: the classic screen is always one click away ──
        float fy = ui.h - 40;
        String link = Hammer.t("realms.classic");
        float cw = d.textWidth(link, 8.5f, Font.BOLD) + 40;
        if (ui.button("realms.classic", link, "list", right - cw, fy, cw, 28, Ui.Style.GHOST)) {
            classic();
            return;
        }
        float hintW = right - cw - m - 16;
        if (hintW > 160 && !all.isEmpty()) d.textIn(d.ellipsis(Hammer.t("realms.hint"), hintW, 7.5f, Font.MEDIUM), m + 4, fy, 28, 7.5f, Theme.DIM, Font.MEDIUM);

        // ── body ──
        float top = 60;
        float bodyH = ui.h - top - 50;
        if (trouble != null) trouble(ui, trouble, top, bodyH);
        else if (loading) loading(ui, top, bodyH);
        else if (all.isEmpty()) empty(ui, top, bodyH);
        else if (cards(ui, all, at, m, top, ui.w - 2 * m, bodyH)) return;
    }

    private void play(int index) {
        Hammer.platform().clickSound();
        book.play(index);
    }

    private static int columns(float w) {
        return w >= 1150 ? 3 : w >= 560 ? 2 : 1;
    }

    // ───────────── states ─────────────

    private void loading(Ui ui, float y, float h) {
        Draw d = ui.d;
        float cx = ui.w / 2f, cy = y + h / 2f - 24;
        float t = Hammer.animations() ? ui.time : 0;
        float pulse = 0.5f + 0.5f * (float) Math.sin(t * 2.2f);
        float pw = Math.min(380, ui.w - 60), ph = waited < SLOW ? 142 : 176;
        d.shadow(cx - pw / 2f, cy - 50, pw, ph, 22, 0x88000000);
        d.panel(cx - pw / 2f, cy - 50, pw, ph, 16, Draw.alpha(Theme.PANEL, 0.88f), Theme.LINE_STRONG);
        d.glow(cx, cy, 60 + 8 * pulse, Draw.alpha(Theme.accent(), 0.12f + 0.06f * pulse));
        d.ring(cx, cy, 26 + 10 * ((t * 0.6f) % 1f), Draw.alpha(Theme.accent(), 0.35f * (1 - (t * 0.6f) % 1f)));
        d.rrect(cx - 24, cy - 24, 48, 48, 15, Draw.alpha(Theme.accent(), 0.16f));
        d.icon("portal", cx - 12, cy - 12, 24, Theme.accentLight());
        d.textCentered(Hammer.t("realms.loading"), cx, cy + 40, 12, Theme.TEXT, Font.BOLD);
        if (waited < SLOW) {
            d.textCentered(Hammer.t("realms.loading.sub"), cx, cy + 59, 8.5f, Theme.MUTED, Font.MEDIUM);
            return;
        }
        float ly = cy + 59;
        for (String line : d.wrap(Hammer.t("realms.slow"), pw - 40, 8.5f, Font.MEDIUM, 2)) {
            d.textCentered(line, cx, ly, 8.5f, Theme.MUTED, Font.MEDIUM);
            ly += 12;
        }
        float bw = d.textWidth(Hammer.t("realms.open_game"), 9, Font.BOLD) + 50;
        if (ui.button("realms.slow.open", Hammer.t("realms.open_game"), "right", cx - bw / 2f, cy + 88, bw, 28, Ui.Style.SECONDARY)) classic();
    }

    /** The game said no: why, in our words, with a way to ask again and to what the game has to say about it. */
    private void trouble(Ui ui, String what, float y, float h) {
        Draw d = ui.d;
        float in = ui.enter(0.05f, 0.4f);
        float w = Math.min(440, ui.w - 60);
        java.util.List<String> text = d.wrap(Hammer.t("realms.trouble." + what + ".text"), w - 52, 8.5f, Font.MEDIUM, 4);
        float ph = 152 + text.size() * 12;
        float x = ui.w / 2f - w / 2f, py = y + (h - ph) / 2f + 12 * (1 - in), cx = ui.w / 2f;
        d.shadow(x, py, w, ph, 22, 0x88000000);
        Aura.panel(ui, x, py, w, ph, 16, in);
        d.panel(x, py, w, ph, 16, Draw.alpha(Theme.PANEL, 0.9f * in), Theme.LINE_STRONG);
        d.glow(cx, py + 42, 44, Draw.alpha(Theme.WARN, 0.16f * in));
        d.icon("consent".equals(what) ? "users" : "warning", cx - 12, py + 30, 24, Theme.WARN);
        d.textCentered(Hammer.t("realms.trouble." + what), cx, py + 72, 13, Theme.TEXT, Font.BOLD);
        float ly = py + 92;
        for (String line : text) {
            d.textCentered(line, cx, ly, 8.5f, Theme.MUTED, Font.MEDIUM);
            ly += 12;
        }
        String again = Hammer.t("realms.trouble.again"), more = Hammer.t("realms.trouble.more");
        float aw = d.textWidth(again, 9, Font.BOLD) + 46, mw = d.textWidth(more, 9, Font.BOLD) + 46, bx = cx - (aw + mw + 10) / 2f, by = py + ph - 46;
        // (a parent's page is behind the game's screen; asking again changes nothing before that)
        boolean game = "consent".equals(what);
        if (ui.button("realms.again", again, "reset", bx, by, aw, 30, game ? Ui.Style.SECONDARY : Ui.Style.PRIMARY)) {
            Hammer.platform().clickSound();
            waited = 0;
            book.open();
        } else if (ui.button("realms.trouble", more, "right", bx + aw + 10, by, mw, 30, game ? Ui.Style.PRIMARY : Ui.Style.SECONDARY)) {
            Hammer.platform().clickSound();
            book.showTrouble();
        }
    }

    private void empty(Ui ui, float y, float h) {
        Draw d = ui.d;
        float in = ui.enter(0.05f, 0.4f);
        float w = Math.min(420, ui.w - 60), ph = 196;
        float x = ui.w / 2f - w / 2f, py = y + (h - ph) / 2f + 12 * (1 - in);
        d.shadow(x, py, w, ph, 22, 0x88000000);
        Aura.panel(ui, x, py, w, ph, 16, in);
        d.panel(x, py, w, ph, 16, Draw.alpha(Theme.PANEL, 0.9f * in), Theme.LINE_STRONG);
        Aura.edge(ui, x, py, w, ph, 16, in);
        float cx = ui.w / 2f;
        Aura.halo(ui, cx, py + 46, 44, in, true);
        d.icon("portal", cx - 13, py + 33, 26, Theme.accentLight());
        d.textCentered(Hammer.t("realms.empty.title"), cx, py + 84, 13, Theme.TEXT, Font.BOLD);
        float ly = py + 104;
        for (String line : d.wrap(Hammer.t("realms.empty.text"), w - 48, 8.5f, Font.MEDIUM, 2)) {
            d.textCentered(line, cx, ly, 8.5f, Theme.MUTED, Font.MEDIUM);
            ly += 12;
        }
        float bw = Math.min(w - 60, d.textWidth(Hammer.t("realms.open_game"), 9.5f, Font.BOLD) + 56);
        if (ui.button("realms.empty.open", Hammer.t("realms.open_game"), "right", cx - bw / 2f, py + ph - 50, bw, 32, Ui.Style.PRIMARY)) classic();
    }

    // ───────────── the cards ─────────────

    /** True when the screen was left (a Realm is being joined). */
    private boolean cards(Ui ui, List<RealmEntry> all, int at, float x, float y, float w, float h) {
        int cols = columns(w);
        float gap = 12;
        float cardW = (w - (cols - 1) * gap) / cols;
        float cardH = 144;
        int rows = (all.size() + cols - 1) / cols;
        float content = rows * (cardH + gap) + 4;
        // a few Realms stand in the middle of the screen, many scroll
        float offset = content < h ? Math.min((h - content) / 2f, 40) : 0;
        if (reveal) {
            reveal = false;
            float ry = (at / cols) * (cardH + gap);
            ui.reveal(LIST, ry - 8, ry + cardH + 8, h);
        }
        ui.beginScroll(LIST, x - 6, y, w + 12, h, content + offset);
        boolean left = false;
        for (int i = 0; i < all.size() && !left; i++) {
            float cx = x + (i % cols) * (cardW + gap);
            float cy = y + offset + 4 + (i / cols) * (cardH + gap);
            if (!ui.d.visible(cx + 4, cy + 2) && !ui.d.visible(cx + 4, cy + cardH - 2)) continue;
            left = card(ui, all.get(i), i, cx, cy, cardW, cardH);
        }
        ui.endScroll();
        return left;
    }

    private boolean card(Ui ui, RealmEntry e, int index, float x, float y, float w, float h) {
        Draw d = ui.d;
        String id = "realms.card." + e.id();
        float come = ui.enter(0.06f + Math.min(index, 8) * 0.05f, 0.38f);
        y += (1 - come) * 18;
        boolean sel = e.id() == picked;
        boolean hot = ui.hover(x, y, w, h);
        ui.mark(id, x, y, w, h);
        float a = ui.hoverAnim(id, hot || sel);
        float pop = ui.anim(id + ".pop", sel ? 1 : 0, 14);
        int tint = tint(e);
        boolean open = "open".equals(e.state()) && !e.expired();

        d.shadow(x, y + 2, w, h, 14 + 6 * pop, Draw.alpha(sel ? tint : 0xFF000000, (sel ? 0.22f : 0.45f) * come));
        d.panel(x, y, w, h, 14, Draw.alpha(Draw.mix(0xFF18110B, 0xFF261C13, a), 0.94f * come), Draw.alpha(sel ? Theme.accent() : Draw.mix(Theme.LINE, Theme.LINE_STRONG, a), come));
        d.gradient(x + 1, y + 1, w - 2, 34, Draw.alpha(tint, 0.10f * come), Draw.alpha(tint, 0f));
        if (sel && Hammer.animations()) Aura.edge(ui, x, y, w, h, 14, come);

        // the Realm's own tile: its initial on its colour (the game shows the owner's head there)
        float icon = 52, ix = x + 14, iy = y + 14;
        d.glow(ix + icon / 2f, iy + icon / 2f, icon * 0.95f, Draw.alpha(tint, 0.22f * come));
        d.rgradient(ix, iy, icon, icon, 12, Draw.alpha(Draw.mix(tint, 0xFF1A130C, 0.55f), come), Draw.alpha(Draw.mix(tint, 0xFF0E0A06, 0.85f), come));
        d.frame(ix, iy, icon, icon, 12, 0.8f, Draw.alpha(tint, 0.5f * come));
        String letter = ServersScreen.initial(e.name());
        int ink = Draw.alpha(Draw.mix(tint, 0xFFFFFFFF, 0.65f), come);
        if (letter != null) d.textCentered(letter, ix + icon / 2f, iy + icon * 0.22f, icon * 0.5f, ink, Font.BOLD);
        else d.icon("portal", ix + icon * 0.27f, iy + icon * 0.27f, icon * 0.46f, ink);

        // state: a light and the word for it
        String stateKey = e.expired() ? "realms.state.expired" : "new".equals(e.state()) ? "realms.state.new" : open ? "realms.state.open" : "realms.state.closed";
        int stateColour = e.expired() ? Theme.ERR : "new".equals(e.state()) ? Theme.accentLight() : open ? Theme.OK : Theme.DIM;
        String stateText = Hammer.t(stateKey);
        float sw = d.textWidth(stateText, 7.5f, Font.BOLD) + 22;
        float sx = x + w - 14 - sw;
        d.rrect(sx, y + 14, sw, 15, 7.5f, Draw.alpha(stateColour, 0.16f * come));
        float pulse = open && Hammer.animations() ? 0.5f + 0.5f * (float) Math.sin(ui.time * 2.6f + index) : 0.4f;
        if (open) d.glow(sx + 8, y + 21.5f, 5 + 2.5f * pulse, Draw.alpha(Theme.OK, (0.25f + 0.25f * pulse) * come));
        d.circle(sx + 8, y + 21.5f, 2.2f, Draw.alpha(stateColour, come));
        d.text(stateText, sx + 15, y + 17.6f, 7.5f, Draw.alpha(stateColour, come), Font.BOLD);

        // name, owner, description
        float tx = ix + icon + 12;
        float tw = sx - 8 - tx;
        GameText.name(d, e.name().isBlank() ? Hammer.t("realms.unnamed") : e.name(), tx, y + 15, 12.5f, tw);
        d.icon(e.mine() ? "crown" : "user", tx, y + 34.5f, 8, e.mine() ? Theme.WARN : Theme.DIM);
        String owner = e.mine() ? Hammer.t("realms.mine") : Hammer.t("realms.owner", e.owner());
        GameText.line(d, owner, tx + 11, y + 34, 8, x + w - 14 - tx - 11, e.mine() ? Theme.WARN : Theme.MUTED, Font.MEDIUM);
        String about = ServerText.plain(ServerText.fromLegacy(e.description())).replace('\n', ' ').trim();
        if (!about.isEmpty()) GameText.line(d, about, tx, y + 49, 8, x + w - 14 - tx, 0xFFB9A797, Font.MEDIUM);

        // what the game tells about it, as chips
        float cx = x + 14, cy = y + 76.5f;
        float limit = x + w - 14;
        if (!e.mode().isBlank()) cx = chip(d, e.hardcore() ? "skull" : "cube", e.mode(), e.hardcore() ? Theme.ERR : Theme.accentLight(), cx, cy, limit, come);
        if (!e.version().isBlank()) cx = chip(d, e.fits() ? "check" : "warning", e.version(), e.fits() ? Theme.MUTED : Theme.ERR, cx, cy, limit, come);
        if (e.online() >= 0 && open) cx = chip(d, "users", Hammer.t("realms.online", e.online()), e.online() > 0 ? Theme.OK : Theme.MUTED, cx, cy, limit, come);
        if (e.mine() && !e.expired() && e.daysLeft() > 0 && e.daysLeft() <= 14) chip(d, "clock", Hammer.t("realms.days", e.daysLeft()), Theme.WARN, cx, cy, limit, come);

        // the big button: the game's own „Graj” – and its own rule for when it may be pressed
        float bh = 28, by = y + h - 14 - bh;
        boolean join = ui.button(id + ".join", Hammer.t("servers.join"), "right", x + 14, by, w - 28, bh, sel && e.canPlay() ? Ui.Style.HERO : Ui.Style.SECONDARY, e.canPlay());
        if (sel && e.canPlay()) Aura.sheen(ui, x + 14, by, w - 28, bh, 9, 0.5f + index * 0.2f, come);
        if (!e.canPlay() && ui.hover(x + 14, by, w - 28, bh)) {
            ui.tooltip(Hammer.t(e.expired() ? "realms.why.expired" : "new".equals(e.state()) ? "realms.why.new" : !open ? "realms.why.closed" : "realms.why.version"));
        }
        if (join) {
            picked = e.id();
            play(index);
            return true;
        }
        if (hot && ui.click(x, y, w, h)) {
            Hammer.platform().clickSound();
            boolean again = clicked == e.id() && ui.time - clickedAt < 0.45f;
            clicked = e.id();
            clickedAt = ui.time;
            picked = e.id();
            if (again && e.canPlay()) {
                play(index);
                return true;
            }
        }
        return false;
    }

    private static float chip(Draw d, String icon, String text, int colour, float x, float y, float limit, float alpha) {
        boolean own = Font.BOLD.covers(text);
        float tw = own ? d.textWidth(text, 7.5f, Font.BOLD) : d.g.mcTextWidth(text) * GameText.fontPx(d, 7.5f) / d.unit();
        float w = tw + 26;
        if (x + w > limit) return x;
        d.rrect(x, y, w, 16, 8, Draw.alpha(0xFF2A2017, alpha));
        d.frame(x, y, w, 16, 8, 0.6f, Draw.alpha(Theme.LINE_STRONG, alpha));
        d.icon(icon, x + 7, y + 4, 8, Draw.alpha(colour, alpha));
        if (own) d.text(text, x + 19, y + 4.4f, 7.5f, Draw.alpha(colour, alpha), Font.BOLD);
        else GameText.text(d, text, x + 19, y + 4.5f, 7.5f, colour);
        return x + w + 5;
    }

    /** A colour of its own for every Realm, made from its id – the same one every time. */
    private static int tint(RealmEntry e) {
        return Draw.hsv((float) ((e.id() * 0.61803398875) % 1.0), 0.55f, 1f);
    }
}
