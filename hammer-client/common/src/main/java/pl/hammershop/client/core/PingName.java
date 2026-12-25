package pl.hammershop.client.core;

import java.util.Locale;

/**
 * „Mój serwer” under its own name (moj-survival.hammerclient.com) in the server list. The name is only a signpost: DNS
 * sends the game on to the player's playit.gg address, and playit.gg knows whose server is meant by the name the game says
 * first. Joining, the game says the address it was sent to – asking for the ping it says what the player typed (up to
 * 26.3; from 26.4 it says the first one there too), which playit.gg has never heard of: the list read „Can't connect to
 * server” for a server that could be joined. So for our names the ping says what joining says.
 */
public final class PingName {
    private static final String OURS = ".hammerclient.com";

    private PingName() {
    }

    /** @return true when the ping of the address the player typed has to name the address it leads to */
    public static boolean leadsOn(String typed) {
        if (typed == null) return false;
        String host = typed.trim().toLowerCase(Locale.ROOT);
        if (host.endsWith(".")) host = host.substring(0, host.length() - 1);
        return host.length() > OURS.length() && host.endsWith(OURS);
    }

    /** The name for the ping: `typed`, or for our names the one DNS led to (null: it led nowhere). */
    public static String name(String typed, String resolved) {
        return resolved != null && !resolved.isEmpty() && leadsOn(typed) ? resolved : typed;
    }
}
