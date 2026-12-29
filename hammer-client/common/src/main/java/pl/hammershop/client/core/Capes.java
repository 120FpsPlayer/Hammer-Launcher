package pl.hammershop.client.core;

import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import pl.hammershop.client.Hammer;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.TimeUnit;

/**
 * Hammer capes. Your own comes from the launcher: Hammer and Żar for everybody; the others, a
 * picture of your own (config/hammerclient/cape.png, seen only by you) and your design – with Hammer+ or bought in the
 * Sklep; the ones unlocked with a code (Przedmioty na kod, item capes "item/&lt;key&gt;" too – see {@link ItemCapes}). Other
 * players' capes and cosmetics ({@link Cosmetics}) are asked from the shop's server by their account id – in small
 * batches, in the background, remembered for a while – so players with Hammer Client see each other's. Nothing here can
 * ever stall or break the game: every failure just means "no cape".
 */
public final class Capes {
    /** The still capes that ship with the client (assets/hammerclient/textures/capes/&lt;id&gt;.png; the list is capes.json's). */
    public static final Set<String> KNOWN = Set.of("hammer", "gold", "ember", "royal", "frost", "crimson",
            "redsun", "synthwave", "nightpeaks", "mistwood", "sakura", "planets", "dragoneye", "ace", "crest", "pirate",
            "whitered", "circuit", "camo", "honey", "watermelon", "crystal", "pixelhearts", "sweater", "paintdrip", "panda",
            "pumpkin", "goldwings", "arcade", "kitty", "rose");
    /** The capes everybody may wear – no Hammer+ needed. */
    public static final Set<String> FREE = Set.of("hammer", "ember");
    /** The player's own picture (Hammer+, or bought in the Sklep), drawn as the texture textures/capes/custom.png. */
    public static final String CUSTOM = "custom";
    /** A designed cape (Kreator peleryny – Hammer+, or bought in the Sklep): its code comes along ({@link CapeDesign}) – everybody with Hammer Client sees it. */
    public static final String DESIGN = "design";

    private static int[] customSize;
    private static boolean customTried;
    /** The picture's file as it was read (its time and size) – another one put in while the game runs is read too. */
    private static long customStamp;
    private static long customLooked;
    private static final long LOOK_MS = 2_000;

    private static final long KEEP_MS = 10 * 60_000L;
    private static final int BATCH = 80;

    private record Entry(String cape, Cosmetics.Look look, long at) {
    }

    private static final Map<String, Entry> CACHE = new ConcurrentHashMap<>();
    private static final Set<String> QUEUE = ConcurrentHashMap.newKeySet();
    /** Being asked about right now – not queued again until the answer is in. */
    private static final Set<String> PENDING = ConcurrentHashMap.newKeySet();
    private static volatile boolean busy;
    private static volatile long nextAt;
    private static int ticks;
    private static HttpClient http;

    private Capes() {
    }

    /** The cape id for a player (account id as 32 hex digits), or null. Called for every drawn player – it never waits. */
    public static String of(String uuid, boolean self) {
        Config c = Hammer.config();
        if (c == null || uuid == null) return null;
        if (self) return own(c);
        if (!c.otherCapes) return null;
        Entry e = known(c, uuid);
        return e == null || e.cape.isEmpty() ? null : e.cape;
    }

    /** The wings, halo and hat of a player, or null for none. Called for every drawn player – it never waits. */
    public static Cosmetics.Look look(String uuid, boolean self) {
        Config c = Hammer.config();
        if (c == null || uuid == null) return null;
        Cosmetics.Look look = self ? Cosmetics.own(c) : c.otherCosmetics ? lookOf(known(c, uuid)) : null;
        return look == null || look.bare() ? null : look;
    }

    private static Cosmetics.Look lookOf(Entry e) {
        return e == null ? null : e.look;
    }

    /** What the shop said about another player – asked about (again) in the background when it is not known (any more). */
    private static Entry known(Config c, String uuid) {
        if (c.api.isEmpty()) return null;
        // Only real (online-mode) accounts can own a cape: their ids are version 4.
        if (uuid.length() != 32 || uuid.charAt(12) != '4') return null;
        Entry e = CACHE.get(uuid);
        if ((e == null || System.currentTimeMillis() - e.at > KEEP_MS) && QUEUE.size() < 400 && !PENDING.contains(uuid)) QUEUE.add(uuid);
        return e;
    }

    /** For {@link ItemSkins}: the shop's answer about this player is in (asked for in the background when it is not). */
    static boolean asked(Config c, String uuid) {
        return known(c, uuid) != null;
    }

    /** A cape the client can draw: one of the still ones, a moving one, a design ("design/&lt;code&gt;") or an item cape ("item/&lt;key&gt;"). */
    public static boolean known(String id) {
        if (id == null) return false;
        if (id.startsWith(CapeDesign.PREFIX)) return CapeDesign.valid(id.substring(CapeDesign.PREFIX.length()));
        if (id.startsWith(ItemCapes.PREFIX)) return ItemCapes.valid(id);
        return KNOWN.contains(id) || Cosmetics.movingCape(id) != null;
    }

    /**
     * Your own cape: a free one always; your own picture and your design while Hammer+ is active; any other one while
     * Hammer+ is active and covers it (the launcher's "plusSet" – all of them from an older launcher), or when the
     * launcher says the player owns it (bought in the shop or unlocked with a code – "unlocked"). null = none.
     */
    public static String own(Config c) {
        return own(c, Hammer.plus());
    }

    static String own(Config c, boolean plus) {
        String id = c.cape;
        if (id == null || id.isEmpty()) return null;
        if (FREE.contains(id)) return id;
        boolean yours = CUSTOM.equals(id) || DESIGN.equals(id)
                ? plus || c.owns(Config.UNLOCKED_CAPES, id) // your own picture and your design: Hammer+ itself, not its list
                : c.mayUse(plus, Config.UNLOCKED_CAPES, id);
        if (!yours) return null;
        if (CUSTOM.equals(id)) return customReady() ? CUSTOM : null;
        if (DESIGN.equals(id)) return CapeDesign.valid(c.capeDesign) ? CapeDesign.PREFIX + c.capeDesign : null;
        return known(id) ? id : null;
    }

    /** The look was read again (the launcher wrote it while the game runs): the own picture may be another one too. */
    public static void lookAgain() {
        customLooked = 0;
    }

    /** The file's time and size in one number, 0 without one. */
    private static long stamp(java.nio.file.Path file) {
        try {
            if (file == null || !java.nio.file.Files.isRegularFile(file)) return 0;
            return java.nio.file.Files.getLastModifiedTime(file).toMillis() * 31 + java.nio.file.Files.size(file);
        } catch (java.io.IOException | RuntimeException e) {
            return 0;
        }
    }

    /** Your own cape picture (on the render thread, where capes are asked for), read again when its file is another one – it must be 2:1. */
    private static boolean customReady() {
        long now = System.currentTimeMillis();
        if (customTried && (now - customLooked >= LOOK_MS || now < customLooked)) {
            customLooked = now;
            if (stamp(Hammer.config().customCapeImage()) != customStamp) customTried = false;
        }
        if (!customTried) {
            customTried = true;
            customLooked = now;
            customSize = null;
            try {
                java.nio.file.Path file = Hammer.config().customCapeImage();
                customStamp = stamp(file);
                if (customStamp != 0) {
                    int[] size = Hammer.platform().loadImage("capes/" + CUSTOM, file);
                    customSize = size != null && size[0] == size[1] * 2 ? size : null;
                    if (size != null && customSize == null) Log.warn("Własna peleryna ma zły rozmiar " + size[0] + "×" + size[1] + " – potrzebny jest układ 2:1 (np. 64×32)", null);
                }
            } catch (RuntimeException e) {
                Log.warn("Nie udało się wczytać własnej peleryny", e);
            }
        }
        return customSize != null;
    }

    /** 20 times per second: every two seconds asks about the players seen since the last time. */
    public static void tick() {
        if (++ticks % 40 != 0 || busy || QUEUE.isEmpty()) return;
        Config c = Hammer.config();
        if (c == null || c.api.isEmpty() || !(c.otherCapes || c.otherCosmetics || c.otherItemSkins)) {
            QUEUE.clear();
            return;
        }
        if (System.currentTimeMillis() < nextAt) return;
        List<String> ask = new ArrayList<>();
        long now = System.currentTimeMillis();
        for (String id : QUEUE) {
            if (ask.size() >= BATCH) break;
            Entry known = CACHE.get(id);
            if (id.matches("[0-9a-f]{32}") && (known == null || now - known.at > KEEP_MS)) ask.add(id);
            else QUEUE.remove(id);
        }
        QUEUE.removeAll(ask);
        if (ask.isEmpty()) return;
        PENDING.addAll(ask);
        busy = true;
        try {
            if (http == null) http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(6)).build();
            HttpRequest req = HttpRequest.newBuilder(URI.create(c.api + "/capes?uuids=" + String.join(",", ask)))
                    .timeout(Duration.ofSeconds(8)).header("Accept", "application/json").header("User-Agent", "HammerClient/" + Hammer.version()).GET().build();
            http.sendAsync(req, HttpResponse.BodyHandlers.ofString()).orTimeout(10, TimeUnit.SECONDS).whenComplete((res, err) -> {
                try {
                    if (err != null || res.statusCode() != 200) throw new IllegalStateException(err != null ? String.valueOf(err.getMessage()) : "HTTP " + res.statusCode());
                    accept(ask, res.body());
                } catch (RuntimeException e) {
                    nextAt = System.currentTimeMillis() + 60_000L; // the shop is unreachable: try again in a minute
                } finally {
                    PENDING.removeAll(ask);
                    busy = false;
                }
            });
        } catch (RuntimeException e) {
            PENDING.removeAll(ask);
            busy = false;
            nextAt = System.currentTimeMillis() + 60_000L;
        } catch (LinkageError e) {
            // a Java runtime without the HTTP client: capes of other players are simply not shown
            PENDING.removeAll(ask);
            busy = false;
            nextAt = Long.MAX_VALUE;
        }
    }

    /**
     * Stores an answer {"capes": {"&lt;uuid&gt;": "&lt;cape&gt;"}, "looks": {"&lt;uuid&gt;": {"cape", "wings", "halo", "hat"}}};
     * everyone asked about and not in it has nothing. "capes" is what older clients read (a still cape in place of a
     * moving one); "looks" – when the server sends it – says everything, moving capes included.
     */
    public static void accept(List<String> asked, String body) {
        JsonObject capes = null;
        JsonObject looks = null;
        JsonElement root = pl.hammershop.client.core.Json.parse(body);
        if (root.isJsonObject() && root.getAsJsonObject().get("capes") instanceof JsonObject o) capes = o;
        if (root.isJsonObject() && root.getAsJsonObject().get("looks") instanceof JsonObject o) looks = o;
        if (capes == null) throw new IllegalStateException("bad answer");
        long now = System.currentTimeMillis();
        for (String id : asked) {
            boolean full = looks != null && looks.has(id);
            Cosmetics.Look look = full ? Cosmetics.parseLook(looks.get(id)) : Cosmetics.Look.NONE;
            JsonElement v = capes.get(id);
            String still = v != null && v.isJsonPrimitive() && KNOWN.contains(v.getAsString()) ? v.getAsString() : "";
            // a moving cape this version does not know yet (a newer one): its still look-alike from "capes"
            String cape = full && look.cape() != null ? look.cape() : still;
            CACHE.put(id, new Entry(cape, look, now));
            ItemSkins.accept(id, full ? looks.get(id) : null);
            Styles.accept(id, full ? looks.get(id) : null);
            Forge.accept(id, full ? looks.get(id) : null);
        }
    }
}
