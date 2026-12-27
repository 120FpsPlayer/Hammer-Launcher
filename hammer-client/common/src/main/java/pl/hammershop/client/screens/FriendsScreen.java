package pl.hammershop.client.screens;

import pl.hammershop.client.Hammer;
import pl.hammershop.client.core.Chats;
import pl.hammershop.client.core.Friends;
import pl.hammershop.client.ui.Draw;
import pl.hammershop.client.ui.Font;
import pl.hammershop.client.ui.Theme;
import pl.hammershop.client.ui.Ui;
import pl.hammershop.client.ui.UiScreen;

import java.util.ArrayList;
import java.util.List;

/**
 * Hammer Launcher's friends in the game: who plays where, invitations, „Zaproś tutaj” (a friend gets a line in their
 * chat to join your server) and „Dołącz” (connect to the server a friend plays on). The first time it asks to switch
 * friends on – nothing is sent before that.
 */
public class FriendsScreen extends UiScreen {
    private static final float ROW = 30;
    private static final float HEAD = 20;

    private String name = "";
    /** A friend whose „Usuń” was pressed once (the second press removes) and when. */
    private String removing = "";
    private float removingAt;

    @Override
    public void opened() {
        Friends.screenOpen(true);
    }

    @Override
    public void closed() {
        Friends.screenOpen(false);
    }

    @Override
    public void render(Ui ui) {
        Draw d = ui.d;
        float in = ui.enter(0f, 0.3f);
        Backdrop.dim(ui, 0.62f * in);
        float pw = Math.min(560, ui.w - 32);
        float ph = Math.min(430, ui.h - 28);
        float px = (ui.w - pw) / 2f;
        float py = (ui.h - ph) / 2f + (1 - in) * 14;
        d.shadow(px, py, pw, ph, 22, 0x99000000);
        d.panel(px, py, pw, ph, 14, Theme.PANEL, Theme.LINE_STRONG);

        Friends.List_ list = Friends.list();
        long online = list.friends().stream().filter(Friends.Friend::online).count();
        float x = px + 18;
        float w = pw - 36;
        d.rrect(x, py + 16, 28, 28, 9, Draw.alpha(Theme.accent(), 0.16f));
        d.icon("users", x + 7, py + 23, 14, Theme.accent());
        d.text(Hammer.t("friends.title"), x + 38, py + 15, 13.5f, Theme.TEXT, Font.BOLD);
        String sub = Friends.enabled() && Friends.loaded() ? Hammer.t("friends.sub", list.friends().size(), online) : Hammer.t("friends.sub_off");
        d.text(d.ellipsis(sub, w - 80, 8, Font.MEDIUM), x + 38, py + 32, 8, Theme.DIM, Font.MEDIUM);
        if (ui.iconButton("close", "close", px + pw - 40, py + 17, 24, Hammer.t("menu.back"))) {
            Hammer.back(this);
            return;
        }

        float top = py + 58;
        float bottom = py + ph - 34;
        if (!Friends.available()) {
            empty(ui, x, w, top, bottom - top, "users", Hammer.t("friends.no_launcher"), Hammer.t("friends.no_launcher.sub"));
        } else if (!Friends.enabled()) {
            intro(ui, x, w, top, bottom - top);
        } else {
            body(ui, list, x, w, top, bottom);
        }

        // footer
        float fy = py + ph - 24;
        d.fill(x, fy - 6, w, 1, Theme.LINE);
        String message = Friends.message();
        boolean show = !message.isEmpty();
        d.text(d.ellipsis(show ? message : Hammer.t("friends.hint"), w - 90, 7.5f, Font.MEDIUM), x, fy, 7.5f, show ? (Friends.messageBad() ? Theme.ERR : Theme.OK) : Theme.DIM, Font.MEDIUM);
        if (Friends.enabled() && ui.button("fr.off", Hammer.t("friends.turn_off"), null, x + w - 80, fy - 4, 80, 16, Ui.Style.GHOST)) Friends.disable();
    }

    /** First time: what it does and what is sent, and the button that switches it on. */
    private void intro(Ui ui, float x, float w, float top, float h) {
        Draw d = ui.d;
        float cy = top + h / 2f - 52;
        d.icon("users", x + w / 2f - 14, cy - 10, 28, Theme.accent());
        d.textCentered(Hammer.t("friends.intro"), x + w / 2f, cy + 30, 11, Theme.TEXT, Font.BOLD);
        float lineY = cy + 48;
        for (String line : d.wrap(Hammer.t("friends.intro.sub"), Math.min(w - 40, 420), 8, Font.MEDIUM, 6)) {
            d.textCentered(line, x + w / 2f, lineY, 8, Theme.MUTED, Font.MEDIUM);
            lineY += 12;
        }
        float bw = 170;
        if (ui.button("fr.on", Hammer.t("friends.turn_on"), "users", x + (w - bw) / 2f, lineY + 10, bw, 30, Ui.Style.PRIMARY)) Friends.enable();
    }

    private void body(Ui ui, Friends.List_ list, float x, float w, float top, float bottom) {
        Draw d = ui.d;
        // invite by nick
        float addW = 120;
        name = ui.textField("fr.name", name, Hammer.t("friends.nick"), "user", x, top, w - addW - 8, 28);
        if (ui.button("fr.invite", Hammer.t("friends.invite"), "invite", x + w - addW, top, addW, 28, Ui.Style.PRIMARY, !name.trim().isEmpty() && !Friends.busy())) {
            Friends.invite(name);
            name = "";
            ui.st.focusOrPopupClosed();
        }
        float listTop = top + 38;
        float height = bottom - listTop;
        if (!Friends.loaded()) {
            empty(ui, x, w, listTop, height, "refresh", Hammer.t("friends.loading"), "");
            return;
        }
        if (list.friends().isEmpty() && list.incoming().isEmpty() && list.outgoing().isEmpty() && list.calls().isEmpty()) {
            empty(ui, x, w, listTop, height, "invite", Hammer.t("friends.empty"), Hammer.t("friends.empty.sub"));
            return;
        }
        List<Runnable> rows = new ArrayList<>();
        float[] y = {listTop + 2};
        String here = Hammer.game().server();
        boolean canCall = Friends.callable(here);
        if (!list.calls().isEmpty()) {
            heading(rows, ui, y, x, Hammer.t("friends.calls"));
            for (Friends.Call c : list.calls()) row(rows, y, yy -> callRow(ui, c, x, yy, w, ROW - 4));
        }
        if (!list.incoming().isEmpty()) {
            heading(rows, ui, y, x, Hammer.t("friends.incoming"));
            for (Friends.Person p : list.incoming()) row(rows, y, yy -> incomingRow(ui, p, x, yy, w, ROW - 4));
        }
        if (!list.friends().isEmpty()) {
            heading(rows, ui, y, x, Hammer.t("friends.list"));
            for (Friends.Friend f : list.friends()) row(rows, y, yy -> friendRow(ui, f, here, canCall, x, yy, w, ROW - 4));
        }
        if (!list.outgoing().isEmpty()) {
            heading(rows, ui, y, x, Hammer.t("friends.outgoing"));
            for (Friends.Person p : list.outgoing()) row(rows, y, yy -> outgoingRow(ui, p, x, yy, w, ROW - 4));
        }
        ui.beginScroll("fr.list", x - 4, listTop, w + 8, height, y[0] - listTop + 4);
        for (Runnable r : rows) r.run();
        ui.endScroll();
    }

    private interface RowAt {
        void draw(float y);
    }

    private static void row(List<Runnable> rows, float[] y, RowAt r) {
        float at = y[0];
        rows.add(() -> r.draw(at));
        y[0] += ROW;
    }

    private static void heading(List<Runnable> rows, Ui ui, float[] y, float x, String text) {
        float at = y[0];
        rows.add(() -> ui.d.text(text.toUpperCase(java.util.Locale.ROOT), x + 2, at + 7, 7, Theme.DIM, Font.BOLD));
        y[0] += HEAD;
    }

    private static void card(Ui ui, float x, float y, float w, float h) {
        ui.d.rrect(x, y, w, h, 8, Draw.alpha(0xFFFFFFFF, ui.hover(x, y, w, h) ? 0.05f : 0.025f));
    }

    private void callRow(Ui ui, Friends.Call c, float x, float y, float w, float h) {
        Draw d = ui.d;
        d.rrect(x, y, w, h, 8, Draw.alpha(Theme.accent(), 0.12f));
        d.icon("gamepad", x + 9, y + (h - 11) / 2f, 11, Theme.accent());
        float right = x + w - 6;
        float textW = w - 30 - 130;
        d.textIn(d.ellipsis(Hammer.t("friends.call_row", c.name(), c.server()), textW, 8.5f, Font.BOLD), x + 26, y, h, 8.5f, Theme.TEXT, Font.BOLD);
        if (ui.iconButton("fr.dis." + c.mc(), "close", right - 20, y + 3, 20, Hammer.t("friends.dismiss"))) Friends.act("dismiss", c.mc());
        if (ui.button("fr.join." + c.mc(), Hammer.t("friends.join"), "right", right - 104, y + 3, 78, h - 6, Ui.Style.PRIMARY)) join(c.server());
    }

    private void incomingRow(Ui ui, Friends.Person p, float x, float y, float w, float h) {
        Draw d = ui.d;
        card(ui, x, y, w, h);
        d.icon("invite", x + 9, y + (h - 11) / 2f, 11, Theme.accentLight());
        d.textIn(p.name(), x + 26, y, h, 9, Theme.TEXT, Font.BOLD);
        float right = x + w - 6;
        if (ui.button("fr.dec." + p.mc(), Hammer.t("friends.decline"), null, right - 70, y + 3, 70, h - 6, Ui.Style.SECONDARY)) Friends.act("decline", p.mc());
        if (ui.button("fr.acc." + p.mc(), Hammer.t("friends.accept"), "check", right - 160, y + 3, 84, h - 6, Ui.Style.PRIMARY)) Friends.act("accept", p.mc());
    }

    private void outgoingRow(Ui ui, Friends.Person p, float x, float y, float w, float h) {
        Draw d = ui.d;
        card(ui, x, y, w, h);
        d.icon("clock", x + 9, y + (h - 11) / 2f, 11, Theme.DIM);
        float nw = d.textWidth(p.name(), 9, Font.BOLD);
        d.textIn(p.name(), x + 26, y, h, 9, Theme.MUTED, Font.BOLD);
        d.textIn(Hammer.t("friends.waiting"), x + 32 + nw, y, h, 7.5f, Theme.DIM, Font.MEDIUM);
        if (ui.button("fr.can." + p.mc(), Hammer.t("friends.cancel"), null, x + w - 76, y + 3, 70, h - 6, Ui.Style.GHOST)) Friends.act("cancel", p.mc());
    }

    private void friendRow(Ui ui, Friends.Friend f, String here, boolean canCall, float x, float y, float w, float h) {
        Draw d = ui.d;
        card(ui, x, y, w, h);
        int dot = switch (f.status()) {
            case "playing" -> Theme.OK;
            case "online" -> 0xFF5CA8FF;
            default -> 0xFF5A5A5A;
        };
        d.circle(x + 14, y + h / 2f, 4, dot);
        float right = x + w - 6;
        // buttons from the right: remove · invite here · join
        boolean confirm = removing.equals(f.mc()) && ui.time - removingAt < 3f;
        if (confirm) {
            if (ui.button("fr.rm2." + f.mc(), Hammer.t("friends.remove_sure"), null, right - 78, y + 3, 78, h - 6, Ui.Style.DANGER)) {
                Friends.act("remove", f.mc());
                removing = "";
            }
            right -= 84;
        } else {
            if (ui.iconButton("fr.rm." + f.mc(), "trash", right - 20, y + 3, 20, Hammer.t("friends.remove"))) {
                removing = f.mc();
                removingAt = ui.time;
            }
            right -= 26;
        }
        if (Chats.status() == Chats.Status.ON) {
            if (ui.iconButton("fr.chat." + f.mc(), "chat", right - 20, y + 3, 20, Hammer.t("chats.write"))) {
                ChatScreen s = new ChatScreen(f.mc());
                s.parent = this;
                Hammer.open(s);
                return;
            }
            right -= 24;
        }
        if (canCall && f.online()) {
            if (ui.button("fr.call." + f.mc(), Hammer.t("friends.call"), "invite", right - 100, y + 3, 100, h - 6, Ui.Style.SECONDARY, !Friends.busy())) Friends.call(f.mc(), here);
            right -= 106;
        }
        String target = !f.server().isEmpty() ? f.server() : f.hosting();
        boolean sameServer = !target.isEmpty() && target.equalsIgnoreCase(here);
        if (!target.isEmpty() && !sameServer) {
            if (ui.button("fr.go." + f.mc(), Hammer.t("friends.join"), "right", right - 78, y + 3, 78, h - 6, Ui.Style.PRIMARY)) join(target);
            right -= 84;
        }
        float tx = x + 26;
        float nameW = Math.min(d.textWidth(f.name(), 9, Font.BOLD), Math.max(40, right - tx - 60));
        d.textIn(d.ellipsis(f.name(), nameW + 1, 9, Font.BOLD), tx, y, h, 9, f.online() ? Theme.TEXT : Theme.MUTED, Font.BOLD);
        String status = switch (f.status()) {
            case "playing" -> sameServer ? Hammer.t("friends.here") : !f.server().isEmpty() ? Hammer.t("friends.on_server", f.server())
                    : !f.hosting().isEmpty() ? Hammer.t("friends.hosting") : Hammer.t("friends.playing");
            case "online" -> Hammer.t("friends.in_launcher");
            default -> f.seen() > 0 ? Hammer.t("friends.seen", ago(f.seen())) : Hammer.t("friends.offline_state");
        };
        float sx = tx + nameW + 8;
        d.textIn(d.ellipsis(status, Math.max(10, right - sx - 6), 7.5f, Font.MEDIUM), sx, y, h, 7.5f, f.status().equals("playing") ? Theme.OK : Theme.DIM, Font.MEDIUM);
    }

    private void join(String server) {
        Hammer.platform().clickSound();
        Hammer.platform().joinServer(server);
    }

    private static void empty(Ui ui, float x, float w, float top, float h, String icon, String title, String sub) {
        Draw d = ui.d;
        d.icon(icon, x + w / 2f - 12, top + h / 2f - 34, 24, Theme.DIM);
        d.textCentered(title, x + w / 2f, top + h / 2f, 10, Theme.MUTED, Font.BOLD);
        if (!sub.isEmpty()) d.textCentered(sub, x + w / 2f, top + h / 2f + 15, 8, Theme.DIM, Font.MEDIUM);
    }

    /** "5 min", "3 godz.", "2 dni" since a time in ms. */
    static String ago(long at) {
        long s = Math.max(0, (System.currentTimeMillis() - at) / 1000);
        if (s < 3600) return Hammer.t("friends.ago_min", Math.max(1, s / 60));
        if (s < 86_400) return Hammer.t("friends.ago_h", s / 3600);
        return Hammer.t("friends.ago_d", s / 86_400);
    }
}
