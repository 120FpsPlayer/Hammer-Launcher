package pl.hammershop.client.api;

import java.util.List;

/** Live facts about the running game, read by the modules. Everything is safe to call outside a world. */
public interface Game {
    boolean inWorld();

    int fps();

    String playerName();

    double x();

    double y();

    double z();

    /** Yaw in degrees (Minecraft convention: 0 = south, 90 = west). */
    float yaw();

    float pitch();

    /** Localised biome name at the player, or "". */
    String biome();

    /** Latency in ms, or -1 in singleplayer / unknown. */
    int ping();

    /** Server address, or "" in singleplayer. */
    String server();

    long dayTime();

    float health();

    float maxHealth();

    int food();

    float saturation();

    int hurtTime();

    boolean sprinting();

    boolean sneaking();

    /** Block light at the player's feet (0–15). */
    int light();

    List<Effect> effects();

    /** Helmet, chestplate, leggings, boots, main hand, off hand – empty slots included. */
    List<Item> equipment();

    /** The 36 inventory slots (0–8 hotbar, then the three rows), empty slots included. */
    List<Item> inventory();

    /** Total armour points of the player (0–20). */
    int armor();

    /** Extra (yellow) hearts in half-heart points. */
    float absorption();

    /** The mob or player under the crosshair, or null. */
    Target target();

    /**
     * What anybody can see on {@link #target}: a player's own skin (a texture for {@link Gfx#mesh}, "namespace:path", or null for a
     * mob) with or without its hat layer, and what is worn and held – helmet, chestplate, leggings, boots, main hand, off
     * hand, empty places included. Only the things themselves: how worn out or enchanted they are is nobody's business.
     */
    record Seen(String skin, boolean hat, List<Item> worn) {
    }

    /** null when there is no target, or this game version does not tell. */
    default Seen seen() {
        return null;
    }

    /** Localised name of the block under the crosshair, or "". */
    String block();

    /** Where the camera is and where it looks this frame (third person included). */
    double cameraX();

    double cameraY();

    double cameraZ();

    float cameraYaw();

    float cameraPitch();

    /** "minecraft:overworld", "minecraft:the_nether" … or "" outside a world. */
    String dimension();

    /** What waypoints are kept under: the server address, or "sp:" + the world's name in singleplayer; "" outside a world. */
    String worldKey();

    boolean singleplayer();

    /**
     * A singleplayer world opened to other players (Open to LAN, „Graj ze znajomymi”): they are in it, so the player
     * list, the emotes and the badges work as on a server.
     */
    default boolean sharedWorld() {
        return false;
    }

    /** Alone in a singleplayer world nobody else can join: nothing to tell other players or to ask about them. */
    default boolean alone() {
        return singleplayer() && !sharedWorld();
    }

    /** The player's account id as 32 hex digits, or "" when unknown. */
    String playerUuid();

    int xpLevel();

    /** Progress to the next level, 0–1. */
    float xpProgress();

    /** Air left and a full breath, in game ticks (20 per second). */
    int air();

    int maxAir();

    /** The real weather of the world (not what the "clear sky" module shows): 0 = clear, 1 = rain or snow, 2 = thunderstorm. */
    int weather();

    /** Account ids (32 hex digits) of the players on the server's list (Tab); empty outside a server. */
    List<String> onlinePlayers();

    /** Account ids (32 hex digits) of the players drawn within `radius` blocks, nearest first (yourself not included). */
    default List<String> nearbyPlayers(double radius) {
        return List.of();
    }

    /**
     * The players drawn within `radius` blocks (yourself not included), nearest first: their account (32 hex digits, as
     * {@link #nearbyPlayers}), nickname and where their feet are – for picking whom to invite to a duo emote.
     */
    default List<Nearby> playersAround(double radius) {
        return List.of();
    }

    /** One of {@link #playersAround}. */
    record Nearby(String uuid, String name, double x, double y, double z) {
    }

    /** Names of the players on the server's list (Tab); empty outside a server. */
    default List<String> onlinePlayerNames() {
        return List.of();
    }

    /** How far the next hit is charged, 0–1 (1 = full strength). */
    float attackCharge();

    /** How hard it rains on the camera right now (0 … 1): 0 under a roof, under water, in snow or in dry weather. */
    default float rainOnCamera() {
        return 0;
    }

    /** How hard it snows on the camera right now (0 … 1). */
    default float snowOnCamera() {
        return 0;
    }

    /** Flying right now: gliding on an elytra or in creative / spectator flight (the session's "flown" distance). */
    default boolean flying() {
        return false;
    }

    /** A menu that covers the game is open in a world (the pause menu, the options) – „Mniej FPS w menu”. */
    default boolean menuOpen() {
        return false;
    }

    /** Names of the resource packs that are on, the top one first, without the game's own ones. */
    default List<String> resourcePacks() {
        return List.of();
    }

    record Target(String name, float health, float maxHealth, double distance, boolean player) {
    }

    record Effect(String name, int amplifier, int ticks, boolean infinite, int rgb, boolean beneficial) {
    }

    /** `handle` goes back to {@link Gfx#item}. */
    record Item(Object handle, String id, String name, int count, int damage, int maxDamage) {
        public static final Item EMPTY = new Item(null, "", "", 0, 0, 0);

        public boolean empty() {
            return handle == null || count <= 0;
        }

        public boolean damageable() {
            return maxDamage > 0;
        }

        public int left() {
            return maxDamage - damage;
        }
    }
}
