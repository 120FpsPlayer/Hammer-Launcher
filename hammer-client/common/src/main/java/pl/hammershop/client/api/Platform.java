package pl.hammershop.client.api;

import pl.hammershop.client.ui.UiScreen;

import java.nio.file.Path;

/** What Hammer Client needs from the game, implemented once per Minecraft version. */
public interface Platform {
    String minecraftVersion();

    Path configDir();

    /** Game language code, e.g. "pl_pl". */
    String language();

    Game game();

    /** Opens one of our screens (null closes the current screen). */
    void show(UiScreen screen);

    /** Opens a vanilla screen; it returns to `back` (or the main menu) when closed. */
    /**
     * Opens one of the game's own screens. Asked for by hand like this, the multiplayer and options screens are the
     * game's classic ones – they are not replaced by the Hammer screens (the links „Klasyczna lista gry” and
     * „Klasyczne ustawienia gry”).
     */
    void showVanilla(Vanilla which, UiScreen back);

    void quit();

    void openUrl(String url);

    void clickSound();

    String clipboard();

    void setClipboard(String text);

    /** Key bindings registered for {@link Keys}: held right now / pressed since the last call / display name. */
    boolean keyHeld(String id);

    boolean keyPressed(String id);

    String keyName(String id);

    /** Is the key of this binding physically held right now – also while one of our screens is open (the emote wheel)? */
    default boolean keyDownNow(String id) {
        return keyHeld(id);
    }

    /** Raw key state by GLFW key code (for the keystrokes HUD use {@link #moveKey}). */
    boolean moveKey(Move key);

    /**
     * Holds (true) or lets go of (false) one of the game's own movement keys as if the player pressed it – Auto Walk
     * (FORWARD) and Auto Sprint (SPRINT). The game then moves by its own rules, so servers see ordinary walking.
     */
    void holdMoveKey(Move key, boolean down);

    String moveKeyName(Move key);

    /** Left = 0, right = 1. */
    boolean mouseHeld(int button);

    /**
     * Sets some of the game's own video options now, as the player would in the options screen, and writes
     * options.txt – the launcher's „Tryb laptopa” switched while this game runs. Keys: maxFps, renderDistance,
     * simulationDistance, particles (0 all, 1 decreased, 2 minimal), entityShadows (true / false). A key or value
     * this game does not take is skipped.
     */
    default void gameOptions(java.util.Map<String, String> values) {
    }

    /**
     * The same for a moment only: nothing is written to options.txt. → what those keys were before, so they can be put back with
     * another call. More keys than the launcher's own orders: vsync (true / false), fov, clouds (off / fast / fancy), entityDistance (0.5 … 5).
     */
    default java.util.Map<String, String> tryOptions(java.util.Map<String, String> values) {
        return java.util.Map.of();
    }

    /**
     * How the game's video options are set now, in the words {@link #tryOptions} takes: maxFps, vsync, renderDistance,
     * simulationDistance, entityShadows, particles, clouds, entityDistance – those this game has. Empty: nothing can be read here.
     */
    default java.util.Map<String, String> videoNow() {
        return java.util.Map.of();
    }

    // Vanilla options our modules switch.
    boolean toggleSprint();

    void setToggleSprint(boolean on);

    boolean toggleSneak();

    void setToggleSneak(boolean on);

    /** 0–1, vanilla "Damage Tilt". */
    double damageTilt();

    void setDamageTilt(double value);

    /** 0–1, vanilla "FOV Effects". */
    double fovEffects();

    void setFovEffects(double value);

    /** Brightness without the vanilla 0–1 limit (fullbright). */
    double gamma();

    void setGamma(double value);

    boolean smoothCamera();

    void setSmoothCamera(boolean on);

    /** Camera view: 0 = first person, 1 = third person (behind), 2 = third person (front). */
    int cameraMode();

    void setCameraMode(int mode);

    /** No screen is open and the mouse controls the player. */
    boolean inGameFocus();

    /** True when the entity with this id (from the attack hook) is dying or dead; false when alive or unknown. */
    boolean entityDead(int entityId);

    /** Turns the player by this many degrees (the FPS test pans the camera in singleplayer). */
    void turnPlayer(float yawDelta);

    /**
     * The HUD may be kept from one frame to the next and drawn from {@link KeptMesh}es ({@link pl.hammershop.client.module.KeptHud});
     * false = every module draws itself with every frame (pictures, tests).
     */
    default boolean keepsHud() {
        return false;
    }

    /** {@link Feature#WORLD_SCALE}, and nothing is in its way at this moment: no shader pack, no failure. */
    default boolean scalesWorld() {
        return false;
    }

    /** How many pictures a second the screen shows that the game's window is on. */
    default int screenHz() {
        return 60;
    }

    /** The most frames a second the game draws by its own settings: the frame limit, or the screen with VSync; 0 = no limit. */
    default int frameLimit() {
        return 0;
    }

    /** The game's window is the one in front (what the keyboard writes into). */
    default boolean windowActive() {
        return true;
    }

    /**
     * An FPS test begins (true) or is over: during one a game behind another window does not open its pause menu – the world
     * would stand still and the test would measure the menu. A menu it has opened already goes. The player's own setting stays.
     */
    default void testing(boolean on) {
    }

    /**
     * Loads a PNG from disk as the texture `name` (usable with {@link Gfx#image}); returns {width, height}, or null
     * when the file is missing, too big or not a picture. Call it from the render thread.
     */
    int[] loadImage(String name, Path file);

    /**
     * What the maps show at column (x, z): the first block with a map colour going down from the top of the world – never
     * from a height inside it, which would look into the rock. Packed as {@code (long) height << 32 | low} where low = map
     * colour RGB (bits 0–23), water flag (bit 24) and water depth 0–63 (bits 25–30). {@link Long#MIN_VALUE} when that
     * chunk is not loaded. Call it from the render thread.
     */
    default long surface(int x, int z) {
        return Long.MIN_VALUE;
    }

    /** {@link #block}: that chunk is not loaded. */
    int UNLOADED = -1;
    /** {@link #block}: nothing in the way – air, a plant, a torch. */
    int OPEN = 0;
    /** {@link #block}: something is in the way; the rest of the number is its map colour, as the low part of {@link #surface}. */
    int SOLID = 1 << 30;

    /**
     * One block for the search through the caves under the Nether's roof (core/CaveSight – the only one that may ask, so
     * nothing hidden gets on a map): {@link #UNLOADED}, {@link #OPEN}, or {@link #SOLID} with its map colour – also for lava
     * and water, and with ores in the colour of the rock they are in. From the render thread.
     */
    default int block(int x, int y, int z) {
        return UNLOADED;
    }

    /**
     * Puts pixels (ARGB, row by row) into the texture `name` (usable with {@link Gfx#image}), made or replaced as
     * needed; false when it could not. Call it from the render thread.
     */
    default boolean setImage(String name, int[] argb, int w, int h) {
        return false;
    }

    /** Sends a chat message as the player (nothing when not in a world). */
    default void sendChat(String text) {
    }

    /** A line in the player's own chat that only they see. */
    default void localChat(String text) {
    }

    /** A short line over the hotbar (as the game shows "Now playing" or a bed message); falls back to the chat. */
    default void actionBar(String text) {
        localChat(text);
    }

    /** The short "somebody wants you" sound (as for your nick in chat). */
    default void pingSound() {
    }

    /** A line in the player's own chat with clickable "[action]"s after it: each {label, client command, hover text}. */
    default void localChatActions(String text, java.util.List<String[]> actions) {
        if (actions.isEmpty()) localChat(text);
        else localChatAction(text, actions.get(0)[0], actions.get(0)[1], actions.get(0)[2]);
    }

    /** A line in the player's own chat with a clickable "[action]" after it that runs the client command `command`. */
    default void localChatAction(String text, String action, String command, String hover) {
        localChat(text);
    }

    /**
     * The game's Minecraft sign-in token – only for the friends sign-in on Hammer's website, which checks it with
     * Mojang once and forgets it (the launcher signs in the same way). "" when unknown.
     */
    default String accessToken() {
        return "";
    }

    /**
     * One key binding of the game – Minecraft's, ours or another mod's – as the key list shows it. `conflict` names
     * another binding on the same key (null when there is none).
     */
    record KeyBind(String id, String name, String category, String key, boolean unbound, boolean isDefault, String conflict) {
    }

    /** Every key binding, grouped by category in the game's order; empty where keys cannot be changed here. */
    default java.util.List<KeyBind> keyBinds() {
        return java.util.List.of();
    }

    /**
     * Waits for the next key or mouse button (other than left and right) for this binding; null stops waiting. Esc
     * cancels, Backspace leaves the binding without a key, a left or right click cancels.
     */
    default void captureKey(String id) {
    }

    /** The binding that waits for a key, or null. */
    default String capturingKey() {
        return null;
    }

    /** Whether this binding of {@link Keys} has a key at all (a player may have taken it off). */
    default boolean keyBound(String id) {
        return true;
    }

    /** Puts a binding back on its default key; null = every binding. */
    default void resetKey(String id) {
    }

    /**
     * When this binding of {@link Keys} still has its default key and another binding has that key too: gives it the first
     * key no binding uses → {who else has the old key, the old key, the new key, what our key does}. `modsOnly`: a key the
     * game itself uses as well does not count. Null = nothing to do, or no free key.
     */
    default String[] freeKey(String id, boolean modsOnly) {
        return null;
    }

    /** Leaves the current world or server (as the pause menu does) and connects to `address`. */
    /** A lightning flash with distant thunder for your own storm (`where` 0–1 picks the direction). */
    default void weatherFlash(float where) {
    }

    default void joinServer(String address) {
    }

    /** The screen of ours that is open right now, or null (the game, a vanilla screen). */
    default UiScreen shown() {
        return null;
    }

    /** The whole HUD is hidden (F1). */
    default boolean hudHidden() {
        return false;
    }

    /** Hides or shows the whole HUD, as F1 does (photo mode hides it and puts it back). */
    default void setHudHidden(boolean hidden) {
    }

    /**
     * Photo mode's colour filter over the world (not over the HUD or our panel): 0 = none, else an index of
     * PhotoMode.FILTERS. A small post effect of ours, run only while a filter is picked.
     */
    default void photoFilter(int index) {
    }

    /**
     * Takes a screenshot now, exactly as F2 does (the game's screenshots folder, its line in the chat). `done` gets
     * the game's message as plain text once the file is written (or the reason it could not be).
     */
    default void screenshot(java.util.function.Consumer<String> done) {
    }

    /** The first solid block on the line of sight, at most `reach` blocks away: {x, y, z} of the spot into `out`; false when there is none. */
    default boolean aimBlock(double[] out, double reach) {
        return false;
    }

    /** The block on the line of sight, at most `reach` blocks away: {x, y, z, and the way out of the side looked at: dx, dy, dz} into `out`; false when there is none. */
    default boolean aimedBlock(int[] out, double reach) {
        return false;
    }

    /** Where the compass points – the world's spawn, packed into one number; the game tells it to every player. */
    default long worldHome() {
        return 0;
    }

    /** How big the game's picture is, in real pixels, without the window's frame: { width, height }; null when nobody knows. */
    default int[] pictureSize() {
        return null;
    }

    /** A quiet sound of ours: 0 = a warning (low durability, hunger …), 1 = the kitchen timer's bell, 2 = a ping. */
    default void softSound(int kind) {
        pingSound();
    }

    // ───────────── the game's own server list („Wiele graczy”) ─────────────

    /** A run of text in one look, as the game's own font draws it: `rgb` is 0xRRGGBB or -1 for the usual colour. */
    record Span(String text, int rgb, int style) {
        public static final int BOLD = 1;
        public static final int ITALIC = 2;
        public static final int UNDERLINE = 4;
        public static final int STRIKE = 8;
        public static final int MAGIC = 16;
    }

    /** What is known about a server: not asked yet, being asked, answered, answered with another game version, no answer. */
    enum ServerState {
        WAITING, PINGING, ONLINE, INCOMPATIBLE, OFFLINE
    }

    /** How a server's own resource packs are taken ({@link ServerEntry#packs}). */
    int PACKS_ASK = 0;
    int PACKS_ON = 1;
    int PACKS_OFF = 2;

    /**
     * One server of the game's own list (servers.dat) or a game found in the local network, as the game's multiplayer
     * screen knows it. `motd` keeps the server's colours ("\n" inside a span starts the next line), `online` / `max`
     * are -1 and `ping` is below 0 while unknown, `players` is the sample of names the server sent, `icon` a texture
     * for {@link Gfx#image} (64 × 64) or null.
     */
    record ServerEntry(String name, String address, java.util.List<Span> motd, int online, int max, long ping, String version, ServerState state,
                       java.util.List<String> players, String icon, int packs, boolean lan) {
    }

    /**
     * The game's own server list: read, asked, saved and joined through the game's own classes, so a server added
     * here shows on the game's screen and the other way round. Nothing is asked that the game's screen would not ask.
     */
    interface Servers {
        /** Our screen opened: reads servers.dat and starts listening for games in the local network. */
        void open();

        /** Our screen closed: stops listening and drops the questions still on their way. */
        void close();

        /** Every frame while our screen is open (the game's pinger and the local network list move on). */
        void tick();

        java.util.List<ServerEntry> list();

        /** Games found in the local network. */
        java.util.List<ServerEntry> lan();

        /** Asks the server for its status once – the game's screen does it for the servers it shows. */
        void ping(int index);

        /** Reads the list again and asks every server anew (the game's „Odśwież”). */
        void refresh();

        /** The game's own check of a typed address. */
        boolean validAddress(String address);

        /** The name the game gives a new server („Serwer Minecraft”). */
        String defaultName();

        /** The address typed last for a direct connection. */
        String lastDirect();

        void add(String name, String address, int packs);

        void edit(int index, String name, String address, int packs);

        void remove(int index);

        /** Swaps the server with its neighbour: `by` is -1 (up) or 1 (down). */
        void move(int index, int by);

        void join(int index);

        void joinLan(int index);

        /** The game's „Bezpośrednie połączenie”: remembers the address and connects. */
        void direct(String address);
    }

    /**
     * Why the game would not let the player into Realms right now – the game's own words (the title screen greys its
     * Realms button out with them when online play is switched off for the account) – or null when it would.
     */
    default String realmsBlocked() {
        return null;
    }

    // ───────────── the game's own world list („Jeden gracz”) ─────────────

    /**
     * One world of the game's own list, as the game's world screen knows it. `mode`, `version` and `info` are the
     * game's own words (`info` is the line under a world on the game's screen, with its colours: mode, cheats,
     * version, „locked”, „needs conversion”…). `lastPlayed` is in milliseconds, 0 or less when unknown. The `can…`
     * flags are the game's own buttons: what it would let the player do with this world. `icon` is a texture for
     * {@link Gfx#image} (64 × 64) or null.
     */
    record WorldEntry(String id, String name, long lastPlayed, String mode, boolean hardcore, boolean cheats, String version, java.util.List<Span> info,
                      boolean canPlay, boolean canEdit, boolean canDelete, boolean canRecreate, String icon) {
    }

    /**
     * The game's own world list: read by the game's world screen (one that is never shown) and acted on through that
     * screen's own entries, so every question, warning and backup offer is the game's. Nothing is re-implemented.
     */
    interface Worlds {
        /** Our screen opened: the game starts reading its saves folder. */
        void open();

        /** Our screen closed for good. */
        void close();

        /** Every frame while our screen is open (the game's list moves on). */
        void tick();

        /** The game is still reading the worlds. */
        boolean loading();

        java.util.List<WorldEntry> list();

        /** Reads the saves folder again. */
        void reload();

        /** The game's „Graj w wybranym świecie”, with every question the game asks first. */
        void play(int index);

        /** The game's „Edytuj”. */
        void edit(int index);

        /** The game's „Usuń” – it asks its own question first. */
        void delete(int index);

        /** The game's „Odtwórz”. */
        void recreate(int index);

        /** The game's „Stwórz nowy świat”. */
        void create();
    }

    /** The game's world list for {@link pl.hammershop.client.screens.WorldsScreen}; null where {@link Feature#WORLDS_SCREEN} is missing. */
    default Worlds worlds() {
        return null;
    }

    // ───────────── the game's own Realms list ─────────────

    /**
     * A Realm of the game's own Realms list, with what the game's Realms screen shows about it. `state` is "open",
     * "closed" or "new" (not set up yet); `mode` is the game's own words for the game mode; `online` is the number
     * of players the game knows of, or -1; `canPlay` is the game's own rule for its Play button.
     */
    record RealmEntry(long id, String name, String description, String owner, boolean mine, String state, boolean expired, int daysLeft,
                      String mode, boolean hardcore, String version, boolean fits, int online, boolean canPlay) {
    }

    /**
     * The game's Realms list for {@link pl.hammershop.client.screens.RealmsScreen}. Everything here is the game's
     * own: its availability check, its data fetcher (the one its Realms screen listens to) and its play path. We
     * ask Mojang for nothing ourselves.
     */
    interface RealmBook {
        void open();

        void close();

        void tick();

        /** 0 = the game is still asking, 1 = the list is there, 2 = no Realms now ({@link #trouble}). */
        int status();

        /**
         * Why the game says there are no Realms for this player now: "client" (Realms do not work with this version of the
         * game), "consent" (a parent has to agree), "account" (the sign-in was not accepted) or "error"; null = no trouble.
         */
        default String trouble() {
            return null;
        }

        /** The game's own screen about that trouble (for "consent": the way to the parent's page); „back” there leads here. */
        default void showTrouble() {
        }

        /** How many invitations wait for the player, as the game's Realms screen counts them; 0 = none or not known. */
        default int invites() {
            return 0;
        }

        /** The game's own screen with those invitations; „back” there leads here. */
        default void showInvites() {
        }

        java.util.List<RealmEntry> list();

        /** The game's own „Graj” for this Realm (its checks, its questions, its connecting screen). */
        void play(int index);
    }

    /** The game's Realms list; null where {@link Feature#REALMS_SCREEN} is missing. */
    default RealmBook realms() {
        return null;
    }

    /** Does the game fill the whole screen now (with a frame or without)? */
    default boolean fullscreen() {
        return false;
    }

    /** A newer game has full screen without a frame itself: what its own option says. Null: this game has none, and ours makes it ({@link pl.hammershop.client.core.WindowFrame}). */
    default Boolean ownBorderless() {
        return null;
    }

    /**
     * „Pełny ekran bez ramki” is to be so from now on: a game that fills the screen changes at once, and picked as „Zawsze” it fills the screen. `byHand`:
     * picked here, by the player (not by the launcher).
     */
    default void borderless(boolean on, boolean byHand) {
    }

    /** The game's server list for {@link pl.hammershop.client.screens.ServersScreen}; null where {@link Feature#SERVERS_SCREEN} is missing. */
    default Servers servers() {
        return null;
    }

    // ───────────── the game's own options („Ustawienia gry”) ─────────────

    /**
     * One option of the game's own Options, by its key in options.txt. `label` and `text` (the value written out) are
     * the game's own words. `position` is the switch (0 / 1), the slider's place (0–1) or the index in `choices`.
     */
    record GameOption(String id, Kind kind, String label, String text, double position, java.util.List<String> choices) {
        public enum Kind {
            TOGGLE, SLIDER, CHOICE
        }
    }

    /** The game's own screens the Hammer options screen leads to (opened the way the game's Options screen opens them). */
    enum GameScreen {
        VIDEO, LANGUAGE, PACKS, SKIN, SOUNDS, CONTROLS, CHAT, ACCESSIBILITY, ONLINE
    }

    /** The game's own Options object: read and set as the game's screens do, saved to options.txt the game's way. */
    interface OptionBook {
        /** Every option this game version has that a row can show – a version without an option has no entry. */
        java.util.List<GameOption> list();

        /** The value a slider would write out at this place (shown while it is dragged). */
        String preview(String id, double position);

        /** Sets a switch (0 / 1), a slider (0–1) or a choice (index), with everything the game does on such a change. */
        void set(String id, double value);

        /** Writes options.txt (the game does it when its options screen closes). */
        void save();

        /** Opens one of the game's own screens; closing it comes back to `back`. */
        void open(GameScreen which, UiScreen back);

        /** Whether this game has such a screen to open. */
        boolean has(GameScreen which);
    }

    /** The game's options for {@link pl.hammershop.client.screens.OptionsScreen}; null where {@link Feature#OPTIONS_SCREEN} is missing. */
    default OptionBook options() {
        return null;
    }

    /**
     * The game's own pause menu behind „Menu gry” ({@code GameMenuScreen}): its buttons, as the game, the server and
     * other mods made them. Ours only shows them its own way – a click presses the real button.
     */
    interface PauseBook {
        /** What a button does. OTHER: a button of another mod or of the server – shown in its own words. */
        enum Kind {
            RESUME, ADVANCEMENTS, STATS, OPTIONS, WORLD, LAN, PLAYERS, FRIENDS, FEEDBACK, BUGS, QUIT, OTHER
        }

        /** One button: what it is, its words, whether it can be pressed now, and its place in the game's menu. */
        record Entry(Kind kind, String label, boolean enabled, int index) {
        }

        /** Our screen is shown: the game's menu is built behind it. */
        void open();

        /** The game's buttons, in its order. */
        java.util.List<Entry> entries();

        /** Presses the game's own button. */
        void press(Entry entry);

        /** The game's own pause menu in place of ours. */
        void classic();

        /** The name the player gave this world („” on a server) – the folder it lives in is often called something else. */
        default String worldName() {
            return "";
        }
    }

    /** The game's pause menu for our own screen, or null when this game version cannot do it. */
    default PauseBook pauseBook() {
        return null;
    }

    // ───────────── the game's pictures („Kuźnia stylów”, „Przekuwanie”) ─────────────

    /**
     * One picture as the game loaded it (from its own files or the player's resource packs), with the smaller copies it
     * keeps for things far away: levels[0] is the picture itself, `rowW` pixels a row, levels[n] is rowW &gt;&gt; n wide.
     * An animated picture holds all its frames, w × h each; otherwise w × h is all of it. ARGB; never to be written into.
     */
    record Picture(int w, int h, int rowW, int[][] levels) {
        public int height() {
            return levels[0].length / rowW;
        }
    }

    /** A picture file as it lies in a resource pack: all of it, ARGB. */
    record Raw(int w, int h, int[] argb) {
    }

    /**
     * The game's own pictures, read and painted over in place – in the very textures the game draws from, so a new look is
     * there with the next frame: no reload, no pack, nothing written to the disk. Only for the player's own screen. All
     * calls come from the game's thread.
     */
    interface Textures {
        /** The picture the game has under this name („item/diamond_sword”, „block/stone”, „entity/end_crystal/end_crystal” – the names since 1.13), as loaded; null when there is none. */
        Picture picture(String id);

        /** Shows these pixels in its place (levels as in {@link Picture}, the same sizes), or with null the game's own again. False when it could not. */
        boolean paint(String id, int[][] levels);

        /** Goes up when the game has loaded its pictures anew (another resource pack): everything painted is gone then. */
        int generation();

        /** A picture file ("minecraft:textures/item/bow.png", "hammerclient:textures/…") from the packs in use; null when there is none. */
        Raw file(String path);

        /** A text file ("minecraft:models/item/handheld.json") from the packs in use; null when there is none. */
        String text(String path);
    }

    /** The game's pictures, or null where they cannot be reached. */
    default Textures textures() {
        return null;
    }

    // ───────────── „Powtórki” ─────────────

    /** The game's side of {@code core/Replay}: who is seen now, and their figures. null: this version cannot. */
    default pl.hammershop.client.core.Replay.Stage replayStage() {
        return null;
    }

    /** The game's own screen that is open now (kept, to go back to it: {@link #showAgain}), null: ours or none. */
    default Object screenNow() {
        return null;
    }

    default void showAgain(Object screen) {
    }

    // ───────────── enchantments („Pomocnik kowadła”) ─────────────

    /**
     * An item in the anvil or the inventory that has – or could have – enchantments. ids („minecraft:sharpness”) with their `levels` and,
     * in the game's words, `shown` („Ostrość V”); `work`: what the anvil adds for its visits there; `stack` for {@link Gfx#item}.
     */
    record Enchanted(Object stack, String name, boolean book, java.util.List<String> ids, int[] levels, java.util.List<String> shown, int work, int count) {
    }

    /** The anvil's two places first (when one is open), then the inventory. */
    default java.util.List<Enchanted> enchantedItems() {
        return java.util.List.of();
    }

    /** This enchantment may be on this item (of {@link #enchantedItems}). */
    default boolean enchantFits(Object stack, String id) {
        return false;
    }

    /** Features that need hooks a game version may lack; modules for unsupported ones are hidden. */
    default boolean supports(Feature feature) {
        return true;
    }

    enum Feature {
        ZOOM, FREELOOK, CROSSHAIR, TIME_CHANGER, WEATHER, COMBO, TPS, FULLBRIGHT, WAYPOINTS, CHAT, TAB_PING, OVERLAYS, CAPES, TAB_BADGE,
        /** The visuals of Visuals.*: outline colour, hit colour, hands, particles. */
        VISUALS,
        /** The block outline can be drawn thicker (the game passes a line width). */
        OUTLINE_WIDTH,
        /** Emotes: the player model can be posed (and the emote wheel is shown). */
        EMOTES,
        /** Motion blur: post effects with a target kept from frame to frame (1.21.6 on). */
        MOTION_BLUR,
        /** Niebo: our own skies drawn in the world and the fog in their colour. */
        SKY,
        /** Tryb foto: the third-person camera can be moved closer / further and tilted. */
        PHOTO,
        /** Colour filters over the world (Tryb foto, „Filtr kolorów”): post effects from 1.21.6 on, a pass of our own before. */
        PHOTO_FILTERS,
        /** „Nasycenie kolorów”: the picture of the world can be drawn with stronger or paler colours. */
        SATURATION,
        /** „Rozdzielczość świata”: the world can be drawn in fewer pixels than the window has ({@code Hammer.worldScale}), the HUD in all of them. */
        WORLD_SCALE,
        /** The game's scoreboard, boss bar, title and action bar can be moved in the HUD editor. */
        VANILLA_HUD,
        /** Titles: a picture can be drawn over a player's name tag in the world. */
        TITLES,
        /** Reactions: icons can be drawn over players' heads in the world. */
        REACTIONS,
        /** Graffiti: pictures can be drawn on walls in the world ({@code Sprays.World}). */
        GRAFFITI,
        /** „Wejście z efektem”: our own effects can be drawn in the world ({@code Show}). */
        ENTRANCES,
        /** The game has an attack cooldown (1.9 on) – the „Siła ciosu” HUD. */
        ATTACK_COOLDOWN,
        /** Each played sound's volume goes through {@code Hammer.soundVolume} (the „Głośność dźwięków” module). */
        SOUND_VOLUMES,
        /**
         * The hooks of the „Wydajność” tab (entities, block entities and name tags left undrawn by distance, block
         * textures that stand still, the frame limit in menus) and what else only the modern platform can tell:
         * items picked up, the resource packs, the own name tag in third person.
         */
        PERFORMANCE,
        /** „Wiele graczy”: the game's server list can be read, asked and joined for our own screen ({@link #servers}). */
        SERVERS_SCREEN,
        /** „Ustawienia gry”: the game's options can be listed and set for our own screen ({@link #options}). */
        OPTIONS_SCREEN,
        /** The game's own Realms screen can be opened from our menus ({@link Vanilla#REALMS}). */
        REALMS,
        /** „Jeden gracz”: the game's world list can be read and its worlds played, edited and deleted for our own screen ({@link #worlds}). */
        WORLDS_SCREEN,
        /** Realms: the game's Realms list can be read and joined for our own screen ({@link #realms}). */
        REALMS_SCREEN,
        /** „Menu gry”: the game's pause menu can be read and pressed for our own screen ({@link #pauseBook}). */
        PAUSE_SCREEN,
        /** The game's loading screens can be painted over with ours ({@code screens/LoadingScreen}). */
        LOADING_SCREENS,
        /** The game's messages, questions, buttons and menu backgrounds can be drawn in our look ({@code screens/DialogScreen}, {@code GameWidgets}). */
        GAME_SCREENS,
        /** „Pełny ekran bez ramki”: full screen can be a window without a frame ({@link #borderless(boolean, boolean)}). */
        BORDERLESS,
        /** „Powtórki”: figures can stand in the place of the real ones ({@link #replayStage}). */
        REPLAYS,
        /** „Hologram budowli”: ghosts of blocks can be drawn in the world ({@code core/Plans.World}). */
        PLANS,
        /** „Kuźnia stylów”: the game's pictures can be painted over in place ({@link #textures}). */
        STYLES,
        /** … things in a hand can be drawn bigger, bright in the dark and with a light round them (and reforged item skins at all). */
        STYLE_HANDS,
        /** … an End Crystal can be drawn bigger, turning faster and with a light round it. */
        STYLE_CRYSTAL,
        /** … particles take the colours and the size of a style. */
        STYLE_PARTICLES
    }

    enum Vanilla {
        /** The game's own world list and server list, asked for on purpose: never swapped for ours. */
        SINGLEPLAYER, MULTIPLAYER, OPTIONS, CONTROLS,
        /** The game's Realms screen, opened the way the game's title screen opens it. */
        REALMS
    }

    enum Move {
        FORWARD, BACK, LEFT, RIGHT, JUMP, SNEAK, SPRINT, ATTACK, USE
    }
}
