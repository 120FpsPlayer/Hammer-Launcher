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
     * Loads a PNG from disk as the texture `name` (usable with {@link Gfx#image}); returns {width, height}, or null
     * when the file is missing, too big or not a picture. Call it from the render thread.
     */
    int[] loadImage(String name, Path file);

    /**
     * What the minimap shows at column (x, z): the first block with a map colour going down from the top of the world
     * (fromY = {@link Integer#MAX_VALUE}) or from height fromY (caves). Packed as {@code (long) height << 32 | low}
     * where low = map colour RGB (bits 0–23), water flag (bit 24) and water depth 0–63 (bits 25–30).
     * {@link Long#MIN_VALUE} when that chunk is not loaded. Call it from the render thread.
     */
    default long surface(int x, int z, int fromY) {
        return Long.MIN_VALUE;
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

    /** Puts a binding back on its default key; null = every binding. */
    default void resetKey(String id) {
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

    /** A quiet sound of ours: 0 = a warning (low durability, hunger …), 1 = the kitchen timer's bell. */
    default void softSound(int kind) {
        pingSound();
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
        /** Tryb foto: colour filters over the world (post effects, 1.21.6 on – like motion blur). */
        PHOTO_FILTERS,
        /** The game's scoreboard, boss bar, title and action bar can be moved in the HUD editor. */
        VANILLA_HUD,
        /** Reactions: icons can be drawn over players' heads in the world. */
        REACTIONS,
        /** The game has an attack cooldown (1.9 on) – the „Siła ciosu” HUD. */
        ATTACK_COOLDOWN,
        /** Each played sound's volume goes through {@code Hammer.soundVolume} (the „Głośność dźwięków” module). */
        SOUND_VOLUMES,
        /**
         * The hooks of the „Wydajność” tab (entities, block entities and name tags left undrawn by distance, block
         * textures that stand still, the frame limit in menus) and what else only the modern platform can tell:
         * items picked up, the resource packs, the own name tag in third person.
         */
        PERFORMANCE
    }

    enum Vanilla {
        SINGLEPLAYER, MULTIPLAYER, OPTIONS, CONTROLS
    }

    enum Move {
        FORWARD, BACK, LEFT, RIGHT, JUMP, SNEAK, SPRINT, ATTACK, USE
    }
}
