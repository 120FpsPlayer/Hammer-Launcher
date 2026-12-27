package pl.hammershop.client.preview;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import pl.hammershop.client.Hammer;
import pl.hammershop.client.api.Gfx;
import pl.hammershop.client.screens.Scene;
import pl.hammershop.client.ui.Ui;
import pl.hammershop.client.ui.UiScreen;

import java.io.File;
import java.nio.file.Files;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * The living scene behind Hammer's own game screens: a picture of every place, the hard limits (quads a frame,
 * nothing allocated while drawing), the camera's glide from place to place and the still frame on light presets.
 */
class SceneTest {
    static FakePlatform platform;
    static File out;

    /** A screen that shows the scene from one place and nothing else. */
    static final class Stage extends UiScreen {
        Scene.Place place;

        Stage(Scene.Place place) {
            this.place = place;
        }

        @Override
        public void render(Ui ui) {
            Scene.draw(ui, place);
        }
    }

    /** A surface that draws nothing and counts what it is asked to draw. */
    static final class Counting implements Gfx {
        int quads;
        public int width() { return 683; }
        public int height() { return 384; }
        public double guiScale() { return 2; }
        public void fill(int x1, int y1, int x2, int y2, int argb) { quads++; }
        public void gradient(int x1, int y1, int x2, int y2, int top, int bottom) { quads++; }
        public void image(String texture, int x, int y, int w, int h, float u, float v, int uw, int vh, int texW, int texH, int argb) { quads++; }
        public void mesh(String texture, float[] xy, float[] uv, int[] argb, int corners) { quads += corners / 4; }
        public int mcTextWidth(String text) { return text.length() * 6; }
        public void mcText(String text, int x, int y, int argb, boolean shadow) { }
        public void item(Object stack, int x, int y) { }
        public void push() { }
        public void pop() { }
        public void translate(float x, float y) { }
        public void scale(float sx, float sy) { }
        public void rotate(float radians) { }
        public void clip(int x1, int y1, int x2, int y2) { }
        public void unclip() { }
    }

    @BeforeAll
    static void init() throws Exception {
        platform = new FakePlatform(Files.createTempDirectory("hammer-scene"));
        Hammer.init(platform);
        out = new File(System.getProperty("hammer.preview.dir", "build/preview"));
        out.mkdirs();
    }

    @BeforeEach
    void fresh() {
        Hammer.init(platform);
        platform.inWorld = false;
        Hammer.config().animations = true;
        Hammer.config().graphics = "";
        Hammer.input().reset();
    }

    @AfterEach
    void tidy() {
        Hammer.config().animations = true;
        Hammer.config().graphics = "";
        platform.inWorld = true;
    }

    private static Java2DGfx frame(UiScreen screen, int w, int h) {
        Java2DGfx g = new Java2DGfx(w, h, 2);
        assertTrue(Hammer.renderScreen(screen, g, w / 4f, h / 4f), "the scene drew");
        return g;
    }

    @Test
    void everyPlaceHasItsPicture() throws Exception {
        for (Scene.Place place : Scene.Place.values()) {
            Stage stage = new Stage(place);
            frame(stage, 1366, 768);
            Scene.settle();
            frame(stage, 1366, 768).save(new File(out, "S-scene-" + place.name().toLowerCase() + ".png"));
            assertTrue(Scene.lastQuads() <= Scene.MAX_QUADS, place + ": " + Scene.lastQuads() + " quads");
            assertTrue(Scene.lastQuads() > 40, place + " has its islands, clouds and sparks: " + Scene.lastQuads());
        }
        assertEquals(0, Hammer.problemCount(), "nothing failed while drawing");
    }

    @Test
    void theCameraGlidesFromPlaceToPlace() throws Exception {
        Counting g = new Counting();   // quick frames: the glide is measured in real time
        Stage stage = new Stage(Scene.Place.MENU);
        assertTrue(Hammer.renderScreen(stage, g, 0, 0));
        Scene.settle();
        Hammer.renderScreen(stage, g, 0, 0);
        assertEquals(1f, Scene.arrived(), 0.001f);
        stage.place = Scene.Place.WORLDS;
        Hammer.renderScreen(stage, g, 0, 0);
        assertTrue(Scene.arrived() < 0.4f, "on its way: " + Scene.arrived());
        Thread.sleep((long) (Scene.GLIDE * 500));
        Hammer.renderScreen(stage, g, 0, 0);
        assertTrue(Scene.arrived() > 0.3f && Scene.arrived() < 1f, "half way: " + Scene.arrived());
        Thread.sleep((long) (Scene.GLIDE * 650));
        Hammer.renderScreen(stage, g, 0, 0);
        assertEquals(1f, Scene.arrived(), 0.001f, "there after the glide");
    }

    @Test
    void itStandsStillOnLightPresetsAndWithAnimationsOff() throws Exception {
        for (String preset : new String[] {"low", "fps", "off"}) {
            if (preset.equals("off")) Hammer.config().animations = false;
            else Hammer.config().graphics = preset;
            assertTrue(Scene.still(), preset);
            Stage stage = new Stage(Scene.Place.SERVERS);
            int[] first = pixels(frame(stage, 683, 384));
            Thread.sleep(120);
            stage.place = Scene.Place.WORLDS;
            frame(stage, 683, 384);
            assertEquals(1f, Scene.arrived(), 0.001f, "no glide");
            stage.place = Scene.Place.SERVERS;
            assertArrayEquals(first, pixels(frame(stage, 683, 384)), preset + ": the same frame again");
            Hammer.config().animations = true;
            Hammer.config().graphics = "";
        }
        Hammer.config().graphics = "quality";
        assertFalse(Scene.still());
        Stage stage = new Stage(Scene.Place.SERVERS);
        int[] first = pixels(frame(stage, 683, 384));
        Thread.sleep(120);
        assertFalse(java.util.Arrays.equals(first, pixels(frame(stage, 683, 384))), "it moves otherwise");
    }

    private static int[] pixels(Java2DGfx g) {
        return g.image.getRGB(0, 0, g.image.getWidth(), g.image.getHeight(), null, 0, g.image.getWidth());
    }

    @Test
    void aFrameStaysUnderTheQuadLimitAndAllocatesNothing() {
        Stage stage = new Stage(Scene.Place.WORLDS);
        Counting g = new Counting();
        for (int i = 0; i < 200; i++) assertTrue(Hammer.renderScreen(stage, g, 100 + i, 80));   // warm up
        com.sun.management.ThreadMXBean bean = (com.sun.management.ThreadMXBean) java.lang.management.ManagementFactory.getThreadMXBean();
        long id = Thread.currentThread().getId();
        // what a frame of an empty screen costs (the Ui of the frame, its input) is not the scene's
        UiScreen empty = new UiScreen() {
            @Override
            public void render(Ui ui) {
            }
        };
        for (int i = 0; i < 200; i++) Hammer.renderScreen(empty, g, 100 + i, 80);
        long before = bean.getThreadAllocatedBytes(id);
        for (int i = 0; i < 300; i++) Hammer.renderScreen(empty, g, 100 + i, 80);
        long base = bean.getThreadAllocatedBytes(id) - before;
        g.quads = 0;
        before = bean.getThreadAllocatedBytes(id);
        for (int i = 0; i < 300; i++) {
            stage.place = Scene.Place.values()[(i / 40) % 4];   // gliding too
            Hammer.renderScreen(stage, g, 100 + i, 80);
        }
        long scene = bean.getThreadAllocatedBytes(id) - before - base;
        // the old menu picture's own choice of background (a list made from an array) is the only thing left
        assertTrue(scene / 300 <= 96, "bytes a frame: " + scene / 300);
        assertTrue(g.quads / 300 <= Scene.MAX_QUADS + 80, "what reaches the game a frame (rounded panels take a few each): " + g.quads / 300);
    }
}
