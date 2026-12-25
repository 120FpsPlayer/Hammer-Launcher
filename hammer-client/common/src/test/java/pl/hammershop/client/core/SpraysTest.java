package pl.hammershop.client.core;

import com.google.gson.JsonObject;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import pl.hammershop.client.Hammer;
import pl.hammershop.client.module.Modules;
import pl.hammershop.client.preview.FakePlatform;

import javax.imageio.ImageIO;
import java.awt.image.BufferedImage;
import java.nio.file.Path;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** Graffiti: the place that is only a hash, the cutting along the blocks, the life of a picture, the limits and the website's answers. */
class SpraysTest {
    private static final String ME = "0123456789abcdef0123456789abcdef";

    /** A world of blocks: everything in `solid` is a full block, the rest is air. */
    private static final class Blocks implements Sprays.World {
        final Set<List<Integer>> solid = new HashSet<>();
        double[] look;
        long home = 0x1234_5678_9ABCL;
        int hisses;

        void fill(int x0, int y0, int z0, int x1, int y1, int z1) {
            for (int x = x0; x <= x1; x++) for (int y = y0; y <= y1; y++) for (int z = z0; z <= z1; z++) solid.add(List.of(x, y, z));
        }

        @Override
        public boolean look(double[] out) {
            if (look == null) return false;
            System.arraycopy(look, 0, out, 0, 4);
            return true;
        }

        @Override
        public boolean wall(int x, int y, int z, int face) {
            int[][] n = {{0, -1, 0}, {0, 1, 0}, {0, 0, -1}, {0, 0, 1}, {-1, 0, 0}, {1, 0, 0}};
            return solid.contains(List.of(x, y, z)) && !solid.contains(List.of(x + n[face][0], y + n[face][1], z + n[face][2]));
        }

        @Override
        public boolean loaded(int x, int z) {
            return true;
        }

        @Override
        public int light(int x, int y, int z) {
            return solid.contains(List.of(x, y, z)) ? 0 : 0xF000A0;
        }

        @Override
        public long home() {
            return home;
        }

        @Override
        public Object level() {
            return this;
        }

        @Override
        public Object connection() {
            return this;
        }

        @Override
        public boolean spectator() {
            return false;
        }

        @Override
        public void hiss(double x, double y, double z, float volume, float pitch) {
            hisses++;
        }
    }

    @TempDir
    Path dir;
    private FakePlatform platform;
    private Blocks blocks;

    @BeforeEach
    void start() {
        platform = new FakePlatform(dir);
        Hammer.init(platform);
        Lang.load("pl_pl");
        blocks = new Blocks();
        Sprays.clear();
        Show.clear();
        Sprays.world = blocks;
        platform.px = 4.5;
        platform.py = 64;
        platform.pz = 4.5;
        Hammer.config().plusActive = false;
    }

    @AfterEach
    void end() {
        Sprays.world = null;
        Sprays.clear();
    }

    @Test
    void aPlaceIsOnlyAHashAndTheSameForBothPlayers() {
        String a = Sprays.cell(77, "play.example.com", "minecraft:overworld", 3, -2);
        assertTrue(a.matches("[0-9a-f]{32}"), a);
        // one server however its address was typed; where the compass points does not matter then (plugins turn it)
        for (String typed : List.of("PLAY.example.com.:25565", " example.com ", "mc.example.com", "Example.com:25565")) assertEquals(a, Sprays.cell(5, typed, "minecraft:overworld", 3, -2), typed);
        Set<String> all = new HashSet<>(List.of(a));
        assertTrue(all.add(Sprays.cell(77, "play.example.net", "minecraft:overworld", 3, -2)));
        assertTrue(all.add(Sprays.cell(77, "play.example.com:25570", "minecraft:overworld", 3, -2)), "another server on the same machine");
        assertTrue(all.add(Sprays.cell(77, "play.example.com", "minecraft:the_nether", 3, -2)));
        assertTrue(all.add(Sprays.cell(77, "play.example.com", "minecraft:overworld", 4, -2)));
        assertTrue(all.add(Sprays.cell(77, "play.example.com", "minecraft:overworld", 3, 2)));
        assertTrue(all.add(Sprays.cell(77, "play.example.com", "minecraft:overworld", -2, 3)));
        // a world opened to friends: its owner has no address, the friends have one that says nothing – the spawn does
        String b = Sprays.cell(4711, "", "minecraft:overworld", 0, 0);
        for (String typed : List.of("tender-jazz.us.e4mc.link", "wafelek.hammerclient.com", "happy-otter.tun.ply.gg", "192.168.0.14:51234", "localhost", "[::1]:25565", "fe80::1", "moj-serwer.ddns.net", "komputer.local")) {
            assertEquals(b, Sprays.cell(4711, typed, "minecraft:overworld", 0, 0), typed);
            assertNotEquals(b, Sprays.cell(4712, typed, "minecraft:overworld", 0, 0), typed);
        }
        assertEquals("play.pl", Sprays.name("play.pl"), "a short name stays whole");
        // no world at all
        assertNull(Sprays.cell(5, "x", "", 0, 0));
        // two players at one wall, each from their own side of a square's border, get the same square and place in it
        assertEquals(-1, Sprays.square(-0.5));
        assertEquals(0, Sprays.square(63.99));
        assertEquals(63.5, Sprays.inside(-0.5), 1e-9);
        assertEquals(0, Sprays.inside(-64), 1e-9);
    }

    private Sprays.Mark mark(int face, double x, double y, double z) {
        return new Sprays.Mark("spray_gg", ME, true, face, 0, x, y, z, "w", "c", null, 1_000_000, 1_000_000, true);
    }

    @Test
    void itIsCutAlongTheBlocksBehindIt() {
        // a wall 5 wide and 3 high at z = 8, looked at from the north (its north face, z = 8)
        blocks.fill(0, 64, 8, 4, 66, 8);
        Sprays.Mark whole = mark(Sprays.NORTH, 2.5, 65.5, 8);
        Sprays.pieces(whole, blocks);
        assertEquals(9, whole.parts());
        assertEquals(Sprays.SIZE * Sprays.SIZE, area(whole), 1e-4);
        // a block in front covers its part, a missing one shows nothing
        blocks.fill(2, 65, 7, 2, 65, 7);
        blocks.solid.remove(List.of(1, 64, 8));
        Sprays.Mark cut = mark(Sprays.NORTH, 2.5, 65.5, 8);
        Sprays.pieces(cut, blocks);
        assertEquals(7, cut.parts());
        // over the edge of the wall: only what has a block behind it
        Sprays.Mark edge = mark(Sprays.NORTH, 0.2, 65.5, 8);
        Sprays.pieces(edge, blocks);
        for (int i = 0; i < edge.parts(); i++) assertTrue(edge.part[i * 4] >= -0.2001f, "paint in the air");
        // the block behind is broken: its part is gone and does not come back with another block
        blocks.solid.remove(List.of(2, 64, 8));
        Sprays.pieces(cut, blocks);
        assertEquals(6, cut.parts());
        blocks.fill(2, 64, 8, 2, 64, 8);
        Sprays.pieces(cut, blocks);
        assertEquals(6, cut.parts());
        // the light: a corner in the open is as bright as its block, not darker for the wall's own blocks
        Sprays.pieces(whole, blocks);
        for (int i = 0; i < whole.parts() * 4; i++) assertEquals(0xF000A0, whole.light[i]);
    }

    private static double area(Sprays.Mark m) {
        double a = 0;
        for (int i = 0; i < m.parts(); i++) a += (m.part[i * 4 + 2] - m.part[i * 4]) * (double) (m.part[i * 4 + 3] - m.part[i * 4 + 1]);
        return a;
    }

    @Test
    void itMovesOnlyAsMuchAsItMustToStayOnTheWall() {
        assertEquals(10.5, Sprays.fit(10.5, c -> true), 1e-9);
        // a wall from 10 to 20: near its end the picture stops at the end
        assertEquals(10 + Sprays.HALF, Sprays.fit(10.1, c -> c >= 10 && c < 20), 1e-9);
        assertEquals(20 - Sprays.HALF, Sprays.fit(19.7, c -> c >= 10 && c < 20), 1e-9);
        // a pillar one block wide: in its middle
        assertEquals(10.5, Sprays.fit(10.05, c -> c == 10), 1e-9);
    }

    @Test
    void everyFaceIsPaintedFlatAndTheRightWayRound() {
        int[][] n = {{0, -1, 0}, {0, 1, 0}, {0, 0, -1}, {0, 0, 1}, {-1, 0, 0}, {1, 0, 0}};
        for (int face = 0; face < 6; face++) {
            for (int turn = 0; turn < (face > 1 ? 1 : 4); turn++) {
                Sprays.Mark m = new Sprays.Mark("spray_gg", ME, true, face, turn, 0.5, 0.5, 0.5, "w", "c", null, 0, 0, true);
                m.part[0] = m.part[1] = -Sprays.HALF;
                m.part[2] = m.part[3] = Sprays.HALF;
                m.parts = 1;
                java.util.Arrays.fill(m.light, 0xF000F0);
                float[][] v = new float[4][];
                int[] i = {0};
                Sprays.paint(m, 4, 5000, (x, y, z, u, w, argb, light) -> v[i[0]++] = new float[] {x, y, z, u, w, argb >>> 24});
                assertEquals(4, i[0]);
                // the corners run counter-clockwise seen from the front
                float[] a = {v[1][0] - v[0][0], v[1][1] - v[0][1], v[1][2] - v[0][2]}, b = {v[2][0] - v[0][0], v[2][1] - v[0][1], v[2][2] - v[0][2]};
                float[] c = {a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]};
                assertTrue(c[0] * n[face][0] + c[1] * n[face][1] + c[2] * n[face][2] > 0, "face " + face);
                for (float[] p : v) {
                    assertEquals(255, p[5]);
                    double off = p[0] * n[face][0] + p[1] * n[face][1] + p[2] * n[face][2];
                    assertTrue(off > 0.001 && off < 0.02, "a hair off the wall");
                    // the picture at 256 px is the upper two thirds of the texture
                    assertTrue(p[3] >= -1e-4 && p[3] <= 1.0001 && p[4] >= -1e-4 && p[4] <= 2 / 3f + 1e-4);
                    // on a wall the top of the picture is up
                    if (face > 1) assertEquals(p[1] > 0, p[4] < 1 / 3f);
                }
                // not mirrored: right × up of the picture = towards the one who looks
                double[] mid = new double[3], right = new double[3], up = new double[3];
                Sprays.spot(m, 0.5f, 0.5f, mid);
                Sprays.spot(m, 1f, 0.5f, right);
                Sprays.spot(m, 0.5f, 0f, up);
                double rx = right[0] - mid[0], ry = right[1] - mid[1], rz = right[2] - mid[2], ux = up[0] - mid[0], uy = up[1] - mid[1], uz = up[2] - mid[2];
                double dot = (ry * uz - rz * uy) * n[face][0] + (rz * ux - rx * uz) * n[face][1] + (rx * uy - ry * ux) * n[face][2];
                assertTrue(dot > 0.5, "mirrored on face " + face + " turn " + turn);
            }
        }
        // on the floor the picture's top is away from the player: looking south (0) it points to +z
        Sprays.Mark floor = new Sprays.Mark("spray_gg", ME, true, Sprays.UP, Sprays.turn(Sprays.UP, 0), 0, 0, 0, "w", "c", null, 0, 0, true);
        double[] top = new double[3];
        Sprays.spot(floor, 0.5f, 0f, top);
        assertTrue(top[2] > 0.8);
        assertEquals(1, Sprays.turn(Sprays.UP, 90));
        assertEquals(2, Sprays.turn(Sprays.DOWN, 180));
        assertEquals(2, Sprays.turn(Sprays.DOWN, -179));
        assertEquals(3, Sprays.turn(Sprays.UP, -90));
        assertEquals(0, Sprays.turn(Sprays.NORTH, -90));
    }

    @Test
    void itSpraysInStaysAndFades() {
        long t = 1_000_000;
        Sprays.Mark m = mark(Sprays.NORTH, 2.5, 65.5, 8);
        assertEquals(0, Sprays.done(m, t));
        assertEquals(1, Sprays.done(m, t + Sprays.SPRAY_MS));
        for (float v = 0; v <= 1; v += 0.1f) for (float u = 0; u <= 1; u += 0.1f) {
            assertEquals(0, Sprays.covered(u, v, 0), 1e-6);
            assertEquals(1, Sprays.covered(u, v, 0.9999f), 0.02);
        }
        assertEquals(1, Sprays.strength(m, t + 60_000));
        assertEquals(1, Sprays.strength(m, t + Sprays.LIFE_MS - Sprays.FADE_MS));
        assertEquals(0.5, Sprays.strength(m, t + Sprays.LIFE_MS - Sprays.FADE_MS / 2), 0.001);
        assertEquals(0, Sprays.strength(m, t + Sprays.LIFE_MS));
        assertTrue(m.over(t + Sprays.LIFE_MS));
        m.washedAt = t + 5000;
        assertEquals(0.5, Sprays.strength(m, t + 5000 + Sprays.WASH_MS / 2), 0.001);
        assertTrue(m.over(t + 5000 + Sprays.WASH_MS));
        // far away it thins out instead of vanishing
        int[] n = {0};
        m = mark(Sprays.NORTH, 2.5, 65.5, 8);
        blocks.fill(0, 64, 8, 4, 66, 8);
        Sprays.pieces(m, blocks);
        Sprays.paint(m, Sprays.RANGE, t + 5000, (x, y, z, u, v, argb, light) -> n[0]++);
        assertEquals(0, n[0]);
        Sprays.paint(m, Sprays.RANGE - 3, t + 5000, (x, y, z, u, v, argb, light) -> {
            n[0]++;
            assertEquals(128, argb >>> 24, 1);
        });
        assertEquals(36, n[0]);
        assertEquals(0, Sprays.level(3));
        assertEquals(2, Sprays.level(40));
    }

    @Test
    void aTapSpraysHoldingOpensThePicker() {
        blocks.fill(0, 64, 8, 8, 70, 8);
        blocks.look = new double[] {4.4, 66.2, 8, Sprays.NORTH};
        platform.pressed.add("spray");
        Sprays.tick();
        assertEquals(1, Sprays.marks().size());
        Sprays.Mark m = Sprays.marks().get(0);
        assertEquals("spray_hammer", m.spray);
        assertEquals(4.4, m.x, 1e-9);
        assertEquals(1, blocks.hisses);
        assertEquals(1, Sprays.drawn().length);
        assertTrue(Show.busy());
        // the can's mist fits its frame and is gone soon after
        long now = m.shownAt;
        for (int t = 0; t < 1100; t += 50) {
            int v = Show.frame(now + t, 4.5, 65.62, 4.5, 0, 0, t % 100 == 0, 4.5, 64, 4.5, 0);
            assertTrue(v <= 2000, v + " vertices");
            assertEquals(0, Show.PEN.dropped);
        }
        assertEquals(0, Show.frame(now + 2000, 4.5, 65.62, 4.5, 0, 0, true, 4.5, 64, 4.5, 0));
        assertFalse(Show.busy());
        // too soon: nothing
        assertFalse(Sprays.spray(System.currentTimeMillis()));
        assertTrue(Sprays.spray(System.currentTimeMillis() + Sprays.GAP_MS));
        // no wall: a word about it
        blocks.look = null;
        assertFalse(Sprays.spray(System.currentTimeMillis() + 20_000));
        assertFalse(platform.actionBars.isEmpty());
        // switched off the key does nothing
        Modules.graffiti.setEnabled(false);
        platform.pressed.add("spray");
        Sprays.tick();
        assertEquals(0, Sprays.drawn().length);
        Modules.graffiti.setEnabled(true);
    }

    @Test
    void threeOfOnesOwnAtATime() {
        blocks.fill(0, 64, 8, 40, 70, 8);
        long now = System.currentTimeMillis();
        for (int i = 0; i < 5; i++) {
            blocks.look = new double[] {4.4 + i * 3, 66.2, 8, Sprays.NORTH};
            assertTrue(Sprays.spray(now + i * 3000L));
        }
        assertEquals(3, Sprays.marks().stream().filter(m -> m.washedAt == 0).count());
        assertEquals(3, Sprays.wash());
        assertEquals(0, Sprays.mine());
    }

    @Test
    void anOldOneOfOnesOwnDoesNotPushOutANewerOne() {
        blocks.fill(0, 64, 8, 40, 70, 8);
        long now = System.currentTimeMillis();
        for (int i = 0; i < 4; i++) {
            blocks.look = new double[] {4.4 + i * 3, 66.2, 8, Sprays.NORTH};
            assertTrue(Sprays.spray(now + i * 3000L));
        }
        // the website never got the fourth, so it still tells of the first – which has already made room here
        long later = now + 12_000;
        Sprays.marks().removeIf(m -> m.washedAt != 0);
        String place = Sprays.marks().get(0).where, cell = "a".repeat(32);
        String first = "{\"id\":\"7\",\"by\":\"" + ME + "\",\"spray\":\"spray_gg\",\"cell\":\"" + cell + "\",\"x\":4.4,\"y\":66.2,\"z\":8,\"face\":\"north\",\"turn\":0,\"ago\":12000}";
        Sprays.accept(List.of(cell), List.<int[]>of(new int[] {0, 0}), answer(first), place, ME, later);
        assertEquals(3, Sprays.marks().size());
        assertTrue(Sprays.marks().stream().allMatch(m -> m.at > now));
        // with room for it (washed off, a new start of the game) it comes back
        Sprays.marks().remove(0);
        Sprays.accept(List.of(cell), List.<int[]>of(new int[] {0, 0}), answer(first), place, ME, later);
        assertEquals(3, Sprays.marks().size());
        // and it is the oldest: the next one sprayed takes its place, not a newer one's
        blocks.look = new double[] {30, 66.2, 8, Sprays.NORTH};
        assertTrue(Sprays.spray(later + 3000));
        assertEquals(List.of("7"), Sprays.marks().stream().filter(m -> m.washedAt != 0).map(m -> m.id).toList());
    }

    @Test
    void onlyWhatMayBeUsedIsSprayed() {
        assertEquals("spray_hammer", Sprays.chosen());
        Modules.graffiti.pick("spray_smile");
        assertEquals("spray_smile", Sprays.chosen());
        Modules.graffiti.pick("spray_nonsense");
        assertEquals("spray_smile", Sprays.chosen());
        Modules.graffiti.pick("spray_dragon"); // not without Hammer+ or the purchase
        assertEquals("spray_hammer", Sprays.chosen());
        Hammer.config().plusActive = true;
        assertEquals("spray_dragon", Sprays.chosen());
        Hammer.config().plusActive = false;
    }

    @Test
    void theWebsitesAnswer() {
        long now = System.currentTimeMillis();
        String cell = "a".repeat(32), other = "b".repeat(32);
        List<String> cells = List.of(cell, other);
        List<int[]> squares = List.of(new int[] {-1, 2}, new int[] {0, 2});
        String one = "{\"id\":\"1\",\"by\":\"" + "c".repeat(32) + "\",\"spray\":\"spray_wolf\",\"cell\":\"" + cell + "\",\"x\":10.5,\"y\":70,\"z\":0.25,\"face\":\"up\",\"turn\":3,\"ago\":60000}";
        String mine = "{\"id\":\"2\",\"by\":\"" + ME + "\",\"spray\":\"spray_gg\",\"cell\":\"" + other + "\",\"x\":4.4,\"y\":66.2,\"z\":8,\"face\":\"north\",\"turn\":0,\"ago\":100}";
        String[] bad = {"{\"id\":\"3\",\"by\":\"\",\"spray\":\"spray_fromlater\",\"cell\":\"" + cell + "\",\"x\":1,\"y\":1,\"z\":1,\"face\":\"up\",\"turn\":0,\"ago\":0}",
                "{\"id\":\"4\",\"by\":\"\",\"spray\":\"spray_gg\",\"cell\":\"" + cell + "\",\"x\":900,\"y\":1,\"z\":1,\"face\":\"up\",\"turn\":0,\"ago\":0}",
                "{\"id\":\"5\",\"by\":\"\",\"spray\":\"spray_gg\",\"cell\":\"" + "d".repeat(32) + "\",\"x\":1,\"y\":1,\"z\":1,\"face\":\"up\",\"turn\":0,\"ago\":0}", "7", "null"};
        Sprays.Mark own = new Sprays.Mark("spray_gg", ME, true, Sprays.NORTH, 0, 4.4, 66.2, 136, "w", other, null, now - 200, now - 200, true);
        Sprays.marks().add(own);
        Sprays.accept(cells, squares, answer(one, mine, String.join(",", bad)), "w", ME, now);
        assertEquals(2, Sprays.marks().size());
        assertEquals("2", own.id, "one's own is known again, not drawn twice");
        Sprays.Mark m = Sprays.marks().get(1);
        assertEquals(-64 + 10.5, m.x, 1e-9);
        assertEquals(128.25, m.z, 1e-9);
        assertEquals(Sprays.UP, m.face);
        assertFalse(m.own);
        assertFalse(m.fresh);
        assertEquals(now - 60_000, m.at);
        // asked again: still one of it; then it is gone from the website
        Sprays.accept(cells, squares, answer(one), "w", ME, now + 1000);
        assertEquals(2, Sprays.marks().size());
        assertEquals(0, own.washedAt, "just sprayed: the website may not have it yet");
        Sprays.accept(cells, squares, answer(), "w", ME, now + 20_000);
        assertNotEquals(0, m.washedAt);
        assertNotEquals(0, own.washedAt);
        // another world's answer touches nothing here
        assertTrue(Sprays.marks().stream().allMatch(k -> k.where.equals("w")));
    }

    private static JsonObject answer(String... sprays) {
        String list = String.join(",", java.util.Arrays.stream(sprays).filter(s -> !s.isEmpty()).toList());
        return Json.parse("{\"now\":1,\"life\":600000,\"sprays\":[" + list + "]}").getAsJsonObject();
    }

    @Test
    void theEmoteWheelSpraysWithoutAKeyOfItsOwn() {
        blocks.fill(0, 64, 8, 8, 68, 8);
        blocks.look = new double[] {4.4, 66.2, 8, Sprays.NORTH};
        List<String> page = Sprays.wheel();
        assertEquals(8, page.size());
        assertEquals(Styles.FREE_SPRAYS, page.subList(0, 4), "what one has comes first");
        assertEquals(Sprays.ALL, page.get(7));
        Sprays.fromWheel("spray_crown");
        Sprays.tick();
        assertEquals(0, Sprays.mine(), "not without Hammer+");
        // the wheel is still up in this tick, then it is gone: the picture is on the wall at once
        platform.shown = new pl.hammershop.client.screens.EmotesScreen(Emotes.sprayPage());
        Sprays.fromWheel("spray_smile");
        Sprays.tick();
        assertEquals(0, Sprays.mine());
        platform.shown = null;
        Sprays.tick();
        assertEquals(1, Sprays.mine());
        assertEquals("spray_smile", Sprays.marks().get(0).spray);
        Sprays.tick();
        assertEquals(1, Sprays.mine(), "once");
        // with Hammer+ and a picture from further down the wall: it takes the last place
        Hammer.config().plusActive = true;
        Hammer.config().plusUntil = 0;
        pl.hammershop.client.module.Modules.graffiti.pick("spray_boom");
        assertEquals("spray_boom", Sprays.wheel().get(6));
        assertEquals(8, Sprays.wheel().size());
        pl.hammershop.client.module.Modules.graffiti.setEnabled(false);
        assertEquals(-1, Emotes.sprayPage());
        assertEquals(Emotes.petPage() + 1, Emotes.pages());
        pl.hammershop.client.module.Modules.graffiti.setEnabled(true);
    }

    @Test
    void aKeyAnotherModUsesIsLeftToIt() {
        platform.takenKey = new String[] {"Czat głosowy", "V", "N"};
        platform.chat.clear();
        Sprays.tick();
        assertEquals(1, platform.chat.size());
        assertTrue(platform.chat.get(0).startsWith("Graffiti malujesz teraz klawiszem N, bo V zajmuje „Czat głosowy”"), platform.chat.get(0));
        assertTrue(Hammer.config().sprayKeyMoved);
        // once: whatever the player does with the key afterwards is theirs
        Sprays.clear();
        platform.takenKey = new String[] {"Inny mod", "N", "R"};
        Sprays.tick();
        assertEquals(1, platform.chat.size());
    }

    @Test
    void everyPictureIsThere() throws Exception {
        assertEquals(24, Styles.SPRAYS.size());
        for (String id : Styles.SPRAYS) {
            BufferedImage t = ImageIO.read(SpraysTest.class.getResourceAsStream("/assets/hammerclient/textures/sprays/" + id + ".png"));
            assertEquals(256, t.getWidth(), id);
            assertEquals(384, t.getHeight(), id);
            // clear rims, or the sizes under each other would bleed into one another
            for (int i = 0; i < 256; i++) {
                assertTrue(t.getRGB(i, 0) >>> 24 < 24 && t.getRGB(i, 255) >>> 24 < 24 && t.getRGB(0, i) >>> 24 < 24 && t.getRGB(255, i) >>> 24 < 24, id + " " + i);
            }
            assertNotNull(SpraysTest.class.getResource("/assets/hammerclient/textures/sprays/" + id + ".png.mcmeta"));
            assertEquals(3, Sprays.colors(id).length);
            assertTrue(Lang.has("spray." + id), id);
        }
        assertNotNull(SpraysTest.class.getResource("/assets/hammerclient/sounds/spray.ogg"));
    }
}
