package pl.hammershop.client.module.hud;

import pl.hammershop.client.Hammer;
import pl.hammershop.client.api.Keys;
import pl.hammershop.client.core.Chats;
import pl.hammershop.client.core.Lang;
import pl.hammershop.client.module.HudCanvas;
import pl.hammershop.client.module.HudModule;
import pl.hammershop.client.module.Setting;
import pl.hammershop.client.ui.Draw;
import pl.hammershop.client.ui.Font;
import pl.hammershop.client.ui.Theme;

import java.util.List;

/**
 * „Wiadomości znajomych”: a small card on the screen when a friend writes – who, what, and the key that opens the chat to
 * answer. It waits while another window is in front or a menu is open: its seconds run only while the player really plays.
 */
public final class FriendChat extends HudModule {
    static final float W = 184;
    private static final float FADE = 0.35f;

    private final Setting.Slider seconds = slider("chatnote_seconds", 7f, 3f, 20f, 1f, "s");
    private final Setting.Bool text = bool("chatnote_text", true);
    private final Setting.Bool sound = bool("chatnote_sound", true);

    private Chats.Note shown;
    /** Ticks the shown card was really in front of the player. */
    private int seen;
    private long rang;

    public FriendChat() {
        super("friendchat", "chat", Category.GAMEPLAY, true, Anchor.TOP_RIGHT);
        order = 90; // the last of its corner: nothing else moves when a card comes
    }

    @Override
    public String note() {
        return Lang.t("module.friendchat.note", Hammer.platform().keyName(Keys.CHAT.id));
    }

    @Override
    public void tick() {
        Chats.Note n = Chats.note();
        if (n != shown) {
            shown = n;
            seen = 0;
            long now = System.currentTimeMillis();
            if (n != null && sound.on() && now - rang > 4000) { // a talk is not a row of bells
                rang = now;
                Hammer.platform().pingSound();
            }
        }
        if (n == null || !Hammer.platform().inGameFocus()) return;
        if (++seen > seconds.value() * 20) Chats.noteSeen();
    }

    /** What the card says of a message: nothing of it while streamer mode hides private messages. */
    static String[] words(Chats.Note n, boolean text, boolean hidden) {
        if (hidden) return new String[] {Lang.t("chats.note.hidden"), ""};
        String who = n.group().isEmpty() ? n.from() : n.from() + " · " + n.group();
        return new String[] {who, n.join() ? Lang.t("chats.note.join") : text ? n.text().replace('\n', ' ') : Lang.t("chats.note.new")};
    }

    @Override
    protected void draw(HudCanvas c) {
        Chats.Note n = shown;
        if (n == null && c.editor) n = new Chats.Note("", Lang.t("chats.sample.name"), "", Lang.t("chats.sample.text"), false, 0);
        if (n == null) return;
        float life = seconds.value(), t = seen / 20f;
        float a = c.editor ? 1f : Math.min(1f, Math.min(t / FADE + 0.15f, Math.max(0f, (life - t) / FADE)));
        String key = Hammer.platform().keyBound(Keys.CHAT.id) || c.editor ? Lang.t("chats.note.key", Hammer.platform().keyName(Keys.CHAT.id)) : "";
        card(c.d, n, a, Chats.notes(), key);
        c.size(W, height(c.d, n, key));
    }

    private float height(Draw d, Chats.Note n, String key) {
        return 26 + lines(d, n).size() * 10 + (key.isEmpty() ? 2 : 11);
    }

    private List<String> lines(Draw d, Chats.Note n) {
        String said = words(n, text.on(), hidden())[1];
        return said.isEmpty() ? List.of() : d.wrap(said, W - 40, 8, Font.MEDIUM, 2);
    }

    private static boolean hidden() {
        var s = Hammer.streamer();
        return s != null && s.hideMessages();
    }

    /** The card itself, its corner at (0, 0), at opacity `a`. */
    private void card(Draw d, Chats.Note n, float a, int waiting, String key) {
        List<String> lines = lines(d, n);
        float h = height(d, n, key);
        d.shadow(0, 0, W, h, 10, Draw.alpha(0xFF000000, 0.4f * a));
        d.panel(0, 0, W, h, 8, Draw.alpha(0xFF140E08, 0.9f * a), Draw.alpha(Theme.accent(), 0.45f * a));
        d.rrect(8, 8, 20, 20, 6, Draw.alpha(Theme.accent(), 0.2f * a));
        d.icon("chat", 13, 13, 10, Draw.alpha(Theme.accentLight(), a));
        String more = waiting > 1 ? "+" + (waiting - 1) : "";
        d.text(d.ellipsis(words(n, true, hidden())[0], W - 44 - (more.isEmpty() ? 0 : 18), 8.5f, Font.BOLD), 34, 8, 8.5f, Draw.alpha(Theme.TEXT, a), Font.BOLD);
        if (!more.isEmpty()) d.textRight(more, W - 9, 8.5f, 7.5f, Draw.alpha(Theme.accentLight(), a), Font.BOLD);
        float y = 20;
        for (String line : lines) {
            d.text(line, 34, y, 8, Draw.alpha(Theme.MUTED, a), Font.MEDIUM);
            y += 10;
        }
        d.text(d.ellipsis(key, W - 44, 7, Font.MEDIUM), 34, h - 14, 7, Draw.alpha(Theme.DIM, a), Font.MEDIUM);
    }

    /** On our menus, where there is no HUD: the same card in the top right corner of a screen `w` wide, under what stands there. */
    public void overMenu(Draw d, float w, float top) {
        Chats.Note n = shown;
        if (n == null || System.currentTimeMillis() - n.at() > seconds.value() * 1000L) return;
        d.push();
        d.translate(w - W - 14, top);
        card(d, n, 1f, Chats.notes(), ""); // (the key works in the game only)
        d.pop();
    }
}
