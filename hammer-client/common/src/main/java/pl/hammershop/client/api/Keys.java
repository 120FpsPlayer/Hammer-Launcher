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
    STREAMER("streamer", -1), // Streamer mode on / off
    PHOTO("photo", 295), // F6 – photo mode (free in vanilla)
    SESSION("session", 74), // J – the card „Twoja sesja” (free in vanilla)
    TODO("todo", 75), // K – the to-do list (free in vanilla)
    TIMER("timer", -1), // Minutnik: start / pause
    DUO("duo", 85), // U – accept a duo emote invite (free in vanilla and in Hammer)
    REACTIONS("reactions", 90), // Z – the reactions over the head (free in vanilla and in Hammer)
    CHAT("chat", 78), // N – the chat with friends (free in vanilla and in Hammer)
    PING("ping", 88), // X – a ping where one looks: a tap „tutaj”, holding it the wheel (creative's hotbars aside, free in vanilla)
    CLIP("clip", 297), // F8 – „Klipy”: the last seconds as a video (free in vanilla)
    SPRAY("spray", 86); // V – graffiti: a tap sprays, holding it opens the picker (free in vanilla and in Hammer)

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
