package pl.hammershop.client.preview;

import pl.hammershop.client.api.Platform;
import pl.hammershop.client.api.Platform.ServerEntry;
import pl.hammershop.client.api.Platform.ServerState;
import pl.hammershop.client.api.Platform.Span;

import java.util.ArrayList;
import java.util.List;

/** A server list for the previews and tests: it keeps what the screen asked for instead of touching a network. */
public class FakeServers implements Platform.Servers {
    public final List<ServerEntry> saved = new ArrayList<>();
    public final List<ServerEntry> lan = new ArrayList<>();
    /** What the screen did: "join:2", "direct:mc.example.com", "ping:0", "refresh" … */
    public final List<String> calls = new ArrayList<>();
    public String lastDirect = "";
    public int opened;
    public int closed;

    public static ServerEntry server(String name, String address, String motd, int online, int max, long ping, String version, ServerState state, String... players) {
        return new ServerEntry(name, address, pl.hammershop.client.core.ServerText.fromLegacy(motd), online, max, ping, version, state, List.of(players), null, Platform.PACKS_ASK, false);
    }

    /** The same server with an icon of its own (a texture name – see {@link FakeIcons#server}). */
    public static ServerEntry icon(ServerEntry e, String icon) {
        return new ServerEntry(e.name(), e.address(), e.motd(), e.online(), e.max(), e.ping(), e.version(), e.state(), e.players(), icon, e.packs(), e.lan());
    }

    /** A list like a player's own: big and small servers, one that does not answer, one on another version. */
    public FakeServers sample() {
        sampleNoIcons();
        saved.set(0, icon(saved.get(0), FakeIcons.server("servers/kraina", 'K', 0xFFFFB300, 0xFFB33A00, 1)));
        saved.set(2, icon(saved.get(2), FakeIcons.server("servers/wyspy", 'P', 0xFF4FC3F7, 0xFF1A4FA8, 2)));
        saved.set(4, icon(saved.get(4), FakeIcons.server("servers/minigry", 'M', 0xFFE86AD6, 0xFF6A2AA8, 3)));
        return this;
    }

    /** The sample as the servers look before any icon has arrived. */
    public FakeServers sampleNoIcons() {
        saved.clear();
        lan.clear();
        saved.add(server("Kraina Młotów", "mc.krainamlotow.pl", "§6§lKRAINA MŁOTÓW §7» §fSurvival §8| §aSkyBlock §8| §bBedWars\n§eNowy sezon §f– §dwejdź i zgarnij klucz!", 1248, 2000, 34, "1.21.11", ServerState.ONLINE,
                "§6Kowal_Adam", "§fZuzia2012", "§fpan_ziemniak", "§bLodowySmok", "§fMati_PL", "§fkasia_gra", "§fTomek07", "§aCreeperek", "§fOlaBuduje", "§fxX_Wiking_Xx", "§fBorsuk", "§fNocnyMarek"));
        saved.add(server("Survival z kumplami", "192.168.1.20:25565", "§aNasz mały survival\n§7Bez griefu, z mapą na stronie", 3, 10, 8, "1.21.11", ServerState.ONLINE, "§fBartek", "§fMichu", "§fJulka"));
        saved.add(server("Podniebne Wyspy", "play.podniebnewyspy.example", "§b§lPODNIEBNE WYSPY §r§7– §fSkyBlock od zera", 312, 500, 181, "1.20.4", ServerState.INCOMPATIBLE));
        saved.add(server("Stary serwer klasy", "klasa7b.example.net", "", -1, -1, -1, "", ServerState.OFFLINE));
        saved.add(server("Minigry 24/7", "minigry.example.org", "§d§lMINIGRY §f24/7 §8● §eParkour §8● §cPvP §8● §aBuild Battle", 86, 300, 412, "1.21.11", ServerState.ONLINE, "§fRyba", "§fKlocek"));
        saved.add(server("Budowniczy 東京", "tokyo.build.example", "§fCreative plots", -1, -1, -1, "", ServerState.PINGING));
        lan.add(new ServerEntry("Świat Bartka", "192.168.1.14:52311", List.of(new Span("Świat Bartka", -1, 0)), -1, -1, -1, "", ServerState.ONLINE, List.of(), null, Platform.PACKS_ASK, true));
        return this;
    }

    @Override public void open() { opened++; }
    @Override public void close() { closed++; }
    @Override public void tick() { }
    @Override public List<ServerEntry> list() { return saved; }
    @Override public List<ServerEntry> lan() { return lan; }
    @Override public void ping(int index) { calls.add("ping:" + index); }
    @Override public void refresh() { calls.add("refresh"); }

    /** Like the game's check: a host of letters, digits, dots and dashes, with an optional port up to 65535. */
    @Override
    public boolean validAddress(String address) {
        if (!address.matches("[A-Za-z0-9._-]+(:\\d{1,5})?")) return false;
        int colon = address.indexOf(':');
        return colon < 0 || Integer.parseInt(address.substring(colon + 1)) <= 65535;
    }

    @Override public String defaultName() { return "Serwer Minecraft"; }
    @Override public String lastDirect() { return lastDirect; }

    @Override
    public void add(String name, String address, int packs) {
        calls.add("add:" + name + "|" + address + "|" + packs);
        saved.add(new ServerEntry(name, address, List.of(), -1, -1, -1, "", ServerState.WAITING, List.of(), null, packs, false));
    }

    @Override
    public void edit(int index, String name, String address, int packs) {
        calls.add("edit:" + index + "|" + name + "|" + address + "|" + packs);
        ServerEntry e = saved.get(index);
        saved.set(index, new ServerEntry(name, address, e.motd(), e.online(), e.max(), e.ping(), e.version(), e.state(), e.players(), e.icon(), packs, false));
    }

    @Override
    public void remove(int index) {
        calls.add("remove:" + index);
        saved.remove(index);
    }

    @Override
    public void move(int index, int by) {
        calls.add("move:" + index + ":" + by);
        java.util.Collections.swap(saved, index, index + by);
    }

    @Override public void join(int index) { calls.add("join:" + index); }
    @Override public void joinLan(int index) { calls.add("joinLan:" + index); }

    @Override
    public void direct(String address) {
        calls.add("direct:" + address);
        lastDirect = address;
    }
}
