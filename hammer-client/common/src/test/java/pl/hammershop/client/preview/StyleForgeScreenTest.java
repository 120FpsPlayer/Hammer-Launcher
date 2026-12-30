package pl.hammershop.client.preview;

import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import pl.hammershop.client.Hammer;
import pl.hammershop.client.core.Styles208;
import pl.hammershop.client.core.Styles208Things;
import pl.hammershop.client.module.Modules;
import pl.hammershop.client.screens.StyleForgeScreen;
import pl.hammershop.client.ui.Ui;

import java.io.File;
import java.nio.file.Files;
import java.util.HashMap;

import static org.junit.jupiter.api.Assertions.*;

/** The window „Kuźnia stylów” with made-up pictures ({@link MadeTextures}): every page draws, a click dresses a thing, a code goes to a friend and back. */
class StyleForgeScreenTest {
    private static final int W = 1366, H = 768;
    private static FakePlatform platform;
    private static File out;

    @BeforeAll
    static void init() throws Exception {
        platform = new FakePlatform(Files.createTempDirectory("hammer-forge"));
        platform.textures = new MadeTextures();
        out = new File(System.getProperty("hammer.preview.dir", "build/preview"));
        out.mkdirs();
    }

    @BeforeEach
    void fresh() {
        Hammer.init(platform);
        platform.missing.clear();
        Hammer.input().reset();
        for (Styles208Things.Thing t : Styles208Things.things()) Modules.styleForge.set(t.id(), null);
        while (!Modules.styleForge.saved().isEmpty()) Modules.styleForge.forget(0);
        platform.copied = null;
    }

    private static Java2DGfx frame(StyleForgeScreen s, int w, int h, float x, float y) {
        Java2DGfx g = new Java2DGfx(w, h, 2);
        int before = Hammer.problemCount();
        assertTrue(Hammer.renderScreen(s, g, x, y), "the forge drew");
        assertEquals(before, Hammer.problemCount(), "nothing went wrong");
        return g;
    }

    private static StyleForgeScreen open(String what) {
        StyleForgeScreen s = new StyleForgeScreen(what);
        s.state.probe = new HashMap<>();
        s.state.opened = System.nanoTime() - 4_000_000_000L;
        s.opened();
        platform.shown = s;
        frame(s, W, H, 0, 0);
        frame(s, W, H, 0, 0);
        return s;
    }

    private static void click(StyleForgeScreen s, String id) {
        float[] r = s.state.probe.get(id);
        assertNotNull(r, "„" + id + "” is there: " + s.state.probe.keySet());
        float k = Ui.uiScale(new Java2DGfx(W, H, 2)), x = (r[0] + r[2] / 2) * k, y = (r[1] + r[3] / 2) * k;
        frame(s, W, H, x, y);
        Hammer.input().mouseDown(0);
        frame(s, W, H, x, y);
        Hammer.input().mouseUp(0);
        frame(s, W, H, x, y);
    }

    @Test
    void everyPageDrawsAtEverySizeInBothLanguages() throws Exception {
        for (Styles208Things.Thing t : Styles208Things.things()) {
            StyleForgeScreen s = open(t.id());
            assertEquals(t.id(), s.shown());
            for (int i = 0; i < 6; i++) frame(s, W, H, 400, 300);
            if (t.id().equals("sword")) frame(s, W, H, 0, 0).save(new File(out, "F-kuznia.png"));
        }
        for (String more : new String[] {"hit", "hitbox", "sword"}) {
            for (int[] size : new int[][] {{1920, 1080}, {854, 480}, {640, 480}}) {
                StyleForgeScreen s = open(more);
                frame(s, size[0], size[1], 10, 10);
            }
        }
        platform.textures = null;
        try {
            // pictures that cannot be reached: the window still opens, nothing breaks
            frame(open("sword"), W, H, 0, 0);
        } finally {
            platform.textures = new MadeTextures();
        }
    }

    @Test
    void aClickDressesAThingAndAsInTheGameTakesItOffAgain() {
        StyleForgeScreen s = open("sword");
        String look = Styles208.STYLES.get(2).id();
        click(s, "look." + look);
        assertEquals(look, Hammer.style("sword").look().id());
        assertNull(Hammer.style("tools"), "only the sword");
        click(s, "look.game");
        assertNull(Hammer.style("sword"), "as in the game");
        Modules.styleForge.set("sword", new Styles208.Spec(look, -1, 0, 0, 100, false, 50));
        Modules.styleForge.setEnabled(false);
        assertNull(Hammer.style("sword"), "the module off: everything is the game's");
        Modules.styleForge.setEnabled(true);
        assertNotNull(Hammer.style("sword"), "and what was chosen is kept");
    }

    /** The skins of the launcher's Szafa stand under the sword: a click wears one here and tells the launcher, a style lies over that skin alone, „Przywróć” gives the skin back. */
    @Test
    void aSkinOfTheWardrobeIsWornStyledAndGivenBack() throws Exception {
        var c = Hammer.config();
        java.nio.file.Path told = platform.configDir().resolve("hammerclient-look.json"), file = platform.configDir().resolve("hammerclient-launcher.json");
        Files.deleteIfExists(told);
        try {
            // Hammer+ covers two swords and a pickaxe; the ice sword is worn and was reforged in the launcher
            Files.writeString(file, "{\"plus\": {\"active\": true, \"until\": 0}, \"plusSet\": {\"sword\": [\"sword_ice\", \"sword_fire\"], \"pickaxe\": [\"pickaxe_neon\"]},"
                    + " \"cosmetics\": {\"sword\": \"sword_ice\"}, \"forge\": {\"sword\": {\"color\": \"ff3355\", \"glow\": \"33ccff\", \"specks\": \"snow\", \"text\": \"KOWAL\"}}}");
            Hammer.init(platform);
            c = Hammer.config();
            StyleForgeScreen s = open("sword");
            assertEquals("sword_ice", s.shown(), "it opens on what is in the hand");
            assertNotNull(s.state.probe.get("made"), "how the launcher reforged it is said");
            assertNull(s.state.probe.get("skin.sword_ice"), "the row holds a button for the kind, not every sword");
            for (int i = 0; i < 8; i++) frame(s, W, H, 0, 0);
            frame(s, W, H, 0, 0).save(new File(out, "F-kuznia-szafa.png"));
            // the window of the swords: a click beside it only closes it, so does the cross
            click(s, "closet.sword");
            assertNotNull(s.state.probe.get("skin.sword"));
            assertNotNull(s.state.probe.get("skin.sword_ice"));
            assertNull(s.state.probe.get("skin.sword_neon"), "only what the player may wear");
            for (int i = 0; i < 40; i++) frame(s, W, H, 0, 0);
            frame(s, W, H, 0, 0).save(new File(out, "F-kuznia-szafa-miecze.png"));
            click(s, "entry.tools");
            assertEquals("sword_ice", s.shown(), "a click beside the window does nothing else");
            s.state.probe.clear();
            frame(s, W, H, 0, 0);
            assertNull(s.state.probe.get("skins"), "closed");
            click(s, "closet.sword");
            click(s, "skins.close");
            s.state.probe.clear();
            frame(s, W, H, 0, 0);
            assertNull(s.state.probe.get("skins"), "closed by the cross");

            // a style over the skin: only that skin, not the game's sword and no other skin
            click(s, "look.neon");
            assertEquals("neon", Hammer.style("sword_ice").look().id());
            assertNull(Hammer.style("sword"));
            for (int i = 0; i < 8; i++) frame(s, W, H, 0, 0);
            frame(s, W, H, 0, 0).save(new File(out, "F-kuznia-szafa-styl.png"));
            click(s, "reset");
            assertNull(Hammer.style("sword_ice"), "the skin as it was picked");
            assertEquals("sword_ice", s.shown());
            assertNotNull(c.forge.get("sword"), "what was reforged in the launcher stays");

            // another skin: worn at once, and the launcher is told
            wear(s, "sword", "sword_fire");
            assertEquals("sword_fire", c.itemSkins.get("sword"));
            assertNull(c.forge.get("sword"), "the letters of the other one are not carried over");
            assertEquals("sword_fire", s.shown());
            var items = com.google.gson.JsonParser.parseString(Files.readString(told)).getAsJsonObject().getAsJsonObject("items");
            assertEquals("sword_fire", items.getAsJsonObject("sword").get("id").getAsString());
            long at = items.getAsJsonObject("sword").get("at").getAsLong();

            // the launcher writes its file for another reason before it has heard: the pick stays …
            touch(file, Files.readString(file));
            assertTrue(c.reloadLook());
            assertEquals("sword_fire", c.itemSkins.get("sword"));
            // … and once it has heard, its word counts again – a newer pick made in the Szafa too
            touch(file, Files.readString(file).replace("{\"plus\"", "{\"itemsAt\": {\"sword\": " + at + "}, \"plus\""));
            assertTrue(c.reloadLook());
            assertEquals("sword_ice", c.itemSkins.get("sword"));
            assertNotNull(c.forge.get("sword"));

            // taken off: the game's own sword, told as ""
            wear(s, "sword", "sword");
            assertNull(c.itemSkins.get("sword"));
            assertEquals("sword", s.shown());
            assertEquals("", com.google.gson.JsonParser.parseString(Files.readString(told)).getAsJsonObject().getAsJsonObject("items").getAsJsonObject("sword").get("id").getAsString());
            // … and put on again it looks as it was reforged at once
            wear(s, "sword", "sword_ice");
            assertEquals("KOWAL", c.forge.get("sword").words().get(0).text());

            // a skin that is not the player's is never put on; tools have two kinds of skins side by side
            assertFalse(pl.hammershop.client.core.LookSync.pick("sword", "sword_cosmic"));
            StyleForgeScreen tools = open("tools");
            assertNotNull(tools.state.probe.get("closet.pickaxe"));
            assertNotNull(tools.state.probe.get("closet.axe"));
            click(tools, "closet.axe");
            assertNotNull(tools.state.probe.get("skin.axe"));
            assertNull(tools.state.probe.get("skin.axe_neon"), "no axes yet: the window says so");
            click(tools, "skins.close");
            wear(tools, "pickaxe", "pickaxe_neon");
            assertEquals("pickaxe_neon", tools.shown());
            for (int i = 0; i < 8; i++) frame(tools, W, H, 0, 0);
            frame(tools, W, H, 0, 0).save(new File(out, "F-kuznia-szafa-narzedzia.png"));
        } finally {
            Files.deleteIfExists(file);
            Files.deleteIfExists(told);
            Hammer.init(platform);
        }
    }

    /** The window of a kind, and in it this skin. */
    private static void wear(StyleForgeScreen s, String kind, String skin) {
        click(s, "closet." + kind);
        click(s, "skin." + skin);
    }

    private static int stamps;

    /** The file written again, with a time of its own (two writes within one tick of the disk's clock would look like one). */
    private static void touch(java.nio.file.Path file, String text) throws Exception {
        Files.writeString(file, text);
        Files.setLastModifiedTime(file, java.nio.file.attribute.FileTime.fromMillis(System.currentTimeMillis() + 5000L * ++stamps));
    }

    @Test
    void aCodeGoesToAFriendAndBack() {
        StyleForgeScreen s = open("totem");
        Styles208.Spec mine = new Styles208.Spec(Styles208.STYLES.get(5).id(), 0x22CC88, 60, 20, 125, true, 50);
        Modules.styleForge.set("totem", mine);
        frame(s, W, H, 0, 0);
        click(s, "send");
        assertEquals(Styles208.code("totem", mine), platform.copied);
        Modules.styleForge.set("totem", null);
        StyleForgeScreen friend = open("sword");
        platform.clip = "masz: nic";
        click(friend, "paste");
        assertNull(Hammer.style("totem"), "no code there");
        platform.clip = platform.copied;
        click(friend, "paste");
        assertEquals(mine, Hammer.style("totem"));
        assertEquals("totem", friend.shown(), "it goes to the thing the code is for");
    }
}
