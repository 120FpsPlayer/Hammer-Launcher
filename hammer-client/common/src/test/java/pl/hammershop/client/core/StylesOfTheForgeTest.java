package pl.hammershop.client.core;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import pl.hammershop.client.api.Platform;
import pl.hammershop.client.preview.MadeTextures;

import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.*;

/** „Kuźnia stylów”: the line it never crosses, the codes for friends, and the pictures it swaps while the game runs. */
class StylesOfTheForgeTest {
    /** „Jak w grze”, nothing set. */
    private static final Styles208.Spec GAME = new Styles208.Spec("game", -1, 0, 0, 100, false, 50);
    private MadeTextures textures;

    @BeforeEach
    @AfterEach
    void fresh() {
        Styles208Live.reset();
        textures = new MadeTextures();
    }

    private static float luma(int c) {
        return 0.299f * (c >> 16 & 255) + 0.587f * (c >> 8 & 255) + 0.114f * (c & 255);
    }

    private static Styles208.Spec spec(String style) {
        return GAME.withStyle(style);
    }

    private int[] painted(Styles208Things.Thing t, Styles208Things.Paint p, Styles208.Spec s, float time) {
        Platform.Picture pic = textures.picture(p.id());
        int[] rock = p.rock() == null ? null : textures.picture(p.rock()).levels()[0];
        return Styles208Paint.paint(t, p.layout(), s, pic.levels()[0], pic.rowW(), pic.w(), pic.h(), rock, Styles208Paint.range(t, p.layout(), pic.levels()[0], pic.rowW(), pic.w(), pic.h(), rock), time);
    }

    /** Whatever style, colour and moment: what was see-through stays as see-through as it was, what was not never becomes it. */
    @Test
    void noStyleTouchesHowSeeThroughAThingIs() {
        assertTrue(Styles208.STYLES.size() >= 18, "at least eighteen ready looks: " + Styles208.STYLES.size());
        for (Styles208Things.Thing t : Styles208Things.things()) {
            for (Styles208Things.Paint p : t.paints()) {
                int[] own = textures.picture(p.id()).levels()[0];
                for (Styles208.Style st : Styles208.STYLES) {
                    for (Styles208.Spec s : List.of(spec(st.id()), spec(st.id()).withColor(0x12E0FF).withMoving(true).withShine(100).withGlow(100))) {
                        int[] out = painted(t, p, s, 7.3f);
                        assertEquals(own.length, out.length);
                        for (int i = 0; i < own.length; i++) if (own[i] >>> 24 != out[i] >>> 24) fail(st.id() + " changes the alpha of " + p.id() + " at " + i);
                    }
                }
                if (p.id().endsWith("_wool") && !p.id().contains("white")) break; // one of the sixteen says it for all
            }
        }
    }

    /** Ores: every pixel that is not bare rock is the game's own, bit by bit – and the rock is no lighter and no darker than it was. */
    @Test
    void anOresMarksStayTheGamesOwn() {
        int ores = 0;
        for (Styles208Things.Thing t : Styles208Things.things()) {
            for (Styles208Things.Paint p : t.paints()) {
                boolean ore = p.id().endsWith("_ore");
                assertEquals(ore, p.rock() != null, p.id() + ": an ore is always told from its rock");
                if (!t.even()) {
                    assertFalse(ore, p.id());
                    continue;
                }
                int[] own = textures.picture(p.id()).levels()[0], rock = ore ? textures.picture(p.rock()).levels()[0] : null;
                if (ore) ores++;
                for (Styles208.Style st : Styles208.STYLES) {
                    for (Styles208.Spec s : List.of(spec(st.id()), spec(st.id()).withColor(0xFF2020).withGlow(100).withShine(100).withMoving(true))) {
                        int[] out = painted(t, p, s, 3.1f);
                        for (int i = 0; i < own.length; i++) {
                            if (ore && own[i] != rock[i]) assertEquals(own[i], out[i], st.id() + ": the mark of " + p.id() + " at " + i);
                            else assertEquals(luma(own[i]), luma(out[i]), 5f, st.id() + ": the light of " + p.id() + " at " + i);
                        }
                    }
                }
            }
        }
        assertTrue(ores >= 18, "coal, iron … in stone, in deepslate and in the Nether: " + ores);
    }

    /** Every ready look really is one: on a sword the picture is another one, and no two of them give the same. */
    @Test
    void everyStyleShowsAndTheyAllDiffer() {
        Styles208Things.Thing sword = Styles208Things.thing("sword");
        Styles208Things.Paint p = sword.paints().get(0);
        Set<Integer> seen = new HashSet<>();
        for (Styles208.Style st : Styles208.STYLES) {
            if (st.pattern() == Styles208.Pattern.NONE) continue;
            int[] out = painted(sword, p, spec(st.id()), 1f);
            assertFalse(java.util.Arrays.equals(out, textures.picture(p.id()).levels()[0]), st.id());
            assertTrue(seen.add(java.util.Arrays.hashCode(out)), st.id() + " looks like another one");
            for (float which = 0; which < 1; which += 0.13f) assertTrue(Styles208Paint.speck(spec(st.id()), which) >= 0, st.id());
        }
        assertEquals(-1, Styles208Paint.speck(GAME, 0.4f), "„Jak w grze” leaves the particles their own colours");
    }

    // ───────────── the codes for a friend ─────────────

    @Test
    void aCodeSaysEverythingAndOnlyARightOneIsTaken() {
        Random r = new Random(5);
        for (int n = 0; n < 3000; n++) {
            Styles208Things.Thing t = Styles208Things.things().get(r.nextInt(Styles208Things.things().size()));
            Styles208.Style st = r.nextInt(12) == 0 ? Styles208.GAME : Styles208.STYLES.get(r.nextInt(Styles208.STYLES.size()));
            Styles208.Spec s = new Styles208.Spec(st.id(), r.nextInt(3) == 0 ? -1 : r.nextInt(0x1000000), r.nextInt(21) * 5, r.nextInt(21) * 5, 50 + r.nextInt(21) * 5, r.nextBoolean(), r.nextInt(21) * 5);
            String code = Styles208.code(t.id(), s);
            assertTrue(code.matches("HS1(-[0-9A-Z]{4}){4}"), code);
            Styles208.Read back = Styles208.read(code);
            assertNotNull(back, code);
            // (a style laid over an item skin goes to a friend as a style of that kind of item)
            assertEquals(Styles208Things.plain(t.id()), back.slot());
            assertEquals(s, back.spec(), code);
            // written down by hand: small letters, spaces and words round it do not matter
            assertEquals(back, Styles208.read("  " + code.toLowerCase(java.util.Locale.ROOT) + " \n"));
        }
        String good = Styles208.code("sword", spec(Styles208.STYLES.get(3).id()));
        int wrong = 0, tried = 0;
        for (int i = 4; i < good.length(); i++) {
            for (char c : "0123456789ABCDEFGHJKMNPQRSTVWXYZ".toCharArray()) {
                if (good.charAt(i) == '-' || good.charAt(i) == c) continue;
                tried++;
                if (Styles208.read(good.substring(0, i) + c + good.substring(i + 1)) == null) wrong++;
            }
        }
        assertTrue(wrong > tried * 0.9, "a slip of the finger is noticed: " + wrong + " of " + tried);
        for (String bad : new String[] {null, "", "HS1-", "HS2-AAAA-AAAA-AAAA-AAAA", "HG-ABCD-EFGH-JKMN", "HS1-AAAA-AAAA-AAAA", "HS1-!!!!-AAAA-AAAA-AAAA", "x".repeat(5000)}) assertNull(Styles208.read(bad), String.valueOf(bad));
    }

    @Test
    void aSavedStyleComesBackAndABrokenOneIsTheGames() {
        for (Styles208.Style st : Styles208.STYLES) {
            Styles208.Spec s = spec(st.id()).withColor(0xABCDEF).withGlow(35).withSize(140).withMoving(true).withExtra(80);
            assertEquals(s, Styles208.load(Styles208.save(s)));
        }
        for (Object bad : new Object[] {null, "", "nope", 7, "nope|1|2|3|4|5|6", "||||||"}) {
            Styles208.Spec s = Styles208.load(bad);
            assertTrue(s == null || !s.paints(), String.valueOf(bad));
        }
    }

    // ───────────── while the game runs ─────────────

    private void run(Map<String, Styles208.Spec> worn, int version, int ticks) {
        for (int i = 0; i < ticks; i++) Styles208Live.tick(textures, worn, version, 1_000L + i * 50L);
    }

    @Test
    void aStyleShowsWithinASecondAndComesOffAgain() {
        run(Map.of(), 1, 20);
        assertEquals(0, textures.paints, "nobody chose anything: the game's pictures are left alone");
        run(Map.of("sword", spec(Styles208.STYLES.get(1).id())), 2, 20);
        assertNotNull(textures.shown.get("item/diamond_sword"));
        assertNotNull(textures.shown.get("item/iron_sword"));
        assertNull(textures.shown.get("item/diamond_pickaxe"), "only what was chosen");
        int before = textures.paints;
        run(Map.of("sword", spec(Styles208.STYLES.get(1).id())), 2, 60);
        assertEquals(before, textures.paints, "a style that stands still is painted once");
        run(Map.of(), 3, 20);
        for (Map.Entry<String, int[][]> e : textures.shown.entrySet()) assertNull(e.getValue(), e.getKey() + " is the game's own again");
        // every size of the picture the game keeps is painted, the smaller ones too
        run(Map.of("obsidian", spec(Styles208.STYLES.get(2).id())), 4, 20);
        int[][] all = textures.shown.get("block/obsidian");
        assertEquals(3, all.length);
        assertEquals(16, all[1].length / 4);
        assertEquals(16, all[2].length);
    }

    @Test
    void movingColoursMoveAndNewPicturesArePaintedAnew() {
        Map<String, Styles208.Spec> worn = Map.of("sword", spec(Styles208.STYLES.get(1).id()).withMoving(true));
        run(worn, 1, 20);
        int[][] first = textures.shown.get("item/diamond_sword");
        int before = textures.paints;
        run(worn, 1, 60);
        assertTrue(textures.paints > before);
        assertNotSame(first, textures.shown.get("item/diamond_sword"));

        // F3 + T, a new resource pack: nothing of ours is on the new pictures
        Map<String, Styles208.Spec> still = Map.of("totem", spec(Styles208.STYLES.get(4).id()));
        run(still, 2, 20);
        textures.shown.clear();
        textures.generation++;
        run(still, 2, 20);
        assertNotNull(textures.shown.get("item/totem_of_undying"));
        assertFalse(textures.shown.containsKey("item/diamond_sword"), "what is not chosen any more is not touched");
    }

    @Test
    void whatAVersionDoesNotHaveIsSimplyNotThere() {
        textures.missing.addAll(List.of("item/netherite_sword", "block/deepslate"));
        run(Map.of("sword", spec(Styles208.STYLES.get(1).id()), "deepslate", spec(Styles208.STYLES.get(1).id())), 1, 60);
        assertFalse(textures.shown.containsKey("item/netherite_sword"));
        assertNotNull(textures.shown.get("item/diamond_sword"));
        assertFalse(textures.shown.containsKey("block/deepslate_diamond_ore"), "an ore is never painted without knowing its rock");
        assertNotNull(textures.shown.get("block/polished_deepslate"));
    }

    @Test
    void aSizeOrAGlowAloneChangesNoPicture() {
        Map<String, Styles208.Spec> worn = new HashMap<>();
        for (Styles208Things.Thing t : Styles208Things.things()) worn.put(t.id(), GAME.withExtra(t.extraDefault()).withSize(130).withGlow(80));
        run(worn, 1, 40);
        for (Map.Entry<String, int[][]> e : textures.shown.entrySet()) assertNull(e.getValue(), e.getKey());
        assertEquals("sword", Styles208Live.held("diamond_sword"));
        assertEquals("tools", Styles208Live.held("iron_pickaxe"));
        assertEquals("shield", Styles208Live.held("shield"));
        assertEquals("bow", Styles208Live.held("crossbow"));
        assertEquals("totem", Styles208Live.held("totem_of_undying"));
        assertNull(Styles208Live.held("stone"), "a block in the hand has no size of its own");
        assertEquals("p_totem", Styles208Live.particle("totem_of_undying"));
        assertNull(Styles208Live.particle("flame"));
    }
}
