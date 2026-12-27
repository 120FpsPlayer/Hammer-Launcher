package pl.hammershop.client.core;

import com.google.gson.JsonObject;
import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import pl.hammershop.client.Hammer;
import pl.hammershop.client.preview.FakePlatform;

import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;
import java.util.function.BooleanSupplier;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** The chat with friends in the game: what the website says and what is made of it, over real HTTP with a small website of the test's own. */
public class ChatsTest {
    static final String ME = "0".repeat(32), ALA = "a".repeat(32), BARTEK = "b".repeat(32), CELINA = "c".repeat(32);
    static final String DM = "d_" + "1".repeat(16), GROUP = "g_" + "2".repeat(16);
    static final String PEOPLE = "\"people\":{\"" + ME + "\":\"HammerGracz\",\"" + ALA + "\":\"Ala_Buduje\",\"" + BARTEK + "\":\"Bartek2010\",\"" + CELINA + "\":\"CelinaPL\",\"x\":\"zły\"}";
    private FakePlatform platform;
    private HttpServer site;

    @BeforeEach
    void fresh() throws Exception {
        platform = new FakePlatform(Files.createTempDirectory("hammer-chat"));
        Hammer.init(platform);
        Chats.clear();
        Chats.show("");
    }

    @AfterEach
    void tidy() throws Exception {
        Hammer.config().friends = false;
        Hammer.config().launcherFriends = false;
        Hammer.config().friendsDecided = false;
        Chats.tick();
        Chats.clear();
        if (site != null) site.stop(0);
    }

    static String said(long id, String by, long at, String text) {
        JsonObject o = new JsonObject();
        o.addProperty("id", id);
        o.addProperty("by", by);
        o.addProperty("at", at);
        o.addProperty("text", text);
        return o.toString();
    }

    static String dm(int unread, String last, String more) {
        return "{\"id\":\"" + DM + "\",\"kind\":\"dm\",\"members\":[\"" + ME + "\",\"" + ALA + "\"],\"unread\":" + unread + ",\"can\":true,\"last\":" + last + more + "}";
    }

    static String answer(long rev, String rooms, String more) {
        return "{\"rev\":" + rev + ",\"ids\":[\"" + DM + "\",\"" + GROUP + "\"],\"rooms\":[" + rooms + "]," + PEOPLE + more + "}";
    }

    /** For the pictures of the window (preview.ChatScreenTest): a talk in a group and one with a friend. */
    public static void sample() {
        Chats.clear();
        long now = System.currentTimeMillis(), min = 60_000L;
        String create = "{\"id\":1,\"by\":\"" + ME + "\",\"at\":" + (now - 1500 * min) + ",\"text\":\"\",\"sys\":{\"kind\":\"create\",\"name\":\"Ekipa z survivala\"}}";
        String join = "{\"id\":8,\"by\":\"" + BARTEK + "\",\"at\":" + (now - 6 * min) + ",\"text\":\"\",\"join\":{\"server\":\"mc.example.com\",\"version\":\"1.21.8\",\"loader\":\"fabric\",\"name\":\"\"}}";
        String group = "{\"id\":\"" + GROUP + "\",\"kind\":\"group\",\"name\":\"Ekipa z survivala\",\"icon\":\"fire\",\"owner\":\"" + ME + "\",\"members\":[\"" + ME + "\",\"" + ALA + "\",\"" + BARTEK + "\"],\"unread\":2,\"can\":true,\"last\":"
                + said(9, BARTEK, now - 5 * min, "wbijajcie, czekam na was przy spawnie") + "}";
        Chats.test(ME, answer(20, group + "," + dm(1, said(12, ALA, now - 2 * min, "masz jeszcze te diamenty? 😂"), ""), ",\"typing\":[{\"room\":\"" + GROUP + "\",\"mc\":\"" + ALA + "\"}]"), true);
        Chats.Room r = Chats.room(GROUP);
        r.loaded = true;
        Chats.test(ME, answer(21, group.substring(0, group.length() - 1) + ",\"messages\":[" + String.join(",", create, said(2, ALA, now - 1490 * min, "hej wszystkim!"), said(3, BARTEK, now - 1489 * min, "no siema 😄"),
                said(4, BARTEK, now - 1488 * min, "kto dziś buduje?"), said(5, ME, now - 62 * min, "ja mogę po 18, mam nowy projekt zamku – z wieżami, fosą i mostem zwodzonym, więc przyda się dużo kamienia"),
                said(6, ALA, now - 60 * min, "pokażesz?"), join, said(9, BARTEK, now - 5 * min, "wbijajcie, czekam na was przy spawnie")) + "]}", ",\"typing\":[{\"room\":\"" + GROUP + "\",\"mc\":\"" + ALA + "\"}]"), false);
        Chats.room(DM).loaded = true;
    }

    public static void friends() {
        Friends.set("{\"friends\":[{\"mc\":\"" + ALA + "\",\"name\":\"Ala_Buduje\",\"status\":\"playing\",\"server\":\"mc.example.com\"},{\"mc\":\"" + BARTEK + "\",\"name\":\"Bartek2010\",\"status\":\"online\"},{\"mc\":\"" + CELINA + "\",\"name\":\"CelinaPL\",\"status\":\"offline\",\"seen\":" + (System.currentTimeMillis() - 7_200_000L) + "}]}");
    }

    private static long next = 100;

    /** Ala writes this now. */
    public static void ping(String text) {
        next++;
        String m = said(next, ALA, System.currentTimeMillis(), text);
        Chats.test(ME, answer(next, dm(1, m, ",\"messages\":[" + m + "]"), ""), false);
    }

    public static void off() {
        Chats.test(ME, "{\"rev\":1,\"off\":true}", false);
    }

    public static void clear() {
        Chats.clear();
        Friends.set("{\"friends\":[]}");
    }

    @Test
    void theFirstAnswerTellsAboutNothingTheNextOneDoes() {
        Chats.test(ME, answer(10, dm(3, said(9, ALA, 1000, "z wczoraj"), ""), ""), true);
        assertEquals(Chats.Status.ON, Chats.status());
        assertEquals(3, Chats.unread());
        assertNull(Chats.note());
        assertEquals("Ala_Buduje", Chats.room(DM).title());
        Chats.test(ME, answer(12, dm(5, said(12, ALA, 3000, "gramy?"), ",\"messages\":[" + said(11, ALA, 2000, "hej") + "," + said(12, ALA, 3000, "gramy?") + "]"), ""), false);
        assertEquals("gramy?", Chats.note().text());
        assertEquals("Ala_Buduje", Chats.note().from());
        // read in the launcher meanwhile: the card goes
        Chats.test(ME, answer(13, dm(0, said(12, ALA, 3000, "gramy?"), ""), ""), false);
        assertNull(Chats.note());
        // one's own from the launcher, a muted talk, an old message that changed: nothing to tell
        Chats.test(ME, answer(14, dm(0, said(14, ME, 1, "x"), ",\"messages\":[" + said(14, ME, 1, "x") + "]"), ""), false);
        Chats.test(ME, answer(15, dm(1, said(15, ALA, 1, "x"), ",\"muted\":true,\"messages\":[" + said(15, ALA, 1, "x") + "]"), ""), false);
        assertEquals(0, Chats.unread(), "a muted talk is not counted");
        Chats.test(ME, answer(16, dm(1, said(15, ALA, 1, "x"), ",\"messages\":[" + said(11, ALA, 1, "zmieniona") + "]"), ""), false);
        assertNull(Chats.note());
        // gone from the list
        Chats.test(ME, "{\"rev\":17,\"ids\":[],\"rooms\":[]}", false);
        assertTrue(Chats.rooms().isEmpty());
    }

    @Test
    void nothingTheWebsiteSaysIsTrustedBlindly() {
        Chats.test(ME, answer(5, dm(1, "{\"id\":4,\"by\":\"zły\",\"at\":\"x\",\"text\":\"\u00a7cczerwony \\u202e\",\"join\":{\"server\":\"localhost\"}}", ",\"icon\":\"../x\",\"members\":[\"" + ME + "\",7,\"zły\"]") + ",{\"id\":\"../../x\"},7", ",\"blocks\":[7],\"typing\":[7]"), true);
        assertEquals(1, Chats.rooms().size());
        Chats.Message m = Chats.room(DM).last;
        assertEquals("", m.by());
        assertTrue(m.text().startsWith("czerwony"));
        assertNull(m.join(), "not a server on the internet");
        assertEquals("users", Chats.iconOf(Chats.room(DM)));
    }

    @Test
    void emojiBecomeLettersThisFontHas() {
        assertEquals("hej xD", ChatText.readable("hej 😂😂😂"));
        assertEquals("<3 Ala", ChatText.readable("❤️Ala"));
        assertEquals("+1", ChatText.readable("👍🏽"));
        assertEquals("(emoji)", ChatText.readable("🦄"));
        assertEquals("ok, idę", ChatText.readable("ok, idę 🦄"));
        assertEquals("zażółć gęślą jaźń", ChatText.readable("zażółć gęślą jaźń"));
        assertEquals("Skoda a n", ChatText.readable("Škoda ā ň"));
        assertEquals("a\nb xD", ChatText.readable("a\nb😂"));
        assertEquals("", ChatText.readable(""));
    }

    @Test
    void friendsSwitchedOnInTheLauncherAreOnHereUntilThePlayerDecides() {
        Config c = new Config();
        assertFalse(c.friendsOn());
        c.launcherFriends = true;
        assertTrue(c.friendsOn());
        c.friendsDecided = true; // switched off here
        assertFalse(c.friendsOn());
        c.friends = true;
        c.launcherFriends = false;
        assertTrue(c.friendsOn());
    }

    /** A website that answers the questions for news one by one, and waits when it has none – as the real one. */
    private final LinkedBlockingQueue<String> news = new LinkedBlockingQueue<>();
    private final List<String> asked = new CopyOnWriteArrayList<>();

    private void reply(HttpExchange x, int status, String body) throws java.io.IOException {
        byte[] b = body.getBytes(StandardCharsets.UTF_8);
        x.getResponseHeaders().add("Content-Type", "application/json");
        x.sendResponseHeaders(status, b.length);
        x.getResponseBody().write(b);
        x.close();
    }

    private void until(String what, BooleanSupplier is) throws Exception {
        for (int i = 0; i < 400; i++) {
            Chats.tick();
            if (is.getAsBoolean()) return;
            Thread.sleep(10);
        }
        throw new AssertionError(what + " – asked: " + asked);
    }

    @Test
    void aMessageIsHereAtOnceAndAnAnswerGoesBack() throws Exception {
        site = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
        site.setExecutor(java.util.concurrent.Executors.newCachedThreadPool(r -> {
            Thread t = new Thread(r);
            t.setDaemon(true);
            return t;
        }));
        boolean[] expired = {true};
        site.createContext("/", x -> {
            String path = x.getRequestURI().toString();
            String body = new String(x.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
            asked.add(x.getRequestMethod() + " " + path + " " + body);
            if (path.equals("/session")) reply(x, 200, "{\"session\":\"HL1.a.b" + asked.size() + "\",\"mc\":\"" + ME + "\",\"until\":" + (System.currentTimeMillis() + 7 * 86_400_000L) + "}");
            else if (path.startsWith("/friends")) reply(x, 200, "{\"friends\":[]}");
            else if (expired[0]) {
                expired[0] = false; // the session ran out once: signed in again, asked again
                reply(x, 401, "{\"error\":\"Sesja wygasła\"}");
            } else if (path.startsWith("/chat/room")) reply(x, 200, "{\"id\":\"" + DM + "\",\"messages\":[" + said(9, ALA, 1000, "hej") + "],\"more\":false}");
            else if (x.getRequestMethod().equals("POST")) {
                JsonObject o = Json.parse(body).getAsJsonObject();
                if (o.has("text") && o.get("text").getAsString().equals("za szybko")) reply(x, 429, "{\"error\":\"Zwolnij trochę\"}");
                else if (o.has("text")) reply(x, 200, "{\"message\":{\"id\":30,\"by\":\"" + ME + "\",\"at\":2000,\"text\":\"" + o.get("text").getAsString() + "\",\"nonce\":\"" + o.get("nonce").getAsString() + "\"},\"room\":" + dm(0, said(30, ME, 2000, "x"), "") + "}");
                else reply(x, 200, "{\"ok\":true}");
            } else {
                String next = null;
                try {
                    next = news.poll(3, TimeUnit.SECONDS);
                } catch (InterruptedException e) {
                    // the test is over
                }
                reply(x, 200, next == null ? "{\"rev\":20,\"typing\":[]}" : next);
            }
        });
        site.start();
        platform.token = "t".repeat(40);
        Config c = Hammer.config();
        c.api = "http://127.0.0.1:" + site.getAddress().getPort();
        Chats.tick();
        assertEquals(Chats.Status.OFF, Chats.status(), "nothing is asked before friends are switched on");
        c.launcherFriends = true;
        news.add(answer(10, dm(1, said(9, ALA, 1000, "hej"), ""), ""));
        until("the list", () -> Chats.status() == Chats.Status.ON);
        assertEquals(ME, Chats.me());
        long at = System.currentTimeMillis();
        news.add(answer(11, dm(2, said(11, ALA, 1500, "gramy?"), ",\"messages\":[" + said(11, ALA, 1500, "gramy?") + "]"), ""));
        until("the message", () -> Chats.note() != null);
        assertTrue(System.currentTimeMillis() - at < 1500, "at once");
        // the window opens: loaded, read
        Chats.show(DM);
        until("what was said before", () -> Chats.room(DM).loaded);
        Chats.read(Chats.room(DM));
        assertEquals(0, Chats.unread());
        until("read there too", () -> asked.stream().anyMatch(a -> a.contains("\"read\"") && a.contains("\"upTo\":11")));
        // an answer: shown as on its way, then as the website's
        Chats.write(Chats.room(DM), "", " zaraz będę ", null);
        assertEquals(1, Chats.pending(DM).size());
        until("sent", () -> Chats.pending(DM).isEmpty());
        assertEquals("zaraz będę", Chats.room(DM).messages.get(Chats.room(DM).messages.size() - 1).text());
        // refused: it stays with the reason, to be sent again or dropped
        Chats.write(Chats.room(DM), "", "za szybko", null);
        until("refused", () -> !Chats.pending(DM).isEmpty() && !Chats.pending(DM).get(0).failed.isEmpty());
        assertEquals("Zwolnij trochę", Chats.pending(DM).get(0).failed);
        Chats.drop(Chats.pending(DM).get(0));
        // switched off for the account: everything goes, nothing is asked any more
        news.add("{\"rev\":40,\"off\":true}");
        until("off", () -> Chats.status() == Chats.Status.DISABLED);
        assertTrue(Chats.rooms().isEmpty());
        int n = asked.size();
        Thread.sleep(150);
        Chats.tick();
        assertEquals(n, asked.size());
        assertEquals(0, Hammer.problemCount());
    }
}
