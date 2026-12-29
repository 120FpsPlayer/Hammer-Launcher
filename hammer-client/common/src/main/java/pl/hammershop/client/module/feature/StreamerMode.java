package pl.hammershop.client.module.feature;

import pl.hammershop.client.core.Lang;
import pl.hammershop.client.module.HudCanvas;
import pl.hammershop.client.module.HudModule;
import pl.hammershop.client.module.Setting;
import pl.hammershop.client.ui.Draw;

import java.util.Locale;
import java.util.regex.Pattern;

/**
 * Streamer mode – for recording and live streams: your nick in the chat and the player list becomes a name you pick,
 * the server address and your coordinates (Hammer HUD and F3) are hidden, and private messages show as „hidden”. A
 * small red „STREAMER” note on screen reminds you it is on (switch it off in the settings). A key switches it.
 */
public final class StreamerMode extends HudModule {
    /** "[Nick -> me] …", "(me → Nick) …": how server plugins show private messages. */
    private static final Pattern PRIVATE = Pattern.compile("^\\s*[\\[(]\\s*[^\\s\\])]{1,32}\\s*(?:->|→|➜|»|>>|⇒)\\s*[^\\s\\])]{1,32}\\s*[\\])]");

    private final Setting.Bool nick = bool("streamer_nick", true);
    private final Setting.Text alias = text("streamer_alias", "", "streamer_alias_hint");
    private final Setting.Bool server = bool("streamer_server", true);
    private final Setting.Bool coords = bool("streamer_coords", true);
    private final Setting.Bool messages = bool("streamer_messages", true);
    private final Setting.Bool badge = bool("streamer_badge", true);

    public StreamerMode() {
        super("streamer", "streamer", Category.GAMEPLAY, false, Anchor.TOP_CENTER);
        order = 0;
    }

    public boolean hideNick() {
        return nick.on();
    }

    /** The name shown instead of your nick. */
    public String alias() {
        String a = alias.get().trim();
        return a.isEmpty() ? Lang.t("streamer.me") : a;
    }

    /** The name the player typed for the stream, "" when none (the chat and the player list then say „Ja”). */
    public String pickedAlias() {
        return alias.get().trim();
    }

    /**
     * The player's own name as Hammer's own screens print it (the „Twoja sesja” card and its saved picture): the nick –
     * or, while streamer mode hides the nick, the name picked for the stream, and nothing ("") when none was picked.
     * Never the real nick while it is hidden.
     */
    public static String ownName(String nick, boolean hidden, String alias) {
        if (hidden) return alias == null ? "" : alias.trim();
        return nick == null ? "" : nick.trim();
    }

    public boolean hideServer() {
        return server.on();
    }

    public boolean hideCoords() {
        return coords.on();
    }

    public boolean hideMessages() {
        return messages.on();
    }

    /** The text with every whole-word `nick` (any letter case) replaced by `alias`; the same text when there is none. */
    public static String replaceNick(String text, String nick, String alias) {
        if (text == null || nick == null || nick.length() < 3 || alias == null) return text;
        String low = text.toLowerCase(Locale.ROOT);
        String name = nick.toLowerCase(Locale.ROOT);
        int i = low.indexOf(name);
        if (i < 0) return text;
        StringBuilder out = new StringBuilder(text.length());
        int from = 0;
        while (i >= 0) {
            int end = i + name.length();
            if (word(low, i - 1) || word(low, end)) {
                i = low.indexOf(name, i + 1);
                continue;
            }
            out.append(text, from, i).append(alias);
            from = end;
            i = low.indexOf(name, end);
        }
        return from == 0 ? text : out.append(text, from, text.length()).toString();
    }

    private static boolean word(String s, int i) {
        if (i < 0 || i >= s.length()) return false;
        if (i > 0 && s.charAt(i - 1) == '§') return false; // the letter of a colour code, as old plugins write them: „§aNick”
        char c = s.charAt(i);
        return Character.isLetterOrDigit(c) || c == '_';
    }

    /**
     * Whether a chat line is a private message: the game's own ("Nick whispers to you: …", `key` is its translation
     * key) or a server plugin's "[Nick -> me] …".
     */
    public static boolean privateMessage(String plain, String key) {
        if (key != null && key.startsWith("commands.message.display.")) return true;
        return plain != null && PRIVATE.matcher(plain.indexOf('§') < 0 ? plain : plain.replaceAll("§.", "")).find(); // (old plugins write colour codes into the text)
    }

    @Override
    protected void draw(HudCanvas c) {
        if (!badge.on() && !c.editor) return;
        String text = Lang.t("streamer.badge");
        float pulse = 0.65f + 0.35f * (float) Math.sin(System.currentTimeMillis() / 400.0);
        if (c.glass()) {
            c.banner(text, "streamer", 0xFFFF7A86, 0xFFFFE9EB, 0x9E1226, 0xA0300C10, pulse);
            return;
        }
        float w = c.textWidth(text) + 18;
        c.d.rrect(0, 0, w, 13, 3, 0xA0300C10);
        c.d.circle(7, 6.5f, 2.6f, Draw.alpha(0xFFFF4D5E, pulse));
        c.text(text, 13, 2.5f, 0xFFFFD6DA, true);
        c.size(w, 13);
    }
}
