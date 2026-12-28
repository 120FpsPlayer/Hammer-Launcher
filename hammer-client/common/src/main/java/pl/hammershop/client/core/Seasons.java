package pl.hammershop.client.core;

import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Which season („Sezon” – thirty levels a month, won by playing) a look comes from. Its id says so: s1phoenix, title_s1smith,
 * entrance_s2blizzard, spray_s3kraken; an item skin carries the season's own name instead (sword_phoenix). Such a thing is
 * won in its month and stays for good – so it counts only while the launcher lists it as the player's own ("unlocked"):
 * Hammer+ never lends it ({@link Config#plusCovers}) and nothing here offers it to who does not have it.
 */
public final class Seasons {
    /** The end of an item skin's id → its season (hammershop-bot/src/web/seasonthings.js; SeasonsTest compares). */
    private static final Map<String, Integer> SKINS = Map.of("phoenix", 1, "frostheart", 2, "abyss", 3);
    private static final Pattern ID = Pattern.compile("(?:title_|entrance_|spray_)?s([1-9][0-9]{0,2})[a-z][a-z0-9]*");

    private Seasons() {
    }

    /** The season this thing of this slot comes from, 0 for every other thing. */
    public static int of(String slot, String id) {
        if (id == null) return 0;
        if (ItemSkins.SLOTS.contains(slot)) return id.startsWith(slot + "_") ? SKINS.getOrDefault(id.substring(slot.length() + 1), 0) : 0;
        Matcher m = ID.matcher(id);
        return m.matches() ? Integer.parseInt(m.group(1)) : 0;
    }
}
