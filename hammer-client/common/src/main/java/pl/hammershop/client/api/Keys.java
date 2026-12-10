package pl.hammershop.client.api;

/** Key bindings of Hammer Client (players change them in the panel or in the game's Controls). GLFW key codes. */
public enum Keys {
    MENU("menu", 344),       // right Shift
    ZOOM("zoom", 67),        // C
    FREELOOK("freelook", 342), // left Alt
    STOPWATCH("stopwatch", -1),
    HUD("hud", -1),
    WAYPOINTS("waypoints", 66), // B
    FRIENDS("friends", -1),
    EMOTES("emotes", 72), // H – hold for the emote wheel; G is the game's own quick actions since 1.21.6
    AUTOWALK("autowalk", 89), // Y – Auto Walk: start / stop (free in vanilla)
    MAP("map", 77), // M – the world map (free in vanilla)
    CHUNKS("chunks", -1), // Chunk borders on / off
    STREAMER("streamer", -1); // Streamer mode on / off

    public final String id;
    public final int defaultKey;

    Keys(String id, int defaultKey) {
        this.id = id;
        this.defaultKey = defaultKey;
    }

    /** The binding's id in {@link Platform#keyBinds()}. */
    public String binding() {
        return "key.hammerclient." + id;
    }
}
