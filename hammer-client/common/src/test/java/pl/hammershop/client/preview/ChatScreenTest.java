package pl.hammershop.client.preview;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import pl.hammershop.client.Hammer;
import pl.hammershop.client.core.Chats;
import pl.hammershop.client.core.ChatsTest;
import pl.hammershop.client.core.Lang;
import pl.hammershop.client.module.Modules;
import pl.hammershop.client.screens.ChatScreen;
import pl.hammershop.client.screens.MainMenuScreen;
import pl.hammershop.client.ui.Input;
import pl.hammershop.client.ui.Ui;
import pl.hammershop.client.ui.UiScreen;

import java.io.File;
import java.nio.file.Files;
import java.util.HashMap;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** „Czat” in the game: the window, writing in it, a new group, the card on the HUD – with pictures in build/preview. */
class ChatScreenTest {
    static FakePlatform platform;
    static File out;

    @BeforeAll
    static void init() throws Exception {
        platform = new FakePlatform(Files.createTempDirectory("hammer-chatui"));
        out = new File(System.getProperty("hammer.preview.dir", "build/preview"));
        out.mkdirs();
    }

    @BeforeEach
    void fresh() {
        Hammer.init(platform);
        platform.inWorld = true;
        platform.shown = null;
        platform.joined.clear();
        platform.token = "t".repeat(40);
        Hammer.config().api = "http://127.0.0.1:9"; // (nobody answers there)
        Hammer.config().launcherFriends = true;
        Hammer.input().reset();
        Lang.load("pl_pl");
        ChatsTest.friends();
        ChatsTest.sample();
    }

    @AfterEach
    void tidy() {
        Hammer.config().launcherFriends = false;
        ChatsTest.clear();
        Hammer.input().reset();
        Lang.load("pl_pl");
        assertEquals(0, Hammer.problemCount(), "nothing failed while drawing (see the log)");
    }

    private static Java2DGfx frame(UiScreen s, int w, int h, float x, float y) {
        Java2DGfx g = new Java2DGfx(w, h, 2);
        if (platform.inWorld) PreviewTest.fakeWorld(g);
        assertTrue(Hammer.renderScreen(s, g, x, y));
        return g;
    }

    private static Java2DGfx settle(UiScreen s, int w, int h) {
        s.state.opened = System.nanoTime() - 4_000_000_000L;
        s.state.probe = new HashMap<>();
        frame(s, w, h, 0, 0);
        frame(s, w, h, 0, 0);
        return frame(s, w, h, 0, 0);
    }

    private static ChatScreen open(int w, int h) {
        ChatScreen s = new ChatScreen();
        s.opened();
        settle(s, w, h);
        click(s, "chat.r.g_" + "2".repeat(16), w, h);
        settle(s, w, h);
        return s;
    }

    private static void click(UiScreen s, String id, int w, int h) {
        float[] r = s.state.probe.get(id);
        assertNotNull(r, id + " is not on the screen: " + s.state.probe.keySet());
        float k = Ui.uiScale(new Java2DGfx(w, h, 2));
        float x = (r[0] + r[2] / 2f) * k, y = (r[1] + r[3] / 2f) * k;
        Hammer.input().mouseDown(0);
        frame(s, w, h, x, y);
        Hammer.input().mouseUp(0);
        frame(s, w, h, x, y);
    }

    private static boolean says(Java2DGfx g, String text) {
        return g.smooth.indexOf(text.replace(" ", "")) >= 0;
    }

    @Test
    void theWindowShowsTheGroupAndTheLineIsReadyToWrite() throws Exception {
        for (int[] size : new int[][] {{1366, 768}, {854, 480}, {1920, 1080}}) {
            ChatsTest.sample(); // („… pisze” stays for six seconds only: a busy machine needs longer for three sizes)
            ChatScreen s = open(size[0], size[1]);
            Java2DGfx g = settle(s, size[0], size[1]);
            g.save(new File(out, "90-czat-" + size[0] + ".png"));
            assertTrue(says(g, "Ekipa z survivala"), g.smooth.toString());
            assertTrue(says(g, "wbijajcie"), "the newest message is in view: " + g.smooth.toString());
            assertTrue(says(g, "Ala_Buduje pisze"), g.smooth.toString());
            s.closed();
        }
        assertEquals(1, Chats.unread(), "the open one is read, the other one still waits");
    }

    @Test
    void writingEnterSendsAndTheKeyboardStays() throws Exception {
        ChatScreen s = open(1366, 768);
        for (char c : "zaraz będę".toCharArray()) Hammer.input().typed(c);
        Java2DGfx g = frame(s, 1366, 768, 0, 0);
        assertTrue(says(g, "zaraz będę"));
        Hammer.input().key(Input.KEY_ENTER, 0);
        frame(s, 1366, 768, 0, 0);
        String room = Chats.rooms().stream().filter(r -> r.group).findFirst().orElseThrow().id;
        assertEquals("zaraz będę", Chats.pending(room).get(0).text);
        for (char c : "i jeszcze".toCharArray()) Hammer.input().typed(c);
        g = frame(s, 1366, 768, 0, 0);
        assertTrue(says(g, "i jeszcze"));
        // one Esc leaves although the line has the keyboard; what was typed waits
        Hammer.escape(s);
        assertEquals(null, platform.shown);
        ChatScreen again = open(1366, 768);
        assertTrue(says(settle(again, 1366, 768), "i jeszcze"));
        for (int i = 0; i < 9; i++) Hammer.input().key(Input.KEY_BACKSPACE, 0);
        frame(again, 1366, 768, 0, 0);
        // no answer from the website: the message says so and can be sent again
        for (int i = 0; i < 300 && Chats.pending(room).get(0).failed.isEmpty(); i++) {
            Thread.sleep(10);
            Chats.tick();
        }
        g = settle(again, 1366, 768);
        assertTrue(says(g, "Nie wysłano"), g.smooth.toString());
        g.save(new File(out, "91-czat-nie-wyslano.png"));
        click(again, "chat.drop." + Chats.pending(room).get(0).nonce, 1366, 768);
        assertTrue(Chats.pending(room).isEmpty());
    }

    @Test
    void anInvitationIsJoinedWithAClick() {
        ChatScreen s = open(1366, 768);
        click(s, "chat.join.8", 1366, 768);
        assertEquals(List.of("mc.example.com"), platform.joined);
    }

    @Test
    void aFriendWithoutATalkAndANewGroup() throws Exception {
        ChatScreen s = open(1366, 768);
        click(s, "chat.new", 1366, 768);
        for (char c : "Budowlańcy".toCharArray()) Hammer.input().typed(c);
        Java2DGfx g = settle(s, 1366, 768);
        g.save(new File(out, "92-czat-nowa-grupa.png"));
        assertTrue(says(g, "Budowlańcy") && says(g, "CelinaPL"), g.smooth.toString());
        assertFalse(s.escape(), "Esc goes back to the talk first");
        ChatScreen to = new ChatScreen("c".repeat(32));
        to.opened();
        g = settle(to, 1366, 768);
        assertTrue(says(g, "Początek rozmowy"), g.smooth.toString());
        g.save(new File(out, "93-czat-pierwsza-wiadomosc.png"));
    }

    @Test
    void theCardOnTheHudWaitsUntilThePlayerIsThereAndHidesWhatStreamersHide() throws Exception {
        String dm = "d_" + "1".repeat(16);
        ChatsTest.ping("jesteś już? 😄 mam te diamenty przy sobie, czekam koło portalu");
        var card = Modules.friendChat;
        int pings = platform.pings;
        card.tick();
        assertEquals(pings + 1, platform.pings);
        for (int i = 0; i < 20; i++) card.tick();
        Java2DGfx g = null;
        for (int i = 0; i < 3; i++) { // (its corner knows its size after the first one)
            g = new Java2DGfx(1366, 768, 2);
            PreviewTest.fakeWorld(g);
            Hammer.renderHud(g);
        }
        g.save(new File(out, "94-czat-powiadomienie.png"));
        assertTrue(says(g, "Ala_Buduje") && says(g, "diamenty") && says(g, "odpisz"), g.smooth.toString());
        Modules.streamer.setEnabled(true);
        g = new Java2DGfx(1366, 768, 2);
        Hammer.renderHud(g);
        assertFalse(says(g, "Ala_Buduje") || says(g, "diamenty"), g.smooth.toString());
        assertTrue(says(g, "Nowa wiadomość"));
        Modules.streamer.setEnabled(false);
        for (int i = 0; i < 200; i++) card.tick();
        assertEquals(null, Chats.note(), "its seconds are over");
        // the key opens the talk of the card
        ChatsTest.ping("halo?");
        ChatScreen s = new ChatScreen();
        s.opened();
        assertTrue(says(settle(s, 1366, 768), "halo?"));
        assertEquals(0, Chats.room(dm).unread);
        s.closed();
        // in the main menu, where there is no HUD
        platform.inWorld = false;
        try {
            ChatsTest.ping("wracaj!");
            card.tick();
            g = settle(new MainMenuScreen(), 1366, 768);
            g.save(new File(out, "95-czat-menu-glowne.png"));
            assertTrue(says(g, "wracaj!"), g.smooth.toString());
        } finally {
            platform.inWorld = true;
        }
    }

    @Test
    void switchedOffAndNotSwitchedOn() throws Exception {
        ChatsTest.off();
        Java2DGfx g = settle(new ChatScreen(), 1366, 768);
        assertTrue(says(g, "Czat jest wyłączony") && says(g, "Włącz czat"), g.smooth.toString());
        Hammer.config().launcherFriends = false;
        ChatScreen s = new ChatScreen();
        g = settle(s, 1366, 768);
        assertTrue(says(g, "Pisz ze znajomymi"), g.smooth.toString());
        g.save(new File(out, "96-czat-wlacz.png"));
        click(s, "chat.on", 1366, 768);
        assertTrue(Hammer.config().friendsOn());
        Hammer.config().friends = false;
        Hammer.config().friendsDecided = false;
        Lang.load("en_us");
        ChatsTest.sample();
        Hammer.config().launcherFriends = true;
        ChatScreen en = open(1366, 768);
        assertTrue(says(settle(en, 1366, 768), "is typing"));
        en.closed();
    }
}
