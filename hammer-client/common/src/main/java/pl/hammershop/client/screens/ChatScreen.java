package pl.hammershop.client.screens;

import pl.hammershop.client.Hammer;
import pl.hammershop.client.core.Chats;
import pl.hammershop.client.core.Friends;
import pl.hammershop.client.ui.Draw;
import pl.hammershop.client.ui.Font;
import pl.hammershop.client.ui.Input;
import pl.hammershop.client.ui.Theme;
import pl.hammershop.client.ui.Ui;
import pl.hammershop.client.ui.UiScreen;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

/**
 * „Czat” – the conversations with friends and groups, the very ones of the launcher ({@link Chats}): on the left who, on the
 * right what was said and the line to answer in. Opens on the conversation of the last note, with the keyboard in the line.
 */
public class ChatScreen extends UiScreen {
    private static final float LINE = 11;
    private static final float TEXT = 8.5f;
    private static final int BACK = 0xFF1A130D; // what our colours are mixed into: nothing shines through a message
    private static final String FLOW = "chat.flow";
    private static final String FIELD = "chat.text";

    /** The open conversation, or "@" + a friend's account – kept for the next time. */
    private static String open = "";
    private static final Map<String, String> DRAFTS = new HashMap<>();

    private boolean wantsFocus = true;
    /** The end of the conversation stays in view while new messages come. */
    private boolean atEnd = true;
    private boolean jump = true;
    /** The message that is being reported (0 = none). */
    private long reporting;
    /** "leave" / "block" pressed once – the second press does it. */
    private String sure = "";
    private float sureAt;
    private boolean grouping;
    private String groupName = "";
    private final Set<String> picked = new LinkedHashSet<>();

    // what the flow was worked out from, and what it is made of
    private String laidFor = "";
    private final List<Item> items = new ArrayList<>();
    private float laidH;

    private enum Kind { DAY, SYS, START, BUBBLE }

    private record Item(Kind kind, float y, float h, String title, List<String> lines, Chats.Message m, Chats.Pending p, boolean mine, float w) {
    }

    public ChatScreen() {
    }

    /** Straight to a friend („Napisz” beside them). */
    public ChatScreen(String friend) {
        Chats.Room r = Chats.with(friend);
        open = r != null ? r.id : "@" + friend;
    }

    @Override
    public void opened() {
        Friends.screenOpen(true);
        Chats.Note n = Chats.note();
        if (n != null) open = n.room();
        else if (open.isEmpty() && !Chats.rooms().isEmpty()) open = Chats.rooms().get(0).id; // the newest one
        Chats.noteSeen();
        Chats.show(open.startsWith("@") ? "" : open);
    }

    @Override
    public void closed() {
        Friends.screenOpen(false);
        Chats.show("");
    }

    @Override
    public boolean escapeWhileTyping() {
        return true;
    }

    @Override
    public boolean escape() {
        if (reporting != 0 || grouping) {
            reporting = 0;
            grouping = false;
            wantsFocus = true;
            return false;
        }
        return true;
    }

    private void pick(String key) {
        open = key;
        grouping = false;
        reporting = 0;
        wantsFocus = true;
        atEnd = true;
        jump = true;
        Chats.show(key.startsWith("@") ? "" : key);
    }

    @Override
    public boolean hidesHud() {
        return true;
    }

    @Override
    public void render(Ui ui) {
        Draw d = ui.d;
        float in = ui.enter(0f, 0.25f);
        Backdrop.dim(ui, 0.62f * in);
        float pw = Math.min(640, ui.w - 24);
        float ph = Math.min(420, ui.h - 20);
        float px = (ui.w - pw) / 2f;
        float py = (ui.h - ph) / 2f + (1 - in) * 12;
        d.shadow(px, py, pw, ph, 22, 0x99000000);
        d.panel(px, py, pw, ph, 14, Theme.PANEL, Theme.LINE_STRONG);
        if (open.startsWith("@")) { // the first message made it a conversation
            Chats.Room r = Chats.with(open.substring(1));
            if (r != null) pick(r.id);
        } else if (!open.isEmpty() && Chats.room(open) == null && Chats.status() == Chats.Status.ON) open = "";
        if (ui.iconButton("close", "close", px + pw - 34, py + 10, 22, Hammer.t("menu.back"))) {
            Hammer.back(this);
            return;
        }

        String[] stop = blocked();
        if (stop != null) {
            title(d, px + 16, py + 12);
            notice(ui, px + 16, pw - 32, py + 50, ph - 60, stop);
            return;
        }
        float lw = Math.max(130, Math.min(200, pw * 0.32f));
        d.fill(px + lw, py + 1, 1, ph - 2, Theme.LINE);
        title(d, px + 14, py + 12);
        list(ui, px + 8, py + 44, lw - 14, ph - 44 - 40);
        if (ui.button("chat.new", Hammer.t("chats.new_group"), "users", px + 10, py + ph - 34, lw - 20, 24, Ui.Style.SECONDARY)) {
            grouping = true;
            groupName = "";
            picked.clear();
            ui.focus("chat.group");
        }
        float rx = px + lw + 1, rw = pw - lw - 1;
        if (grouping) newGroup(ui, rx, py, rw, ph);
        else if (open.isEmpty()) empty(ui, rx, rw, py, ph, "chat", Hammer.t("chats.pick"), Hammer.t("chats.pick.sub"));
        else talk(ui, rx, py, rw, ph);
    }

    private static void title(Draw d, float x, float y) {
        d.rrect(x, y, 24, 24, 8, Draw.alpha(Theme.accent(), 0.16f));
        d.icon("chat", x + 6, y + 6, 12, Theme.accent());
        d.text(Hammer.t("chats.title"), x + 32, y + 4, 12.5f, Theme.TEXT, Font.BOLD);
    }

    /** What stands in place of the conversations: {icon, title, text, the button or ""}; null when they can be shown. */
    private static String[] blocked() {
        if (!Friends.available()) return new String[] {"chat", Hammer.t("friends.no_launcher"), Hammer.t("friends.no_launcher.sub"), ""};
        if (!Friends.enabled()) return new String[] {"chat", Hammer.t("chats.intro"), Hammer.t("chats.intro.sub"), Hammer.t("chats.turn_on")};
        return switch (Chats.status()) {
            case DISABLED -> new String[] {"chat", Hammer.t("chats.off"), Hammer.t("chats.off.sub"), Hammer.t("chats.turn_on")};
            case MISSING -> new String[] {"chat", Hammer.t("chats.missing"), Hammer.t("chats.missing.sub"), ""};
            case SIGNIN -> new String[] {"user", Hammer.t("friends.signin"), "", ""};
            case OFF, CONNECTING -> new String[] {"refresh", Hammer.t("chats.connecting"), "", ""};
            default -> null;
        };
    }

    private void notice(Ui ui, float x, float w, float y, float h, String[] what) {
        Draw d = ui.d;
        float cy = y + h / 2f - 46;
        d.icon(what[0], x + w / 2f - 13, cy - 14, 26, Theme.accent());
        d.textCentered(d.ellipsis(what[1], w, 11, Font.BOLD), x + w / 2f, cy + 22, 11, Theme.TEXT, Font.BOLD);
        float ly = cy + 40;
        for (String line : d.wrap(what[2], Math.min(w - 40, 400), 8, Font.MEDIUM, 5)) {
            d.textCentered(line, x + w / 2f, ly, 8, Theme.MUTED, Font.MEDIUM);
            ly += 12;
        }
        if (!what[3].isEmpty() && ui.button("chat.on", what[3], "chat", x + (w - 170) / 2f, ly + 10, 170, 28, Ui.Style.PRIMARY)) {
            if (Friends.enabled()) Chats.setOn(true);
            else Friends.enable();
        }
    }

    private static void empty(Ui ui, float x, float w, float y, float h, String icon, String title, String sub) {
        Draw d = ui.d;
        d.icon(icon, x + w / 2f - 12, y + h / 2f - 34, 24, Theme.DIM);
        d.textCentered(d.ellipsis(title, w - 20, 10, Font.BOLD), x + w / 2f, y + h / 2f, 10, Theme.MUTED, Font.BOLD);
        d.textCentered(d.ellipsis(sub, w - 20, 8, Font.MEDIUM), x + w / 2f, y + h / 2f + 15, 8, Theme.DIM, Font.MEDIUM);
    }

    // ───────────── the conversations ─────────────

    private void list(Ui ui, float x, float y, float w, float h) {
        Draw d = ui.d;
        List<Chats.Room> rooms = Chats.rooms();
        List<Friends.Friend> alone = new ArrayList<>();
        for (Friends.Friend f : Friends.list().friends()) if (Chats.with(f.mc()) == null) alone.add(f);
        if (rooms.isEmpty() && alone.isEmpty()) {
            float ly = y + 10;
            for (String line : d.wrap(Hammer.t("chats.none"), w - 12, 8, Font.MEDIUM, 5)) {
                d.text(line, x + 6, ly, 8, Theme.DIM, Font.MEDIUM);
                ly += 11;
            }
            return;
        }
        float rowH = 34, content = rooms.size() * rowH + (alone.isEmpty() ? 0 : 20) + alone.size() * rowH + 4;
        ui.beginScroll("chat.list", x, y, w, h, content);
        float cy = y;
        for (Chats.Room r : rooms) {
            String sub = lastLine(r);
            if (row(ui, "chat.r." + r.id, x, cy, w - 4, rowH - 3, r.group ? Chats.iconOf(r) : null, r.title(), sub, r.group ? null : friend(r.other()), r.unread, r.muted, open.equals(r.id) && !grouping)) pick(r.id);
            cy += rowH;
        }
        if (!alone.isEmpty()) {
            d.text(d.ellipsis(Hammer.t("chats.write_to").toUpperCase(Locale.ROOT), w - 12, 6.5f, Font.BOLD), x + 6, cy + 7, 6.5f, Theme.DIM, Font.BOLD);
            cy += 20;
            for (Friends.Friend f : alone) {
                if (row(ui, "chat.f." + f.mc(), x, cy, w - 4, rowH - 3, null, f.name(), status(f), f, 0, false, open.equals("@" + f.mc()) && !grouping)) pick("@" + f.mc());
                cy += rowH;
            }
        }
        ui.endScroll();
    }

    private static boolean row(Ui ui, String id, float x, float y, float w, float h, String icon, String name, String sub, Friends.Friend f, int unread, boolean muted, boolean on) {
        Draw d = ui.d;
        ui.mark(id, x, y, w, h);
        float a = ui.hoverAnim(id, ui.hover(x, y, w, h));
        if (on) d.panel(x, y, w, h, 8, Draw.mix(BACK, Theme.accent(), 0.17f), Draw.mix(BACK, Theme.accent(), 0.4f));
        else if (a > 0.01f) d.rrect(x, y, w, h, 8, Draw.alpha(0xFFFFFFFF, 0.05f * a));
        face(d, x + 5, y + (h - 21) / 2f, 21, icon, name, f);
        float right = x + w - 6;
        if (unread > 0) {
            String n = unread > 99 ? "99+" : String.valueOf(unread);
            float bw = Math.max(13, d.textWidth(n, 7, Font.BOLD) + 7);
            d.rrect(right - bw, y + (h - 13) / 2f, bw, 13, 6.5f, muted ? 0xFF4A4038 : Theme.accent());
            d.textCentered(n, right - bw / 2f, y + (h - 13) / 2f + 2.5f, 7, muted ? Theme.MUTED : Theme.INK, Font.BOLD);
            right -= bw + 5;
        }
        float tw = right - x - 32;
        d.text(d.ellipsis(name, tw, 8.5f, Font.BOLD), x + 32, y + 5, 8.5f, Theme.TEXT, Font.BOLD);
        d.text(d.ellipsis(sub, tw, 7.5f, Font.MEDIUM), x + 32, y + 17, 7.5f, unread > 0 && !muted ? Theme.TEXT : Theme.DIM, Font.MEDIUM);
        if (!ui.click(x, y, w, h)) return false;
        Hammer.platform().clickSound();
        return true;
    }

    /** A group's picture, or the first letter of a friend with the dot of where they are. */
    private static void face(Draw d, float x, float y, float s, String icon, String name, Friends.Friend f) {
        if (icon != null) {
            d.rgradient(x, y, s, s, s * 0.3f, Theme.accentLight(), Theme.accent());
            d.icon(icon, x + s * 0.27f, y + s * 0.27f, s * 0.46f, Theme.INK);
            return;
        }
        d.panel(x, y, s, s, s * 0.3f, 0xFF2A2017, Theme.LINE_STRONG);
        d.textCentered(name.isEmpty() ? "?" : name.substring(0, 1).toUpperCase(Locale.ROOT), x + s / 2f, y + s / 2f - s * 0.27f, s * 0.42f, Theme.accentLight(), Font.BOLD);
        if (f == null) return;
        d.circle(x + s - 1.5f, y + s - 1.5f, 3.6f, 0xFF1A140F);
        d.circle(x + s - 1.5f, y + s - 1.5f, 2.5f, f.status().equals("playing") ? Theme.accent() : f.online() ? Theme.OK : 0xFF6A6058);
    }

    private static Friends.Friend friend(String mc) {
        for (Friends.Friend f : Friends.list().friends()) if (f.mc().equals(mc)) return f;
        return null;
    }

    private static String status(Friends.Friend f) {
        if (f == null) return Hammer.t("chats.no_friend");
        return switch (f.status()) {
            case "playing" -> !f.server().isEmpty() ? Hammer.t("friends.on_server", f.server()) : !f.hosting().isEmpty() ? Hammer.t("friends.hosting") : Hammer.t("friends.playing");
            case "online" -> Hammer.t("friends.in_launcher");
            default -> f.seen() > 0 ? Hammer.t("friends.seen", FriendsScreen.ago(f.seen())) : Hammer.t("friends.offline_state");
        };
    }

    private static String lastLine(Chats.Room r) {
        Chats.Message m = r.last;
        if (m == null) return "";
        if (m.sys() != null) return sys(m);
        String said = m.gone() ? Hammer.t("chats.gone") : m.join() != null ? Hammer.t("chats.invited") : m.text().replace('\n', ' ');
        return m.by().equals(Chats.me()) ? Hammer.t("chats.you", said) : r.group ? Chats.nameOf(m.by()) + ": " + said : said;
    }

    static String sys(Chats.Message m) {
        String by = Chats.nameOf(m.by()), who = m.who().isEmpty() ? "" : Chats.nameOf(m.who());
        return switch (m.sys()) {
            case "create" -> Hammer.t("chats.sys.create", by, m.name());
            case "name" -> Hammer.t("chats.sys.name", by, m.name());
            case "add" -> Hammer.t("chats.sys.add", by, who);
            case "kick" -> Hammer.t("chats.sys.kick", by, who);
            case "leave" -> Hammer.t("chats.sys.leave", by);
            case "owner" -> Hammer.t("chats.sys.owner", who);
            default -> "";
        };
    }

    // ───────────── the open one ─────────────

    private void talk(Ui ui, float x, float y, float w, float h) {
        Draw d = ui.d;
        boolean first = open.startsWith("@");
        Chats.Room r = first ? null : Chats.room(open);
        if (!first && r == null) return;
        String mc = first ? open.substring(1) : r.group ? "" : r.other();
        Friends.Friend f = mc.isEmpty() ? null : friend(mc);
        String name = first ? Chats.nameOf(mc) : r.title();

        // who, and what one can do here
        face(d, x + 12, y + 10, 24, r != null && r.group ? Chats.iconOf(r) : null, name, f);
        float right = x + w - 40;
        if (r != null && r.group || !mc.isEmpty()) {
            String id = r != null && r.group ? "leave" : "block";
            boolean is = id.equals("block") && Chats.blocked(mc);
            if (sure.equals(id) && ui.time - sureAt < 4f) {
                if (ui.button("chat.sure", Hammer.t("chats." + id + ".sure"), null, right - 92, y + 11, 92, 20, Ui.Style.DANGER)) {
                    sure = "";
                    if (id.equals("leave")) {
                        Chats.leave(r);
                        open = "";
                        return;
                    }
                    Chats.block(mc, true);
                }
                right -= 98;
            } else {
                if (ui.iconButton("chat." + id, id.equals("leave") ? "quit" : is ? "check" : "lock", right - 20, y + 11, 20, Hammer.t(is ? "chats.unblock" : "chats." + id))) {
                    if (is) Chats.block(mc, false);
                    else {
                        sure = id;
                        sureAt = ui.time;
                    }
                }
                right -= 24;
            }
        }
        if (r != null) {
            if (ui.iconButton("chat.mute", r.muted ? "hidden" : "bell", right - 20, y + 11, 20, Hammer.t(r.muted ? "chats.unmute" : "chats.mute"))) Chats.mute(r, !r.muted);
            right -= 24;
        }
        String here = Hammer.game().server();
        boolean can = r == null || r.can;
        if (can && Friends.callable(here) && !Hammer.streamerServer()) {
            float bw = d.textWidth(Hammer.t("chats.invite_here"), 8, Font.BOLD) + 32;
            if (right - bw > x + 120 && ui.button("chat.here", Hammer.t("chats.invite_here"), "gamepad", right - bw, y + 11, bw, 20, Ui.Style.SECONDARY)) {
                Chats.write(r, mc, "", new Chats.Join(here.toLowerCase(Locale.ROOT), Hammer.platform().minecraftVersion(), ""));
                atEnd = true;
            }
            right -= bw + 6;
        }
        float tw = right - x - 46;
        d.text(d.ellipsis(name, tw, 10, Font.BOLD), x + 44, y + 11, 10, Theme.TEXT, Font.BOLD);
        d.text(d.ellipsis(r != null && r.group ? people(r) : status(f), tw, 7.5f, Font.MEDIUM), x + 44, y + 25, 7.5f, Theme.DIM, Font.MEDIUM);
        d.fill(x, y + 42, w, 1, Theme.LINE);

        // what was said
        float bottom = y + h - 40;
        flow(ui, r, first ? open : r.id, name, x + 4, y + 43, w - 8, bottom - 13 - (y + 43));

        // who writes right now, what the last action said, no connection
        String line = Chats.message();
        int color = Chats.messageBad() ? Theme.ERR : Theme.OK;
        List<String> typing = r == null ? List.of() : Chats.typing(r.id);
        if (line.isEmpty() && Chats.status() == Chats.Status.OFFLINE) {
            line = Hammer.t("chats.offline");
            color = Theme.ERR;
        } else if (line.isEmpty() && !typing.isEmpty()) {
            line = typing.size() == 1 ? Hammer.t("chats.typing", typing.get(0)) : Hammer.t("chats.typing_many");
            color = Theme.MUTED;
        }
        if (!line.isEmpty()) d.text(d.ellipsis(line, w - 28, 7.5f, Font.MEDIUM), x + 14, bottom - 11, 7.5f, color, Font.MEDIUM);

        // the line to write in
        float fx = x + 12, fw = w - 24, fy = bottom + 4;
        if (reporting != 0 && r != null) {
            report(ui, r, fx, fy, fw);
            return;
        }
        String why = !can ? r.why : Chats.ban();
        if (!why.isEmpty()) {
            d.panel(fx, fy, fw, 26, 8, Theme.FIELD, Theme.LINE);
            d.icon("lock", fx + 9, fy + 8.5f, 9, Theme.DIM);
            d.textIn(d.ellipsis(why, fw - 32, 8, Font.MEDIUM), fx + 24, fy, 26, 8, Theme.MUTED, Font.MEDIUM);
            return;
        }
        if (wantsFocus) ui.focus(FIELD);
        wantsFocus = false;
        String key = open;
        String text = DRAFTS.getOrDefault(key, "");
        boolean enter = ui.focused(FIELD) && ui.keyPressed(Input.KEY_ENTER);
        String now = ui.messageField(FIELD, text, Hammer.t("chats.placeholder"), fx, fy, fw - 34, 26, Chats.maxText());
        if (!now.equals(text) && r != null && !now.isBlank()) Chats.typed(r);
        boolean go = ui.iconButton("chat.send", "send", fx + fw - 28, fy, 26, Hammer.t("chats.send"));
        if ((go || enter) && !now.isBlank()) {
            Chats.write(r, mc, now, null);
            now = "";
            atEnd = true;
            wantsFocus = true;
        }
        if (now.isEmpty()) DRAFTS.remove(key);
        else DRAFTS.put(key, now);
        int left = Chats.maxText() - now.length();
        if (left < 60) d.textRight(String.valueOf(left), fx + fw - 38, fy - 9, 7, left == 0 ? Theme.ERR : Theme.DIM, Font.BOLD);
    }

    private static String people(Chats.Room r) {
        int online = 0;
        for (String m : r.members) {
            Friends.Friend f = friend(m);
            if (f != null && f.online()) online++;
        }
        return Hammer.t("chats.people", r.members.size()) + (online > 0 ? " · " + Hammer.t("chats.online", online) : "");
    }

    private void report(Ui ui, Chats.Room r, float x, float y, float w) {
        Chats.Message what = null;
        for (Chats.Message m : r.messages) if (m.id() == reporting) what = m;
        if (what == null) {
            reporting = 0;
            return;
        }
        float bw = (w - 26 - 4 * 4) / 4f;
        for (int i = 0; i < Chats.REASONS.length; i++) {
            if (ui.button("chat.why." + i, Hammer.t("chats.reason." + Chats.REASONS[i]), null, x + i * (bw + 4), y, bw, 26, Ui.Style.SECONDARY)) {
                Chats.report(r, what, Chats.REASONS[i]);
                reporting = 0;
                wantsFocus = true;
                return;
            }
        }
        if (ui.iconButton("chat.why.no", "close", x + w - 22, y + 2, 22, Hammer.t("friends.cancel"))) {
            reporting = 0;
            wantsFocus = true;
        }
    }

    // ───────────── what was said ─────────────

    private void flow(Ui ui, Chats.Room r, String key, String name, float x, float y, float w, float h) {
        Draw d = ui.d;
        if (r != null && !r.loaded) {
            empty(ui, x, w, y, h, "refresh", Hammer.t("friends.loading"), "");
            jump = true;
            return;
        }
        List<Chats.Pending> pending = Chats.pending(key);
        String from = key + "|" + Chats.changes() + "|" + pending.size() + "|" + Math.round(w) + "|" + LocalDate.now();
        if (!from.equals(laidFor)) {
            // messages from before came on top: what the player looks at stays where it is
            Item was = items.stream().filter(i -> i.kind == Kind.BUBBLE && i.m != null).findFirst().orElse(null);
            boolean same = laidFor.startsWith(key + "|");
            lay(d, r, name, pending, w);
            laidFor = from;
            if (same && was != null && !atEnd) for (Item i : items) if (i.m != null && i.m.id() == was.m.id() && i.y > was.y) ui.scrollTo(FLOW, ui.scrolled(FLOW) + i.y - was.y, true);
        }
        float content = Math.max(h, laidH);
        if (atEnd) ui.scrollTo(FLOW, content - h, jump);
        jump = false;
        float shift = Math.max(0, h - laidH); // a short talk stands at the bottom
        float before = ui.scrolled(FLOW);
        ui.beginScroll(FLOW, x, y, w, h, content);
        float s = ui.scrolled(FLOW);
        for (Item i : items) {
            float iy = i.y + shift;
            if (iy + i.h < s - 4 || iy > s + h + 4) continue;
            draw(ui, r, i, x, y + iy, w);
        }
        ui.endScroll();
        atEnd = ui.scrollGoal(FLOW) >= content - h - 3;
        if (r == null) return;
        if (atEnd && r.unread > 0) Chats.read(r);
        if (r.more && before < 30) Chats.older(r);
        if (!atEnd && r.unread > 0) {
            float bw = 104;
            if (ui.button("chat.down", Hammer.t("chats.new_below"), "down", x + (w - bw) / 2f, y + h - 24, bw, 19, Ui.Style.PRIMARY)) atEnd = true;
        }
    }

    /** Where everything of the conversation stands, worked out once per change. */
    private void lay(Draw d, Chats.Room r, String name, List<Chats.Pending> pending, float w) {
        items.clear();
        float y = 6;
        float max = Math.min(w * 0.74f, 330);
        boolean group = r != null && r.group;
        if (r == null || !r.more) {
            items.add(new Item(Kind.START, y, 40, name, List.of(Hammer.t("chats.start")), null, null, false, 0));
            y += 44;
        }
        LocalDate day = null;
        String by = null;
        long at = 0;
        List<Chats.Message> list = r == null ? List.of() : r.messages;
        for (int n = 0; n < list.size() + pending.size(); n++) {
            Chats.Message m = n < list.size() ? list.get(n) : null;
            Chats.Pending p = m == null ? pending.get(n - list.size()) : null;
            long when = m != null ? m.at() : p.at;
            LocalDate on = zoned(when).toLocalDate();
            if (!on.equals(day)) {
                items.add(new Item(Kind.DAY, y, 18, dayName(on), List.of(), null, null, false, 0));
                y += 20;
                by = null;
            }
            day = on;
            if (m != null && m.sys() != null) {
                List<String> lines = d.wrap(sys(m), w - 60, 7.5f, Font.MEDIUM, 2);
                items.add(new Item(Kind.SYS, y, lines.size() * 10 + 4, "", lines, m, null, false, 0));
                y += lines.size() * 10 + 6;
                by = null;
                continue;
            }
            String who = m != null ? m.by() : Chats.me();
            boolean mine = who.equals(Chats.me());
            boolean head = !who.equals(by) || when - at > 5 * 60_000L;
            by = who;
            at = when;
            Chats.Join join = m != null ? m.join() : p.join;
            String text = m == null ? p.text : m.gone() ? Hammer.t("chats.gone") : m.text();
            List<String> lines = new ArrayList<>();
            if (!text.isEmpty()) for (String part : text.split("\n", -1)) lines.addAll(part.isEmpty() ? List.of("") : d.wrap(part, max - 18, TEXT, Font.MEDIUM, 40));
            float bw = join != null ? Math.min(max, 210) : 0;
            for (int i = 0; i < lines.size(); i++) bw = Math.max(bw, d.textWidth(lines.get(i), TEXT, Font.MEDIUM) + 18 + (i == lines.size() - 1 ? 26 : 0));
            bw = Math.min(max + 26, bw);
            String title = head && group && !mine ? Chats.nameOf(who) : "";
            float bh = lines.size() * LINE + (join != null ? 38 : 0) + 8;
            float full = bh + (title.isEmpty() ? 0 : 12) + (p != null && !p.failed.isEmpty() ? 22 : 0);
            if (head) y += 5;
            items.add(new Item(Kind.BUBBLE, y, full, title, lines, m, p, mine, bw));
            y += full + 3;
        }
        laidH = y + 4;
    }

    private static ZonedDateTime zoned(long at) {
        return Instant.ofEpochMilli(at).atZone(ZoneId.systemDefault());
    }

    static String dayName(LocalDate day) {
        LocalDate today = LocalDate.now();
        if (day.equals(today)) return Hammer.t("chats.today");
        if (day.equals(today.minusDays(1))) return Hammer.t("chats.yesterday");
        return String.format(Locale.ROOT, "%02d.%02d.%d", day.getDayOfMonth(), day.getMonthValue(), day.getYear());
    }

    private void draw(Ui ui, Chats.Room r, Item i, float x, float y, float w) {
        Draw d = ui.d;
        switch (i.kind) {
            case DAY -> {
                float tw = d.textWidth(i.title, 7, Font.BOLD);
                d.textCentered(i.title, x + w / 2f, y + 5, 7, Theme.DIM, Font.BOLD);
                d.fill(x + 12, y + 9, (w - tw) / 2f - 22, 1, Theme.LINE);
                d.fill(x + (w + tw) / 2f + 10, y + 9, (w - tw) / 2f - 22, 1, Theme.LINE);
                return;
            }
            case SYS -> {
                for (int n = 0; n < i.lines.size(); n++) d.textCentered(i.lines.get(n), x + w / 2f, y + 2 + n * 10, 7.5f, Theme.DIM, Font.MEDIUM);
                return;
            }
            case START -> {
                d.textCentered(d.ellipsis(i.title, w - 40, 11, Font.BOLD), x + w / 2f, y + 8, 11, Theme.TEXT, Font.BOLD);
                d.textCentered(d.ellipsis(i.lines.get(0), w - 20, 7.5f, Font.MEDIUM), x + w / 2f, y + 24, 7.5f, Theme.DIM, Font.MEDIUM);
                return;
            }
            default -> {
            }
        }
        float bx = i.mine ? x + w - 12 - i.w : x + 10;
        float by = y;
        if (!i.title.isEmpty()) {
            d.text(i.title, bx + 4, by, 7.5f, Theme.accentLight(), Font.BOLD);
            by += 12;
        }
        Chats.Join join = i.m != null ? i.m.join() : i.p.join;
        boolean failed = i.p != null && !i.p.failed.isEmpty();
        float bh = i.lines.size() * LINE + (join != null ? 38 : 0) + 8;
        float a = i.p != null && !failed ? 0.6f : 1f;
        if (i.mine) d.panel(bx, by, i.w, bh, 8, Draw.mix(BACK, Theme.accent(), 0.26f * a), Draw.mix(BACK, failed ? Theme.ERR : Theme.accent(), 0.5f * a));
        else d.panel(bx, by, i.w, bh, 8, 0xFF241B13, Theme.LINE);
        float ty = by + 4;
        if (join != null) {
            invitation(ui, i, join, bx, by, i.mine);
            ty += 38;
        }
        boolean gone = i.m != null && i.m.gone();
        for (String line : i.lines) {
            d.textIn(line, bx + 9, ty, LINE, TEXT, Draw.alpha(gone ? Theme.DIM : Theme.TEXT, a), Font.MEDIUM);
            ty += LINE;
        }
        ZonedDateTime at = zoned(i.m != null ? i.m.at() : i.p.at);
        d.textRight(String.format(Locale.ROOT, "%d:%02d", at.getHour(), at.getMinute()), bx + i.w - 7, by + bh - 10.5f, 6.5f, i.mine ? 0xB0FFE0BE : Theme.DIM, Font.MEDIUM);
        if (failed) {
            float fy = by + bh + 3;
            float rw = d.textWidth(Hammer.t("chats.again"), 7.5f, Font.BOLD) + 18;
            float left = Math.max(x + 10, bx + i.w - 300);
            if (ui.iconButton("chat.drop." + i.p.nonce, "close", bx + i.w - 17, fy, 16, Hammer.t("chats.delete"))) Chats.drop(i.p);
            if (ui.button("chat.again." + i.p.nonce, Hammer.t("chats.again"), null, bx + i.w - 21 - rw, fy, rw, 16, Ui.Style.SECONDARY)) Chats.again(r, open.startsWith("@") ? open.substring(1) : "", i.p);
            d.textRight(d.ellipsis(i.p.failed, bx + i.w - 27 - rw - left, 7, Font.MEDIUM), bx + i.w - 26 - rw, fy + 4.5f, 7, Theme.ERR, Font.MEDIUM);
            return;
        }
        // beside the message under the mouse: copy, and take it back or report it
        if (i.m == null || gone || r == null || !ui.hover(x, y, w, i.h)) return;
        float ix = i.mine ? bx - 20 : bx + i.w + 4;
        float step = i.mine ? -20 : 20;
        float iy = by + (bh - 17) / 2f;
        String id = "chat.m." + i.m.id();
        if (i.mine) {
            if (ui.iconButton(id + ".del", "trash", ix, iy, 17, Hammer.t("chats.delete"))) Chats.delete(r, i.m);
        } else if (ui.iconButton(id + ".flag", "flag", ix, iy, 17, Hammer.t("chats.report"))) reporting = i.m.id();
        if (!i.m.text().isEmpty() && ui.iconButton(id + ".copy", "copy", ix + step, iy, 17, Hammer.t("chats.copy"))) Hammer.platform().setClipboard(i.m.text());
    }

    private void invitation(Ui ui, Item i, Chats.Join join, float x, float y, boolean mine) {
        Draw d = ui.d;
        d.rrect(x + 7, y + 8, 26, 26, 7, Draw.alpha(Theme.accent(), 0.2f));
        d.icon("gamepad", x + 13.5f, y + 14.5f, 13, Theme.accentLight());
        String version = join.version();
        boolean other = !version.isEmpty() && !version.equals(Hammer.platform().minecraftVersion());
        String here = Hammer.game().server();
        boolean same = join.server().equalsIgnoreCase(here);
        float right = x + i.w - 7;
        if (!mine && !same) {
            float bw = d.textWidth(Hammer.t("friends.join"), 8, Font.BOLD) + 22;
            if (ui.button("chat.join." + (i.m == null ? 0 : i.m.id()), Hammer.t("friends.join"), null, right - bw, y + 10, bw, 20, Ui.Style.PRIMARY)) {
                Hammer.platform().joinServer(join.server());
                return;
            }
            right -= bw + 5;
        }
        float tw = right - x - 39;
        boolean hide = Hammer.streamerServer();
        d.text(d.ellipsis(hide ? Hammer.t("summary.hidden_server") : join.name().isEmpty() ? join.server() : join.name(), tw, 8.5f, Font.BOLD), x + 39, y + 9, 8.5f, Theme.TEXT, Font.BOLD);
        String sub = same ? Hammer.t("friends.here") : other ? Hammer.t("chats.other_version", version) : Hammer.t(mine ? "chats.invited_mine" : "chats.invited");
        d.text(d.ellipsis(sub, tw, 7.5f, Font.MEDIUM), x + 39, y + 22, 7.5f, other && !same ? Theme.accentLight() : Theme.MUTED, Font.MEDIUM);
    }

    // ───────────── a new group ─────────────

    private void newGroup(Ui ui, float x, float y, float w, float h) {
        Draw d = ui.d;
        d.text(Hammer.t("chats.new_group"), x + 16, y + 14, 11, Theme.TEXT, Font.BOLD);
        d.text(d.ellipsis(Hammer.t("chats.group.sub", Chats.maxMembers()), w - 60, 7.5f, Font.MEDIUM), x + 16, y + 29, 7.5f, Theme.DIM, Font.MEDIUM);
        groupName = ui.messageField("chat.group", groupName, Hammer.t("chats.group.name"), x + 16, y + 46, w - 32, 26, 30);
        List<Friends.Friend> friends = Friends.list().friends();
        float top = y + 82, height = h - 82 - 42;
        if (friends.isEmpty()) empty(ui, x, w, top, height, "users", Hammer.t("friends.empty"), Hammer.t("friends.empty.sub"));
        else {
            ui.beginScroll("chat.pick", x + 12, top, w - 24, height, friends.size() * 28 + 2);
            float ry = top;
            for (Friends.Friend f : friends) {
                boolean on = picked.contains(f.mc());
                boolean hot = ui.hover(x + 12, ry, w - 30, 25);
                d.rrect(x + 12, ry, w - 30, 25, 7, on ? Draw.alpha(Theme.accent(), 0.14f) : Draw.alpha(0xFFFFFFFF, hot ? 0.05f : 0.025f));
                d.panel(x + 20, ry + 6, 13, 13, 4, on ? Theme.accent() : Theme.FIELD, on ? Theme.accent() : Theme.LINE_STRONG);
                if (on) d.check(x + 22.5f, ry + 8.5f, 8, Theme.INK);
                d.textIn(d.ellipsis(f.name(), w - 90, 9, Font.BOLD), x + 42, ry, 25, 9, Theme.TEXT, Font.BOLD);
                if (ui.click(x + 12, ry, w - 30, 25)) {
                    Hammer.platform().clickSound();
                    if (on) picked.remove(f.mc());
                    else if (picked.size() < Chats.maxMembers() - 1) picked.add(f.mc());
                }
                ry += 28;
            }
            ui.endScroll();
        }
        String said = Chats.message();
        if (!said.isEmpty()) d.text(d.ellipsis(said, w - 230, 7.5f, Font.MEDIUM), x + 16, y + h - 26, 7.5f, Chats.messageBad() ? Theme.ERR : Theme.OK, Font.MEDIUM);
        boolean ready = groupName.trim().length() >= 2 && !picked.isEmpty();
        boolean enter = ui.focused("chat.group") && ui.keyPressed(Input.KEY_ENTER);
        if (ui.button("chat.group.no", Hammer.t("friends.cancel"), null, x + w - 206, y + h - 34, 76, 24, Ui.Style.GHOST)) grouping = false;
        if ((ui.button("chat.group.go", Hammer.t("chats.group.make"), "users", x + w - 124, y + h - 34, 112, 24, Ui.Style.PRIMARY, ready) || enter) && ready) Chats.group(groupName, new ArrayList<>(picked), this::pick);
    }
}
