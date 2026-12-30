package pl.hammershop.client.core;

import java.util.HashMap;
import java.util.Map;

/**
 * „Szybka / Dokładna / Bajeczna” without the parts that close the game. Since 1.21.11 the game's own graphics presets also set
 * how far one sees – 16 chunks with „Dokładna”, 32 with „Bajeczna” – and load every texture anew, all in one click while the
 * world is there; and the game puts the preset on once more at each start. On a card inside the processor that was the end of
 * the game: no memory left (VK_ERROR_OUT_OF_DEVICE_MEMORY, seen with a card made 640 MB small), or a driver that gives up
 * without a word (30 December, Intel UHD 620 on 26.3).
 *
 * <p>So on every computer a preset may bring the distances down, as „Szybka” does, and back to what the player had, never
 * beyond. With only a card inside the processor (the launcher says so) it also leaves the textures alone and does not switch
 * the „improved transparency” on. All of these stay the player's to set, each with its own row beside the preset.
 */
public final class PresetGuard {
    public static final String VIEW = "renderDistance";
    public static final String SIMULATION = "simulationDistance";
    public static final String TRANSPARENCY = "improvedTransparency";
    /** Anything that makes the game put its textures together anew. */
    public static final String TEXTURES = "textures";

    /** The one the running game asks. */
    public static final PresetGuard GAME = new PresetGuard();

    /** Per distance: what the player had, and what the last preset made of it. */
    private final Map<String, int[]> last = new HashMap<>();

    /**
     * What a preset may put into an option that says {@code now}, when it wants {@code next}.
     *
     * @param inside the computer has only the card inside its processor
     */
    public Object keep(String option, boolean inside, Object now, Object next) {
        return switch (option) {
            case VIEW, SIMULATION -> distance(option, now, next);
            case TRANSPARENCY -> inside && Boolean.TRUE.equals(next) ? now : next;
            case TEXTURES -> inside ? now : next;
            default -> next;
        };
    }

    private Object distance(String id, Object now, Object next) {
        if (!(now instanceof Integer have) || !(next instanceof Integer want)) return next;
        int[] before = last.get(id);
        int own = before != null && before[1] == have ? before[0] : have; // changed by hand since → that is the player's own now
        int put = Math.min(own, want);
        last.put(id, new int[]{own, put});
        return put;
    }
}
