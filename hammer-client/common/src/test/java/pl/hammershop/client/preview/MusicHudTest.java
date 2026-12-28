package pl.hammershop.client.preview;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import pl.hammershop.client.Hammer;
import pl.hammershop.client.core.CoverArt;
import pl.hammershop.client.core.Lang;
import pl.hammershop.client.core.Music;
import pl.hammershop.client.module.HudCanvas;
import pl.hammershop.client.module.HudModule;
import pl.hammershop.client.module.Modules;
import pl.hammershop.client.module.Setting;
import pl.hammershop.client.screens.ModMenuScreen;
import pl.hammershop.client.ui.BakedImages;
import pl.hammershop.client.ui.Draw;

import java.awt.Color;
import java.awt.GradientPaint;
import java.awt.Graphics2D;
import java.awt.image.BufferedImage;
import java.io.File;
import java.nio.file.Files;
import java.util.List;

import javax.imageio.ImageIO;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** Pictures of „Co teraz gra” and „Tekst piosenki” – every look, a change of songs, a pause – with a made-up song. */
class MusicHudTest {
    private static FakePlatform platform;
    private static File out;
    private static BufferedImage sky;
    private static long now = 1_800_000_000_000L;

    @BeforeAll
    static void init() throws Exception {
        platform = new FakePlatform(Files.createTempDirectory("hammer-music"));
        out = new File(System.getProperty("hammer.preview.dir", "build/preview"));
        out.mkdirs();
        sky = new BufferedImage(480, 270, BufferedImage.TYPE_INT_RGB);
        Graphics2D g = sky.createGraphics();
        g.setPaint(new GradientPaint(0, 0, new Color(0x6FA2E8), 0, 150, new Color(0xF2C79A)));
        g.fillRect(0, 0, 480, 150);
        g.setPaint(new GradientPaint(0, 150, new Color(0x6C9C45), 0, 270, new Color(0x47702E)));
        g.fillRect(0, 150, 480, 120);
    }

    @BeforeEach
    void fresh() {
        Hammer.init(platform);
        Lang.load("pl_pl");
        Music.direct = true;
        Music.time = () -> now;
        Music.reset();
        BakedImages.reset();
        now += 60_000;
        Hammer.config().animations = true;
        Hammer.config().graphics = "";
        Modules.nowPlaying.resetSettings();
        Modules.lyrics.resetSettings();
    }

    @AfterEach
    void tidy() {
        Music.reset();
        Music.direct = false;
        Music.time = System::currentTimeMillis;
        Hammer.config().graphics = "";
        Hammer.config().animations = true;
    }

    private static BufferedImage draw(HudModule m, int w, int h, boolean editor) {
        Java2DGfx g = new Java2DGfx(w, h, 3);
        g.behind(sky);
        Draw d = new Draw(g);
        d.push();
        d.translate(8, 8);
        m.render(new HudCanvas(d, Hammer.game(), platform, editor, true));
        d.pop();
        return g.image;
    }

    /** Lets it play for a while (frames of 50 ms). */
    private static BufferedImage run(HudModule m, int w, int h, int ms) {
        BufferedImage b = null;
        for (int i = 0; i < Math.max(1, ms / 50); i++) {
            now += 50;
            b = draw(m, w, h, false);
        }
        return b;
    }

    @SuppressWarnings({"unchecked", "rawtypes"})
    private static void set(HudModule m, String id, Object value) {
        for (Setting s : m.settings) if (s.id.equals(id)) s.set(value);
    }

    private static Music.Song other() {
        return new Music.Song("Bardzo długi tytuł piosenki, który się nie mieści", "Kowal i Iskry", "", "Spotify", 187_000, CoverArt.plain("Kowal"));
    }

    /** How many pixels differ from the bare background. */
    private static int touched(BufferedImage b) {
        Java2DGfx g = new Java2DGfx(b.getWidth(), b.getHeight(), 3);
        g.behind(sky);
        int n = 0;
        for (int y = 0; y < b.getHeight(); y++) for (int x = 0; x < b.getWidth(); x++) if (b.getRGB(x, y) != g.image.getRGB(x, y)) n++;
        return n;
    }

    @Test
    void theCardInEveryLook() throws Exception {
        BufferedImage sheet = new BufferedImage(1140, 720, BufferedImage.TYPE_INT_RGB);
        Graphics2D g = sheet.createGraphics();
        for (int look = 0; look < 3; look++) {
            for (int k = 0; k < 2; k++) {
                set(Modules.nowPlaying, "music_layout", look);
                now += 60_000;
                Music.put(k == 0 ? Music.sample() : other(), 74_000, true);
                BufferedImage b = run(Modules.nowPlaying, 570, 240, 3500);
                assertTrue(touched(b) > 20_000, "look " + look + " is drawn");
                g.drawImage(b, k * 570, look * 240, null);
            }
        }
        ImageIO.write(sheet, "png", new File(out, "M-music-cards.png"));
        assertEquals(0, Hammer.problemCount(), "nothing failed while drawing");
    }

    @Test
    void oneSongTurnsIntoTheNext() throws Exception {
        BufferedImage sheet = new BufferedImage(1710, 480, BufferedImage.TYPE_INT_RGB);
        Graphics2D g = sheet.createGraphics();
        Music.put(other(), 100_000, true);
        run(Modules.nowPlaying, 570, 240, 1500);
        Music.put(Music.sample(), 200, true);
        for (int i = 0; i < 6; i++) g.drawImage(run(Modules.nowPlaying, 570, 240, 150), i % 3 * 570, i / 3 * 240, null);
        ImageIO.write(sheet, "png", new File(out, "M-music-change.png"));
        assertEquals(0, Hammer.problemCount());
    }

    @Test
    void shownOnlyWhileSomethingPlays() {
        assertEquals(0, touched(run(Modules.nowPlaying, 570, 240, 500)), "no song: nothing");
        assertEquals(0, touched(run(Modules.lyrics, 1000, 240, 500)));
        Music.put(Music.sample(), 60_000, true);
        assertTrue(touched(run(Modules.nowPlaying, 570, 240, 500)) > 20_000);
        assertTrue(touched(run(Modules.lyrics, 1000, 240, 500)) > 5_000);
        Music.put(Music.song(), 60_000, false);
        assertTrue(touched(run(Modules.nowPlaying, 570, 240, 2000)) > 20_000, "a paused song stays for a while, dimmed");
        for (int i = 0; i < 8; i++) {
            Music.put(Music.song(), 60_000, false);
            run(Modules.nowPlaying, 570, 240, 5000);
        }
        assertEquals(0, touched(run(Modules.nowPlaying, 570, 240, 50)), "then it goes");
        Music.put(other(), 60_000, true);
        assertTrue(touched(run(Modules.nowPlaying, 570, 240, 500)) > 20_000);
        assertEquals(0, touched(run(Modules.lyrics, 1000, 240, 1000)), "a song without words says nothing in the game");
        assertTrue(touched(draw(Modules.lyrics, 1000, 240, true)) > 1_000, "only in the editor");
        Modules.nowPlaying.setEnabled(false);
        assertFalse(Modules.nowPlaying.enabled());
        Modules.nowPlaying.setEnabled(true);
        assertEquals(0, Hammer.problemCount());
    }

    @Test
    void theWordsInEveryLook() throws Exception {
        BufferedImage sheet = new BufferedImage(1920, 960, BufferedImage.TYPE_INT_RGB);
        Graphics2D g = sheet.createGraphics();
        double[] at = {43_000, 45_150, 59_600, 75_000};
        for (int i = 0; i < 4; i++) {
            Music.put(Music.sample(), at[i], true);
            run(Modules.lyrics, 960, 240, 400); // fades in
            Music.put(Music.sample(), at[i], true);
            g.drawImage(draw(Modules.lyrics, 960, 240, false), i % 2 * 960, i / 2 * 240, null);
        }
        for (int look = 1; look < 3; look++) {
            set(Modules.lyrics, "lyrics_style", look);
            Music.put(Music.sample(), 51_700, true);
            g.drawImage(draw(Modules.lyrics, 960, 240, false), (look - 1) * 960, 480, null);
        }
        set(Modules.lyrics, "lyrics_style", 0);
        set(Modules.lyrics, "lyrics_aid", 1);
        g.drawImage(draw(Modules.lyrics, 960, 240, false), 0, 720, null);
        // words our font does not have, and a line that needs two rows
        Music.Song foreign = other();
        foreign.lines = List.of(new Music.Line(0, "Ковка железа, ковка железа"), new Music.Line(4_000, "To jest bardzo długa linijka piosenki, która nigdy nie zmieści się w jednym rzędzie, ale w dwóch już tak"), new Music.Line(14_000, ""));
        Music.put(foreign, 2_000, true);
        run(Modules.lyrics, 960, 240, 1000);
        Music.put(foreign, 6_000, true);
        g.drawImage(draw(Modules.lyrics, 960, 240, false), 960, 720, null);
        ImageIO.write(sheet, "png", new File(out, "M-music-words.png"));
        assertEquals(0, Hammer.problemCount());
    }

    /** Dragging a corner in the editor: every step is another size, and never an empty plate. */
    @Test
    void staysWholeWhileItGrows() {
        Music.put(Music.sample(), 47_000, true);
        run(Modules.nowPlaying, 900, 400, 600);
        CoverArt art = Music.sample().cover;
        for (int px = 200; px < 330; px += 3) {
            now += 16;
            BakedImages.Picture p = BakedImages.of(platform, BakedImages.Kind.GROUND, art, px, px / 3, 8, now);
            assertTrue(p != null, "something is there at " + px);
        }
        now += 5000;
        BakedImages.Picture p = BakedImages.of(platform, BakedImages.Kind.GROUND, art, 326, 108, 8, now);
        assertEquals(326, p.width(), "in the end the right one is painted");
    }

    /** The weakest computers get the plain look: fewer pictures, nothing that moves for nothing. */
    @Test
    void lighterWithTheLightPresets() {
        SceneTest.Counting full = new SceneTest.Counting(), low = new SceneTest.Counting();
        Music.put(Music.sample(), 47_000, true);
        run(Modules.nowPlaying, 570, 240, 600);
        run(Modules.lyrics, 960, 240, 600);
        for (SceneTest.Counting c : new SceneTest.Counting[] {full, low}) {
            Hammer.config().graphics = c == low ? "low" : "";
            for (HudModule m : new HudModule[] {Modules.nowPlaying, Modules.lyrics}) m.render(new HudCanvas(new Draw(c), Hammer.game(), platform, false, true));
        }
        assertTrue(full.quads < 1900, // (rounded glass is a mesh: many small quads, but one draw)
                 "card and words together: " + full.quads + " quads");
        assertTrue(low.quads < full.quads - 25, low.quads + " of " + full.quads);
    }

    @Test
    void theSettingsShowItAtOnce() throws Exception {
        for (HudModule m : new HudModule[] {Modules.nowPlaying, Modules.lyrics}) {
            Java2DGfx g = null;
            ModMenuScreen screen = new ModMenuScreen(m);
            for (int i = 0; i < 12; i++) {
                now += 60;
                g = new Java2DGfx(1366, 768, 2);
                assertTrue(Hammer.renderScreen(screen, g, 5, 5));
            }
            g.save(new File(out, "M-settings-" + m.id + ".png"));
            assertEquals(Lang.t("music.state.launcher"), m.note(), "says what is missing");
        }
        Music.put(Music.sample(), 47_000, true);
        assertTrue(Modules.nowPlaying.note().contains("Hammer Beats"));
        assertEquals(0, Hammer.problemCount());
    }
}
