package pl.hammershop.client.core;

import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import org.junit.jupiter.api.Test;

import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** Item skins: the list, the files every skin needs, who may wear one and what is known about other players. */
class ItemSkinsTest {
    private static final String ASSETS = "/assets/hammerclient/";

    private static Config launcher(String json) throws Exception {
        Path dir = Files.createTempDirectory("hammer-itemskins");
        Files.writeString(dir.resolve("hammerclient-launcher.json"), json);
        return Config.load(dir);
    }

    private static JsonObject json(String path) throws Exception {
        try (InputStream in = ItemSkinsTest.class.getResourceAsStream(path)) {
            assertNotNull(in, path);
            return JsonParser.parseString(new String(in.readAllBytes(), java.nio.charset.StandardCharsets.UTF_8)).getAsJsonObject();
        }
    }

    private static boolean exists(String path) {
        return ItemSkinsTest.class.getResource(path) != null;
    }

    @Test
    void threeSlotsWithAtLeastFiveSkinsEach() {
        assertEquals(List.of(ItemSkins.SWORD, ItemSkins.PICKAXE, ItemSkins.BOW), ItemSkins.SLOTS);
        Set<String> seen = new HashSet<>();
        for (String slot : ItemSkins.SLOTS) {
            assertTrue(ItemSkins.ids(slot).size() >= 5, slot);
            for (String id : ItemSkins.ids(slot)) {
                assertTrue(id.matches("[a-z0-9_-]{1,32}") && id.startsWith(slot + "_"), id);
                assertTrue(seen.add(id), id + " twice");
                assertEquals(id, ItemSkins.valid(slot, id));
            }
        }
        assertEquals(seen.size(), ItemSkins.all().size());
        assertNull(ItemSkins.valid(ItemSkins.SWORD, "bow_fire"), "a bow's skin is not a sword's");
        assertNull(ItemSkins.valid("axe", "sword_fire"));
        assertNull(ItemSkins.valid(ItemSkins.SWORD, null));
        // none of them is also a cosmetic's id – the launcher and the bot keep one list of ids per slot
        for (String id : seen) for (String slot : List.of(Cosmetics.WINGS, Cosmetics.HALO, Cosmetics.HAT, Cosmetics.PET, Cosmetics.TRAIL)) assertNull(Cosmetics.valid(slot, id), id);
    }

    @Test
    void everySkinHasItsTextureModelAndItemDefinition() throws Exception {
        for (String slot : ItemSkins.SLOTS) {
            for (String id : ItemSkins.ids(slot)) {
                List<String> textures = new ArrayList<>(List.of(id));
                if (ItemSkins.BOW.equals(slot)) for (int i = 0; i < 3; i++) textures.add(id + "_pulling_" + i);
                for (String name : textures) {
                    assertTrue(exists(ASSETS + "textures/item/" + name + ".png"), name + ".png");
                    JsonObject model = json(ASSETS + "models/item/" + name + ".json");
                    assertEquals(ItemSkins.BOW.equals(slot) ? "minecraft:item/bow" : "minecraft:item/handheld", model.get("parent").getAsString(), name);
                    assertEquals("hammerclient:item/" + name, model.getAsJsonObject("textures").get("layer0").getAsString());
                }
                JsonObject item = json(ASSETS + "items/" + id + ".json").getAsJsonObject("model");
                if (ItemSkins.BOW.equals(slot)) {
                    // the bow keeps its pull: the same steps as the game's own bow
                    assertEquals("minecraft:condition", item.get("type").getAsString());
                    assertEquals("minecraft:using_item", item.get("property").getAsString());
                    assertEquals("hammerclient:item/" + id, item.getAsJsonObject("on_false").get("model").getAsString());
                    JsonObject pulled = item.getAsJsonObject("on_true");
                    assertEquals("minecraft:use_duration", pulled.get("property").getAsString());
                    assertEquals("hammerclient:item/" + id + "_pulling_0", pulled.getAsJsonObject("fallback").get("model").getAsString());
                    assertEquals(2, pulled.getAsJsonArray("entries").size());
                    // … and for Minecraft up to 1.21.3 the same in the model's "overrides"
                    assertEquals(3, json(ASSETS + "models/item/" + id + ".json").getAsJsonArray("overrides").size());
                } else {
                    assertEquals("hammerclient:item/" + id, item.get("model").getAsString());
                }
            }
        }
    }

    @Test
    void theSameSkinsAsTheLauncherShows() throws Exception {
        Path ui = Path.of("..", "..", "hammer-launcher", "src", "renderer", "assets", "itemskins", "itemskins.json");
        JsonObject root = JsonParser.parseString(Files.readString(ui)).getAsJsonObject();
        List<String> slots = new ArrayList<>();
        for (JsonElement s : root.getAsJsonArray("slots")) slots.add(s.getAsJsonObject().get("id").getAsString());
        assertEquals(ItemSkins.SLOTS, slots);
        for (String slot : ItemSkins.SLOTS) {
            List<String> launcher = new ArrayList<>();
            for (JsonElement e : root.getAsJsonArray("items")) {
                JsonObject o = e.getAsJsonObject();
                if (!slot.equals(o.get("slot").getAsString())) continue;
                launcher.add(o.get("id").getAsString());
                assertTrue(Files.exists(ui.resolveSibling(o.get("id").getAsString() + ".png")), o.get("id").getAsString());
                assertFalse(o.get("full").getAsString().isBlank());
            }
            assertEquals(ItemSkins.ids(slot), launcher, slot);
        }
    }

    @Test
    void ownSkinWithHammerPlusOrWhenItIsOwned() throws Exception {
        Config c = launcher("{\"cosmetics\":{\"sword\":\"sword_fire\",\"pickaxe\":\"pickaxe_ice\",\"bow\":\"sword_fire\",\"trail\":\"rainbow\"},"
                + "\"unlocked\":{\"pickaxe\":[\"pickaxe_ice\",\"nope\"],\"bow\":[\"bow_neon\"]}}");
        assertEquals(Map.of("sword", "sword_fire", "pickaxe", "pickaxe_ice"), c.itemSkins, "a sword's skin in the bow's slot is dropped");
        assertEquals("rainbow", c.trail, "the other cosmetics are read as before");
        assertEquals("sword_fire", ItemSkins.own(c, ItemSkins.SWORD, true));
        assertNull(ItemSkins.own(c, ItemSkins.SWORD, false), "Hammer+ only – unless this one is owned");
        assertEquals("pickaxe_ice", ItemSkins.own(c, ItemSkins.PICKAXE, false), "bought in the shop or unlocked with a code");
        assertNull(ItemSkins.own(c, ItemSkins.BOW, true), "nothing picked");
        assertTrue(c.owns(ItemSkins.BOW, "bow_neon"));
        assertTrue(Config.UNLOCK_SLOTS.containsAll(ItemSkins.SLOTS));
        assertTrue(Config.UNLOCK_SLOTS.containsAll(List.of("capes", "wings", "halo", "hat", "pet", "trail", "emotes", "skies")));

        // an older launcher writes no item skins; a broken value is nothing
        assertTrue(launcher("{\"cosmetics\":{\"wings\":\"angel\"}}").itemSkins.isEmpty());
        assertTrue(launcher("{\"cosmetics\":{\"sword\":7,\"pickaxe\":[\"pickaxe_ice\"],\"bow\":\"\"}}").itemSkins.isEmpty());
        assertTrue(launcher("{}").itemSkins.isEmpty());
    }

    @Test
    void aSkinTakenOffInTheLauncherIsGoneOnTheNextRead() throws Exception {
        Path dir = Files.createTempDirectory("hammer-itemskins");
        Path file = dir.resolve("hammerclient-launcher.json");
        Files.writeString(file, "{\"plus\":{\"active\":true,\"until\":0},\"cosmetics\":{\"sword\":\"sword_cosmic\"}}");
        Config c = Config.load(dir);
        assertEquals("sword_cosmic", c.itemSkins.get("sword"));
        Files.writeString(file, "{\"plus\":{\"active\":true,\"until\":0},\"cosmetics\":{\"bow\":\"bow_hammer\"}}");
        Files.setLastModifiedTime(file, java.nio.file.attribute.FileTime.fromMillis(System.currentTimeMillis() + 5000));
        assertTrue(c.reloadLook());
        assertEquals(Map.of("bow", "bow_hammer"), c.itemSkins);
        Files.writeString(file, "{\"plus\":{\"active\":true,\"until\":0}}");
        Files.setLastModifiedTime(file, java.nio.file.attribute.FileTime.fromMillis(System.currentTimeMillis() + 9000));
        assertTrue(c.reloadLook());
        assertTrue(c.itemSkins.isEmpty());
    }

    @Test
    void otherPlayersSkinsComeWithTheirLooks() {
        assertEquals(Map.of("sword", "sword_ice", "bow", "bow_fire"),
                ItemSkins.parse(JsonParser.parseString("{\"cape\":\"gold\",\"sword\":\"sword_ice\",\"bow\":\"bow_fire\",\"pickaxe\":\"sword_ice\",\"axe\":\"x\"}")));
        assertTrue(ItemSkins.parse(JsonParser.parseString("{\"wings\":\"angel\"}")).isEmpty(), "an older bot says nothing about items");
        assertTrue(ItemSkins.parse(null).isEmpty());
        assertTrue(ItemSkins.parse(JsonParser.parseString("\"sword_ice\"")).isEmpty());

        String a = "0123456789ab4def0123456789abcdef";
        String b = "fedcba987654421001234567890abcde";
        Capes.accept(List.of(a, b), "{\"capes\":{},\"looks\":{\"" + a + "\":{\"wings\":\"angel\",\"sword\":\"sword_neon\",\"pickaxe\":\"pickaxe_emerald\"}}}");
        assertEquals(Map.of("sword", "sword_neon", "pickaxe", "pickaxe_emerald"), ItemSkins.others(a));
        assertTrue(ItemSkins.others(b).isEmpty(), "asked about and not in the answer: nothing");
        // the next answer replaces the one before: a skin taken off is gone for the others too
        Capes.accept(List.of(a), "{\"capes\":{},\"looks\":{\"" + a + "\":{\"bow\":\"bow_ice\"}}}");
        assertEquals(Map.of("bow", "bow_ice"), ItemSkins.others(a));
        Capes.accept(List.of(a), "{\"capes\":{}}");
        assertTrue(ItemSkins.others(a).isEmpty(), "an older bot sends no looks");
    }
}
