package pl.hammershop.client.preview;

import com.google.gson.JsonObject;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import pl.hammershop.client.Hammer;
import pl.hammershop.client.core.Config;
import pl.hammershop.client.core.HudCodes;
import pl.hammershop.client.core.Json;
import pl.hammershop.client.module.HudModule;
import pl.hammershop.client.module.HudShare;
import pl.hammershop.client.module.Module;
import pl.hammershop.client.module.Modules;
import pl.hammershop.client.module.Setting;
import pl.hammershop.client.screens.HudEditorScreen;
import pl.hammershop.client.ui.Input;
import pl.hammershop.client.ui.Ui;

import java.io.File;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.HashMap;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * „Układ HUD na kod”: a friend gets the very same screen – and only the look of it; it is tried on first, the own layout is
 * never lost; the window „Kod” of the HUD editor, clicked like a player does, with pictures in build/preview.
 */
class HudShareTest {
    static FakePlatform platform;
    static File out;
    static Path dir;

    @BeforeAll
    static void init() throws Exception {
        dir = Files.createTempDirectory("hammer-share");
        platform = new FakePlatform(dir);
        Hammer.init(platform);
        out = new File(System.getProperty("hammer.preview.dir", "build/preview"));
    }

    @AfterEach
    void clean() {
        Config c = Hammer.config();
        c.plusActive = false;
        HudShare.cancel();
        for (Module m : Modules.ALL) {
            m.data().enabled = null;
            m.data().x = m.data().y = -1;
            m.data().values.clear();
        }
        Setting.touched();
        c.active().hudMine = null;
        c.active().hudFromCode = false;
        c.active().hudCode = c.active().hudMark = "";
        HudShare.apply(new HudShare.Layout(), 0);
        HudEditorScreen.resetPanel();
        HudCodes.set(null);
        Hammer.input().reset();
        for (HudModule m : Modules.HUD) m.still();
        assertEquals(0, Hammer.problemCount(), "the HUD editor failed while drawing (see the log)");
    }

    static HudModule hud(String id) {
        return (HudModule) Modules.byId(id);
    }

    @SuppressWarnings("unchecked")
    static <S extends Setting<?>> S setting(String module, String id) {
        for (Setting<?> s : Modules.byId(module).settings) if (s.id.equals(id)) return (S) s;
        throw new AssertionError(module + "." + id);
    }

    /** A streamer's screen: things on and off, moved, resized, in colours of their own. */
    static void streamersScreen() {
        hud("coords").setEnabled(false);
        hud("compass").setEnabled(true);
        hud("compass").data().x = 0.5f;
        hud("compass").data().y = 0.02f;
        hud("fps").data().x = 0.98f;
        hud("fps").data().y = 0.5f;
        hud("keystrokes").data().x = 0.03f;
        hud("keystrokes").data().y = 0.9f;
        hud("keystrokes").scale.set(1.35f);
        HudShareTest.<Setting.Color>setting("keystrokes", "pressed_color").set(0xFF5CA8FF);
        HudShareTest.<Setting.Color>setting("fps", "text_color").setChroma(true);
        HudShareTest.<Setting.Choice>setting("fps", "format").set(2);
        HudShareTest.<Setting.Bool>setting("cps", "right_button").set(false);
        Config c = Hammer.config();
        c.glass = "color";
        c.glassColor = 0x2060FF;
        c.accent = "blue";
        c.setHudScale(1.2f);
    }

    // ───────────── what goes along ─────────────

    @Test
    void theFriendGetsTheSameScreen() {
        streamersScreen();
        HudShare.Layout made = HudShare.capture(540, false);
        String sent = HudShare.json(made).toString();
        // the friend: another look, things of their own
        clean();
        hud("ping").setEnabled(false);
        hud("ping").scale.set(2f);
        HudShareTest.<Setting.Color>setting("clock", "text_color").set(0xFFFF0000);
        HudShare.Layout got = HudShare.read(Json.parse(sent));
        assertNotNull(got);
        HudShare.apply(got, 540);
        assertEquals(sent, HudShare.json(HudShare.capture(540, false)).toString(), "word for word the same screen");
        assertTrue(hud("ping").enabled(), "what was off is on again, as there");
        assertEquals(1f, hud("ping").scale.value());
        assertFalse(HudShareTest.<Setting.Color>setting("clock", "text_color").changed(), "and what was set here only is as there");
        assertEquals(0x2060FF, Hammer.config().glassColor);
        assertTrue(HudShareTest.<Setting.Color>setting("fps", "text_color").chroma());
    }

    @Test
    void onlyTheLookGoesAlong() {
        Setting.Text alias = setting("streamer", "streamer_alias");
        alias.set("Ola z Krakowa");
        hud("streamer").setEnabled(true);
        hud("autowalk").setEnabled(true);
        hud("todo").setEnabled(false);
        HudShareTest.<Setting.Slider>setting("lowhealth", "hearts").set(7f);
        HudShareTest.<Setting.Slider>setting("lyrics", "lyrics_offset").set(1.5f);
        HudShareTest.<Setting.Color>setting("timer", "text_color").set(0xFF00FF00);
        Hammer.config().active().servers.add("mc.example.com");
        String sent = HudShare.json(HudShare.capture(540, false)).toString();
        assertFalse(sent.contains("Ola") || sent.contains("alias") || sent.contains("example") || sent.contains("hearts") || sent.contains("lyrics_offset"), sent);
        JsonObject m = Json.parse(sent).getAsJsonObject().getAsJsonObject("m");
        for (HudModule h : Modules.HUD) {
            assertNotNull(m.get(h.id), h.id);
            assertEquals(!HudShare.OWN.contains(h.id), m.getAsJsonObject(h.id).has("on"), h.id + ": a switch that does something for its player stays theirs");
        }
        assertTrue(m.getAsJsonObject("timer").getAsJsonObject("s").has("text_color"), "its colour is a look");
        // what the game does for a player is none of a code's business: every module of „Rozgrywka” and every warning is on the list
        for (HudModule h : Modules.HUD) if (h.category == Module.Category.GAMEPLAY) assertTrue(HudShare.OWN.contains(h.id), h.id);
        for (String id : HudShare.OWN) assertNotNull(Modules.byId(id), id);

        clean();
        HudShareTest.<Setting.Slider>setting("lowhealth", "hearts").set(3f);
        ((Setting.Text) setting("streamer", "streamer_alias")).set("Kuba");
        HudShare.apply(HudShare.read(Json.parse(sent)), 540);
        assertFalse(hud("streamer").enabled() || hud("autowalk").enabled());
        assertTrue(hud("todo").enabled());
        assertEquals(3f, HudShareTest.<Setting.Slider>setting("lowhealth", "hearts").value());
        assertEquals("Kuba", setting("streamer", "streamer_alias").get());
        Hammer.config().active().servers.clear();
    }

    @Test
    void onAnotherScreenItCoversAsMuch() {
        // glass: 1080p with GUI scale 2 → GUI scale 3, and a laptop's 720 pixels with GUI scale 2
        assertEquals(360 / 540f, share(540, 360), 0.03f);
        assertEquals(1.0f, share(540, 540), 0.001f);
        // (small screens draw the glass finer already)
        assertEquals(1.0f, share(300, 260), 0.001f);
        assertEquals(1.5f, share(270, 700), 0.001f, "never bigger than the slider goes");
    }

    private static float share(int there, float here) {
        HudShare.Layout l = new HudShare.Layout();
        l.h = there;
        HudShare.apply(l, here);
        return Hammer.config().hudScaleInUse();
    }

    @Test
    void nothingOfAnAnswerIsTrusted() {
        assertNull(HudShare.read(Json.parse("{}")));
        assertNull(HudShare.read(Json.parse("[]")));
        assertNull(HudShare.read(Json.parse("{\"v\":2}")));
        HudShare.Layout l = new HudShare.Layout();
        l.accent = "zebra";
        l.glass = "brick";
        l.blur = 4000;
        l.scale = 99;
        HudShare.Entry e = new HudShare.Entry();
        e.on = true;
        e.x = 7;
        e.y = 0.5f;
        e.s.put("format", "no_such");
        e.s.put("scale", 50.0);
        e.s.put("text_color", "red");
        e.s.put("background", 1.0);
        e.s.put("unknown", true);
        l.m.put("fps", e);
        l.m.put("no_such_module", e);
        HudShare.apply(l, 540);
        Config c = Hammer.config();
        assertEquals("orange", c.accent);
        assertEquals("light", c.glass);
        assertEquals(100, c.glassBlur);
        assertEquals(1.5f, c.hudScaleInUse());
        HudModule fps = hud("fps");
        assertEquals(1f, fps.data().x);
        assertEquals(2.5f, fps.scale.value());
        assertEquals(Map.of("scale", 2.5), fps.data().values, "only what fits");
        assertFalse(c.active().modules.containsKey("no_such_module"));
    }

    @Test
    void aHammerPlusStyleIsSaidAndWaits() {
        Hammer.config().plusActive = true;
        Hammer.config().hudStyle = "neon";
        HudShare.Layout l = HudShare.capture(540, false);
        assertEquals("neon", l.style);
        assertFalse(HudShare.wantsPlus(l));
        Hammer.config().plusActive = false;
        assertTrue(HudShare.wantsPlus(l));
        assertEquals("classic", HudShare.capture(540, false).style, "without Hammer+ one gives away what one sees");
        assertEquals("neon", HudShare.capture(540, true).style, "but keeps it for oneself");
    }

    // ───────────── trying on, taking, putting back ─────────────

    /** The file on the disk, read as the game does at the next start. */
    private static Config saved() {
        Hammer.config().save();
        return Config.load(dir);
    }

    @Test
    void theOwnLayoutIsNeverLost() {
        hud("clock").data().x = 0.4f;
        hud("clock").data().y = 0.4f;
        String own = HudShare.json(HudShare.capture(540, true)).toString();
        HudShare.Layout a = read(layoutOf(0.1f)), b = read(layoutOf(0.2f));

        HudShare.tryOn(a, "HUD-2222-3333", 540);
        assertTrue(HudShare.trying());
        assertEquals(0.1f, hud("clock").data().x, 0.001f);
        HudShare.cancel();
        assertEquals(own, HudShare.json(HudShare.capture(540, true)).toString());
        assertNull(HudShare.waiting());

        HudShare.tryOn(a, "HUD-2222-3333", 540);
        HudShare.use();
        assertTrue(HudShare.fromCode());
        assertEquals("HUD-2222-3333", HudShare.code());
        // from one code to the next: still the own one waits, not the first code's
        HudShare.tryOn(b, "HUD-4444-5555", 540);
        HudShare.use();
        assertEquals(0.4f, HudShare.waiting().m.get("clock").x, 0.001f);
        HudShare.swap();
        assertEquals(own, HudShare.json(HudShare.capture(540, true)).toString(), "back to my own");
        assertFalse(HudShare.fromCode());
        HudShare.swap();
        assertEquals(0.2f, hud("clock").data().x, 0.001f, "and the code's once more");

        // the player worked on it: now that is theirs, and the next code must not take it away
        hud("clock").data().x = 0.33f;
        HudShare.tryOn(a, "HUD-2222-3333", 540);
        HudShare.use();
        assertEquals(0.33f, HudShare.waiting().m.get("clock").x, 0.001f);

        // all of it is there after a restart
        Config again = saved();
        assertEquals(0.33f, again.active().hudMine.m.get("clock").x, 0.001f);
        assertTrue(again.active().hudFromCode);
    }

    @Test
    void untouchedAlsoAfterARestart() throws Exception {
        hud("clock").data().x = 0.4f;
        hud("clock").data().y = 0.4f;
        streamersScreen();
        HudShare.Layout a = read(HudShare.json(HudShare.capture(540, false)).toString());
        clean();
        hud("clock").data().x = 0.7f;
        hud("clock").data().y = 0.7f;
        HudShare.tryOn(a, "HUD-2222-3333", 540);
        HudShare.use();
        Hammer.config().save();
        Hammer.init(platform); // the game is started again: every number comes from the file
        HudShare.tryOn(read(layoutOf(0.2f)), "HUD-4444-5555", 540);
        HudShare.use();
        assertEquals(0.7f, HudShare.waiting().m.get("clock").x, 0.001f, "the own one still waits");
    }

    @Test
    void theGameFellWhileLookingAtACode() throws Exception {
        hud("clock").data().x = 0.4f;
        hud("clock").data().y = 0.4f;
        HudShare.tryOn(read(layoutOf(0.1f)), "HUD-2222-3333", 540);
        Hammer.config().save();
        Hammer.init(platform);
        assertFalse(HudShare.trying());
        assertEquals(0.4f, hud("clock").data().x, 0.001f, "nobody took it: the own layout is back");
    }

    private static String layoutOf(float x) {
        HudShare.Layout l = HudShare.capture(540, false);
        l.m.get("clock").x = x;
        l.m.get("clock").y = 0.5f;
        return HudShare.json(l).toString();
    }

    private static HudShare.Layout read(String text) {
        HudShare.Layout l = HudShare.read(Json.parse(text));
        assertNotNull(l);
        return l;
    }

    @Test
    void aCodeIsFoundInAMessage() {
        assertEquals("HUD-7K2M-9QXR", HudCodes.codeOf("HUD-7K2M-9QXR"));
        assertEquals("HUD-7K2M-9QXR", HudCodes.codeOf(" hud 7k2m 9qxr "));
        assertEquals("HUD-7K2M-9QXR", HudCodes.codeOf("siema, mój hud to HUD-7K2M-9QXR 🔥 wklej"));
        assertEquals("HUD-7K2M-9QXR", HudCodes.codeOf("HUD7K2M9QXR"));
        for (String no : new String[] {null, "", "HUD", "HUD-7K2M", "HUD-7K2M-9QX", "HUD-7K2M-9QXRR", "HP1.eyJ", "HUD-0O1I-LAEU"}) assertNull(HudCodes.codeOf(no), no);
    }

    // ───────────── the window „Kod” ─────────────

    private static Java2DGfx frame(HudEditorScreen editor, float x, float y) {
        Java2DGfx g = new Java2DGfx(1280, 720, 2);
        PreviewTest.fakeWorld(g);
        assertTrue(Hammer.renderScreen(editor, g, x, y));
        return g;
    }

    private static HudEditorScreen open() {
        Hammer.input().reset();
        HudEditorScreen editor = new HudEditorScreen();
        editor.state.probe = new HashMap<>();
        editor.state.opened = System.nanoTime() - 4_000_000_000L;
        for (int i = 0; i < 4; i++) frame(editor, 0, 0);
        return editor;
    }

    private static void click(HudEditorScreen editor, String id) {
        float[] r = editor.state.probe.get(id);
        assertNotNull(r, "there is no „" + id + "” on the screen");
        float s = Ui.uiScale(new Java2DGfx(1280, 720, 2)), x = (r[0] + r[2] / 2) * s, y = (r[1] + r[3] / 2) * s;
        frame(editor, x, y);
        Hammer.input().mouseDown(0);
        frame(editor, x, y);
        Hammer.input().mouseUp(0);
        frame(editor, x, y);
        frame(editor, 0, 0);
    }

    private static Java2DGfx settle(HudEditorScreen editor) throws Exception {
        for (int i = 0; i < 12; i++) {
            frame(editor, 0, 0);
            Thread.sleep(25);
        }
        return frame(editor, 0, 0);
    }

    @Test
    void aFriendsCodeIsLookedAtThenTaken() throws Exception {
        streamersScreen();
        HudShare.Layout theirs = read(HudShare.json(HudShare.capture(360, false)).toString());
        clean();
        HudEditorScreen editor = open();
        settle(editor).save(new File(out, "96-hud-code-0-bar.png"));
        click(editor, "code");
        settle(editor).save(new File(out, "96-hud-code-1-window.png"));

        // one's own: the code is in the clipboard, and stays on the screen until something is moved
        click(editor, "code.copy"); // (no website in this test: said in words)
        settle(editor).save(new File(out, "96-hud-code-2-offline.png"));
        HudCodes.set(new HudCodes.Answer(true, "HUD-7K2M-9QXR", null, null));
        platform.copied = null;
        frame(editor, 0, 0);
        assertEquals("HUD-7K2M-9QXR", platform.copied);
        settle(editor).save(new File(out, "96-hud-code-2-made.png"));
        assertNotNull(editor.state.probe.get("code.again"));
        editor.state.probe.remove("code.again");
        hud("clock").data().x = hud("clock").data().y = 0.4f;
        frame(editor, 0, 0);
        assertNull(editor.state.probe.get("code.again"), "moved something: that is another layout, and another code");
        hud("clock").data().x = hud("clock").data().y = -1;

        // a clipboard with something else in it
        platform.clip = "cześć";
        click(editor, "code.paste");
        settle(editor).save(new File(out, "96-hud-code-2-wrong.png"));
        assertFalse(HudShare.trying());

        // the friend's layout on this very screen; Esc: nothing happened
        HudCodes.set(new HudCodes.Answer(false, "HUD-7K2M-9QXR", theirs, null));
        frame(editor, 0, 0);
        assertTrue(HudShare.trying());
        assertFalse(hud("coords").enabled());
        settle(editor).save(new File(out, "96-hud-code-3-look.png"));
        assertFalse(editor.escape(), "Esc leaves the look, not the editor");
        assertFalse(HudShare.trying());
        assertTrue(hud("coords").enabled());

        // looked at again and taken
        click(editor, "code");
        HudCodes.set(new HudCodes.Answer(false, "HUD-7K2M-9QXR", theirs, null));
        frame(editor, 0, 0);
        settle(editor);
        click(editor, "try.yes");
        assertFalse(HudShare.trying());
        assertTrue(HudShare.fromCode());
        assertFalse(editor.canUndo(), "Ctrl+Z does not mix the two layouts");
        click(editor, "code");
        settle(editor).save(new File(out, "96-hud-code-4-back.png"));
        click(editor, "code.swap");
        assertTrue(hud("coords").enabled(), "back to my own");
        settle(editor);
        click(editor, "code");
        settle(editor).save(new File(out, "96-hud-code-5-forth.png"));
        editor.closed();
    }

    @Test
    void theEditorsKeysAreTheFieldsWhileOneTypes() throws Exception {
        HudEditorScreen editor = open();
        int grid = Hammer.config().hudGrid;
        click(editor, "code");
        click(editor, "code.field");
        for (char ch : "g7k2".toCharArray()) Hammer.input().typed(ch);
        Hammer.input().key(Input.KEY_G, 0);
        frame(editor, 0, 0);
        assertEquals(grid, Hammer.config().hudGrid, "G is a letter here");
        editor.closed();
        HudEditorScreen.resetPanel();
    }

    @Test
    void leftInTheMiddleOfALookNothingIsTaken() {
        HudEditorScreen editor = open();
        HudShare.tryOn(read(layoutOf(0.1f)), "HUD-2222-3333", 360);
        frame(editor, 0, 0);
        editor.closed();
        assertFalse(HudShare.trying());
        assertFalse(hud("clock").placed());
    }

    /** A settings file somebody has edited. */
    @Test
    void aBrokenKeptLayoutIsLeftOut() throws Exception {
        Path other = Files.createTempDirectory("hammer-share-broken");
        Files.writeString(other.resolve("hammerclient.json"), "{\"version\":3,\"profile\":\"a\",\"hudTrying\":true,\"hudBefore\":{\"m\":null},"
                + "\"profiles\":{\"a\":{\"modules\":{},\"hudMine\":{\"accent\":null},\"hudCode\":null},\"b\":{\"hudMine\":{\"m\":{\"fps\":null,\"cps\":{\"x\":0.5,\"y\":0.5,\"s\":null},\"ping\":{\"on\":true}}}}}}");
        Config c = Config.load(other);
        assertNull(c.hudBefore);
        assertNull(c.active().hudMine);
        assertEquals("", c.active().hudCode);
        assertEquals(java.util.Set.of("ping"), c.profiles.get("b").hudMine.m.keySet());
    }
}
