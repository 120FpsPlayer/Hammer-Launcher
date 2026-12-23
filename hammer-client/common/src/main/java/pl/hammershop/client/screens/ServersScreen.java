package pl.hammershop.client.screens;

import pl.hammershop.client.Hammer;
import pl.hammershop.client.api.Platform;
import pl.hammershop.client.api.Platform.ServerEntry;
import pl.hammershop.client.api.Platform.ServerState;
import pl.hammershop.client.api.Platform.Span;
import pl.hammershop.client.core.Config;
import pl.hammershop.client.core.ServerMemory;
import pl.hammershop.client.core.ServerText;
import pl.hammershop.client.ui.Aura;
import pl.hammershop.client.ui.Draw;
import pl.hammershop.client.ui.Font;
import pl.hammershop.client.ui.IconTint;
import pl.hammershop.client.ui.Input;
import pl.hammershop.client.ui.Theme;
import pl.hammershop.client.ui.Ui;
import pl.hammershop.client.ui.UiScreen;

import java.util.ArrayList;
import java.util.List;

/**
 * „Wiele graczy” – the Hammer screen for the game's own server list: the servers as cards on the left, the picked one
 * big on the right, add / edit / direct connection as our own forms. Everything is read, asked, saved and joined
 * through {@link Platform.Servers} (the game's own list, pinger and connect screen), so the game's classic screen
 * shows the very same servers; a link at the bottom opens it.
 */
public class ServersScreen extends UiScreen {
    /** The form in front of the list. */
    public enum Dialog {
        NONE, ADD, EDIT, DIRECT, DELETE
    }

    /** One row of the list: a server of the game's list or a game in the local network, with its index there. */
    public record Row(ServerEntry entry, int index, boolean lan) {
    }

    private static final String LIST = "servers.list";
    private static final String F_NAME = "servers.f.name";
    private static final String F_ADDRESS = "servers.f.address";

    private final Platform.Servers book;
    private String search = "";
    /** The picked row: an index in the game's list (or among the local network games), -1 = nothing. */
    private int selected = -1;
    private boolean selectedLan;
    private Dialog dialog = Dialog.NONE;
    private String formName = "";
    private String formAddress = "";
    private int formPacks;
    /** Streamer mode: the address in the form stays covered until the player asks for it. */
    private boolean formShown;
    private String focusNext;
    private boolean dropFocus;
    /** The last click on a row – a second one right after it joins. */
    private int clickedIndex = -1;
    private boolean clickedLan;
    private float clickedAt = -10f;
    /** The picked row has to be scrolled into view (arrow keys). */
    private boolean reveal;
    /** Which servers the list shows: 0 all, 1 the starred ones, 2 games in the local network. */
    private int tab;
    /** When the address was copied (for the short „Skopiowano”). */
    private float copiedAt = -10f;

    public ServersScreen() {
        book = Hammer.platform().servers();
    }

    public ServersScreen(UiScreen parent) {
        this();
        this.parent = parent;
    }

    @Override
    public void opened() {
        book.open();
    }

    @Override
    public void closed() {
        book.close();
    }

    @Override
    public boolean escapeWhileTyping() {
        return dialog != Dialog.NONE; // one Esc closes a form, also while its field has the keyboard
    }

    @Override
    public boolean escape() {
        if (dialog != Dialog.NONE) {
            closeDialog();
            return false;
        }
        return true;
    }

    // ───────────── what tests and the platform side look at ─────────────

    public Dialog dialog() {
        return dialog;
    }

    public int selected() {
        return selected;
    }

    public boolean selectedLan() {
        return selectedLan;
    }

    public void select(int index, boolean lan) {
        selected = index;
        selectedLan = lan;
    }

    /** The rows that fit the search, the game's list first, then the local network. */
    public static List<Row> rows(List<ServerEntry> saved, List<ServerEntry> lan, String search, boolean addressHidden) {
        List<Row> out = new ArrayList<>();
        for (int i = 0; i < saved.size(); i++) if (ServerText.matches(saved.get(i), search, addressHidden)) out.add(new Row(saved.get(i), i, false));
        for (int i = 0; i < lan.size(); i++) if (ServerText.matches(lan.get(i), search, addressHidden)) out.add(new Row(lan.get(i), i, true));
        return out;
    }

    /**
     * The rows of one tab (0 all, 1 starred, 2 local network) in the picked order: 0 as in the game, 1 most players
     * first, 2 lowest ping first, 3 by name. Only the view changes – the game's list keeps its own order.
     */
    public static List<Row> view(List<Row> rows, int tab, int sort) {
        List<Row> out = new ArrayList<>();
        for (Row r : rows) {
            if (tab == 1 && (r.lan() || !ServerMemory.starred(r.entry().address()))) continue;
            if (tab == 2 && !r.lan()) continue;
            out.add(r);
        }
        if (sort != 0) out.sort((a, b) -> {
            if (a.lan() != b.lan()) return a.lan() ? 1 : -1;
            return switch (sort) {
                case 1 -> Integer.compare(playersOf(b.entry()), playersOf(a.entry()));
                case 2 -> Long.compare(pingOf(a.entry()), pingOf(b.entry()));
                default -> ServerText.fold(a.entry().name()).compareTo(ServerText.fold(b.entry().name()));
            };
        });
        return out;
    }

    private static boolean answered(ServerEntry e) {
        return e.state() == ServerState.ONLINE || e.state() == ServerState.INCOMPATIBLE;
    }

    private static int playersOf(ServerEntry e) {
        return answered(e) ? e.online() : -1;
    }

    private static long pingOf(ServerEntry e) {
        return e.state() == ServerState.ONLINE && e.ping() >= 0 ? e.ping() : Long.MAX_VALUE;
    }

    public int tab() {
        return tab;
    }

    /** What is wrong with a form (a lang key), or null when it can be saved. `direct` has no name field. */
    public static String formError(Platform.Servers book, String name, String address, boolean direct) {
        if (!direct && name.isBlank()) return "servers.form.no_name";
        if (address.isBlank()) return "servers.form.no_address";
        return book.validAddress(address.trim()) ? null : "servers.form.bad_address";
    }

    /** „12 serwerów · 348 online” – the players of the servers that answered. */
    public static String countLine(List<ServerEntry> saved) {
        int total = 0;
        boolean any = false;
        boolean waiting = false;
        for (ServerEntry e : saved) {
            if ((e.state() == ServerState.ONLINE || e.state() == ServerState.INCOMPATIBLE) && e.online() >= 0) {
                total += e.online();
                any = true;
            } else if (e.state() == ServerState.WAITING || e.state() == ServerState.PINGING) waiting = true;
        }
        String line = Hammer.t("servers.count." + ServerText.plural(saved.size()), number(saved.size()));
        if (any) return line + "  ·  " + Hammer.t("servers.online", number(total));
        return waiting ? line + "  ·  " + Hammer.t("servers.checking") : line;
    }

    /** 12480 → „12 480”. */
    static String number(int n) {
        String s = Integer.toString(n);
        StringBuilder b = new StringBuilder();
        for (int i = 0; i < s.length(); i++) {
            if (i > 0 && (s.length() - i) % 3 == 0) b.append(' ');
            b.append(s.charAt(i));
        }
        return b.toString();
    }

    private static boolean hidden() {
        return Hammer.streamerServer();
    }

    private static String address(ServerEntry e) {
        return hidden() ? Hammer.t("servers.hidden_address") : e.address();
    }

    // ───────────── the frame ─────────────

    @Override
    public void render(Ui ui) {
        Draw d = ui.d;
        Platform p = Hammer.platform();
        Config cfg = Hammer.config();
        Scene.behind(ui, Scene.Place.SERVERS);
        book.tick();
        if (dropFocus) {
            ui.focus(null);
            dropFocus = false;
        }
        if (focusNext != null) {
            ui.focus(focusNext);
            focusNext = null;
        }

        List<ServerEntry> saved = book.list();
        List<ServerEntry> lan = book.lan();
        if (selected >= (selectedLan ? lan.size() : saved.size())) selected = -1;
        List<Row> rows = view(rows(saved, lan, search, hidden()), tab, cfg.serversSort);
        boolean modal = dialog != Dialog.NONE;
        keyboard(ui, rows, modal);

        // while a form is open nothing behind it takes clicks or the wheel
        boolean pressed = ui.pressed;
        boolean rightPressed = ui.rightPressed;
        float wheel = ui.scroll;
        if (modal) {
            ui.pressed = false;
            ui.rightPressed = false;
            ui.scroll = 0;
        }

        float in = ui.enter(0f, 0.35f);
        float m = Math.max(16, ui.w * 0.022f);

        // ── head: back, title and count, search, refresh, layout ──
        if (ui.iconButton("servers.back", "back", m, 16, 28, Hammer.t("servers.back"))) {
            Hammer.back(this);
            return;
        }
        d.rrect(m + 36, 16, 28, 28, 9, Draw.alpha(Theme.accent(), 0.16f));
        d.icon("users", m + 43.5f, 23.5f, 13, Theme.accent());
        d.text(Hammer.t("servers.title"), m + 74, 14, 15, Theme.TEXT, Font.BOLD);
        d.text(countLine(saved), m + 74, 34, 8, Theme.MUTED, Font.MEDIUM);
        float right = ui.w - m;
        if (ui.iconButton("servers.layout", cfg.serversCompact ? "grid" : "list", right - 28, 16, 28, Hammer.t(cfg.serversCompact ? "servers.layout.cards" : "servers.layout.compact"))) {
            cfg.serversCompact = !cfg.serversCompact;
            cfg.markDirty();
            ui.resetScroll(LIST);
        }
        if (ui.iconButton("servers.refresh", "refresh", right - 62, 16, 28, Hammer.t("servers.refresh"))) book.refresh();
        float searchW = Math.max(150, Math.min(260, ui.w * 0.27f));
        String before = search;
        search = ui.textField("servers.search", search, Hammer.t("servers.search"), "search", right - 70 - searchW, 16, searchW, 28);
        if (!before.equals(search)) ui.resetScroll(LIST);

        // ── body: the list and the picked server ──
        float top = 58 + (1 - in) * 10;
        float bodyH = ui.h - 58 - 56;
        float listW = (ui.w - 2 * m - 12) * 0.57f;
        float dx = m + listW + 12;
        float dw = ui.w - m - dx;
        float fromLeft = (1 - in) * -26;
        float tabsH = 34;
        d.panel(m + fromLeft, top, listW, bodyH, 12, 0xD9130D08, Theme.LINE);
        tabs(ui, saved, lan, m + fromLeft, top, listW, tabsH);
        list(ui, rows, saved, lan, m + fromLeft, top + tabsH, listW, bodyH - tabsH, modal);

        dx += (1 - ui.enter(0.08f, 0.4f)) * 30;
        d.shadow(dx, top, dw, bodyH, 20, 0x88000000);
        Aura.panel(ui, dx, top, dw, bodyH, 14, in);
        d.panel(dx, top, dw, bodyH, 14, Theme.PANEL, Theme.LINE_STRONG);
        Aura.edge(ui, dx, top, dw, bodyH, 14, in);
        ServerEntry picked = selected < 0 ? null : selectedLan ? lan.get(selected) : saved.get(selected);
        if (picked == null) nothingPicked(ui, dx, top, dw, bodyH, saved.isEmpty() && lan.isEmpty());
        else if (details(ui, picked, saved.size(), dx, top, dw, bodyH)) return;

        // ── foot: add, direct connection, the game's own list ──
        float fy = ui.h - 44;
        if (ui.button("servers.add", Hammer.t("servers.add"), "plus", m, fy, 150, 30, Ui.Style.PRIMARY)) openAdd();
        if (ui.button("servers.direct", Hammer.t("servers.direct"), "link", m + 158, fy, 200, 30, Ui.Style.SECONDARY)) openDirect();
        String classic = Hammer.t("servers.classic");
        float cw = d.textWidth(classic, 8.5f, Font.BOLD) + 40;
        if (ui.button("servers.classic", classic, "list", right - cw, fy + 3, cw, 24, Ui.Style.GHOST)) {
            p.showVanilla(Platform.Vanilla.MULTIPLAYER, parent); // the game's own screen – always one click away
            return;
        }
        float used = m + 366;
        if (p.supports(Platform.Feature.REALMS)) {
            // Realms live on another screen of the game – one click from the server list, as on the game's title screen
            String realms = Hammer.t("servers.realms");
            float rw = d.textWidth(realms, 9.5f, Font.BOLD) + 44;
            String blocked = p.realmsBlocked();
            if (ui.button("servers.realms", realms, "portal", used, fy, rw, 30, Ui.Style.SECONDARY, blocked == null)) {
                Hammer.openRealms(this);
                return;
            }
            if (ui.hover(used, fy, rw, 30)) ui.tooltip(blocked != null ? blocked : Hammer.t("servers.realms.tip"));
            used += rw + 8;
        }
        float hintW = right - cw - used - 16;
        if (hintW > 120) d.textIn(d.ellipsis(Hammer.t("servers.hint"), hintW, 7.5f, Font.MEDIUM), used + 4, fy, 30, 7.5f, Theme.DIM, Font.MEDIUM);

        if (modal) {
            ui.pressed = pressed;
            ui.rightPressed = rightPressed;
            ui.scroll = wheel;
            dialog(ui, saved);
        }
    }

    private void keyboard(Ui ui, List<Row> rows, boolean modal) {
        if (modal || state.typing()) return;
        if (ui.keyPressed(Input.KEY_F5)) book.refresh();
        int at = -1;
        for (int i = 0; i < rows.size(); i++) if (rows.get(i).index() == selected && rows.get(i).lan() == selectedLan) at = i;
        int step = ui.keyCount(Input.KEY_DOWN) - ui.keyCount(Input.KEY_UP);
        if (step != 0 && !rows.isEmpty()) {
            at = at < 0 ? (step > 0 ? 0 : rows.size() - 1) : Math.max(0, Math.min(rows.size() - 1, at + step));
            select(rows.get(at).index(), rows.get(at).lan());
            reveal = true;
        }
        if (at < 0 || selected < 0) return;
        if (ui.keyPressed(Input.KEY_ENTER)) join(rows.get(at));
        else if (ui.keyPressed(Input.KEY_DELETE) && !selectedLan) openDelete();
    }

    private void join(Row row) {
        Hammer.platform().clickSound();
        if (row.lan()) book.joinLan(row.index());
        else {
            ServerMemory.joined(row.entry().address(), System.currentTimeMillis()); // only on this computer, for „Grałeś … temu”
            book.join(row.index());
        }
    }

    // ───────────── the list ─────────────

    /** „Wszystkie · Ulubione · LAN” with their counts, and how the list is ordered. */
    private void tabs(Ui ui, List<ServerEntry> saved, List<ServerEntry> lan, float x, float y, float w, float h) {
        Draw d = ui.d;
        Config cfg = Hammer.config();
        int stars = 0;
        for (ServerEntry e : saved) if (ServerMemory.starred(e.address())) stars++;
        String[] icons = {"globe", "star", "wifi"};
        int[] counts = {saved.size() + lan.size(), stars, lan.size()};
        float tx = x + 8;
        for (int i = 0; i < 3; i++) {
            String label = Hammer.t("servers.tab." + i);
            float lw = d.textWidth(label, 8.5f, Font.BOLD);
            String n = Integer.toString(counts[i]);
            float nw = Math.max(13, d.textWidth(n, 7, Font.BOLD) + 8);
            float tw = 24 + lw + 6 + nw + 8;
            String id = "servers.tab." + i;
            ui.mark(id, tx, y + 5, tw, 24);
            boolean on = tab == i;
            boolean hot = ui.hover(tx, y + 5, tw, 24);
            float a = ui.anim(id, on ? 1 : hot ? 0.45f : 0, 12);
            d.rrect(tx, y + 5, tw, 24, 8, Draw.alpha(Theme.accent(), 0.17f * a));
            if (on) {
                d.rrect(tx + 10, y + 28, tw - 20, 2, 1, Theme.accent());
                d.glow(tx + tw / 2f, y + 29, 16, Draw.alpha(Theme.accent(), 0.22f));
            }
            d.icon(icons[i], tx + 8, y + 12, 10, Draw.mix(Theme.DIM, Theme.accentLight(), a));
            d.text(label, tx + 23, y + 12.5f, 8.5f, Draw.mix(Theme.MUTED, Theme.TEXT, a), Font.BOLD);
            d.rrect(tx + 23 + lw + 6, y + 11, nw, 12, 6, on ? Theme.accent() : 0x2EFFFFFF);
            d.textCentered(n, tx + 23 + lw + 6 + nw / 2f, y + 13.6f, 7, on ? Theme.INK : Theme.MUTED, Font.BOLD);
            if (ui.click(tx, y + 5, tw, 24) && !on) {
                tab = i;
                ui.resetScroll(LIST);
                Hammer.platform().clickSound();
            }
            tx += tw + 4;
        }
        // the order of the view – the game's own list stays as it is
        String[] sorts = {Hammer.t("servers.sort.0"), Hammer.t("servers.sort.1"), Hammer.t("servers.sort.2"), Hammer.t("servers.sort.3")};
        int sort = Math.max(0, Math.min(3, cfg.serversSort));
        float room = x + w - 8 - tx - 4;
        int picked = sort;
        if (room >= 110) picked = ui.choice("servers.sort", sorts, sort, x + w - 8 - Math.min(150, room), y + 5, Math.min(150, room), 24);
        else if (ui.iconButton("servers.sort", "sliders", x + w - 8 - 24, y + 5, 24, Hammer.t("servers.sort.tip", sorts[sort]))) picked = (sort + 1) % 4;
        if (picked != cfg.serversSort) {
            cfg.serversSort = picked;
            cfg.markDirty();
            ui.resetScroll(LIST);
        }
        d.fill(x + 10, y + h - 1.5f, w - 20, 1, Theme.LINE);
    }

    private void list(Ui ui, List<Row> rows, List<ServerEntry> saved, List<ServerEntry> lan, float x, float y, float w, float h, boolean modal) {
        Draw d = ui.d;
        if (saved.isEmpty() && lan.isEmpty()) {
            float cy = y + h / 2f;
            d.glow(x + w / 2f, cy - 42, 44, Draw.alpha(Theme.accent(), 0.10f));
            d.icon("server", x + w / 2f - 15, cy - 58, 30, Draw.alpha(Theme.accent(), 0.85f));
            d.textCentered(Hammer.t("servers.empty.title"), x + w / 2f, cy - 16, 12, Theme.TEXT, Font.BOLD);
            d.textCentered(Hammer.t("servers.empty.sub"), x + w / 2f, cy + 3, 8.5f, Theme.MUTED, Font.MEDIUM);
            float bw = Math.min(150, (w - 44) / 2f);
            if (ui.button("servers.empty.add", Hammer.t("servers.add"), "plus", x + w / 2f - bw - 4, cy + 26, bw, 28, Ui.Style.PRIMARY)) openAdd();
            if (ui.button("servers.empty.direct", Hammer.t("servers.direct.short"), "link", x + w / 2f + 4, cy + 26, bw, 28, Ui.Style.SECONDARY)) openDirect();
            return;
        }
        if (rows.isEmpty()) {
            boolean searching = !search.isBlank();
            String icon = searching ? "search" : tab == 1 ? "star" : "wifi";
            String title = searching ? Hammer.t("servers.nothing", search.trim()) : Hammer.t(tab == 1 ? "servers.stars.none" : "servers.lan.none");
            d.glow(x + w / 2f, y + h / 2f - 22, 40, Draw.alpha(Theme.accent(), 0.09f));
            d.icon(icon, x + w / 2f - 12, y + h / 2f - 34, 24, searching ? Theme.DIM : Draw.alpha(Theme.accent(), 0.8f));
            d.textCentered(d.ellipsis(title, w - 40, 10, Font.BOLD), x + w / 2f, y + h / 2f, 10, Theme.MUTED, Font.BOLD);
            if (!searching) {
                float ly = y + h / 2f + 17;
                for (String line : d.wrap(Hammer.t(tab == 1 ? "servers.stars.none.sub" : "servers.lan.none.sub"), w - 60, 8, Font.MEDIUM, 2)) {
                    d.textCentered(line, x + w / 2f, ly, 8, Theme.DIM, Font.MEDIUM);
                    ly += 11;
                }
            }
            return;
        }
        boolean compact = Hammer.config().serversCompact;
        float cardH = compact ? 34 : 60;
        float gap = compact ? 4 : 6;
        float headH = 24;
        // where every row goes (the local network games get a heading of their own)
        float[] ys = new float[rows.size()];
        float cy = 8;
        float lanHead = -1;
        for (int i = 0; i < rows.size(); i++) {
            if (rows.get(i).lan() && lanHead < 0) {
                lanHead = cy;
                cy += headH;
            }
            ys[i] = cy;
            cy += cardH + gap;
        }
        float content = cy + 2;
        if (reveal) {
            reveal = false;
            for (int i = 0; i < rows.size(); i++) {
                if (rows.get(i).index() == selected && rows.get(i).lan() == selectedLan) ui.reveal(LIST, ys[i] - 8, ys[i] + cardH + 8, h);
            }
        }
        ui.beginScroll(LIST, x, y, w, h, content);
        if (lanHead >= 0) {
            float hy = y + lanHead;
            d.icon("wifi", x + 14, hy + 7, 9, Theme.accentLight());
            float end = d.text(Hammer.t("servers.lan").toUpperCase(java.util.Locale.ROOT), x + 28, hy + 7, 7.5f, Theme.accentLight(), Font.BOLD);
            d.fill(end + 8, hy + 11.5f, x + w - 14 - end - 8, 1, Theme.LINE);
        }
        for (int i = 0; i < rows.size(); i++) {
            Row row = rows.get(i);
            float ry = y + ys[i];
            boolean onScreen = d.visible(x + 12, ry + 1) || d.visible(x + 12, ry + cardH - 1);
            // the game's screen asks the servers it shows – so do we
            if (onScreen && !row.lan() && row.entry().state() == ServerState.WAITING) book.ping(row.index());
            if (!onScreen) continue;
            card(ui, row, i, x + 8, ry, w - 16, cardH, compact, modal);
        }
        ui.endScroll();
    }

    private void card(Ui ui, Row row, int order, float x, float y, float w, float h, boolean compact, boolean modal) {
        Draw d = ui.d;
        ServerEntry e = row.entry();
        boolean sel = row.index() == selected && row.lan() == selectedLan;
        String id = "servers.card." + (row.lan() ? "lan" : "s") + row.index();
        // the rows come in one after another
        float come = ui.enter(0.05f + Math.min(order, 12) * 0.03f, 0.32f);
        x += (1 - come) * 22;
        boolean hot = !modal && ui.hover(x, y, w, h);
        ui.mark(id, x, y, w, h);
        float a = ui.hoverAnim(id, hot || sel);
        float pop = ui.anim(id + ".pop", sel ? 1 : 0, 14);
        int tint = tintOf(e);
        // the picked row steps forward: a little wider, a glow of its icon's colour, a light running round its edge
        float gx = x - 2 * pop, gw = w + 4 * pop;
        if (pop > 0.01f) d.shadow(gx, y + 1, gw, h, 9 + 5 * pop, Draw.alpha(tint, 0.26f * pop * come));
        d.panel(gx, y, gw, h, 9, Draw.alpha(Draw.mix(0xFF18110B, 0xFF2A2017, a * (sel ? 1f : 0.7f)), come), sel ? Draw.alpha(Theme.accent(), come) : Draw.alpha(Draw.mix(Theme.LINE, Theme.LINE_STRONG, a), come));
        if (sel) {
            d.rrect(gx, y + 9, 2.5f, h - 18, 1.2f, Theme.accent());
            if (Hammer.animations()) Aura.edge(ui, gx, y, gw, h, 9, come);
        }
        boolean asking = !row.lan() && (e.state() == ServerState.WAITING || e.state() == ServerState.PINGING);
        if (asking && Hammer.animations()) {
            // being asked: a soft light sweeps across the row
            float band = Math.min(90, gw * 0.3f);
            float t = (ui.time * 0.8f + order * 0.17f) % 1.5f;
            float sx = gx + 2 + Math.min(1, t) * (gw - 4 - 2 * band);
            float fade = (float) Math.sin(Math.min(1, t) * Math.PI);
            d.fade(sx, y + 1, band, h - 2, Draw.alpha(0xFFFFFFFF, 0.07f * fade), true);
            d.fade(sx + band, y + 1, band, h - 2, Draw.alpha(0xFFFFFFFF, 0.07f * fade), false);
        }

        float icon = compact ? 22 : 44;
        float ix = x + (compact ? 8 : 8);
        float iy = y + (h - icon) / 2f;
        icon(ui, e, ix, iy, icon, come, !compact);

        // right side: the star, then players, ping bars, version badge
        float rx = x + w - 12;
        if (!row.lan()) {
            boolean star = ServerMemory.starred(e.address());
            float sx = rx - 11, sy = y + (h - 11) / 2f;
            String sid = id + ".star";
            ui.mark(sid, sx - 3, sy - 3, 17, 17);
            boolean over = !modal && ui.hover(sx - 3, sy - 3, 17, 17);
            float sa = ui.hoverAnim(sid, over);
            if (star) d.glow(sx + 5.5f, sy + 5.5f, 9, Draw.alpha(Theme.WARN, 0.32f * come));
            d.icon("star", sx - sa, sy - sa, 11 + 2 * sa, star ? Draw.alpha(Theme.WARN, come) : Draw.alpha(Draw.mix(0xFF4A3B2E, Theme.MUTED, sa), come));
            if (over) ui.tooltip(Hammer.t(star ? "servers.star.off" : "servers.star.on"));
            if (over && ui.click(sx - 3, sy - 3, 17, 17)) {
                ServerMemory.toggleStar(e.address());
                Hammer.platform().clickSound();
            }
            rx -= 19;
        }
        float statusW = status(ui, e, id, rx, y, h, compact);
        float tx = ix + icon + (compact ? 9 : 11);
        float textW = rx - statusW - 10 - tx;
        float nx = tx;
        if (e.state() == ServerState.ONLINE && !row.lan()) {
            // it answered: a small green light that breathes
            float pulse = Hammer.animations() ? 0.5f + 0.5f * (float) Math.sin(ui.time * 2.6f + order) : 0.5f;
            float cy = y + (compact ? 10.5f : 13);
            d.glow(tx + 3, cy, 5 + 2.5f * pulse, Draw.alpha(Theme.OK, (0.25f + 0.25f * pulse) * come));
            d.circle(tx + 3, cy, 2.1f, Draw.alpha(Theme.OK, come));
            nx += 10;
        }
        GameText.name(d, e.name(), nx, y + (compact ? 5.5f : 7), compact ? 9 : 10.5f, textW - (nx - tx));
        if (compact) {
            if (row.lan()) GameText.text(d, GameText.cut(d, address(e), textW, 8), tx, y + 19, 8, GameText.MOTD);
            else motd(d, e.motd(), tx, y + 19, textW, 1, come);
        } else if (row.lan()) {
            GameText.text(d, address(e), tx, y + 24, 8, GameText.MOTD);
            d.text(Hammer.t("servers.lan.game"), tx, y + 41, 7.5f, Theme.DIM, Font.MEDIUM);
        } else {
            motd(d, e.motd(), tx, y + 24, textW, 2, come);
            long played = ServerMemory.played(e.address());
            if (played > 0 && ServerText.lines(e.motd(), 100000, 2, String::length).size() < 2) {
                d.text(Hammer.t("servers.played", WorldsScreen.ago(played, System.currentTimeMillis())), tx, y + 43, 7, Draw.alpha(Theme.DIM, come), Font.MEDIUM);
            }
        }

        if (hot && ui.click(x, y, w, h)) {
            Hammer.platform().clickSound();
            boolean again = clickedIndex == row.index() && clickedLan == row.lan() && ui.time - clickedAt < 0.45f;
            clickedIndex = row.index();
            clickedLan = row.lan();
            clickedAt = ui.time;
            select(row.index(), row.lan());
            if (again) join(row);
        }
    }

    /**
     * A server's description in our own typeface, in the server's colours and weights. Words drawn with runs of
     * spaces or box characters (ASCII art) only line up in the game's own font – those, and letters our typeface
     * does not have, stay in the game's font.
     */
    private static void motd(Draw d, List<Span> motd, float x, float y, float w, int maxLines, float alpha) {
        if (ownTypeface(motd)) {
            float size = 8.3f;
            List<List<Span>> lines = ServerText.lines(motd, Math.round(w * 32), maxLines, s -> Math.round(ownWidth(d, s, size) * 32));
            for (int i = 0; i < lines.size(); i++) SpanText.line(d, lines.get(i), x, y + i * 11.5f, size, w, GameText.MOTD, alpha);
            return;
        }
        GameText.spans(d, ServerText.lines(motd, GameText.widthPx(d, w, 8), maxLines, s -> d.g.mcTextWidth(s)), x, y, 8, GameText.lineStep(d, 8));
    }

    /** The width of a styled piece ({@link ServerText#styled}) in our typeface. */
    private static float ownWidth(Draw d, String styled, float size) {
        boolean bold = styled.contains("§l");
        StringBuilder plain = new StringBuilder();
        for (int i = 0; i < styled.length(); i++) {
            if (styled.charAt(i) == '§' && i + 1 < styled.length()) i++;
            else plain.append(styled.charAt(i));
        }
        Font font = bold ? Font.BOLD : Font.MEDIUM;
        String text = plain.toString();
        if (!font.covers(text)) return d.g.mcTextWidth(text) * GameText.fontPx(d, size * 0.86f) / d.unit(); // as SpanText draws it
        return d.textWidth(text, size, font);
    }

    public static boolean ownTypeface(List<Span> motd) {
        int all = 0, missing = 0;
        for (Span s : motd) {
            String text = s.text();
            if ((s.style() & Span.MAGIC) != 0 || text.contains("   ")) return false;
            for (int i = 0; i < text.length(); i++) {
                char c = text.charAt(i);
                if (c >= 0x2500 && c <= 0x259F) return false; // lines and blocks to draw with
                if (c == '\n') missing--;
            }
            all += text.length();
            missing += Font.MEDIUM.missing(text);
        }
        // a sign or two our typeface lacks (●, ❤) is drawn in the game's font inside the line; a description in
        // another script stays in the game's font as a whole
        return missing * 4 <= all;
    }

    /** Players, ping bars and (when the versions differ) the server's version, right-aligned; returns the width it took. */
    private float status(Ui ui, ServerEntry e, String id, float right, float y, float h, boolean compact) {
        Draw d = ui.d;
        if (e.lan()) {
            d.icon("wifi", right - 12, y + (h - 12) / 2f, 12, Theme.accentLight());
            return 14;
        }
        float by = compact ? y + (h - 10) / 2f : y + 9;
        bars(ui, e, right - 18, by, 18, 10);
        float used = 18;
        String players = e.online() >= 0 && (e.state() == ServerState.ONLINE || e.state() == ServerState.INCOMPATIBLE) ? number(e.online()) + " / " + number(e.max()) : null;
        if (players != null) {
            float pw = d.textWidth(players, 8.5f, Font.BOLD);
            d.text(players, right - 24 - pw, by - 1, 8.5f, Theme.TEXT, Font.BOLD);
            used = 24 + pw;
        }
        if (compact) return used;
        if (players != null && e.max() > 0) {
            // how full it is: a slim bar that fills up
            float bw = Math.max(46, used);
            float fill = ui.anim(id + ".full", Math.max(0.02f, Math.min(1f, e.online() / (float) e.max())), 3.5f);
            d.rrect(right - bw, y + 41, bw, 3, 1.5f, 0x26FFFFFF);
            d.rrect(right - bw, y + 41, bw * fill, 3, 1.5f, fill > 0.92f ? Theme.WARN : Theme.accent());
            used = Math.max(used, bw);
        }
        String under = switch (e.state()) {
            case ONLINE -> Hammer.t("servers.ms", e.ping());
            case OFFLINE -> Hammer.t("servers.state.offline");
            case INCOMPATIBLE -> null;
            default -> Hammer.t("servers.state.pinging");
        };
        if (under != null) {
            float uw = d.textWidth(under, 7.5f, Font.MEDIUM);
            d.text(under, right - uw, y + 25, 7.5f, e.state() == ServerState.OFFLINE ? Theme.ERR : Theme.DIM, Font.MEDIUM);
            used = Math.max(used, uw);
        } else {
            // the server runs another game version: its own label on a red pill
            String label = d.ellipsis(e.version().isEmpty() ? Hammer.t("servers.state.incompatible") : e.version(), 110, 7.5f, Font.BOLD);
            float bw = d.textWidth(label, 7.5f, Font.BOLD) + 12;
            d.rrect(right - bw, y + 24, bw, 14, 7, 0x40FF5A5A);
            d.textIn(label, right - bw + 6, y + 24, 14, 7.5f, 0xFFFFB4B4, Font.BOLD);
            if (ui.hover(right - bw, y + 24, bw, 14)) ui.tooltip(Hammer.t("servers.state.incompatible"));
            used = Math.max(used, bw);
        }
        return used;
    }

    /** Five bars for the ping (green → red), a sweep while the server is being asked, a cross when it does not answer. */
    private static void bars(Ui ui, ServerEntry e, float x, float y, float w, float h) {
        Draw d = ui.d;
        float bw = (w - 4) / 5f;
        boolean asking = e.state() == ServerState.WAITING || e.state() == ServerState.PINGING;
        int lit = e.state() == ServerState.ONLINE || e.state() == ServerState.INCOMPATIBLE ? ServerText.bars(e.ping()) : 0;
        int colour = lit >= 4 ? Theme.OK : lit == 3 ? Theme.WARN : lit == 2 ? 0xFFFF9F43 : Theme.ERR;
        int sweep = asking ? (int) (ui.time * 7) % 8 : -1;
        if (sweep > 4) sweep = 8 - sweep;
        for (int i = 0; i < 5; i++) {
            float bh = h * (0.36f + 0.16f * i);
            int c = asking ? (i == sweep ? Theme.accentLight() : 0xFF3A2E24) : i < lit ? colour : 0xFF3A2E24;
            if (e.state() == ServerState.OFFLINE) c = 0xFF4A2020;
            d.rrect(x + i * (bw + 1), y + h - bh, bw, bh, 0.8f, c);
        }
        if (e.state() == ServerState.OFFLINE) d.icon("close", x + w - 8, y - 1, 8, Theme.ERR);
        if (ui.hover(x - 2, y - 2, w + 4, h + 4)) {
            ui.tooltip(switch (e.state()) {
                case ONLINE -> Hammer.t("servers.ms", e.ping());
                case INCOMPATIBLE -> Hammer.t("servers.state.incompatible");
                case OFFLINE -> Hammer.t("servers.state.offline");
                default -> Hammer.t("servers.state.pinging");
            });
        }
    }

    /** The server's own icon, or our placeholder while it has none. */
    /** The server's own icon with a glow in its colours; without one, a clean tile with the server's initial. */
    private static void icon(Ui ui, ServerEntry e, float x, float y, float size, float alpha, boolean glow) {
        Draw d = ui.d;
        float r = size * 0.18f;
        int tint = tintOf(e);
        if (glow) d.glow(x + size / 2f, y + size / 2f, size * 0.95f, Draw.alpha(tint, 0.20f * alpha));
        if (e.icon() != null) {
            d.rrect(x - 1.2f, y - 1.2f, size + 2.4f, size + 2.4f, 2.4f, Draw.alpha(Draw.mix(tint, 0xFF000000, 0.30f), 0.9f * alpha));
            d.image(e.icon(), 64, 64, x, y, size, size, Draw.alpha(0xFFFFFFFF, alpha));
            d.gradient(x, y, size, size * 0.4f, Draw.alpha(0xFFFFFFFF, 0.09f * alpha), 0x00FFFFFF);
            return;
        }
        d.rgradient(x, y, size, size, r, Draw.alpha(Draw.mix(tint, 0xFF1A130C, 0.60f), alpha), Draw.alpha(Draw.mix(tint, 0xFF0E0A06, 0.86f), alpha));
        d.frame(x, y, size, size, r, 0.7f, Draw.alpha(tint, 0.45f * alpha));
        String letter = initial(e.name());
        int ink = Draw.alpha(Draw.mix(tint, 0xFFFFFFFF, 0.6f), alpha);
        if (e.lan()) d.icon("wifi", x + size * 0.27f, y + size * 0.27f, size * 0.46f, ink);
        else if (letter != null) d.textCentered(letter, x + size / 2f, y + size * 0.22f, size * 0.5f, ink, Font.BOLD);
        else d.icon("server", x + size * 0.27f, y + size * 0.27f, size * 0.46f, ink);
    }

    /** The first letter or digit of a server's name that our typeface has, in capitals – or null. */
    public static String initial(String name) {
        for (int i = 0; i < name.length(); i++) {
            char c = name.charAt(i);
            if (!Character.isLetterOrDigit(c)) continue;
            String letter = String.valueOf(c).toUpperCase(java.util.Locale.ROOT);
            return Font.BOLD.covers(letter) ? letter : null;
        }
        return null;
    }

    /** The colour of a server: of its icon, or – without one – a colour of its own made from its name. */
    private static int tintOf(ServerEntry e) {
        if (e.icon() != null) return IconTint.of(e.icon(), Theme.accent());
        if (e.lan()) return Theme.accentLight();
        return Draw.hsv(((e.name().hashCode() & 0x7FFFFFFF) % 360) / 360f, 0.55f, 1f);
    }

    // ───────────── the picked server ─────────────

    private void nothingPicked(Ui ui, float x, float y, float w, float h, boolean noServers) {
        Draw d = ui.d;
        float cx = x + w / 2f;
        float cy = y + h / 2f - 20;
        float pulse = Hammer.animations() ? 0.5f + 0.5f * (float) Math.sin(ui.time * 1.3f) : 0.5f;
        d.glow(cx, cy - 6, 58 + 6 * pulse, Draw.alpha(Theme.accent(), 0.10f + 0.05f * pulse));
        d.ring(cx, cy - 6, 34 + 4 * pulse, Draw.alpha(Theme.accent(), 0.25f - 0.15f * pulse));
        d.rrect(cx - 26, cy - 32, 52, 52, 16, Draw.alpha(Theme.accent(), 0.14f));
        d.icon("globe", cx - 13, cy - 19, 26, Theme.accent());
        d.textCentered(Hammer.t(noServers ? "servers.side.title" : "servers.pick.title"), cx, cy + 34, 12.5f, Theme.TEXT, Font.BOLD);
        float ly = cy + 54;
        for (String line : d.wrap(Hammer.t(noServers ? "servers.side.sub" : "servers.pick.sub"), w - 56, 8.5f, Font.MEDIUM, 3)) {
            d.textCentered(line, cx, ly, 8.5f, Theme.MUTED, Font.MEDIUM);
            ly += 12;
        }
    }

    /** The picked server big; true when the screen was left (joined) and nothing more should be drawn. */
    private boolean details(Ui ui, ServerEntry e, int savedCount, float x, float y, float w, float h) {
        Draw d = ui.d;
        float px = x + 16;
        float pw = w - 32;
        int tint = tintOf(e);
        boolean lanGame = e.lan();
        boolean answered = answered(e);

        // the head: the server's own icon large and soft behind its name, melting into the panel
        float heroH = 70;
        if (e.icon() != null) {
            float hx = x + 6, hy = y + 6, hw = w - 12;
            d.clip(hx, hy, hw, heroH);
            float drift = Hammer.animations() ? (float) Math.sin(ui.time * 0.35f) * 4 : 0;
            for (int k = 0; k < 4; k++) {
                float ox = (k % 2 == 0 ? -6f : 6f) + drift, oy = k < 2 ? -6f : 6f;
                d.image(e.icon(), 64, 64, hx + ox - 12, hy + heroH / 2f - hw / 2f + oy, hw + 24, hw + 24, 0x2AFFFFFF);
            }
            d.unclip();
            int panel = 0xFF161009;
            d.fill(hx, hy, hw, heroH, Draw.alpha(panel, 0.42f));
            d.gradient(hx, hy + heroH * 0.25f, hw, heroH * 0.75f + 1, Draw.alpha(panel, 0f), panel);
            d.fade(hx, hy, 30, heroH, panel, false);
            d.fade(hx + hw - 30, hy, 30, heroH, panel, true);
        }
        d.glow(px + 24, y + 40, 78, Draw.alpha(tint, 0.13f));
        Aura.halo(ui, px + 24, y + 40, 50, 1f, false);
        icon(ui, e, px, y + 16, 48, 1f, true);

        // a star of our own (kept on this computer, by the address)
        float nameW = pw - 60;
        if (!lanGame) {
            boolean star = ServerMemory.starred(e.address());
            if (star) d.glow(px + pw - 11, y + 27, 13, Draw.alpha(Theme.WARN, 0.25f));
            if (ui.iconButton("servers.star", "star", px + pw - 22, y + 16, 22, Hammer.t(star ? "servers.star.off" : "servers.star.on"))) ServerMemory.toggleStar(e.address());
            if (star) d.icon("star", px + pw - 16.5f, y + 21.5f, 11, Theme.WARN);
            nameW -= 28;
        }
        GameText.name(d, e.name(), px + 60, y + 18, 13.5f, nameW);
        boolean hide = hidden();
        d.icon(hide ? "hidden" : lanGame ? "wifi" : "link", px + 60, y + 39, 8, hide ? Theme.WARN : Theme.DIM);
        if (hide) {
            d.text(Hammer.t("servers.hidden_address"), px + 72, y + 38, 8, Theme.WARN, Font.MEDIUM);
            if (ui.hover(px + 58, y + 36, pw - 60, 12)) ui.tooltip(Hammer.t("servers.hidden_address.tip"));
        } else {
            float cx;
            if (Font.MEDIUM.covers(e.address())) {
                String shown = d.ellipsis(e.address(), pw - 74 - 22, 8.5f, Font.MEDIUM);
                cx = d.text(shown, px + 72, y + 37.5f, 8.5f, 0xFFC9B8A8, Font.MEDIUM) + 5;
            } else {
                String shown = GameText.cut(d, e.address(), pw - 74 - 22, 8);
                cx = px + 72 + GameText.text(d, shown, px + 72, y + 38.5f, 8, 0xFFB9A797) + 5;
            }
            // the address to the clipboard, as Ctrl+C in the game's own form would give it
            boolean copied = ui.time - copiedAt < 1.6f;
            if (ui.iconButton("servers.copy", copied ? "check" : "copy", Math.min(cx, px + pw - 16), y + 34.5f, 16, Hammer.t(copied ? "servers.copied" : "servers.copy"))) {
                Hammer.platform().setClipboard(e.address());
                copiedAt = ui.time;
            }
        }
        // does it fit our game – said exactly as the game itself judges the answer
        float bx = px + 60;
        if (!lanGame && answered) {
            boolean fits = e.state() == ServerState.ONLINE;
            String label = Hammer.t(fits ? "servers.fits" : "servers.fits.not");
            float bw = d.textWidth(label, 7, Font.BOLD) + 22;
            d.rrect(bx, y + 52, bw, 13, 6.5f, fits ? 0x2E5EE08D : 0x40FF5A5A);
            d.icon(fits ? "check" : "warning", bx + 5, y + 54.5f, 8, fits ? Theme.OK : 0xFFFFB4B4);
            d.text(label, bx + 16, y + 55, 7, fits ? Theme.OK : 0xFFFFB4B4, Font.BOLD);
            if (!fits && ui.hover(bx, y + 52, bw, 13)) ui.tooltip(Hammer.t("servers.state.incompatible"));
            bx += bw + 7;
        }
        long played = lanGame ? 0 : ServerMemory.played(e.address());
        if (played > 0) {
            String line = d.ellipsis(Hammer.t("servers.played", WorldsScreen.ago(played, System.currentTimeMillis())), px + pw - bx - 12, 7.5f, Font.MEDIUM);
            d.icon("clock", bx, y + 54.5f, 8, Theme.DIM);
            d.text(line, bx + 11, y + 54.5f, 7.5f, Theme.MUTED, Font.MEDIUM);
        }

        // description
        float my = y + 78;
        float mh = 2 * 11.5f + 13;
        d.panel(px, my, pw, mh, 8, Draw.alpha(Theme.FIELD, 0.82f), Theme.LINE);
        d.rrect(px, my + 7, 2, mh - 14, 1, Draw.alpha(tint, 0.8f));
        if (e.motd().isEmpty() && !lanGame && (e.state() == ServerState.WAITING || e.state() == ServerState.PINGING)) d.textIn(Hammer.t("servers.state.pinging"), px + 10, my, mh, 8, Theme.DIM, Font.MEDIUM);
        else motd(d, lanGame ? List.of(new Span(Hammer.t("servers.lan.game"), -1, 0)) : e.motd(), px + 10, my + 7, pw - 20, 2, 1f);

        // players, ping, version
        float ty = my + mh + 8;
        float tw = (pw - 12) / 3f;
        tile(ui, "users", Hammer.t("servers.players"), answered && e.online() >= 0 ? number(e.online()) + " / " + number(e.max()) : "–", Theme.TEXT, px, ty, tw);
        if (answered && e.online() >= 0 && e.max() > 0) {
            float fill = ui.anim("servers.side.full." + selected + selectedLan, Math.max(0.02f, Math.min(1f, e.online() / (float) e.max())), 3.5f);
            d.rrect(px + 8, ty + 37.5f, tw - 16, 2.5f, 1.25f, 0x26FFFFFF);
            d.rrect(px + 8, ty + 37.5f, (tw - 16) * fill, 2.5f, 1.25f, fill > 0.92f ? Theme.WARN : Theme.accent());
        }
        String ping = lanGame ? "LAN" : e.state() == ServerState.ONLINE ? Hammer.t("servers.ms", e.ping())
                : e.state() == ServerState.OFFLINE ? Hammer.t("servers.state.offline.short") : e.state() == ServerState.INCOMPATIBLE ? "–" : "…";
        int pingColour = e.state() == ServerState.OFFLINE ? Theme.ERR : e.state() == ServerState.ONLINE && e.ping() >= 300 ? Theme.WARN : Theme.TEXT;
        tile(ui, "ping", Hammer.t("servers.ping"), ping, pingColour, px + tw + 6, ty, tw);
        if (!lanGame) bars(ui, e, px + tw + 6 + tw - 26, ty + 8, 18, 9);
        String version = e.version().isEmpty() ? "–" : e.version();
        tile(ui, "cube", Hammer.t("servers.version"), version, e.state() == ServerState.INCOMPATIBLE ? Theme.ERR : Theme.TEXT, px + 2 * (tw + 6), ty, tw);
        if (e.state() == ServerState.INCOMPATIBLE && ui.hover(px + 2 * (tw + 6), ty, tw, 44)) ui.tooltip(Hammer.t("servers.state.incompatible"));

        // from the bottom up: the second row of actions, join, resource packs
        float bottom = y + h - 16;
        float actionsY = bottom - 26;
        float joinY = actionsY - 40;
        float packsY = joinY - 34;
        float jy = lanGame ? actionsY - 6 : joinY, jh = lanGame ? 32 : 34;
        if (Hammer.animations()) {
            float pulse = 0.5f + 0.5f * (float) Math.sin(ui.time * 2.1f);
            d.shadow(px, jy + 2, pw, jh, 12 + 4 * pulse, Draw.alpha(Theme.accent(), 0.16f + 0.10f * pulse));
        }
        if (ui.button("servers.join", Hammer.t("servers.join"), "right", px, jy, pw, jh, Ui.Style.HERO)) {
            join(new Row(e, selected, selectedLan));
            return true;
        }
        Aura.sheen(ui, px, jy, pw, jh, 10, 0.6f, 1f);
        float sampleBottom = (lanGame ? actionsY - 6 : packsY) - 8;
        if (!lanGame) {
            // the server's own resource packs: ask / on / off
            d.textIn(d.ellipsis(Hammer.t("servers.packs"), pw - 196, 8, Font.MEDIUM), px, packsY, 26, 8, Theme.MUTED, Font.MEDIUM);
            int packs = segments(ui, "servers.packs", new String[] {Hammer.t("servers.packs.0"), Hammer.t("servers.packs.1"), Hammer.t("servers.packs.2")}, e.packs(), px + pw - 190, packsY + 1, 190, 24);
            if (packs != e.packs()) book.edit(selected, e.name(), e.address(), packs);

            float bw = (pw - 2 * 30 - 18) / 2f;
            if (ui.button("servers.edit", Hammer.t("servers.edit"), "pen", px, actionsY, bw, 26, Ui.Style.SECONDARY)) openEdit(e);
            if (ui.button("servers.delete", Hammer.t("servers.delete"), "trash", px + bw + 6, actionsY, bw, 26, Ui.Style.DANGER)) openDelete();
            float ax = px + 2 * bw + 12;
            // the place in the game's own list – only where the rows are shown in that order
            boolean ownOrder = tab == 0 && Hammer.config().serversSort == 0;
            if (arrow(ui, "servers.up", "up", ax, actionsY, ownOrder && selected > 0, Hammer.t(ownOrder ? "servers.up" : "servers.move.sorted"))) move(-1);
            if (arrow(ui, "servers.down", "down", ax + 32, actionsY, ownOrder && selected < savedCount - 1, Hammer.t(ownOrder ? "servers.down" : "servers.move.sorted"))) move(1);
        }

        // who is playing: the names the server sent (the game shows them in a tooltip), as chips
        float sy = ty + 52;
        float room = sampleBottom - sy;
        if (!e.players().isEmpty() && room >= 30) {
            d.icon("users", px, sy + 0.5f, 8, Theme.accentLight());
            d.text(Hammer.t("servers.sample").toUpperCase(java.util.Locale.ROOT), px + 12, sy + 1, 7, Theme.accentLight(), Font.BOLD);
            float cx = px, cy = sy + 14, chipH = 15;
            int shown = 0;
            for (int i = 0; i < e.players().size(); i++) {
                List<Span> name = ServerText.fromLegacy(e.players().get(i));
                String plain = ServerText.plain(name);
                if (plain.isBlank()) continue;
                boolean own = ownTypeface(name);
                float tw2 = Math.min(pw - 40, own ? SpanText.width(d, name, 7.5f) : d.g.mcTextWidth(plain) * GameText.fontPx(d, 7.5f) / d.unit());
                float cw = tw2 + 21;
                int left = e.players().size() - i;
                float moreW = d.textWidth(Hammer.t("servers.sample.more", left), 7.5f, Font.MEDIUM) + 4;
                if (cx + cw > px + pw) {
                    cx = px;
                    cy += chipH + 4;
                }
                boolean lastRow = cy + 2 * chipH + 4 > sy + room;
                if (cy + chipH > sy + room || (lastRow && left > 1 && cx + cw + moreW > px + pw)) {
                    d.text(Hammer.t("servers.sample.more", left), cx + 2, cy + 4, 7.5f, Theme.DIM, Font.MEDIUM);
                    break;
                }
                float in = ui.enter(0.12f + Math.min(shown, 14) * 0.025f, 0.25f);
                d.rrect(cx, cy, cw, chipH, 7.5f, Draw.alpha(0xFF2A2017, in));
                d.frame(cx, cy, cw, chipH, 7.5f, 0.6f, Draw.alpha(Theme.LINE_STRONG, in));
                d.circle(cx + 8, cy + chipH / 2f, 2.2f, Draw.alpha(Draw.hsv(((plain.hashCode() & 0x7FFFFFFF) % 360) / 360f, 0.5f, 1f), in));
                if (own) SpanText.line(d, name, cx + 14, cy + 3.8f, 7.5f, tw2 + 1, Theme.TEXT, in);
                else GameText.text(d, GameText.cut(d, plain, tw2, 7.5f), cx + 14, cy + 4, 7.5f, Theme.TEXT);
                cx += cw + 4;
                shown++;
            }
        }
        return false;
    }

    private void move(int by) {
        book.move(selected, by);
        selected += by;
        reveal = true;
    }

    private static void tile(Ui ui, String icon, String label, String value, int colour, float x, float y, float w) {
        Draw d = ui.d;
        d.panel(x, y, w, 44, 8, 0xFF1B140D, Theme.LINE);
        d.gradient(x + 1, y + 1, w - 2, 14, 0x0CFFFFFF, 0x00FFFFFF);
        d.rrect(x + 6, y + 6, 14, 14, 4.5f, Draw.alpha(Theme.accent(), 0.16f));
        d.icon(icon, x + 9, y + 9, 8, Theme.accent());
        d.text(d.ellipsis(label.toUpperCase(java.util.Locale.ROOT), w - 32, 6.5f, Font.BOLD), x + 25, y + 10, 6.5f, Theme.DIM, Font.BOLD);
        if (Font.BOLD.covers(value)) d.text(d.ellipsis(value, w - 16, 10, Font.BOLD), x + 8, y + 22.5f, 10, colour, Font.BOLD);
        else GameText.text(d, GameText.cut(d, value, w - 16, 8), x + 8, y + 24, 8, colour);
    }

    private static boolean arrow(Ui ui, String id, String icon, float x, float y, boolean enabled, String tip) {
        Draw d = ui.d;
        ui.mark(id, x, y, 26, 26);
        boolean hot = enabled && ui.hover(x, y, 26, 26);
        float a = ui.hoverAnim(id, hot);
        d.panel(x, y, 26, 26, 7, Draw.mix(Theme.CARD, Theme.CARD_HOVER, a), Draw.mix(Theme.LINE, Theme.accent(), a * 0.8f));
        d.icon(icon, x + 8, y + 8, 10, enabled ? Draw.mix(Theme.MUTED, Theme.TEXT, a) : 0xFF4A3D31);
        if (ui.hover(x, y, 26, 26)) ui.tooltip(tip);
        if (enabled && ui.click(x, y, 26, 26)) {
            Hammer.platform().clickSound();
            return true;
        }
        return false;
    }

    /** One of a few choices side by side; returns the picked index. */
    static int segments(Ui ui, String id, String[] labels, int value, float x, float y, float w, float h) {
        Draw d = ui.d;
        ui.mark(id, x, y, w, h);
        d.panel(x, y, w, h, 7, Theme.FIELD, Theme.LINE);
        float sw = (w - 4) / labels.length;
        float slide = ui.anim(id + ".at", value, 22f);
        d.rgradient(x + 2 + slide * sw, y + 2, sw, h - 4, 5, Theme.accentLight(), Theme.accentDark());
        for (int i = 0; i < labels.length; i++) {
            float sx = x + 2 + i * sw;
            boolean on = i == value;
            boolean hot = ui.hover(sx, y, sw, h);
            ui.mark(id + "." + i, sx, y, sw, h);
            String label = d.ellipsis(labels[i], sw - 6, 7.5f, Font.BOLD);
            d.textCentered(label, sx + sw / 2f, y + (h - d.lineHeight(7.5f, Font.BOLD)) / 2f, 7.5f, on ? Theme.INK : hot ? Theme.TEXT : Theme.MUTED, Font.BOLD);
            if (!on && ui.click(sx, y, sw, h)) {
                Hammer.platform().clickSound();
                value = i;
            }
        }
        return value;
    }

    // ───────────── forms ─────────────

    private void openAdd() {
        dialog = Dialog.ADD;
        formName = book.defaultName();
        formAddress = "";
        formPacks = Platform.PACKS_ASK;
        formShown = true;
        focusNext = F_ADDRESS;
    }

    private void openEdit(ServerEntry e) {
        dialog = Dialog.EDIT;
        formName = e.name();
        formAddress = e.address();
        formPacks = e.packs();
        formShown = !hidden();
        focusNext = F_NAME;
    }

    private void openDirect() {
        dialog = Dialog.DIRECT;
        formName = "";
        formAddress = book.lastDirect();
        formShown = !hidden() || formAddress.isEmpty();
        focusNext = formShown ? F_ADDRESS : null;
    }

    private void openDelete() {
        dialog = Dialog.DELETE;
    }

    private void closeDialog() {
        dialog = Dialog.NONE;
        dropFocus = true;
    }

    private void dialog(Ui ui, List<ServerEntry> saved) {
        Draw d = ui.d;
        d.fill(0, 0, ui.w, ui.h, 0xB3080503);
        if (dialog == Dialog.DELETE) {
            delete(ui, saved);
            return;
        }
        boolean direct = dialog == Dialog.DIRECT;
        float w = Math.min(360, ui.w - 40);
        float h = direct ? 172 : 250;
        float x = (ui.w - w) / 2f;
        float y = (ui.h - h) / 2f;
        frame(ui, x, y, w, h);
        float px = x + 20;
        float pw = w - 40;
        d.rrect(px, y + 18, 26, 26, 8, Draw.alpha(Theme.accent(), 0.16f));
        d.icon(direct ? "link" : dialog == Dialog.ADD ? "plus" : "pen", px + 7.5f, y + 25.5f, 11, Theme.accent());
        d.text(Hammer.t(direct ? "servers.form.direct" : dialog == Dialog.ADD ? "servers.form.add" : "servers.form.edit"), px + 36, y + 18, 12.5f, Theme.TEXT, Font.BOLD);
        d.text(d.ellipsis(Hammer.t(direct ? "servers.form.direct.sub" : "servers.form.sub"), pw - 36, 7.5f, Font.MEDIUM), px + 36, y + 34, 7.5f, Theme.DIM, Font.MEDIUM);

        float fy = y + 58;
        if (!direct) {
            d.text(Hammer.t("servers.form.name"), px, fy, 7.5f, Theme.MUTED, Font.BOLD);
            formName = ui.textField(F_NAME, formName, Hammer.t("servers.form.name"), "pen", px, fy + 12, pw, 26);
            fy += 48;
        }
        d.text(Hammer.t("servers.form.address"), px, fy, 7.5f, Theme.MUTED, Font.BOLD);
        if (formShown) formAddress = ui.textField(F_ADDRESS, formAddress, Hammer.t("servers.form.address.hint"), "link", px, fy + 12, pw, 26);
        else {
            // streamer mode: the address stays covered until the player wants to see it
            d.panel(px, fy + 12, pw, 26, 6, Theme.FIELD, Theme.LINE);
            d.icon("hidden", px + 9, fy + 20.5f, 9, Theme.WARN);
            d.textIn(Hammer.t("servers.hidden_address"), px + 24, fy + 12, 26, 8.5f, Theme.WARN, Font.MEDIUM);
            if (ui.button("servers.f.show", Hammer.t("servers.form.show"), null, px + pw - 96, fy + 15, 92, 20, Ui.Style.SECONDARY)) {
                formShown = true;
                focusNext = F_ADDRESS;
            }
        }
        fy += 48;
        if (!direct) {
            d.textIn(d.ellipsis(Hammer.t("servers.packs"), pw - 196, 8, Font.MEDIUM), px, fy, 24, 8, Theme.MUTED, Font.MEDIUM);
            formPacks = segments(ui, "servers.f.packs", new String[] {Hammer.t("servers.packs.0"), Hammer.t("servers.packs.1"), Hammer.t("servers.packs.2")}, formPacks, px + pw - 190, fy, 190, 24);
            fy += 34;
        }
        if (!direct && ui.keyPressed(Input.KEY_TAB) && formShown) focusNext = ui.focused(F_NAME) ? F_ADDRESS : F_NAME;

        String error = formError(book, formName, formAddress, direct);
        boolean typedSomething = !formAddress.isBlank();
        if (error != null && (typedSomething || !"servers.form.no_address".equals(error))) {
            d.icon("warning", px, fy + 0.5f, 8, Theme.WARN);
            d.text(d.ellipsis(Hammer.t(error), pw - 14, 7.5f, Font.MEDIUM), px + 12, fy, 7.5f, Theme.WARN, Font.MEDIUM);
        }
        float by = y + h - 44;
        float bw = (pw - 8) / 2f;
        if (ui.button("servers.f.cancel", Hammer.t("servers.form.cancel"), null, px, by, bw, 28, Ui.Style.SECONDARY)) {
            closeDialog();
            return;
        }
        String ok = Hammer.t(direct ? "servers.form.connect" : dialog == Dialog.ADD ? "servers.add" : "servers.form.save");
        boolean go = ui.button("servers.f.ok", ok, direct ? "right" : "check", px + bw + 8, by, bw, 28, Ui.Style.PRIMARY, error == null);
        if (!go && error == null && ui.keyPressed(Input.KEY_ENTER)) go = true;
        if (!go) return;
        String address = formAddress.trim();
        if (direct) {
            closeDialog();
            book.direct(address);
        } else if (dialog == Dialog.ADD) {
            book.add(formName.trim(), address, formPacks);
            closeDialog();
            select(book.list().size() - 1, false);
            reveal = true;
        } else {
            book.edit(selected, formName.trim(), address, formPacks);
            closeDialog();
        }
    }

    private void delete(Ui ui, List<ServerEntry> saved) {
        Draw d = ui.d;
        if (selected < 0 || selectedLan || selected >= saved.size()) {
            closeDialog();
            return;
        }
        float w = Math.min(330, ui.w - 40);
        float h = 150;
        float x = (ui.w - w) / 2f;
        float y = (ui.h - h) / 2f;
        frame(ui, x, y, w, h);
        float px = x + 20;
        float pw = w - 40;
        d.rrect(px, y + 18, 26, 26, 8, 0x33FF7A7A);
        d.icon("trash", px + 7.5f, y + 25.5f, 11, Theme.ERR);
        d.text(Hammer.t("servers.delete.title"), px + 36, y + 22, 12.5f, Theme.TEXT, Font.BOLD);
        String name = saved.get(selected).name();
        float ly = y + 56;
        for (String line : d.wrap(Hammer.t("servers.delete.sub", Font.MEDIUM.covers(name) ? name : "…"), pw, 8.5f, Font.MEDIUM, 2)) {
            d.text(line, px, ly, 8.5f, Theme.MUTED, Font.MEDIUM);
            ly += 12;
        }
        float by = y + h - 44;
        float bw = (pw - 8) / 2f;
        if (ui.button("servers.d.cancel", Hammer.t("servers.form.cancel"), null, px, by, bw, 28, Ui.Style.SECONDARY)) {
            closeDialog();
            return;
        }
        if (ui.button("servers.d.ok", Hammer.t("servers.delete"), "trash", px + bw + 8, by, bw, 28, Ui.Style.DANGER) || ui.keyPressed(Input.KEY_ENTER)) {
            book.remove(selected);
            selected = -1;
            closeDialog();
        }
    }

    private static void frame(Ui ui, float x, float y, float w, float h) {
        Draw d = ui.d;
        d.shadow(x, y, w, h, 24, 0xB3000000);
        Aura.panel(ui, x, y, w, h, 14, 1f);
        d.panel(x, y, w, h, 14, Theme.PANEL_SOLID, Theme.LINE_STRONG);
        Aura.edge(ui, x, y, w, h, 14, 1f);
    }
}
