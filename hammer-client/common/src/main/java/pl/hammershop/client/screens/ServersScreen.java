package pl.hammershop.client.screens;

import pl.hammershop.client.Hammer;
import pl.hammershop.client.api.Platform;
import pl.hammershop.client.api.Platform.ServerEntry;
import pl.hammershop.client.api.Platform.ServerState;
import pl.hammershop.client.api.Platform.Span;
import pl.hammershop.client.core.Config;
import pl.hammershop.client.core.ServerText;
import pl.hammershop.client.ui.Aura;
import pl.hammershop.client.ui.Draw;
import pl.hammershop.client.ui.Font;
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
        if (Hammer.game().inWorld()) Backdrop.dim(ui, 0.72f);
        else Backdrop.menu(ui, false);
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
        List<Row> rows = rows(saved, lan, search, hidden());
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
        d.panel(m, top, listW, bodyH, 12, 0xD9130D08, Theme.LINE);
        list(ui, rows, saved, lan, m, top, listW, bodyH, modal);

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
        else book.join(row.index());
    }

    // ───────────── the list ─────────────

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
            d.icon("search", x + w / 2f - 12, y + h / 2f - 34, 24, Theme.DIM);
            d.textCentered(d.ellipsis(Hammer.t("servers.nothing", search.trim()), w - 40, 10, Font.BOLD), x + w / 2f, y + h / 2f, 10, Theme.MUTED, Font.BOLD);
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
            card(ui, row, x + 8, ry, w - 16, cardH, compact, modal);
        }
        ui.endScroll();
    }

    private void card(Ui ui, Row row, float x, float y, float w, float h, boolean compact, boolean modal) {
        Draw d = ui.d;
        ServerEntry e = row.entry();
        boolean sel = row.index() == selected && row.lan() == selectedLan;
        boolean hot = !modal && ui.hover(x, y, w, h);
        String id = "servers.card." + (row.lan() ? "lan" : "s") + row.index();
        ui.mark(id, x, y, w, h);
        float a = ui.hoverAnim(id, hot || sel);
        if (sel) d.shadow(x, y + 1, w, h, 9, Draw.alpha(Theme.accent(), 0.22f));
        d.panel(x, y, w, h, 9, Draw.mix(0xFF18110B, 0xFF2A2017, a * (sel ? 1f : 0.7f)), sel ? Theme.accent() : Draw.mix(Theme.LINE, Theme.LINE_STRONG, a));
        if (sel) d.rrect(x, y + 9, 2.5f, h - 18, 1.2f, Theme.accent());

        float icon = compact ? 22 : 42;
        float ix = x + (compact ? 8 : 9);
        float iy = y + (h - icon) / 2f;
        icon(ui, e, ix, iy, icon);

        // right side: players, ping bars, version badge
        float rx = x + w - 12;
        float statusW = status(ui, e, rx, y, h, compact);
        float tx = ix + icon + (compact ? 9 : 11);
        float textW = rx - statusW - 10 - tx;
        GameText.name(d, e.name(), tx, y + (compact ? 5.5f : 7), compact ? 9 : 10.5f, textW);
        if (compact) {
            String line = row.lan() ? address(e) : ServerText.plain(e.motd());
            GameText.spans(d, ServerText.lines(row.lan() ? List.of(new Span(line, -1, 0)) : e.motd(), GameText.widthPx(d, textW, 8), 1, s -> d.g.mcTextWidth(s)), tx, y + 19, 8, 0);
        } else if (row.lan()) {
            GameText.text(d, address(e), tx, y + 24, 8, GameText.MOTD);
            d.text(Hammer.t("servers.lan.game"), tx, y + 41, 7.5f, Theme.DIM, Font.MEDIUM);
        } else {
            GameText.spans(d, ServerText.lines(e.motd(), GameText.widthPx(d, textW, 8), 2, s -> d.g.mcTextWidth(s)), tx, y + 24, 8, GameText.lineStep(d, 8));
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

    /** Players, ping bars and (when the versions differ) the server's version, right-aligned; returns the width it took. */
    private float status(Ui ui, ServerEntry e, float right, float y, float h, boolean compact) {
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
    private static void icon(Ui ui, ServerEntry e, float x, float y, float size) {
        Draw d = ui.d;
        float r = size * 0.2f;
        if (e.icon() != null) {
            d.rrect(x - 1, y - 1, size + 2, size + 2, r, 0x33000000);
            d.image(e.icon(), 64, 64, x, y, size, size, 0xFFFFFFFF);
            return;
        }
        d.rgradient(x, y, size, size, r, 0xFF2E2218, 0xFF1A130C);
        d.icon(e.lan() ? "wifi" : "server", x + size * 0.27f, y + size * 0.27f, size * 0.46f, Draw.alpha(Theme.accent(), 0.8f));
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

        // icon, name, address
        Aura.halo(ui, px + 24, y + 40, 50, 1f, false);
        icon(ui, e, px, y + 16, 48);
        GameText.name(d, e.name(), px + 60, y + 19, 13.5f, pw - 60);
        boolean hide = hidden();
        d.icon(hide ? "hidden" : e.lan() ? "wifi" : "link", px + 60, y + 41, 8, hide ? Theme.WARN : Theme.DIM);
        if (hide) {
            d.text(Hammer.t("servers.hidden_address"), px + 72, y + 40, 8, Theme.WARN, Font.MEDIUM);
            if (ui.hover(px + 58, y + 38, pw - 60, 12)) ui.tooltip(Hammer.t("servers.hidden_address.tip"));
        } else GameText.text(d, GameText.cut(d, e.address(), pw - 74, 8), px + 72, y + 40.5f, 8, 0xFFB9A797);

        // description
        float my = y + 74;
        float mh = 2 * GameText.lineStep(d, 8) + 12;
        d.panel(px, my, pw, mh, 8, Theme.FIELD, Theme.LINE);
        List<List<Span>> motd = ServerText.lines(e.lan() ? List.of(new Span(Hammer.t("servers.lan.game"), -1, 0)) : e.motd(), GameText.widthPx(d, pw - 20, 8), 2, s -> d.g.mcTextWidth(s));
        if (motd.isEmpty() && (e.state() == ServerState.WAITING || e.state() == ServerState.PINGING)) d.textIn(Hammer.t("servers.state.pinging"), px + 10, my, mh, 8, Theme.DIM, Font.MEDIUM);
        else GameText.spans(d, motd, px + 10, my + 7, 8, GameText.lineStep(d, 8));

        // players, ping, version
        float ty = my + mh + 8;
        float tw = (pw - 12) / 3f;
        boolean answered = e.state() == ServerState.ONLINE || e.state() == ServerState.INCOMPATIBLE;
        tile(ui, "users", Hammer.t("servers.players"), answered && e.online() >= 0 ? number(e.online()) + " / " + number(e.max()) : "–", Theme.TEXT, px, ty, tw);
        String ping = e.lan() ? "LAN" : e.state() == ServerState.ONLINE ? Hammer.t("servers.ms", e.ping())
                : e.state() == ServerState.OFFLINE ? Hammer.t("servers.state.offline.short") : e.state() == ServerState.INCOMPATIBLE ? "–" : "…";
        int pingColour = e.state() == ServerState.OFFLINE ? Theme.ERR : e.state() == ServerState.ONLINE && e.ping() >= 300 ? Theme.WARN : Theme.TEXT;
        tile(ui, "ping", Hammer.t("servers.ping"), ping, pingColour, px + tw + 6, ty, tw);
        String version = e.version().isEmpty() ? "–" : e.version();
        tile(ui, "cube", Hammer.t("servers.version"), version, e.state() == ServerState.INCOMPATIBLE ? Theme.ERR : Theme.TEXT, px + 2 * (tw + 6), ty, tw);
        if (e.state() == ServerState.INCOMPATIBLE && ui.hover(px + 2 * (tw + 6), ty, tw, 38)) ui.tooltip(Hammer.t("servers.state.incompatible"));

        // from the bottom up: the second row of actions, join, resource packs
        float bottom = y + h - 16;
        float actionsY = bottom - 26;
        float joinY = actionsY - 40;
        float packsY = joinY - 34;
        boolean lanGame = e.lan();
        if (ui.button("servers.join", Hammer.t("servers.join"), "right", px, lanGame ? actionsY - 6 : joinY, pw, lanGame ? 32 : 34, Ui.Style.HERO)) {
            join(new Row(e, selected, selectedLan));
            return true;
        }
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
            if (arrow(ui, "servers.up", "up", ax, actionsY, selected > 0, Hammer.t("servers.up"))) move(-1);
            if (arrow(ui, "servers.down", "down", ax + 32, actionsY, selected < savedCount - 1, Hammer.t("servers.down"))) move(1);
        }

        // who is playing: the names the server sent (the game shows them in a tooltip)
        float sy = ty + 46;
        float room = sampleBottom - sy;
        if (!e.players().isEmpty() && room >= 26) {
            d.text(Hammer.t("servers.sample").toUpperCase(java.util.Locale.ROOT), px, sy, 7, Theme.accentLight(), Font.BOLD);
            float size = 8;
            float step = GameText.lineStep(d, size);
            int fit = Math.max(1, (int) ((room - 13) / step));
            int cols = pw >= 300 ? 3 : pw >= 200 ? 2 : 1;
            int shown = Math.min(e.players().size(), fit * cols);
            boolean more = shown < e.players().size();
            if (more) shown = Math.max(1, shown - 1);
            float colW = pw / cols;
            for (int i = 0; i < shown; i++) {
                float nx = px + (i / fit) * colW;
                float ny = sy + 13 + (i % fit) * step;
                List<List<Span>> line = ServerText.lines(ServerText.fromLegacy(e.players().get(i)), GameText.widthPx(d, colW - 8, size), 1, s -> d.g.mcTextWidth(s));
                GameText.spans(d, line, nx, ny, size, 0);
            }
            if (more) {
                int i = shown;
                d.text(Hammer.t("servers.sample.more", e.players().size() - shown), px + (i / fit) * colW, sy + 13 + (i % fit) * step, 7.5f, Theme.DIM, Font.MEDIUM);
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
        d.panel(x, y, w, 38, 8, 0xFF1B140D, Theme.LINE);
        d.icon(icon, x + 8, y + 7, 8, Theme.accent());
        d.text(d.ellipsis(label.toUpperCase(java.util.Locale.ROOT), w - 26, 6.5f, Font.BOLD), x + 20, y + 7, 6.5f, Theme.DIM, Font.BOLD);
        if (Font.BOLD.covers(value)) d.text(d.ellipsis(value, w - 16, 10, Font.BOLD), x + 8, y + 20, 10, colour, Font.BOLD);
        else GameText.text(d, GameText.cut(d, value, w - 16, 8), x + 8, y + 22, 8, colour);
    }

    private static boolean arrow(Ui ui, String id, String icon, float x, float y, boolean enabled, String tip) {
        Draw d = ui.d;
        ui.mark(id, x, y, 26, 26);
        boolean hot = enabled && ui.hover(x, y, 26, 26);
        float a = ui.hoverAnim(id, hot);
        d.panel(x, y, 26, 26, 7, Draw.mix(Theme.CARD, Theme.CARD_HOVER, a), Draw.mix(Theme.LINE, Theme.accent(), a * 0.8f));
        d.icon(icon, x + 8, y + 8, 10, enabled ? Draw.mix(Theme.MUTED, Theme.TEXT, a) : 0xFF4A3D31);
        if (hot) ui.tooltip(tip);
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
