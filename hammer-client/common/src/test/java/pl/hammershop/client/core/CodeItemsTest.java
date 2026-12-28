package pl.hammershop.client.core;

import com.google.gson.JsonParser;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.io.ByteArrayOutputStream;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Przedmioty na kod: item capes ("item/&lt;key&gt;", the picture from the shop) and what the launcher says the player owns
 * through codes ("unlocked") – usable without Hammer+, and never able to break the game.
 */
class CodeItemsTest {
    private static Path launcherDir(String json) throws Exception {
        Path dir = Files.createTempDirectory("hammer-items");
        if (json != null) Files.writeString(dir.resolve("hammerclient-launcher.json"), json);
        return dir;
    }

    private static Config launcher(String json) throws Exception {
        return Config.load(launcherDir(json));
    }

    // ───────────── ids ─────────────

    @Test
    void itemCapeIds() {
        for (String id : new String[] {"item/abc123", "item/000000", "item/zzzzzz", "item/" + "a1".repeat(20), "item/k3y0fitemcapeabc"}) {
            assertTrue(ItemCapes.valid(id), id);
            assertTrue(Capes.known(id), id + " is a cape the client can draw");
        }
        for (String id : new String[] {null, "", "item/", "item/abc12", "item/" + "a".repeat(41), "item/ABC123", "item/abc-123", "item/abc_123",
                "item/abc123/x", "item/abc123.png", "item/../../x", "item/abc 123", "items/abc123", "item\\abc123", "Item/abc123", "abc123",
                "design/abc123", "item/ąbc123", "item/abc123\n"}) {
            assertFalse(ItemCapes.valid(id), String.valueOf(id));
            assertFalse(Capes.known(id), String.valueOf(id));
        }
    }

    @Test
    void otherPlayersLooksCarryItemCapes() {
        assertEquals("item/abc123def456", Cosmetics.parseLook(JsonParser.parseString("{\"cape\":\"item/abc123def456\",\"wings\":\"angel\"}")).cape());
        assertEquals("angel", Cosmetics.parseLook(JsonParser.parseString("{\"cape\":\"item/abc123def456\",\"wings\":\"angel\"}")).wings());
        for (String bad : new String[] {"\"item/ABC\"", "\"item/abc\"", "\"item/abc123/../x\"", "1", "[\"item/abc123\"]", "{\"id\":\"item/abc123\"}"}) {
            assertNull(Cosmetics.parseLook(JsonParser.parseString("{\"cape\":" + bad + "}")).cape(), bad);
        }
        // everything that was there before still is
        assertEquals("flame", Cosmetics.parseLook(JsonParser.parseString("{\"cape\":\"flame\"}")).cape());
        assertNull(Cosmetics.parseLook(JsonParser.parseString("{\"cape\":\"design/abc\"}")).cape());
    }

    @Test
    void theLauncherFileCanNameAnItemCape() throws Exception {
        assertEquals("item/abc123def456", launcher("{\"cape\":\"item/abc123def456\"}").cape);
        assertEquals("gold", launcher("{\"cape\":\"gold\"}").cape);
        for (String bad : new String[] {"\"item/AB\"", "\"item/abc\"", "\"item/abc123def456/x\"", "\"../item/abc123\"", "\"item/" + "a".repeat(41) + "\""}) {
            assertEquals("", launcher("{\"cape\":" + bad + "}").cape, bad);
        }
    }

    // ───────────── "unlocked" ─────────────

    @Test
    void skiesUnlockedWithACode() throws Exception {
        // without a "skies" list nothing changes
        Config none = launcher("{\"unlocked\":{\"capes\":[\"gold\"]}}");
        assertTrue(none.unlocked(Config.UNLOCKED_SKIES).isEmpty());
        assertFalse(none.owns(Config.UNLOCKED_SKIES, "sky_blackhole"));
        // ids exactly as the Niebo module has them; anything else in the list is left out
        Config c = launcher("{\"unlocked\":{\"skies\":[\"sky_blackhole\",\"sky_neon\",\"blackhole\",\"sky_nope\",\"SKY_NEON\",\"sky_neon \",7,null,[\"sky_icy\"]]}}");
        assertEquals(Set.of("sky_blackhole", "sky_neon"), c.unlocked(Config.UNLOCKED_SKIES));
        assertTrue(c.owns(Config.UNLOCKED_SKIES, "sky_blackhole"));
        assertTrue(c.owns(Config.UNLOCKED_SKIES, "sky_neon"));
        assertFalse(c.owns(Config.UNLOCKED_SKIES, "sky_eclipse"), "only the listed ones");
        assertFalse(c.owns(Config.UNLOCKED_CAPES, "sky_blackhole"), "per slot");
        for (String id : Skies.IDS) assertTrue(launcher("{\"unlocked\":{\"skies\":[\"" + id + "\"]}}").owns(Config.UNLOCKED_SKIES, id), id);
        for (String json : new String[] {"{\"unlocked\":{\"skies\":\"sky_blackhole\"}}", "{\"unlocked\":{\"skies\":{\"sky_blackhole\":true}}}", "{\"unlocked\":{\"skies\":null}}",
                "{\"unlocked\":{\"Skies\":[\"sky_blackhole\"]}}", "{\"skies\":[\"sky_blackhole\"]}"}) {
            assertTrue(launcher(json).unlocked(Config.UNLOCKED_SKIES).isEmpty(), json);
        }
        // it is the launcher's: never written into the player's own file
        Path dir = launcherDir("{\"unlocked\":{\"skies\":[\"sky_blackhole\"]}}");
        Config saved = Config.load(dir);
        saved.save();
        assertFalse(Files.readString(dir.resolve("hammerclient.json")).contains("sky_blackhole"));
    }

    @Test
    void readsWhatThePlayerOwnsThroughCodes() throws Exception {
        Path dir = launcherDir("{\"shopUrl\":\"https://hammershop.pl\",\"unlocked\":{\"capes\":[\"item/abc123def456\",\"gold\"],\"wings\":[\"angel\"],"
                + "\"halo\":[\"halofire\"],\"hat\":[\"crown\",\"tophat\"],\"pet\":[\"fox\"],\"emotes\":[\"wave\",\"dance\"]}}");
        Config c = Config.load(dir);
        assertEquals("https://hammershop.pl", c.shopUrl, "the rest of the file is read as before");
        assertEquals(Set.of("item/abc123def456", "gold"), c.unlocked(Config.UNLOCKED_CAPES));
        assertTrue(c.owns("capes", "item/abc123def456"));
        assertTrue(c.owns("wings", "angel"));
        assertTrue(c.owns("halo", "halofire"));
        assertTrue(c.owns("hat", "tophat"));
        assertTrue(c.owns("pet", "fox"));
        assertTrue(c.owns("emotes", "dance"));
        assertFalse(c.owns("wings", "dragon"));
        assertFalse(c.owns("hat", "angel"), "per slot");
        assertFalse(c.owns("capes", null));
        assertFalse(c.owns("nothing", "gold"));
        // never written into the player's own file
        c.save();
        assertFalse(Files.readString(dir.resolve("hammerclient.json")).contains("unlocked"));
    }

    @Test
    void aMissingOrBrokenListUnlocksNothing() throws Exception {
        String[] files = {
                null, "{}", "{\"unlocked\":null}", "{\"unlocked\":[]}", "{\"unlocked\":\"gold\"}", "{\"unlocked\":1}", "{\"unlocked\":{}}",
                "{\"unlocked\":{\"capes\":\"gold\"}}", "{\"unlocked\":{\"capes\":{\"gold\":true}}}", "{\"unlocked\":{\"capes\":[1,true,null,[\"gold\"],{\"id\":\"gold\"}]}}",
                "{\"unlocked\":{\"capes\":[\"GOLD\",\"item/x\",\"item/ABCDEF\",\"gold \",\"\",\"../gold\"]}}", "{\"unlocked\":{\"Capes\":[\"gold\"]}}",
                "{\"unlocked\":{\"capes\":[\"gold\"]", "[\"gold\"]", "",
        };
        for (String json : files) {
            Config c = launcher(json);
            for (String slot : Config.UNLOCK_SLOTS) assertTrue(c.unlocked(slot).isEmpty(), json + " " + slot);
            assertFalse(c.owns("capes", "gold"), String.valueOf(json));
        }
        // a bad id next to good ones: only that one is left out
        Config c = launcher("{\"unlocked\":{\"capes\":[\"gold\",\"GOLD\",7,\"item/abc123def456\"],\"emotes\":[\"wave\",\"wave!\"],\"wings\":\"angel\"}}");
        assertEquals(Set.of("gold", "item/abc123def456"), c.unlocked("capes"));
        assertEquals(Set.of("wave"), c.unlocked("emotes"));
        assertTrue(c.unlocked("wings").isEmpty());
    }

    @Test
    void aBrokenValueElsewhereKeepsWhatIsOwned() throws Exception {
        Config c = launcher("{\"plus\":{\"active\":true,\"until\":\"soon\"},\"unlocked\":{\"emotes\":[\"wave\"]}}");
        assertTrue(c.owns("emotes", "wave"));
    }

    @Test
    void aVeryLongListIsCut() throws Exception {
        StringBuilder list = new StringBuilder();
        for (int i = 0; i < 1000; i++) list.append(i == 0 ? "" : ",").append("\"item/key").append(String.format("%04d", i)).append('"');
        Config c = launcher("{\"unlocked\":{\"capes\":[" + list + "]}}");
        assertEquals(Config.MAX_UNLOCKED, c.unlocked("capes").size());
        assertTrue(c.owns("capes", "item/key0000"));
    }

    // ───────────── allowed without Hammer+ ─────────────

    @Test
    void anOwnedCapeIsWornWithoutHammerPlus() throws Exception {
        Config none = launcher("{\"cape\":\"gold\"}");
        assertNull(Capes.own(none, false), "a Hammer+ cape without Hammer+");
        assertEquals("gold", Capes.own(none, true));

        Config owned = launcher("{\"cape\":\"gold\",\"unlocked\":{\"capes\":[\"gold\"]}}");
        assertEquals("gold", Capes.own(owned, false), "unlocked with a code");
        assertEquals("gold", Capes.own(owned, true));

        Config item = launcher("{\"cape\":\"item/abc123def456\",\"unlocked\":{\"capes\":[\"item/abc123def456\"]}}");
        assertEquals("item/abc123def456", Capes.own(item, false));
        Config otherItem = launcher("{\"cape\":\"item/abc123def456\",\"unlocked\":{\"capes\":[\"item/zzz999zzz999\",\"gold\"]}}");
        assertNull(Capes.own(otherItem, false), "only the item that is owned");
        Config notOwned = launcher("{\"cape\":\"royal\",\"unlocked\":{\"capes\":[\"gold\"]}}");
        assertNull(Capes.own(notOwned, false));
        assertEquals("royal", Capes.own(notOwned, true), "Hammer+ still allows everything it did");

        // free capes stay free; a moving cape can be owned too
        assertEquals("hammer", Capes.own(launcher("{\"cape\":\"hammer\"}"), false));
        assertEquals("flame", Capes.own(launcher("{\"cape\":\"flame\",\"unlocked\":{\"capes\":[\"flame\"]}}"), false));
        // an owned id the client cannot draw is still no cape
        assertNull(Capes.own(launcher("{\"cape\":\"newcape\",\"unlocked\":{\"capes\":[\"newcape\"]}}"), false));
    }

    @Test
    void ownedCosmeticsAreWornWithoutHammerPlus() throws Exception {
        String worn = "\"cosmetics\":{\"wings\":\"angel\",\"halo\":true,\"haloStyle\":\"halofire\",\"hat\":\"crown\",\"pet\":\"fox\"}";
        Cosmetics.Look none = Cosmetics.own(launcher("{" + worn + "}"), false);
        assertTrue(none.bare(), "nothing without Hammer+ and without codes");

        Cosmetics.Look all = Cosmetics.own(launcher("{" + worn + "}"), true);
        assertEquals(new Cosmetics.Look(null, "angel", "halofire", "crown", "fox", null), all, "Hammer+ allows everything");

        Config some = launcher("{" + worn + ",\"unlocked\":{\"wings\":[\"angel\"],\"halo\":[\"halofire\"],\"hat\":[\"tophat\"],\"pet\":[\"fox\"]}}");
        assertEquals(new Cosmetics.Look(null, "angel", "halofire", null, "fox", null), Cosmetics.own(some, false), "each one that is owned – the crown is not");
        assertEquals(all, Cosmetics.own(some, true));

        // owned in another slot does not count; the golden halo is its own item
        Config wrongSlot = launcher("{" + worn + ",\"unlocked\":{\"hat\":[\"angel\"],\"halo\":[\"halo\"]}}");
        assertTrue(Cosmetics.own(wrongSlot, false).bare());
        assertNull(Cosmetics.own(null, true).wings());
    }

    @Test
    void anOwnedTrailIsWornWithoutHammerPlus() throws Exception {
        // every trail of the mod's own list can be owned ("unlocked.trail": bought in the launcher's shop or unlocked with a code)
        assertFalse(Cosmetics.trails().isEmpty());
        for (Cosmetics.Trail t : Cosmetics.trails()) {
            String worn = "\"plus\":{\"active\":false},\"cosmetics\":{\"trail\":\"" + t.id() + "\"}";
            Config owned = launcher("{" + worn + ",\"unlocked\":{\"trail\":[\"" + t.id() + "\"]}}");
            assertFalse(owned.plusActive);
            assertEquals(Set.of(t.id()), owned.unlocked(Cosmetics.TRAIL));
            assertEquals(t.id(), Cosmetics.own(owned, false).trail(), t.id());
            assertEquals(new Cosmetics.Look(null, null, null, null, null, t.id()), Cosmetics.own(owned, false), "the trail and nothing else");
            // without the "unlocked" entry – or without Hammer+ – it is not worn
            assertNull(Cosmetics.own(launcher("{" + worn + "}"), false).trail(), t.id());
            // Hammer+ lends every trail but a season's: that one is won, also with Hammer+
            assertEquals(t.season() > 0 ? null : t.id(), Cosmetics.own(launcher("{" + worn + "}"), true).trail(), t.id() + " with Hammer+");
        }
        String worn = "\"plus\":{\"active\":false},\"cosmetics\":{\"trail\":\"rainbow\"}";
        // another trail owned, the trail owned in another slot, a broken list, an id that is no trail: nothing
        for (String unlocked : new String[] {"{\"trail\":[\"flame\"]}", "{\"wings\":[\"rainbow\"]}", "{\"trail\":\"rainbow\"}", "{\"trail\":{\"rainbow\":true}}", "{\"trail\":[\"Rainbow\",\"rainbow \",7,null]}",
                "{\"trails\":[\"rainbow\"]}"}) {
            assertNull(Cosmetics.own(launcher("{" + worn + ",\"unlocked\":" + unlocked + "}"), false).trail(), unlocked);
        }
        // an owned trail does not unlock a trail the mod does not know, and the other slots stay as they were
        Config more = launcher("{\"plus\":{\"active\":false},\"cosmetics\":{\"wings\":\"angel\",\"trail\":\"nope\"},\"unlocked\":{\"trail\":[\"nope\",\"rainbow\"],\"wings\":[\"angel\"]}}");
        assertEquals(new Cosmetics.Look(null, "angel", null, null, null, null), Cosmetics.own(more, false));

        // picked, bought and taken off while the game runs: the launcher writes its file again and the game follows
        Path dir = launcherDir("{" + worn + "}");
        Config c = Config.load(dir);
        assertNull(Cosmetics.own(c, false).trail(), "not owned yet");
        Path file = dir.resolve("hammerclient-launcher.json");
        Files.writeString(file, "{" + worn + ",\"unlocked\":{\"trail\":[\"rainbow\",\"hearts\"]}}");
        Files.setLastModifiedTime(file, java.nio.file.attribute.FileTime.fromMillis(Files.getLastModifiedTime(file).toMillis() + 5000));
        assertTrue(c.reloadLook());
        assertEquals("rainbow", Cosmetics.own(c, false).trail(), "bought in the launcher's shop while playing");
        Files.writeString(file, "{\"plus\":{\"active\":false},\"cosmetics\":{\"trail\":\"hearts\"},\"unlocked\":{\"trail\":[\"rainbow\",\"hearts\"]}}");
        Files.setLastModifiedTime(file, java.nio.file.attribute.FileTime.fromMillis(Files.getLastModifiedTime(file).toMillis() + 10000));
        assertTrue(c.reloadLook());
        assertEquals("hearts", Cosmetics.own(c, false).trail(), "another owned trail picked");
        Files.writeString(file, "{\"plus\":{\"active\":false},\"cosmetics\":{\"trail\":\"hearts\"}}");
        Files.setLastModifiedTime(file, java.nio.file.attribute.FileTime.fromMillis(Files.getLastModifiedTime(file).toMillis() + 15000));
        assertTrue(c.reloadLook());
        assertNull(Cosmetics.own(c, false).trail(), "no longer in the list: no longer worn");
        // it is the launcher's: never written into the player's own file
        c.save();
        assertFalse(Files.readString(dir.resolve("hammerclient.json")).contains("hearts"));
    }

    @Test
    void ownedEmotesPlayWithoutHammerPlus() throws Exception {
        Config none = launcher(null);
        assertTrue(Emotes.allowed("nod", false, none), "free");
        assertFalse(Emotes.allowed("wave", false, none));
        assertTrue(Emotes.allowed("wave", true, none));
        assertFalse(Emotes.allowed("wave", false, null));

        Config owned = launcher("{\"unlocked\":{\"emotes\":[\"wave\",\"moonwalk\"],\"capes\":[\"dance\"]}}");
        assertTrue(Emotes.allowed("wave", false, owned), "unlocked with a code");
        assertFalse(Emotes.allowed("dance", false, owned), "owned as a cape is not an emote");
        assertFalse(Emotes.allowed("moonwalk", false, owned), "an emote this version does not know");
        assertFalse(Emotes.allowed("moonwalk", true, owned));
        assertFalse(Emotes.allowed(null, true, owned));
    }

    // ───────────── the picture ─────────────

    static byte[] png(int w, int h) throws Exception {
        java.awt.image.BufferedImage img = new java.awt.image.BufferedImage(w, h, java.awt.image.BufferedImage.TYPE_INT_ARGB);
        // blocks of colour, like a real cape picture (it packs small)
        for (int y = 0; y < h; y++) for (int x = 0; x < w; x++) img.setRGB(x, y, 0xFF000000 | ((x * 16 / w * 0x1F3A57 + y * 8 / h * 0x2B1907) & 0xFFFFFF));
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        assertTrue(javax.imageio.ImageIO.write(img, "png", out));
        return out.toByteArray();
    }

    @Test
    void onlyAPngInTheCapeLayoutIsACape() throws Exception {
        for (int[] ok : new int[][] {{64, 32}, {128, 64}, {256, 128}, {512, 256}, {1024, 512}, {192, 96}}) {
            byte[] p = png(ok[0], ok[1]);
            assertArrayEquals(ok, ItemCapes.capeSize(p), ok[0] + "×" + ok[1]);
        }
        for (int[] bad : new int[][] {{64, 64}, {32, 16}, {2048, 1024}, {100, 50}, {64, 31}, {128, 32}, {96, 48}}) {
            assertNull(ItemCapes.capeSize(png(bad[0], bad[1])), bad[0] + "×" + bad[1]);
        }
        byte[] good = png(64, 32);
        assertNull(ItemCapes.capeSize(null));
        assertNull(ItemCapes.capeSize(new byte[0]));
        assertNull(ItemCapes.capeSize(java.util.Arrays.copyOf(good, 20)), "cut off");
        assertNull(ItemCapes.capeSize("<html>not a picture</html>".repeat(4).getBytes()));
        byte[] jpeg = good.clone();
        jpeg[0] = (byte) 0xFF;
        jpeg[1] = (byte) 0xD8;
        assertNull(ItemCapes.capeSize(jpeg));
        byte[] big = java.util.Arrays.copyOf(good, ItemCapes.MAX_BYTES + 1);
        assertNull(ItemCapes.capeSize(big), "more than 256 KB");
    }

    // ───────────── downloading ─────────────

    private HttpServer server;
    private String api;
    private final Map<String, AtomicInteger> hits = new ConcurrentHashMap<>();
    /** The "slowkey…" pictures are answered only once this is let go. */
    private final java.util.concurrent.CountDownLatch slow = new java.util.concurrent.CountDownLatch(1);
    private java.util.concurrent.ExecutorService pool;

    @BeforeEach
    void start() throws Exception {
        ItemCapes.clear();
        byte[] good = png(128, 64);
        byte[] square = png(64, 64);
        server = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
        server.createContext("/api/launcher/items/", ex -> {
            String name = ex.getRequestURI().getPath().substring("/api/launcher/items/".length());
            hits.computeIfAbsent(name, k -> new AtomicInteger()).incrementAndGet();
            try (OutputStream out = ex.getResponseBody()) {
                switch (name) {
                    case "goodkey1.png", "goodkey2.png" -> {
                        ex.getResponseHeaders().add("Content-Type", "image/png");
                        ex.sendResponseHeaders(200, good.length);
                        out.write(good);
                    }
                    case "square01.png" -> {
                        ex.sendResponseHeaders(200, square.length);
                        out.write(square);
                    }
                    case "notpng01.png" -> {
                        byte[] html = "<html>Not here</html>".getBytes();
                        ex.sendResponseHeaders(200, html.length);
                        out.write(html);
                    }
                    case "toobig01.png", "toobig02.png" -> {
                        // a valid picture with a lot after it: once with its length said, once streamed without one
                        byte[] body = java.util.Arrays.copyOf(good, ItemCapes.MAX_BYTES + 50_000);
                        ex.sendResponseHeaders(200, name.startsWith("toobig01") ? body.length : 0);
                        try {
                            for (int at = 0; at < body.length; at += 8192) out.write(body, at, Math.min(8192, body.length - at));
                        } catch (java.io.IOException cut) {
                            // the client hung up – what it should do
                        }
                    }
                    default -> {
                        if (name.startsWith("slowkey")) {
                            try {
                                slow.await(10, TimeUnit.SECONDS);
                            } catch (InterruptedException e) {
                                Thread.currentThread().interrupt();
                            }
                        }
                        ex.sendResponseHeaders(404, -1);
                    }
                }
            } catch (java.io.IOException ignored) {
                // a closed connection
            }
        });
        pool = java.util.concurrent.Executors.newCachedThreadPool();
        server.setExecutor(pool);
        server.start();
        api = "http://127.0.0.1:" + server.getAddress().getPort() + "/api/launcher";
    }

    @AfterEach
    void stop() {
        slow.countDown();
        server.stop(0);
        pool.shutdownNow();
        ItemCapes.clear();
    }

    private static void waitFor(String id) throws Exception {
        long until = System.currentTimeMillis() + 15_000;
        while (ItemCapes.loading(id)) {
            assertTrue(System.currentTimeMillis() < until, "the download of " + id + " ends");
            Thread.sleep(10);
        }
    }

    @Test
    void downloadsThePictureInTheBackground() throws Exception {
        long now = System.currentTimeMillis();
        assertNull(ItemCapes.bytes("item/goodkey1", api, now), "never waits: nothing yet");
        waitFor("item/goodkey1");
        byte[] png = ItemCapes.bytes("item/goodkey1", api, now);
        assertNotNull(png);
        assertArrayEquals(new int[] {128, 64}, ItemCapes.capeSize(png));
        assertArrayEquals(png, ItemCapes.bytes("item/goodkey1", api, now + 10 * ItemCapes.RETRY_MS), "kept in memory");
        assertEquals(1, hits.get("goodkey1.png").get(), "downloaded once");
        // not an item cape, or no shop: nothing is asked for
        assertNull(ItemCapes.bytes("gold", api, now));
        assertNull(ItemCapes.bytes("item/goodkey2", "", now));
        assertNull(ItemCapes.bytes("item/goodkey2", null, now));
        assertFalse(ItemCapes.loading("item/goodkey2"));
        assertNull(hits.get("goodkey2.png"));
    }

    @Test
    void anythingElseIsNoCapeAndIsAskedForAgainOnlyLater() throws Exception {
        long now = System.currentTimeMillis();
        for (String key : new String[] {"square01", "notpng01", "missing1", "toobig01", "toobig02"}) {
            String id = "item/" + key;
            assertNull(ItemCapes.bytes(id, api, now), key);
            waitFor(id);
            assertNull(ItemCapes.bytes(id, api, now), key + " is no cape");
            assertFalse(ItemCapes.loading(id), key + " is not asked for again at once");
            assertNull(ItemCapes.bytes(id, api, now + ItemCapes.RETRY_MS / 2), key);
            assertFalse(ItemCapes.loading(id), key + " – not even after a while");
            assertEquals(1, hits.get(key + ".png").get(), key);
        }
        // a few minutes later it is tried again
        long later = System.currentTimeMillis() + ItemCapes.RETRY_MS + 1000;
        assertNull(ItemCapes.bytes("item/missing1", api, later));
        waitFor("item/missing1");
        assertEquals(2, hits.get("missing1.png").get());
    }

    @Test
    void aShopThatIsNotThereIsNoCape() throws Exception {
        server.stop(0);
        long now = System.currentTimeMillis();
        assertNull(ItemCapes.bytes("item/goodkey1", api, now));
        waitFor("item/goodkey1");
        assertNull(ItemCapes.bytes("item/goodkey1", api, now));
        assertFalse(ItemCapes.loading("item/goodkey1"), "not again at once");
        // a bad address never throws
        assertNull(ItemCapes.bytes("item/goodkey2", "not a url at all", now));
        waitFor("item/goodkey2");
    }

    @Test
    void atMostSoManyAtOnce() throws Exception {
        long now = System.currentTimeMillis();
        int started = 0;
        for (int i = 0; i < 20; i++) {
            ItemCapes.bytes("item/slowkey" + i, api, now);
            if (ItemCapes.loading("item/slowkey" + i)) started++;
        }
        assertEquals(4, started, "at most four downloads at the same time");
        slow.countDown();
        for (int i = 0; i < 20; i++) waitFor("item/slowkey" + i);
        // the ones that had to wait are asked for when they are drawn again
        ItemCapes.bytes("item/slowkey19", api, now);
        assertTrue(ItemCapes.loading("item/slowkey19"));
        waitFor("item/slowkey19");
    }
}
