package pl.hammershop.client.core;

import pl.hammershop.client.Hammer;
import pl.hammershop.client.api.Keys;
import pl.hammershop.client.api.Platform;

import java.util.ArrayList;
import java.util.List;

/**
 * Our keys next to those of other mods. Ours read the keyboard themselves, so a key two mods want does both things at
 * once: with Zoomify F6 opened photo mode and hid the HUD, with voice chat M opened the map and muted the microphone, with
 * Xaero's Minimap seven keys were like that. Whoever adds such a mod wants its keys – so ours step aside: once for each
 * key, and only while the player has not picked one of their own. The chat says where they went.
 */
public final class SharedKeys {
    /**
     * In this order they get the free keys. Not here: the panel (right Shift – every guide says so, and it is the way to
     * the list of keys) and graffiti, which sees to itself ({@link Sprays}).
     */
    private static final Keys[] MOVABLE = {
        Keys.EMOTES, Keys.MAP, Keys.WAYPOINTS, Keys.ZOOM, Keys.PHOTO, Keys.REACTIONS, Keys.FREELOOK, Keys.AUTOWALK, Keys.DUO, Keys.SESSION, Keys.TODO, Keys.CHAT, Keys.PING, Keys.CLIP,
        Keys.MUSIC_PLAY, Keys.MUSIC_NEXT, Keys.MUSIC_PREVIOUS, Keys.MUSIC_LOUDER, Keys.MUSIC_QUIETER,
        Keys.MEASURE, Keys.REPLAY, Keys.PLAN_UP, Keys.PLAN_DOWN,
    };

    private static boolean checked;

    private SharedKeys() {
    }

    /** 20 times per second; looks once, when the player is in a world and can read the chat. */
    public static void tick(Platform p) {
        if (checked || p == null || !p.game().inWorld() || !p.inGameFocus()) return;
        checked = true;
        Config c = Hammer.config();
        if (c == null) return;
        if (c.keysMoved == null) c.keysMoved = new ArrayList<>(); // (a file edited by hand)
        List<String> told = new ArrayList<>();
        for (Keys key : MOVABLE) {
            if (c.keysMoved.contains(key.id)) continue;
            String[] moved = p.freeKey(key.id, true);
            if (moved == null) continue;
            c.keysMoved.add(key.id);
            told.add(Hammer.t("keys.moved.one", moved[3], moved[1], moved[2]));
        }
        if (told.isEmpty()) return;
        c.markDirty();
        p.localChat(Hammer.t("keys.moved", String.join(", ", told)));
    }

    /** The tests start clean. */
    static void clear() {
        checked = false;
    }
}
