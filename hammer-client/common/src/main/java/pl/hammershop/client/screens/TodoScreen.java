package pl.hammershop.client.screens;

import pl.hammershop.client.Hammer;
import pl.hammershop.client.core.Todo;
import pl.hammershop.client.ui.Draw;
import pl.hammershop.client.ui.Font;
import pl.hammershop.client.ui.Input;
import pl.hammershop.client.ui.Theme;
import pl.hammershop.client.ui.Ui;
import pl.hammershop.client.ui.UiScreen;

import java.util.ArrayList;
import java.util.List;

/** „Lista zadań” of the current world: write a task, tick it off, remove it. The HUD pins the same list. */
public class TodoScreen extends UiScreen {
    private String text = "";
    /** The field takes the keyboard when the list opens (and again after each task added): open, type, Enter. */
    private boolean wantsFocus = true;

    @Override
    public boolean escapeWhileTyping() {
        return true; // the field has the keyboard from the start: one Esc must be enough to leave
    }

    @Override
    public void render(Ui ui) {
        Draw d = ui.d;
        float in = ui.enter(0f, 0.3f);
        Backdrop.dim(ui, 0.6f * in);
        String world = Hammer.game().worldKey();
        List<Todo.Task> list = new ArrayList<>(Todo.of(world));

        float pw = Math.min(400, ui.w - 32);
        float ph = Math.min(372, ui.h - 28);
        float px = (ui.w - pw) / 2f;
        float py = (ui.h - ph) / 2f + (1 - in) * 14;
        d.shadow(px, py, pw, ph, 22, 0x99000000);
        d.panel(px, py, pw, ph, 14, Theme.PANEL, Theme.LINE_STRONG);

        float x = px + 18, w = pw - 36;
        d.rrect(x, py + 16, 28, 28, 9, Draw.alpha(Theme.accent(), 0.16f));
        d.icon("tasks", x + 7.5f, py + 23.5f, 13, Theme.accent());
        d.text(Hammer.t("todo.title"), x + 38, py + 15, 13.5f, Theme.TEXT, Font.BOLD);
        d.text(d.ellipsis(Hammer.t("todo.sub", Hammer.worldLabel(world), list.size() - Todo.open(world), list.size()), w - 80, 8, Font.MEDIUM), x + 38, py + 32, 8, Theme.DIM, Font.MEDIUM);
        if (ui.iconButton("close", "close", px + pw - 40, py + 17, 24, Hammer.t("menu.back"))) {
            Hammer.back(this);
            return;
        }

        // a new task: Enter in the field or the button
        float ay = py + 58;
        float addW = 92;
        boolean room = list.size() < Todo.LIMIT && !world.isEmpty();
        if (wantsFocus && room) ui.focus("todo.text");
        wantsFocus = false;
        boolean enter = ui.focused("todo.text") && ui.keyPressed(Input.KEY_ENTER);
        text = ui.textField("todo.text", text, Hammer.t(room ? "todo.placeholder" : "todo.full"), "pen", x, ay, w - addW - 8, 28);
        if (text.length() > Todo.MAX_TEXT) text = text.substring(0, Todo.MAX_TEXT);
        boolean add = ui.button("todo.add", Hammer.t("todo.add"), "plus", x + w - addW, ay, addW, 28, Ui.Style.PRIMARY, room && !text.isBlank());
        if ((add || enter) && room && Todo.add(world, text)) {
            text = "";
            wantsFocus = true;
            list = new ArrayList<>(Todo.of(world));
        }

        float top = ay + 40;
        float height = ph - (top - py) - 46;
        float rowH = 28;
        if (list.isEmpty()) {
            d.icon("tasks", x + w / 2f - 12, top + height / 2f - 34, 24, Theme.DIM);
            d.textCentered(Hammer.t("todo.empty"), x + w / 2f, top + height / 2f, 10, Theme.MUTED, Font.BOLD);
            d.textCentered(Hammer.t("todo.empty.sub"), x + w / 2f, top + height / 2f + 15, 8, Theme.DIM, Font.MEDIUM);
        } else {
            ui.beginScroll("todo.list", x - 4, top, w + 8, height, list.size() * rowH + 4);
            float y = top + 2;
            for (Todo.Task t : list) {
                row(ui, world, t, x, y, w, rowH - 4);
                y += rowH;
            }
            ui.endScroll();
        }

        float fy = py + ph - 38;
        d.fill(x, fy - 6, w, 1, Theme.LINE);
        boolean anyDone = list.size() > Todo.open(world);
        if (ui.button("todo.clear", Hammer.t("todo.clear"), "trash", x + w - 140, fy, 140, 24, Ui.Style.SECONDARY, anyDone)) Todo.clearDone(world);
        d.textIn(d.ellipsis(Hammer.t("todo.hint"), w - 150, 7.5f, Font.MEDIUM), x, fy, 24, 7.5f, Theme.DIM, Font.MEDIUM);
    }

    private void row(Ui ui, String world, Todo.Task t, float x, float y, float w, float h) {
        Draw d = ui.d;
        String id = "todo." + System.identityHashCode(t);
        boolean hot = ui.hover(x, y, w, h);
        float a = ui.anim(id + ".done", t.done ? 1f : 0f, 16f);
        d.rrect(x, y, w, h, 8, Draw.alpha(0xFFFFFFFF, hot ? 0.05f : 0.025f));
        float bx = x + 9, by = y + (h - 13) / 2f;
        d.panel(bx, by, 13, 13, 4, Draw.mix(Theme.FIELD, Theme.accent(), a), Draw.mix(Theme.LINE_STRONG, Theme.accent(), a));
        if (a > 0.05f) d.check(bx + 2.5f, by + 2.5f, 8, Draw.alpha(Theme.INK, a));
        String label = d.ellipsis(t.text, w - 70, 9, Font.MEDIUM);
        float end = d.textIn(label, x + 30, y, h, 9, Draw.mix(Theme.TEXT, Theme.DIM, a), Font.MEDIUM);
        if (a > 0.05f) d.fill(x + 29, y + h / 2f, (end - x - 28) * a, 0.75f, Draw.alpha(Theme.DIM, 0.9f));
        if (ui.iconButton(id + ".del", "trash", x + w - 28, y + 2, 20, Hammer.t("todo.delete"))) {
            Todo.remove(world, t);
            return;
        }
        if (ui.click(x, y, w - 32, h)) {
            Hammer.platform().clickSound();
            Todo.toggle(t);
        }
    }
}
