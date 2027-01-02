package pl.hammershop.client.preview;

import pl.hammershop.client.api.Game;
import pl.hammershop.client.api.Platform;
import pl.hammershop.client.ui.UiScreen;

import java.nio.file.Path;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/** A pretend game for previews and tests. */
public final class FakePlatform implements Platform, Game {
    public final Path dir;
    public boolean inWorld = true;
    public UiScreen shown;
    public final List<String> opened = new ArrayList<>();
    public final Map<String, Object> options = new HashMap<>();
    public String language = "pl_pl";
    public int camera;

    public FakePlatform(Path dir) {
        this.dir = dir;
    }

    public String minecraftVersion() { return "26.3"; }
    public Path configDir() { return dir; }
    /** What a newer game's own option for a full screen without a frame says; null: this game has none. */
    public Boolean bareByGame;
    public Boolean ownBorderless() { return bareByGame; }
    public String language() { return language; }
    public Game game() { return this; }
    public void show(UiScreen screen) { shown = screen; }
    public UiScreen shown() { return shown; }
    /** The keys held down now (the wheels: hold, point, let go). */
    public final java.util.Set<String> heldKeys = new java.util.HashSet<>();
    public boolean keyDownNow(String id) { return heldKeys.contains(id); }
    /** The HUD hidden as with F1, the colour filter over the world, pictures taken and the quiet sounds played. */
    public boolean hudHidden;
    public int filter;
    public int shots;
    public final List<Integer> softSounds = new ArrayList<>();
    /** The block looked at {x, y, z, dx, dy, dz}, null: none (Platform.aimedBlock). */
    public int[] aimedAt;
    public boolean aimedBlock(int[] out, double reach) {
        if (aimedAt == null) return false;
        System.arraycopy(aimedAt, 0, out, 0, 6);
        return true;
    }
    public pl.hammershop.client.core.Replay.Stage stage;
    public pl.hammershop.client.core.Replay.Stage replayStage() { return stage; }
    public final List<Enchanted> enchanted = new ArrayList<>();
    public List<Enchanted> enchantedItems() { return enchanted; }
    public boolean enchantFits(Object stack, String id) { return true; }
    public final List<String> actionBars = new ArrayList<>();
    public boolean hudHidden() { return hudHidden; }
    public void setHudHidden(boolean hidden) { hudHidden = hidden; }
    public void photoFilter(int index) { filter = index; }
    public void screenshot(java.util.function.Consumer<String> done) { shots++; done.accept("Zapisano zrzut ekranu jako 2026-12-14_18.00.00.png"); }
    public void softSound(int kind) { softSounds.add(kind); }
    /** The block looked at ({x, y, z}); null = none in reach. */
    public double[] aimed;
    public int[] picture; // how big the game's picture is, null: nobody knows
    public boolean aimBlock(double[] out, double reach) {
        if (aimed == null) return false;
        System.arraycopy(aimed, 0, out, 0, 3);
        return true;
    }
    public void actionBar(String text) { actionBars.add(text); }
    public void showVanilla(Vanilla which, UiScreen back) { opened.add("vanilla:" + which); }
    /** Why the game would keep the player out of Realms (null = it would not). */
    public String realmsBlocked;
    public String realmsBlocked() { return realmsBlocked; }
    /** The game's server list as the Hammer server screen sees it (null = a game version without it). */
    public FakeServers servers = new FakeServers();
    public Servers servers() { return servers; }
    /** The game's pause menu behind „Menu gry” (null = a game version without it). */
    public FakePause pause = new FakePause();
    public PauseBook pauseBook() { return pause; }
    public final java.util.Set<String> unboundKeys = new java.util.HashSet<>();
    public boolean keyBound(String id) { return !unboundKeys.contains(id); }
    /** The game's world list as the Hammer worlds screen sees it (null = a game version without it). */
    public FakeWorlds worlds = new FakeWorlds();
    public Worlds worlds() { return worlds; }
    /** The game's Realms list as the Hammer Realms screen sees it (null = a game version without it, as most are). */
    public FakeRealms realms;
    public RealmBook realms() { return realms; }
    /** The game's options as the Hammer options screen sees them (null = a game version without it). */
    public FakeOptions gameOptions = new FakeOptions(false).sample();
    public OptionBook options() { return gameOptions; }
    /** Features switched off for a test (a game version that lacks them). */
    public final java.util.Set<Feature> missing = java.util.EnumSet.noneOf(Feature.class);
    public boolean supports(Feature feature) { return !missing.contains(feature); }
    public void quit() { opened.add("quit"); }
    public void openUrl(String url) { opened.add(url); }
    public void clickSound() { }
    /** Lines the player would see in their own chat, and how many pings sounded. */
    public final List<String> chat = new ArrayList<>();
    public int pings;
    public void localChat(String text) { chat.add(text); }
    public void pingSound() { pings++; }
    public String clip = "schowek";
    public String clipboard() { return clip; }
    /** The game's pictures („Kuźnia stylów”); null = they cannot be reached. */
    public Textures textures;
    public Textures textures() { return textures; }
    public String copied;
    public void setClipboard(String text) { copied = text; }
    /** The game's sign-in (null: none) and the servers a click joined. */
    public String token;
    public String accessToken() { return token; }
    public final List<String> joined = new ArrayList<>();
    public void joinServer(String address) { joined.add(address); }
    public boolean keyHeld(String id) { return heldKeys.contains(id); }
    /** Keys pressed once since the last tick – each press is read once, as the game's consumeClick(). */
    public final java.util.Set<String> pressed = new java.util.HashSet<>();
    public boolean keyPressed(String id) { return pressed.remove(id); }
    public String keyName(String id) { return switch (id) { case "menu" -> "Prawy Shift"; case "zoom" -> "C"; case "freelook" -> "Lewy Alt"; case "waypoints" -> "B"; case "emotes" -> "H"; case "autowalk" -> "Y"; case "photo" -> "F6"; case "session" -> "J"; case "todo" -> "K"; case "duo" -> "U"; case "reactions" -> "Z"; case "spray" -> "V"; case "map" -> "M"; case "chat" -> "N"; default -> "—"; }; }

    /** A few of the game's keys and all of ours: {id, name, category, default key}; the keys now are in `bound`. */
    public static final String[][] BINDS = {
        {"key.forward", "Idź do przodu", "Ruch", "W"}, {"key.back", "Idź do tyłu", "Ruch", "S"}, {"key.jump", "Skok", "Ruch", "Spacja"},
        {"key.sprint", "Bieg", "Ruch", "Lewy Ctrl"}, {"key.inventory", "Ekwipunek", "Ekwipunek", "E"}, {"key.drop", "Wyrzuć przedmiot", "Ekwipunek", "Q"},
        {"key.chat", "Czat", "Wieloosobowa", "T"}, {"key.saveToolbarActivator", "Zapisz pasek", "Tryb kreatywny", "C"},
        {"key.hammerclient.menu", "Panel modułów", "Hammer Client", "Prawy Shift"}, {"key.hammerclient.zoom", "Przybliżenie", "Hammer Client", "C"},
        {"key.hammerclient.freelook", "Swobodna kamera", "Hammer Client", "Lewy Alt"}, {"key.hammerclient.stopwatch", "Stoper: start / stop", "Hammer Client", ""},
        {"key.hammerclient.hud", "Pokaż / ukryj HUD", "Hammer Client", ""}, {"key.hammerclient.waypoints", "Waypointy", "Hammer Client", "B"},
        {"key.hammerclient.friends", "Znajomi", "Hammer Client", ""}, {"key.hammerclient.autowalk", "Auto chodzenie: start / stop", "Hammer Client", "Y"},
        {"key.hammerclient.photo", "Tryb foto", "Hammer Client", "F6"}, {"key.hammerclient.session", "Twoja sesja (podsumowanie)", "Hammer Client", "J"},
        {"key.hammerclient.chat", "Czat ze znajomymi", "Hammer Client", "N"}, {"key.hammerclient.todo", "Lista zadań", "Hammer Client", "K"}, {"key.hammerclient.timer", "Minutnik: start / pauza", "Hammer Client", ""},
    };
    public final Map<String, String> bound = new HashMap<>();
    public String capturing;

    public List<KeyBind> keyBinds() {
        List<KeyBind> list = new ArrayList<>();
        for (String[] b : BINDS) {
            String key = bound.getOrDefault(b[0], b[3]);
            String conflict = null;
            if (!key.isEmpty()) {
                for (String[] o : BINDS) {
                    String other = bound.getOrDefault(o[0], o[3]);
                    boolean harmless = key.equals(b[3]) && other.equals(o[3]); // both on their defaults, as in the game
                    if (o != b && key.equals(other) && !harmless) { conflict = o[1]; break; }
                }
            }
            list.add(new KeyBind(b[0], b[1], b[2], key.isEmpty() ? "" : key, key.isEmpty(), key.equals(b[3]), conflict));
        }
        return list;
    }
    public void captureKey(String id) { capturing = id; }
    public String capturingKey() { return capturing; }
    public void resetKey(String id) { if (id == null) bound.clear(); else bound.remove(id); }
    /** What the game does when a key is pressed while one is awaited ("" = Backspace, no key). */
    public void pressKey(String name) {
        if (capturing == null) return;
        bound.put(capturing, name);
        capturing = null;
    }
    public boolean moveKey(Move key) { return key == Move.FORWARD || key == Move.ATTACK || held.contains(key); }
    public final java.util.Set<Move> held = java.util.EnumSet.noneOf(Move.class);
    public void holdMoveKey(Move key, boolean down) { if (down) held.add(key); else held.remove(key); }
    public String moveKeyName(Move key) { return switch (key) { case FORWARD -> "W"; case BACK -> "S"; case LEFT -> "A"; case RIGHT -> "D"; default -> "?"; }; }
    /** A mouse button is held down now. */
    public boolean clicking;
    public boolean mouseHeld(int button) { return clicking; }
    /** Another mod has this key too: {who, the old key, the new key}, once. */
    public String[] takenKey;
    /** Keys of ours other mods have as well: id → {who, the old key, the new key, what ours does}. */
    public final java.util.Map<String, String[]> sharedKeys = new java.util.HashMap<>();
    public String[] freeKey(String id, boolean modsOnly) {
        if (modsOnly) return sharedKeys.remove(id);
        String[] t = takenKey;
        takenKey = null;
        return t;
    }
    public boolean toggleSprint() { return Boolean.TRUE.equals(options.get("sprint")); }
    public void setToggleSprint(boolean on) { options.put("sprint", on); }
    public boolean toggleSneak() { return Boolean.TRUE.equals(options.get("sneak")); }
    public void setToggleSneak(boolean on) { options.put("sneak", on); }
    public double damageTilt() { return (double) options.getOrDefault("tilt", 1.0); }
    public void setDamageTilt(double value) { options.put("tilt", value); }
    public double fovEffects() { return (double) options.getOrDefault("fov", 1.0); }
    public void setFovEffects(double value) { options.put("fov", value); }
    public double gamma() { return (double) options.getOrDefault("gamma", 0.5); }
    public void setGamma(double value) { options.put("gamma", value); }
    public boolean smoothCamera() { return false; }
    public void setSmoothCamera(boolean on) { }
    public int cameraMode() { return camera; }
    public void setCameraMode(int mode) { camera = mode; }
    public boolean inGameFocus() { return shown == null; }
    public boolean entityDead(int entityId) { return dead.contains(entityId); }
    public void turnPlayer(float yawDelta) { turned += yawDelta; }
    /** What loadImage answers ({width, height}); null = no picture. The names asked for are kept in loaded. */
    public int[] imageSize = null;
    public final java.util.List<String> loaded = new java.util.ArrayList<>();

    @Override
    public int[] pictureSize() {
        return picture;
    }

    @Override
    public int[] loadImage(String name, Path file) {
        loaded.add(name);
        return imageSize;
    }

    /** The pictures the client paints itself („Co teraz gra”) reach the preview's painter. */
    @Override
    public boolean setImage(String name, int[] argb, int w, int h) {
        if (!name.startsWith("baked/") && !name.startsWith("forge/")) return false;
        java.awt.image.BufferedImage b = new java.awt.image.BufferedImage(w, h, java.awt.image.BufferedImage.TYPE_INT_ARGB);
        b.setRGB(0, 0, w, h, argb, 0, w);
        Java2DGfx.put(name, b);
        return true;
    }
    /** The blocks of the pretend world for the maps ({@link Platform#block}); null = no chunk is loaded. */
    public Land land;
    public interface Land { int at(int x, int y, int z); }
    public int block(int x, int y, int z) { return land == null ? UNLOADED : land.at(x, y, z); }
    public final java.util.Set<Integer> dead = new java.util.HashSet<>();
    public float turned;
    public float health = 18;
    public String worldKey = "mc.hammershop.pl";

    // Game
    public boolean inWorld() { return inWorld; }
    public int fps = 240;
    /** The game's video options (null: none can be read). */
    public Map<String, String> video;
    public Map<String, String> videoNow() { return video == null ? Map.of() : new HashMap<>(video); }
    public void gameOptions(Map<String, String> values) { tryOptions(values); }
    public Map<String, String> tryOptions(Map<String, String> values) {
        Map<String, String> before = new HashMap<>();
        if (video != null) for (Map.Entry<String, String> e : values.entrySet()) if (video.containsKey(e.getKey())) before.put(e.getKey(), video.put(e.getKey(), e.getValue()));
        return before;
    }
    public int fps() { return fps; }
    public String playerName() { return "HammerGracz"; }
    public double px = 128.5, py = 71, pz = -342.3;
    public double x() { return px; }
    public double y() { return py; }
    public double z() { return pz; }
    public float yaw() { return 205f; }
    public float pitch() { return 10f; }
    public String biome() { return "Równiny"; }
    public int ping() { return 23; }
    public String server() { return "mc.hammershop.pl"; }
    public long dayTime() { return 24000L * 41 + 6000; }
    public float health() { return health; }
    public float maxHealth() { return 20; }
    public int food = 17;
    public int food() { return food; }
    public float saturation() { return 5.2f; }
    public int hurtTime() { return 0; }
    public boolean sprinting() { return true; }
    public boolean sneaking() { return false; }
    public int light() { return 12; }
    public List<Effect> effects = List.of(new Effect("Szybkość", 1, 1820, false, 0x33EBFF, true), new Effect("Odporność na ogień", 0, 150, false, 0xFF9900, true));
    public List<Effect> effects() { return effects; }
    public Seen seen() { return new Seen(null, false, equipment()); }
    public List<Item> equipment() {
        return List.of(new Item("helmet", "minecraft:diamond_helmet", "Diamentowy hełm", 1, 40, 363), new Item("chest", "minecraft:diamond_chestplate", "Diamentowy napierśnik", 1, 300, 528),
                new Item("legs", "minecraft:diamond_leggings", "Diamentowe nogawice", 1, 90, 495), new Item("boots", "minecraft:diamond_boots", "Diamentowe buty", 1, 400, 429),
                new Item("sword", "minecraft:diamond_sword", "Diamentowy miecz", 1, 120, 1561), new Item("totem", "minecraft:totem_of_undying", "Totem", 1, 0, 0));
    }
    public List<Item> inventory() {
        List<Item> inv = new ArrayList<>();
        for (int i = 0; i < 36; i++) inv.add(i % 4 == 0 ? new Item("item" + i, i == 12 ? "minecraft:arrow" : i == 16 ? "minecraft:golden_apple" : "minecraft:stone", "Przedmiot", 1 + i * 3 % 64, 0, 0) : Item.EMPTY);
        return inv;
    }
    public int armor() { return 12; }
    public float absorption() { return 0; }
    public Target target() { return new Target("Steve", 13f, 20f, 2.7, true); }
    public String block() { return "Ruda diamentu"; }
    public double cameraX() { return x(); }
    public double cameraY() { return y() + 1.62; }
    public double cameraZ() { return z(); }
    public float cameraYaw() { return yaw(); }
    public float cameraPitch() { return pitch(); }
    public String dimension = "minecraft:overworld";
    public String dimension() { return dimension; }
    public String worldKey() { return worldKey; }
    public boolean singleplayer() { return solo; }
    /** The pause menu is open; the resource packs that are on; gliding on an elytra (the „Wydajność” tab and the new HUDs). */
    public boolean menu;
    public List<String> packs = List.of();
    public boolean gliding;
    public boolean menuOpen() { return menu; }
    public List<String> resourcePacks() { return packs; }
    public boolean flying() { return gliding; }
    /** Alone in a world of one's own (the duo emotes need a second player). */
    public boolean solo;
    /** The players around (a duo's partner, the one looked at). */
    public List<pl.hammershop.client.api.Game.Nearby> around = List.of();
    @Override
    public List<pl.hammershop.client.api.Game.Nearby> playersAround(double radius) { return around; }
    public String playerUuid() { return "0123456789ab4def8123456789abcdef"; }
    public int xpLevel() { return 30; }
    public float xpProgress() { return 0.45f; }
    public int air = 300;
    public int air() { return air; }
    public int maxAir() { return 300; }
    public int weather() { return 1; }
    public List<String> online = new ArrayList<>(List.of("0123456789ab4def8123456789abcdef", "11111111111141118111111111111111", "22222222222242228222222222222222"));
    public List<String> onlinePlayers() { return online; }
    public float attackCharge = 1f;
    public float attackCharge() { return attackCharge; }
}
