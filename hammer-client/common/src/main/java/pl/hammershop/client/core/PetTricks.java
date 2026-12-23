package pl.hammershop.client.core;

import com.google.gson.JsonObject;

import java.util.List;

/**
 * Sztuczki zwierzaka: what other players' pets do on their owner's word.
 * The players around learn it from the poll of the emotes ({@link Emotes}: its answer's "tricks"
 * {"&lt;uuid&gt;": {"trick": "…", "ago": 800}}).
 */
public final class PetTricks {
    private PetTricks() {
    }

    /** Others' ones are worth asking about (the poll runs for them alone too). */
    public static boolean showOthers() {
        return false;
    }

    /** The poll's "tricks" (null when the answer has none): everyone asked about and not in it has none now. */
    static void accept(List<String> asked, JsonObject answer, long now) {
    }

    /** Forgets everything (the tests start clean). */
    public static void clear() {
    }
}
