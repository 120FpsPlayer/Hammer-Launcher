package pl.hammershop.client.screens;

import pl.hammershop.client.Hammer;
import pl.hammershop.client.api.Keys;
import pl.hammershop.client.core.Fmt;
import pl.hammershop.client.core.Measure;
import pl.hammershop.client.core.Plan;
import pl.hammershop.client.core.Plans;
import pl.hammershop.client.module.Modules;
import pl.hammershop.client.ui.Aura;
import pl.hammershop.client.ui.Draw;
import pl.hammershop.client.ui.Font;
import pl.hammershop.client.ui.Theme;
import pl.hammershop.client.ui.Ui;
import pl.hammershop.client.ui.UiScreen;

import java.io.IOException;
import java.nio.file.Files;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * „Plany budowli” (hold the key of the tape): the plans in the folder, the one that stands in the world – moved, turned, mirrored,
 * a layer at a time, with the list of its blocks – and the piece of the world between the tape's two corners saved as a new one.
 */
public final class PlansScreen extends UiScreen {
    private List<String> files = List.of();
    private long readAt;
    private String search = "";
    private String name = "";
    private String said = "";
    private boolean good;
    private float saidAt = -100;

    @Override
    public void opened() {
        readAt = 0;
    }

    private void files() {
        long now = System.currentTimeMillis();
        if (readAt != 0 && now - readAt < 2500) return;
        readAt = now;
        files = Plans.files();
    }

    private void say(Ui ui, String text, boolean fine) {
        said = text;
        good = fine;
        saidAt = ui.time;
    }

    @Override
    public void render(Ui ui) {
        Draw d = ui.d;
        float in = ui.enter(0f, 0.3f);
        Backdrop.dim(ui, 0.55f * in);
        files();
        float pw = Math.min(640, ui.w - 28), ph = Math.min(430, ui.h - 24);
        float px = (ui.w - pw) / 2f, py = (ui.h - ph) / 2f + (1 - in) * 14;
        d.shadow(px, py, pw, ph, 22, 0x99000000);
        Aura.panel(ui, px, py, pw, ph, 14, in);
        d.panel(px, py, pw, ph, 14, Theme.PANEL, Theme.LINE_STRONG);
        Aura.edge(ui, px, py, pw, ph, 14, in);
        float x = px + 18, w = pw - 36;
        d.rrect(x, py + 16, 28, 28, 9, Draw.alpha(Theme.accent(), 0.16f));
        d.icon("plan", x + 7.5f, py + 23.5f, 13, Theme.accent());
        d.text(Hammer.t("plans.title"), x + 38, py + 15, 13.5f, Theme.TEXT, Font.BOLD);
        d.text(d.ellipsis(Hammer.t("plans.sub"), w - 80, 8, Font.MEDIUM), x + 38, py + 32, 8, Theme.DIM, Font.MEDIUM);
        if (ui.iconButton("close", "close", px + pw - 40, py + 17, 24, Hammer.t("menu.back"))) {
            Hammer.back(this);
            return;
        }
        float top = py + 56, bottom = py + ph - 62, gap = 14, left = Math.min(236, w * 0.4f);
        list(ui, x, top, left, bottom - top);
        shown(ui, x + left + gap, top, w - left - gap, bottom - top);
        tape(ui, x, bottom + 8, w, 42);
        // what came of the last click
        float age = ui.time - saidAt;
        if (!said.isEmpty() && age < 5) {
            float a = Math.min(1f, Math.min(age / 0.2f, (5 - age) / 0.5f));
            float tw = d.textWidth(said, 8.5f, Font.BOLD) + 36, tx = (ui.w - tw) / 2f, ty = py - 12;
            d.panel(tx, ty, tw, 22, 8, Draw.alpha(0xFF140E08, 0.96f * a), Draw.alpha(good ? Theme.accent() : Theme.WARN, 0.7f * a));
            d.icon(good ? "ok" : "warning", tx + 9, ty + 6, 10, Draw.alpha(good ? Theme.accentLight() : Theme.WARN, a));
            d.text(said, tx + 25, ty + 6, 8.5f, Draw.alpha(Theme.TEXT, a), Font.BOLD);
        }
    }

    // ───────────── the folder ─────────────

    private void list(Ui ui, float x, float y, float w, float h) {
        Draw d = ui.d;
        search = ui.textField("plans.search", search, Hammer.t("plans.search"), "search", x, y, w - 32, 26);
        if (ui.iconButton("plans.folder", "folder", x + w - 26, y, 26, Hammer.t("plans.folder"))) {
            try {
                Files.createDirectories(Plans.folder());
                Hammer.platform().openUrl(Plans.folder().toUri().toString());
            } catch (IOException e) {
                say(ui, Hammer.t("plans.copy.failed"), false);
            }
        }
        String find = search.trim().toLowerCase(Locale.ROOT);
        List<String> hits = files.stream().filter(f -> f.toLowerCase(Locale.ROOT).contains(find)).toList();
        float top = y + 32, height = h - 32, row = 32;
        if (hits.isEmpty()) {
            d.icon("plan", x + w / 2f - 11, top + height / 2f - 46, 22, Theme.DIM);
            float ty = top + height / 2f - 14;
            for (String line : d.wrap(Hammer.t(files.isEmpty() ? "plans.empty" : "plans.none"), w - 16, 8, Font.MEDIUM, 5)) {
                d.textCentered(line, x + w / 2f, ty, 8, Theme.MUTED, Font.MEDIUM);
                ty += 11;
            }
            return;
        }
        String now = Plans.shownFile();
        ui.beginScroll("plans.list", x - 2, top, w + 4, height, hits.size() * row);
        float ry = top;
        for (String f : hits) {
            boolean is = f.equals(now), hot = ui.hover(x, ry, w, row - 4);
            float a = ui.hoverAnim("plan." + f, hot);
            ui.mark("plan." + f, x, ry, w, row - 4);
            d.rrect(x, ry, w, row - 4, 8, is ? Draw.alpha(Theme.accent(), 0.2f) : Draw.alpha(0xFFFFFFFF, 0.03f + 0.05f * a));
            if (is) d.frame(x, ry, w, row - 4, 8, 1, Draw.alpha(Theme.accent(), 0.7f));
            int slash = f.lastIndexOf('/');
            String name = f.substring(slash + 1).replaceFirst("\\.[^.]+$", ""), kind = f.substring(f.lastIndexOf('.') + 1).toLowerCase(Locale.ROOT);
            d.icon("blocks", x + 8, ry + 8.5f, 11, is ? Theme.accentLight() : Theme.MUTED);
            d.text(d.ellipsis(name, w - 34, 8.5f, Font.BOLD), x + 26, ry + 4.5f, 8.5f, Theme.TEXT, Font.BOLD);
            d.text(d.ellipsis((slash > 0 ? f.substring(0, slash) + "  ·  " : "") + kind, w - 34, 7, Font.MEDIUM), x + 26, ry + 16, 7, Theme.DIM, Font.MEDIUM);
            if (ui.click(x, ry, w, row - 4)) {
                Hammer.platform().clickSound();
                if (Modules.plans != null) Modules.plans.setEnabled(true);
                Plans.show(f);
                asked = true;
            }
            ry += row;
        }
        ui.endScroll();
    }

    private boolean asked;

    // ───────────── the one that stands ─────────────

    private void shown(Ui ui, float x, float y, float w, float h) {
        Draw d = ui.d;
        d.panel(x, y, w, h, 10, Theme.CARD, Theme.LINE);
        if (asked && !Plans.loading()) {
            asked = false;
            if (!Plans.error().isEmpty()) say(ui, Hammer.t(Plans.error()), false);
        }
        Plan plan = Plans.plan();
        if (plan == null) {
            d.icon("cube", x + w / 2f - 13, y + h / 2f - 50, 26, Theme.DIM);
            d.textCentered(Hammer.t(Plans.loading() ? "plans.loading" : "plans.pick"), x + w / 2f, y + h / 2f - 14, 10, Theme.MUTED, Font.BOLD);
            float ty = y + h / 2f + 3;
            for (String line : d.wrap(Hammer.t("plans.pick.sub"), w - 40, 8, Font.MEDIUM, 4)) {
                d.textCentered(line, x + w / 2f, ty, 8, Theme.DIM, Font.MEDIUM);
                ty += 11;
            }
            return;
        }
        float ix = x + 12, iw = w - 24, iy = y + 10;
        d.text(d.ellipsis(plan.name.replace('§', ' '), iw - 60, 11, Font.BOLD), ix, iy, 11, Theme.TEXT, Font.BOLD);
        d.text(plan.w + " × " + plan.h + " × " + plan.l + "  ·  " + Hammer.t("measure.blocks", Fmt.grouped(plan.blocks)), ix, iy + 15, 8, Theme.MUTED, Font.MEDIUM);
        Plans.visible(ui.toggle("plans.visible", Plans.isVisible(), ix + iw - Ui.TOGGLE_W, iy + 2));
        iy += 32;
        // where it stands
        float b = 24, half = (iw - 6) / 2f;
        if (ui.button("plans.here", Hammer.t("plans.here"), "pin", ix, iy, half, b, Ui.Style.PRIMARY)) Plans.bringHere();
        float q = (half - 12) / 3f;
        if (ui.button("plans.turn", "", "redo", ix + half + 6, iy, q, b, Ui.Style.SECONDARY)) Plans.turn();
        if (ui.hover(ix + half + 6, iy, q, b)) ui.tooltip(Hammer.t("plans.turn"));
        if (ui.button("plans.mirror", "", "mirror", ix + half + 12 + q, iy, q, b, Ui.Style.SECONDARY)) Plans.mirror();
        if (ui.hover(ix + half + 12 + q, iy, q, b)) ui.tooltip(Hammer.t("plans.mirror"));
        if (ui.button("plans.close", "", "trash", ix + half + 18 + 2 * q, iy, q, b, Ui.Style.DANGER)) {
            Plans.close();
            return;
        }
        if (ui.hover(ix + half + 18 + 2 * q, iy, q, b)) ui.tooltip(Hammer.t("plans.close"));
        iy += b + 6;
        // a block at a time, the way the player looks
        String[] ids = {"left", "right", "forward", "back", "up", "down"}, icons = {"left", "right", "up", "down", "maximize", "maximize"};
        float mw = (iw - 5 * 4) / 6f;
        int[] ahead = ahead();
        for (int i = 0; i < 6; i++) {
            float mx = ix + i * (mw + 4);
            String label = i == 4 ? "+Y" : i == 5 ? "-Y" : "";
            if (ui.button("plans.move." + ids[i], label, i < 4 ? icons[i] : null, mx, iy, mw, 22, Ui.Style.SECONDARY)) {
                switch (i) {
                    case 0 -> Plans.move(ahead[1], 0, -ahead[0]);
                    case 1 -> Plans.move(-ahead[1], 0, ahead[0]);
                    case 2 -> Plans.move(ahead[0], 0, ahead[1]);
                    case 3 -> Plans.move(-ahead[0], 0, -ahead[1]);
                    case 4 -> Plans.move(0, 1, 0);
                    default -> Plans.move(0, -1, 0);
                }
            }
            if (ui.hover(mx, iy, mw, 22)) ui.tooltip(Hammer.t("plans.move." + ids[i]));
        }
        iy += 28;
        // layers
        String[] modes = {Hammer.t("plans.layers.all"), Hammer.t("plans.layers.up_to"), Hammer.t("plans.layers.one")};
        float mode = (iw - 8) / 3f;
        for (int i = 0; i < 3; i++) {
            if (ui.button("plans.mode." + i, modes[i], null, ix + i * (mode + 4), iy, mode, 22, Plans.mode() == i ? Ui.Style.PRIMARY : Ui.Style.SECONDARY)) Plans.layers(i, i == Plans.ALL ? Plans.layer() : Plans.mode() == Plans.ALL ? 0 : Plans.layer());
        }
        iy += 27;
        if (Plans.mode() != Plans.ALL && plan.h > 1) {
            float next = ui.slider("plans.layer", Plans.layer(), 0, plan.h - 1, 1, ix, iy, iw - 60);
            if (Math.round(next) != Plans.layer()) Plans.layers(Plans.mode(), Math.round(next));
            d.textRight((Plans.layer() + 1) + " / " + plan.h, ix + iw, iy + 2.5f, 8.5f, Theme.TEXT, Font.BOLD);
            iy += 16;
            d.text(d.ellipsis(Hammer.t("plans.layers.keys", Hammer.platform().keyName(Keys.PLAN_UP.id), Hammer.platform().keyName(Keys.PLAN_DOWN.id)), iw, 7, Font.MEDIUM), ix, iy, 7, Theme.DIM, Font.MEDIUM);
            iy += 12;
        }
        // what it is made of
        List<Map.Entry<String, Integer>> all = Plans.materials();
        d.fill(ix, iy, iw, 0.75f, Theme.LINE);
        iy += 6;
        d.text(Hammer.t("plans.materials", all.size()), ix, iy, 7.5f, Theme.MUTED, Font.BOLD);
        int strange = Plans.unknown();
        if (strange > 0) d.textRight(Hammer.t("plans.unknown", strange), ix + iw, iy, 7.5f, Theme.WARN, Font.MEDIUM);
        iy += 13;
        float rest = y + h - 8 - iy;
        if (rest < 24) return;
        ui.beginScroll("plans.materials", ix - 2, iy, iw + 4, rest, all.size() * 14);
        for (Map.Entry<String, Integer> e : all) {
            String n = Fmt.grouped(e.getValue()), s = Measure.stacks(e.getValue());
            float nw = d.textWidth(n, 8, Font.BOLD), sw = s.isEmpty() ? 0 : d.textWidth(s, 7, Font.MEDIUM) + 8;
            d.text(d.ellipsis(e.getKey(), iw - nw - sw - 16, 8, Font.MEDIUM), ix, iy, 8, Theme.TEXT, Font.MEDIUM);
            d.textRight(n, ix + iw - 6, iy, 8, Theme.accentLight(), Font.BOLD);
            if (sw > 0) d.textRight(s, ix + iw - nw - 14, iy + 0.7f, 7, Theme.DIM, Font.MEDIUM);
            iy += 14;
        }
        ui.endScroll();
    }

    /** One step ahead on the ground, the way the player looks: {dx, dz}. */
    private static int[] ahead() {
        int q = Math.floorMod(Math.round(Hammer.game().yaw() / 90f), 4);
        return new int[][] {{0, 1}, {-1, 0}, {0, -1}, {1, 0}}[q];
    }

    // ───────────── the tape ─────────────

    private void tape(Ui ui, float x, float y, float w, float h) {
        Draw d = ui.d;
        d.panel(x, y, w, h, 10, Theme.CARD, Theme.LINE);
        d.icon("measure", x + 12, y + h / 2 - 7, 14, Theme.accent());
        int[] a = Measure.first(), b = Measure.second();
        boolean done = Measure.done();
        String head = done ? Measure.sizes(a, b) + "  ·  " + Hammer.t("measure.blocks", Fmt.grouped(Measure.volume(a, b))) : Hammer.t("plans.tape");
        float fieldW = Math.min(170, w * 0.3f), buttonW = 128, room = w - 40 - (done ? fieldW + buttonW + 26 : 12);
        d.text(d.ellipsis(head, room, 9, Font.BOLD), x + 36, y + 9, 9, Theme.TEXT, Font.BOLD);
        d.text(d.ellipsis(Hammer.t(done ? "plans.tape.save" : "plans.tape.how", Hammer.platform().keyName(Keys.MEASURE.id)), room, 7.5f, Font.MEDIUM), x + 36, y + 23, 7.5f, Theme.DIM, Font.MEDIUM);
        if (!done || Modules.plans == null) return;
        name = ui.textField("plans.name", name, Hammer.t("plans.name"), "pen", x + w - buttonW - fieldW - 16, y + 8, fieldW, 26);
        if (name.length() > 60) name = name.substring(0, 60);
        if (ui.button("plans.copy", Hammer.t("plans.copy"), "save", x + w - buttonW - 8, y + 8, buttonW, 26, Ui.Style.SECONDARY)) {
            String key = Plans.copy(a, b, name);
            boolean fine = key.equals("plans.copy.done");
            say(ui, Hammer.t(key, Plans.copied()), fine);
            if (fine) {
                name = "";
                readAt = 0;
            }
        }
    }
}
