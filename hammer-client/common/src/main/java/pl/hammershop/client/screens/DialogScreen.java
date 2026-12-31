package pl.hammershop.client.screens;

import pl.hammershop.client.Hammer;
import pl.hammershop.client.api.Gfx;
import pl.hammershop.client.api.Platform.Span;
import pl.hammershop.client.core.ServerText;
import pl.hammershop.client.ui.Aura;
import pl.hammershop.client.ui.Draw;
import pl.hammershop.client.ui.Font;
import pl.hammershop.client.ui.Glass;
import pl.hammershop.client.ui.Input;
import pl.hammershop.client.ui.Theme;
import pl.hammershop.client.ui.Ui;
import pl.hammershop.client.ui.UiState;

import java.util.ArrayList;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * The game's messages and questions in the Hammer look: „Utracono połączenie”, „Tak / Nie”, a link that is about to open,
 * a server's resource pack, a backup before a world is opened, „Nie żyjesz!”. The game's own screen stays the one that is open –
 * its words are shown, its buttons take the clicks: ours are drawn where this puts them ({@link Choice#x} …).
 */
public final class DialogScreen {
    public enum Kind {
        /** The connection to a server is gone, or it did not let us in. */
        LOST,
        /** A question with „yes” and „no”. */
        ASK,
        /** A server wants its resource pack to be used ({@link PackScreen}). */
        PACK,
        /** A web address that would open in the browser. */
        LINK,
        /** Something to read, one button. */
        INFO,
        /** The game is busy with something and says what. */
        WAIT,
        /** The player died. */
        DEATH
    }

    /** One button (or tick box) of the game's screen. */
    public static final class Choice {
        public String label = "";
        public boolean on = true;
        /** The keyboard is on it. */
        public boolean focused;
        /** null = a button; else a tick box and whether it is ticked. */
        public Boolean ticked;
        /** Where it goes, in GUI pixels – written while drawing, the game's widget is moved there. */
        public int x;
        public int y;
        public int w;
        public int h = 20;
    }

    /** What the game's screen says now; filled anew every frame. */
    public static final class State {
        public Kind kind = Kind.INFO;
        public List<Span> title = List.of();
        public List<Span> text = List.of();
        /** A quiet line under the title: the server's name. */
        public String place = "";
        /** PACK: the server does not let anybody in without it, and the server's icon (a texture) or null. */
        public boolean required;
        public String icon;
        /** DEATH: the score line. */
        public List<Span> score = List.of();
        public final List<Choice> choices = new ArrayList<>();
        private final List<Choice> spare = new ArrayList<>();

        public State clear(Kind kind) {
            this.kind = kind;
            title = text = score = List.of();
            place = "";
            required = false;
            icon = null;
            spare.addAll(choices);
            choices.clear();
            return this;
        }

        public Choice add(String label, boolean on, boolean focused, Boolean ticked) {
            Choice c = spare.isEmpty() ? new Choice() : spare.remove(spare.size() - 1);
            c.label = label;
            c.on = on;
            c.focused = focused;
            c.ticked = ticked;
            choices.add(c);
            return c;
        }
    }

    private static final float GAP = 6;
    /** „Outdated client! Please use 26.2” in any language: a sentence about a version with its number. */
    private static final Pattern VERSION = Pattern.compile("(?<![\\d.])(1\\.\\d{1,2}(?:\\.\\d{1,2})?|2[6-9]\\.\\d(?:\\.\\d{1,2})?)(?![\\d.])");
    private static final Pattern ABOUT_VERSION = Pattern.compile("(?i)outdated|incompatible|unsupported|not supported|version|nieaktualn|niezgodn|nieobs|wersj");

    private final UiState state = new UiState();
    private final Input noInput = new Input();
    private long lastFrame;
    private Kind shown;

    /** The game version a server asked for in its refusal, or null: „Outdated client! Please use 26.2” → 26.2 (never the one that runs). */
    public static String wantedVersion(String reason, String running) {
        if (reason == null || !ABOUT_VERSION.matcher(reason).find()) return null;
        Matcher m = VERSION.matcher(reason);
        while (m.find()) if (!m.group(1).equals(running)) return m.group(1);
        return null;
    }

    private static String words(List<Span> spans) {
        return ServerText.plain(spans);
    }

    public void render(Gfx g, State s, float mouseX, float mouseY) {
        long now = System.nanoTime();
        if (now - lastFrame > 700_000_000L || s.kind != shown) state.opened = now;
        lastFrame = now;
        shown = s.kind;
        Ui ui = new Ui(g, state, noInput, mouseX, mouseY);
        try {
            if (s.kind == Kind.DEATH) death(ui, s);
            else card(ui, s);
            ui.end();
        } catch (RuntimeException e) {
            ui.d.unwind();
            throw e;
        }
    }

    // ───────────── a message, a question ─────────────

    private void card(Ui ui, State s) {
        Draw d = ui.d;
        boolean world = Hammer.game() != null && Hammer.game().inWorld();
        float in = ui.enter(0f, 0.28f);
        if (world) Backdrop.dim(ui, 0.62f);
        else {
            Scene.draw(ui, Scene.Place.LOADING);
            d.fill(0, 0, ui.w, ui.h, 0x66080503);
            d.gradient(0, ui.h * 0.5f, ui.w, ui.h * 0.5f, 0x00080503, 0xC8080503);
            d.g.glassBehind();
            d.logo(16, 13, 20, Draw.alpha(0xFFFFFFFF, 0.95f));
            d.text("HAMMER CLIENT", 42, 17.5f, 9, Theme.TEXT, Font.BOLD);
            d.textRight("Minecraft " + Hammer.platform().minecraftVersion(), ui.w - 16, 18, 8, Theme.MUTED, Font.MEDIUM);
        }
        float scale = d.scale();
        float bh = 20 / scale; // the game's buttons are 20 of its pixels high, they keep that
        float w = Math.min(s.kind == Kind.LOST ? 430 : 400, ui.w - 40);
        float inner = w - 44;

        if (s.kind == Kind.PACK && s.choices.size() == 2 && s.choices.get(0).ticked == null && s.choices.get(1).ticked == null) {
            PackScreen.draw(ui, s, in);
            return;
        }

        // ── how tall it gets ──
        List<Choice> ticks = new ArrayList<>(), buttons = new ArrayList<>();
        for (Choice c : s.choices) (c.ticked != null ? ticks : buttons).add(c);
        List<List<Choice>> rows = rows(d, buttons, inner, bh);
        float foot = rows.size() * (bh + GAP) + ticks.size() * (bh + GAP);
        String version = s.kind == Kind.LOST ? wantedVersion(words(s.text), Hammer.platform().minecraftVersion()) : null;
        List<String> hint = version == null ? List.of() : d.wrap(Hammer.t("dialog.lost.version", version), inner - 34, 8.5f, Font.MEDIUM, 3);
        float hintH = hint.isEmpty() ? 0 : 16 + hint.size() * 11.5f + 10;
        float head = 86 + (s.place.isEmpty() ? 0 : 13);
        List<List<Span>> title = wrap(d, s.title, 14.5f, inner, 2, true);
        if (title.size() > 1) head += 16;
        float size = 9.5f, step = 13.5f;
        boolean asked = !words(s.text).isEmpty();
        int most = Math.max(2, (int) ((ui.h - 40 - head - foot - hintH - 40) / step));
        List<List<Span>> text = asked ? wrap(d, s.text, size, inner - 28, most, false) : List.of();
        float textH = text.isEmpty() ? 0 : text.size() * step + 18;
        float h = head + (textH > 0 ? textH + 12 : 0) + hintH + foot + 16;
        float x = (ui.w - w) / 2f, y = Math.max(14, (ui.h - h) / 2f) + (1 - in) * 10;

        int light = tone(s.kind);
        d.shadow(x, y + 4, w, h, 34, Draw.alpha(0xFF000000, 0.5f * in));
        if (Glass.on()) Glass.panel(d, x, y, w, h, 18, in);
        d.panel(x, y, w, h, Glass.on() ? 18 : 12, Draw.alpha(0xFF120C08, (Glass.on() ? 0.46f : 0.95f) * in), Draw.alpha(Theme.LINE_STRONG, in));
        Aura.edge(ui, x, y, w, h, Glass.on() ? 18 : 12, in);

        // ── the sign ──
        float mid = x + w / 2f, cy = y + 34;
        float beat = Hammer.animations() ? 0.5f + 0.5f * (float) Math.sin(ui.time * 2.2f) : 0.5f;
        d.glow(mid, cy, 44 + 5 * beat, Draw.alpha(light, (0.26f + 0.12f * beat) * in));
        d.circle(mid, cy, 19, Draw.alpha(Draw.mix(light, 0xFF000000, 0.72f), 0.92f * in));
        d.ring(mid, cy, 19, Draw.alpha(light, 0.85f * in));
        String icon = icon(s.kind);
        if (s.kind == Kind.WAIT) spinner(ui, mid, cy, light, in);
        else d.icon(icon, mid - 8.5f, cy - 8.5f, 17, Draw.alpha(light, in));
        float ty = y + 60;
        for (List<Span> line : title) {
            centered(d, line, mid, ty, 14.5f, inner, Theme.TEXT, in, true);
            ty += 16;
        }
        if (!s.place.isEmpty()) {
            GameText.line(d, s.place, mid - Math.min(inner, placeWidth(d, s.place)) / 2f, ty + 2, 8.5f, inner, Draw.alpha(Theme.MUTED, in), Font.MEDIUM);
            ty += 13;
        }
        float row = y + head;
        if (textH > 0) {
            Glass.hollow(d, x + 22, row, inner, textH, 11, 0);
            float ly = row + 9 + (step - size * 1.2f) / 2f;
            for (List<Span> line : text) {
                centered(d, line, mid, ly, size, inner - 24, s.kind == Kind.LINK ? Theme.accentLight() : Theme.TEXT, in, false);
                ly += step;
            }
            row += textH + 12;
        }
        if (!hint.isEmpty()) {
            float hh = hintH - 10;
            d.panel(x + 22, row, inner, hh, 11, Draw.alpha(Theme.accent(), 0.14f * in), Draw.alpha(Theme.accent(), 0.42f * in));
            d.icon("info", x + 33, row + (hh - 12) / 2f, 12, Draw.alpha(Theme.accentLight(), in));
            float ly = row + (hh - hint.size() * 11.5f) / 2f;
            for (String line : hint) {
                d.text(line, x + 53, ly, 8.5f, Draw.alpha(Theme.TEXT, in), Font.MEDIUM);
                ly += 11.5f;
            }
            row += hintH;
        }
        for (Choice c : ticks) {
            place(c, x + 22, row, inner, bh, scale);
            tick(ui, c, x + 22, row, inner, bh, in);
            row += bh + GAP;
        }
        int n = 0;
        for (List<Choice> line : rows) {
            float cell = (inner - GAP * (line.size() - 1)) / line.size();
            for (int i = 0; i < line.size(); i++) {
                Choice c = line.get(i);
                float bx = x + 22 + i * (cell + GAP);
                place(c, bx, row, cell, bh, scale);
                button(ui, "dialog." + n, c, bx, row, cell, bh, n == 0 && s.kind != Kind.LINK || s.kind == Kind.LINK && n == 0);
                n++;
            }
            row += bh + GAP;
        }
    }

    /** The buttons in rows: two short ones share a row, a long one has its own. */
    private static List<List<Choice>> rows(Draw d, List<Choice> all, float w, float h) {
        float size = Math.min(9.5f, h * 0.42f), cell = (w - GAP) / 2f - 16;
        List<List<Choice>> rows = new ArrayList<>();
        List<Choice> row = new ArrayList<>();
        for (Choice c : all) {
            boolean small = d.textWidth(c.label, size, Font.BOLD) <= cell;
            if (!small || all.size() == 1) {
                if (!row.isEmpty()) rows.add(row);
                rows.add(List.of(c));
                row = new ArrayList<>();
                continue;
            }
            row.add(c);
            if (row.size() == 2) {
                rows.add(row);
                row = new ArrayList<>();
            }
        }
        if (!row.isEmpty()) rows.add(row);
        return rows;
    }

    static void place(Choice c, float x, float y, float w, float h, float scale) {
        c.x = Math.round(x * scale);
        c.y = Math.round(y * scale);
        c.w = Math.max(20, Math.round((x + w) * scale) - c.x);
        c.h = 20;
    }

    private static void button(Ui ui, String id, Choice c, float x, float y, float w, float h, boolean first) {
        String label = ui.d.ellipsis(c.label, w - 14, Math.min(9.5f, h * 0.42f), Font.BOLD);
        ui.button(id, label, null, x, y, w, h, first ? Ui.Style.PRIMARY : Ui.Style.SECONDARY, c.on);
        if (c.focused && c.on) ui.d.frame(x - 2, y - 2, w + 4, h + 4, Glass.on() ? 12 : 8, 1f, Draw.alpha(Theme.accentLight(), 0.9f));
    }

    private static void tick(Ui ui, Choice c, float x, float y, float w, float h, float in) {
        Draw d = ui.d;
        boolean hot = c.on && ui.hover(x, y, w, h);
        float box = Math.min(15, h - 4), by = y + (h - box) / 2f;
        Glass.hollow(d, x, by, box, box, 5, hot || c.focused ? 1f : 0.2f);
        if (c.ticked) {
            d.rgradient(x + 1.5f, by + 1.5f, box - 3, box - 3, 4, Draw.alpha(Theme.accentLight(), in), Draw.alpha(Theme.accentDark(), in));
            d.check(x + box * 0.2f, by + box * 0.2f, box * 0.6f, Draw.alpha(Theme.INK, in));
        }
        d.textIn(d.ellipsis(c.label, w - box - 10, 9, Font.MEDIUM), x + box + 8, y, h, 9, Draw.alpha(hot ? Theme.TEXT : Theme.MUTED, in), Font.MEDIUM);
    }

    /** Cut into lines by the widths they are really drawn with (ours, or the game's font for letters we do not have). */
    static List<List<Span>> wrap(Draw d, List<Span> text, float size, float maxW, int lines, boolean bold) {
        if (!SpanText.covered(text)) return ServerText.lines(text, GameText.widthPx(d, maxW, size * 0.86f), lines, d.g::mcTextWidth);
        return ServerText.lines(text, Math.round(maxW * 20), lines, piece -> {
            boolean heavy = bold || piece.contains("§l");
            return Math.round(d.textWidth(piece.replaceAll("§.", ""), size, heavy ? Font.BOLD : Font.MEDIUM) * 20);
        });
    }

    static void centered(Draw d, List<Span> line, float mid, float y, float size, float maxW, int usual, float alpha, boolean bold) {
        List<Span> run = line;
        if (bold) {
            run = new ArrayList<>(line.size());
            for (Span s : line) run.add(new Span(s.text(), s.rgb(), s.style() | Span.BOLD));
        }
        float w = Math.min(maxW, SpanText.width(d, run, size));
        SpanText.line(d, run, mid - w / 2f, y, size, maxW + 1, usual, alpha);
    }

    static float placeWidth(Draw d, String text) {
        return Font.MEDIUM.covers(text) ? d.textWidth(text, 8.5f, Font.MEDIUM) : d.g.mcTextWidth(text) * GameText.fontPx(d, 8.5f) / d.unit();
    }

    private static void spinner(Ui ui, float x, float y, int light, float in) {
        for (int i = 0; i < 8; i++) {
            float turn = i / 8f * 6.2832f, lit = Hammer.animations() ? 1f - ((ui.time * 1.1f - i / 8f) % 1f + 1f) % 1f : 0.6f;
            ui.d.circle(x + (float) Math.cos(turn) * 9, y + (float) Math.sin(turn) * 9, 1.7f, Draw.alpha(light, (0.2f + 0.8f * (1f - lit)) * in));
        }
    }

    private static int tone(Kind kind) {
        return switch (kind) {
            case LOST -> 0xFFFF7A5C;
            case ASK, PACK -> Theme.WARN;
            default -> Theme.accentLight();
        };
    }

    private static String icon(Kind kind) {
        return switch (kind) {
            case LOST -> "wifi";
            case ASK -> "warning";
            case PACK -> "palette";
            case LINK -> "link";
            default -> "info";
        };
    }

    // ───────────── „Nie żyjesz!” ─────────────

    private static float[] replayAt; // our own button there, in our units, and how many GUI pixels one of them is

    /** A click on the death screen (GUI pixels); true = on „Powtórka”. */
    public static boolean replayClicked(double mx, double my) {
        float[] r = replayAt;
        return r != null && mx >= r[0] * r[4] && mx < (r[0] + r[2]) * r[4] && my >= r[1] * r[4] && my < (r[1] + r[3]) * r[4];
    }


    private void death(Ui ui, State s) {
        Draw d = ui.d;
        float in = ui.enter(0f, 0.7f), late = ui.enter(0.35f, 0.5f);
        // the world goes dark and red, from the edges inwards
        d.gradient(0, 0, ui.w, ui.h * 0.5f, Draw.alpha(0xFF2A0406, 0.62f * in), Draw.alpha(0xFF1A0204, 0.34f * in));
        d.gradient(0, ui.h * 0.5f, ui.w, ui.h * 0.5f + 1, Draw.alpha(0xFF1A0204, 0.34f * in), Draw.alpha(0xFF120103, 0.86f * in));
        d.fade(0, 0, ui.w * 0.34f, ui.h, Draw.alpha(0xFF3A0508, 0.55f * in), false);
        d.fade(ui.w * 0.66f, 0, ui.w * 0.34f, ui.h, Draw.alpha(0xFF3A0508, 0.55f * in), true);
        Backdrop.embers(ui);

        float scale = d.scale(), bh = 20 / scale, mid = ui.w / 2f;
        float w = Math.min(300, ui.w - 60);
        List<List<Span>> cause = s.text.isEmpty() ? List.of() : wrap(d, s.text, 10.5f, Math.min(460, ui.w - 60), 3, false);
        boolean again = Hammer.canReplay();
        float foot = (s.choices.size() + (again ? 1 : 0)) * (bh + GAP);
        float h = 96 + cause.size() * 14 + (s.score.isEmpty() ? 0 : 30) + 14 + foot;
        float y = Math.max(20, (ui.h - h) / 2f - 6);

        float beat = Hammer.animations() ? (float) Math.pow(0.5f + 0.5f * Math.sin(ui.time * 3.1f), 3) : 0.3f;
        d.glow(mid, y + 26, 70 + 12 * beat, Draw.alpha(0xFFFF3B30, (0.22f + 0.16f * beat) * in));
        float skull = 34 + 2 * beat;
        d.icon("skull", mid - skull / 2f, y + 26 - skull / 2f, skull, Draw.alpha(0xFFFFD9D4, in));
        String title = words(s.title);
        float size = 30;
        if (Font.BOLD.covers(title)) {
            while (size > 16 && d.textWidth(title, size, Font.BOLD) > ui.w - 40) size -= 2;
            d.textCentered(title, mid + 1.2f, y + 54 + 1.6f, size, Draw.alpha(0xFF000000, 0.55f * in), Font.BOLD);
            d.textCentered(title, mid, y + 54, size, Draw.alpha(0xFFFF5A4E, in), Font.BOLD);
        } else centered(d, s.title, mid, y + 54, 24, ui.w - 40, 0xFFFF5A4E, in, true);
        float row = y + 96;
        for (List<Span> line : cause) {
            centered(d, line, mid, row, 10.5f, ui.w - 40, Theme.TEXT, late, false);
            row += 14;
        }
        if (!s.score.isEmpty()) {
            float sw = SpanText.width(d, s.score, 9.5f) + 26;
            row += 6;
            Glass.tile(d, mid - sw / 2f, row, sw, 19, 9, 0, 0, late);
            centered(d, s.score, mid, row + 4.2f, 9.5f, sw, Theme.TEXT, late, false);
            row += 24;
        }
        row += 14;
        for (int i = 0; i < s.choices.size(); i++) {
            Choice c = s.choices.get(i);
            place(c, mid - w / 2f, row, w, bh, scale);
            button(ui, "death." + i, c, mid - w / 2f, row, w, bh, i == 0);
            row += bh + GAP;
        }
        replayAt = null;
        if (again) {
            // (no widget of the game stands under this one: the click comes to {@link #click})
            ui.button("death.replay", Hammer.t("replay.watch"), "replay", mid - w / 2f, row, w, bh, Ui.Style.SECONDARY);
            replayAt = new float[] {mid - w / 2f, row, w, bh, scale};
        }
    }
}
