package pl.hammershop.client.screens;

import pl.hammershop.client.Hammer;
import pl.hammershop.client.core.Config;
import pl.hammershop.client.core.HudCodes;
import pl.hammershop.client.module.HudHistory;
import pl.hammershop.client.module.HudModule;
import pl.hammershop.client.module.HudShare;
import pl.hammershop.client.module.HudSnap;
import pl.hammershop.client.module.HudTidy;
import pl.hammershop.client.module.Modules;
import pl.hammershop.client.ui.Draw;
import pl.hammershop.client.ui.Font;
import pl.hammershop.client.ui.Glass;
import pl.hammershop.client.ui.Input;
import pl.hammershop.client.ui.Theme;
import pl.hammershop.client.ui.Ui;
import pl.hammershop.client.ui.UiScreen;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * HUD editor – a small design tool over the game. Drag an element where you want it: it catches the screen's edges
 * and centre, the other elements and (when it is on) the grid; lines show what it caught, small numbers how far it is
 * from the screen's edges. Whatever moves glides to its place ({@link HudModule#glideX}). The selected element has a frame
 * with a handle in every corner (drag one to resize it, the opposite corner stays), a badge with its place or size while
 * you work, size buttons beside it and a menu under the right button. A press on an empty spot and a drag selects several
 * at once: they move together and can be put into one line. Arrows move by a pixel (Shift: ten), Ctrl+Z / Ctrl+Y undo and
 * redo every change, G switches the grid, Tab hides the frames for a look at the HUD as it is in the game. „Dodaj” switches
 * on elements that are not on the screen yet, „Uporządkuj” moves apart what lies on each other ({@link HudTidy}). „Kod” gives
 * the whole look away as a short code, and shows a friend's on this very screen before it is taken ({@link HudShare}). Positions
 * are kept as shares of the screen, so the layout fits any window size. The bar with all of this opens where the fewest
 * elements are, can be dragged by any free spot and folded, so an element behind it can always be reached.
 */
public class HudEditorScreen extends UiScreen {
    private static final float FULL_W = 436;
    private static final float FULL_H = 66;
    private static final float FOLD_W = 176;
    private static final float FOLD_H = 30;
    /** The size buttons beside the selected element: −, the size, + and the element's menu (UI units). */
    private static final float TOOLS_W = 116;
    private static final float TOOLS_H = 22;
    /** The grid's steps (GUI pixels); 0 = no grid. */
    public static final int[] GRIDS = {0, 8, 16};
    private static final float MENU_W = 152;
    private static final float MENU_ROW = 19;
    private static final float MENU_HEAD = 22;
    /** A change is one undo step once the layout has been still this long (seconds) – a turned wheel is one step. */
    private static final float SETTLE = 0.35f;

    /** Where the player put the panel (UI units, its top-left; NaN = the middle) and whether it is folded – kept while the game runs. */
    private static float panelX = Float.NaN;
    private static float panelY = Float.NaN;
    /** Where the bar opened by itself: the spot with the fewest elements under it (NaN = not looked for yet). */
    private static float freeX = Float.NaN;
    private static float freeY = Float.NaN;
    private static boolean folded;
    private boolean movingPanel;
    private float panelGrabX;
    private float panelGrabY;

    private HudModule dragging;
    /** Pressed but not moved yet: a plain click only selects, it must not take the module out of its stack. */
    private HudModule pressedOn;
    private float pressX;
    private float pressY;
    /** The module whose size is being edited (clicked last), or null – also while several are selected. */
    private HudModule selected;
    /** Several elements selected together (a frame drawn round them): they move as one. Empty while there is one or none. */
    private final Set<HudModule> group = new LinkedHashSet<>();
    /** The frame being drawn on an empty spot: where it began (UI units), or NaN. */
    private float bandX = Float.NaN;
    private float bandY;
    /** Tab: the HUD as it is in the game, without frames and grid. */
    private boolean peek;
    /** „Dodaj” is open. */
    private boolean adding;
    private float addingAt;
    /** „Kod” is open: what is typed there, the code made here (and the layout it is of), what went wrong. */
    private boolean coding;
    private String typedCode = "";
    private String madeCode;
    private String madeOf = "";
    private String codeError;
    /** What was drawn where in the last frame: {x, y, size} in GUI pixels – what moves glides from there. */
    private final Map<String, float[]> drawn = new HashMap<>();
    private float lastW, lastH, lastMx, lastMy;
    /** The frame of the selection, gliding from one element to the next: how far beside its place it still is (UI units). */
    private float[] frameWas;
    private Object frameOf;
    /** The corner being dragged (0 top-left, 1 top-right, 2 bottom-left, 3 bottom-right), or -1. */
    private int resizing = -1;
    private float resizeFromScale;
    private float resizeFromDistance;
    /** The corner that stays where it is while the opposite one is dragged (GUI pixels). */
    private float pivotX;
    private float pivotY;
    private List<HudSnap.Guide> guides = List.of();

    private final HudHistory history = new HudHistory();
    /** The layout as of the last undo step, and as of the last frame. */
    private HudHistory.State committed;
    private HudHistory.State seen;
    private float changedAt;
    private boolean wasBusy;
    private long lastFrame;

    /** The element whose menu is open (right click or the gear beside it), and where (UI units). */
    private HudModule menuFor;
    private float menuX;
    private float menuY;
    private float menuAt;
    private String status;
    private float statusAt = -10;

    public HudModule selected() {
        return selected;
    }

    /** Makes the selected module bigger (positive) or smaller; other modules keep their size. */
    public void resizeSelected(float delta) {
        if (selected != null) setScale(selected, selected.scale.value() + delta, 20f);
    }

    /** @param steps how many steps a whole 100% has: 20 for the buttons and the wheel, 100 for a dragged corner */
    private static void setScale(HudModule m, float value, float steps) {
        float v = Math.round(Math.max(m.scale.min, Math.min(m.scale.max, value)) * steps) / steps;
        if (Math.abs(v - m.scale.value()) > 0.001f) m.scale.set(v);
    }

    // ───────────── undo / redo ─────────────

    private HudHistory.State now() {
        return HudHistory.capture(Modules.HUD, Hammer.config());
    }

    /** Whatever changed since the last step becomes a step now. */
    private void commit() {
        HudHistory.State now = now();
        history.record(committed, now);
        committed = now;
        seen = now;
    }

    public boolean canUndo() {
        return history.canUndo() || committed != null && !committed.equals(now());
    }

    public boolean canRedo() {
        return history.canRedo();
    }

    /** Takes the last change back; false when there is nothing to take back. */
    public boolean undo() {
        commit();
        HudHistory.State back = history.undo(now());
        if (back == null) return false;
        restore(back);
        return true;
    }

    public boolean redo() {
        commit();
        HudHistory.State again = history.redo(now());
        if (again == null) return false;
        restore(again);
        return true;
    }

    private void restore(HudHistory.State state) {
        HudHistory.apply(state, Modules.HUD, Hammer.config());
        committed = now();
        seen = committed;
        if (selected != null && !selected.enabled()) selected = null;
        group.removeIf(m -> !m.enabled());
        menuFor = null;
    }

    /** Once a frame: a change that has settled (no button held, nothing dragged) becomes one undo step. */
    private void track(Ui ui) {
        long clock = System.nanoTime();
        HudHistory.State now = now();
        // the first frame, or back from the module panel: what happened meanwhile is not the editor's to undo
        if (committed == null || lastFrame != 0 && clock - lastFrame > 2_000_000_000L) {
            committed = now;
            seen = now;
        }
        lastFrame = clock;
        if (!now.equals(seen)) changedAt = ui.time;
        seen = now;
        // a held button is one change (a dragged slider); keys and the wheel are one once they have been still a moment
        boolean busy = ui.down || dragging != null || resizing >= 0;
        if (!busy && !now.equals(committed) && (wasBusy || ui.time - changedAt >= SETTLE)) {
            history.record(committed, now);
            committed = now;
        }
        wasBusy = busy;
    }

    private void say(String text, Ui ui) {
        status = text;
        statusAt = ui.time;
    }

    // ───────────── what the menu and the keys do ─────────────

    /** Moves an element by whole GUI pixels (the arrow keys); it leaves its stack like a dragged one. */
    public void nudge(HudModule m, float dx, float dy, float sw, float sh) {
        float x = Math.max(0, Math.min(Math.max(0, sw - m.scaledW()), Math.round(m.left(sw)) + dx));
        float y = Math.max(0, Math.min(Math.max(0, sh - m.scaledH()), Math.round(m.top(sh)) + dy));
        m.moveTo(x, y, sw, sh);
    }

    private void hide(List<HudModule> all, Ui ui) {
        commit();
        for (HudModule m : all) {
            m.setEnabled(false);
            if (selected == m) selected = null;
        }
        group.clear();
        say(all.size() == 1 ? Hammer.t("editor.status.hidden", all.get(0).name()) : Hammer.t("editor.status.hidden_many", all.size()), ui);
    }

    private static int gridIndex() {
        int g = Hammer.config().hudGrid;
        for (int i = 0; i < GRIDS.length; i++) if (GRIDS[i] == g) return i;
        return 0;
    }

    private static void nextGrid() {
        Config cfg = Hammer.config();
        cfg.hudGrid = GRIDS[(gridIndex() + 1) % GRIDS.length];
        cfg.markDirty();
    }

    @Override
    public void closed() {
        HudShare.cancel(); // (left in the middle of a look at a code: it is not taken)
        HudCodes.forget();
        for (HudModule m : Modules.HUD) m.still();
        drawn.clear();
        Hammer.config().saveIfDirty();
    }

    @Override
    public boolean blursWorld() {
        return false; // you place the HUD over the game you see
    }

    @Override
    public boolean escape() {
        // Esc closes what is open on top first: a code's layout, the element's menu, „Dodaj”, „Kod”, the look without frames, a selection of several
        if (HudShare.trying()) leaveCode(false);
        else if (menuFor != null) menuFor = null;
        else if (adding) adding = false;
        else if (coding) coding = false;
        else if (peek) peek = false;
        else if (!group.isEmpty()) group.clear();
        else return true;
        return false;
    }

    /** The elements the next move is for: all of the selection, or the one. */
    private List<HudModule> chosen() {
        return !group.isEmpty() ? new ArrayList<>(group) : selected != null ? List.of(selected) : List.of();
    }

    /** {x, y, w, h} round all of these (GUI pixels). */
    private static float[] round(List<HudModule> all, float sw, float sh) {
        float x0 = Float.MAX_VALUE, y0 = Float.MAX_VALUE, x1 = -Float.MAX_VALUE, y1 = -Float.MAX_VALUE;
        for (HudModule m : all) {
            x0 = Math.min(x0, m.left(sw));
            y0 = Math.min(y0, m.top(sh));
            x1 = Math.max(x1, m.left(sw) + m.scaledW());
            y1 = Math.max(y1, m.top(sh) + m.scaledH());
        }
        return new float[] {x0, y0, x1 - x0, y1 - y0};
    }

    private static boolean here(HudModule m) {
        return m.enabled() && m.w > 0;
    }

    /** What is being moved and where every one of them stood when it began ({x, y}, GUI pixels). */
    private final Map<HudModule, float[]> moved = new HashMap<>();
    private float[] movedBox = {0, 0, 0, 0};

    @Override
    public void render(Ui ui) {
        Draw d = ui.d;
        Config cfg = Hammer.config();
        boolean inWorld = Hammer.game().inWorld();
        float peekA = ui.anim("peek", peek ? 1f : 0f, 13f), edit = 1f - peekA;
        if (inWorld) Backdrop.dim(ui, 0.32f * (0.15f + 0.85f * edit));
        else Backdrop.menu(ui, false);

        float s = d.scale(); // UI units → GUI pixels
        float sw = d.g.width();
        float sh = d.g.height();
        float mx = ui.mx * s;
        float my = ui.my * s;
        if (HudShare.trying()) {
            tried(ui, sw, sh, s);
            return;
        }
        track(ui);
        Hammer.arrangeHud(d, sw, sh, true); // (what glides must know where its stack wants it now)
        if (selected != null && !here(selected)) selected = null;
        if (menuFor != null && !here(menuFor)) menuFor = null;
        group.removeIf(m -> !here(m));
        if (group.size() == 1) {
            selected = group.iterator().next();
            group.clear();
        }
        if (frames < 2) findSpot(ui, sw, sh, s);
        frames++;

        // ── keys ──
        if (dragging == null && resizing < 0 && !coding) { // (while „Kod” is open the keys are for its field)
            int z = ui.keyMods(Input.KEY_Z);
            int y = ui.keyMods(Input.KEY_Y);
            boolean redoKey = y >= 0 && (y & Input.MOD_CTRL) != 0 || z >= 0 && (z & Input.MOD_CTRL) != 0 && (z & Input.MOD_SHIFT) != 0;
            boolean undoKey = !redoKey && z >= 0 && (z & Input.MOD_CTRL) != 0;
            if (undoKey) say(Hammer.t(undo() ? "editor.status.undone" : "editor.status.nothing"), ui);
            if (redoKey) say(Hammer.t(redo() ? "editor.status.redone" : "editor.status.nothing_redo"), ui);
            if (ui.keyPressed(Input.KEY_TAB)) {
                peek = !peek;
                adding = false;
                menuFor = null;
            }
            if (ui.keyPressed(Input.KEY_G)) {
                nextGrid();
                say(gridText(Hammer.config()), ui);
            }
            int all = ui.keyMods(Input.KEY_A);
            if (all >= 0 && (all & Input.MOD_CTRL) != 0) {
                group.clear();
                for (HudModule m : Modules.HUD) if (here(m)) group.add(m);
                selected = null;
                menuFor = null;
            }
            List<HudModule> on = chosen();
            if (!on.isEmpty()) {
                int[][] arrows = {{Input.KEY_LEFT, -1, 0}, {Input.KEY_RIGHT, 1, 0}, {Input.KEY_UP, 0, -1}, {Input.KEY_DOWN, 0, 1}};
                for (int[] a : arrows) {
                    int mods = ui.keyMods(a[0]);
                    if (mods < 0) continue;
                    int step = ui.keyCount(a[0]) * ((mods & Input.MOD_SHIFT) != 0 ? 10 : 1);
                    if (on.size() == 1) nudge(on.get(0), a[1] * step, a[2] * step, sw, sh);
                    else shift(on, a[1] * step, a[2] * step, sw, sh);
                    menuFor = null;
                }
                if (ui.keyPressed(Input.KEY_DELETE)) hide(on, ui);
            }
        }

        // The bar (drawn last) – its place is needed first, so it can take clicks before the elements.
        float pw = folded ? FOLD_W : FULL_W;
        float ph = folded ? FOLD_H : FULL_H;
        float foldShift = folded ? (FULL_W - FOLD_W) / 2f : 0; // the folded bar sits centred where the open one's top was
        carry(ui, foldShift);
        float[] pr = panelRect(ui.w, ui.h);
        float px = pr[0];
        float py = pr[1];
        boolean banding = !Float.isNaN(bandX);
        boolean working = dragging != null || resizing >= 0 || banding && Math.hypot(ui.mx - bandX, ui.my - bandY) > 4;

        // ── what lies on top takes the mouse before anything under it: the element's menu, „Dodaj” ──
        boolean overMenu = false;
        List<String[]> items = menuFor != null ? menuItems(menuFor) : List.of();
        float menuH = MENU_HEAD + items.size() * MENU_ROW + 4;
        if (menuFor != null) {
            menuX = Math.max(2, Math.min(ui.w - MENU_W - 2, menuX));
            menuY = Math.max(2, Math.min(ui.h - menuH - 2, menuY));
            overMenu = ui.mx >= menuX && ui.mx < menuX + MENU_W && ui.my >= menuY && ui.my < menuY + menuH;
            if (ui.pressed || ui.rightPressed) {
                HudModule target = menuFor;
                if (ui.pressed && overMenu) {
                    int row = (int) Math.floor((ui.my - menuY - MENU_HEAD) / MENU_ROW);
                    if (row >= 0 && row < items.size() && !"off".equals(items.get(row)[2])) {
                        menuFor = null;
                        ui.pressed = false;
                        Hammer.platform().clickSound();
                        if (menuAction(items.get(row)[0], target, ui, sw, sh)) return;
                    }
                } else if (!overMenu) {
                    menuFor = null; // a press anywhere else closes it (a right press may open another one below)
                    if (ui.pressed) ui.pressed = false;
                }
                if (overMenu) {
                    ui.pressed = false;
                    ui.rightPressed = false;
                }
            }
        }
        float[] ar = coding ? codeRect(ui, pr) : addRect(ui, pr);
        boolean overAdd = (adding || coding) && ui.mx >= ar[0] && ui.mx < ar[0] + ar[2] && ui.my >= ar[1] && ui.my < ar[1] + ar[3];
        boolean overPanel = movingPanel || !peek && !working && !overMenu && !overAdd && ui.hover(px, py, pw, ph);
        if ((adding || coding) && (ui.pressed || ui.rightPressed) && !overAdd && !overPanel && !overMenu) {
            adding = coding = false; // (a press beside it closes it, and does nothing else)
            ui.pressed = ui.rightPressed = false;
        }
        boolean covered = overPanel || overAdd || overMenu;

        // The selected element: its rectangle (GUI pixels), its size buttons (UI units) and the corner handles.
        float selX = 0;
        float selY = 0;
        float selW = 0;
        float selH = 0;
        float[] tools = null;
        boolean overTools = false;
        int overHandle = -1;
        if (selected != null && !peek) {
            selX = selected.left(sw);
            selY = selected.top(sh);
            selW = selected.scaledW();
            selH = selected.scaledH();
            tools = beside(ui, selX / s, selY / s, selW / s, selH / s, TOOLS_W);
        } else if (!group.isEmpty() && !peek) {
            float[] all = round(chosen(), sw, sh);
            tools = beside(ui, all[0] / s, all[1] / s, all[2] / s, all[3] / s, GROUP_W);
        }
        if (tools != null) {
            overTools = !working && !overMenu && !overAdd && ui.hover(tools[0], tools[1], tools[2], TOOLS_H);
            if (selected != null && !working && !overTools && !covered) overHandle = handleAt(ui.mx, ui.my, selX / s, selY / s, selW / s, selH / s);
        }
        if (ui.pressed && overHandle >= 0) {
            commit();
            resizing = overHandle;
            resizeFromScale = selected.scale.value();
            // the opposite corner is the one that stays
            pivotX = overHandle == 0 || overHandle == 2 ? selX + selW : selX;
            pivotY = overHandle == 0 || overHandle == 1 ? selY + selH : selY;
            resizeFromDistance = Math.max(6f, (float) Math.hypot(mx - pivotX, my - pivotY));
            ui.pressed = false;
        }
        if (resizing >= 0) {
            if (!ui.down || selected == null) {
                resizing = -1;
                cfg.markDirty();
                commit(); // one resize, one step back
            } else {
                setScale(selected, resizeFromScale * (float) Math.hypot(mx - pivotX, my - pivotY) / resizeFromDistance, 100f);
                if (selected.placed()) {
                    // a placed element keeps the opposite corner where it was; one in a stack is put by its stack
                    float[] at = HudSnap.keepCorner(resizing, pivotX, pivotY, selected.scaledW(), selected.scaledH());
                    selected.moveTo(Math.max(0, at[0]), Math.max(0, at[1]), sw, sh);
                }
            }
        }

        HudModule hover = null;
        if (!covered && !overTools && overHandle < 0 && resizing < 0 && !banding) {
            for (int i = Modules.HUD.size() - 1; i >= 0; i--) {
                HudModule m = Modules.HUD.get(i);
                if (!here(m)) continue;
                float x = m.left(sw);
                float y = m.top(sh);
                // (a small element that lies on a large one – the words of a song, the title – is the one that is meant)
                if (mx >= x && mx < x + m.scaledW() && my >= y && my < y + m.scaledH()
                        && (hover == null || m.scaledW() * m.scaledH() < hover.scaledW() * hover.scaledH() * 0.8f)) hover = m;
            }
        }
        if (ui.pressed && hover != null) {
            pressedOn = hover;
            peek = false;
            if (!group.contains(hover)) {
                group.clear();
                selected = hover;
            }
            pressX = mx;
            pressY = my;
            ui.pressed = false;
        } else if (ui.pressed && !covered && !overTools) {
            // an empty spot: the selection goes, and a frame can be drawn round several
            selected = null;
            group.clear();
            peek = false;
            bandX = ui.mx;
            bandY = ui.my;
        }
        if (pressedOn != null && dragging == null && ui.down && Math.hypot(mx - pressX, my - pressY) > 3) {
            commit();
            dragging = pressedOn;
            List<HudModule> all = chosen();
            moved.clear();
            for (HudModule m : all) moved.put(m, new float[] {m.left(sw), m.top(sh)});
            movedBox = round(all, sw, sh);
        }
        if (!ui.down) {
            // a plain click on one of several: now it is that one
            if (pressedOn != null && dragging == null && group.contains(pressedOn)) {
                selected = pressedOn;
                group.clear();
            }
            pressedOn = null;
            if (dragging != null) {
                dragging = null;
                moved.clear();
                guides = List.of();
                cfg.markDirty();
                commit(); // one drag, one step back
            }
            if (banding) {
                float x0 = Math.min(bandX, ui.mx) * s, x1 = Math.max(bandX, ui.mx) * s, y0 = Math.min(bandY, ui.my) * s, y1 = Math.max(bandY, ui.my) * s;
                if (x1 - x0 > 3 * s || y1 - y0 > 3 * s) {
                    for (HudModule m : Modules.HUD) if (here(m) && m.left(sw) < x1 && m.left(sw) + m.scaledW() > x0 && m.top(sh) < y1 && m.top(sh) + m.scaledH() > y0) group.add(m);
                }
                bandX = Float.NaN;
                banding = false;
            }
        }
        if (dragging != null) drag(mx - pressX, my - pressY, sw, sh);
        if (ui.scroll != 0 && hover != null) {
            setScale(hover, hover.scale.value() + (ui.scroll > 0 ? 0.05f : -0.05f), 20f);
            ui.scroll = 0;
        }
        if (ui.rightPressed && hover != null) {
            selected = hover;
            group.clear();
            peek = false;
            openMenu(hover, ui.mx + 2, ui.my + 2, ui);
            ui.rightPressed = false;
        }
        glide(ui, sw, sh, mx - lastMx, my - lastMy);
        lastMx = mx;
        lastMy = my;

        // ── the HUD itself, in GUI pixels: the grid, the centre lines and every element (after the mouse was handled,
        // so a dragged element and its frame move in the same frame) ──
        d.push();
        d.scale(1f / s);
        float gridShow = ui.anim("grid", cfg.hudGrid > 0 ? 1f : 0f, 12f) * edit;
        int grid = cfg.hudGrid > 0 ? cfg.hudGrid : lastGrid;
        if (cfg.hudGrid > 0) lastGrid = cfg.hudGrid;
        float busy = ui.anim("busy", dragging != null ? 1f : 0f, 14f);
        if (gridShow > 0.02f && grid > 0) grid(d, grid, sw, sh, s, gridShow * (0.6f + 0.4f * busy));
        if (busy * edit > 0.02f) {
            // the centre lines, only while something is on its way
            float line = Math.max(0.5f, s * 0.5f);
            d.fill(sw / 2f - line / 2, 0, line, sh, Draw.alpha(0xFFFFFFFF, 0.13f * busy * edit));
            d.fill(0, sh / 2f - line / 2, sw, line, Draw.alpha(0xFFFFFFFF, 0.13f * busy * edit));
        }
        Hammer.drawHud(d, true);
        d.pop();

        // ── frames, names, handles and guides, in UI units (the same size on the screen at any GUI scale) ──
        List<HudModule> shown = new ArrayList<>();
        List<float[]> rects = new ArrayList<>();
        List<Boolean> byHand = new ArrayList<>();
        for (HudModule m : Modules.HUD) {
            if (!here(m)) continue;
            shown.add(m);
            rects.add(new float[] {m.left(sw), m.top(sh), m.scaledW(), m.scaledH()});
            byHand.add(m.placed());
        }
        boolean[] crossing = HudTidy.crossing(rects, byHand);
        int crossed = 0;
        for (boolean c : crossing) if (c) crossed++;
        float bx0 = Math.min(bandX, ui.mx) * s, bx1 = Math.max(bandX, ui.mx) * s, by0 = Math.min(bandY, ui.my) * s, by1 = Math.max(bandY, ui.my) * s;
        if (edit > 0.02f) {
            for (int i = 0; i < shown.size(); i++) {
                HudModule m = shown.get(i);
                float[] r = seen(m, sw, sh, s);
                boolean caught = banding && working && r[0] * s < bx1 && (r[0] + r[2]) * s > bx0 && r[1] * s < by1 && (r[1] + r[3]) * s > by0;
                boolean one = m == selected || group.contains(m) || caught;
                boolean hot = m == hover || m == menuFor || caught;
                float a = ui.hoverAnim("el." + m.id, hot || one);
                m.meant = a;
                if (m == selected) continue;
                // at rest only its corners are marked, so the HUD can be seen; under the mouse the whole of it
                int idle = crossing[i] ? Theme.WARN : 0xFFFFFFFF;
                float quiet = (crossing[i] ? 0.85f : 0.42f) * (1 - a) * edit * (1 - 0.6f * busy);
                if (quiet > 0.02f) corners(d, r[0] - 1.5f, r[1] - 1.5f, r[2] + 3, r[3] + 3, Draw.alpha(idle, quiet));
                if (a > 0.02f) {
                    d.rrect(r[0] - 2, r[1] - 2, r[2] + 4, r[3] + 4, 4.5f, Draw.alpha(Theme.accent(), 0.09f * a * edit));
                    d.frame(r[0] - 2, r[1] - 2, r[2] + 4, r[3] + 4, 4.5f, 1f, Draw.alpha(Theme.accentLight(), 0.9f * a * edit));
                }
                // a name plate over what the mouse is on (the selected one says its name on the frame)
                if (hot && !working && group.isEmpty()) label(d, ui, m.name() + percent(m), r[0], r[1], r[2], r[3], a * edit, false);
            }
        }
        Object framed = selected != null ? selected : !group.isEmpty() ? group : null;
        if (framed != null && edit > 0.02f) {
            float[] at = selected != null ? seen(selected, sw, sh, s) : null;
            if (at == null) {
                float x0 = 9e9f, y0 = 9e9f, x1 = -9e9f, y1 = -9e9f;
                for (HudModule m : group) {
                    float[] r = seen(m, sw, sh, s);
                    x0 = Math.min(x0, r[0]);
                    y0 = Math.min(y0, r[1]);
                    x1 = Math.max(x1, r[0] + r[2]);
                    y1 = Math.max(y1, r[1] + r[3]);
                }
                at = new float[] {x0 - 3, y0 - 3, x1 - x0 + 6, y1 - y0 + 6};
            }
            selection(ui, framed, at, edit, overHandle, sw, sh);
        } else {
            frameOf = null;
            frameWas = null;
        }
        if (dragging != null) lines(ui, sw, sh, s);
        if (banding && working) {
            float x = Math.min(bandX, ui.mx), y = Math.min(bandY, ui.my), w = Math.abs(ui.mx - bandX), h = Math.abs(ui.my - bandY);
            d.rrect(x, y, w, h, 3, Draw.alpha(Theme.accent(), 0.14f));
            d.frame(x, y, w, h, 3, 1f, Draw.alpha(Theme.accentLight(), 0.95f));
        }

        d.g.above(); // (the editor's own things over the server's title and the items of the HUD, also on older versions)

        // the buttons beside the selection (hidden while it is being moved)
        if (tools != null && !working) {
            float tx = tools[0], ty = tools[1];
            sheet(d, tx, ty, tools[2], TOOLS_H, 8);
            if (selected != null) {
                if (ui.button("size.minus", "-", null, tx + 2, ty + 2, 24, TOOLS_H - 4, Ui.Style.GHOST, selected.scale.value() > selected.scale.min + 0.001f)) resizeSelected(-0.05f);
                d.textCentered(Math.round(selected.scale.value() * 100) + "%", tx + 46, ty + (TOOLS_H - d.lineHeight(8.5f, Font.BOLD)) / 2f, 8.5f, Theme.accentLight(), Font.BOLD);
                if (ui.button("size.plus", "+", null, tx + 66, ty + 2, 24, TOOLS_H - 4, Ui.Style.GHOST, selected.scale.value() < selected.scale.max - 0.001f)) resizeSelected(0.05f);
                d.fill(tx + 91.5f, ty + 5, 0.75f, TOOLS_H - 10, Theme.LINE);
                if (toolIcon(ui, "size.menu", "menu", tx + 94, ty + 2, TOOLS_H - 4, Hammer.t("editor.menu_tip"), menuFor == selected)) {
                    if (menuFor == selected) menuFor = null;
                    else openMenu(selected, tx, ty + TOOLS_H + 4, ui);
                }
            } else {
                String[] ways = {"left", "middle", "right", "top", "bottom"};
                for (int i = 0; i < ways.length; i++) {
                    float x = tx + 2 + i * 20;
                    if (toolIcon(ui, "line." + ways[i], null, x, ty + 2, TOOLS_H - 4, Hammer.t("editor.line." + ways[i]), false)) line(ways[i], sw, sh);
                    lineIcon(d, ways[i], x + 4, ty + 6, TOOLS_H - 12);
                }
                d.fill(tx + 103.5f, ty + 5, 0.75f, TOOLS_H - 10, Theme.LINE);
                if (toolIcon(ui, "line.hide", "hidden", tx + 106, ty + 2, TOOLS_H - 4, Hammer.t("editor.menu.hide"), false)) hide(chosen(), ui);
            }
        }

        if (bar(ui, px, py, pw, ph, working, edit, crossed, rects, byHand, shown, sw, sh)) return;
        if (adding) addList(ui, ar);
        if (coding) codeSheet(ui, ar, sh);
        if (menuFor != null) menu(ui, items, menuH);
    }

    private int frames;
    private int lastGrid = GRIDS[1];
    /** The buttons beside several selected elements (UI units). */
    private static final float GROUP_W = 126;

    // ───────────── everything that moves, glides ─────────────

    /**
     * Where every element is drawn this moment. One that stands somewhere else than in the last frame – caught by a line, put
     * back by Ctrl+Z, moved aside by its stack, just switched on – glides there from where it was; one under the mouse follows
     * the mouse itself.
     */
    private void glide(Ui ui, float sw, float sh, float dx, float dy) {
        boolean jump = !Hammer.animations() || sw != lastW || sh != lastH;
        lastW = sw;
        lastH = sh;
        float slow = (float) Math.exp(-ui.dt * 15), quick = (float) Math.exp(-ui.dt * 26);
        for (HudModule m : Modules.HUD) {
            if (!here(m)) {
                m.still();
                drawn.remove(m.id);
                continue;
            }
            float x = m.left(sw), y = m.top(sh), size = m.size();
            float[] was = drawn.get(m.id);
            boolean held = dragging != null && moved.containsKey(m), shaped = resizing >= 0 && m == selected;
            if (was == null && !jump && frames > 2) was = new float[] {x + m.scaledW() * 0.2f, y + m.scaledH() * 0.2f, size * 0.6f}; // it grows out of its middle
            if (jump || was == null || shaped) m.still();
            else {
                float k = held ? quick : slow;
                m.glideX = settle((was[0] + (held ? dx : 0) - x) * k);
                m.glideY = settle((was[1] + (held ? dy : 0) - y) * k);
                m.glideS = 1 + (was[2] / Math.max(0.01f, size) - 1) * quick;
                if (Math.abs(m.glideS - 1) < 0.002f) m.glideS = 1;
            }
            drawn.put(m.id, new float[] {x + m.glideX, y + m.glideY, size * m.glideS});
        }
    }

    private static float settle(float v) {
        return Math.abs(v) < 0.05f ? 0 : v;
    }

    /** The rectangle an element is seen in right now (UI units). */
    private static float[] seen(HudModule m, float sw, float sh, float s) {
        return new float[] {(m.left(sw) + m.glideX) / s, (m.top(sh) + m.glideY) / s, m.scaledW() * m.glideS / s, m.scaledH() * m.glideS / s};
    }

    /** Moves several by the same step; none of them leaves the screen. */
    private static void shift(List<HudModule> all, float dx, float dy, float sw, float sh) {
        float[] box = round(all, sw, sh);
        dx = Math.max(-box[0], Math.min(sw - box[0] - box[2], dx));
        dy = Math.max(-box[1], Math.min(sh - box[1] - box[3], dy));
        Map<HudModule, float[]> to = new HashMap<>();
        for (HudModule m : all) to.put(m, new float[] {m.left(sw) + dx, m.top(sh) + dy});
        for (Map.Entry<HudModule, float[]> e : to.entrySet()) e.getKey().moveTo(e.getValue()[0], e.getValue()[1], sw, sh);
    }

    /** Puts the selected ones into one line: their left, right, upper or lower edges, or their middles. */
    private void line(String way, float sw, float sh) {
        commit();
        List<HudModule> all = chosen();
        float[] box = round(all, sw, sh);
        Map<HudModule, float[]> to = new HashMap<>();
        for (HudModule m : all) {
            float x = m.left(sw), y = m.top(sh);
            switch (way) {
                case "left" -> x = box[0];
                case "middle" -> x = box[0] + (box[2] - m.scaledW()) / 2;
                case "right" -> x = box[0] + box[2] - m.scaledW();
                case "top" -> y = box[1];
                default -> y = box[1] + box[3] - m.scaledH();
            }
            to.put(m, new float[] {x, y});
        }
        for (Map.Entry<HudModule, float[]> e : to.entrySet()) e.getKey().moveTo(e.getValue()[0], e.getValue()[1], sw, sh);
        commit();
    }

    /** Three bars against a line. */
    private static void lineIcon(Draw d, String way, float x, float y, float size) {
        int c = Theme.TEXT;
        float t = 1.6f, gap = (size - 3 * t) / 2;
        float[] wide = {size * 0.95f, size * 0.55f, size * 0.75f};
        for (int i = 0; i < 3; i++) {
            float w = wide[i], o = i * (t + gap);
            switch (way) {
                case "left" -> d.rrect(x + 1.6f, y + o, w - 1.6f, t, 0.8f, c);
                case "middle" -> d.rrect(x + (size - w) / 2, y + o, w, t, 0.8f, c);
                case "right" -> d.rrect(x + size - w, y + o, w - 1.6f, t, 0.8f, c);
                case "top" -> d.rrect(x + o, y + 1.6f, t, w - 1.6f, 0.8f, c);
                default -> d.rrect(x + o, y + size - w, t, w - 1.6f, 0.8f, c);
            }
        }
        int edge = Theme.accentLight();
        switch (way) {
            case "left" -> d.fill(x - 0.4f, y - 1, 1, size + 2, edge);
            case "middle" -> d.fill(x + size / 2 - 0.5f, y - 1.5f, 1, size + 3, Draw.alpha(edge, 0.85f));
            case "right" -> d.fill(x + size - 0.6f, y - 1, 1, size + 2, edge);
            case "top" -> d.fill(x - 1, y - 0.4f, size + 2, 1, edge);
            default -> d.fill(x - 1, y + size - 0.6f, size + 2, 1, edge);
        }
    }

    // ───────────── what is drawn over the elements ─────────────

    /** The grid: hair-thin lines, every fourth a little stronger – to line things up by, not to look at. */
    private static void grid(Draw d, int step, float sw, float sh, float s, float show) {
        float line = Math.max(0.34f, s * 0.34f);
        int n = 0;
        for (float x = step; x < sw; x += step, n++) d.fill(x - line / 2, 0, line, sh, Draw.alpha(0xFFFFFFFF, (n % 4 == 3 ? 0.24f : 0.10f) * show));
        n = 0;
        for (float y = step; y < sh; y += step, n++) d.fill(0, y - line / 2, sw, line, Draw.alpha(0xFFFFFFFF, (n % 4 == 3 ? 0.24f : 0.10f) * show));
    }

    /** The four corners of a rectangle, marked. */
    private static void corners(Draw d, float x, float y, float w, float h, int argb) {
        float l = Math.min(6, Math.min(w, h) * 0.32f), t = 0.9f;
        for (int i = 0; i < 4; i++) {
            boolean right = i % 2 == 1, low = i > 1;
            float cx = right ? x + w : x, cy = low ? y + h : y;
            d.fill(right ? cx - l : cx, low ? cy - t : cy, l, t, argb);
            d.fill(right ? cx - t : cx, low ? cy - l : cy + t, t, l - t, argb);
        }
    }

    /** The frame of what is selected, its handles (one element) and the badge. at: {x, y, w, h}, UI units. */
    private void selection(Ui ui, Object of, float[] at, float show, int overHandle, float sw, float sh) {
        Draw d = ui.d;
        // from one element to the next the frame glides; it never lags behind one that moves
        if (frameOf != of && frameWas != null && Hammer.animations()) frameOff = new float[] {frameWas[0] - at[0], frameWas[1] - at[1], frameWas[2] - at[2], frameWas[3] - at[3]};
        frameOf = of;
        float k = (float) Math.exp(-ui.dt * 20);
        float[] r = new float[4];
        for (int i = 0; i < 4; i++) {
            frameOff[i] = Hammer.animations() ? settle(frameOff[i] * k) : 0;
            r[i] = at[i] + frameOff[i];
        }
        frameWas = r;
        float x = r[0], y = r[1], w = r[2], h = r[3], pulse = 0.5f + 0.5f * (float) Math.sin(ui.time * 3.2f);
        // (a soft light, so faint inside that the element keeps its own colours)
        d.shadow(x - 1, y - 1, w + 2, h + 2, 8 + 2 * pulse, Draw.alpha(Theme.accent(), (selected != null ? 0.17f + 0.07f * pulse : 0.07f) * show));
        d.frame(x - 2.75f, y - 2.75f, w + 5.5f, h + 5.5f, 5, 1.5f, Draw.alpha(Theme.accentLight(), show));
        d.frame(x - 1.25f, y - 1.25f, w + 2.5f, h + 2.5f, 3.5f, 0.6f, Draw.alpha(0xFFFFFFFF, 0.75f * show));
        if (selected != null) {
            for (int i = 0; i < 4; i++) {
                float hx = i % 2 == 0 ? x - 2 : x + w + 2, hy = i < 2 ? y - 2 : y + h + 2;
                float g = ui.anim("handle." + i, i == overHandle || i == resizing ? 1f : 0f, 22f), size = 3.1f + 1.5f * g;
                if (g > 0.02f) d.glow(hx, hy, 11, Draw.alpha(Theme.accentLight(), 0.6f * g * show));
                d.circle(hx, hy, size + 1.1f, Draw.alpha(0xFF140E08, 0.8f * show));
                d.circle(hx, hy, size, Draw.alpha(0xFFFFFFFF, show));
                d.circle(hx, hy, size - 1.4f, Draw.alpha(Draw.mix(Theme.accent(), Theme.accentLight(), g), show));
            }
        }
        // what you are doing right now: where it is while it moves, how big while it grows
        String badge = selected == null ? Hammer.t("editor.badge.many", group.size())
                : dragging != null ? Hammer.t("editor.badge.pos", Math.round(selected.left(sw)), Math.round(selected.top(sh)))
                : resizing >= 0 ? Hammer.t("editor.badge.size", Math.round(selected.scale.value() * 100), Math.round(selected.scaledW()), Math.round(selected.scaledH()))
                : selected.name() + percent(selected);
        label(d, ui, badge, x, y, w, h, show, true);
    }

    private float[] frameOff = {0, 0, 0, 0};

    /** While something is dragged: the lines that caught it, and how far it is from the nearer edges of the screen. */
    private void lines(Ui ui, float sw, float sh, float s) {
        Draw d = ui.d;
        for (HudSnap.Guide g : guides) {
            int c = g.kind() == HudSnap.Kind.CENTER ? Theme.accentLight() : Theme.accent();
            float at = g.at() / s, from = g.from() / s, to = g.to() / s;
            if (g.vertical()) {
                d.fill(at - 2f, from, 4, to - from, Draw.alpha(c, 0.18f));
                d.fill(at - 0.5f, from, 1, to - from, c);
            } else {
                d.fill(from, at - 2f, to - from, 4, Draw.alpha(c, 0.18f));
                d.fill(from, at - 0.5f, to - from, 1, c);
            }
            if (g.kind() == HudSnap.Kind.ELEMENT) {
                d.circle(g.vertical() ? at : from, g.vertical() ? from : at, 2.2f, c);
                d.circle(g.vertical() ? at : to, g.vertical() ? to : at, 2.2f, c);
            }
        }
        float[] box = round(chosen(), sw, sh);
        float x = box[0], y = box[1], w = box[2], h = box[3];
        boolean right = x + w / 2 > sw / 2, low = y + h / 2 > sh / 2;
        int far = Math.round(right ? sw - x - w : x), deep = Math.round(low ? sh - y - h : y);
        float my = (y + h / 2) / s, mx = (x + w / 2) / s;
        if (far > 6) gap(d, true, right ? (x + w) / s + 4 : 0, my, (right ? sw / s : x / s - 4), far);
        if (deep > 6) gap(d, false, mx, low ? (y + h) / s + 4 : 0, (low ? sh / s : y / s - 4), deep);
    }

    /** A thin line from (x, y) to `to`, across or down, with its length (GUI pixels) in the middle. */
    private static void gap(Draw d, boolean across, float x, float y, float to, int pixels) {
        float long_ = to - (across ? x : y);
        if (long_ < 12) return;
        int c = 0x8CFFFFFF;
        for (float at = 0; at < long_; at += 5) {
            float part = Math.min(3, long_ - at);
            if (across) d.fill(x + at, y - 0.35f, part, 0.7f, c);
            else d.fill(x - 0.35f, y + at, 0.7f, part, c);
        }
        String text = String.valueOf(pixels);
        float w = d.textWidth(text, 6.8f, Font.BOLD) + 7, cx = across ? x + long_ / 2 : x, cy = across ? y : y + long_ / 2;
        if (long_ < (across ? w + 6 : 20)) return;
        d.rrect(cx - w / 2, cy - 5.5f, w, 11, 5.5f, 0xE6140E08);
        d.textIn(text, cx - w / 2 + 3.5f, cy - 5.5f, 11, 6.8f, 0xFFFFFFFF, Font.BOLD);
    }

    private static String percent(HudModule m) {
        return Math.abs(m.scale.value() - 1f) > 0.004f ? "  " + Math.round(m.scale.value() * 100) + "%" : "";
    }

    /** Which corner handle of the frame (x, y, w, h in UI units) is under the mouse: 0 … 3, or -1. */
    private static int handleAt(float mx, float my, float x, float y, float w, float h) {
        // the handles reach mostly outwards, so even a tiny element keeps a middle to grab it by
        float inX = Math.min(4f, w / 4f);
        float inY = Math.min(4f, h / 4f);
        float out = 6.5f;
        boolean left = mx >= x - out && mx < x + inX;
        boolean right = mx >= x + w - inX && mx < x + w + out;
        boolean top = my >= y - out && my < y + inY;
        boolean bottom = my >= y + h - inY && my < y + h + out;
        if (top && left) return 0;
        if (top && right) return 1;
        if (bottom && left) return 2;
        if (bottom && right) return 3;
        return -1;
    }

    /**
     * Where the buttons of a selection stand ({x, y, w}, UI units): beside it (right, else left), so they never cover the
     * element stacked below it; under or above it only when it is too wide for that.
     */
    private static float[] beside(Ui ui, float x, float y, float w, float h, float wide) {
        float tx = x + w + 8, ty = y + h / 2f - TOOLS_H / 2f;
        if (tx + wide > ui.w - 2) tx = x - wide - 8;
        if (tx < 2) {
            tx = Math.max(2, Math.min(ui.w - wide - 2, x + w / 2f - wide / 2f));
            ty = y + h + 8;
            if (ty + TOOLS_H > ui.h - 2) ty = y - TOOLS_H - 8;
        }
        return new float[] {tx, Math.max(2, Math.min(ui.h - TOOLS_H - 2, ty)), wide};
    }

    /** A sheet the editor's own things stand on: Hammer Client's glass, as the player set it – or the dark panel of before. */
    private static void sheet(Draw d, float x, float y, float w, float h, float r) {
        if (Glass.on()) {
            Glass.popup(d, x, y, w, h, r);
            return;
        }
        d.shadow(x, y, w, h, 10, 0x73000000);
        d.panel(x, y, w, h, r, 0xF5140E08, Theme.LINE_STRONG);
    }

    /** A name plate (or the live badge) over an element; under it when there is no room above. */
    private static void label(Draw d, Ui ui, String text, float x, float y, float w, float h, float alpha, boolean strong) {
        float size = 7.5f;
        float lw = d.textWidth(text, size, Font.BOLD) + 11;
        float lh = 13.5f;
        float lx = Math.max(2, Math.min(ui.w - lw - 2, x - 2.75f));
        float ly = y - lh - 6.5f;
        if (ly < 2) ly = y + h + 6.5f;
        if (ly + lh > ui.h - 2) ly = Math.max(2, y + 2);
        if (strong) d.rgradient(lx, ly, lw, lh, 5, Draw.alpha(Theme.accentLight(), alpha), Draw.alpha(Theme.accent(), alpha));
        else {
            d.rrect(lx, ly, lw, lh, 5, Draw.alpha(0xFF140E08, 0.88f * alpha));
            d.frame(lx, ly, lw, lh, 5, 0.75f, Draw.alpha(Theme.accentLight(), 0.55f * alpha));
        }
        d.textIn(text, lx + 5.5f, ly, lh, size, Draw.alpha(strong ? Theme.INK : 0xFFFFFFFF, alpha), Font.BOLD);
    }

    private static boolean toolIcon(Ui ui, String id, String icon, float x, float y, float size, String tip, boolean lit) {
        return toolIcon(ui, id, icon, x, y, size, tip, lit, true);
    }

    /** A square tool button: lit while its tool is on, dim while there is nothing for it to do (icon null: the caller draws one). */
    private static boolean toolIcon(Ui ui, String id, String icon, float x, float y, float size, String tip, boolean lit, boolean enabled) {
        Draw d = ui.d;
        ui.mark(id, x, y, size, size);
        boolean hot = ui.hover(x, y, size, size);
        float a = ui.hoverAnim(id, hot && enabled);
        if (Glass.on()) Glass.tile(d, x, y, size, size, 6, enabled ? a : 0, lit ? 1 : 0, enabled ? 1 : 0.55f);
        else if (lit) d.panel(x, y, size, size, 6, Draw.mix(Theme.PANEL_SOLID, Theme.accent(), 0.26f + 0.1f * a), Draw.alpha(Theme.accent(), 0.85f));
        else d.rrect(x, y, size, size, 6, Draw.alpha(0xFFFFFFFF, 0.05f + 0.07f * a));
        float is = Math.min(10, size * 0.5f);
        if (icon != null) d.icon(icon, x + (size - is) / 2f, y + (size - is) / 2f, is, !enabled ? Draw.alpha(Theme.DIM, 0.6f) : lit ? 0xFFFFFFFF : Draw.mix(Theme.MUTED, 0xFFFFFFFF, 0.35f + 0.65f * a));
        if (hot && tip != null) ui.tooltip(tip);
        if (ui.click(x, y, size, size)) {
            if (!enabled) return false;
            Hammer.platform().clickSound();
            return true;
        }
        return false;
    }

    private static String gridText(Config cfg) {
        return Hammer.t("editor.grid") + ": " + (cfg.hudGrid > 0 ? Hammer.t("editor.grid_px", cfg.hudGrid) : Hammer.t("editor.off"));
    }

    // ───────────── the bar ─────────────

    /** What can be done, one after another (a new one every few seconds). */
    private static final String[] HINTS = {"editor.hint", "editor.hint.many", "editor.hint.code", "editor.hint.arrows", "editor.hint.menu", "editor.hint.peek"};

    /** The bar with every tool; true when the screen was left (nothing more may be drawn this frame). */
    private boolean bar(Ui ui, float px, float py, float pw, float ph, boolean working, float edit, int crossed, List<float[]> rects, List<Boolean> byHand, List<HudModule> all, float sw, float sh) {
        Draw d = ui.d;
        Config cfg = Hammer.config();
        if (peek || edit < 0.6f) {
            // frames off: only a word on how to get them back
            String text = Hammer.t("editor.peek_on");
            float w = d.textWidth(text, 8.4f, Font.BOLD) + 24, x = (ui.w - w) / 2, y = ui.h * 0.30f, a = 1 - edit;
            d.rrect(x, y, w, 20, 10, Draw.alpha(0xFF140E08, 0.62f * a));
            d.textIn(text, x + 12, y, 20, 8.4f, Draw.alpha(0xFFFFFFFF, a), Font.BOLD);
            if (ui.click(x, y, w, 20)) peek = false;
            return false;
        }
        // hidden while something is dragged, so it never covers the spot you aim for
        float show = ui.anim("panel", working ? 0f : 1f, 16f), in = ui.enter(0f, 0.24f);
        if (show < 0.5f) return false;
        py += (1 - in) * 10 + (1 - show) * 6;
        if (Glass.on()) Glass.popup(d, px, py, pw, ph, folded ? 11 : 14);
        else {
            d.shadow(px, py, pw, ph, 16, 0x80000000);
            d.panel(px, py, pw, ph, folded ? 9 : 12, Draw.alpha(Theme.PANEL_SOLID, 0.95f), Theme.LINE_STRONG);
        }
        if (movingPanel) d.frame(px - 1, py - 1, pw + 2, ph + 2, 13, 1.2f, Theme.accentLight());
        if (folded) {
            // the folded bar: logo, name, unfold and done
            d.logo(px + 8, py + 6, 18, 0xFFFFFFFF);
            d.textIn(Hammer.t("editor.title"), px + 31, py, ph, 9.5f, Theme.TEXT, Font.BOLD);
            if (ui.iconButton("unfold", "maximize", px + pw - 50, py + 5, 20, Hammer.t("editor.unfold"))) folded = false;
            if (ui.iconButton("done.small", "check", px + pw - 26, py + 5, 20, Hammer.t("menu.done"))) {
                Hammer.back(this);
                return true;
            }
            grab(ui, px, py, pw, ph);
            return false;
        }
        // ── the first row: what this is, what just happened, the tools ──
        d.logo(px + 11, py + 8, 22, 0xFFFFFFFF);
        float tools = px + pw - 30 - 6 * 23, room = tools - px - 48;
        d.text(Hammer.t("editor.title"), px + 40, py + 7, 10.5f, Theme.TEXT, Font.BOLD);
        float said = status == null ? 0 : Math.max(0f, Math.min(1f, 3.5f - (ui.time - statusAt)));
        if (said > 0) d.text(d.ellipsis(status, room, 7.4f, Font.MEDIUM), px + 40, py + 21.5f, 7.4f, Draw.alpha(Theme.accentLight(), said), Font.MEDIUM);
        if (said < 1) {
            float turn = ui.time / 6.5f, part = (turn - (float) Math.floor(turn)) * 6.5f, a = Math.min(1, Math.min(part, 6.5f - part) / 0.35f);
            d.text(d.ellipsis(Hammer.t(HINTS[(int) turn % HINTS.length]), room, 7.4f, Font.MEDIUM), px + 40, py + 21.5f, 7.4f, Draw.alpha(Theme.MUTED, a * (1 - said)), Font.MEDIUM);
        }
        float ty = py + 9;
        if (toolIcon(ui, "undo", "reset", tools, ty, 20, Hammer.t("editor.undo"), false, canUndo())) say(Hammer.t(undo() ? "editor.status.undone" : "editor.status.nothing"), ui);
        if (toolIcon(ui, "redo", "redo", tools + 23, ty, 20, Hammer.t("editor.redo"), false, canRedo())) say(Hammer.t(redo() ? "editor.status.redone" : "editor.status.nothing_redo"), ui);
        if (toolIcon(ui, "grid", "grid", tools + 46, ty, 20, Hammer.t("editor.grid_tip"), cfg.hudGrid > 0, true)) {
            nextGrid();
            say(gridText(cfg), ui);
        }
        if (cfg.hudGrid > 0) d.textRight(String.valueOf(cfg.hudGrid), tools + 46 + 18.5f, ty + 12.5f, 5f, 0xFFFFFFFF, Font.BOLD);
        if (toolIcon(ui, "snap", "magnet", tools + 69, ty, 20, Hammer.t("editor.snap_tip"), cfg.hudSnap, true)) {
            cfg.hudSnap = !cfg.hudSnap;
            cfg.markDirty();
            say(Hammer.t("editor.snap") + ": " + Hammer.t(cfg.hudSnap ? "editor.on" : "editor.off"), ui);
        }
        if (toolIcon(ui, "tidy", "magic", tools + 92, ty, 20, Hammer.t(crossed > 0 ? "editor.tidy_tip" : "editor.tidy_none"), false, crossed > 0)) tidy(ui, rects, byHand, all, sw, sh);
        if (crossed > 0) {
            d.circle(tools + 92 + 18, ty + 2, 4.6f, Theme.WARN);
            d.textCentered(String.valueOf(crossed), tools + 92 + 18, ty - 1.2f, 6f, Theme.INK, Font.BOLD);
        }
        if (toolIcon(ui, "peek", "display", tools + 115, ty, 20, Hammer.t("editor.peek_tip"), false, true)) {
            peek = true;
            menuFor = null;
        }
        if (ui.iconButton("fold", "down", px + pw - 30, py + 10, 20, Hammer.t("editor.fold"))) folded = true;

        // ── the second: the size of the whole HUD, more elements, the modules, all over again, done ──
        float ry = py + 38, rh = 20;
        String what = Hammer.t("editor.whole");
        d.textIn(what, px + 13, ry, rh, 8, Theme.TEXT, Font.MEDIUM);
        float sx = px + 13 + d.textWidth(what, 8, Font.MEDIUM) + 8, right = px + pw - 11, done = 66, add = 66, code = 50;
        float value = cfg.hudScaleInUse(), se = right - done - add - code - 2 * 24 - 18 - 34;
        cfg.setHudScale(ui.slider("hudscale", value, Config.HUD_SCALE_MIN, Config.HUD_SCALE_MAX, 0.05f, sx, ry + 3, Math.max(40, se - sx)));
        d.textRight(Math.round(value * 100) + "%", se + 30, ry + (rh - d.lineHeight(8, Font.BOLD)) / 2f, 8, Theme.accentLight(), Font.BOLD);
        float bx = right - done - 4 - 24 - 24 - 3 - add;
        if (ui.button("code", Hammer.t("editor.code"), "share", bx - code - 4, ry, code, rh, Ui.Style.SECONDARY)) {
            coding = !coding;
            adding = false;
            codeError = null;
            addingAt = ui.time;
            menuFor = null;
        }
        if (ui.hover(bx - code - 4, ry, code, rh) && !coding) ui.tooltip(Hammer.t("editor.code.tip"));
        if (ui.button("add", Hammer.t("editor.add"), "plus", bx, ry, add, rh, Ui.Style.SECONDARY)) {
            adding = !adding;
            coding = false;
            addingAt = ui.time;
            menuFor = null;
        }
        if (toolIcon(ui, "mods", "puzzle", bx + add + 4, ry, 20, Hammer.t("editor.mods"), false, true)) {
            if (parent instanceof ModMenuScreen) Hammer.back(this);
            else {
                ModMenuScreen menu = new ModMenuScreen();
                menu.parent = this;
                Hammer.open(menu);
            }
            return true;
        }
        if (toolIcon(ui, "reset", "refresh", bx + add + 27, ry, 20, Hammer.t("editor.reset_tip"), false, true)) {
            commit();
            for (HudModule m : Modules.HUD) {
                m.resetPosition();
                m.scale.reset();
            }
            cfg.setHudScale(1f);
            say(Hammer.t("editor.status.reset"), ui);
        }
        if (ui.button("done", Hammer.t("menu.done"), "check", right - done, ry, done, rh, Ui.Style.PRIMARY)) {
            Hammer.back(this);
            return true;
        }
        grab(ui, px, py, pw, ph);
        return false;
    }

    /** The bar goes where the mouse carries it. */
    private void carry(Ui ui, float foldShift) {
        if (!movingPanel) return;
        if (!ui.down) movingPanel = false;
        else {
            panelX = ui.mx - panelGrabX - foldShift;
            panelY = ui.my - panelGrabY;
        }
    }

    /** A press on a free spot of the bar (not a button or the slider) grabs the bar itself. */
    private void grab(Ui ui, float px, float py, float pw, float ph) {
        if (!ui.pressed || !ui.hover(px, py, pw, ph)) return;
        movingPanel = true;
        panelGrabX = ui.mx - px;
        panelGrabY = ui.my - py;
        ui.pressed = false;
    }

    /** „Uporządkuj”: what lies on each other goes apart, by as little as it must. */
    private void tidy(Ui ui, List<float[]> rects, List<Boolean> byHand, List<HudModule> all, float sw, float sh) {
        commit();
        List<float[]> to = HudTidy.apart(rects, byHand, sw, sh, HudSnap.GAP);
        int n = 0;
        for (int i = 0; i < to.size(); i++) {
            if (to.get(i) == null) continue;
            all.get(i).moveTo(to.get(i)[0], to.get(i)[1], sw, sh);
            n++;
        }
        commit();
        say(n > 0 ? Hammer.t("editor.status.tidy", n) : Hammer.t("editor.status.tidy_full"), ui);
    }

    // ───────────── „Dodaj” ─────────────

    private static final float ADD_W = 286;

    /** The elements that are not on the screen, by name. */
    private static List<HudModule> absent() {
        List<HudModule> out = new ArrayList<>();
        for (HudModule m : Modules.HUD) if (!m.enabled()) out.add(m);
        out.sort((a, b) -> a.name().compareToIgnoreCase(b.name()));
        return out;
    }

    private float[] addRect(Ui ui, float[] bar) {
        int rows = adding ? Math.max(1, (absent().size() + 1) / 2) : 1;
        float h = Math.min(30 + rows * 25 + 7, Math.max(110, Math.min(214, ui.h * 0.42f)));
        float x = Math.max(4, Math.min(ui.w - ADD_W - 4, bar[0] + (bar[2] - ADD_W) / 2)), up = bar[1] - h - 7, down = bar[1] + bar[3] + 7;
        return new float[] {x, down + h < ui.h - 4 ? down : Math.max(4, up), ADD_W, h};
    }

    private void addList(Ui ui, float[] r) {
        Draw d = ui.d;
        float in = Hammer.animations() ? Math.min(1f, (ui.time - addingAt) / 0.14f) : 1f, x = r[0], y = r[1] - 5 * (1 - in) * (1 - in), w = r[2], h = r[3];
        sheet(d, x, y, w, h, 13);
        d.text(Hammer.t("editor.add_title"), x + 13, y + 9, 9.5f, Theme.TEXT, Font.BOLD);
        if (ui.iconButton("add.close", "close", x + w - 26, y + 6, 18, null)) adding = false;
        List<HudModule> all = absent();
        if (all.isEmpty()) {
            d.textIn(Hammer.t("editor.add_none"), x + 13, y + 28, 24, 8, Theme.MUTED, Font.MEDIUM);
            return;
        }
        float top = y + 28, view = h - 28 - 7, cw = (w - 26 - 6) / 2;
        ui.beginScroll("add", x + 8, top, w - 14, view, ((all.size() + 1) / 2) * 25);
        for (int i = 0; i < all.size(); i++) {
            HudModule m = all.get(i);
            float cx = x + 11 + i % 2 * (cw + 6), cy = top + i / 2 * 25;
            boolean hot = ui.hover(cx, cy, cw, 22);
            float a = ui.hoverAnim("add." + m.id, hot);
            ui.mark("add." + m.id, cx, cy, cw, 22);
            if (Glass.on()) Glass.tile(d, cx, cy, cw, 22, 7, a, 0);
            else d.rrect(cx, cy, cw, 22, 7, Draw.alpha(0xFFFFFFFF, 0.06f + 0.08f * a));
            d.icon(Draw.hasIcon(m.icon) ? m.icon : "hud", cx + 7, cy + 6, 10, Draw.mix(Theme.accentLight(), 0xFFFFFFFF, a));
            d.textIn(d.ellipsis(m.name(), cw - 38, 8, Font.BOLD), cx + 22, cy, 22, 8, 0xFFFFFFFF, Font.BOLD);
            d.icon("plus", cx + cw - 14, cy + 7, 8, Draw.alpha(0xFFFFFFFF, 0.35f + 0.65f * a));
            if (hot) ui.tooltip(m.description());
            if (ui.click(cx, cy, cw, 22)) {
                Hammer.platform().clickSound();
                commit();
                m.setEnabled(true);
                commit();
                group.clear();
                selected = m;
                say(Hammer.t("editor.status.added", m.name()), ui);
                break;
            }
        }
        ui.endScroll();
    }

    // ───────────── „Kod” ─────────────

    private static final float CODE_W = 292;

    private float[] codeRect(Ui ui, float[] bar) {
        float h = 116 + (codeError != null ? 14 : 0) + (HudShare.waiting() != null ? 27 : 0);
        float x = Math.max(4, Math.min(ui.w - CODE_W - 4, bar[0] + (bar[2] - CODE_W) / 2)), up = bar[1] - h - 7, down = bar[1] + bar[3] + 7;
        return new float[] {x, down + h < ui.h - 4 ? down : Math.max(4, up), CODE_W, h};
    }

    /** One's own layout as a code, a friend's code for a look, and the way back to one's own. */
    private void codeSheet(Ui ui, float[] r, float sh) {
        Draw d = ui.d;
        answered(ui, sh);
        if (!coding) return; // (a layout came: from the next frame on it is on the screen)
        float in = Hammer.animations() ? Math.min(1f, (ui.time - addingAt) / 0.14f) : 1f, x = r[0], y = r[1] - 5 * (1 - in) * (1 - in), w = r[2], h = r[3];
        sheet(d, x, y, w, h, 13);
        d.text(Hammer.t("editor.code.title"), x + 13, y + 9, 9.5f, Theme.TEXT, Font.BOLD);
        if (ui.iconButton("code.close", "close", x + w - 26, y + 6, 18, null)) coding = false;
        boolean busy = HudCodes.busy();

        // ── one's own ──
        float ry = y + 29;
        String of = HudShare.json(HudShare.capture(sh, false)).toString();
        if (madeCode != null && !of.equals(madeOf)) madeCode = null; // something was moved: that is another layout
        if (madeCode == null) {
            d.text(Hammer.t("editor.code.mine"), x + 13, ry + 1, 8.2f, 0xFFFFFFFF, Font.BOLD);
            d.text(d.ellipsis(Hammer.t("editor.code.mine_sub"), w - 26 - 96, 7.2f, Font.MEDIUM), x + 13, ry + 12, 7.2f, Theme.MUTED, Font.MEDIUM);
            if (ui.button("code.copy", Hammer.t(busy && waitsFor == 1 ? "editor.code.wait" : "editor.code.copy"), busy && waitsFor == 1 ? null : "copy", x + w - 13 - 88, ry, 88, 22, Ui.Style.PRIMARY, !busy)) {
                codeError = null;
                waitsFor = 1;
                madeOf = of;
                HudCodes.make(HudShare.capture(sh, false));
            }
        } else {
            if (Glass.on()) Glass.tile(d, x + 13, ry, w - 26 - 26, 22, 7, 0, 0);
            else d.rrect(x + 13, ry, w - 26 - 26, 22, 7, 0x1FFFFFFF);
            d.textIn(madeCode, x + 22, ry, 22, 11f, Theme.accentLight(), Font.BOLD);
            d.textRight(Hammer.t("editor.code.copied"), x + w - 13 - 26 - 8, ry + 7.5f, 7f, Theme.OK, Font.BOLD);
            if (ui.iconButton("code.again", "copy", x + w - 13 - 22, ry, 22, Hammer.t("editor.code.copy"))) Hammer.platform().setClipboard(madeCode);
        }
        d.fill(x + 13, y + 60, w - 26, 0.75f, Theme.LINE);

        // ── a friend's ──
        ry = y + 68;
        d.text(Hammer.t("editor.code.theirs"), x + 13, ry, 8.2f, 0xFFFFFFFF, Font.BOLD);
        ry += 14;
        float show = 62, paste = 60, field = w - 26 - show - paste - 8;
        boolean enter = ui.focused("code.field") && ui.keyPressed(Input.KEY_ENTER);
        String typed = ui.textField("code.field", typedCode, "HUD-…", null, x + 13, ry, field, 22);
        if (!typed.equals(typedCode)) {
            // (a whole message pasted into the field: only the code in it)
            String in2 = HudCodes.codeOf(typed);
            typedCode = in2 != null ? in2 : typed.toUpperCase(java.util.Locale.ROOT);
            codeError = null;
        }
        if (ui.button("code.paste", Hammer.t("editor.code.paste"), "paste", x + 13 + field + 4, ry, paste, 22, Ui.Style.SECONDARY, !busy)) {
            String clip = HudCodes.codeOf(Hammer.platform().clipboard());
            if (clip == null) codeError = Hammer.t("editor.code.no_clip");
            else {
                typedCode = clip;
                look(clip);
            }
        }
        if (ui.button("code.show", Hammer.t(busy && waitsFor == 2 ? "editor.code.wait" : "editor.code.show"), null, x + w - 13 - show, ry, show, 22, Ui.Style.PRIMARY, !busy && !typedCode.trim().isEmpty()) || enter && !busy && !typedCode.trim().isEmpty()) {
            String code = HudCodes.codeOf(typedCode);
            if (code == null) codeError = Hammer.t("editor.code.bad");
            else look(code);
        }
        ry += 27;
        if (codeError != null) {
            d.text(d.ellipsis(codeError, w - 26, 7.4f, Font.BOLD), x + 13, ry, 7.4f, Theme.ERR, Font.BOLD);
            ry += 14;
        }
        // ── the one that waits ──
        if (HudShare.waiting() != null) {
            boolean from = HudShare.fromCode();
            if (ui.button("code.swap", Hammer.t(from ? "editor.code.back" : "editor.code.forth", HudShare.code()), from ? "back" : "redo", x + 13, ry + 1, w - 26, 21, Ui.Style.SECONDARY, !busy)) {
                HudShare.swap();
                afresh();
                coding = false;
                say(Hammer.t(from ? "editor.code.is_back" : "editor.code.is_used"), ui);
            }
        }
    }

    /** Which button the player waits at: 1 „Kopiuj kod”, 2 „Pokaż”. */
    private int waitsFor;

    private void look(String code) {
        codeError = null;
        waitsFor = 2;
        HudCodes.find(code);
    }

    private void answered(Ui ui, float sh) {
        HudCodes.Answer a = HudCodes.take();
        if (a == null) return;
        codeError = a.error();
        if (a.error() != null) return;
        if (a.made()) {
            madeCode = a.code();
            Hammer.platform().setClipboard(madeCode);
        } else {
            HudShare.tryOn(a.layout(), a.code(), sh);
            coding = false;
            typedCode = "";
            selected = null;
            group.clear();
            menuFor = null;
            freeX = freeY = Float.NaN; // the bar looks for a spot of its own on the new screen
            frames = 0;
        }
    }

    /** What happened before is not for Ctrl+Z any more: another layout is on the screen. */
    private void afresh() {
        history.clear();
        committed = null;
        lastFrame = 0;
        selected = null;
        group.clear();
        frames = 3;
    }

    private void leaveCode(boolean take) {
        if (take) HudShare.use();
        else HudShare.cancel();
        afresh();
        freeX = freeY = Float.NaN;
        frames = 0;
    }

    /** A code's layout on the player's own screen, just as it will be – with „Użyj” and „Anuluj” and nothing else to do. */
    private void tried(Ui ui, float sw, float sh, float s) {
        Draw d = ui.d;
        Hammer.arrangeHud(d, sw, sh, true);
        if (frames < 2) findSpot(ui, sw, sh, s);
        if (frames < 2) frames++;
        glide(ui, sw, sh, 0, 0);
        d.push();
        d.scale(1f / s);
        Hammer.drawHud(d, true);
        d.pop();
        boolean wasFolded = folded;
        folded = false;
        carry(ui, 0);
        float[] pr = panelRect(ui.w, ui.h);
        folded = wasFolded;
        float w = 330, h = 52, x = Math.max(2, Math.min(ui.w - w - 2, pr[0] + (pr[2] - w) / 2)), y = pr[1] + (1 - ui.enter(0f, 0.2f)) * 8;
        d.g.above();
        sheet(d, x, y, w, h, 14);
        d.icon("share", x + 14, y + 12, 14, Theme.accentLight());
        String code = Hammer.config().hudTryCode;
        d.text(Hammer.t("editor.code.look", code), x + 38, y + 9, 10f, Theme.TEXT, Font.BOLD);
        boolean plus = HudShare.wantsPlus(HudShare.capture(0, true));
        d.text(d.ellipsis(Hammer.t(plus ? "editor.code.look_plus" : "editor.code.look_sub"), w - 38 - 142, 7.4f, Font.MEDIUM), x + 38, y + 24, 7.4f, plus ? Theme.accentLight() : Theme.MUTED, Font.MEDIUM);
        if (ui.button("try.no", Hammer.t("editor.code.no"), null, x + w - 13 - 66 - 5 - 58, y + 15, 58, 22, Ui.Style.SECONDARY)) {
            leaveCode(false);
            coding = true;
            addingAt = ui.time;
            return;
        }
        if (ui.button("try.yes", Hammer.t("editor.code.use"), "check", x + w - 13 - 66, y + 15, 66, 22, Ui.Style.PRIMARY)) {
            leaveCode(true);
            say(Hammer.t("editor.code.used"), ui);
            return;
        }
        if (ui.pressed && ui.hover(x, y, w, h)) {
            movingPanel = true;
            panelGrabX = ui.mx - pr[0];
            panelGrabY = ui.my - pr[1];
            ui.pressed = false;
        }
    }

    // ───────────── the element's menu ─────────────

    private void menu(Ui ui, List<String[]> items, float menuH) {
        Draw d = ui.d;
        float in = Hammer.animations() ? Math.min(1f, (ui.time - menuAt) / 0.12f) : 1f;
        float ease = 1f - (1f - in) * (1f - in);
        float my0 = menuY - 4 * (1 - ease);
        if (Glass.on()) Glass.popup(d, menuX, my0, MENU_W, menuH, 11);
        else {
            d.shadow(menuX, my0, MENU_W, menuH, 12, Draw.alpha(0xFF000000, 0.55f * ease));
            d.panel(menuX, my0, MENU_W, menuH, 8, Draw.alpha(Theme.PANEL_SOLID, 0.98f * ease), Draw.alpha(Theme.LINE_STRONG, ease));
        }
        d.icon(Draw.hasIcon(menuFor.icon) ? menuFor.icon : "hud", menuX + 9, my0 + 7, 9, Draw.alpha(Theme.accentLight(), ease));
        d.textIn(d.ellipsis(menuFor.name(), MENU_W - 34, 8.5f, Font.BOLD), menuX + 23, my0 + 2, MENU_HEAD - 2, 8.5f, Draw.alpha(Theme.TEXT, ease), Font.BOLD);
        d.fill(menuX + 8, my0 + MENU_HEAD - 0.5f, MENU_W - 16, 0.75f, Draw.alpha(Theme.LINE, ease));
        for (int i = 0; i < items.size(); i++) {
            String[] it = items.get(i);
            float ry = my0 + MENU_HEAD + 1 + i * MENU_ROW;
            boolean off = "off".equals(it[2]);
            boolean over = !off && ui.mx >= menuX && ui.mx < menuX + MENU_W && ui.my >= menuY + MENU_HEAD + i * MENU_ROW && ui.my < menuY + MENU_HEAD + (i + 1) * MENU_ROW;
            float a = ui.hoverAnim("menu." + it[0], over);
            boolean danger = it[0].equals("hide");
            if (a > 0.02f) d.rrect(menuX + 4, ry, MENU_W - 8, MENU_ROW - 1, 6, Draw.alpha(danger ? Theme.ERR : 0xFFFFFFFF, 0.18f * a * ease));
            int color = off ? Theme.DIM : Draw.mix(danger ? 0xFFFFB4B4 : Draw.mix(Theme.MUTED, Theme.TEXT, 0.5f), danger ? 0xFFFFD2D2 : 0xFFFFFFFF, a);
            d.icon(it[1], menuX + 10, ry + (MENU_ROW - 1 - 8) / 2f, 8, Draw.alpha(color, ease));
            d.textIn(Hammer.t("editor.menu." + it[0]), menuX + 24, ry, MENU_ROW - 1, 8, Draw.alpha(color, ease), Font.MEDIUM);
        }
    }

    private void openMenu(HudModule m, float x, float y, Ui ui) {
        menuFor = m;
        menuX = x;
        menuY = y;
        menuAt = ui.time;
        adding = coding = false;
    }

    /** The menu's rows: {what it does, its icon, "off" when there is nothing to do}. */
    private static List<String[]> menuItems(HudModule m) {
        List<String[]> items = new ArrayList<>();
        items.add(new String[] {"settings", "gear", ""});
        items.add(new String[] {"center_x", "mirror", ""});
        items.add(new String[] {"center_y", "updown", ""});
        items.add(new String[] {"reset_size", "maximize", Math.abs(m.scale.value() - 1f) > 0.004f ? "" : "off"});
        items.add(new String[] {"reset_place", "pin", m.placed() ? "" : "off"});
        items.add(new String[] {"hide", "hidden", ""});
        return items;
    }

    /** Does what a row of the menu says; true when the screen was left (nothing more may be drawn this frame). */
    private boolean menuAction(String what, HudModule m, Ui ui, float sw, float sh) {
        commit();
        switch (what) {
            case "settings" -> {
                ModMenuScreen menu = new ModMenuScreen(m);
                menu.parent = this;
                Hammer.open(menu);
                return true;
            }
            case "center_x" -> m.moveTo((sw - m.scaledW()) / 2f, m.top(sh), sw, sh);
            case "center_y" -> m.moveTo(m.left(sw), (sh - m.scaledH()) / 2f, sw, sh);
            case "reset_size" -> m.scale.reset();
            case "reset_place" -> m.resetPosition();
            case "hide" -> hide(List.of(m), ui);
            default -> {
            }
        }
        return false;
    }

    // ───────────── where the bar stands ─────────────

    /** Looks for the spot with the fewest elements under the bar – the middle of the screen unless something is there. */
    private static void findSpot(Ui ui, float sw, float sh, float s) {
        if (!Float.isNaN(panelX)) return;
        float[] across = {0.5f, 0.5f, 0.5f, 0.5f, 0.27f, 0.73f, 0.27f, 0.73f}, down = {0.5f, 0.62f, 0.38f, 0.26f, 0.5f, 0.5f, 0.68f, 0.68f};
        float best = Float.MAX_VALUE;
        for (int i = 0; i < across.length; i++) {
            float x = Math.max(2, Math.min(ui.w - FULL_W - 2, ui.w * across[i] - FULL_W / 2)), y = Math.max(2, Math.min(ui.h - FULL_H - 2, ui.h * down[i] - FULL_H / 2)), under = i * 60;
            for (HudModule m : Modules.HUD) {
                if (!here(m)) continue;
                float w = Math.min(x + FULL_W, (m.left(sw) + m.scaledW()) / s) - Math.max(x, m.left(sw) / s), h = Math.min(y + FULL_H, (m.top(sh) + m.scaledH()) / s) - Math.max(y, m.top(sh) / s);
                if (w > 0 && h > 0) under += w * h + 400;
            }
            if (under >= best) continue;
            best = under;
            freeX = x;
            freeY = y;
        }
    }

    /** The bar back in its first place, unfolded (tests; a new game session starts like this too). */
    public static void resetPanel() {
        panelX = panelY = freeX = freeY = Float.NaN;
        folded = false;
    }

    /** The bar's rectangle in UI units for a screen of this size: {x, y, w, h} (tests). */
    public static float[] panelRect(float uiW, float uiH) {
        float pw = folded ? FOLD_W : FULL_W;
        float ph = folded ? FOLD_H : FULL_H;
        float x = !Float.isNaN(panelX) ? panelX : !Float.isNaN(freeX) ? freeX : (uiW - FULL_W) / 2f, y = !Float.isNaN(panelY) ? panelY : !Float.isNaN(freeY) ? freeY : uiH * 0.5f - FULL_H / 2f;
        float px = x + (folded ? (FULL_W - FOLD_W) / 2f : 0);
        return new float[] {Math.max(2, Math.min(uiW - pw - 2, px)), Math.max(2, Math.min(uiH - ph - 2, y)), pw, ph};
    }

    public static boolean folded() {
        return folded;
    }

    /** The guide lines of the drag going on (tests). */
    public List<HudSnap.Guide> guides() {
        return guides;
    }

    /** The elements selected together (tests). */
    public Set<HudModule> group() {
        return group;
    }

    /** Moves what is dragged by (dx, dy) from where it stood: it snaps to edges, the centre, the other elements and the grid. */
    private void drag(float dx, float dy, float sw, float sh) {
        Config cfg = Hammer.config();
        List<float[]> others = new ArrayList<>();
        for (HudModule o : Modules.HUD) if (here(o) && !moved.containsKey(o)) others.add(new float[] {o.left(sw), o.top(sh), o.scaledW(), o.scaledH()});
        HudSnap.Result r = HudSnap.snap(movedBox[0] + dx, movedBox[1] + dy, movedBox[2], movedBox[3], sw, sh, others, cfg.hudSnap ? HudSnap.REACH : 0f, cfg.hudGrid);
        guides = r.guides();
        for (Map.Entry<HudModule, float[]> e : moved.entrySet()) e.getKey().moveTo(e.getValue()[0] + r.x() - movedBox[0], e.getValue()[1] + r.y() - movedBox[1], sw, sh);
    }
}
