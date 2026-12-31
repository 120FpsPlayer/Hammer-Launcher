package pl.hammershop.client.core;

import pl.hammershop.client.api.Platform.Enchanted;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.BiPredicate;

/**
 * „Pomocnik kowadła”: in which order to put books on an item so it costs the fewest levels. The numbers are the game's own (what
 * an enchantment costs a level, what every visit to the anvil adds); which orders there are is tried out, all of them.
 */
public final class Anvil {
    /** More levels than this in one step and the anvil says „Too expensive!”. */
    public static final int LIMIT = 39;
    /** Books in one plan: with more, nobody has the levels (and the orders grow by three times with each). */
    public static final int MOST = 7;

    /** How many levels it goes up to, and what one of them costs when it comes from an item and from a book. */
    record Kind(int max, int item, int book) {
    }

    private static final Map<String, Kind> KINDS = new HashMap<>();
    private static final String[][] QUARRELS = {
        {"sharpness", "smite", "bane_of_arthropods", "density", "breach"}, {"protection", "fire_protection", "blast_protection", "projectile_protection"},
        {"silk_touch", "fortune"}, {"infinity", "mending"}, {"depth_strider", "frost_walker"}, {"multishot", "piercing"}, {"riptide", "loyalty"}, {"riptide", "channeling"},
    };

    private static void kinds(int max, int item, int book, String... ids) {
        for (String id : ids) KINDS.put(id, new Kind(max, item, book));
    }

    static {
        kinds(5, 1, 1, "sharpness", "efficiency", "power");
        kinds(4, 1, 1, "protection", "piercing");
        kinds(3, 1, 1, "loyalty");
        kinds(5, 2, 1, "smite", "bane_of_arthropods", "density");
        kinds(4, 2, 1, "fire_protection", "feather_falling", "projectile_protection");
        kinds(3, 2, 1, "unbreaking", "quick_charge");
        kinds(2, 2, 1, "knockback");
        kinds(5, 4, 2, "impaling");
        kinds(4, 4, 2, "blast_protection", "breach");
        kinds(3, 4, 2, "respiration", "depth_strider", "looting", "fortune", "luck_of_the_sea", "lure", "riptide", "sweeping_edge", "wind_burst");
        kinds(2, 4, 2, "fire_aspect", "punch", "frost_walker");
        kinds(1, 4, 2, "aqua_affinity", "flame", "mending", "multishot");
        kinds(3, 8, 4, "thorns", "soul_speed", "swift_sneak");
        kinds(1, 8, 4, "silk_touch", "infinity", "channeling", "binding_curse", "vanishing_curse");
    }

    private static final Kind STRANGE = new Kind(1, 4, 2); // one of a mod, or newer than this list

    private Anvil() {
    }

    static Kind kind(String id) {
        Kind k = KINDS.get(id.replaceFirst("^minecraft:", ""));
        return k == null ? STRANGE : k;
    }

    /** „sweeping” was „sweeping_edge”'s name before 1.20.5. */
    static String plain(String id) {
        String s = id.replaceFirst("^minecraft:", "");
        return s.equals("sweeping") ? "sweeping_edge" : s;
    }

    static boolean quarrel(String a, String b) {
        if (a.equals(b)) return false;
        for (String[] group : QUARRELS) {
            boolean has = false, other = false;
            for (String id : group) {
                has |= id.equals(a);
                other |= id.equals(b);
            }
            if (has && other) return true;
        }
        return false;
    }

    /** Something on the way: the item, a book, or what a step made. */
    public static final class Thing {
        /** What lies in the inventory, null for something a step makes. */
        public final Enchanted from;
        final boolean book;
        final Map<String, Integer> levels;
        final int work; // what the anvil adds for the visits before
        /** The step that makes it (1, 2 …), 0 for something that is there already. */
        public int step;

        Thing(Enchanted from, boolean book, Map<String, Integer> levels, int work) {
            this.from = from;
            this.book = book;
            this.levels = levels;
            this.work = work;
        }

        static Thing of(Enchanted e) {
            Map<String, Integer> m = new LinkedHashMap<>();
            for (int i = 0; i < e.ids().size(); i++) m.put(plain(e.ids().get(i)), e.levels()[i]);
            return new Thing(e, e.book(), m, e.work());
        }

        public Map<String, Integer> levels() {
            return levels;
        }
    }

    /** `left` stays, `right` is used up; the levels it takes. */
    public record Step(Thing left, Thing right, Thing made, int cost) {
    }

    /** All steps in their order, what they take together, and whether one of them is too much for the anvil. */
    public record Answer(Enchanted target, List<Step> steps, int total, boolean tooMuch, int leftOut) {
    }

    /** What the anvil makes of two things and what it asks for – the game's own sum. null: nothing would come of it. */
    static Step join(Thing left, Thing right) {
        if (left.book && !right.book) return null;
        Map<String, Integer> out = new LinkedHashMap<>(left.levels);
        int cost = left.work + right.work;
        boolean any = false;
        for (Map.Entry<String, Integer> e : right.levels.entrySet()) {
            String id = e.getKey();
            boolean ok = true;
            for (String other : left.levels.keySet()) if (quarrel(id, other)) {
                ok = false;
                cost++;
            }
            if (!ok) continue;
            Kind k = kind(id);
            int have = out.getOrDefault(id, 0), next = have == e.getValue() ? have + 1 : Math.max(have, e.getValue());
            next = Math.min(next, Math.max(k.max, e.getValue()));
            any |= next != have;
            out.put(id, next);
            cost += next * (right.book ? k.book : k.item);
        }
        if (!any) return null;
        return new Step(left, right, new Thing(null, left.book, out, Math.max(left.work, right.work) * 2 + 1), cost);
    }

    /** The books of `all` worth putting on this item, the ones that give the most first. */
    static List<Enchanted> useful(Enchanted target, List<Enchanted> all, BiPredicate<Object, String> fits) {
        Map<String, Integer> have = new LinkedHashMap<>(Thing.of(target).levels);
        List<Enchanted> books = new ArrayList<>();
        for (Enchanted e : all) if (e != target && e.book() && !e.ids().isEmpty()) books.add(e);
        books.sort((a, b) -> worth(b) - worth(a));
        List<Enchanted> out = new ArrayList<>();
        for (Enchanted b : books) {
            boolean gives = false;
            for (int i = 0; i < b.ids().size(); i++) {
                String id = plain(b.ids().get(i));
                int level = b.levels()[i], now = have.getOrDefault(id, 0);
                boolean quarrels = false;
                for (String other : have.keySet()) quarrels |= quarrel(id, other);
                if (quarrels || !fits.test(target.stack(), b.ids().get(i))) continue;
                if (level > now || level == now && now < kind(id).max) gives = true;
            }
            if (!gives) continue;
            for (int i = 0; i < b.ids().size(); i++) {
                String id = plain(b.ids().get(i));
                int level = b.levels()[i], now = have.getOrDefault(id, 0);
                boolean quarrels = false;
                for (String other : have.keySet()) quarrels |= quarrel(id, other);
                if (!quarrels && fits.test(target.stack(), b.ids().get(i))) have.put(id, level == now ? Math.min(now + 1, Math.max(kind(id).max, level)) : Math.max(level, now));
            }
            out.add(b);
        }
        return out;
    }

    private static int worth(Enchanted b) {
        int n = 0;
        for (int i = 0; i < b.ids().size(); i++) n += kind(plain(b.ids().get(i))).book * b.levels()[i] * 4 + 1;
        return n;
    }

    /** The items one can plan for: those at least one of the books is good for. */
    public static List<Enchanted> targets(List<Enchanted> all, BiPredicate<Object, String> fits) {
        List<Enchanted> out = new ArrayList<>();
        for (Enchanted e : all) if (!e.book() && e.count() == 1 && !useful(e, all, fits).isEmpty()) out.add(e);
        return out;
    }

    /** The best way found to one thing made of a set of things. */
    private static final class Best {
        final Thing thing;
        final int total, dearest;
        final Step last;
        final Best a, b;

        Best(Thing thing, int total, int dearest, Step last, Best a, Best b) {
            this.thing = thing;
            this.total = total;
            this.dearest = dearest;
            this.last = last;
            this.a = a;
            this.b = b;
        }

        boolean better(Best o) {
            boolean fine = dearest <= LIMIT, other = o.dearest <= LIMIT;
            if (fine != other) return fine;
            return total != o.total ? total < o.total : dearest < o.dearest;
        }
    }

    /** The cheapest order for this item and the useful ones of these books; null when there is nothing to do. */
    public static Answer solve(Enchanted target, List<Enchanted> all, BiPredicate<Object, String> fits) {
        List<Enchanted> books = useful(target, all, fits);
        if (books.isEmpty()) return null;
        int out = Math.max(0, books.size() - MOST);
        if (out > 0) books = books.subList(0, MOST);
        int n = books.size() + 1, whole = (1 << n) - 1;
        // for every set of things: the best way for each number of visits its result has behind it
        List<Map<Integer, Best>> best = new ArrayList<>();
        for (int set = 0; set <= whole; set++) best.add(new HashMap<>());
        for (int i = 0; i < n; i++) {
            Thing t = Thing.of(i == 0 ? target : books.get(i - 1));
            best.get(1 << i).put(t.work, new Best(t, 0, 0, null, null, null));
        }
        for (int set = 1; set <= whole; set++) {
            if ((set & set - 1) == 0) continue;
            for (int left = set - 1 & set; left > 0; left = left - 1 & set) {
                int right = set ^ left;
                if ((right & 1) != 0) continue; // the item itself always lies on the left
                for (Best a : best.get(left).values()) for (Best b : best.get(right).values()) {
                    Step s = join(a.thing, b.thing);
                    if (s == null) continue;
                    Best made = new Best(s.made, a.total + b.total + s.cost, Math.max(s.cost, Math.max(a.dearest, b.dearest)), s, a, b);
                    best.get(set).merge(s.made.work, made, (x, y) -> y.better(x) ? y : x);
                }
            }
        }
        Best end = null;
        for (Best b : best.get(whole).values()) if (end == null || b.better(end)) end = b;
        if (end == null) return null;
        List<Step> steps = new ArrayList<>();
        order(end, steps);
        for (int i = 0; i < steps.size(); i++) steps.get(i).made.step = i + 1;
        return new Answer(target, steps, end.total, end.dearest > LIMIT, out);
    }

    private static void order(Best b, List<Step> out) {
        if (b.last == null) return;
        order(b.a, out);
        order(b.b, out);
        out.add(b.last);
    }
}
