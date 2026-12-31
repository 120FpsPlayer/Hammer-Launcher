package pl.hammershop.client.screens;

import pl.hammershop.client.Hammer;
import pl.hammershop.client.api.Platform.Span;
import pl.hammershop.client.core.PackNote;
import pl.hammershop.client.screens.DialogScreen.Choice;
import pl.hammershop.client.screens.DialogScreen.State;
import pl.hammershop.client.ui.Aura;
import pl.hammershop.client.ui.Draw;
import pl.hammershop.client.ui.Font;
import pl.hammershop.client.ui.Glass;
import pl.hammershop.client.ui.Theme;
import pl.hammershop.client.ui.Ui;

import java.util.ArrayList;
import java.util.List;

/**
 * „Serwer ma własną paczkę zasobów”: the server on the left, its pack on the right, what the pack does, the server's own words and the two
 * buttons of the game's screen under them (the first says yes). Drawn by {@link DialogScreen} like every other question.
 */
final class PackScreen {
    private static final float SIZE = 9.5f, STEP = 13.5f, GAP = 7;
    private static final int CALM = 0xFF62D98B;
    private static final String[] FACTS = {"look", "back", "once"}, FACT_ICONS = {"palette", "reset", "download"};

    private PackScreen() {
    }

    /** A line of the message as it is drawn: words, a rule, or half a line of nothing. */
    private record Row(List<Span> words, boolean rule, int rgb, float h) {
    }

    static void draw(Ui ui, State s, float in) {
        Draw d = ui.d;
        float scale = d.scale(), bh = 20 / scale;
        float w = Math.min(430, ui.w - 40), inner = w - 44;
        int light = s.required ? Theme.WARN : CALM;

        // ── how tall it gets: a small window leaves out the three facts first, then the end of the message ──
        List<String> title = d.wrap(Hammer.t("pack.title"), inner, 16, Font.BOLD, 2);
        float head = 74 + title.size() * 18 + 23, facts = 47, foot = 19 + bh + 18, room = ui.h - 28 - head - foot;
        List<PackNote.Line> said = PackNote.lines(s.text);
        boolean told = room >= facts + GAP + (said.isEmpty() ? 0 : 34 + 3 * STEP);
        if (told) room -= facts + GAP;
        List<Row> rows = rows(d, said, inner - 30, room - 34);
        float note = rows.isEmpty() ? 0 : 32;
        for (Row r : rows) note += r.h;
        float h = head + (told ? facts + GAP : 0) + (note > 0 ? note + GAP : 0) + foot;
        float x = (ui.w - w) / 2f, y = Math.max(14, (ui.h - h) / 2f) + (1 - in) * 10, r = Glass.on() ? 18 : 12, mid = x + w / 2f;

        d.shadow(x, y + 4, w, h, 34, Draw.alpha(0xFF000000, 0.5f * in));
        if (Glass.on()) Glass.panel(d, x, y, w, h, r, in);
        d.panel(x, y, w, h, r, Draw.alpha(0xFF120C08, (Glass.on() ? 0.5f : 0.95f) * in), Draw.alpha(Theme.LINE_STRONG, in));
        // warm light from above, as if the pack shone
        d.clip(x + 1, y + 1, w - 2, h - 2);
        d.glow(mid + 45, y + 40, 120, Draw.alpha(Theme.accent(), 0.2f * in));
        d.glow(mid - 45, y + 40, 90, Draw.alpha(0xFFFFFFFF, 0.05f * in));
        d.unclip();
        Aura.edge(ui, x, y, w, h, r, in);

        sign(ui, s, mid, y + 42, in);
        float ty = y + 74;
        for (String line : title) {
            d.textCentered(line, mid, ty, 16, Draw.alpha(Theme.TEXT, in), Font.BOLD);
            ty += 18;
        }
        under(d, s, mid, ty + 3.5f, inner, light, in);
        float row = y + head + 3;

        if (told) {
            float cell = (inner - 2 * GAP) / 3f;
            for (int i = 0; i < 3; i++) fact(ui, i, x + 22 + i * (cell + GAP), row, cell, facts, ui.enter(0.08f + 0.06f * i, 0.3f));
            row += facts + GAP;
        }
        if (note > 0) {
            Glass.hollow(d, x + 22, row, inner, note, 11, 0);
            String label = Hammer.t("pack.said");
            float lw = d.textWidth(label, 7.5f, Font.BOLD) + 14, lx = mid - lw / 2f;
            d.icon("chat", lx, row + 8.5f, 9, Draw.alpha(Theme.accentLight(), 0.9f * in));
            d.text(label, lx + 14, row + 8.5f, 7.5f, Draw.alpha(Theme.accentLight(), 0.9f * in), Font.BOLD);
            fine(d, x + 34, lx - 8, row + 13, Theme.accent(), 0.4f * in, true);
            fine(d, lx + lw + 8, x + 22 + inner - 12, row + 13, Theme.accent(), 0.4f * in, false);
            float ly = row + 23;
            for (Row line : rows) {
                if (line.rule) {
                    int c = line.rgb < 0 ? Theme.accent() : 0xFF000000 | line.rgb;
                    fine(d, mid - inner * 0.3f, mid, ly + line.h / 2f, c, 0.75f * in, true);
                    fine(d, mid, mid + inner * 0.3f, ly + line.h / 2f, c, 0.75f * in, false);
                } else if (!line.words.isEmpty()) DialogScreen.centered(d, line.words, mid, ly + (STEP - SIZE * 1.2f) / 2f, SIZE, inner - 24, Theme.TEXT, in, false);
                ly += line.h;
            }
            row += note + GAP;
        }

        // ── what happens without it, and the buttons ──
        String end = d.ellipsis(Hammer.t(s.required ? "pack.must" : "pack.free"), inner - 16, 8.5f, Font.MEDIUM);
        float ew = d.textWidth(end, 8.5f, Font.MEDIUM) + 15;
        d.icon(s.required ? "warning" : "info", mid - ew / 2f, row + 1.5f, 10, Draw.alpha(light, in));
        d.text(end, mid - ew / 2f + 15, row + 1, 8.5f, Draw.alpha(s.required ? Draw.mix(light, 0xFFFFFFFF, 0.25f) : Theme.MUTED, in), Font.MEDIUM);
        row += 19;
        Choice yes = s.choices.get(0), no = s.choices.get(1);
        float yw = (inner - GAP) * 0.6f, nw = inner - GAP - yw;
        DialogScreen.place(yes, x + 22, row, yw, bh, scale);
        DialogScreen.place(no, x + 22 + yw + GAP, row, nw, bh, scale);
        float beat = Hammer.animations() ? 0.5f + 0.5f * (float) Math.sin(ui.time * 2.4f) : 0.5f;
        d.glow(x + 22 + yw / 2f, row + bh / 2f, yw * 0.62f, Draw.alpha(Theme.accent(), (0.1f + 0.08f * beat) * in));
        ui.button("pack.yes", Hammer.t("pack.accept"), "download", x + 22, row, yw, bh, Ui.Style.PRIMARY, yes.on);
        ui.button("pack.no", Hammer.t(s.required ? "pack.leave" : "pack.skip"), null, x + 22 + yw + GAP, row, nw, bh, Ui.Style.SECONDARY, no.on);
        if (yes.focused && yes.on) d.frame(x + 20, row - 2, yw + 4, bh + 4, Glass.on() ? 12 : 8, 1f, Draw.alpha(Theme.accentLight(), 0.9f));
        if (no.focused && no.on) d.frame(x + 20 + yw + GAP, row - 2, nw + 4, bh + 4, Glass.on() ? 12 : 8, 1f, Draw.alpha(Theme.accentLight(), 0.9f));
    }

    /** The server hands its pack over: its icon, sparks on their way, the pack in gold. */
    private static void sign(Ui ui, State s, float mid, float cy, float in) {
        Draw d = ui.d;
        float t = Hammer.animations() ? ui.time : 0.35f, half = 21, off = 47;
        float lx = mid - off, px = mid + off, bob = Hammer.animations() ? (float) Math.sin(t * 2.1f) * 1.4f : 0;
        // the server
        Glass.tile(d, lx - half, cy - half, half * 2, half * 2, 12, 0, 0, in);
        if (s.icon != null) d.picture(s.icon, lx - half + 3, cy - half + 3, half * 2 - 6, half * 2 - 6, 9, 0, 0, 1, 1, Draw.alpha(0xFFFFFFFF, in));
        else d.icon("server", lx - 10, cy - 10, 20, Draw.alpha(Theme.TEXT, 0.92f * in));
        // on the way
        float from = lx + half + 6, to = px - half - 6;
        for (int i = 0; i < 4; i++) d.circle(from + (to - from) * (i + 0.5f) / 4f, cy, 1.1f, Draw.alpha(Theme.accentLight(), 0.26f * in));
        for (int i = 0; i < 2; i++) {
            float q = (t * 0.55f + i * 0.5f) % 1f, a = (float) Math.sin(q * Math.PI);
            d.glow(from + (to - from) * q, cy, 7, Draw.alpha(Theme.accent(), 0.7f * a * in));
            d.circle(from + (to - from) * q, cy, 1.8f, Draw.alpha(Theme.accentLight(), a * in));
        }
        // the pack
        float py = cy + bob, beat = 0.5f + 0.5f * (float) Math.sin(t * 2.1f);
        d.glow(px, py, 40 + 4 * beat, Draw.alpha(Theme.accent(), (0.4f + 0.14f * beat) * in));
        d.rgradient(px - half, py - half, half * 2, half * 2, 12, Draw.alpha(Theme.accentLight(), in), Draw.alpha(Theme.accentDark(), in));
        d.frame(px - half, py - half, half * 2, half * 2, 12, 1f, Draw.alpha(0xFFFFF1D6, 0.55f * in));
        d.icon("palette", px - 11.5f, py - 11.5f, 23, Draw.alpha(Theme.INK, in));
        for (int i = 0; i < 6; i++) {
            float q = (t * 0.32f + i * 0.171f) % 1f, sx = px + (float) Math.sin(i * 2.4f + q * 2) * (half + 2 + 4 * (i % 3)), a = (float) Math.sin(q * Math.PI);
            d.circle(sx, py + half - 4 - q * 46, 0.7f + 0.5f * (i % 2), Draw.alpha(Theme.accentLight(), 0.8f * a * in));
        }
    }

    /** The server's name and whether it asks or demands. */
    private static void under(Draw d, State s, float mid, float y, float inner, int light, float in) {
        String word = Hammer.t(s.required ? "pack.needed" : "pack.optional");
        float pill = d.textWidth(word, 7, Font.BOLD) + 20, name = s.place.isEmpty() ? 0 : Math.min(inner - pill - 10, DialogScreen.placeWidth(d, s.place));
        float x = mid - (pill + (name > 0 ? name + 8 : 0)) / 2f;
        if (name > 0) {
            GameText.line(d, s.place, x, y + 1.5f, 8.5f, name + 1, Draw.alpha(Theme.MUTED, in), Font.MEDIUM);
            x += name + 8;
        }
        d.panel(x, y, pill, 14, 7, Draw.alpha(light, 0.16f * in), Draw.alpha(light, 0.5f * in));
        d.circle(x + 8, y + 7, 1.9f, Draw.alpha(light, in));
        d.textIn(word, x + 13.5f, y, 14, 7, Draw.alpha(Draw.mix(light, 0xFFFFFFFF, 0.2f), in), Font.BOLD);
    }

    private static void fact(Ui ui, int i, float x, float y, float w, float h, float in) {
        Draw d = ui.d;
        boolean hot = ui.hover(x, y, w, h);
        Glass.tile(d, x, y, w, h, 11, hot ? 1 : 0, 0, in);
        d.circle(x + 18, y + h / 2f, 11.5f, Draw.alpha(Theme.accent(), 0.18f * in));
        d.icon(FACT_ICONS[i], x + 12, y + h / 2f - 6, 12, Draw.alpha(Theme.accentLight(), in));
        float tx = x + 34, tw = w - 40;
        List<String> more = d.wrap(Hammer.t("pack." + FACTS[i] + ".more"), tw, 7.3f, Font.MEDIUM, 2);
        float ty = y + (h - 11 - more.size() * 9.2f) / 2f;
        d.text(d.ellipsis(Hammer.t("pack." + FACTS[i]), tw, 8.8f, Font.BOLD), tx, ty, 8.8f, Draw.alpha(Theme.TEXT, in), Font.BOLD);
        ty += 11.5f;
        for (String line : more) {
            d.text(line, tx, ty, 7.3f, Draw.alpha(Theme.MUTED, in), Font.MEDIUM);
            ty += 9.2f;
        }
    }

    /** A thin line that comes out of nothing (or, the other way round, goes into it). */
    private static void fine(Draw d, float x0, float x1, float y, int rgb, float alpha, boolean comes) {
        if (x1 > x0) d.hgradient(x0, y - 0.5f, x1 - x0, 1f, 0, Draw.alpha(rgb, comes ? 0 : alpha), Draw.alpha(rgb, comes ? alpha : 0));
    }

    /** The message cut to the width and the height there is; what does not fit ends with „…”. */
    private static List<Row> rows(Draw d, List<PackNote.Line> said, float w, float room) {
        List<Row> out = new ArrayList<>();
        for (PackNote.Line line : said) {
            int left = (int) (room / STEP);
            if (left < 1) break;
            if (line.rule() || line.words().isEmpty()) {
                float h = line.rule() ? 9 : STEP * 0.5f;
                out.add(new Row(List.of(), line.rule(), line.rgb(), h));
                room -= h;
                continue;
            }
            for (List<Span> part : DialogScreen.wrap(d, line.words(), SIZE, w, left, false)) {
                out.add(new Row(part, false, -1, STEP));
                room -= STEP;
            }
        }
        while (!out.isEmpty() && out.get(out.size() - 1).words.isEmpty()) out.remove(out.size() - 1);
        return out;
    }
}
