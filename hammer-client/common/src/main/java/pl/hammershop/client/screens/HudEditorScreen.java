package pl.hammershop.client.screens;

import pl.hammershop.client.Hammer;
import pl.hammershop.client.core.Config;
import pl.hammershop.client.module.HudHistory;
import pl.hammershop.client.module.HudModule;
import pl.hammershop.client.module.HudSnap;
import pl.hammershop.client.module.Modules;
import pl.hammershop.client.ui.Draw;
import pl.hammershop.client.ui.Font;
import pl.hammershop.client.ui.Input;
import pl.hammershop.client.ui.Theme;
import pl.hammershop.client.ui.Ui;
import pl.hammershop.client.ui.UiScreen;

import java.util.ArrayList;
import java.util.List;

/**
 * HUD editor – a small design tool over the game. Drag an element where you want it: it catches the screen's edges
 * and centre, the other elements and (when it is on) the grid, and lines show what it caught. The selected element
 * has a frame with a handle in every corner (drag one to resize it, the opposite corner stays), a badge with its
 * place or size while you work, size buttons beside it and a menu under the right button (settings, centre it,
 * reset its size or place, hide it). Arrows move it by a pixel (Shift: ten), Ctrl+Z / Ctrl+Y undo and redo every
 * change, G switches the grid. Positions are kept as shares of the screen, so the layout fits any window size.
 * The panel in the middle can be dragged by any free spot and folded into a small bar, so an element behind it can
 * always be reached.
 */
public class HudEditorScreen extends UiScreen {
    private static final float FULL_W = 300;
    private static final float FULL_H = 146;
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
    private static boolean folded;
    private boolean movingPanel;
    private float panelGrabX;
    private float panelGrabY;

    private HudModule dragging;
    /** Pressed but not moved yet: a plain click only selects, it must not take the module out of its stack. */
    private HudModule pressedOn;
    private float pressX;
    private float pressY;
    private float grabX;
    private float grabY;
    /** The module whose size is being edited (clicked last), or null. */
    private HudModule selected;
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

    private void hide(HudModule m, Ui ui) {
        commit();
        m.setEnabled(false);
        if (selected == m) selected = null;
        say(Hammer.t("editor.status.hidden", m.name()), ui);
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
        Hammer.config().saveIfDirty();
    }

    @Override
    public boolean blursWorld() {
        return false; // you place the HUD over the game you see
    }

    @Override
    public boolean escape() {
        if (menuFor != null) {
            menuFor = null; // Esc closes the element's menu first
            return false;
        }
        return true;
    }

    @Override
    public void render(Ui ui) {
        Draw d = ui.d;
        Config cfg = Hammer.config();
        boolean inWorld = Hammer.game().inWorld();
        if (inWorld) Backdrop.dim(ui, 0.35f);
        else Backdrop.menu(ui, false);

        float s = d.scale(); // UI units → GUI pixels
        float sw = d.g.width();
        float sh = d.g.height();
        float mx = ui.mx * s;
        float my = ui.my * s;
        track(ui);
        if (selected != null && (!selected.enabled() || selected.w <= 0)) selected = null;
        if (menuFor != null && (!menuFor.enabled() || menuFor.w <= 0)) menuFor = null;

        // ── keys ──
        if (dragging == null && resizing < 0) {
            int z = ui.keyMods(Input.KEY_Z);
            int y = ui.keyMods(Input.KEY_Y);
            boolean redoKey = y >= 0 && (y & Input.MOD_CTRL) != 0 || z >= 0 && (z & Input.MOD_CTRL) != 0 && (z & Input.MOD_SHIFT) != 0;
            boolean undoKey = !redoKey && z >= 0 && (z & Input.MOD_CTRL) != 0;
            if (undoKey) say(Hammer.t(undo() ? "editor.status.undone" : "editor.status.nothing"), ui);
            if (redoKey) say(Hammer.t(redo() ? "editor.status.redone" : "editor.status.nothing_redo"), ui);
            if (ui.keyPressed(Input.KEY_G)) {
                nextGrid();
                say(gridText(Hammer.config()), ui);
            }
            if (selected != null) {
                int[][] arrows = {{Input.KEY_LEFT, -1, 0}, {Input.KEY_RIGHT, 1, 0}, {Input.KEY_UP, 0, -1}, {Input.KEY_DOWN, 0, 1}};
                for (int[] a : arrows) {
                    int mods = ui.keyMods(a[0]);
                    if (mods < 0) continue;
                    int step = ui.keyCount(a[0]) * ((mods & Input.MOD_SHIFT) != 0 ? 10 : 1);
                    nudge(selected, a[1] * step, a[2] * step, sw, sh);
                    menuFor = null;
                }
                if (ui.keyPressed(Input.KEY_DELETE)) hide(selected, ui);
            }
        }

        // The centre panel (drawn last) – its place is needed first, so it can take clicks before the modules. By
        // default in the middle of the screen (no default HUD stack reaches it); the player can move or fold it.
        float pw = folded ? FOLD_W : FULL_W;
        float ph = folded ? FOLD_H : FULL_H;
        float foldShift = folded ? (FULL_W - FOLD_W) / 2f : 0; // the folded bar sits centred where the panel's top was
        if (movingPanel) {
            if (!ui.down) movingPanel = false;
            else {
                panelX = ui.mx - panelGrabX - foldShift;
                panelY = ui.my - panelGrabY;
            }
        }
        float[] pr = panelRect(ui.w, ui.h);
        float px = pr[0];
        float py = pr[1];
        boolean working = dragging != null || resizing >= 0;

        // ── the element's menu takes the mouse before anything under it ──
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
        boolean overPanel = movingPanel || !working && !overMenu && ui.hover(px, py, pw, ph);

        // The selected module: its rectangle (GUI pixels), its size buttons (UI units) and the corner handles.
        float selX = 0;
        float selY = 0;
        float selW = 0;
        float selH = 0;
        float tbx = 0;
        float tby = 0;
        boolean overTools = false;
        int overHandle = -1;
        if (selected != null) {
            selX = selected.left(sw);
            selY = selected.top(sh);
            selW = selected.scaledW();
            selH = selected.scaledH();
            // Beside the module (right, else left), so they never cover the module stacked below it; under or
            // above it only when it is too wide for that.
            tbx = (selX + selW) / s + 8;
            tby = (selY + selH / 2f) / s - TOOLS_H / 2f;
            if (tbx + TOOLS_W > ui.w - 2) tbx = selX / s - TOOLS_W - 8;
            if (tbx < 2) {
                tbx = Math.max(2, Math.min(ui.w - TOOLS_W - 2, (selX + selW / 2f) / s - TOOLS_W / 2f));
                tby = (selY + selH) / s + 8;
                if (tby + TOOLS_H > ui.h - 2) tby = selY / s - TOOLS_H - 8;
            }
            tby = Math.max(2, Math.min(ui.h - TOOLS_H - 2, tby));
            overTools = !working && !overMenu && ui.hover(tbx, tby, TOOLS_W, TOOLS_H);
            if (!working && !overTools && !overPanel && !overMenu) overHandle = handleAt(ui.mx, ui.my, selX / s, selY / s, selW / s, selH / s);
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
        if (!overPanel && !overTools && overHandle < 0 && resizing < 0 && !overMenu) {
            for (int i = Modules.HUD.size() - 1; i >= 0; i--) {
                HudModule m = Modules.HUD.get(i);
                if (!m.enabled() || m.w <= 0) continue;
                float x = m.left(sw);
                float y = m.top(sh);
                // (a small element that lies on a large one – the words of a song, the title – is the one that is meant)
                if (mx >= x && mx < x + m.scaledW() && my >= y && my < y + m.scaledH()
                        && (hover == null || m.scaledW() * m.scaledH() < hover.scaledW() * hover.scaledH() * 0.8f)) hover = m;
            }
        }
        if (ui.pressed && hover != null) {
            pressedOn = hover;
            selected = hover;
            pressX = mx;
            pressY = my;
            grabX = mx - hover.left(sw);
            grabY = my - hover.top(sh);
            ui.pressed = false;
        } else if (ui.pressed && !overPanel && !overTools && !overMenu) selected = null; // a click on empty space
        if (pressedOn != null && dragging == null && ui.down && Math.hypot(mx - pressX, my - pressY) > 3) {
            commit();
            dragging = pressedOn;
        }
        if (!ui.down) {
            pressedOn = null;
            if (dragging != null) {
                dragging = null;
                guides = List.of();
                cfg.markDirty();
                commit(); // one drag, one step back
            }
        }
        if (dragging != null) drag(dragging, mx - grabX, my - grabY, sw, sh);
        if (ui.scroll != 0 && hover != null) {
            setScale(hover, hover.scale.value() + (ui.scroll > 0 ? 0.05f : -0.05f), 20f);
            ui.scroll = 0;
        }
        if (ui.rightPressed && hover != null) {
            selected = hover;
            openMenu(hover, ui.mx + 2, ui.my + 2, ui);
            ui.rightPressed = false;
        }

        // ── the HUD itself, in GUI pixels: the grid, the centre lines and every element (after the mouse was handled,
        // so a dragged element and its frame move in the same frame) ──
        d.push();
        d.scale(1f / s);
        float gridShow = ui.anim("grid", cfg.hudGrid > 0 ? 1f : 0f, 12f);
        int grid = cfg.hudGrid > 0 ? cfg.hudGrid : lastGrid;
        if (cfg.hudGrid > 0) lastGrid = cfg.hudGrid;
        if (gridShow > 0.02f && grid > 0) {
            int n = 0;
            for (float x = grid; x < sw; x += grid, n++) d.fill(x - 0.5f, 0, 1, sh, Draw.alpha(0xFFFFFFFF, (n % 4 == 3 ? 0.2f : 0.09f) * gridShow));
            n = 0;
            for (float y = grid; y < sh; y += grid, n++) d.fill(0, y - 0.5f, sw, 1, Draw.alpha(0xFFFFFFFF, (n % 4 == 3 ? 0.2f : 0.09f) * gridShow));
        }
        // faint centre lines
        d.fill(sw / 2f - 0.5f, 0, 1, sh, 0x18FFFFFF);
        d.fill(0, sh / 2f - 0.5f, sw, 1, 0x18FFFFFF);
        Hammer.drawHud(d, true);
        d.pop();

        // ── frames, names, handles and guides, in UI units (the same size on the screen at any GUI scale) ──
        float pulse = 0.5f + 0.5f * (float) Math.sin(ui.time * 3.2f);
        for (HudModule m : Modules.HUD) {
            if (!m.enabled() || m.w <= 0) continue;
            float x = m.left(sw) / s;
            float y = m.top(sh) / s;
            float w = m.scaledW() / s;
            float h = m.scaledH() / s;
            boolean chosen = m == selected;
            boolean hot = m == hover || m == dragging || m == menuFor;
            float a = ui.hoverAnim("el." + m.id, hot || chosen);
            if (!chosen) {
                if (a > 0.02f) d.rrect(x, y, w, h, 2, Draw.alpha(Theme.accent(), 0.10f * a));
                d.frame(x - 0.75f, y - 0.75f, w + 1.5f, h + 1.5f, 1.5f, 0.75f, Draw.mix(Draw.alpha(Theme.accent(), 0.42f), Theme.accentLight(), a));
            }
            // a name plate over what the mouse is on (the selected one says its name on the frame)
            if (hot && !chosen && dragging == null && resizing < 0) label(d, ui, m.name() + percent(m), x, y, w, h, a, false);
        }
        if (selected != null) {
            float x = selected.left(sw) / s;
            float y = selected.top(sh) / s;
            float w = selected.scaledW() / s;
            float h = selected.scaledH() / s;
            boolean still = !working && Hammer.animations();
            // the frame glides from one element to the next; while you drag or resize it sticks to the element
            float fx = still ? ui.anim("sel.x", x, 26f) : set(ui, "sel.x", x);
            float fy = still ? ui.anim("sel.y", y, 26f) : set(ui, "sel.y", y);
            float fw = still ? ui.anim("sel.w", w, 26f) : set(ui, "sel.w", w);
            float fh = still ? ui.anim("sel.h", h, 26f) : set(ui, "sel.h", h);
            d.shadow(fx - 1, fy - 1, fw + 2, fh + 2, 7 + 2 * pulse, Draw.alpha(Theme.accent(), 0.30f + 0.14f * pulse));
            d.frame(fx - 2.5f, fy - 2.5f, fw + 5, fh + 5, 4, 1.25f, Theme.accent());
            d.frame(fx - 1.25f, fy - 1.25f, fw + 2.5f, fh + 2.5f, 3, 0.75f, 0xF2FFFFFF);
            for (int i = 0; i < 4; i++) {
                float hx = i == 0 || i == 2 ? fx - 1.9f : fx + fw + 1.9f;
                float hy = i == 0 || i == 1 ? fy - 1.9f : fy + fh + 1.9f;
                boolean hotHandle = i == overHandle || i == resizing;
                float g = ui.anim("handle." + i, hotHandle ? 1f : 0f, 22f);
                float r = 3.4f + 1.4f * g;
                if (g > 0.02f) d.shadow(hx - r, hy - r, r * 2, r * 2, 6, Draw.alpha(Theme.accent(), 0.6f * g));
                d.rrect(hx - r - 1, hy - r - 1, r * 2 + 2, r * 2 + 2, 2.6f, 0xFF140E08);
                d.rrect(hx - r, hy - r, r * 2, r * 2, 1.8f, Draw.mix(0xFFFFFFFF, Theme.accentLight(), g));
                d.rrect(hx - r + 1.3f, hy - r + 1.3f, r * 2 - 2.6f, r * 2 - 2.6f, 1f, Draw.mix(Theme.accent(), 0xFFFFFFFF, g));
            }
            // what you are doing right now: where it is while it moves, how big while it grows
            String badge = dragging == selected ? Hammer.t("editor.badge.pos", Math.round(selected.left(sw)), Math.round(selected.top(sh)))
                    : resizing >= 0 ? Hammer.t("editor.badge.size", Math.round(selected.scale.value() * 100), Math.round(selected.scaledW()), Math.round(selected.scaledH()))
                    : selected.name() + percent(selected);
            label(d, ui, badge, fx, fy, fw, fh, 1f, true);
        } else {
            set(ui, "sel.x", ui.mx);
            set(ui, "sel.y", ui.my);
            set(ui, "sel.w", 0);
            set(ui, "sel.h", 0);
        }
        for (HudSnap.Guide g : guides) {
            int c = g.kind() == HudSnap.Kind.CENTER ? Theme.accentLight() : Theme.accent();
            float at = g.at() / s;
            float from = g.from() / s;
            float to = g.to() / s;
            if (g.vertical()) {
                d.fill(at - 1.75f, from, 3.5f, to - from, Draw.alpha(c, 0.22f));
                d.fill(at - 0.5f, from, 1, to - from, c);
                if (g.kind() == HudSnap.Kind.ELEMENT) {
                    d.rrect(at - 2, from - 2, 4, 4, 2, c);
                    d.rrect(at - 2, to - 2, 4, 4, 2, c);
                }
            } else {
                d.fill(from, at - 1.75f, to - from, 3.5f, Draw.alpha(c, 0.22f));
                d.fill(from, at - 0.5f, to - from, 1, c);
                if (g.kind() == HudSnap.Kind.ELEMENT) {
                    d.rrect(from - 2, at - 2, 4, 4, 2, c);
                    d.rrect(to - 2, at - 2, 4, 4, 2, c);
                }
            }
        }

        // size buttons of the selected module (hidden while it is being moved)
        if (selected != null && !working) {
            d.shadow(tbx, tby, TOOLS_W, TOOLS_H, 8, 0x73000000);
            d.panel(tbx, tby, TOOLS_W, TOOLS_H, 7, 0xF5140E08, Theme.LINE_STRONG);
            if (ui.button("size.minus", "-", null, tbx + 2, tby + 2, 24, TOOLS_H - 4, Ui.Style.GHOST, selected.scale.value() > selected.scale.min + 0.001f)) resizeSelected(-0.05f);
            d.textCentered(Math.round(selected.scale.value() * 100) + "%", tbx + 46, tby + (TOOLS_H - d.lineHeight(8.5f, Font.BOLD)) / 2f, 8.5f, Theme.accentLight(), Font.BOLD);
            if (ui.button("size.plus", "+", null, tbx + 66, tby + 2, 24, TOOLS_H - 4, Ui.Style.GHOST, selected.scale.value() < selected.scale.max - 0.001f)) resizeSelected(0.05f);
            d.fill(tbx + 91.5f, tby + 5, 0.75f, TOOLS_H - 10, Theme.LINE);
            if (toolIcon(ui, "size.menu", "menu", tbx + 94, tby + 2, TOOLS_H - 4, Hammer.t("editor.menu_tip"), menuFor == selected)) {
                if (menuFor == selected) menuFor = null;
                else openMenu(selected, tbx, tby + TOOLS_H + 4, ui);
            }
        }

        // centre panel (hidden while dragging so it never covers the spot you aim for)
        float show = ui.anim("panel", working ? 0f : 1f, 14f);
        if (show > 0.05f) {
            d.shadow(px, py, pw, ph, 16, Draw.alpha(0xFF000000, 0.5f * show));
            d.panel(px, py, pw, ph, folded ? 9 : 12, Draw.alpha(Theme.PANEL_SOLID, 0.94f * show), Draw.alpha(movingPanel ? Theme.accent() : Theme.LINE_STRONG, show));
            if (folded) {
                // the folded bar: logo, name, unfold and done
                d.logo(px + 8, py + 6, 18, Draw.alpha(0xFFFFFFFF, show));
                d.textIn(Hammer.t("editor.title"), px + 31, py, ph, 9.5f, Draw.alpha(Theme.TEXT, show), Font.BOLD);
                if (!working) {
                    if (ui.iconButton("unfold", "maximize", px + pw - 50, py + 5, 20, Hammer.t("editor.unfold"))) folded = false;
                    if (ui.iconButton("done.small", "check", px + pw - 26, py + 5, 20, Hammer.t("menu.done"))) {
                        Hammer.back(this);
                        return;
                    }
                }
            } else {
                d.logo(px + 14, py + 12, 24, Draw.alpha(0xFFFFFFFF, show));
                d.text(Hammer.t("editor.title"), px + 46, py + 12, 12, Draw.alpha(Theme.TEXT, show), Font.BOLD);
                // under the title: what just happened (a few seconds), else the short how-to
                float said = Math.max(0f, Math.min(1f, 3.5f - (ui.time - statusAt)));
                if (status != null && said > 0) d.text(d.ellipsis(status, pw - 84, 7.5f, Font.MEDIUM), px + 46, py + 28, 7.5f, Draw.alpha(Theme.accentLight(), show * said), Font.MEDIUM);
                if (said < 1) d.text(d.ellipsis(Hammer.t("editor.hint"), pw - 84, 7.5f, Font.MEDIUM), px + 46, py + 28, 7.5f, Draw.alpha(Theme.MUTED, show * (1 - said)), Font.MEDIUM);
                if (!working && ui.iconButton("fold", "down", px + pw - 30, py + 10, 20, Hammer.t("editor.fold"))) folded = true;
                // the tools in the panel's head: undo, redo, the grid and the snapping
                if (!working) {
                    float tx = px + pw - 36 - 4 * 21;
                    float ty = py + 8;
                    if (toolIcon(ui, "undo", "reset", tx, ty, 18, Hammer.t("editor.undo"), false, canUndo())) say(Hammer.t(undo() ? "editor.status.undone" : "editor.status.nothing"), ui);
                    if (toolIcon(ui, "redo", "redo", tx + 21, ty, 18, Hammer.t("editor.redo"), false, canRedo())) say(Hammer.t(redo() ? "editor.status.redone" : "editor.status.nothing_redo"), ui);
                    if (toolIcon(ui, "grid", "grid", tx + 42, ty, 18, Hammer.t("editor.grid_tip"), cfg.hudGrid > 0, true)) {
                        nextGrid();
                        say(gridText(cfg), ui);
                    }
                    if (cfg.hudGrid > 0) d.textRight(String.valueOf(cfg.hudGrid), tx + 42 + 17, ty + 11, 5f, Theme.accentLight(), Font.BOLD);
                    if (toolIcon(ui, "snap", "magnet", tx + 63, ty, 18, Hammer.t("editor.snap_tip"), cfg.hudSnap, true)) {
                        cfg.hudSnap = !cfg.hudSnap;
                        cfg.markDirty();
                        say(Hammer.t("editor.snap") + ": " + Hammer.t(cfg.hudSnap ? "editor.on" : "editor.off"), ui);
                    }
                    d.fill(px + pw - 33.5f, py + 12, 0.75f, 12, Draw.alpha(Theme.LINE, show));
                }
                List<String> more = d.wrap(Hammer.t("editor.hint2"), pw - 28, 7.5f, Font.MEDIUM, 2);
                for (int i = 0; i < more.size(); i++) d.text(more.get(i), px + 14, py + 45 + i * 10.5f, 7.5f, Draw.alpha(Theme.DIM, show), Font.MEDIUM);
                // the panel itself is in the way of a module? say how to get it out of the way
                d.icon("move", px + 14, py + 67, 8, Draw.alpha(Theme.accentLight(), show));
                d.text(d.ellipsis(Hammer.t("editor.move_hint"), pw - 40, 7.5f, Font.MEDIUM), px + 26, py + 67, 7.5f, Draw.alpha(Theme.accentLight(), show), Font.MEDIUM);
                // one slider: the size of the selected module, or of the whole HUD when none is selected
                float sy = py + 84;
                d.rrect(px + 12, sy, pw - 24, 22, 7, Draw.alpha(0xFFFFFFFF, 0.04f * show));
                boolean one = selected != null;
                String what = one ? Hammer.t("editor.size_of", selected.name()) : Hammer.t("settings.hud_scale");
                float value = one ? selected.scale.value() : cfg.hudScaleInUse();
                d.textIn(d.ellipsis(what, pw - 24 - 160, 8, Font.MEDIUM), px + 21, sy, 22, 8, Draw.alpha(Theme.TEXT, show), Font.MEDIUM);
                d.textRight(Math.round(value * 100) + "%", px + pw - 21, sy + (22 - d.lineHeight(8, Font.BOLD)) / 2f, 8, Draw.alpha(Theme.accentLight(), show), Font.BOLD);
                if (!working) {
                    if (one) {
                        float v = ui.slider("onescale", value, selected.scale.min, selected.scale.max, 0.05f, px + pw - 21 - 34 - 100, sy + 4, 100);
                        if (Math.abs(v - value) > 0.001f) setScale(selected, v, 20f);
                    } else cfg.setHudScale(ui.slider("hudscale", value, Config.HUD_SCALE_MIN, Config.HUD_SCALE_MAX, 0.05f, px + pw - 21 - 34 - 100, sy + 4, 100));
                }
                if (dragging == null) {
                    float bw = (pw - 28 - 16) / 3f;
                    float by = py + ph - 34;
                    if (ui.button("mods", Hammer.t("editor.mods"), "puzzle", px + 14, by, bw, 24, Ui.Style.SECONDARY)) {
                        if (parent instanceof ModMenuScreen) Hammer.back(this);
                        else {
                            ModMenuScreen menu = new ModMenuScreen();
                            menu.parent = this;
                            Hammer.open(menu);
                        }
                        return;
                    }
                    if (ui.button("reset", Hammer.t("editor.reset"), "reset", px + 14 + bw + 8, by, bw, 24, Ui.Style.SECONDARY)) {
                        commit();
                        for (HudModule m : Modules.HUD) {
                            m.resetPosition();
                            m.scale.reset();
                        }
                        cfg.setHudScale(1f);
                        say(Hammer.t("editor.status.reset"), ui);
                    }
                    if (ui.button("done", Hammer.t("menu.done"), "check", px + 14 + (bw + 8) * 2, by, bw, 24, Ui.Style.PRIMARY)) Hammer.back(this);
                }
            }
            // A press on a free spot of the panel (not a button or the slider) grabs the panel itself.
            if (ui.pressed && !working && !overMenu && ui.hover(px, py, pw, ph)) {
                movingPanel = true;
                panelGrabX = ui.mx - px;
                panelGrabY = ui.my - py;
                ui.pressed = false;
            }
        }

        // ── the element's menu, on top of everything ──
        if (menuFor != null) {
            float in = Hammer.animations() ? Math.min(1f, (ui.time - menuAt) / 0.12f) : 1f;
            float ease = 1f - (1f - in) * (1f - in);
            float my0 = menuY - 4 * (1 - ease);
            d.shadow(menuX, my0, MENU_W, menuH, 12, Draw.alpha(0xFF000000, 0.55f * ease));
            d.panel(menuX, my0, MENU_W, menuH, 8, Draw.alpha(Theme.PANEL_SOLID, 0.98f * ease), Draw.alpha(Theme.LINE_STRONG, ease));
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
                if (a > 0.02f) d.rrect(menuX + 4, ry, MENU_W - 8, MENU_ROW - 1, 5, Draw.alpha(danger ? Theme.ERR : Theme.accent(), 0.16f * a * ease));
                int color = off ? Theme.DIM : Draw.mix(danger ? 0xFFFFB4B4 : Theme.MUTED, danger ? 0xFFFFD2D2 : Theme.TEXT, a);
                d.icon(it[1], menuX + 10, ry + (MENU_ROW - 1 - 8) / 2f, 8, Draw.alpha(color, ease));
                d.textIn(Hammer.t("editor.menu." + it[0]), menuX + 24, ry, MENU_ROW - 1, 8, Draw.alpha(color, ease), Font.MEDIUM);
            }
        }
    }

    private int lastGrid = GRIDS[1];

    private static float set(Ui ui, String id, float value) {
        return ui.anim(id, value, 100000f);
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

    /** A name plate (or the live badge) over an element; under it when there is no room above. */
    private static void label(Draw d, Ui ui, String text, float x, float y, float w, float h, float alpha, boolean strong) {
        float size = 7.5f;
        float lw = d.textWidth(text, size, Font.BOLD) + 10;
        float lh = 13;
        float lx = Math.max(2, Math.min(ui.w - lw - 2, x - (strong ? 2.5f : 0.75f)));
        float ly = y - lh - (strong ? 6 : 4);
        if (ly < 2) ly = y + h + (strong ? 6 : 4);
        if (ly + lh > ui.h - 2) ly = Math.max(2, y + 2);
        d.rrect(lx, ly, lw, lh, 4, Draw.alpha(strong ? Theme.accent() : 0xFF140E08, (strong ? 0.96f : 0.9f) * alpha));
        if (!strong) d.frame(lx, ly, lw, lh, 4, 0.75f, Draw.alpha(Theme.accent(), 0.5f * alpha));
        d.textIn(text, lx + 5, ly, lh, size, Draw.alpha(strong ? Theme.INK : Theme.accentLight(), alpha), Font.BOLD);
    }

    private static boolean toolIcon(Ui ui, String id, String icon, float x, float y, float size, String tip, boolean lit) {
        return toolIcon(ui, id, icon, x, y, size, tip, lit, true);
    }

    /** A square tool button: lit while its tool is on, dim while there is nothing for it to do. */
    private static boolean toolIcon(Ui ui, String id, String icon, float x, float y, float size, String tip, boolean lit, boolean enabled) {
        Draw d = ui.d;
        boolean hot = ui.hover(x, y, size, size);
        float a = ui.hoverAnim(id, hot && enabled);
        if (lit) d.panel(x, y, size, size, 6, Draw.mix(Theme.PANEL_SOLID, Theme.accent(), 0.26f + 0.1f * a), Draw.alpha(Theme.accent(), 0.85f));
        else d.rrect(x, y, size, size, 6, Draw.alpha(0xFFFFFFFF, 0.05f + 0.07f * a));
        float is = Math.min(10, size * 0.5f);
        d.icon(icon, x + (size - is) / 2f, y + (size - is) / 2f, is, !enabled ? Draw.alpha(Theme.DIM, 0.6f) : lit ? Theme.accentLight() : Draw.mix(Theme.MUTED, Theme.TEXT, a));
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

    // ───────────── the element's menu ─────────────

    private void openMenu(HudModule m, float x, float y, Ui ui) {
        menuFor = m;
        menuX = x;
        menuY = y;
        menuAt = ui.time;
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
            case "hide" -> hide(m, ui);
            default -> {
            }
        }
        return false;
    }

    /** The panel back in the middle, unfolded (tests; a new game session starts like this too). */
    public static void resetPanel() {
        panelX = Float.NaN;
        panelY = Float.NaN;
        folded = false;
    }

    /** The panel's rectangle in UI units for a screen of this size: {x, y, w, h} (tests). */
    public static float[] panelRect(float uiW, float uiH) {
        float pw = folded ? FOLD_W : FULL_W;
        float ph = folded ? FOLD_H : FULL_H;
        float px = (Float.isNaN(panelX) ? (uiW - FULL_W) / 2f : panelX) + (folded ? (FULL_W - FOLD_W) / 2f : 0);
        float py = Float.isNaN(panelY) ? Math.max(60, uiH * 0.5f - FULL_H / 2f) : panelY;
        return new float[] {Math.max(2, Math.min(uiW - pw - 2, px)), Math.max(2, Math.min(uiH - ph - 2, py)), pw, ph};
    }

    public static boolean folded() {
        return folded;
    }

    /** The guide lines of the drag going on (tests). */
    public List<HudSnap.Guide> guides() {
        return guides;
    }

    /** Moves the dragged module to (x, y) GUI pixels, snapping to edges, the centre, other modules and the grid. */
    private void drag(HudModule m, float x, float y, float sw, float sh) {
        Config cfg = Hammer.config();
        List<float[]> others = new ArrayList<>();
        for (HudModule o : Modules.HUD) {
            if (o == m || !o.enabled() || o.w <= 0) continue;
            others.add(new float[] {o.left(sw), o.top(sh), o.scaledW(), o.scaledH()});
        }
        HudSnap.Result r = HudSnap.snap(x, y, m.scaledW(), m.scaledH(), sw, sh, others, cfg.hudSnap ? HudSnap.REACH : 0f, cfg.hudGrid);
        guides = r.guides();
        m.moveTo(r.x(), r.y(), sw, sh);
    }
}
