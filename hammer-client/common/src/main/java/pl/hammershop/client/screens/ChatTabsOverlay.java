package pl.hammershop.client.screens;

import pl.hammershop.client.Hammer;
import pl.hammershop.client.api.Gfx;
import pl.hammershop.client.module.feature.ChatTweaks;
import pl.hammershop.client.ui.Draw;
import pl.hammershop.client.ui.Font;
import pl.hammershop.client.ui.Glass;
import pl.hammershop.client.ui.Input;
import pl.hammershop.client.ui.Theme;
import pl.hammershop.client.ui.Ui;
import pl.hammershop.client.ui.UiState;

import java.util.Collection;
import java.util.Locale;
import java.util.regex.Pattern;

/**
 * Tabs above the chat input while the chat is open: everything, what players wrote, what the server wrote, messages
 * with your nick. The chat shows only the chosen kind; closing the chat goes back to everything.
 */
public final class ChatTabsOverlay {
    public static final int ALL = 0;
    public static final int PLAYERS = 1;
    public static final int SERVER = 2;
    public static final int MENTIONS = 3;
    private static final String[] LABELS = {"chat.tab.all", "chat.tab.players", "chat.tab.server", "chat.tab.mentions"};

    /** Kind bits of a message: a player wrote it / it has your nick. */
    public static final int PLAYER = 1;
    public static final int MENTION = 2;

    /** Our own time in front of a message ("[12:34] "). */
    private static final Pattern TIME = Pattern.compile("^\\[\\d{1,2}:\\d{2}(?::\\d{2})?\\] ");
    /** The game's own player chat: "<Nick> text". */
    private static final Pattern VANILLA = Pattern.compile("^<[A-Za-z0-9_]{1,16}> ");
    /** The sender's part of a server's chat format is short ("[VIP] Nick » text"). */
    private static final int SENDER_MAX = 48;
    /** Tabs sit in the gap between the chat and its input line (GUI pixels). */
    private static final float GAP_BOTTOM = 16;
    private static final float TAB_H = 12;

    private final UiState state = new UiState();
    private final Input noInput = new Input();
    private final float[][] rects = new float[LABELS.length][];
    private int tab = ALL;

    public int tab() {
        return tab;
    }

    /** Back to everything (the chat was closed). */
    public void reset() {
        tab = ALL;
    }

    /** A message of this kind (bits) is shown under the chosen tab. */
    public boolean shows(int kind) {
        return switch (tab) {
            case PLAYERS -> (kind & PLAYER) != 0;
            case SERVER -> (kind & PLAYER) == 0;
            case MENTIONS -> (kind & MENTION) != 0;
            default -> true;
        };
    }

    /**
     * What kind a chat message is (bits {@link #PLAYER}, {@link #MENTION}): a player wrote it when it starts the
     * game's way ("&lt;Nick&gt; ") or a name from the player list (or yours) stands before the first ": " / "»" / " > ".
     */
    public static int kind(String plain, String self, Collection<String> players) {
        if (plain == null) return 0;
        String s = TIME.matcher(plain).replaceFirst("");
        int kind = ChatTweaks.highlights(s, self, pl.hammershop.client.module.Modules.chat != null ? pl.hammershop.client.module.Modules.chat.mentionWords() : null).length > 0 ? MENTION : 0;
        if (VANILLA.matcher(s).find()) return kind | PLAYER;
        int end = separator(s);
        if (end <= 0 || end > SENDER_MAX) return kind;
        String head = s.substring(0, end).toLowerCase(Locale.ROOT);
        if (self != null && hasWord(head, self.toLowerCase(Locale.ROOT))) return kind | PLAYER;
        if (players != null) {
            for (String p : players) {
                if (p != null && p.length() >= 3 && hasWord(head, p.toLowerCase(Locale.ROOT))) return kind | PLAYER;
            }
        }
        return kind;
    }

    private static int separator(String s) {
        int best = -1;
        for (String sep : new String[] {": ", "»", " > ", "→"}) {
            int i = s.indexOf(sep);
            if (i >= 0 && (best < 0 || i < best)) best = i;
        }
        return best;
    }

    private static boolean hasWord(String text, String word) {
        if (word.isEmpty()) return false;
        for (int i = text.indexOf(word); i >= 0; i = text.indexOf(word, i + 1)) {
            int e = i + word.length();
            if ((i == 0 || !wordChar(text.charAt(i - 1))) && (e == text.length() || !wordChar(text.charAt(e)))) return true;
        }
        return false;
    }

    private static boolean wordChar(char c) {
        return Character.isLetterOrDigit(c) || c == '_';
    }

    public void render(Gfx g, float mouseX, float mouseY) {
        Ui ui = new Ui(g, state, noInput, mouseX, mouseY);
        try {
            Draw d = ui.d;
            float s = d.scale();
            float h = TAB_H / s;
            float y = ui.h - (GAP_BOTTOM + TAB_H) / s;
            float x = 2 / s;
            float size = 6.5f / s;
            for (int i = 0; i < LABELS.length; i++) {
                String label = Hammer.t(LABELS[i]);
                float w = d.textWidth(label, size, Font.BOLD) + 10 / s;
                boolean on = i == tab;
                boolean hot = ui.hover(x, y, w, h);
                if (Glass.on()) {
                    Glass.plate(d, x, y, w, h, h / 2f, 1f, on ? Theme.accent() & 0xFFFFFF : -1);
                    if (hot && !on) d.rrect(x, y, w, h, Math.min(h / 2f, Glass.round(h / 2f)), 0x24FFFFFF);
                } else d.rrect(x, y, w, h, h / 2f, on ? Draw.alpha(Theme.accent(), 0.85f) : hot ? 0xCC2A2A2A : 0xAA000000);
                d.textIn(label, x + 5 / s, y, h, size, on ? 0xFFFFFFFF : hot ? Theme.TEXT : Theme.MUTED, Font.BOLD);
                rects[i] = new float[] {x * s, y * s, w * s, h * s};
                x += w + 3 / s;
            }
            ui.end();
        } catch (RuntimeException e) {
            ui.d.unwind();
            throw e;
        }
    }

    /** A click while the tabs show: -1 = not on a tab, 0 = on the chosen one, 1 = another tab (filter the chat again). */
    public int click(float mouseX, float mouseY) {
        for (int i = 0; i < rects.length; i++) {
            float[] r = rects[i];
            if (r == null || mouseX < r[0] || mouseX >= r[0] + r[2] || mouseY < r[1] || mouseY >= r[1] + r[3]) continue;
            Hammer.platform().clickSound();
            if (i == tab) return 0;
            tab = i;
            return 1;
        }
        return -1;
    }
}
