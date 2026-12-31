package pl.hammershop.client.core;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import pl.hammershop.client.Hammer;
import pl.hammershop.client.api.Platform.Enchanted;
import pl.hammershop.client.module.Modules;
import pl.hammershop.client.preview.FakePlatform;
import pl.hammershop.client.preview.Java2DGfx;

import java.io.File;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.function.BiPredicate;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** „Pomocnik kowadła”: the anvil's own sums, the cheapest order, what goes together and what does not. */
class AnvilTest {
    @TempDir
    Path dir;
    private FakePlatform p;
    private static final BiPredicate<Object, String> ALL = (s, id) -> !id.contains("efficiency");

    @BeforeEach
    void fresh() throws Exception {
        p = new FakePlatform(Files.createDirectories(dir.resolve("config")));
        Hammer.init(p);
        p.inWorld = true;
    }

    /** „sharpness 5, mending 1” on a book or an item. */
    private static Enchanted thing(String name, boolean book, int work, String... said) {
        List<String> ids = new ArrayList<>(), shown = new ArrayList<>();
        int[] levels = new int[said.length];
        for (int i = 0; i < said.length; i++) {
            String[] s = said[i].split(" ");
            ids.add("minecraft:" + s[0]);
            levels[i] = Integer.parseInt(s[1]);
            shown.add(Character.toUpperCase(s[0].charAt(0)) + s[0].substring(1).replace('_', ' ') + (levels[i] > 1 ? " " + Fmt.roman(levels[i]) : ""));
        }
        return new Enchanted(new Object(), name, book, ids, levels, shown, work, 1);
    }

    private static Enchanted book(String... said) {
        return thing("Zaklęta książka", true, 0, said);
    }

    private static int cost(Enchanted a, Enchanted b) {
        return Anvil.join(Anvil.Thing.of(a), Anvil.Thing.of(b)).cost();
    }

    @Test
    void whatTheAnvilAsksFor() {
        Enchanted sword = thing("Miecz", false, 0);
        assertEquals(5, cost(sword, book("sharpness 5")));
        assertEquals(3, cost(sword, book("unbreaking 3")));
        assertEquals(6, cost(sword, book("looting 3")));
        assertEquals(2, cost(sword, book("mending 1")));
        assertEquals(3 * 4, cost(sword, thing("Miecz", false, 0, "looting 3")), "from another sword it is dearer than from a book");
        assertEquals(5 + 3 + 1, cost(thing("Miecz", false, 3), thing("Zaklęta książka", true, 1, "sharpness 5")), "each visit before adds");
        assertEquals(5, cost(thing("Miecz", false, 0, "sharpness 4"), book("sharpness 4")), "IV and IV make V");
        assertEquals(1 + 3, cost(thing("Miecz", false, 0, "smite 3"), book("sharpness 5", "unbreaking 3")), "what does not go together costs one level and is lost");
        assertNull(Anvil.join(Anvil.Thing.of(sword), Anvil.Thing.of(thing("Miecz", false, 0))), "nothing would come of it");
        assertNull(Anvil.join(Anvil.Thing.of(book("sharpness 1")), Anvil.Thing.of(sword)));
        assertEquals(3, Anvil.join(Anvil.Thing.of(thing("x", false, 1)), Anvil.Thing.of(book("sharpness 1"))).made().work);
    }

    /** The books one after another, as they lie in the inventory. */
    private static int naive(Enchanted item, List<Enchanted> books) {
        Anvil.Thing t = Anvil.Thing.of(item);
        int all = 0;
        for (Enchanted b : books) {
            Anvil.Step s = Anvil.join(t, Anvil.Thing.of(b));
            all += s.cost();
            t = s.made();
        }
        return all;
    }

    @Test
    void theCheapestOrderForAWholeSword() {
        Enchanted sword = thing("Netherytowy miecz", false, 0);
        List<Enchanted> books = List.of(book("knockback 2"), book("mending 1"), book("sharpness 5"), book("unbreaking 3"), book("looting 3"), book("fire_aspect 2"), book("sweeping_edge 3"));
        List<Enchanted> all = new ArrayList<>(books);
        all.add(sword);
        long at = System.nanoTime();
        Anvil.Answer a = Anvil.solve(sword, all, ALL);
        assertTrue(System.nanoTime() - at < 1_500_000_000L);
        assertEquals(7, a.steps().size());
        assertFalse(a.tooMuch());
        int sum = 0;
        for (Anvil.Step s : a.steps()) {
            assertTrue(s.cost() <= Anvil.LIMIT);
            sum += s.cost();
        }
        assertEquals(sum, a.total());
        assertTrue(a.total() < naive(sword, books) * 0.6, a.total() + " instead of " + naive(sword, books));
        Anvil.Thing end = a.steps().get(6).made();
        assertEquals(7, end.levels().size());
        assertEquals(5, end.levels().get("sharpness"));
        // a step only uses what is there already
        for (int i = 0; i < 7; i++) {
            assertEquals(i + 1, a.steps().get(i).made().step);
            for (Anvil.Thing t : List.of(a.steps().get(i).left(), a.steps().get(i).right())) assertTrue(t.step <= i, "step " + (i + 1));
        }
    }

    @Test
    void onlyBooksThatGiveSomethingAndGoTogether() {
        Enchanted sword = thing("Miecz", false, 0, "sharpness 5");
        Enchanted smite = book("smite 5"), low = book("sharpness 2"), dig = book("efficiency 5"), good = book("looting 3");
        Anvil.Answer a = Anvil.solve(sword, List.of(sword, smite, low, dig, good), ALL);
        assertEquals(1, a.steps().size());
        assertEquals(good, a.steps().get(0).right().from);
        assertNull(Anvil.solve(sword, List.of(sword, smite, low, dig), ALL));
        assertTrue(Anvil.targets(List.of(sword, smite, low, dig), ALL).isEmpty());
        // of two books that quarrel the better one
        Enchanted bare = thing("Miecz", false, 0);
        assertEquals(List.of(smite), Anvil.useful(bare, List.of(book("sharpness 3"), smite), ALL));
        // far too many visits: said so, the plan still stands
        Anvil.Answer dear = Anvil.solve(thing("Stary miecz", false, 63), List.of(good), ALL);
        assertTrue(dear.tooMuch());
        // eight useful books: seven in the plan, one left for later
        List<Enchanted> many = new ArrayList<>();
        for (String s : new String[] {"sharpness 5", "looting 3", "mending 1", "unbreaking 3", "knockback 2", "fire_aspect 2", "sweeping_edge 3", "vanishing_curse 1"}) many.add(book(s));
        assertEquals(1, Anvil.solve(bare, many, ALL).leftOut());
    }

    @Test
    void thePlateBesideTheAnvil() throws Exception {
        p.enchanted.add(thing("Netherytowy miecz", false, 0));
        p.enchanted.add(thing("Diamentowa zbroja", false, 0, "protection 4"));
        for (String s : new String[] {"sharpness 5", "looting 3", "mending 1", "unbreaking 3", "fire_aspect 2"}) p.enchanted.add(book(s));
        File out = new File(System.getProperty("hammer.preview.dir", "build/preview"));
        out.mkdirs();
        Java2DGfx g = new Java2DGfx(1366, 768, 2);
        Hammer.renderAnvil(g, 683 / 2f - 88, 683 / 2f + 88, 0, 0);
        g.save(new File(out, "A-kowadlo.png"));
        // the arrows turn to the other item
        assertFalse(Hammer.anvilClick(300, 200));
        assertEquals(0, Hammer.problemCount());
        Modules.anvil.setEnabled(false);
        assertFalse(Hammer.anvilClick(90, 90));
        Modules.anvil.setEnabled(true);
        assertNotNull(Hammer.enchantTip("minecraft:mending", true, false));
        assertNull(Hammer.enchantTip("minecraft:mending", false, false), "on other items with Shift");
        assertNotNull(Hammer.enchantTip("minecraft:mending", false, true));
        assertNull(Hammer.enchantTip("mod:strange", true, true));
    }

    @Test
    void friendsNamesAreFoundInWhatTheGameWrites() {
        assertEquals(6, pl.hammershop.client.module.feature.FriendColor.nick("[VIP] Steve", "Steve")[0]);
        assertNull(pl.hammershop.client.module.feature.FriendColor.nick("Steve_2", "Steve"));
        assertEquals(8, pl.hammershop.client.module.feature.FriendColor.nick("Steve_2 Steve", "Steve")[0]);
        assertNull(pl.hammershop.client.module.feature.FriendColor.nick("Ukryty", "Steve"));
        String friend = "a".repeat(32);
        assertEquals(-1, Hammer.friendColor(friend, false));
        Friends.put(new Friends.List_(List.of(new Friends.Friend(friend, "Steve", "online", "", "", 0)), List.of(), List.of(), List.of()));
        assertEquals(0x6EE7A0, Hammer.friendColor(friend, false));
        assertEquals(0x6EE7A0, Hammer.friendColor(friend, true));
        assertEquals(-1, Hammer.friendColor("b".repeat(32), true));
        Modules.friendColor.setEnabled(false);
        assertEquals(-1, Hammer.friendColor(friend, false));
        Friends.put(new Friends.List_(List.of(), List.of(), List.of(), List.of()));
        assertEquals(10, ServerText.nearest(0x6EE77A));
        assertEquals(12, ServerText.nearest(0xFF6060));
    }
}
