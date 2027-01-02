package pl.hammershop.client.core;

import com.google.gson.Gson;
import com.google.gson.GsonBuilder;
import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonPrimitive;

import java.nio.charset.StandardCharsets;
import java.nio.file.AtomicMoveNotSupportedException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;

/**
 * config/hammerclient.json – what the player chose: profiles (each with its modules, HUD layout and settings),
 * accent colour, menus. The launcher writes its own file, config/hammerclient-launcher.json (Discord invite, shop
 * link), which is only read here, so the launcher never overwrites the player's layout.
 */
public final class Config {
    public static final class ModuleData {
        public Boolean enabled;
        /** Position as a share of the free space (0 = left / top, 1 = right / bottom); -1 = the module's default. */
        public float x = -1f;
        public float y = -1f;
        public Map<String, Object> values = new LinkedHashMap<>();
    }

    public static final class Profile {
        public String name = "";
        public Map<String, ModuleData> modules = new LinkedHashMap<>();
        /** Server addresses (as typed, lower case) on which this profile turns on by itself. */
        public java.util.List<String> servers = new java.util.ArrayList<>();
        /**
         * „Układ HUD na kod” ({@link pl.hammershop.client.module.HudShare}): the layout that waits beside the one in use – the player's
         * own, or after „Wróć do mojego” the code's; the code last used; whether the one in use is the code's, and its mark (what tells
         * that nothing in it was changed since).
         */
        public pl.hammershop.client.module.HudShare.Layout hudMine;
        public String hudCode = "";
        public String hudMark = "";
        public boolean hudFromCode = false;
    }

    /** At most this many servers per profile. */
    public static final int PROFILE_SERVERS = 20;

    /** 3: the glass look came (Hammer Client 3.0.5) – see {@link #tidy}. */
    public static final int VERSION = 3;
    public int version = VERSION;
    public boolean customMenu = true;
    public boolean pauseButtons = true;
    /**
     * „Ekran serwerów Hammer” and „Ustawienia Hammer”: our own screens stand in for the game's multiplayer and options
     * screens (off = the game's own screens everywhere). The server list as big cards or as a tight list.
     */
    public boolean serversScreen = true;
    /** Saved as "settingsScreen": the word "options" in the file is the launcher's order for the game options. */
    public boolean settingsScreen = true;
    public boolean serversCompact = false;
    /** How our server screen orders the servers (the game's own order is never changed): 0 as in the game, 1 most players, 2 lowest ping, 3 name. */
    public int serversSort = 0;
    /** „Jeden gracz” in the Hammer look (the game's world list behind it). */
    public boolean worldsScreen = true;
    /** The worlds as a plain list instead of the carousel. */
    public boolean worldsList = false;
    /** How the worlds are ordered on our screen: "recent" (as the game orders them) or "name". */
    public String worldsSort = "recent";
    /** Realms in the Hammer look (the game's Realms list behind it). */
    public boolean realmsScreen = true;
    /** The pause menu in the Hammer look (the game's own menu behind it; off = the game's menu with our buttons beside it). */
    public boolean pauseScreen = true;
    /** The loading screens in the Hammer look: starting the game, a world, a server, the terrain. */
    public boolean loadingScreens = true;
    /** The game's other screens in the Hammer look: messages and questions, „Nie żyjesz!”, every button, slider and tab of its menus. */
    public boolean gameScreens = true;
    /** When „Wygląd menu gry” was last picked, here or in the launcher (ms) – see {@link MenuStyle}. */
    public long menusAt;
    /** „Pełny ekran bez ramki”: always, never (neither: while the player goes live), and when it was last picked, here or in the launcher (ms) – see {@link WindowFrame}. */
    public boolean borderless;
    public boolean borderlessNever;
    public long borderlessAt;
    /** A newer game's own option for it stands on „without a frame” only for a live: afterwards it goes back to what the player had. */
    public boolean borderlessLent;
    /** When each effect of the launcher's „Efekty” tab was last picked, here or in the launcher (ms) – see {@link EffectSync}. */
    public Map<String, Long> effectsAt = new LinkedHashMap<>();
    /** Graffiti was moved off a key another mod uses (once: afterwards the key is the player's own business). */
    public boolean sprayKeyMoved = false;
    /** The other keys of ours that were moved like that ({@link SharedKeys}): ids of {@link pl.hammershop.client.api.Keys}. */
    public List<String> keysMoved = new ArrayList<>();
    /** „Strażnik FPS” has said once what it does and where it is switched off. */
    public boolean guardTold;
    public boolean animations = true;
    public boolean hudVisible = true;
    public boolean welcomed = false;
    public String accent = "orange";
    /** "minecraft" (pixel font) or "hammer" (smooth). */
    public String hudFont = "hammer";
    public String profile = "default";
    public Map<String, Profile> profiles = new LinkedHashMap<>();
    /** Size of the whole HUD: every module is drawn this much bigger or smaller (on top of its own size). */
    public float hudScale = 1f;
    public static final float HUD_SCALE_MIN = 0.5f;
    public static final float HUD_SCALE_MAX = 1.5f;
    /** The HUD editor: elements catch edges, the centre and each other while dragged; the grid's step in GUI pixels (0 = none). */
    public boolean hudSnap = true;
    public int hudGrid = 0;
    /** „Układ HUD na kod”: a code is tried on in the HUD editor ({@link pl.hammershop.client.module.HudShare#tryOn}) – the layout from before is put back also after a crash. */
    public boolean hudTrying = false;
    public String hudTryCode = "";
    public pl.hammershop.client.module.HudShare.Layout hudBefore;
    /** Look of the HUD plates: "classic" (as „Styl szkła” says), or with Hammer+ "glass" (glass with a glow of the accent), "neon", "outline". */
    public String hudStyle = "classic";
    /** „Styl szkła” of the HUD and the menus: "light", "dark", "color" or "classic" (the solid look from before) – see ui/Glass. */
    public String glass = "light";
    /** How much the world behind the glass is blurred, how see-through it is, how round, how bright its edge, how dark its shadow (0–100). */
    public int glassBlur = 70;
    public int glassClear = 55;
    public int glassRound = 80;
    public int glassShine = 62;
    public int glassShadow = 40;
    /** The colour of the glass (0xRRGGBB); white = clear glass, and „Kolor” then takes the accent. */
    public int glassColor = 0xFFFFFF;
    /** Picture behind the Hammer menus: "default", or with Hammer+ "night", "aurora", "lava", "gold", "custom" (own picture). */
    public String menuBackground = "default";
    /** Show the Hammer+ capes of other players (their UUIDs are looked up at the shop's server). */
    public boolean otherCapes = true;
    /** Show the wings, halos and hats of other players (asked together with their capes). */
    public boolean otherCosmetics = true;
    /** Show the item skins (sword, pickaxe, bow) of other players; off – their items look as the game draws them. Your own stay. */
    public boolean otherItemSkins = true;
    /** The launcher's friends in the game (switched on by the player on the friends screen – see Friends). */
    public boolean friends = false;
    /** The player switched friends on or off here – until then the game does as the launcher ({@link #launcherFriends}). */
    public boolean friendsDecided = false;

    // From the launcher – read on start, never saved here.
    /** Friends are switched on in the launcher: the game does not ask a second time. */
    public transient boolean launcherFriends;
    public transient String discordUrl = "";
    public transient String shopUrl = "";
    /** Where Hammer+ is bought (the launcher's website); "" from an older launcher – then the shop is used. */
    public transient String plusUrl = "";
    /**
     * Hammer+ (the launcher checked the player's code): active, until when (unix seconds, 0 = no end), chosen cape (a
     * Hammer cape's id, "custom", "design" or an item cape "item/&lt;key&gt;" – see Capes.own).
     */
    public transient boolean plusActive;
    public transient long plusUntil;
    public transient String cape = "";
    /** The player's designed cape (Kreator peleryny, Hammer+) when `cape` is "design": its code – see CapeDesign. "" = none. */
    public transient String capeDesign = "";
    /** Cosmetics picked in the launcher (Hammer+ or unlocked with a code): wings, halo, hat and pet ids ("" = none) – see Cosmetics.own. */
    public transient String wings = "";
    public transient String halo = "";
    public transient String hat = "";
    public transient String pet = "";
    /** The trail picked in the launcher ("" = none): worn with Hammer+, or when it is the player's own ("unlocked.trail") – see Cosmetics.own. */
    public transient String trail = "";
    /** The wardrobe picked in the launcher, slot ({@link Cosmetics#WORN_SLOTS}: shirt, pants, shoes, hands, neck, back, face, aura) → id – see Cosmetics.own. */
    public transient Map<String, String> worn = Map.of();
    /** Item skins picked in the launcher, slot → id ("sword" → "sword_fire"): worn with Hammer+ or when owned – see ItemSkins.own. */
    public transient Map<String, String> itemSkins = Map.of();
    /** The title over the nickname, the entrance, the way of walking and the pose picked in the launcher, slot → id ({@link Styles#WORN}): worn like the item skins – see Styles.own. */
    public transient Map<String, String> styles = Map.of();
    /** „Przekuwanie”: how the things worn now were reforged, slot → colour, glow, specks, letters – see Forge.of. */
    public transient Map<String, Forge.Mark> forge = Map.of();
    /** The launcher copies screenshots and sends them to the gallery for the game (its "share": true, 1.0.4 on) – see ScreenshotShare. */
    public transient boolean share;
    /** Base of the shop's launcher API ("https://…/api/launcher") – capes of other players come from there; "" = none. */
    public transient String api = "";
    /**
     * What the player owns without Hammer+, per slot ({@link #UNLOCK_SLOTS}): „Przedmioty na kod” (codes typed in the
     * launcher) and what was bought in the launcher's shop. Empty without the launcher's "unlocked" (or with a broken one).
     */
    private transient Map<String, Set<String>> unlocked = Map.of();
    /**
     * What Hammer+ gives, per slot ({@link #UNLOCK_SLOTS}) – the launcher's "plusSet" (Hammer Launcher 2.0.1 on, with or
     * without Hammer+, so the locks can say „Hammer+” or „Sklep”): a running Hammer+ covers exactly these ids – since
     * 2.1.1 nearly every look –, the rest is bought in the launcher's shop. null when the file has no such field (an older
     * launcher): then Hammer+ covers everything {@link #lent} allows.
     */
    private transient Map<String, Set<String>> plusSet = null;
    /**
     * A season's look of the menus, sent by the launcher while that season is on and the player has not turned it off
     * there: "christmas", or "" for the usual look (also for anything the client does not know).
     */
    public transient String season = "";
    /**
     * The launcher's graphics preset of this game: "low" („Słaby komputer”), "fps" („Maks. FPS”), "balanced",
     * "quality", or "" (none of them / an older launcher) – the heavy parts of Hammer Client follow the light two.
     */
    public transient String graphics = "";
    /** The launcher's „Słaby komp / laptop” is on for this game: „Tryb turbo” goes on by itself (Perf.Turbo.launcher). */
    public transient boolean turbo;
    /** The launcher has set this game up for FPS: „Strażnik FPS” is on until the player switches it off. */
    public transient boolean guard;
    /** The launcher says: this game draws on the card inside the processor (Radeon Graphics, Intel UHD …) – {@link PresetGuard}. */
    public transient boolean cardInside;

    /**
     * The launcher's preset for the settings that are lowered in the profile itself (the sky's quality, how much the
     * effects draw): none while „Słaby komp / laptop” is on – that mode gives back everything it changes, and its turbo
     * holds the heavy ones switched off anyway.
     */
    public String lastingGraphics() {
        return turbo ? "" : graphics;
    }
    private transient Path dir;
    private transient boolean dirty;
    /** When the launcher's file was written, as last read (ms) – a newer one is read again ({@link #reloadLook}). */
    private transient long launcherStamp;
    /** The launcher's last order for the game's own video options, and what of it still waits ({@link #takeOptions}). */
    private transient long optionsId;
    private transient Map<String, String> optionsWaiting;
    /** The effects picked in the launcher, still to be put into the modules ({@link #takeEffects}). */
    private transient JsonObject effectsWaiting;
    /** When this game started (ms): an order the launcher wrote before that was meant for an earlier game. */
    static long started = startTime();

    private static long startTime() {
        try {
            return java.lang.management.ManagementFactory.getRuntimeMXBean().getStartTime();
        } catch (Throwable t) {
            return System.currentTimeMillis(); // no such information here: from the moment the mod loads
        }
    }

    // (a number that is not a number – a position worked out on a window of no size – must never stop the file from being written)
    private static final Gson GSON = new GsonBuilder().setPrettyPrinting().serializeSpecialFloatingPointValues().create();

    public static Config load(Path dir) {
        Config c = null;
        Path file = dir.resolve("hammerclient.json");
        try {
            if (Files.exists(file)) c = tidy(GSON.fromJson(Files.readString(file, StandardCharsets.UTF_8), Config.class));
        } catch (Exception e) {
            // A file cut off or edited by hand into something else: the game starts with the default settings, and
            // the file is kept aside – the first save would otherwise replace it for good.
            Log.warn("Nie udało się wczytać ustawień – używam domyślnych", e);
            c = null;
            try {
                Files.copy(file, dir.resolve("hammerclient.json.broken"), StandardCopyOption.REPLACE_EXISTING);
            } catch (Exception ignored) {
                // nothing to keep
            }
        }
        if (c == null) c = tidy(new Config());
        c.dir = dir;
        c.readLauncher();
        return c;
    }

    private static int percent(int v) {
        return Math.max(0, Math.min(100, v));
    }

    /** The glass style that is on; anything this version does not know counts as the light glass. */
    public String glassInUse() {
        String g = glass;
        return "dark".equals(g) || "color".equals(g) || "classic".equals(g) ? g : "light";
    }

    /** A file written before version 3 comes from the time before the glass: everybody gets it once, with the smooth letters it was drawn with. */
    private static void toGlass(Config c) {
        c.version = VERSION;
        keepDefaults(c);
        c.glass = "light";
        c.hudFont = "hammer";
        c.dirty = true;
    }

    /**
     * Until version 3 a few modules changed nothing when they were only switched on (their defaults were the game's own look):
     * they got defaults one can see. Who had such a module on keeps exactly what they had.
     */
    private static final Object[][] OLD_DEFAULTS = {
            {"outline", "color", 0x66000000L}, {"hitcolor", "color", 0xFFFF0000L}, {"hitcolor", "strength", 0.3}, {"hands", "hand_size", 1.0},
            {"particles", "particle_amount", 1.0}, {"sounds", "sound_rain", 1.0}, {"clouds", "clouds_mode", "clouds_game"}, {"clouds", "clouds_color", 0xFFFFFFFFL},
    };

    private static void keepDefaults(Config c) {
        if (c.profiles == null) return;
        for (Profile p : c.profiles.values()) {
            if (p == null || p.modules == null) continue;
            for (Object[] d : OLD_DEFAULTS) {
                ModuleData m = p.modules.get((String) d[0]);
                if (m != null && Boolean.TRUE.equals(m.enabled) && m.values != null) m.values.putIfAbsent((String) d[1], d[2]);
            }
        }
    }

    /** What a file may leave out or get wrong (an older version, a hand edit) is filled in; null for an empty file. */
    private static Config tidy(Config c) {
        if (c == null) return null;
        if (c.version < VERSION) toGlass(c);
        if (c.profiles == null) c.profiles = new LinkedHashMap<>();
        if (c.effectsAt == null) c.effectsAt = new LinkedHashMap<>();
        c.effectsAt.values().removeIf(Objects::isNull);
        c.profiles.values().removeIf(Objects::isNull);
        if (c.accent == null) c.accent = "orange";
        if (c.hudFont == null) c.hudFont = "hammer";
        if (c.glass == null) c.glass = "light";
        c.glassBlur = percent(c.glassBlur);
        c.glassClear = percent(c.glassClear);
        c.glassRound = percent(c.glassRound);
        c.glassShine = percent(c.glassShine);
        c.glassShadow = percent(c.glassShadow);
        c.glassColor &= 0xFFFFFF;
        if (c.hudStyle == null) c.hudStyle = "classic";
        if (c.menuBackground == null) c.menuBackground = "default";
        if (!Float.isFinite(c.hudScale)) c.hudScale = 1f;
        c.hudBefore = whole(c.hudBefore);
        if (c.hudTryCode == null) c.hudTryCode = "";
        if (c.profile == null || !c.profiles.containsKey(c.profile)) {
            if (c.profiles.isEmpty()) {
                Profile p = new Profile();
                p.name = "Domyślny";
                c.profiles.put("default", p);
            }
            c.profile = c.profiles.keySet().iterator().next();
        }
        for (Profile p : c.profiles.values()) {
            if (p.name == null || p.name.isBlank()) p.name = "Domyślny"; // (a file written by hand: the panel showed an empty field)
            if (p.modules == null) p.modules = new LinkedHashMap<>();
            p.hudMine = whole(p.hudMine);
            if (p.hudCode == null) p.hudCode = "";
            if (p.hudMark == null) p.hudMark = "";
            p.modules.values().removeIf(Objects::isNull);
            java.util.List<String> servers = new java.util.ArrayList<>();
            if (p.servers != null) {
                for (String sv : p.servers) {
                    String k = serverKey(sv);
                    if (!k.isEmpty() && !servers.contains(k) && servers.size() < PROFILE_SERVERS) servers.add(k);
                }
            }
            p.servers = servers;
            for (ModuleData m : p.modules.values()) {
                if (m.values == null) m.values = new LinkedHashMap<>();
                if (!Float.isFinite(m.x)) m.x = -1f;
                if (!Float.isFinite(m.y)) m.y = -1f;
            }
        }
        return c;
    }

    /** A kept layout with nothing missing in it, or null. */
    private static pl.hammershop.client.module.HudShare.Layout whole(pl.hammershop.client.module.HudShare.Layout l) {
        if (l == null || l.m == null || !Float.isFinite(l.scale)) return null;
        l.m.values().removeIf(e -> e == null || e.s == null || !Float.isFinite(e.x) || !Float.isFinite(e.y));
        return l.accent == null || l.font == null || l.style == null || l.glass == null ? null : l;
    }

    private void readLauncher() {
        Path file = dir.resolve("hammerclient-launcher.json");
        if (!Files.exists(file)) return;
        try {
            launcherStamp = Files.getLastModifiedTime(file).toMillis();
            JsonObject o = GSON.fromJson(Files.readString(file, StandardCharsets.UTF_8), JsonObject.class);
            season = season(o.get("season")); // first: a broken value further on must not take the season away
            graphics = o.get("graphics") instanceof JsonPrimitive g && g.getAsString().matches("low|fps|balanced|quality") ? g.getAsString() : "";
            turbo = o.get("turbo") instanceof JsonPrimitive t && t.isBoolean() && t.getAsBoolean();
            guard = o.get("guard") instanceof JsonPrimitive w && w.isBoolean() && w.getAsBoolean();
            cardInside = o.get("cardInside") instanceof JsonPrimitive c && c.isBoolean() && c.getAsBoolean();
            unlocked = unlocked(o.get("unlocked")); // the same: what the player owns stays theirs
            plusSet = plusSet(o.get("plusSet"));
            discordUrl = httpsOrEmpty(o.get("discordUrl"));
            shopUrl = httpsOrEmpty(o.get("shopUrl"));
            plusUrl = httpsOrEmpty(o.get("plusUrl"));
            share = o.get("share") instanceof JsonPrimitive sh && sh.isBoolean() && sh.getAsBoolean();
            api = httpsOrEmpty(o.get("api")).replaceAll("/+$", "");
            launcherFriends = friends(o);
            readLook(o);
            readOptions(o.get("options"));
            effectsWaiting = o.get("effects") instanceof JsonObject e ? e : null;
            MenuStyle.read(this, o.get("menus"));
            WindowFrame.read(this, o.get("borderless")); // (before the game's window is there: it is made that way)
            live = truth(o.get("live"));
        } catch (Exception e) {
            Log.warn("Nieprawidłowy plik od launchera", e);
        }
    }

    /**
     * What the player wears, picked in the launcher while the game runs (a trail, wings, a cape …): the launcher writes
     * its file again (Hammer Launcher 1.0.7 on) and this reads Hammer+, the cape, the cosmetics and what codes unlocked
     * from it once more – the links, the shop API and the season stay as they were at the start. Called every two
     * seconds; true when the file was read again. A file caught half-written is simply read on the next round.
     */
    public boolean reloadLook() {
        if (dir == null) return false;
        Path file = dir.resolve("hammerclient-launcher.json");
        try {
            if (!Files.exists(file)) return false;
            long stamp = Files.getLastModifiedTime(file).toMillis();
            if (stamp == launcherStamp) return false;
            JsonObject o = GSON.fromJson(Files.readString(file, StandardCharsets.UTF_8), JsonObject.class);
            if (o == null) return false;
            Map<String, Set<String>> owned = unlocked(o.get("unlocked"));
            Map<String, Set<String>> covered = plusSet(o.get("plusSet"));
            guard = o.get("guard") instanceof JsonPrimitive w && w.isBoolean() && w.getAsBoolean();
            plusActive = false;
            plusUntil = 0;
            cape = "";
            capeDesign = "";
            wings = "";
            hat = "";
            halo = "";
            pet = "";
            trail = "";
            worn = Map.of();
            itemSkins = Map.of();
            styles = Map.of();
            forge = Map.of();
            unlocked = owned;
            plusSet = covered;
            launcherFriends = friends(o);
            readLook(o);
            readOptions(o.get("options"));
            effectsWaiting = o.get("effects") instanceof JsonObject e ? e : null;
            MenuStyle.read(this, o.get("menus"));
            windowWaiting |= WindowFrame.read(this, o.get("borderless"));
            boolean now = truth(o.get("live"));
            liveWaiting |= now != live;
            live = now;
            launcherStamp = stamp;
            return true;
        } catch (Exception e) {
            return false; // half-written or held by the launcher this very moment: the next round reads it
        }
    }

    private static boolean truth(JsonElement e) {
        return e instanceof JsonPrimitive p && p.isBoolean() && p.getAsBoolean();
    }

    /** The launcher sees a program the player goes live with ({@link WindowFrame}). */
    private transient boolean live, liveWaiting;

    public boolean live() {
        return live;
    }

    /** {@link #live} has changed while the game runs – told once. */
    public boolean takeLive() {
        boolean l = liveWaiting;
        liveWaiting = false;
        return l;
    }

    private transient boolean windowWaiting;

    /** The launcher switched „Pełny ekran bez ramki” while the game runs – told once. */
    public boolean takeWindow() {
        boolean w = windowWaiting;
        windowWaiting = false;
        return w;
    }

    private static boolean friends(JsonObject o) {
        return o.get("friends") instanceof JsonPrimitive f && f.isBoolean() && f.getAsBoolean();
    }

    /** Friends (and the chat with them) are on in this game. */
    public boolean friendsOn() {
        return friends || !friendsDecided && launcherFriends;
    }

    /** Hammer+, the cape and the cosmetics from the launcher's file (fields it leaves out keep their value). */
    private void readLook(JsonObject o) {
        JsonElement plus = o.get("plus");
        if (plus != null && plus.isJsonObject()) {
            JsonObject po = plus.getAsJsonObject();
            plusActive = po.has("active") && po.get("active").isJsonPrimitive() && po.get("active").getAsBoolean();
            plusUntil = po.has("until") && po.get("until").isJsonPrimitive() ? Math.max(0, po.get("until").getAsLong()) : 0;
        }
        JsonElement c = o.get("cape");
        if (c != null && c.isJsonPrimitive() && capeId(c.getAsString())) cape = c.getAsString();
        JsonElement design = o.get("capeDesign");
        if (design != null && design.isJsonPrimitive() && CapeDesign.valid(design.getAsString())) capeDesign = design.getAsString();
        if (o.get("cosmetics") instanceof JsonObject look) {
            wings = id(look.get("wings"));
            hat = id(look.get("hat"));
            // "halo": true and the style ("haloStyle": "halofire"); a launcher before 1.0.3 says only "halo": true – the golden one
            String style = Cosmetics.haloOf(look);
            halo = style == null ? "" : style;
            pet = id(look.get("pet"));
            trail = id(look.get("trail"));
            Map<String, String> wardrobe = new LinkedHashMap<>();
            for (List<String> slots : List.of(Cosmetics.WORN_SLOTS, Cosmetics.TRAVEL_SLOTS)) for (String slot : slots) {
                String picked = id(look.get(slot));
                if (!picked.isEmpty()) wardrobe.put(slot, picked);
            }
            worn = Collections.unmodifiableMap(wardrobe);
            itemSkins = ItemSkins.parse(look);
            styles = Styles.parse(look);
        }
        forge = Forge.parse(o.get("forge"));
        LookSync.read(this, o.get("itemsAt") instanceof JsonObject at ? at : null);
    }

    private static final java.util.List<String> OPTION_KEYS = java.util.List.of("maxFps", "renderDistance", "simulationDistance", "particles", "entityShadows");

    /**
     * The launcher's order for the game's own video options: "options": { "id": ms it was written, "set": { key:
     * value } } – „Tryb laptopa” switched in the launcher while this game runs (Hammer Launcher 1.0.9), so the lighter
     * graphics go (or come) at once instead of at the next start. Each order counts once, and only one written after
     * this game started: the file of an earlier game is never carried out again. Keys: maxFps, renderDistance,
     * simulationDistance, particles (0 all, 1 decreased, 2 minimal), entityShadows (true / false).
     */
    private void readOptions(JsonElement e) {
        if (!(e instanceof JsonObject o) || !(o.get("set") instanceof JsonObject set)) return;
        JsonElement at = o.get("id");
        if (at == null || !at.isJsonPrimitive() || !at.getAsJsonPrimitive().isNumber()) return;
        long id = at.getAsLong();
        if (id <= optionsId || id < started) return;
        optionsId = id;
        Map<String, String> values = new LinkedHashMap<>();
        for (String key : OPTION_KEYS) {
            JsonElement v = set.get(key);
            if (v != null && v.isJsonPrimitive() && v.getAsString().matches("true|false|\\d{1,3}")) values.put(key, v.getAsString());
        }
        if (values.isEmpty()) return;
        // (two orders before the game got to the first: the newer one wins key by key)
        if (optionsWaiting == null) optionsWaiting = values;
        else optionsWaiting.putAll(values);
    }

    /** The launcher's order that still waits to be carried out, handed over once – null when there is none. */
    public Map<String, String> takeOptions() {
        Map<String, String> order = optionsWaiting;
        optionsWaiting = null;
        return order;
    }

    /** The effects picked in the launcher as its file has them, handed over once – null when there are none. */
    public JsonObject takeEffects() {
        JsonObject effects = effectsWaiting;
        effectsWaiting = null;
        return effects;
    }

    /** When this effect was last picked, here or in the launcher (ms) – 0 = never. */
    public long effectAt(String id) {
        Long at = effectsAt.get(id);
        return at == null ? 0 : at;
    }

    /** The folder the settings live in (config) – null for settings without a file. */
    Path directory() {
        return dir;
    }

    /** The page the Hammer+ button opens: Hammer+ on the website – the shop only when the launcher did not say. */
    public String plusShopUrl() {
        return plusUrl.isEmpty() ? shopUrl : plusUrl;
    }

    public static final String CHRISTMAS = "christmas";

    /** The Christmas look of the menus is on (the launcher's "season": "christmas"). */
    public boolean christmas() {
        return CHRISTMAS.equals(season);
    }

    private static String season(JsonElement e) {
        if (e == null || !e.isJsonPrimitive() || !e.getAsJsonPrimitive().isString()) return "";
        return CHRISTMAS.equals(e.getAsString().trim().toLowerCase(java.util.Locale.ROOT)) ? CHRISTMAS : "";
    }

    private static String id(JsonElement e) {
        return e != null && e.isJsonPrimitive() && e.getAsString().matches(ID) ? e.getAsString() : "";
    }

    /** What the id of a Hammer cape, a cosmetic or an emote looks like. */
    private static final String ID = "[a-z0-9_-]{1,32}";

    /** A cape id from the launcher: a Hammer cape ("gold", "custom", "design" …) or an item cape ("item/&lt;key&gt;"). */
    static boolean capeId(String id) {
        return id != null && (id.matches(ID) || ItemCapes.valid(id));
    }

    /**
     * The slots of "unlocked" in the launcher's file: capes, the cosmetics' own slots (see {@link Cosmetics} – wings,
     * halo, hat, pet and the trail), emotes and skies.
     */
    public static final String UNLOCKED_CAPES = "capes";
    public static final String UNLOCKED_EMOTES = "emotes";
    /** Skies of the Niebo module unlocked with a code: ids exactly as {@link Skies#IDS} ("sky_blackhole" …). */
    /** Skies from before every one was free: still read from the launcher's file, no longer needed for anything. */
    public static final String UNLOCKED_SKIES = "skies";
    public static final List<String> UNLOCK_SLOTS = withItemSkins(List.of(UNLOCKED_CAPES, Cosmetics.WINGS, Cosmetics.HALO, Cosmetics.HAT, Cosmetics.PET, Cosmetics.TRAIL, UNLOCKED_EMOTES, UNLOCKED_SKIES));

    /**
     * … and the slots of the item skins ("sword", "pickaxe", "bow", "rod" – see {@link ItemSkins}): ids as in itemskins.json;
     * and the wardrobe's ({@link Cosmetics#WORN_SLOTS}: "shirt", "pants", "shoes", "hands", "neck", "back", "face", "aura") and what one travels with
     * ({@link Cosmetics#TRAVEL_SLOTS}: "elytra", "boat", "horse");
     * and {@link Styles}' ("title", "entrance", "walk", "pose", "spray").
     */
    private static List<String> withItemSkins(List<String> slots) {
        List<String> out = new java.util.ArrayList<>(slots);
        out.addAll(ItemSkins.SLOTS);
        out.addAll(Cosmetics.WORN_SLOTS);
        out.addAll(Cosmetics.TRAVEL_SLOTS);
        out.addAll(Styles.WORN);
        out.add(Styles.SPRAY);
        return List.copyOf(out);
    }
    /** At most this many ids per slot are read – the rest of a list that long is left out. */
    static final int MAX_UNLOCKED = 256;

    /**
     * "unlocked": {"capes": ["item/abc123def456", "gold"], "wings": […], "halo": […], "hat": […], "pet": […],
     * "trail": ["rainbow"], "emotes": […], "skies": ["sky_blackhole"]} → the valid ids per slot. "trail" holds the trails
     * the player owns (bought in the launcher's shop or unlocked with a code) – ids as in cosmetics.json, read like the
     * other cosmetic slots. Anything that is not such a list – or not such an id – is left out.
     */
    static Map<String, Set<String>> unlocked(JsonElement e) {
        if (!(e instanceof JsonObject o)) return Map.of();
        Map<String, Set<String>> out = new LinkedHashMap<>();
        for (String slot : UNLOCK_SLOTS) {
            if (!(o.get(slot) instanceof JsonArray list)) continue;
            Set<String> ids = new LinkedHashSet<>();
            for (JsonElement v : list) {
                if (ids.size() >= MAX_UNLOCKED) break;
                String id = v != null && v.isJsonPrimitive() && v.getAsJsonPrimitive().isString() ? v.getAsString() : null;
                if (id != null && (UNLOCKED_CAPES.equals(slot) ? capeId(id) : UNLOCKED_SKIES.equals(slot) ? Skies.index(id) >= 0 : id.matches(ID))) ids.add(id);
            }
            if (!ids.isEmpty()) out.put(slot, Collections.unmodifiableSet(ids));
        }
        return Collections.unmodifiableMap(out);
    }

    /** The player owns this item of this slot through a code (the launcher's "unlocked") – theirs without Hammer+. */
    public boolean owns(String slot, String id) {
        Set<String> ids = unlocked.get(slot);
        return id != null && ids != null && ids.contains(id);
    }

    /**
     * "plusSet": {"capes": ["gold", …], "wings": […], … "bow": […]} → what Hammer+ covers, per slot (a slot left out
     * covers nothing); null when the field is missing or not an object – then Hammer+ covers everything.
     */
    static Map<String, Set<String>> plusSet(JsonElement e) {
        return e instanceof JsonObject ? unlocked(e) : null;
    }

    /**
     * Hammer+ may lend this thing at all: a title is always bought or earned, also with Hammer+, and a season's thing is
     * won in its month (the owner, 27 December) – those count only when the launcher lists them as the player's own. The one
     * exception is the title „Hammer+”, which is nothing but Hammer+'s.
     */
    static boolean lent(String slot, String id) {
        return Styles.TITLE.equals(slot) ? Styles.PLUS_TITLES.contains(id) : Seasons.of(slot, id) == 0;
    }

    /**
     * Hammer+ covers this item of this slot: it is in the launcher's "plusSet" – or there is no such list (an older
     * launcher), when Hammer+ covers everything it may lend ({@link #lent}). Says nothing about whether Hammer+ runs: see
     * {@link #plusGives}.
     */
    public boolean plusCovers(String slot, String id) {
        if (id == null || !lent(slot, id)) return false;
        if (plusSet == null || Styles.TITLE.equals(slot)) return true;
        Set<String> ids = plusSet.get(slot);
        return ids != null && ids.contains(id);
    }

    /** The launcher sent the list of what Hammer+ covers ("plusSet") – Hammer+ is then not everything. */
    public boolean plusListed() {
        return plusSet != null;
    }

    /** Hammer+ is on (`plus`) and covers this item – see {@link #plusCovers}. */
    public boolean plusGives(boolean plus, String slot, String id) {
        return plus && plusCovers(slot, id);
    }

    /** The player may use this item of this slot: Hammer+ covers it while it runs, or they own it ({@link #owns}). */
    public boolean mayUse(boolean plus, String slot, String id) {
        return plusGives(plus, slot, id) || owns(slot, id);
    }

    /** The ids the player owns through codes in this slot (empty for none). */
    public Set<String> unlocked(String slot) {
        return unlocked.getOrDefault(slot, Set.of());
    }

    private static String httpsOrEmpty(JsonElement e) {
        if (e == null || !e.isJsonPrimitive()) return "";
        String s = e.getAsString().trim();
        return s.startsWith("https://") ? s : "";
    }

    public static final String[] HUD_STYLES = {"classic", "glass", "neon", "outline"};
    public static final String[] MENU_BACKGROUNDS = {"default", "night", "aurora", "lava", "gold", "custom"};

    /** The player's own menu picture, put there by the launcher (Hammer+): config/hammerclient/menu.png. */
    public java.nio.file.Path customMenuImage() {
        return dir == null ? null : dir.resolve("hammerclient").resolve("menu.png");
    }

    /** The player's own cape picture, put there by the launcher (Hammer+): config/hammerclient/cape.png. */
    public java.nio.file.Path customCapeImage() {
        return dir == null ? null : dir.resolve("hammerclient").resolve("cape.png");
    }

    public float hudScaleInUse() {
        return Float.isNaN(hudScale) ? 1f : Math.max(HUD_SCALE_MIN, Math.min(HUD_SCALE_MAX, hudScale));
    }

    public void setHudScale(float value) {
        float v = Math.round(Math.max(HUD_SCALE_MIN, Math.min(HUD_SCALE_MAX, value)) * 20f) / 20f;
        if (v == hudScale) return;
        hudScale = v;
        markDirty();
    }

    /** The HUD style in use – a Hammer+ style falls back to the classic one when Hammer+ is not active. */
    public String hudStyleInUse() {
        return pl.hammershop.client.Hammer.plus() && java.util.Arrays.asList(HUD_STYLES).contains(hudStyle) ? hudStyle : "classic";
    }

    public String menuBackgroundInUse() {
        if (!pl.hammershop.client.Hammer.plus()) return "default";
        for (String id : MENU_BACKGROUNDS) if (id.equals(menuBackground)) return menuBackground; // asked every frame: no list made for it
        return "default";
    }

    // (asked for by every module, many times a frame: the map is looked into only when another profile is picked – none is ever put in the place of another)
    private transient Profile activeNow;
    private transient String activeKey;

    public Profile active() {
        Profile p = activeNow;
        if (p == null || activeKey != profile) {
            activeNow = p = profiles.get(profile);
            activeKey = profile;
        }
        return p;
    }

    public ModuleData module(String id) {
        return active().modules.computeIfAbsent(id, k -> new ModuleData());
    }

    /** Creates a profile (a copy of the active one, or empty) and returns its key. */
    public String addProfile(String name, boolean copy) {
        String key = "p" + Long.toString(System.currentTimeMillis(), 36);
        Profile p = copy ? GSON.fromJson(GSON.toJson(active()), Profile.class) : new Profile();
        p.name = name;
        p.servers = new java.util.ArrayList<>(); // a server turns on one profile
        profiles.put(key, p);
        markDirty();
        return key;
    }

    public void removeProfile(String key) {
        if (profiles.size() <= 1 || !profiles.containsKey(key)) return;
        profiles.remove(key);
        if (key.equals(profile)) profile = profiles.keySet().iterator().next();
        markDirty();
    }

    /** A server address as the profiles keep it: trimmed, lower case ("" for nothing or a singleplayer world). */
    public static String serverKey(String address) {
        if (address == null || address.startsWith("sp:")) return "";
        return address.trim().toLowerCase(java.util.Locale.ROOT);
    }

    /** The key of the profile that turns on by itself on this server, or null. */
    public String profileFor(String server) {
        String k = serverKey(server);
        if (k.isEmpty()) return null;
        for (Map.Entry<String, Profile> e : profiles.entrySet()) if (e.getValue().servers.contains(k)) return e.getKey();
        return null;
    }

    /** Profile `key` turns on by itself on this server (on), or not any more (off). A server has one such profile. */
    public void bindServer(String key, String server, boolean on) {
        String k = serverKey(server);
        Profile p = profiles.get(key);
        if (k.isEmpty() || p == null) return;
        for (Profile other : profiles.values()) other.servers.remove(k);
        if (on && p.servers.size() < PROFILE_SERVERS) p.servers.add(k);
        markDirty();
    }

    public void markDirty() {
        dirty = true;
    }

    public void saveIfDirty() {
        if (dirty) save();
    }

    public void save() {
        if (BenchPlan.running()) { // (the settings of a moment: a game that is closed while it tries them must not keep them)
            dirty = true;
            return;
        }
        dirty = false;
        if (dir == null) return;
        try {
            Files.createDirectories(dir);
            for (Profile p : profiles.values()) {
                for (ModuleData m : p.modules.values()) {
                    if (!Float.isFinite(m.x)) m.x = -1f;
                    if (!Float.isFinite(m.y)) m.y = -1f;
                }
            }
            // Written next to the file and moved over it: a game closed (or crashed) in the middle of a write leaves
            // the old settings, not half a file.
            Path file = dir.resolve("hammerclient.json");
            Path tmp = dir.resolve("hammerclient.json.tmp");
            Files.writeString(tmp, GSON.toJson(this), StandardCharsets.UTF_8);
            try {
                Files.move(tmp, file, StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE);
            } catch (AtomicMoveNotSupportedException e) {
                Files.move(tmp, file, StandardCopyOption.REPLACE_EXISTING);
            }
        } catch (Exception e) {
            Log.warn("Nie udało się zapisać ustawień", e);
        }
    }
}
