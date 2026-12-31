package pl.hammershop.client.core;

import org.junit.jupiter.api.Test;
import pl.hammershop.client.api.Platform;
import pl.hammershop.client.preview.MadeTextures;

import java.util.ArrayList;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

/** „Przekuwanie” drawn: the shapes a reforged item skin is made of, its letters, the light round things and their specks. */
class ForgedThingsTest {
    private final Platform.Textures files = new MadeTextures();

    private static void sound(float[] quads, String what) {
        assertTrue(quads.length > 0 && quads.length % (4 * Cosmetics.STRIDE) == 0, what);
        for (int i = 0; i < quads.length; i += Cosmetics.STRIDE) {
            for (int k = 0; k < Cosmetics.STRIDE; k++) assertTrue(Float.isFinite(quads[i + k]), what);
            assertTrue(quads[i + 3] >= -0.001f && quads[i + 3] <= 1.001f && quads[i + 4] >= -0.001f && quads[i + 4] <= 1.001f, what + ": on the picture");
            assertEquals(1, Math.sqrt(quads[i + 5] * quads[i + 5] + quads[i + 6] * quads[i + 6] + quads[i + 7] * quads[i + 7]), 0.01, what + ": a normal");
        }
    }

    @Test
    void everyItemSkinCanBeDrawnByUsInEveryState() {
        int n = 0;
        for (String slot : ItemSkins.SLOTS) {
            List<String> states = new ArrayList<>(List.of(""));
            if (slot.equals(ItemSkins.BOW)) states.addAll(List.of("_pulling_0", "_pulling_1", "_pulling_2"));
            if (slot.equals(ItemSkins.SHIELD)) states.add("_blocking");
            if (slot.equals(ItemSkins.TRIDENT)) states.add("_throwing");
            if (slot.equals(ItemSkins.ROD)) states.add("_cast");
            for (String id : ItemSkins.ids(slot)) {
                if (getClass().getResource("/assets/hammerclient/models/item/" + id + ".json") == null) continue; // (a season's, drawn a moment later than its name)
                for (String state : states) {
                    ItemMesh m = ItemMesh.load(files, "hammerclient:item/" + id + state);
                    assertNotNull(m, id + state);
                    assertEquals(!slot.equals(ItemSkins.SHIELD) && !slot.equals(ItemSkins.TRIDENT), m.flat, id + state);
                    for (ItemMesh.Layer l : m.layers) {
                        sound(l.quads(), id + state);
                        assertNotNull(files.file(l.texture().replace(":", ":textures/") + ".png"), l.texture() + " is there");
                    }
                    float[] hold = new float[16], left = new float[16];
                    m.hold("firstperson", false, hold);
                    m.hold("firstperson", true, left);
                    double turned = hold[0] * (hold[5] * hold[10] - hold[6] * hold[9]) - hold[4] * (hold[1] * hold[10] - hold[2] * hold[9]) + hold[8] * (hold[1] * hold[6] - hold[2] * hold[5]);
                    assertTrue(turned > 0.01 && turned < 9, id + state + " is held the right way round: " + turned);
                    n++;
                }
            }
        }
        assertTrue(n >= 6 * 6 + 3 * 6 + 6 + 6, "skins and states: " + n);
        assertNull(ItemMesh.load(files, "hammerclient:item/nothing_like_that"));
    }

    @Test
    void lettersFitOnEveryKindOfItem() {
        for (String slot : ItemSkins.SLOTS) {
            ItemMesh.Letters l = ItemMesh.letters(slot, new Forge.Word("Żółta-Kuźnia_1!", null), null);
            assertNotNull(l, slot);
            sound(l.quads(), slot);
            assertEquals(l.quads().length * 4, l.edge().length, "a dark edge four times round");
            for (int i = 0; i < l.quads().length; i += Cosmetics.STRIDE) {
                float x = l.quads()[i], y = l.quads()[i + 1], z = l.quads()[i + 2];
                // the flat ones lie in the item's square; a shield and a trident hang round the hand
                if (slot.equals(ItemSkins.SHIELD) || slot.equals(ItemSkins.TRIDENT)) assertTrue(Math.abs(x) < 0.45 && Math.abs(y) < 0.95 && Math.abs(z) < 0.2, slot);
                else assertTrue(x > 0 && x < 1 && y > 0 && y < 1 && z > 0.4 && z < 0.6, slot);
            }
        }
        assertNull(ItemMesh.letters(ItemSkins.SWORD, null, null));
        assertNull(ItemMesh.letters(ItemSkins.SWORD, new Forge.Word("", null), null));
        assertNull(ItemMesh.letters(Cosmetics.WINGS, new Forge.Word("Hej", null), null));
        assertSame(ItemMesh.letters(ItemSkins.SWORD, new Forge.Word("Hej", null), null), ItemMesh.letters(ItemSkins.SWORD, new Forge.Word("Hej", null), null), "laid once");
    }

    @Test
    void theLightRoundAThingEndsSoftly() {
        for (String slot : List.of(ItemSkins.SHIELD, ItemSkins.TRIDENT, Forge.CAPE)) {
            ItemMesh.Light l = ItemMesh.outline(slot, 96);
            assertNotNull(l, slot);
            sound(l.quads(), slot);
            int most = 0;
            for (int i = 0; i < 96; i++) for (int at : new int[] {i, 95 * 96 + i, i * 96, i * 96 + 95}) assertEquals(0, l.argb()[at] >>> 24, slot + " is not cut off at its picture's edge");
            for (int c : l.argb()) most = Math.max(most, c >>> 24);
            assertTrue(most > 200, slot);
        }
        assertNull(ItemMesh.outline(Cosmetics.HAT, 96));

        Cosmetics.Item wings = Cosmetics.item(Cosmetics.WINGS, "angel");
        Platform.Raw r = files.file("hammerclient:" + wings.texture());
        List<float[]> quads = new ArrayList<>();
        for (Cosmetics.Part p : wings.parts) quads.add(p.quads);
        int[] mask = ForgeSpecks.mask(r.argb(), r.w(), r.h(), quads);
        int solid = 0;
        for (int i = 0; i < mask.length; i++) {
            assertEquals(0xFFFFFF, mask[i] & 0xFFFFFF);
            if (mask[i] >>> 24 > 200) solid++;
        }
        assertTrue(solid > mask.length / 50);
        for (float[] q : quads) {
            float[] out = ItemMesh.shell(q, 0.05f);
            sound(out, "the shell");
            assertEquals(q.length, out.length);
            for (int i = 0; i < q.length; i += Cosmetics.STRIDE) assertTrue(Math.hypot(Math.hypot(out[i] - q[i], out[i + 1] - q[i + 1]), out[i + 2] - q[i + 2]) < 0.13, "a little way out only");
        }
    }

    @Test
    void specksStayRoundTheThingAndNeverPileUp() {
        Fx.clear();
        for (String specks : Forge.SPECKS) {
            Forge.Mark mark = new Forge.Mark(0x33FF88, -1, specks, null);
            int before = Fx.particles();
            for (String slot : Forge.SLOTS) if (!slot.equals(Cosmetics.TRAIL)) for (long t = 0; t < 4; t++) ForgeSpecks.worn(mark, slot, 10, 64, -5, 40, false, t);
            assertEquals(Forge.SLOTS.size() - 1, Fx.particles() - before, specks + ": one from each thing in four ticks");
            Fx.clear();
        }
        ForgeSpecks.worn(null, Cosmetics.HAT, 0, 0, 0, 0, false, 0);
        ForgeSpecks.worn(new Forge.Mark(-1, 0xFF0000, null, null), Cosmetics.HAT, 0, 0, 0, 0, false, 0);
        assertEquals(0, Fx.particles(), "a glow alone gives off nothing");
        // however many reforged players stand round: the engine's own limit holds
        for (int i = 0; i < 40_000; i++) ForgeSpecks.worn(new Forge.Mark(-1, -1, "stars", null), Cosmetics.HAT, i % 50, 64, 0, 0, false, i);
        assertTrue(Fx.particles() <= 768, "" + Fx.particles());
        Fx.clear();

        // a trail in one's own colour: dust stays the game's particle, only its colour is another
        List<Integer> colors = new ArrayList<>();
        Trails.Spawner own = ForgeSpecks.trail(0x2255FF, (type, x, y, z, color, size, vx, vy, vz) -> {
            assertEquals("dust", type);
            colors.add(color);
        });
        own.spawn("dust", 0, 0, 0, 0xFF8800, 1, 0, 0, 0);
        own.spawn("flame", 0, 0, 0, 0, 1, 0, 0, 0);
        own.spawn("heart", 0, 0, 0, 0, 1, 0, 0, 0);
        assertEquals(List.of(ForgeColor.apply(0xFFFF8800, 0x2255FF) & 0xFFFFFF), colors);
        assertEquals(2, Fx.particles());
        Fx.clear();
    }

    /** Where the player puts the words: they move and grow, but they stay on the thing – long ones less than short ones. */
    @org.junit.jupiter.api.Test
    void theWordsMoveOnlyOnTheThing() {
        for (String slot : ItemSkins.SLOTS) {
            for (String text : new String[] {"GG", "Hammerek12"}) {
                float[] usual = middle(ItemMesh.letters(slot, new Forge.Word(text, null), null));
                org.junit.jupiter.api.Assertions.assertArrayEquals(usual, middle(ItemMesh.letters(slot, new Forge.Word(text, new Forge.Place(0, ItemSkins.SHIELD.equals(slot) ? 75 : 0, 100)), null)), 1e-3f, slot);
                for (int along : new int[] {-100, 100}) for (int across : new int[] {-100, 100}) for (int size : new int[] {40, 130}) {
                    ItemMesh.Letters l = ItemMesh.letters(slot, new Forge.Word(text, new Forge.Place(along, across, size)), null);
                    float low = ItemSkins.SHIELD.equals(slot) ? -12 : ItemSkins.TRIDENT.equals(slot) ? -17 : -1.5f, high = ItemSkins.SHIELD.equals(slot) ? 12 : 17.5f;
                    for (int i = 0; i < l.quads().length; i += Cosmetics.STRIDE) {
                        float x = l.quads()[i] * 16, y = l.quads()[i + 1] * 16;
                        org.junit.jupiter.api.Assertions.assertTrue(x > low && x < high && y > low && y < high, slot + " „" + text + "” " + along + "," + across + " " + size + ": " + x + ", " + y);
                    }
                }
            }
            float[] a = middle(ItemMesh.letters(slot, new Forge.Word("GG", new Forge.Place(100, 0, 100)), null)), b = middle(ItemMesh.letters(slot, new Forge.Word("GG", new Forge.Place(-100, 0, 100)), null));
            org.junit.jupiter.api.Assertions.assertTrue(Math.hypot(a[0] - b[0], a[1] - b[1]) > 3, slot + ": it really moves");
        }
    }

    private static float[] middle(ItemMesh.Letters l) {
        float x0 = 99, x1 = -99, y0 = 99, y1 = -99;
        for (int i = 0; i < l.quads().length; i += Cosmetics.STRIDE) {
            x0 = Math.min(x0, l.quads()[i] * 16);
            x1 = Math.max(x1, l.quads()[i] * 16);
            y0 = Math.min(y0, l.quads()[i + 1] * 16);
            y1 = Math.max(y1, l.quads()[i + 1] * 16);
        }
        return new float[] {(x0 + x1) / 2, (y0 + y1) / 2};
    }
}
