package pl.hammershop.client.core;

import com.google.gson.JsonObject;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import pl.hammershop.client.Hammer;
import pl.hammershop.client.preview.FakePlatform;

import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.attribute.FileTime;
import java.util.Arrays;

import javax.imageio.ImageIO;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertNotSame;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** „Co teraz gra”: what the launcher's file says, the song's clock, the cover's colours. All songs here are made up. */
class MusicTest {
    @TempDir
    Path dir;
    private FakePlatform platform;
    private long now = 1_800_000_000_000L;
    private long stamp = now;

    @BeforeEach
    void fresh() {
        platform = new FakePlatform(dir);
        Hammer.init(platform);
        Music.direct = true;
        Music.time = () -> now;
        Music.reset();
    }

    @AfterEach
    void tidy() {
        Music.reset();
        Music.direct = false;
        Music.time = System::currentTimeMillis;
    }

    /** The launcher writes its answer (and the game looks at it). */
    private void answer(String json) throws Exception {
        Path file = platform.configDir().resolve(Music.ANSWER);
        Files.createDirectories(file.getParent());
        Files.write(file, json.getBytes(StandardCharsets.UTF_8));
        Files.setLastModifiedTime(file, FileTime.fromMillis(stamp += 1000)); // two writes in one test are never of one time
        Music.look(platform.configDir());
    }

    private String song(String title, long position, boolean playing, String more) {
        return "{\"v\":1,\"status\":\"ok\",\"app\":\"Spotify\",\"title\":\"" + title + "\",\"artist\":\"Hammer Beats\",\"album\":\"\",\"durationMs\":200000,\"positionMs\":" + position + ",\"at\":" + now + ",\"playing\":" + playing + more + "}";
    }

    private JsonObject wish() throws Exception {
        return (JsonObject) Json.parse(new String(Files.readAllBytes(platform.configDir().resolve(Music.REQUEST)), StandardCharsets.UTF_8));
    }

    private void ticks(int n, boolean card, boolean words) {
        for (int i = 0; i < n; i++) Music.tick(platform, card, words);
    }

    @Test
    void asksTheLauncherOnlyWhenSomethingIsShown() throws Exception {
        ticks(300, false, false);
        assertFalse(Files.exists(platform.configDir().resolve(Music.REQUEST)), "both modules off: not even a file");
        ticks(1, true, false);
        assertTrue(wish().get("want").getAsBoolean());
        assertFalse(wish().get("lyrics").getAsBoolean(), "words are only looked for when they are shown");
        assertEquals(now, wish().get("at").getAsLong());
        ticks(1, true, true);
        assertTrue(wish().get("lyrics").getAsBoolean());
        Files.delete(platform.configDir().resolve(Music.REQUEST));
        ticks(120, true, true);
        assertTrue(wish().get("want").getAsBoolean(), "the wish is written again when its file went missing");
        answer(song("Neonowa noc", 1000, true, ""));
        assertEquals("Neonowa noc", Music.song().title);
        ticks(1, false, false);
        assertFalse(wish().get("want").getAsBoolean(), "switched off: the launcher stops listening");
        assertNull(Music.song());
        assertEquals(Music.Status.SILENT, Music.status());
    }

    @Test
    void readsTheSongAndItsWords() throws Exception {
        answer(song("Neonowa noc", 12000, true, ",\"cover\":\"\",\"lyrics\":{\"state\":\"synced\",\"lines\":[{\"t\":1000,\"text\":\"raz\"},{\"t\":5000,\"text\":\"\"},{\"t\":9000,\"text\":\"dwa\"}]}"));
        Music.Song s = Music.song();
        assertEquals("Neonowa noc", s.title);
        assertEquals("Hammer Beats", s.artist);
        assertEquals("Spotify", s.app);
        assertEquals(200000, s.durationMs);
        assertEquals(3, s.lines.size());
        assertEquals(-1, s.lineAt(500));
        assertEquals(0, s.lineAt(1000));
        assertEquals(1, s.lineAt(8999));
        assertEquals(2, s.lineAt(99000));
        assertTrue(Music.playing());
        assertEquals(12000, Music.position(), 1);
        now += 3000;
        assertEquals(15000, Music.position(), 1, "the clock runs on between two answers");
        answer(song("Neonowa noc", 15100, true, ",\"lyrics\":{\"state\":\"synced\",\"lines\":[{\"t\":1000,\"text\":\"raz\"},{\"t\":5000,\"text\":\"\"},{\"t\":9000,\"text\":\"dwa\"}]}"));
        assertSame(s, Music.song(), "the same song stays the same – nothing starts anew");
        double p = Music.position();
        assertTrue(p >= 15000 && p <= 15100, "a small difference is smoothed out: " + p);
        now += 1000;
        assertEquals(16100, Music.position(), 20);
        answer(song("Neonowa noc", 90000, true, ""));
        assertEquals(90000, Music.position(), 5, "a jump in the song is followed at once");
        answer(song("Neonowa noc", 91000, false, ""));
        now += 5000;
        assertFalse(Music.playing());
        assertEquals(91000, Music.position(), 1, "paused: it stands");
        answer(song("Kuźnia snów", 0, true, ""));
        assertNotSame(s, Music.song());
        assertEquals(0, Music.song().lines.size());
    }

    @Test
    void neverShowsWhatIsNotTrueAnyMore() throws Exception {
        answer(song("Neonowa noc", 1000, true, ""));
        now += Music.STALE_MS + 1000;
        assertNull(Music.song(), "the launcher fell silent (closed, crashed): the card goes away");
        assertEquals(Music.Status.SILENT, Music.status());
        answer(song("Neonowa noc", 1000, true, ""));
        assertEquals("Neonowa noc", Music.song().title);
        answer("{\"v\":1,\"status\":\"ok\",\"title\":\"\",\"at\":" + now + "}");
        assertNull(Music.song(), "nothing plays");
        assertEquals(Music.Status.OK, Music.status());
        answer("{\"v\":1,\"status\":\"off\",\"at\":" + now + "}");
        assertEquals(Music.Status.OFF, Music.status());
        answer("{\"v\":1,\"status\":\"unsupported\",\"at\":" + now + "}");
        assertEquals(Music.Status.UNSUPPORTED, Music.status());
        Music.reset();
        ticks(1, true, true); // this game starts now
        long later = now;
        now -= 60_000;
        String old = song("Stara piosenka", 1000, true, "");
        now = later;
        answer(old);
        assertNull(Music.song(), "an answer from before this game is not for it");
    }

    @Test
    void anythingInTheFileIsOnlyData() throws Exception {
        for (String bad : new String[] {"", "{", "[]", "null", "{\"title\":{}}", "{\"title\":\"a\",\"at\":\"x\"}", "{\"v\":1,\"title\":\"a\",\"artist\":[1],\"lyrics\":{\"lines\":[1,{\"t\":\"x\"},{\"text\":null}]},\"at\":" + now + "}"}) answer(bad);
        answer(song("§kNeonowa§r noc", 0, true, ",\"cover\":\"../../options.txt\""));
        assertFalse(Music.song().title.contains("§"), "no colour codes from a title: " + Music.song().title);
        assertTrue(Music.song().cover.drawn(), "only our own covers are opened");
        StringBuilder many = new StringBuilder(",\"lyrics\":{\"state\":\"synced\",\"lines\":[");
        for (int i = 0; i < 900; i++) many.append(i > 0 ? "," : "").append("{\"t\":").append(i * 10).append(",\"text\":\"la\"}");
        answer(song("Długa", 0, true, many + "]}"));
        assertEquals(Music.MAX_LINES, Music.song().lines.size());
        assertEquals(0, Hammer.problemCount());
    }

    private static byte[] png(BufferedImage b) throws Exception {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        ImageIO.write(b, "png", out);
        return out.toByteArray();
    }

    @Test
    void readsTheCoverWithoutTheGame() throws Exception {
        for (int type : new int[] {BufferedImage.TYPE_INT_ARGB, BufferedImage.TYPE_INT_RGB}) {
            BufferedImage b = new BufferedImage(64, 64, type);
            for (int y = 0; y < 64; y++) for (int x = 0; x < 64; x++) b.setRGB(x, y, 0xFF000000 | x * 4 << 16 | y * 4 << 8 | (x ^ y) * 3);
            byte[] file = png(b);
            MiniPng.Picture p = MiniPng.read(file, 512);
            assertArrayEquals(b.getRGB(0, 0, 64, 64, null, 0, 64), p.argb());
            assertNull(MiniPng.read(file, 32), "bigger than asked for");
            for (int cut = 0; cut < file.length; cut += 37) assertNull(MiniPng.read(Arrays.copyOf(file, cut), 512), "cut off at " + cut);
        }
        BufferedImage red = new BufferedImage(64, 64, BufferedImage.TYPE_INT_RGB);
        for (int i = 0; i < 64 * 64; i++) red.setRGB(i % 64, i / 64, i / 64 < 40 ? 0xD02020 : 0x2040C0);
        Files.createDirectories(platform.configDir());
        Files.write(platform.configDir().resolve("hammerclient-cover-0a1b2c3d.png"), png(red));
        answer(song("Neonowa noc", 0, true, ",\"cover\":\"\""));
        assertTrue(Music.song().cover.drawn(), "no cover yet: a drawn one");
        answer(song("Neonowa noc", 0, true, ",\"cover\":\"hammerclient-cover-0a1b2c3d.png\""));
        CoverArt c = Music.song().cover;
        assertFalse(c.drawn());
        assertTrue(red(c.first) && !red(c.second), "its own two colours: " + Integer.toHexString(c.first) + " " + Integer.toHexString(c.second));
        assertTrue(CoverArt.light(c.first) >= 0.45 && CoverArt.light(c.second) >= 0.45, "both can be read on a dark card");
        assertTrue(CoverArt.light(c.deep) < 0.2);
    }

    private static boolean red(int c) {
        return (c >> 16 & 0xFF) > (c & 0xFF);
    }

    @Test
    void paintsWhatTheCardNeeds() {
        CoverArt c = CoverArt.neonNight();
        assertEquals(40 * 40 * 4, c.square(40, 5, 2).length);
        assertEquals(0, c.square(40, 5, 2)[0] >>> 24, "round corners");
        assertEquals(255, c.square(40, 5, 2)[40 * 80 + 40] >>> 24);
        int[] label = c.disc(30, 6, 2);
        assertEquals(0, label[30 * 60 + 30] >>> 24, "the hole in the middle");
        assertEquals(120 * 40, c.ground(120, 40, 6).length);
        for (int p : c.ground(120, 40, 6)) assertTrue(CoverArt.light(p) < 0.62, "white words can be read on every ground");
        assertEquals(50 * 50, CoverArt.record(50).length);
        assertEquals(10 * 41 * 9, CoverArt.arm(10, 41, 3).length);
        int[] grey = new int[32 * 32];
        Arrays.fill(grey, 0xFF7A7A7A);
        assertTrue(CoverArt.light(CoverArt.of("g", grey, 32).first) > 0.8, "a grey cover gives warm white");
        assertNotEquals(CoverArt.plain("Neonowa noc").key, CoverArt.plain("Kuźnia snów").key);
        assertEquals(CoverArt.plain("Kuźnia snów").first, CoverArt.plain("Kuźnia snów").first, "one song always has the same colours");
        assertFalse(Music.sample().lines.isEmpty());
        assertTrue(Music.samplePosition() < Music.sample().durationMs);
    }

    private static final String PLAYS = "\"status\":\"ok\",\"app\":\"Spotify\",\"title\":\"Neonowa noc\",\"artist\":\"Hammer Beats\",\"album\":\"Kuźnia\",\"durationMs\":204000,\"positionMs\":1000,\"playing\":true";

    @Test
    void theButtonsGoToTheLauncherAndTheCardShowsThem() throws Exception {
        Music.tick(platform, true, false);
        // nothing plays, or a launcher from before: a word why, no order
        Music.press(platform, "next");
        assertEquals(Lang.t("music.press.nothing"), platform.actionBars.get(platform.actionBars.size() - 1));
        answer("{\"v\":1," + PLAYS + ",\"at\":" + now + "}");
        Music.press(platform, "next");
        assertEquals(Lang.t("music.press.launcher"), platform.actionBars.get(platform.actionBars.size() - 1));
        assertFalse(wish().has("order"));
        answer("{\"v\":1," + PLAYS + ",\"at\":" + now + ",\"controls\":true}");
        assertEquals(-1, Music.volume());
        Music.press(platform, "next");
        JsonObject order = wish().getAsJsonObject("order");
        assertEquals("next", order.get("do").getAsString());
        assertTrue(wish().get("want").getAsBoolean(), "the song is still wanted");
        long first = order.get("id").getAsLong();
        assertTrue(first >= now);
        Music.press(platform, "toggle");
        assertFalse(Music.playing(), "at once on the card");
        long second = wish().getAsJsonObject("order").get("id").getAsLong();
        assertTrue(second > first, "also in the same millisecond");
        assertEquals("toggle", Music.pressed(500));
        now += 1000;
        assertEquals("", Music.pressed(500));
        // the player refuses: said over the hotbar, once
        platform.actionBars.clear();
        answer("{\"v\":1," + PLAYS + ",\"at\":" + now + ",\"controls\":true,\"done\":{\"id\":" + second + ",\"ok\":false,\"reason\":\"refused\"}}");
        Music.keys(platform);
        assertEquals(Lang.t("music.press.refused"), platform.actionBars.get(platform.actionBars.size() - 1));
        platform.actionBars.clear();
        Music.keys(platform);
        assertTrue(platform.actionBars.isEmpty());
    }

    @Test
    void louderAndQuieterGoFromWhereThePlayerIs() throws Exception {
        Music.tick(platform, true, false);
        answer("{\"v\":1," + PLAYS + ",\"at\":" + now + ",\"controls\":true}");
        platform.pressed.add(pl.hammershop.client.api.Keys.MUSIC_LOUDER.id);
        Music.keys(platform);
        assertEquals(5, wish().getAsJsonObject("order").get("by").getAsInt(), "how loud it is only the launcher knows");
        assertEquals(-1, Music.volume());
        answer("{\"v\":1," + PLAYS + ",\"at\":" + now + ",\"controls\":true,\"volume\":45}");
        assertEquals(45, Music.volume());
        platform.pressed.add(pl.hammershop.client.api.Keys.MUSIC_QUIETER.id);
        Music.keys(platform);
        assertEquals(40, Music.volume());
        // a slider: the number itself; an old answer does not pull it back while the hand is on it
        Music.setVolume(platform, 130);
        assertEquals(100, wish().getAsJsonObject("order").get("to").getAsInt());
        answer("{\"v\":1," + PLAYS + ",\"at\":" + now + ",\"controls\":true,\"volume\":40}");
        assertEquals(100, Music.volume());
        now += 1500;
        answer("{\"v\":1," + PLAYS + ",\"at\":" + now + ",\"controls\":true,\"volume\":80}");
        assertEquals(80, Music.volume());
        Music.mix(platform, true);
        assertTrue(wish().get("mix").getAsBoolean());
        Music.mix(platform, false);
        assertFalse(wish().has("mix"));
    }
}
