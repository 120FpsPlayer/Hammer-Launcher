package pl.hammershop.client.core;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import pl.hammershop.client.Hammer;
import pl.hammershop.client.api.Keys;
import pl.hammershop.client.module.Modules;
import pl.hammershop.client.preview.FakePlatform;
import pl.hammershop.client.preview.Java2DGfx;
import pl.hammershop.client.screens.PlansScreen;

import java.io.File;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** „Hologram budowli” and „Miarka”: the three kinds of files, turning, which ghosts are drawn – and that nothing tells what is hidden. */
public class PlansTest {
    @TempDir
    Path dir;
    private FakePlatform p;
    private final Blocks world = new Blocks();

    /** A world of names: everything not set is air. */
    public static final class Blocks implements Plans.World {
        public final Map<String, String> set = new HashMap<>();
        public boolean mayCopy = true;

        @Override
        public Object parse(String s) {
            return s.contains("unknown") ? null : s.intern();
        }

        @Override
        public String describe(Object o) {
            return (String) o;
        }

        @Override
        public Object turn(Object o, int q, boolean m) {
            String s = (String) o;
            String[] way = {"north", "east", "south", "west"};
            for (int i = 0; i < 4; i++) {
                if (!s.contains("facing=" + way[i])) continue;
                int k = m && (i & 1) == 1 ? i ^ 2 : i;
                return s.replace("facing=" + way[i], "facing=" + way[(k + q) & 3]).intern();
            }
            return s;
        }

        @Override
        public Object at(int x, int y, int z) {
            return set.getOrDefault(x + "," + y + "," + z, Plan.AIR).intern();
        }

        @Override
        public boolean open(Object o) {
            return o.equals(Plan.AIR) || o.equals("minecraft:water");
        }

        @Override
        public boolean same(Object a, Object b) {
            return a.equals(b);
        }

        @Override
        public float[] boxes(Object o) {
            return ((String) o).contains("slab") ? new float[] {0, 0, 0, 1, 0.5f, 1} : new float[] {0, 0, 0, 1, 1, 1};
        }

        @Override
        public float[] sprite(Object o) {
            return new float[] {0.25f, 0.5f, 0.3125f, 0.5625f};
        }

        @Override
        public int tint(Object o) {
            return 0xFFFFFF;
        }

        @Override
        public String name(Object o) {
            String s = ((String) o).replaceFirst("\\[.*", "").replace("minecraft:", "").replace('_', ' ');
            return Character.toUpperCase(s.charAt(0)) + s.substring(1);
        }

        @Override
        public boolean mayCopy() {
            return mayCopy;
        }

        @Override
        public int dataVersion() {
            return 4000;
        }
    }

    @BeforeEach
    void fresh() throws Exception {
        p = new FakePlatform(Files.createDirectories(dir.resolve("config")));
        Hammer.init(p);
        p.inWorld = true;
        Plans.reset();
        Plans.direct = true;
        Plans.world = world;
        Measure.clear();
    }

    @AfterEach
    void tidy() {
        Plans.reset();
        Plans.direct = false;
        Plans.world = null;
        Measure.clear();
    }

    /** A little house: a floor of 3 × 2 planks, a stair and a slab on it. */
    private static Plan house() {
        String[] palette = {Plan.AIR, "minecraft:oak_planks", "minecraft:oak_stairs[facing=east,half=bottom]", "minecraft:oak_slab[type=bottom]"};
        char[] c = new char[3 * 2 * 2];
        for (int i = 0; i < 6; i++) c[i] = 1;
        c[6] = 2; // x 0, z 0
        c[11] = 3; // x 2, z 1
        return new Plan("Domek", 3, 2, 2, palette, c);
    }

    private static void same(Plan a, Plan b) {
        assertArrayEquals(new int[] {a.w, a.h, a.l, a.blocks}, new int[] {b.w, b.h, b.l, b.blocks});
        for (int y = 0; y < a.h; y++) for (int z = 0; z < a.l; z++) for (int x = 0; x < a.w; x++) assertEquals(a.palette[a.at(x, y, z)], b.palette[b.at(x, y, z)], x + " " + y + " " + z);
    }

    @Test
    void worldEditsFileGoesThereAndBack() throws Exception {
        Plan a = house();
        same(a, Plan.read("Domek.schem", a.schem(3953)));
        // more than 128 kinds of blocks: numbers of two bytes
        String[] many = new String[300];
        char[] cells = new char[300];
        many[0] = Plan.AIR;
        for (int i = 1; i < 300; i++) {
            many[i] = "minecraft:b" + i;
            cells[i] = (char) i;
        }
        Plan b = new Plan("x", 300, 1, 1, many, cells);
        same(b, Plan.read("x.schem", b.schem(1)));
        // version 3 keeps the blocks in a compound of their own
        Map<String, Object> root = Nbt.read(a.schem(1)), three = new LinkedHashMap<>(), blocks = new LinkedHashMap<>();
        blocks.put("Palette", root.remove("Palette"));
        blocks.put("Data", root.remove("BlockData"));
        root.put("Blocks", blocks);
        three.put("Schematic", root);
        same(a, Plan.read("trzy.schem", Nbt.write("", three)));
    }

    private static Map<String, Object> of(Object... kv) {
        Map<String, Object> m = new LinkedHashMap<>();
        for (int i = 0; i < kv.length; i += 2) m.put((String) kv[i], kv[i + 1]);
        return m;
    }

    private static List<Object> states() {
        return List.of(of("Name", "minecraft:air"), of("Name", "minecraft:oak_planks"), of("Name", "minecraft:oak_stairs", "Properties", of("facing", "east", "half", "bottom")),
            of("Name", "minecraft:oak_slab", "Properties", of("type", "bottom")), of("Name", "minecraft:cave_air"));
    }

    @Test
    void litematicasFileWithASizeThatPointsBackwardsAndBlocksAcrossTwoLongs() throws Exception {
        Plan a = house();
        int bits = 3; // five kinds
        long[] packed = new long[2];
        for (int i = 0; i < 12; i++) {
            long v = a.cells[i] == 0 ? 4 : a.cells[i]; // (air as „cave air”)
            int at = i * bits;
            packed[at >> 6] |= v << (at & 63);
            if ((at & 63) + bits > 64) packed[(at >> 6) + 1] |= v >>> (64 - (at & 63));
        }
        Map<String, Object> region = of("Position", of("x", 2, "y", 5, "z", 9), "Size", of("x", -3, "y", 2, "z", -2), "BlockStatePalette", states(), "BlockStates", packed);
        Plan b = Plan.read("dom.litematic", Nbt.write("", of("Metadata", of("Name", "Domek nad rzeką"), "Regions", of("a", region))));
        same(a, b);
        assertEquals("Domek nad rzeką", b.name);
        // two regions become one plan, each at its place
        Map<String, Object> second = of("Position", of("x", 4, "y", 5, "z", 9), "Size", of("x", 1, "y", 1, "z", 1), "BlockStatePalette", states(), "BlockStates", new long[] {1});
        Plan two = Plan.read("dom.litematic", Nbt.write("", of("Regions", of("a", region, "b", second))));
        assertArrayEquals(new int[] {5, 2, 2, 9}, new int[] {two.w, two.h, two.l, two.blocks});
        assertEquals("minecraft:oak_planks", two.palette[two.at(4, 0, 1)]);
    }

    @Test
    void theGamesOwnStructureFile() throws Exception {
        List<Object> blocks = new ArrayList<>();
        Plan a = house();
        for (int y = 0; y < 2; y++) for (int z = 0; z < 2; z++) for (int x = 0; x < 3; x++) blocks.add(of("pos", List.of(x, y, z), "state", (int) a.at(x, y, z)));
        same(a, Plan.read("dom.nbt", Nbt.write("", of("size", List.of(3, 2, 2), "palette", states(), "blocks", blocks))));
    }

    @Test
    void whatCannotBeReadIsSaidAndNeverHurts() throws Exception {
        assertEquals("plans.error.broken", assertThrows(Plan.Unreadable.class, () -> Plan.read("x.schem", new byte[] {1, 2, 3})).key);
        assertEquals("plans.error.old", assertThrows(Plan.Unreadable.class, () -> Plan.read("x.schematic", Nbt.write("Schematic", of("Width", (short) 1, "Height", (short) 1, "Length", (short) 1, "Blocks", new byte[1])))).key);
        assertEquals("plans.error.big", assertThrows(Plan.Unreadable.class, () -> Plan.read("x.schem", Nbt.write("", of("Width", (short) 2000, "Height", (short) 10, "Length", (short) 10, "Palette", of("minecraft:air", 0), "BlockData", new byte[4])))).key);
        // a file that promises more than it holds
        assertEquals("plans.error.broken", assertThrows(Plan.Unreadable.class, () -> Plan.read("x.schem", Nbt.write("", of("Width", (short) 9, "Height", (short) 9, "Length", (short) 9, "Palette", of("minecraft:air", 0), "BlockData", new byte[4])))).key);
        byte[] whole = house().schem(1);
        for (int n = 0; n < whole.length - 16; n += 3) {
            byte[] cut = java.util.Arrays.copyOf(whole, n);
            assertThrows(Plan.Unreadable.class, () -> Plan.read("x.schem", cut));
        }
    }

    @Test
    void turnedFourTimesItIsAsBefore() {
        Plan a = house();
        Plan t = a;
        for (int i = 0; i < 4; i++) t = t.turned(1, false);
        same(a, t);
        same(a, a.turned(0, true).turned(0, true));
        Plan q = a.turned(1, false);
        assertArrayEquals(new int[] {2, 2, 3}, new int[] {q.w, q.h, q.l});
        // north-west corner (0, 0) goes to the north-east one
        assertEquals(2, q.at(1, 1, 0));
        same(a.turned(3, false), a.turned(1, false).turned(2, false));
    }

    private void put(Plan plan) throws Exception {
        Files.createDirectories(Plans.folder());
        Files.write(Plans.folder().resolve("Domek.schem"), plan.schem(1));
        p.aimedAt = new int[] {10, 63, 20, 0, 1, 0};
        Plans.show("Domek.schem");
        assertEquals("", Plans.error());
        for (int i = 0; i < 60; i++) Plans.tick();
    }

    private static int ghosts() {
        int n = 0;
        for (Plans.Section s : Plans.frame(10, 66, 5, 0, 20, 100_000)) n += s.vertices / 4;
        return n;
    }

    private static int wrong() {
        int n = 0;
        for (Plans.Section s : Plans.frame(10, 66, 5, 0, 20, 100_000)) n += s.wrongs;
        return n;
    }

    @Test
    void ghostsStandWhereBlocksAreMissingAndGoWhenTheyAreSet() throws Exception {
        p.px = 10;
        p.py = 64;
        p.pz = 18;
        put(house());
        assertEquals("Domek.schem", Plans.shownFile());
        assertArrayEquals(new int[] {10, 64, 20, 13, 66, 22}, Plans.box());
        // six planks side by side: 6 up + 6 down + 10 round them, less what a whole ghost above hides; the stair (whole here) and the slab
        int all = ghosts();
        assertEquals(6 + 6 + 10 - 1 + 5 + 6, all);
        world.set.put("10,64,20", "minecraft:oak_planks");
        for (int i = 0; i < 60; i++) Plans.tick();
        assertTrue(ghosts() < all, "the right block is there: no ghost");
        assertEquals(0, wrong());
        world.set.put("11,64,20", "minecraft:stone");
        for (int i = 0; i < 60; i++) Plans.tick();
        assertEquals(1, wrong());
        world.set.put("12,64,20", "minecraft:water");
        for (int i = 0; i < 60; i++) Plans.tick();
        assertEquals(1, wrong(), "water is no block in the way");
        // elsewhere it is gone, and comes back
        p.worldKey = "inny.serwer.pl";
        Plans.tick();
        assertNull(Plans.box());
        assertEquals(0, ghosts());
    }

    @Test
    void layersAndMoving() throws Exception {
        p.px = 10;
        p.py = 64;
        p.pz = 18;
        put(house());
        Plans.layers(Plans.ONE, 1);
        for (int i = 0; i < 40; i++) Plans.tick();
        assertEquals(6 + 6, ghosts(), "the stair and the slab alone, all their sides");
        p.pressed.add(Keys.PLAN_DOWN.id);
        Plans.tick();
        assertEquals(0, Plans.layer());
        assertEquals("Hologram: warstwa 1 z 2", p.actionBars.get(p.actionBars.size() - 1));
        Plans.move(1, 0, -2);
        assertArrayEquals(new int[] {11, 64, 18, 14, 66, 20}, Plans.box());
        Plans.turn();
        assertArrayEquals(new int[] {11, 64, 18, 13, 66, 21}, Plans.box());
        assertEquals(List.of("Oak planks=6", "Oak slab=1", "Oak stairs=1"), Plans.materials().stream().map(Object::toString).toList());
        // the game is closed and started again: it stands where it stood
        Plans.reset();
        Plans.direct = true;
        Plans.tick();
        assertArrayEquals(new int[] {11, 64, 18, 13, 66, 21}, Plans.box());
        assertEquals(Plans.ONE, Plans.mode());
        Plans.close();
        Plans.reset();
        Plans.tick();
        assertNull(Plans.box());
    }

    @Test
    void aPieceOfTheWorldIsSavedOnlyWhereOneMaySeeEverythingAnyway() throws Exception {
        world.set.put("1,2,3", "minecraft:diamond_ore");
        world.mayCopy = false;
        assertEquals("plans.copy.not_here", Plans.copy(new int[] {0, 0, 0}, new int[] {3, 3, 3}, "Skarb"));
        assertFalse(Files.exists(Plans.folder()));
        world.mayCopy = true;
        assertEquals("plans.copy.done", Plans.copy(new int[] {3, 3, 3}, new int[] {0, 0, 0}, "../../Skarb?"));
        assertEquals("Skarb.schem", Plans.copied(), "never a path");
        Plan back = Plan.read("Skarb.schem", Files.readAllBytes(Plans.folder().resolve("Skarb.schem")));
        assertEquals("minecraft:diamond_ore", back.palette[back.at(1, 2, 3)]);
        assertEquals(1, back.blocks);
        assertEquals("plans.copy.empty", Plans.copy(new int[] {50, 0, 0}, new int[] {51, 0, 0}, ""));
        assertEquals("plans.copy.big", Plans.copy(new int[] {0, 0, 0}, new int[] {500, 200, 500}, ""));
        // nowhere a number of what is right already (it would tell what lies hidden in the ground)
        for (String f : new String[] {"core/Plans.java", "screens/PlansScreen.java"}) {
            String code = Files.readString(Path.of("src/main/java/pl/hammershop/client/" + f));
            assertFalse(code.matches("(?s).*\\b(done|right|progress|left)Blocks\\b.*"), f);
        }
    }

    @Test
    void theTape() {
        Measure.tick();
        p.aimedAt = new int[] {0, 64, 0, 0, 1, 0};
        assertNull(Measure.box());
        Measure.press(p);
        p.aimedAt = new int[] {-9, 68, 4, 0, 1, 0};
        Measure.tick();
        assertEquals("10 × 5 × 5", Measure.sizes(Measure.box()[0], Measure.box()[1]), "it follows the crosshair");
        assertFalse(Measure.done());
        Measure.press(p);
        assertTrue(Measure.done());
        assertEquals(250, Measure.volume(Measure.first(), Measure.second()));
        assertEquals("stacków: 3 + 58", Measure.stacks(250));
        assertEquals("stacków: 2", Measure.stacks(128));
        assertEquals("", Measure.stacks(63));
        assertEquals("skrzyń: 2,0", Measure.stacks(3456));
        assertEquals("1 234 567", Fmt.grouped(1_234_567));
        List<String[]> lines = Modules.measure.currentLines(p, false);
        assertEquals("10 × 5 × 5", lines.get(0)[1]);
        assertEquals("250  (stacków: 3 + 58)", lines.get(1)[1]);
        Measure.press(p);
        assertFalse(Measure.done(), "the third press starts again");
        p.aimedAt = null;
        Measure.press(p);
        assertEquals("Popatrz na blok bliżej", p.actionBars.get(p.actionBars.size() - 1));
        p.inWorld = false;
        Measure.tick();
        assertNull(Measure.box());
    }

    @Test
    void theScreen() throws Exception {
        File out = new File(System.getProperty("hammer.preview.dir", "build/preview"));
        out.mkdirs();
        PlansScreen screen = new PlansScreen();
        screen.state.opened = System.nanoTime() - 4_000_000_000L;
        for (int i = 0; i < 3; i++) Hammer.renderScreen(screen, new Java2DGfx(1366, 768, 2), 0, 0);
        Java2DGfx g = new Java2DGfx(1366, 768, 2);
        assertTrue(Hammer.renderScreen(screen, g, 0, 0));
        g.save(new File(out, "P-plany-pusto.png"));
        put(house());
        for (String n : new String[] {"Zamek na skale.litematic", "farma/Wieza obserwacyjna.schem", "farma/Mlyn.nbt"}) {
            Files.createDirectories(Plans.folder().resolve(n).getParent());
            Files.write(Plans.folder().resolve(n), new byte[1]);
        }
        Plans.layers(Plans.UP_TO, 0);
        Measure.put(new int[] {0, 64, 0}, new int[] {11, 69, 8});
        screen = new PlansScreen();
        screen.opened();
        screen.state.probe = new HashMap<>();
        screen.state.opened = System.nanoTime() - 4_000_000_000L;
        for (int i = 0; i < 3; i++) Hammer.renderScreen(screen, new Java2DGfx(1366, 768, 2), 0, 0);
        g = new Java2DGfx(1366, 768, 2);
        assertTrue(Hammer.renderScreen(screen, g, 0, 0));
        g.save(new File(out, "P-plany.png"));
        for (String id : new String[] {"plans.here", "plans.turn", "plans.move.left", "plans.mode.2", "plans.layer", "plans.copy", "plan.farma/Mlyn.nbt"}) assertNotNull(screen.state.probe.get(id), id);
        g = new Java2DGfx(854, 480, 2);
        assertTrue(Hammer.renderScreen(screen, g, 0, 0));
        g.save(new File(out, "P-plany-male.png"));
        assertEquals(0, Hammer.problemCount());
    }
}
