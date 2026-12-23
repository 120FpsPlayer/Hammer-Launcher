package pl.hammershop.client.preview;

import java.util.ArrayList;
import java.util.List;
import pl.hammershop.client.api.Platform;
import pl.hammershop.client.api.Platform.Span;
import pl.hammershop.client.api.Platform.WorldEntry;

/** A world list for the previews and tests: it keeps what the screen asked for instead of touching a saves folder. */
public class FakeWorlds implements Platform.Worlds {
    public final List<WorldEntry> worlds = new ArrayList<>();
    /** What the screen did: "play:2", "delete:0", "create", "reload" … */
    public final List<String> calls = new ArrayList<>();
    public boolean loading;
    public int opened;
    public int closed;

    private static final long HOUR = 3_600_000L;

    public static WorldEntry world(String id, String name, long agoMs, String mode, boolean hardcore, boolean cheats, String version, String icon) {
        List<Span> info = new ArrayList<>();
        info.add(new Span(hardcore ? "Tryb hardcore!" : "Tryb " + mode.toLowerCase(java.util.Locale.ROOT), hardcore ? 0xFF5555 : -1, 0));
        if (cheats) info.add(new Span(", kody", -1, 0));
        info.add(new Span(", wersja: " + version, -1, 0));
        return new WorldEntry(id, name, agoMs < 0 ? 0 : System.currentTimeMillis() - agoMs, mode, hardcore, cheats, version, info, true, true, true, true, icon);
    }

    /** A world the game would not open: it is in use by another copy of the game. */
    public static WorldEntry locked(String id, String name, long agoMs, String icon) {
        return new WorldEntry(id, name, System.currentTimeMillis() - agoMs, "Przetrwanie", false, false, "1.21.11",
                List.of(new Span("Zablokowany przez inną uruchomioną instancję Minecrafta", 0xFF5555, 0)), false, false, false, false, icon);
    }

    /** A folder like a player's own: a dozen worlds of every kind. */
    public FakeWorlds sample() {
        worlds.clear();
        worlds.add(world("Baza z ziomkami", "Baza z ziomkami", 2 * HOUR, "Przetrwanie", false, false, "1.21.11", FakeIcons.world("worlds/t1", FakeIcons.PLAINS, 3)));
        worlds.add(world("Hardcore 3", "Hardcore – próba trzecia", 26 * HOUR, "Przetrwanie", true, false, "1.21.11", FakeIcons.world("worlds/t2", FakeIcons.NETHER, 8)));
        worlds.add(world("Miasto", "Miasto na pustyni", 3 * 24 * HOUR, "Kreatywny", false, true, "1.21.11", FakeIcons.world("worlds/t3", FakeIcons.DESERT, 5)));
        worlds.add(world("Wisniowy gaj", "Wiśniowy gaj", 5 * 24 * HOUR, "Przetrwanie", false, false, "1.21.8", FakeIcons.world("worlds/t4", FakeIcons.CHERRY, 21)));
        worlds.add(world("Zimowa wioska", "Zimowa wioska", 9 * 24 * HOUR, "Przetrwanie", false, false, "1.21.8", FakeIcons.world("worlds/t5", FakeIcons.SNOW, 13)));
        worlds.add(locked("Farma zelaza", "Farma żelaza i redstone", 12 * 24 * HOUR, FakeIcons.world("worlds/t6", FakeIcons.NIGHT, 34)));
        worlds.add(world("Wyspa (2)", "Wyspa przetrwania", 20 * 24 * HOUR, "Przetrwanie", false, false, "1.21.4", FakeIcons.world("worlds/t7", FakeIcons.OCEAN, 55)));
        worlds.add(world("New World", "Nowy świat", 41 * 24 * HOUR, "Kreatywny", false, true, "1.21.4", null));
        worlds.add(world("Parkour", "Parkour – mapa od Kuby z bardzo długą nazwą, która się nie mieści", 60 * 24 * HOUR, "Przygoda", false, false, "1.20.4", FakeIcons.world("worlds/t8", FakeIcons.END, 89)));
        worlds.add(world("Tokio", "東京 build", 90 * 24 * HOUR, "Kreatywny", false, true, "1.20.4", FakeIcons.world("worlds/t9", FakeIcons.PLAINS, 144)));
        worlds.add(world("Testy", "Testy redstone", 200 * 24 * HOUR, "Kreatywny", false, true, "1.20.1", FakeIcons.world("worlds/t10", FakeIcons.DESERT, 233)));
        worlds.add(world("Stary swiat", "Stary świat", -1, "Przetrwanie", false, false, "1.19.4", FakeIcons.world("worlds/t11", FakeIcons.SNOW, 377)));
        return this;
    }

    @Override public void open() { opened++; }
    @Override public void close() { closed++; }
    @Override public void tick() { }
    @Override public boolean loading() { return loading; }
    @Override public List<WorldEntry> list() { return worlds; }
    @Override public void reload() { calls.add("reload"); }
    @Override public void play(int index) { calls.add("play:" + index); }
    @Override public void edit(int index) { calls.add("edit:" + index); }
    @Override public void delete(int index) { calls.add("delete:" + index); }
    @Override public void recreate(int index) { calls.add("recreate:" + index); }
    @Override public void create() { calls.add("create"); }
}
