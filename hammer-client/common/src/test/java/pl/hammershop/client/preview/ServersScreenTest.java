package pl.hammershop.client.preview;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import pl.hammershop.client.Hammer;
import pl.hammershop.client.api.Platform;
import pl.hammershop.client.api.Platform.ServerEntry;
import pl.hammershop.client.api.Platform.ServerState;
import pl.hammershop.client.api.Platform.Span;
import pl.hammershop.client.core.Lang;
import pl.hammershop.client.core.ServerMemory;
import pl.hammershop.client.core.ServerText;
import pl.hammershop.client.screens.MainMenuScreen;
import pl.hammershop.client.screens.ServersScreen;
import pl.hammershop.client.ui.Input;
import pl.hammershop.client.ui.Ui;

import java.io.File;
import java.nio.file.Files;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * „Wiele graczy” – the Hammer server screen over a fake of the game's server list: the words of a card (colours,
 * lines, search), the screen driven with a mouse and keys (pick, join, add, edit, delete, direct connection, move),
 * streamer mode, the empty states and the way back to the game's own screen – with pictures in build/preview.
 */
class ServersScreenTest {
    static FakePlatform platform;
    static File out;

    @BeforeAll
    static void init() throws Exception {
        platform = new FakePlatform(Files.createTempDirectory("hammer-servers"));
        Hammer.init(platform);
        out = new File(System.getProperty("hammer.preview.dir", "build/preview"));
        out.mkdirs();
    }

    @BeforeEach
    void fresh() {
        Hammer.init(platform); // another test class may have put its own platform in
        platform.inWorld = false;
        platform.servers = new FakeServers().sample();
        platform.missing.clear();
        platform.opened.clear();
        Hammer.config().serversScreen = true;
        Hammer.config().serversCompact = false;
        Hammer.config().serversSort = 0;
        try {
            Files.deleteIfExists(platform.configDir().resolve("hammerclient").resolve("servers.json"));
        } catch (java.io.IOException e) {
            throw new java.io.UncheckedIOException(e);
        }
        ServerMemory.load(platform.configDir());
        platform.copied = null;
        pl.hammershop.client.module.Modules.streamer.setEnabled(false);
        Hammer.input().reset();
        Lang.load("pl_pl");
    }

    @AfterEach
    void tidy() {
        pl.hammershop.client.module.Modules.streamer.setEnabled(false);
        Hammer.input().reset();
        Lang.load("pl_pl");
        platform.inWorld = true;
    }

    // ───────────── the words ─────────────

    @Test
    void oldColourCodesBecomeSpans() {
        List<Span> spans = ServerText.fromLegacy("§6§lKRAINA §7» §fSurvival§r zwykły");
        assertEquals("KRAINA ", spans.get(0).text());
        assertEquals(0xFFAA00, spans.get(0).rgb());
        assertEquals(Span.BOLD, spans.get(0).style());
        assertEquals(0xAAAAAA, spans.get(1).rgb());
        assertEquals(0, spans.get(1).style(), "a colour ends the bold before it");
        assertEquals(-1, spans.get(3).rgb(), "§r goes back to the usual colour");
        assertEquals("KRAINA » Survival zwykły", ServerText.plain(spans));
        assertEquals("§lKRAINA ", ServerText.styled(spans.get(0)));
        assertEquals("abc", ServerText.styled(new Span("a§cbc", -1, 0)), "no stray code reaches the font");
        // a server that mixes both ways of colouring: the codes inside a span cut it, on top of the span's own look
        List<Span> mixed = ServerText.expand(List.of(new Span("Witaj §cna §rserwerze", 0x55FF55, Span.BOLD)));
        assertEquals(3, mixed.size());
        assertEquals(0x55FF55, mixed.get(0).rgb());
        assertEquals(0xFF5555, mixed.get(1).rgb());
        assertEquals(0x55FF55, mixed.get(2).rgb(), "§r goes back to the span's own colour");
        assertEquals(Span.BOLD, mixed.get(2).style());
    }

    @Test
    void aDescriptionIsCutIntoTwoLines() {
        var measure = (java.util.function.ToIntFunction<String>) s -> s.replaceAll("§.", "").length() * 6;
        List<List<Span>> lines = ServerText.lines(ServerText.fromLegacy("§aNasz mały survival\n§7Bez griefu"), 400, 2, measure);
        assertEquals(2, lines.size());
        assertEquals("Nasz mały survival", ServerText.plain(lines.get(0)));
        assertEquals("Bez griefu", ServerText.plain(lines.get(1)));
        assertEquals(0x55FF55, lines.get(0).get(0).rgb());

        // one long line breaks at a space; a third line is left out with "…"
        lines = ServerText.lines(ServerText.fromLegacy("jeden dwa trzy cztery pięć sześć siedem osiem dziewięć dziesięć"), 120, 2, measure);
        assertEquals(2, lines.size());
        assertEquals("jeden dwa trzy", ServerText.plain(lines.get(0)));
        assertTrue(ServerText.plain(lines.get(1)).endsWith("…"), ServerText.plain(lines.get(1)));
        for (List<Span> line : lines) assertTrue(measure.applyAsInt(ServerText.plain(line)) <= 120, "fits: " + ServerText.plain(line));

        // a server's third line of its own is dropped too
        lines = ServerText.lines(ServerText.fromLegacy("a\nb\nc"), 400, 2, measure);
        assertEquals(2, lines.size());
        assertEquals("b…", ServerText.plain(lines.get(1)));
        assertTrue(ServerText.lines(List.of(), 400, 2, measure).isEmpty(), "no description, no lines");
    }

    @Test
    void searchIgnoresAccentsAndLooksAtNameDescriptionAndAddress() {
        ServerEntry e = FakeServers.server("Kraina Młotów", "mc.krainamlotow.pl", "§6Łódź §fSkyBlock", 1, 2, 3, "", ServerState.ONLINE);
        assertTrue(ServerText.matches(e, "mlotow", false));
        assertTrue(ServerText.matches(e, "LODZ", false), "the description counts, without accents");
        assertTrue(ServerText.matches(e, "krainamlotow.pl", false), "the address counts");
        assertFalse(ServerText.matches(e, "krainamlotow.pl", true), "… but not while streamer mode hides it");
        assertFalse(ServerText.matches(e, "bedwars", false));
        assertTrue(ServerText.matches(e, "  ", false), "an empty search shows everything");
        assertEquals(2, ServersScreen.rows(platform.servers.saved, platform.servers.lan, "sky", false).size());
        assertEquals(1, ServersScreen.rows(platform.servers.saved, platform.servers.lan, "bartka", false).size(), "games in the local network are searched too");
    }

    @Test
    void pingBarsAndPlurals() {
        assertEquals(5, ServerText.bars(34));
        assertEquals(4, ServerText.bars(150));
        assertEquals(3, ServerText.bars(412));
        assertEquals(2, ServerText.bars(999));
        assertEquals(1, ServerText.bars(4000));
        assertEquals(0, ServerText.bars(-1));
        assertEquals("1 serwer", Hammer.t("servers.count." + ServerText.plural(1), 1));
        assertEquals("3 serwery", Hammer.t("servers.count." + ServerText.plural(3), 3));
        assertEquals("12 serwerów", Hammer.t("servers.count." + ServerText.plural(12), 12));
        assertEquals("22 serwery", Hammer.t("servers.count." + ServerText.plural(22), 22));
        // players of the servers that answered: 1248 + 3 + 312 + 86
        assertEquals("6 serwerów  ·  1 649 graczy online", ServersScreen.countLine(platform.servers.saved));
    }

    @Test
    void aFormSaysWhatIsWrong() {
        FakeServers book = platform.servers;
        assertEquals("servers.form.no_name", ServersScreen.formError(book, " ", "mc.example.com", false));
        assertEquals("servers.form.no_address", ServersScreen.formError(book, "Serwer", "", false));
        assertEquals("servers.form.bad_address", ServersScreen.formError(book, "Serwer", "mc example com", false));
        assertEquals("servers.form.bad_address", ServersScreen.formError(book, "Serwer", "mc.example.com:99999", false));
        assertNull(ServersScreen.formError(book, "Serwer", " mc.example.com:25565 ", false));
        assertNull(ServersScreen.formError(book, "", "mc.example.com", true), "a direct connection needs no name");
    }

    // ───────────── the screen, with a mouse and keys ─────────────

    private static final int W = 1366;
    private static final int H = 768;

    private static Java2DGfx frame(ServersScreen screen, float x, float y) {
        Java2DGfx g = new Java2DGfx(W, H, 2);
        assertTrue(Hammer.renderScreen(screen, g, x, y), "the server screen drew");
        return g;
    }

    private static ServersScreen open() {
        ServersScreen screen = new ServersScreen(new MainMenuScreen());
        screen.state.opened = System.nanoTime() - 4_000_000_000L;
        screen.state.probe = new HashMap<>();
        screen.opened();
        frame(screen, 0, 0);
        frame(screen, 0, 0);
        return screen;
    }

    /** The middle of a widget, in the mouse's GUI pixels. */
    private static float[] at(ServersScreen screen, String id) {
        float[] r = screen.state.probe.get(id);
        assertNotNull(r, "widget " + id + " is on the screen");
        float s = Ui.uiScale(new Java2DGfx(W, H, 2));
        return new float[] {(r[0] + r[2] / 2f) * s, (r[1] + r[3] / 2f) * s};
    }

    /** Two clicks as quick as a person's: on a surface that paints nothing, however busy this computer is. */
    private static void twice(ServersScreen screen, String id) {
        float[] p = at(screen, id);
        for (int i = 0; i < 2; i++) {
            screen.state.probe.clear();
            Hammer.input().mouseDown(0);
            assertTrue(Hammer.renderScreen(screen, new EveryModuleTest.Counting(W, H, 2), p[0], p[1]));
            Hammer.input().mouseUp(0);
            assertTrue(Hammer.renderScreen(screen, new EveryModuleTest.Counting(W, H, 2), p[0], p[1]));
        }
    }

    private static Java2DGfx click(ServersScreen screen, String id) {
        float[] p = at(screen, id);
        frame(screen, p[0], p[1]);
        screen.state.probe.clear();
        Hammer.input().mouseDown(0);
        frame(screen, p[0], p[1]);
        Hammer.input().mouseUp(0);
        return frame(screen, p[0], p[1]);
    }

    private static Java2DGfx key(ServersScreen screen, int key) {
        Hammer.input().key(key, 0);
        return frame(screen, 0, 0);
    }

    private static void type(ServersScreen screen, String text) {
        for (int i = 0; i < text.length(); i++) Hammer.input().typed(text.charAt(i));
        frame(screen, 0, 0);
    }

    private static void clear(ServersScreen screen, int chars) {
        for (int i = 0; i < chars; i++) Hammer.input().key(Input.KEY_BACKSPACE, 0);
        frame(screen, 0, 0);
    }

    @Test
    void openingReadsTheListAndAsksOnlyTheServersShown() {
        FakeServers book = platform.servers;
        book.saved.add(2, FakeServers.server("Nowy", "nowy.example", "", -1, -1, -1, "", ServerState.WAITING));
        for (int i = 0; i < 30; i++) book.saved.add(FakeServers.server("Daleko " + i, "d" + i + ".example", "", -1, -1, -1, "", ServerState.WAITING));
        ServersScreen screen = open();
        assertEquals(1, book.opened);
        assertTrue(book.calls.contains("ping:2"), "a server on the screen that was never asked is asked");
        assertFalse(book.calls.contains("ping:" + (book.saved.size() - 1)), "one far down the list is not – as on the game's screen");
        assertFalse(book.calls.contains("ping:0"), "one that answered is not asked again");
        screen.closed();
        assertEquals(1, book.closed);
    }

    @Test
    void arrowsPickEnterJoinsAndADoubleClickJoins() {
        FakeServers book = platform.servers;
        ServersScreen screen = open();
        assertEquals(-1, screen.selected(), "nothing is picked at first");
        key(screen, Input.KEY_DOWN);
        assertEquals(0, screen.selected());
        key(screen, Input.KEY_DOWN);
        key(screen, Input.KEY_DOWN);
        assertEquals(2, screen.selected());
        key(screen, Input.KEY_UP);
        assertEquals(1, screen.selected());
        key(screen, Input.KEY_ENTER);
        assertEquals("join:1", book.calls.get(book.calls.size() - 1), "Enter joins the picked server");

        // one click picks, a second one right after it joins (over a world the backdrop is one dim rectangle: the
        // software renderer of this test is then quick enough for two clicks to count as a double click)
        platform.inWorld = true;
        book.calls.clear();
        click(screen, "servers.card.s4");
        assertEquals(4, screen.selected());
        assertTrue(book.calls.isEmpty(), "one click only picks");
        frame(screen, 0, 0);
        try {
            Thread.sleep(500);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
        frame(screen, 0, 0);
        assertTrue(book.calls.isEmpty(), "and a click half a second later is another one");
        twice(screen, "servers.card.s4");
        assertEquals(List.of("join:4"), book.calls);
        platform.inWorld = false;

        // the big button joins too; a game in the local network joins as one
        book.calls.clear();
        click(screen, "servers.card.s0");
        click(screen, "servers.join");
        assertEquals(List.of("join:0"), book.calls);
        book.calls.clear();
        screen.select(0, true); // the game in the local network (below the last server)
        frame(screen, 0, 0);
        assertTrue(screen.selectedLan());
        click(screen, "servers.join");
        assertEquals(List.of("joinLan:0"), book.calls);
        key(screen, Input.KEY_F5);
        assertTrue(book.calls.contains("refresh"), "F5 asks again, as in the game");
    }

    @Test
    void addingAServerChecksTheAddress() throws Exception {
        FakeServers book = platform.servers;
        ServersScreen screen = open();
        click(screen, "servers.add");
        assertEquals(ServersScreen.Dialog.ADD, screen.dialog());
        // the address field has the keyboard; a broken address cannot be saved
        type(screen, "mc zly adres");
        Java2DGfx g = frame(screen, 0, 0);
        g.save(new File(out, "E-servers-05-add-bad-address.png"));
        key(screen, Input.KEY_ENTER);
        assertEquals(ServersScreen.Dialog.ADD, screen.dialog(), "Enter does nothing while the address is wrong");
        click(screen, "servers.f.ok");
        assertEquals(6, book.saved.size(), "the button does nothing either");
        click(screen, "servers.f.address");
        clear(screen, 12);
        type(screen, "mc.nowy.example:25570");
        // Tab goes to the name
        key(screen, Input.KEY_TAB);
        frame(screen, 0, 0);
        clear(screen, 30);
        type(screen, "Nowy serwer");
        click(screen, "servers.f.packs.2");
        g = frame(screen, 0, 0);
        g.save(new File(out, "E-servers-06-add.png"));
        click(screen, "servers.f.ok");
        assertEquals(ServersScreen.Dialog.NONE, screen.dialog());
        assertTrue(book.calls.contains("add:Nowy serwer|mc.nowy.example:25570|" + Platform.PACKS_OFF), book.calls.toString());
        frame(screen, 0, 0);
        assertTrue(book.calls.contains("ping:6"), "the new server is scrolled to and asked");
        assertEquals(6, screen.selected(), "the new server is picked");
    }

    @Test
    void editingMovingAndDeleting() throws Exception {
        FakeServers book = platform.servers;
        ServersScreen screen = open();
        click(screen, "servers.card.s1");
        click(screen, "servers.edit");
        assertEquals(ServersScreen.Dialog.EDIT, screen.dialog());
        type(screen, " 2"); // the name field has the keyboard
        Java2DGfx g = frame(screen, 0, 0);
        g.save(new File(out, "E-servers-07-edit.png"));
        key(screen, Input.KEY_ENTER);
        assertEquals("Survival z kumplami 2", book.saved.get(1).name());
        assertEquals("192.168.1.20:25565", book.saved.get(1).address(), "the address stayed");

        // Esc closes a form without saving
        click(screen, "servers.edit");
        type(screen, "xxx");
        Hammer.escape(screen);
        assertEquals(ServersScreen.Dialog.NONE, screen.dialog());
        assertEquals("Survival z kumplami 2", book.saved.get(1).name());
        frame(screen, 0, 0);

        // the resource-pack choice of the picked server is saved at once
        click(screen, "servers.packs.1");
        assertEquals(Platform.PACKS_ON, book.saved.get(1).packs());

        // up and down swap with the neighbour and the pick follows
        click(screen, "servers.up");
        assertEquals("Survival z kumplami 2", book.saved.get(0).name());
        assertEquals(0, screen.selected());
        click(screen, "servers.down");
        assertEquals(1, screen.selected());

        // Delete asks first
        key(screen, Input.KEY_DELETE);
        assertEquals(ServersScreen.Dialog.DELETE, screen.dialog());
        g = frame(screen, 0, 0);
        g.save(new File(out, "E-servers-08-delete.png"));
        assertEquals(6, book.saved.size(), "nothing is gone before the answer");
        click(screen, "servers.d.cancel");
        assertEquals(6, book.saved.size());
        click(screen, "servers.delete");
        click(screen, "servers.d.ok");
        assertEquals(5, book.saved.size());
        assertEquals(-1, screen.selected());
        assertFalse(book.saved.stream().anyMatch(e -> e.name().startsWith("Survival")));
    }

    @Test
    void directConnectionRemembersTheAddress() {
        FakeServers book = platform.servers;
        book.lastDirect = "stary.example";
        ServersScreen screen = open();
        click(screen, "servers.direct");
        assertEquals(ServersScreen.Dialog.DIRECT, screen.dialog());
        clear(screen, 20);
        type(screen, "nowy.example");
        key(screen, Input.KEY_ENTER);
        assertEquals("direct:nowy.example", book.calls.get(book.calls.size() - 1));
        assertEquals(ServersScreen.Dialog.NONE, screen.dialog());
    }

    @Test
    void searchNarrowsTheListAndSaysWhenNothingFits() throws Exception {
        ServersScreen screen = open();
        click(screen, "servers.search");
        type(screen, "skyblock");
        screen.state.probe.clear();
        frame(screen, 0, 0);
        assertNotNull(screen.state.probe.get("servers.card.s0"));
        assertNotNull(screen.state.probe.get("servers.card.s2"));
        assertNull(screen.state.probe.get("servers.card.s1"), "a server that does not fit is not drawn");
        clear(screen, 10);
        type(screen, "nie ma takiego");
        screen.state.probe.clear();
        Java2DGfx g = frame(screen, 0, 0);
        assertNull(screen.state.probe.get("servers.card.s0"));
        g.save(new File(out, "E-servers-09-search-nothing.png"));
    }

    @Test
    void streamerModeHidesEveryAddress() throws Exception {
        pl.hammershop.client.module.Modules.streamer.setEnabled(true);
        assertTrue(Hammer.streamerServer());
        ServersScreen screen = open();
        click(screen, "servers.card.s1");
        Java2DGfx g = frame(screen, 0, 0);
        g.save(new File(out, "E-servers-10-streamer.png"));
        for (String text : g.texts) assertFalse(text.contains("192.168.1.20") || text.contains("krainamlotow"), "no address on the screen: " + text);
        // the form covers the address until the player asks for it
        click(screen, "servers.edit");
        g = frame(screen, 0, 0);
        assertNull(screen.state.probe.get("servers.f.address"), "no address field yet");
        assertNotNull(screen.state.probe.get("servers.f.show"));
        g.save(new File(out, "E-servers-11-streamer-edit.png"));
        click(screen, "servers.f.show");
        frame(screen, 0, 0);
        assertNotNull(screen.state.probe.get("servers.f.address"), "shown after „Pokaż adres”");
        // searching by address finds nothing while it is hidden
        assertEquals(0, ServersScreen.rows(platform.servers.saved, List.of(), "192.168", true).size());
    }

    @Test
    void theClassicListIsOneClickAway() {
        ServersScreen screen = open();
        click(screen, "servers.classic");
        assertEquals("vanilla:MULTIPLAYER", platform.opened.get(platform.opened.size() - 1), "the game's own screen");
    }

    @Test
    void realmsIsOneClickAwayFromTheListAndTheMainMenu() {
        ServersScreen screen = open();
        assertNotNull(at(screen, "servers.realms"), "a Realms button on the bottom bar");
        click(screen, "servers.realms");
        assertEquals("vanilla:REALMS", platform.opened.get(platform.opened.size() - 1), "the game's own Realms screen");

        // the game would not let this account play online: the button is there, greyed out, and opens nothing
        platform.opened.clear();
        platform.realmsBlocked = "Tryb wieloosobowy jest wyłączony.";
        screen = open();
        click(screen, "servers.realms");
        assertTrue(platform.opened.isEmpty(), platform.opened.toString());
        platform.realmsBlocked = null;

        // a game version without Realms from our menus has no button
        platform.missing.add(Platform.Feature.REALMS);
        screen = open();
        assertNull(screen.state.probe.get("servers.realms"));
        platform.missing.clear();
    }

    @Test
    void theMainMenuOpensOursOnlyWhenSwitchedOnAndSupported() {
        assertTrue(Hammer.serversScreen());
        Hammer.config().serversScreen = false;
        assertFalse(Hammer.serversScreen(), "switched off in the settings");
        Hammer.config().serversScreen = true;
        platform.missing.add(Platform.Feature.SERVERS_SCREEN);
        assertFalse(Hammer.serversScreen(), "a game version without it keeps the game's screen");
        platform.missing.clear();
        platform.servers = null;
        assertFalse(Hammer.serversScreen());
    }

    // ───────────── favourites, order, memory ─────────────

    @Test
    void aStarIsOursAloneAndTheTabsShowTheirOwnServers() {
        FakeServers book = platform.servers;
        ServersScreen screen = open();
        List<String> before = book.saved.stream().map(ServerEntry::address).toList();
        click(screen, "servers.card.s1.star");
        assertTrue(ServerMemory.starred("192.168.1.20:25565"), "the star is remembered by the address");
        assertTrue(ServerMemory.starred(" 192.168.1.20:25565 "), "however it is typed");
        assertEquals(-1, screen.selected(), "a click on the star does not pick the row");
        assertTrue(book.calls.stream().noneMatch(c -> c.startsWith("edit") || c.startsWith("move") || c.startsWith("add")), "the game's list is not touched: " + book.calls);
        assertEquals(before, book.saved.stream().map(ServerEntry::address).toList());
        click(screen, "servers.card.s4.star");

        click(screen, "servers.tab.1");
        assertEquals(1, screen.tab());
        screen.state.probe.clear(); // what the next frame draws
        frame(screen, 0, 0);
        assertNotNull(screen.state.probe.get("servers.card.s1"));
        assertNotNull(screen.state.probe.get("servers.card.s4"));
        assertNull(screen.state.probe.get("servers.card.s0"), "only the starred ones");
        assertNull(screen.state.probe.get("servers.card.lan0"));
        // a row of this tab still means the same server of the game's list
        click(screen, "servers.card.s4");
        assertEquals(4, screen.selected());
        key(screen, Input.KEY_ENTER);
        assertEquals("join:4", book.calls.get(book.calls.size() - 1));

        click(screen, "servers.tab.2");
        screen.state.probe.clear();
        frame(screen, 0, 0);
        assertNotNull(screen.state.probe.get("servers.card.lan0"), "the games in the local network");
        assertNull(screen.state.probe.get("servers.card.s1"));
        click(screen, "servers.tab.0");
        click(screen, "servers.card.s1.star");
        assertFalse(ServerMemory.starred("192.168.1.20:25565"), "a second click takes the star off");

        // the file on this computer keeps it for the next start
        ServerMemory.load(platform.configDir());
        assertTrue(ServerMemory.starred("minigry.example.org"));
        assertFalse(ServerMemory.starred("192.168.1.20:25565"));
    }

    @Test
    void theOrderIsOnlyAView() {
        FakeServers book = platform.servers;
        List<ServersScreen.Row> rows = ServersScreen.rows(book.saved, book.lan, "", false);
        List<String> names = new ArrayList<>();
        for (ServersScreen.Row r : ServersScreen.view(rows, 0, 0)) names.add(r.entry().name());
        assertEquals(List.of("Kraina Młotów", "Survival z kumplami", "Podniebne Wyspy", "Stary serwer klasy", "Minigry 24/7", "Budowniczy 東京", "Świat Bartka"), names, "as in the game");
        names.clear();
        for (ServersScreen.Row r : ServersScreen.view(rows, 0, 1)) names.add(r.entry().name());
        assertEquals(List.of("Kraina Młotów", "Podniebne Wyspy", "Minigry 24/7", "Survival z kumplami"), names.subList(0, 4), "most players first");
        assertEquals("Świat Bartka", names.get(names.size() - 1), "games in the local network stay last");
        names.clear();
        for (ServersScreen.Row r : ServersScreen.view(rows, 0, 2)) names.add(r.entry().name());
        assertEquals(List.of("Survival z kumplami", "Kraina Młotów", "Minigry 24/7"), names.subList(0, 3), "lowest ping first; one that did not answer never leads");
        names.clear();
        for (ServersScreen.Row r : ServersScreen.view(rows, 0, 3)) names.add(r.entry().name());
        assertEquals(List.of("Budowniczy 東京", "Kraina Młotów", "Minigry 24/7", "Podniebne Wyspy", "Stary serwer klasy", "Survival z kumplami", "Świat Bartka"), names, "by name");
        for (ServersScreen.Row r : ServersScreen.view(rows, 0, 1)) if (!r.lan()) assertSame(book.saved.get(r.index()), r.entry(), "a row keeps its place in the game's list");

        // on the screen: sorted by players, the arrows walk the rows as shown and Enter joins the right server
        Hammer.config().serversSort = 1;
        ServersScreen screen = open();
        key(screen, Input.KEY_DOWN);
        key(screen, Input.KEY_DOWN);
        assertEquals(2, screen.selected(), "the second row is „Podniebne Wyspy”, the third of the game's list");
        key(screen, Input.KEY_ENTER);
        assertEquals("join:2", book.calls.get(book.calls.size() - 1));
        assertTrue(book.calls.stream().noneMatch(c -> c.startsWith("move")), "the game's own order is never changed by sorting");
    }

    @Test
    void joiningIsRememberedOnThisComputerAndTheAddressCanBeCopied() {
        ServersScreen screen = open();
        assertEquals(0, ServerMemory.played("mc.krainamlotow.pl"));
        long before = System.currentTimeMillis();
        click(screen, "servers.card.s0");
        click(screen, "servers.copy");
        assertEquals("mc.krainamlotow.pl", platform.copied);
        click(screen, "servers.join");
        assertTrue(ServerMemory.played("mc.krainamlotow.pl") >= before, "„Grałeś … temu” comes from a file of our own");
        assertEquals(0, ServerMemory.played("minigry.example.org"));
        ServerMemory.load(platform.configDir());
        assertTrue(ServerMemory.played("MC.KrainaMlotow.pl") >= before);

        // streamer mode: nothing to copy an address with
        pl.hammershop.client.module.Modules.streamer.setEnabled(true);
        ServersScreen hidden = open();
        hidden.select(0, false);
        hidden.state.probe.clear();
        frame(hidden, 0, 0);
        assertNotNull(hidden.state.probe.get("servers.join"));
        assertNull(hidden.state.probe.get("servers.copy"));
    }

    @Test
    void aDescriptionInOurTypefaceUnlessItIsDrawnWithSpaces() {
        assertTrue(ServersScreen.ownTypeface(ServerText.fromLegacy("§6§lKRAINA MŁOTÓW §7» §fSurvival")));
        assertFalse(ServersScreen.ownTypeface(ServerText.fromLegacy("§a▇▇▇ §fHUB §a▇▇▇")), "blocks to draw with keep the game's font");
        assertFalse(ServersScreen.ownTypeface(ServerText.fromLegacy("      §eWITAJ      ")), "so do words centred with spaces");
        assertFalse(ServersScreen.ownTypeface(ServerText.fromLegacy("§kxxxx")), "and the scrambled style");
        assertFalse(ServersScreen.ownTypeface(ServerText.fromLegacy("東京サーバー")), "and letters our typeface does not have");
        assertEquals("K", ServersScreen.initial("» Kraina Młotów «"));
        assertEquals("Ś", ServersScreen.initial("świat"));
        assertEquals("2", ServersScreen.initial("[2b2t]"));
        assertNull(ServersScreen.initial("東京"), "no letter of ours – the plain server sign instead");
    }

    // ───────────── pictures ─────────────

    @Test
    void pictures() throws Exception {
        for (String lang : new String[] {"pl_pl", "en_us"}) {
            Lang.load(lang);
            String tag = lang.substring(0, 2);
            ServersScreen screen = open();
            click(screen, "servers.card.s0");
            float[] p = at(screen, "servers.card.s2");
            shot("E-servers-01-" + tag + "-1366", screen, W, H, false);

            ServersScreen small = new ServersScreen(new MainMenuScreen());
            small.select(1, false);
            shot("E-servers-02-" + tag + "-854", small, 854, 480, false);

            Hammer.config().serversCompact = true;
            ServersScreen compact = new ServersScreen(new MainMenuScreen());
            compact.select(2, false);
            shot("E-servers-03-" + tag + "-compact", compact, W, H, false);
            Hammer.config().serversCompact = false;

            platform.servers = new FakeServers();
            shot("E-servers-04-" + tag + "-empty", new ServersScreen(new MainMenuScreen()), W, H, false);
            platform.servers = new FakeServers().sample();
        }
        Lang.load("pl_pl");
        // favourites, sorted by players, a server joined before
        ServerMemory.toggleStar("mc.krainamlotow.pl");
        ServerMemory.toggleStar("minigry.example.org");
        ServerMemory.toggleStar("192.168.1.20:25565");
        ServerMemory.joined("minigry.example.org", System.currentTimeMillis() - 3 * 3_600_000L);
        ServerMemory.joined("192.168.1.20:25565", System.currentTimeMillis() - 26 * 3_600_000L);
        Hammer.config().serversSort = 1;
        ServersScreen stars = open();
        click(stars, "servers.tab.1");
        click(stars, "servers.card.s4");
        shot("S-servers-13-pl-favourites", stars, W, H, false);
        shot("S-servers-14-pl-favourites-1920", stars, 1920, 1080, false);
        Hammer.config().serversSort = 0;
        // the moment of opening: the rows are still coming in
        ServersScreen coming = new ServersScreen(new MainMenuScreen());
        coming.select(0, false);
        Java2DGfx g = new Java2DGfx(W, H, 2);
        coming.state.opened = System.nanoTime() - 150_000_000L;
        assertTrue(Hammer.renderScreen(coming, g, 0, 0));
        g.save(new File(out, "S-servers-15-pl-coming-in.png"));
        // before any icon has arrived: the tiles with initials
        platform.servers = new FakeServers().sampleNoIcons();
        ServersScreen plain = new ServersScreen(new MainMenuScreen());
        plain.select(0, false);
        shot("S-servers-16-pl-no-icons", plain, W, H, false);
        platform.servers = new FakeServers().sample();
        Lang.load("pl_pl");
        // from a world (the pause menu → Wiele graczy does not exist in the game, but a mod may open it): dimmed world behind
        platform.inWorld = true;
        ServersScreen inWorld = new ServersScreen();
        inWorld.select(0, false);
        shot("E-servers-12-pl-world", inWorld, W, H, true);
        assertEquals(0, Hammer.problemCount(), "nothing failed while drawing");
    }

    /** Draws a screen a few frames (so animations settle) and saves the last one. */
    private static Java2DGfx shot(String name, pl.hammershop.client.ui.UiScreen screen, int w, int h, boolean world) throws Exception {
        Java2DGfx g = null;
        screen.state.opened = System.nanoTime() - 4_000_000_000L;
        for (int frame = 0; frame < 3; frame++) {
            g = new Java2DGfx(w, h, 2);
            if (world) PreviewTest.fakeWorld(g);
            assertTrue(Hammer.renderScreen(screen, g, 0, 0), name + " did not draw");
            Thread.sleep(40);
        }
        g.save(new File(out, name + ".png"));
        return g;
    }
}
