package pl.hammershop.client.core;

import com.google.gson.JsonObject;

import java.util.List;

/**
 * „Wejście z efektem”: who has just joined and how (the effect at the feet of a player who joins the server).
 * The players around learn it from the poll of the emotes ({@link Emotes}: its answer's "entrances"
 * {"&lt;uuid&gt;": {"entrance": "…", "ago": 800}}).
 */
public final class Entrances {
    private Entrances() {
    }

    /** Others' ones are worth asking about (the poll runs for them alone too). */
    public static boolean showOthers() {
        return false;
    }

    /** The poll's "entrances" (null when the answer has none): everyone asked about and not in it has none now. */
    static void accept(List<String> asked, JsonObject answer, long now) {
    }

    /** Forgets everything (the tests start clean). */
    public static void clear() {
    }
}
