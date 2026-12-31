package pl.hammershop.client.screens;

import pl.hammershop.client.Hammer;
import pl.hammershop.client.api.Gfx;
import pl.hammershop.client.api.Platform;
import pl.hammershop.client.api.Platform.Enchanted;
import pl.hammershop.client.core.Anvil;
import pl.hammershop.client.ui.Draw;
import pl.hammershop.client.ui.Font;
import pl.hammershop.client.ui.Glass;
import pl.hammershop.client.ui.Theme;

import java.util.ArrayList;
import java.util.List;

/** The plate beside the open anvil: which book goes on what, step by step, and how many levels it takes ({@link Anvil}). */
public final class AnvilHelp {
    private static final float W = 172;
    private static final long LOOK_MS = 400;

    private List<Enchanted> seen = List.of();
    private List<Enchanted> targets = List.of();
    private Anvil.Answer answer;
    private int pick;
    private Object picked;
    private long lookedAt;
    private String known = "";
    private float[] before, after; // the two arrows

    /** `left`: where the anvil's own window begins, `right`: where it ends (GUI pixels). */
    public void render(Gfx g, float left, float right, float mx, float my) {
        long now = System.currentTimeMillis();
        if (now - lookedAt > LOOK_MS) {
            lookedAt = now;
            look();
        }
        before = after = null;
        if (answer == null) return;
        float w = g.width(), h = g.height();
        float x = left - W - 8;
        if (x < 4) x = right + 8;
        if (x + W > w - 4) return; // a narrow window: the anvil matters more
        Draw d = new Draw(g);
        d.g.above();
        float scale = 1f;
        List<Anvil.Step> steps = answer.steps();
        float row = 27, height = 40 + steps.size() * row + 24 + (answer.leftOut() > 0 ? 10 : 0);
        if (height > h - 12) {
            row = Math.max(20, (h - 12 - 64) / steps.size());
            height = 40 + steps.size() * row + 24 + (answer.leftOut() > 0 ? 10 : 0);
        }
        float y = Math.max(6, (h - height) / 2f);
        d.push();
        d.scale(scale);
        d.shadow(x, y, W, height, 12, 0x88000000);
        if (Glass.on()) Glass.popup(d, x, y, W, height, 10);
        else d.panel(x, y, W, height, 10, 0xF0140E08, Theme.LINE_STRONG);
        d.icon("anvil", x + 10, y + 9, 11, Theme.accent());
        d.text(Hammer.t("module.anvil"), x + 26, y + 8.5f, 9.5f, Theme.TEXT, Font.BOLD);
        // whose turn it is: with more than one item, arrows change it
        Enchanted t = answer.target();
        String name = t.name();
        float ty = y + 23;
        boolean many = targets.size() > 1;
        if (many) {
            before = new float[] {x + 8, ty - 2, 14, 14};
            after = new float[] {x + W - 22, ty - 2, 14, 14};
            d.icon("left", x + 11, ty + 1, 8, in(before, mx, my) ? Theme.accentLight() : Theme.MUTED);
            d.icon("right", x + W - 19, ty + 1, 8, in(after, mx, my) ? Theme.accentLight() : Theme.MUTED);
        }
        d.textCentered(d.ellipsis(name, W - (many ? 52 : 20), 8, Font.MEDIUM), x + W / 2, ty + 1, 8, Theme.accentLight(), Font.MEDIUM);
        float sy = y + 39;
        for (int i = 0; i < steps.size(); i++, sy += row) {
            Anvil.Step s = steps.get(i);
            boolean first = i == 0;
            d.rrect(x + 6, sy, W - 12, row - 3, 6, first ? Draw.alpha(Theme.accent(), 0.2f) : Draw.alpha(0xFFFFFFFF, 0.045f));
            if (first) d.frame(x + 6, sy, W - 12, row - 3, 6, 1, Draw.alpha(Theme.accent(), 0.6f));
            float iy = sy + (row - 3 - 16) / 2f;
            thing(d, g, s.left(), x + 11, iy);
            d.text("+", x + 30, sy + (row - 3) / 2 - 5, 9, Theme.MUTED, Font.BOLD);
            thing(d, g, s.right(), x + 38, iy);
            String cost = String.valueOf(s.cost());
            boolean dear = s.cost() > Anvil.LIMIT;
            float cw = d.textWidth(cost, 9, Font.BOLD);
            d.textRight(cost, x + W - 12, sy + (row - 3) / 2 - 5.2f, 9, dear ? Theme.WARN : 0xFF8BE36A, Font.BOLD);
            String gives = String.join(", ", names(s.right()));
            if (s.left().from != null && s.left().from.book()) gives = String.join(", ", names(s.left())) + " + " + gives; // (which two books: they look alike)
            float room = W - 60 - 18 - cw;
            List<String> lines = d.wrap(gives, room, 6.8f, Font.MEDIUM, row > 24 ? 2 : 1);
            float ly = sy + (row - 3) / 2 - lines.size() * 4.2f;
            for (String l : lines) {
                d.text(l, x + 58, ly, 6.8f, first ? Theme.TEXT : Theme.MUTED, Font.MEDIUM);
                ly += 8.4f;
            }
        }
        sy += 2;
        d.text(Hammer.t("anvil.total"), x + 10, sy + 2, 8, Theme.MUTED, Font.MEDIUM);
        d.textRight(Hammer.t("anvil.levels", answer.total()), x + W - 12, sy + 1.5f, 9, answer.tooMuch() ? Theme.WARN : 0xFF8BE36A, Font.BOLD);
        String foot = answer.tooMuch() ? Hammer.t("anvil.too_much") : answer.leftOut() > 0 ? Hammer.t("anvil.left_out", answer.leftOut()) : "";
        if (!foot.isEmpty()) d.text(d.ellipsis(foot, W - 20, 6.8f, Font.MEDIUM), x + 10, sy + 13, 6.8f, answer.tooMuch() ? Theme.WARN : Theme.DIM, Font.MEDIUM);
        d.pop();
    }

    /** An item of the inventory – or, for what a step makes, its first item with the step's number. */
    private static void thing(Draw d, Gfx g, Anvil.Thing t, float x, float y) {
        Enchanted e = t.from != null ? t.from : root(t);
        if (e != null) g.item(e.stack(), Math.round(x), Math.round(y));
        if (t.step == 0) return;
        d.g.above();
        d.circle(x + 14, y + 13.5f, 4.6f, Theme.accent());
        d.textCentered(String.valueOf(t.step), x + 14, y + 9.9f, 6.8f, Theme.INK, Font.BOLD);
    }

    private static final java.util.Map<Anvil.Thing, Enchanted> ROOTS = new java.util.WeakHashMap<>();

    private static Enchanted root(Anvil.Thing t) {
        return ROOTS.get(t);
    }

    private static List<String> names(Anvil.Thing t) {
        List<String> out = new ArrayList<>();
        if (t.from != null) return t.from.shown();
        for (java.util.Map.Entry<String, Integer> e : t.levels().entrySet()) {
            String known = NAMES.get(e.getKey());
            out.add((known == null ? e.getKey() : known) + (e.getValue() > 1 ? " " + pl.hammershop.client.core.Fmt.roman(e.getValue()) : ""));
        }
        return out;
    }

    private static final java.util.Map<String, String> NAMES = new java.util.HashMap<>();

    private void look() {
        Platform p = Hammer.platform();
        seen = p.enchantedItems();
        StringBuilder s = new StringBuilder();
        for (Enchanted e : seen) s.append(e.name()).append(e.shown()).append(e.work()).append('x').append(e.count()).append(';');
        s.append(pick);
        String now = s.toString();
        if (now.equals(known)) return;
        known = now;
        targets = Anvil.targets(seen, p::enchantFits);
        for (int i = 0; i < targets.size(); i++) if (targets.get(i).stack() == picked) pick = i;
        pick = targets.isEmpty() ? 0 : Math.floorMod(pick, targets.size());
        answer = targets.isEmpty() ? null : Anvil.solve(targets.get(pick), seen, p::enchantFits);
        if (answer == null) return;
        picked = answer.target().stack();
        for (Enchanted e : seen) for (int i = 0; i < e.ids().size(); i++) NAMES.put(e.ids().get(i).replaceFirst("^minecraft:", ""), e.shown().get(i).replaceFirst(" [IVX]+$", ""));
        for (Anvil.Step step : answer.steps()) ROOTS.put(step.made(), step.left().from != null ? step.left().from : ROOTS.get(step.left()));
    }

    private static boolean in(float[] r, float mx, float my) {
        return r != null && mx >= r[0] && my >= r[1] && mx < r[0] + r[2] && my < r[1] + r[3];
    }

    /** A click beside the anvil; true = it was ours. */
    public boolean click(float mx, float my) {
        boolean b = in(before, mx, my), a = in(after, mx, my);
        if (!a && !b) return false;
        pick += a ? 1 : -1;
        picked = null;
        lookedAt = 0;
        Hammer.platform().clickSound();
        return true;
    }

    /** The anvil was closed. */
    public void forget() {
        known = "";
        answer = null;
        picked = null;
        pick = 0;
        lookedAt = 0;
    }

    /** What is on the plate now (tests). */
    Anvil.Answer answer() {
        return answer;
    }
}
