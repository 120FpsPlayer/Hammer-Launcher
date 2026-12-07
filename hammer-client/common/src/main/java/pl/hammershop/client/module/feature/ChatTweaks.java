package pl.hammershop.client.module.feature;

import pl.hammershop.client.module.Module;
import pl.hammershop.client.module.Setting;

import java.time.LocalTime;
import java.time.format.DateTimeFormatter;

/**
 * Chat helpers: the time in front of every message (click it to copy the message), a much longer history, the same
 * message again shown once with "(x3)", your own nick lit up (with a short sound) when somebody writes it, and tabs
 * that show only what players wrote, only the server, or only messages with your nick.
 */
public final class ChatTweaks extends Module {
    private static final DateTimeFormatter SHORT = DateTimeFormatter.ofPattern("HH:mm");
    private static final DateTimeFormatter LONG = DateTimeFormatter.ofPattern("HH:mm:ss");

    private final Setting.Bool timestamps = bool("timestamps", true);
    private final Setting.Bool seconds = bool("seconds", false);
    private final Setting.Bool copy = bool("click_to_copy", true);
    private final Setting.Bool history = bool("long_history", true);
    private final Setting.Bool stack = bool("stack_duplicates", true);
    private final Setting.Bool mention = bool("mention_highlight", true);
    private final Setting.Bool mentionSound = bool("mention_sound", true);
    private final Setting.Bool tabs = bool("tabs", true);

    public ChatTweaks() {
        super("chat", "chat", Category.GAMEPLAY, false);
    }

    /** "[12:34] " for a message that arrives now, or null when the time is switched off. */
    public String prefix() {
        if (!timestamps.on()) return null;
        return "[" + LocalTime.now().format(seconds.on() ? LONG : SHORT) + "] ";
    }

    public boolean clickToCopy() {
        return copy.on();
    }

    public boolean longHistory() {
        return history.on();
    }

    public boolean stackDuplicates() {
        return stack.on();
    }

    public boolean highlightMentions() {
        return mention.on();
    }

    /** Tabs above the chat input: everything / players / server / mentions of you. */
    public boolean tabs() {
        return tabs.on();
    }

    public boolean mentionSound() {
        return mention.on() && mentionSound.on();
    }

    /**
     * Where somebody else writes your nick in a message: {start, end} pairs, or an empty array. A message you sent
     * yourself ("<Nick> …", "[VIP] Nick: …", "Nick » …") mentions nobody. Whole words only, any letter case.
     */
    public static int[] mentions(String plain, String self) {
        if (plain == null || self == null || self.length() < 3) return new int[0];
        String low = plain.toLowerCase(java.util.Locale.ROOT);
        String name = self.toLowerCase(java.util.Locale.ROOT);
        int[] found = new int[8];
        int n = 0;
        int from = 0;
        boolean first = true;
        while (n < found.length) {
            int i = low.indexOf(name, from);
            if (i < 0) break;
            int end = i + name.length();
            from = end;
            if (!boundary(low, i - 1) || !boundary(low, end)) continue;
            if (first && sender(plain, i, end)) return new int[0];
            first = false;
            found[n++] = i;
            found[n++] = end;
        }
        return java.util.Arrays.copyOf(found, n);
    }

    private static boolean boundary(String s, int i) {
        if (i < 0 || i >= s.length()) return true;
        char c = s.charAt(i);
        return !(Character.isLetterOrDigit(c) || c == '_');
    }

    /** The nick at [start, end) is the message's author: nothing but ranks and brackets before it, a separator after. */
    private static boolean sender(String plain, int start, int end) {
        String before = plain.substring(0, start);
        if (before.indexOf(':') >= 0 || before.indexOf('»') >= 0 || before.length() > 40) return false;
        if (before.endsWith("<")) return true;
        int j = end;
        while (j < plain.length() && (plain.charAt(j) == ' ' || plain.charAt(j) == ']' || plain.charAt(j) == ')')) j++;
        if (j >= plain.length()) return false;
        char c = plain.charAt(j);
        return c == ':' || c == '»' || c == '>' || c == '›' || c == '|' || c == '→' || c == '-';
    }
}
