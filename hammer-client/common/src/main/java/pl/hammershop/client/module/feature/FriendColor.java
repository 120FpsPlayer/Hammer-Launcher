package pl.hammershop.client.module.feature;

import pl.hammershop.client.core.Friends;
import pl.hammershop.client.module.Module;
import pl.hammershop.client.module.Setting;

/**
 * „Znajomi na kolorowo”: the nicknames of one's friends (Znajomi, as in the launcher) in a colour of one's own, with a heart before
 * them – on the player list and over their heads. Only where the game itself writes that name, at the place it writes it: a name
 * that is hidden stays hidden, and nobody else sees anything of it.
 */
public final class FriendColor extends Module {
    private final Setting.Color color = color("friend_color", 0xFF6EE7A0, true);
    private final Setting.Bool heart = bool("friend_heart", true);
    private final Setting.Bool tab = bool("friend_tab", true);
    private final Setting.Bool head;

    /** heads: this game lets the name over a player's head be changed. */
    public FriendColor(boolean heads) {
        super("friendcolor", "users", Category.VISUAL, true);
        head = heads ? bool("friend_head", true) : null;
        color.chromaPremium = true;
    }

    /** The colour (RGB) for this account's name – on the player list or over the head – or -1 for as it is. */
    public int of(String account, boolean overHead) {
        if (account == null || !(overHead ? head != null && head.on() : tab.on()) || !Friends.isFriend(account)) return -1;
        return color.argb() & 0xFFFFFF;
    }

    public boolean heart() {
        return heart.on();
    }

    /** Where a nickname stands in the words the game would write („[VIP] Steve” → {6, 11}), null when it does not. */
    public static int[] nick(String shown, String nick) {
        if (nick == null || nick.isEmpty() || shown == null) return null;
        for (int at = shown.indexOf(nick); at >= 0; at = shown.indexOf(nick, at + 1)) {
            int end = at + nick.length();
            if ((at == 0 || !word(shown.charAt(at - 1))) && (end == shown.length() || !word(shown.charAt(end)))) return new int[] {at, end};
        }
        return null;
    }

    private static boolean word(char c) {
        return c == '_' || Character.isLetterOrDigit(c);
    }
}
