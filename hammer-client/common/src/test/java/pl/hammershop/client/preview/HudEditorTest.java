package pl.hammershop.client.preview;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import pl.hammershop.client.Hammer;
import pl.hammershop.client.core.Config;
import pl.hammershop.client.module.HudHistory;
import pl.hammershop.client.module.HudModule;
import pl.hammershop.client.module.HudSnap;
import pl.hammershop.client.module.Module;
import pl.hammershop.client.module.Modules;
import pl.hammershop.client.screens.HudEditorScreen;
import pl.hammershop.client.ui.Input;
import pl.hammershop.client.ui.Ui;

import java.io.File;
import java.nio.file.Files;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * The HUD editor as a design tool: what a dragged element catches (and the lines that say so), the grid, the arrow
 * keys, the four corner handles, the element's menu and undo / redo – the maths alone and the editor driven with a
 * mouse and keys, with pictures in build/preview.
 */
class HudEditorTest {
    static FakePlatform platform;
    static File out;
    static HudModule fps;
    static HudModule cps;

    @BeforeAll
    static void init() throws Exception {
        platform = new FakePlatform(Files.createTempDirectory("hammer-editor"));
        Hammer.init(platform);
        out = new File(System.getProperty("hammer.preview.dir", "build/preview"));
        fps = (HudModule) Modules.byId("fps");
        cps = (HudModule) Modules.byId("cps");
    }

    @AfterEach
    void clean() {
        for (Module m : Modules.ALL) m.data().enabled = null;
        for (HudModule m : Modules.HUD) {
            m.resetPosition();
            m.scale.reset();
        }
        Config cfg = Hammer.config();
        cfg.hudSnap = true;
        cfg.hudGrid = 0;
        cfg.setHudScale(1f);
        HudEditorScreen.resetPanel();
        Hammer.input().reset();
        assertEquals(0, Hammer.problemCount(), "the HUD editor failed while drawing (see the log)");
    }

    // ───────────── the maths ─────────────

    @Test
    void aDraggedElementCatchesTheScreen() {
        // 640 × 360 GUI pixels, an element of 60 × 20
        HudSnap.Result r = HudSnap.snap(288, 100, 60, 20, 640, 360, List.of(), HudSnap.REACH, 0);
        assertEquals(290, r.x(), 0.001f, "the middle of the screen catches its middle");
        assertEquals(100, r.y(), 0.001f, "nothing near on the other axis: it stays");
        assertTrue(r.snappedX() && !r.snappedY());
        assertEquals(1, r.guides().size());
        HudSnap.Guide g = r.guides().get(0);
        assertTrue(g.vertical() && g.kind() == HudSnap.Kind.CENTER);
        assertEquals(320, g.at(), 0.001f, "the line runs down the middle of the screen");
        assertEquals(0, g.from(), 0.001f);
        assertEquals(360, g.to(), 0.001f);

        r = HudSnap.snap(0.8f, 357, 60, 20, 640, 360, List.of(), HudSnap.REACH, 0);
        assertEquals(0, r.x(), 0.001f, "the very edge");
        assertEquals(340, r.y(), 0.001f, "never out of the screen");
        r = HudSnap.snap(3f, 336, 60, 20, 640, 360, List.of(), HudSnap.REACH, 0);
        assertEquals(HudSnap.GAP, r.x(), 0.001f, "the stacks' margin is a line of its own");
        assertEquals(360 - 20 - HudSnap.GAP, r.y(), 0.001f);

        r = HudSnap.snap(200, 150, 60, 20, 640, 360, List.of(), HudSnap.REACH, 0);
        assertEquals(200, r.x(), 0.001f, "far from everything: where the mouse put it");
        assertEquals(150, r.y(), 0.001f);
        assertTrue(r.guides().isEmpty());
    }

    @Test
    void aDraggedElementCatchesOtherElements() {
        List<float[]> others = List.of(new float[] {100, 50, 80, 30});
        // left edges in a line, right below it with the gap of the stacks
        HudSnap.Result r = HudSnap.snap(103, 84, 60, 20, 640, 360, others, HudSnap.REACH, 0);
        assertEquals(100, r.x(), 0.001f);
        assertEquals(50 + 30 + HudSnap.GAP, r.y(), 0.001f);
        assertEquals(2, r.guides().size());
        HudSnap.Guide v = r.guides().stream().filter(HudSnap.Guide::vertical).findFirst().orElseThrow();
        assertEquals(HudSnap.Kind.ELEMENT, v.kind());
        assertEquals(100, v.at(), 0.001f);
        assertEquals(50, v.from(), 0.001f, "the line runs from the one element …");
        assertEquals(r.y() + 20, v.to(), 0.001f, "… to the end of the other");
        // right edges, then centres
        r = HudSnap.snap(122, 200, 60, 20, 640, 360, others, HudSnap.REACH, 0);
        assertEquals(120, r.x(), 0.001f, "right edges in a line");
        r = HudSnap.snap(111.5f, 200, 60, 20, 640, 360, others, HudSnap.REACH, 0);
        assertEquals(110, r.x(), 0.001f, "centres in a line");
        assertEquals(140, r.guides().get(0).at(), 0.001f);
        // beside it
        r = HudSnap.snap(184, 53, 60, 20, 640, 360, others, HudSnap.REACH, 0);
        assertEquals(182, r.x(), 0.001f, "right next to it");
        assertEquals(55, r.y(), 0.001f, "and their middles in a line (5 px below its top)");
        // two elements in one line: one guide that covers both
        List<float[]> two = List.of(new float[] {100, 50, 80, 30}, new float[] {100, 300, 40, 12});
        r = HudSnap.snap(101, 180, 60, 20, 640, 360, two, HudSnap.REACH, 0);
        v = r.guides().stream().filter(HudSnap.Guide::vertical).findFirst().orElseThrow();
        assertEquals(50, v.from(), 0.001f);
        assertEquals(312, v.to(), 0.001f);
        assertEquals(1, r.guides().stream().filter(HudSnap.Guide::vertical).count());
    }

    @Test
    void theGridAndSnappingSwitchedOff() {
        HudSnap.Result r = HudSnap.snap(203, 149, 60, 20, 640, 360, List.of(), HudSnap.REACH, 8);
        assertEquals(200, r.x(), 0.001f, "the nearest grid line");
        assertEquals(152, r.y(), 0.001f);
        assertTrue(r.guides().isEmpty(), "the grid is drawn already – no extra lines");
        // an edge or an element wins over the grid
        r = HudSnap.snap(101, 149, 60, 20, 640, 360, List.of(new float[] {99, 10, 30, 10}), HudSnap.REACH, 8);
        assertEquals(99, r.x(), 0.001f);
        // snapping off: nothing catches, the grid still does
        r = HudSnap.snap(288, 100, 60, 20, 640, 360, List.of(new float[] {286, 10, 30, 10}), 0, 0);
        assertEquals(288, r.x(), 0.001f);
        r = HudSnap.snap(288, 100, 60, 20, 640, 360, List.of(), 0, 16);
        assertEquals(288, r.x(), 0.001f);
        assertEquals(96, r.y(), 0.001f);
    }

    @Test
    void aResizedElementKeepsItsOppositeCorner() {
        assertEquals(List.of(100f, 50f), toList(HudSnap.keepCorner(3, 100, 50, 80, 40)), "bottom-right dragged: the top-left stays");
        assertEquals(List.of(20f, 10f), toList(HudSnap.keepCorner(0, 100, 50, 80, 40)), "top-left dragged: the bottom-right stays");
        assertEquals(List.of(100f, 10f), toList(HudSnap.keepCorner(1, 100, 50, 80, 40)));
        assertEquals(List.of(20f, 50f), toList(HudSnap.keepCorner(2, 100, 50, 80, 40)));
    }

    private static List<Float> toList(float[] a) {
        return List.of(a[0], a[1]);
    }

    @Test
    void undoAndRedoKeepEveryStep() {
        Config cfg = Hammer.config();
        fps.setEnabled(true);
        HudHistory history = new HudHistory();
        HudHistory.State start = HudHistory.capture(Modules.HUD, cfg);
        history.record(start, HudHistory.capture(Modules.HUD, cfg));
        assertFalse(history.canUndo(), "a step that changed nothing is not a step");

        fps.moveTo(100, 50, 640, 360);
        HudHistory.State moved = HudHistory.capture(Modules.HUD, cfg);
        history.record(start, moved);
        fps.scale.set(1.5f);
        cfg.setHudScale(0.8f);
        HudHistory.State resized = HudHistory.capture(Modules.HUD, cfg);
        history.record(moved, resized);
        fps.setEnabled(false);
        HudHistory.State hidden = HudHistory.capture(Modules.HUD, cfg);
        history.record(resized, hidden);
        assertEquals(3, history.undoSteps());

        HudHistory.apply(history.undo(HudHistory.capture(Modules.HUD, cfg)), Modules.HUD, cfg);
        assertTrue(fps.enabled(), "hiding taken back");
        assertEquals(1.5f, fps.scale.value(), 0.001f);
        HudHistory.apply(history.undo(HudHistory.capture(Modules.HUD, cfg)), Modules.HUD, cfg);
        assertEquals(1f, fps.scale.value(), 0.001f, "its size and the size of the whole HUD taken back");
        assertEquals(1f, cfg.hudScaleInUse(), 0.001f);
        assertTrue(fps.placed());
        HudHistory.apply(history.undo(HudHistory.capture(Modules.HUD, cfg)), Modules.HUD, cfg);
        assertFalse(fps.placed(), "back in its stack");
        assertNull(history.undo(HudHistory.capture(Modules.HUD, cfg)), "nothing more to undo");

        assertTrue(history.canRedo());
        HudHistory.apply(history.redo(HudHistory.capture(Modules.HUD, cfg)), Modules.HUD, cfg);
        assertTrue(fps.placed());
        HudHistory.apply(history.redo(HudHistory.capture(Modules.HUD, cfg)), Modules.HUD, cfg);
        assertEquals(1.5f, fps.scale.value(), 0.001f);
        assertEquals(0.8f, cfg.hudScaleInUse(), 0.001f);
        // a new change after an undo: what was undone cannot come back any more
        HudHistory.apply(history.undo(HudHistory.capture(Modules.HUD, cfg)), Modules.HUD, cfg);
        HudHistory.State before = HudHistory.capture(Modules.HUD, cfg);
        fps.moveTo(10, 10, 640, 360);
        history.record(before, HudHistory.capture(Modules.HUD, cfg));
        assertFalse(history.canRedo());

        for (int i = 0; i < HudHistory.LIMIT + 20; i++) {
            HudHistory.State b = HudHistory.capture(Modules.HUD, cfg);
            fps.moveTo(10 + i, 10, 640, 360);
            history.record(b, HudHistory.capture(Modules.HUD, cfg));
        }
        assertEquals(HudHistory.LIMIT, history.undoSteps(), "the oldest steps fall off");
    }

    // ───────────── the editor, with a mouse and keys ─────────────

    private static Java2DGfx frame(HudEditorScreen editor, float x, float y) {
        Java2DGfx g = new Java2DGfx(1280, 720, 2);
        PreviewTest.fakeWorld(g);
        assertTrue(Hammer.renderScreen(editor, g, x, y));
        return g;
    }

    /** Only FPS and CPS on, the editor open and settled. */
    private static HudEditorScreen open() {
        for (Module m : Modules.ALL) m.setEnabled(false);
        fps.setEnabled(true);
        cps.setEnabled(true);
        Hammer.input().reset();
        HudEditorScreen editor = new HudEditorScreen();
        editor.state.opened = System.nanoTime() - 4_000_000_000L;
        frame(editor, 0, 0);
        frame(editor, 0, 0);
        return editor;
    }

    private static void press(HudEditorScreen editor, int button, float x, float y) {
        Hammer.input().mouseDown(button);
        frame(editor, x, y);
        Hammer.input().mouseUp(button);
        frame(editor, x, y);
    }

    private static void key(HudEditorScreen editor, int key, int mods) {
        Hammer.input().key(key, mods);
        frame(editor, 0, 0);
    }

    @Test
    void draggingShowsGuidesAndEveryChangeCanBeUndone() throws Exception {
        HudEditorScreen editor = open();
        Java2DGfx g = frame(editor, 0, 0);
        float sw = g.width();
        float sh = g.height();
        float x = fps.left(sw) + 4;
        float y = fps.top(sh) + 4;
        assertFalse(editor.canUndo());
        // drag it almost under the middle of the screen, a little below the top: it catches the centre line
        float tx = (sw - fps.scaledW()) / 2f + 3;
        Hammer.input().mouseDown(0);
        frame(editor, x, y);
        frame(editor, x + 40, y + 30);
        g = frame(editor, tx + 4, 60 + 4);
        assertEquals((sw - fps.scaledW()) / 2f, fps.left(sw), 0.6f, "caught by the middle of the screen");
        assertEquals(1, editor.guides().size(), "one line says why");
        assertTrue(editor.guides().get(0).vertical());
        assertEquals(HudSnap.Kind.CENTER, editor.guides().get(0).kind());
        g.save(new File(out, "95-hud-editor-drag-guides.png"));
        Hammer.input().mouseUp(0);
        frame(editor, tx + 4, 64);
        assertTrue(editor.guides().isEmpty(), "the lines go when you let go");
        assertTrue(fps.placed());
        assertTrue(editor.canUndo());

        // Ctrl+Z puts it back into its stack, Ctrl+Y brings it out again, Ctrl+Shift+Z too
        key(editor, Input.KEY_Z, Input.MOD_CTRL);
        assertFalse(fps.placed(), "undone");
        assertTrue(editor.canRedo());
        key(editor, Input.KEY_Y, Input.MOD_CTRL);
        assertTrue(fps.placed(), "redone");
        key(editor, Input.KEY_Z, Input.MOD_CTRL);
        assertFalse(fps.placed());
        key(editor, Input.KEY_Z, Input.MOD_CTRL | Input.MOD_SHIFT);
        assertTrue(fps.placed(), "Ctrl+Shift+Z redoes as well");
        assertEquals((sw - fps.scaledW()) / 2f, fps.left(sw), 0.6f);

        // snapping off: it stays exactly where the mouse put it
        Hammer.config().hudSnap = false;
        x = fps.left(sw) + 4;
        y = fps.top(sh) + 4;
        Hammer.input().mouseDown(0);
        frame(editor, x, y);
        frame(editor, x + 2, y + 9);
        frame(editor, x + 2, y + 9);
        Hammer.input().mouseUp(0);
        frame(editor, x + 2, y + 9);
        assertEquals((sw - fps.scaledW()) / 2f + 2, fps.left(sw), 0.6f, "2 px off the middle – no catching");
    }

    @Test
    void arrowsMoveByAPixelAndShiftByTen() {
        HudEditorScreen editor = open();
        Java2DGfx g = frame(editor, 0, 0);
        float sw = g.width();
        float sh = g.height();
        press(editor, 0, fps.left(sw) + 4, fps.top(sh) + 4);
        assertEquals(fps, editor.selected());
        float x = Math.round(fps.left(sw));
        float y = Math.round(fps.top(sh));
        key(editor, Input.KEY_RIGHT, 0);
        assertTrue(fps.placed(), "a nudged element has a place of its own");
        assertEquals(x + 1, fps.left(sw), 0.05f);
        assertEquals(y, fps.top(sh), 0.05f);
        key(editor, Input.KEY_DOWN, Input.MOD_SHIFT);
        assertEquals(y + 10, fps.top(sh), 0.05f);
        key(editor, Input.KEY_LEFT, Input.MOD_SHIFT);
        assertEquals(0, fps.left(sw), 0.05f, "never off the screen");
        key(editor, Input.KEY_UP, 0);
        assertEquals(y + 9, fps.top(sh), 0.05f);
        // a held key repeats: three presses in one frame are three pixels
        Hammer.input().key(Input.KEY_RIGHT, 0);
        Hammer.input().key(Input.KEY_RIGHT, 0);
        Hammer.input().key(Input.KEY_RIGHT, 0);
        frame(editor, 0, 0);
        assertEquals(3, fps.left(sw), 0.05f);
        // the walk is taken back (key presses in a row are one step; a slow frame in between may split them)
        int steps = 0;
        while (editor.undo()) steps++;
        assertTrue(steps >= 1 && steps <= 5, "steps: " + steps);
        assertFalse(fps.placed());
        // G switches the grid: off → 8 → 16 → off
        key(editor, Input.KEY_G, 0);
        assertEquals(8, Hammer.config().hudGrid);
        key(editor, Input.KEY_G, 0);
        assertEquals(16, Hammer.config().hudGrid);
        key(editor, Input.KEY_G, 0);
        assertEquals(0, Hammer.config().hudGrid);
        // Delete hides the selected element, undo brings it back
        key(editor, Input.KEY_DELETE, 0);
        assertFalse(fps.enabled());
        assertNull(editor.selected());
        assertTrue(editor.undo());
        assertTrue(fps.enabled());
    }

    @Test
    void everyCornerResizesAroundTheOppositeOne() {
        HudEditorScreen editor = open();
        Java2DGfx g = frame(editor, 0, 0);
        float sw = g.width();
        float sh = g.height();
        fps.moveTo(60, 200, sw, sh); // left of the panel in the middle
        frame(editor, 0, 0);
        press(editor, 0, fps.left(sw) + 4, fps.top(sh) + 4);
        assertEquals(fps, editor.selected());
        float right = fps.left(sw) + fps.scaledW();
        float bottom = fps.top(sh) + fps.scaledH();
        // the top-left corner pulled outwards: bigger, and the bottom-right corner has not moved
        float hx = fps.left(sw);
        float hy = fps.top(sh);
        Hammer.input().mouseDown(0);
        frame(editor, hx, hy);
        frame(editor, hx - fps.scaledW() * 0.5f, hy - fps.scaledH() * 0.5f);
        Java2DGfx during = frame(editor, hx - fps.scaledW() * 0.5f, hy - fps.scaledH() * 0.5f);
        Hammer.input().mouseUp(0);
        frame(editor, 0, 0);
        assertTrue(fps.scale.value() > 1.3f, "pulled outwards it grows: " + fps.scale.value());
        assertEquals(right, fps.left(sw) + fps.scaledW(), 1.2f, "the right edge stays");
        assertEquals(bottom, fps.top(sh) + fps.scaledH(), 1.2f, "the bottom edge stays");
        assertNotNull(during);
        // the bottom-right corner pushed inwards: smaller, the top-left stays
        float left = fps.left(sw);
        float top = fps.top(sh);
        float before = fps.scale.value();
        hx = fps.left(sw) + fps.scaledW();
        hy = fps.top(sh) + fps.scaledH();
        Hammer.input().mouseDown(0);
        frame(editor, hx, hy);
        frame(editor, left + fps.scaledW() * 0.5f, top + fps.scaledH() * 0.5f);
        Hammer.input().mouseUp(0);
        frame(editor, 0, 0);
        assertEquals(before * 0.5f, fps.scale.value(), 0.03f, "half the way to the fixed corner is half the size");
        assertEquals(left, fps.left(sw), 1.2f);
        assertEquals(top, fps.top(sh), 1.2f);
        assertEquals(1f, cps.scale.value(), 0.001f, "the other element keeps its size");
        // one undo per resize
        assertTrue(editor.undo());
        assertEquals(before, fps.scale.value(), 0.001f);
    }

    @Test
    void theRightButtonOpensTheElementsMenu() throws Exception {
        HudEditorScreen editor = open();
        Java2DGfx g = frame(editor, 0, 0);
        float sw = g.width();
        float sh = g.height();
        float s = Ui.uiScale(g);
        fps.moveTo(200, 60, sw, sh); // above the panel in the middle
        fps.scale.set(1.5f);
        frame(editor, 0, 0);
        float mx = fps.left(sw) + 6;
        float my = fps.top(sh) + 6;
        press(editor, 1, mx, my);
        assertEquals(fps, editor.selected(), "a right click selects it too");
        // the menu's rows, as the editor lays them out: 22 for its head, 19 a row, opened 2 units off the mouse
        float rowX = mx + (2 + 40) * s;
        float row0 = my + (2 + 22) * s;
        for (int i = 0; i < 3; i++) g = frame(editor, rowX, row0 + (3 * 19 + 9) * s);
        g.save(new File(out, "95-hud-editor-menu.png"));
        // „Resetuj rozmiar”
        press(editor, 0, rowX, row0 + (3 * 19 + 9) * s);
        assertEquals(1f, fps.scale.value(), 0.001f, "the size is back");
        assertTrue(fps.placed(), "its place is not touched");
        // „Wyśrodkuj w poziomie”
        press(editor, 1, fps.left(sw) + 6, fps.top(sh) + 6);
        mx = fps.left(sw) + 6;
        my = fps.top(sh) + 6;
        press(editor, 0, mx + 42 * s, my + (2 + 22 + 19 + 9) * s);
        assertEquals((sw - fps.scaledW()) / 2f, fps.left(sw), 0.6f, "in the middle, left to right");
        // „Resetuj miejsce”
        mx = fps.left(sw) + 6;
        my = fps.top(sh) + 6;
        press(editor, 1, mx, my);
        press(editor, 0, mx + 42 * s, my + (2 + 22 + 4 * 19 + 9) * s);
        assertFalse(fps.placed(), "back in its stack");
        // „Ukryj” – and a press outside the menu only closes it
        mx = fps.left(sw) + 6;
        my = fps.top(sh) + 6;
        press(editor, 1, mx, my);
        press(editor, 0, sw - 5, sh / 2f - 60);
        assertTrue(fps.enabled(), "a press elsewhere closes the menu, nothing more");
        assertEquals(fps, editor.selected(), "the selection stays");
        press(editor, 1, mx, my);
        press(editor, 0, mx + 42 * s, my + (2 + 22 + 5 * 19 + 9) * s);
        assertFalse(fps.enabled(), "hidden");
        assertNull(editor.selected());
        assertTrue(editor.undo());
        assertTrue(fps.enabled(), "and back with one undo");
        // Esc closes an open menu before it closes the editor
        frame(editor, 0, 0);
        press(editor, 1, fps.left(sw) + 6, fps.top(sh) + 6);
        assertFalse(editor.escape(), "the first Esc only closes the menu");
        assertTrue(editor.escape());
    }

    /** A frame drawn over an empty spot selects several: they move as one, line up and are hidden together. */
    @Test
    void severalElementsAtOnce() throws Exception {
        HudEditorScreen editor = open();
        editor.state.probe = new java.util.HashMap<>();
        Java2DGfx g = frame(editor, 0, 0);
        float sw = g.width(), sh = g.height(), s = Ui.uiScale(g);
        fps.moveTo(60, 60, sw, sh);
        cps.moveTo(100, 90, sw, sh);
        frame(editor, 0, 0);
        Hammer.input().mouseDown(0);
        frame(editor, 40, 45);
        frame(editor, 120, 95);
        frame(editor, 200, 130).save(new File(out, "95-hud-editor-band.png"));
        Hammer.input().mouseUp(0);
        frame(editor, 200, 130);
        assertEquals(java.util.Set.of(fps, cps), editor.group(), "both are in the frame");
        assertNull(editor.selected());
        frame(editor, 0, 0).save(new File(out, "95-hud-editor-group.png"));
        // one is dragged, both go – by the same way
        Hammer.config().hudSnap = false;
        float x = fps.left(sw) + 4, y = fps.top(sh) + 4;
        Hammer.input().mouseDown(0);
        frame(editor, x, y);
        frame(editor, x + 20, y + 10);
        frame(editor, x + 30, y + 15);
        Hammer.input().mouseUp(0);
        frame(editor, x + 30, y + 15);
        assertEquals(90, fps.left(sw), 0.6f);
        assertEquals(130, cps.left(sw), 0.6f);
        assertEquals(105, cps.top(sh), 0.6f);
        assertEquals(2, editor.group().size(), "still together");
        // arrows, and the buttons beside them: one line on the left
        key(editor, Input.KEY_RIGHT, Input.MOD_SHIFT);
        assertEquals(100, fps.left(sw), 0.6f);
        assertEquals(140, cps.left(sw), 0.6f);
        float[] b = editor.state.probe.get("line.left");
        press(editor, 0, (b[0] + b[2] / 2) * s, (b[1] + b[3] / 2) * s);
        assertEquals(fps.left(sw), cps.left(sw), 0.6f, "in one line");
        assertTrue(editor.undo());
        assertEquals(140, cps.left(sw), 0.6f);
        // a click on one of them is that one alone; Ctrl+A is everything, Delete hides it, one undo brings all back
        press(editor, 0, fps.left(sw) + 4, fps.top(sh) + 4);
        assertEquals(fps, editor.selected());
        assertTrue(editor.group().isEmpty());
        key(editor, Input.KEY_A, Input.MOD_CTRL);
        assertEquals(2, editor.group().size());
        key(editor, Input.KEY_DELETE, 0);
        assertFalse(fps.enabled() || cps.enabled());
        assertTrue(editor.undo());
        assertTrue(fps.enabled() && cps.enabled());
    }

    /** „Uporządkuj” moves apart only what lies on each other, by as little as it must. */
    @Test
    void overlappingElementsAreMovedApart() {
        List<float[]> all = List.of(new float[] {100, 100, 80, 20}, new float[] {110, 110, 40, 12}, new float[] {300, 40, 60, 20}, new float[] {600, 340, 60, 30});
        List<Boolean> placed = List.of(true, true, true, true);
        assertArrayEquals(new boolean[] {true, true, false, false}, pl.hammershop.client.module.HudTidy.crossing(all, placed));
        List<float[]> to = pl.hammershop.client.module.HudTidy.apart(all, placed, 640, 360, 2);
        assertNull(to.get(0), "the bigger one stays");
        assertArrayEquals(new float[] {110, 122}, to.get(1), 0.01f, "the small one goes right under it");
        assertNull(to.get(2));
        assertNull(to.get(3), "off the screen is not its business");
        // two that stand in their stacks are left to the stacks
        assertArrayEquals(new boolean[] {false, false, false, false}, pl.hammershop.client.module.HudTidy.crossing(all, List.of(false, false, false, false)));
        // no room at all: nothing is moved
        assertNull(pl.hammershop.client.module.HudTidy.apart(List.of(new float[] {0, 0, 640, 360}, new float[] {10, 10, 40, 12}), List.of(true, true), 640, 360, 2).get(1));

        HudEditorScreen editor = open();
        editor.state.probe = new java.util.HashMap<>();
        Java2DGfx g = frame(editor, 0, 0);
        float sw = g.width(), sh = g.height(), s = Ui.uiScale(g);
        fps.moveTo(60, 60, sw, sh);
        cps.moveTo(66, 64, sw, sh);
        frame(editor, 0, 0);
        float[] b = editor.state.probe.get("tidy");
        press(editor, 0, (b[0] + b[2] / 2) * s, (b[1] + b[3] / 2) * s);
        float[] a = {fps.left(sw), fps.top(sh), fps.scaledW(), fps.scaledH()}, c = {cps.left(sw), cps.top(sh), cps.scaledW(), cps.scaledH()};
        assertFalse(pl.hammershop.client.module.HudTidy.overlap(a, c), "side by side now");
        assertTrue(editor.undo());
        assertEquals(66, cps.left(sw), 0.6f, "one step back");
    }

    /** „Dodaj” switches on an element that is not on the screen; Tab shows the HUD without frames; what moves glides. */
    @Test
    void addingAnElementTheLookWithoutFramesAndTheGlide() throws Exception {
        HudEditorScreen editor = open();
        editor.state.probe = new java.util.HashMap<>();
        cps.setEnabled(false);
        Java2DGfx g = frame(editor, 0, 0);
        float s = Ui.uiScale(g);
        float[] b = editor.state.probe.get("add");
        press(editor, 0, (b[0] + b[2] / 2) * s, (b[1] + b[3] / 2) * s);
        for (int i = 0; i < 5; i++) {
            Thread.sleep(40);
            g = frame(editor, 0, 0);
        }
        g.save(new File(out, "95-hud-editor-add.png"));
        editor.state.probe.keySet().stream().filter(k -> k.startsWith("add.")).findFirst().orElseThrow();
        // (the list may have to be scrolled to it)
        for (int i = 0; i < 60 && !visible(editor, "add.cps"); i++) {
            Hammer.input().scroll(-1);
            frame(editor, (b[0] + 10) * s, (editor.state.probe.get("add.close") == null ? b[1] + 60 : editor.state.probe.get("add.close")[1] + 60) * s);
            Thread.sleep(15);
        }
        b = editor.state.probe.get("add.cps");
        press(editor, 0, (b[0] + b[2] / 2) * s, (b[1] + b[3] / 2) * s);
        assertTrue(cps.enabled(), "on the screen now");
        assertEquals(cps, editor.selected());
        assertFalse(!editor.escape() && !editor.escape(), "Esc closes the list, then the editor");

        // it glides: right after a jump it is still drawn near where it was, a moment later in its place
        frame(editor, 0, 0);
        float sw = g.width(), sh = g.height();
        for (int i = 0; i < 20; i++) {
            frame(editor, 0, 0);
            Thread.sleep(20);
        }
        fps.moveTo(sw - 100, 20, sw, sh);
        frame(editor, 0, 0);
        assertTrue(fps.glideX < -20, "still on its way: " + fps.glideX);
        for (int i = 0; i < 25; i++) {
            Thread.sleep(25);
            frame(editor, 0, 0);
        }
        assertEquals(0, fps.glideX, 0.01f, "there");
        key(editor, Input.KEY_TAB, 0);
        for (int i = 0; i < 12; i++) {
            Thread.sleep(25);
            g = frame(editor, 0, 0);
        }
        g.save(new File(out, "95-hud-editor-peek.png"));
        assertFalse(editor.escape(), "Esc brings the frames back first");
        assertTrue(editor.escape());
        editor.closed();
        assertEquals(1, fps.glideS, 0.001f);
    }

    private static boolean visible(HudEditorScreen editor, String id) {
        float[] r = editor.state.probe.get(id), first = editor.state.probe.get("add.close");
        return r != null && first != null && r[1] > first[1] + 22 && r[1] + r[3] < first[1] + 150;
    }

    @Test
    void picturesOfTheEditor() throws Exception {
        for (Module m : Modules.ALL) m.setEnabled(true);
        Hammer.config().hudGrid = 16;
        Hammer.input().reset();
        HudEditorScreen editor = new HudEditorScreen();
        editor.state.opened = System.nanoTime() - 4_000_000_000L;
        Java2DGfx g = null;
        for (int i = 0; i < 3; i++) {
            g = new Java2DGfx(1920, 1080, 3);
            PreviewTest.fakeWorld(g);
            assertTrue(Hammer.renderScreen(editor, g, 60, 40));
            Thread.sleep(40);
        }
        HudModule coords = (HudModule) Modules.byId("coords");
        float x = coords.left(g.width()) + 5;
        float y = coords.top(g.height()) + 5;
        Hammer.input().mouseDown(0);
        assertTrue(Hammer.renderScreen(editor, g, x, y));
        Hammer.input().mouseUp(0);
        for (int i = 0; i < 6; i++) {
            g = new Java2DGfx(1920, 1080, 3);
            PreviewTest.fakeWorld(g);
            assertTrue(Hammer.renderScreen(editor, g, x, y));
            Thread.sleep(40);
        }
        assertEquals(coords, editor.selected());
        g.save(new File(out, "95-hud-editor-grid-selected.png"));
        // small window, big GUI scale and the smallest one: nothing throws, the panel stays on the screen
        int[][] sizes = {{854, 480, 2}, {1280, 720, 4}, {1920, 1080, 1}, {2560, 1440, 2}};
        for (int[] size : sizes) {
            HudEditorScreen e = new HudEditorScreen();
            e.state.opened = System.nanoTime() - 4_000_000_000L;
            for (int i = 0; i < 3; i++) {
                g = new Java2DGfx(size[0], size[1], size[2]);
                PreviewTest.fakeWorld(g);
                assertTrue(Hammer.renderScreen(e, g, 10, 10));
            }
            g.save(new File(out, "95-hud-editor-" + size[0] + "x" + size[1] + "-gui" + size[2] + ".png"));
            float us = Ui.uiScale(g);
            float[] r = HudEditorScreen.panelRect(g.width() / us, g.height() / us);
            assertTrue(r[0] >= 0 && r[1] >= 0 && r[0] + r[2] <= g.width() / us + 0.01f && r[1] + r[3] <= g.height() / us + 0.01f, "the panel fits the screen at " + size[0] + "x" + size[1]);
        }
    }
}
