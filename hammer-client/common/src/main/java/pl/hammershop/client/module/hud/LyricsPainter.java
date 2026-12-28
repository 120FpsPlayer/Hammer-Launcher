package pl.hammershop.client.module.hud;

import pl.hammershop.client.core.Music;
import pl.hammershop.client.ui.Draw;
import pl.hammershop.client.ui.Font;

import java.util.ArrayList;
import java.util.List;

/**
 * The words of a song, sung along: light runs through the line that is sung now, the next ones wait below and glide up.
 * Where everything stands follows from the song's time alone, so a jump in the song, a pause or a lost frame can never
 * leave it out of step. What a line looks like is worked out once and kept; a frame only draws letters.
 */
final class LyricsPainter {
    static final int KARAOKE = 0, SINGLE = 1, LIST = 2;
    /** A line starts to glide in this long before it is sung, and takes GLIDE_MS for it. */
    static final double LEAD_MS = 220, GLIDE_MS = 440;
    /** A silence longer than this gets its notes. */
    static final double BREAK_MS = 3000;
    /** Time to sing one „weight” of a line, on average – how long the light needs when the file does not say. */
    static final double WEIGHT_MS = 62;

    static float width(int style) {
        return style == LIST ? 230 : 300;
    }

    static float height(int style) {
        return style == SINGLE ? 19 : style == LIST ? 64 : 47;
    }

    private static float main(int style) {
        return style == LIST ? 10.6f : style == SINGLE ? 13f : 14f;
    }

    /** How big a line stands that is `rel` lines after the one sung now. */
    private static float size(int style, float rel) {
        if (style == SINGLE) return 13f;
        if (style == LIST) return 10.6f - 2.2f * Math.min(1, Math.abs(rel));
        return rel <= 0 ? 14f : rel < 1 ? 14f - 5 * rel : Math.max(8.2f, 9.2f - (rel - 1));
    }

    private static float strength(int style, float rel) {
        if (style == SINGLE) return Math.max(0, 1 - Math.abs(rel) * 1.6f);
        float a = Math.abs(rel);
        if (style == LIST) return a < 1 ? 1 - 0.28f * a : a < 2 ? 0.72f - 0.26f * (a - 1) : Math.max(0, 0.46f * (3 - a));
        if (rel < 0) return Math.max(0, 1 + rel * 1.35f);
        return rel < 1 ? 1 - 0.16f * rel : rel < 2 ? 0.84f - 0.24f * (rel - 1) : Math.max(0, 0.6f * (3 - rel));
    }

    /** One row of letters; places in shares of the letters' size. */
    static final class Row {
        final String text;
        final boolean ours;
        /** Where letter i starts; the last one is the row's width. */
        final float[] at;
        /** How much of the whole line is sung when letter i begins; the last one: when the row is over. */
        final float[] sung;

        Row(String text, boolean ours, float[] at, float[] sung) {
            this.text = text;
            this.ours = ours;
            this.at = at;
            this.sung = sung;
        }

        float width() {
            return at[at.length - 1];
        }
    }

    /** A line of the song, or a silence (text null). */
    static final class Verse {
        final double from;
        double to;
        final String text;
        /** Until when the light has run through it. */
        double done;
        Row[] rows;
        /** Long lines are written a little smaller. */
        float fit = 1;

        Verse(double from, double to, String text) {
            this.from = from;
            this.to = to;
            this.text = text;
        }
    }

    double at;
    private Music.Song song;
    private List<Music.Line> lines;
    private int style = -1;
    private float unit;
    private final List<Verse> verses = new ArrayList<>();
    private int now;

    // ───────────── once per song ─────────────

    static double weight(char c) {
        if (c == ' ') return 0.6;
        if (c == ',' || c == ';' || c == '–' || c == '-') return 2;
        if (!Character.isLetterOrDigit(c)) return 0.4;
        return "aeiouyąęóAEIOUYĄĘÓ".indexOf(c) >= 0 ? 1.5 : 0.95;
    }

    static double weight(String t) {
        double w = 0;
        for (int i = 0; i < t.length(); i++) w += weight(t.charAt(i));
        return w;
    }

    /** How long the light runs through a line when the next one comes `gap` ms later. */
    static double singing(String text, double gap) {
        double guess = Math.max(700, weight(text) * WEIGHT_MS);
        if (gap <= guess * 1.7) return gap * 0.92;
        return Math.min(guess * 2.1, Math.max(guess * 1.3, gap * 0.5));
    }

    /** Lines and the silences between them. */
    static List<Verse> verses(List<Music.Line> lines, long durationMs) {
        List<Verse> out = new ArrayList<>(lines.size() + 8);
        double end = 0;
        for (int i = 0; i < lines.size(); i++) {
            Music.Line l = lines.get(i);
            double next = i + 1 < lines.size() ? lines.get(i + 1).t() : Math.max(durationMs, l.t() + 6000);
            if (l.text().isEmpty()) {
                if (next - l.t() >= BREAK_MS) out.add(new Verse(l.t(), next, null));
                continue;
            }
            if (out.isEmpty() && l.t() >= BREAK_MS && i == 0) out.add(new Verse(0, l.t(), null));
            Verse v = new Verse(l.t(), next, l.text());
            v.done = v.from + singing(l.text(), next - l.t());
            out.add(v);
            end = v.done + 1500;
            // sung long before the next one comes: a silence nobody wrote down
            if (next - end >= BREAK_MS + 1500) {
                v.to = end;
                out.add(new Verse(end, next, null));
            }
        }
        return out;
    }

    private void lay(MusicStage s, Verse v) {
        float em = main(style) * s.k, room = (width(style) - 8) * s.k;
        int most = style == SINGLE ? 1 : 2;
        boolean ours = Font.BOLD.covers(v.text);
        for (float fit = 1; ; fit -= 0.09f) {
            List<String> rows = split(s, v.text, ours, em, room / fit);
            if (rows.size() <= most || fit < 0.6f) {
                if (rows.size() > most) {
                    // even then too long: the end is cut off
                    String cut = rows.get(most - 1);
                    rows = new ArrayList<>(rows.subList(0, most));
                    rows.set(most - 1, cut.substring(0, Math.max(1, cut.length() - 2)).trim() + "…");
                }
                v.fit = fit;
                v.rows = new Row[rows.size()];
                double all = 0, before = 0;
                for (String r : rows) all += weight(r) + 0.6;
                for (int i = 0; i < v.rows.length; i++) {
                    String r = rows.get(i);
                    int n = r.length();
                    float[] at = new float[n + 1], sung = new float[n + 1];
                    for (int c = 0; c < n; c++) {
                        at[c + 1] = ours ? at[c] + Font.BOLD.atlas(em, r).glyph(r.charAt(c))[6] / Font.BOLD.atlas(em, r).size : s.d.g.mcTextWidth(r.substring(0, c + 1)) / 9.5f;
                        sung[c] = (float) (before / all);
                        before += weight(r.charAt(c));
                    }
                    sung[n] = (float) (before / all);
                    before += 0.6;
                    v.rows[i] = new Row(r, ours, at, sung);
                }
                return;
            }
        }
    }

    private static float measure(MusicStage s, String t, boolean ours, float em) {
        return ours ? s.d.textWidth(t, em, Font.BOLD) : s.d.g.mcTextWidth(t) * em / 9.5f;
    }

    /** Rows of about the same length: a line that needs two is broken near its middle, never with one word left over. */
    private static List<String> split(MusicStage s, String text, boolean ours, float em, float room) {
        List<String> out = new ArrayList<>();
        float all = measure(s, text, ours, em);
        if (all <= room) {
            out.add(text);
            return out;
        }
        int best = -1;
        float even = Float.MAX_VALUE;
        for (int i = text.indexOf(' '); i > 0; i = text.indexOf(' ', i + 1)) {
            float a = measure(s, text.substring(0, i), ours, em), b = all - a, wide = Math.max(a, b);
            if (text.charAt(i - 1) == ',') wide -= room * 0.08f; // rather after a comma
            if (wide < even) {
                even = wide;
                best = i;
            }
        }
        if (best > 0) {
            String a = text.substring(0, best).trim(), b = text.substring(best + 1).trim();
            if (measure(s, a, ours, em) <= room && measure(s, b, ours, em) <= room) {
                out.add(a);
                out.add(b);
                return out;
            }
        }
        StringBuilder row = new StringBuilder();
        for (String word : text.split(" ")) {
            if (row.length() > 0 && measure(s, row + " " + word, ours, em) > room) {
                out.add(row.toString());
                row.setLength(0);
            }
            if (row.length() > 0) row.append(' ');
            row.append(word);
        }
        if (row.length() > 0) out.add(row.toString());
        return out;
    }

    // ───────────── every frame ─────────────

    private MusicStage s;
    private boolean glows;
    private int aid;

    void draw(MusicStage stage, int style, int aid, boolean glow, boolean notes, double at) {
        s = stage;
        this.aid = aid;
        glows = glow && s.rich;
        Music.Song song = s.song;
        if (song != this.song || song.lines != lines || style != this.style || s.k != unit) {
            this.song = song;
            lines = song.lines;
            this.style = style;
            unit = s.k;
            verses.clear();
            verses.addAll(verses(lines, song.durationMs));
            now = 0;
        }
        if (verses.isEmpty()) return;
        // the verse that stands in front
        double early = at + LEAD_MS;
        if (now >= verses.size() || verses.get(now).from > early) now = 0;
        while (now + 1 < verses.size() && verses.get(now + 1).from <= early) now++;
        Verse v = verses.get(now);
        float pos = now;
        if (early < v.from) pos = now - 1; // before the very first line: it waits below
        else if (now > 0 && s.moves) {
            double room = Math.max(120, Math.min(GLIDE_MS, (v.to - v.from) * 0.8));
            pos = now - 1 + MusicStage.soft((float) ((early - v.from) / room));
        }
        float w = width(style), h = height(style);
        if (aid == 2) s.plate(0, 0, w, h, 6, 0x78000000);
        int c = (int) Math.floor(pos);
        float f = pos - c;
        // the front line's top; everything else is stacked from there, both ways
        float top = style == LIST ? h / 2 - 6.4f : aid == 2 ? 3 : 1;
        float y = top - f * tall(c, -f);
        float below = y;
        for (int i = c; i < verses.size() && i < c + 5; i++) {
            float rel = i - pos;
            if (below > h) break;
            verse(i, rel, below, w, h, at, notes);
            below += tall(i, rel);
        }
        if (style == LIST) {
            float above = y;
            for (int i = c - 1; i >= 0 && i > c - 4; i--) {
                above -= tall(i, i - pos);
                if (above < -12) break;
                verse(i, i - pos, above, w, h, at, notes);
            }
        }
    }

    private float tall(int i, float rel) {
        if (i < 0 || i >= verses.size()) return size(style, rel) * 1.2f;
        Verse v = verses.get(i);
        if (v.text != null && v.rows == null) lay(s, v);
        int rows = v.text == null ? 1 : v.rows.length;
        return rows * size(style, rel) * v.fit * 1.14f + size(style, rel) * 0.16f;
    }

    private void verse(int i, float rel, float y, float w, float h, double at, boolean notes) {
        Verse v = verses.get(i);
        float size = size(style, rel), a = strength(style, rel);
        // soft edges: a line comes and goes, it is never cut
        float tall = tall(i, rel);
        a *= Math.min(1, Math.max(0, (h + 1 - (y + tall * 0.75f)) / 5));
        if (style == LIST) a *= Math.min(1, Math.max(0, (y + tall * 0.3f) / 6));
        if (a <= 0.01f) return;
        if (v.text == null) {
            if (notes) silence(v, y, size, w, at, a);
            return;
        }
        if (v.rows == null) lay(s, v);
        float share = (float) Math.max(0, Math.min(1, (at - v.from) / Math.max(1, v.done - v.from)));
        if (at >= v.done) share = 2; // over: all of it is lit
        // a line that has been sung for a while grows quieter, so a long rest does not glare
        float step = size * v.fit * 1.14f;
        for (int r = 0; r < v.rows.length; r++) row(v, v.rows[r], y + r * step, size * v.fit, w, share, a, at);
    }

    /** Where the light stands in this row, in shares of the letters' size; before or behind it when it is elsewhere. */
    private static float front(Row row, float share) {
        int n = row.sung.length - 1;
        if (share <= row.sung[0]) return -2;
        if (share >= row.sung[n]) return row.width() + 2 + (share - row.sung[n]) * 30;
        int i = 0;
        while (i < n && row.sung[i + 1] <= share) i++;
        return row.at[i] + (row.at[i + 1] - row.at[i]) * (share - row.sung[i]) / Math.max(1e-5f, row.sung[i + 1] - row.sung[i]);
    }

    private void row(Verse v, Row row, float y, float size, float w, float share, float a, double at) {
        Draw d = s.d;
        float em = size * s.k, wide = row.width() * em, left = s.x(w / 2) - wide / 2, py = s.y(y);
        float front = front(row, share), lit = Math.max(0, Math.min(row.width(), front)) * em;
        boolean singing = front > -1 && front < row.width() + 1.2f;
        // a soft dark cloud: strong enough for a flowering tree or snow, and a faint line needs hardly less of it
        if (aid == 0) d.shadow(left, py + em * 0.3f, wide, em * 0.62f, em * 1.1f, s.c(0xFF000000, 0.48f * (float) Math.sqrt(a)));
        if (glows && lit > em * 0.4f) {
            d.shadow(left, py + em * 0.42f, lit, em * 0.36f, em * 0.9f, s.c(Draw.mix(s.first, s.second, 0.3f), 0.34f * a));
        }
        if (glows && singing) {
            float hx = left + Math.min(wide, Math.max(0, front * em)), hy = py + em * 0.6f;
            int c = Draw.mix(s.first, s.second, Math.min(1, lit / wide));
            d.glow(hx, hy, em * 1.35f, s.c(c, 0.5f * a));
            d.glow(hx, hy, em * 0.6f, s.c(0xFFFFFFFF, 0.24f * a));
        }
        if (row.ours) letters(row, left, py, em, front, a);
        else foreign(row, left, py, em, lit, a);
        if (glows && s.moves && singing && share > 0 && share <= 1) sparks(v, row, left, py, em, a, at);
    }

    /** Words that are not sung yet. */
    private static final int QUIET = 0xFFF1F1F8;
    private static final float SOFT = 1.5f; // the light's edge, in letters' sizes

    private void letters(Row row, float left, float py, float em, float front, float a) {
        Draw d = s.d;
        Font.Atlas atlas = Font.BOLD.atlas(em, row.text);
        float z = em / atlas.size, inverse = 1 / z;
        float drop = Math.max(1, Math.round(s.k * 0.42f)) * inverse;
        int n = row.text.length();
        d.push();
        d.translate(left, Math.round(py));
        d.scale(z);
        // first every letter's dark ground, then the letters: no shadow falls on a neighbour
        if (aid != 3) {
            int dark = s.c(0xFF000000, (aid == 1 ? 0.85f : 0.72f) * a * (float) Math.sqrt(a)); // (weaker under a faint line – it would show through)
            for (int i = 0; i < n; i++) {
                float[] g = atlas.glyph(row.text.charAt(i));
                if (g[2] <= 0) continue;
                float x = row.at[i] * atlas.size, up = lift(row, i, front) * atlas.size;
                if (aid == 1) {
                    glyph(atlas, g, x - drop, -up, dark);
                    glyph(atlas, g, x + drop, -up, dark);
                    glyph(atlas, g, x, -up - drop, dark);
                    glyph(atlas, g, x, -up + drop, dark);
                } else glyph(atlas, g, x + drop * 0.5f, -up + drop, dark);
            }
        }
        float width = Math.max(0.01f, row.width()), quiet = s.first == 0xFFFFFFFF ? 0.55f : 0.93f; // white on white: told apart by strength
        for (int i = 0; i < n; i++) {
            float[] g = atlas.glyph(row.text.charAt(i));
            if (g[2] <= 0) continue;
            float mid = (row.at[i] + row.at[i + 1]) / 2, on = MusicStage.soft((front - mid) / SOFT + 0.5f), hot = lift(row, i, front) / LIFT;
            int c = Draw.mix(Draw.mix(s.first, s.second, mid / width), 0xFFFFFFFF, 0.14f + 0.62f * hot);
            c = Draw.alpha(Draw.mix(QUIET, c, Math.max(on, hot)), quiet + (1 - quiet) * Math.max(on, hot));
            glyph(atlas, g, row.at[i] * atlas.size, -hot * LIFT * atlas.size, s.c(c, a));
        }
        d.pop();
    }

    private static final float LIFT = 0.075f;

    /** Letters rise a little under the light. */
    private float lift(Row row, int i, float front) {
        if (!s.moves) return 0;
        float t = Math.abs(front - 0.15f - (row.at[i] + row.at[i + 1]) / 2) / 1.35f;
        return t >= 1 ? 0 : LIFT * MusicStage.soft(1 - t);
    }

    private void glyph(Font.Atlas a, float[] g, float x, float y, int argb) {
        // (letters may stand between two pixels while they move – whole pixels would make them tremble)
        Draw d = s.d;
        float gx = x + g[4], gy = y + g[5];
        int ix = (int) Math.floor(gx), iy = (int) Math.floor(gy);
        float fx = gx - ix, fy = gy - iy;
        if (fy < 0.02f || !s.moves) {
            d.g.image(a.texture, Math.round(gx), iy, (int) g[2], (int) g[3], g[0], g[1], (int) g[2], (int) g[3], a.texW, a.texH, argb);
            return;
        }
        d.g.push();
        d.g.translate(fx, fy);
        d.g.image(a.texture, ix, iy, (int) g[2], (int) g[3], g[0], g[1], (int) g[2], (int) g[3], a.texW, a.texH, argb);
        d.g.pop();
    }

    /** Words our font cannot write: the game's own letters, the lit part laid over the quiet one. */
    private void foreign(Row row, float left, float py, float em, float lit, float a) {
        Draw d = s.d;
        int z = MusicStage.gamePx(em);
        float wide = d.g.mcTextWidth(row.text) * z, x = Math.round(left + (row.width() * em - wide) / 2), y = Math.round(py + em * 0.62f - 4f * z);
        for (int pass = 0; pass < 2; pass++) {
            float part = lit / Math.max(1, row.width() * em) * wide;
            if (pass == 1) {
                if (part < 1) return;
                d.clip(x, y - z, part, 11f * z);
            }
            d.push();
            d.translate(x, y);
            d.scale(z);
            d.g.mcText(row.text, 0, 0, pass == 0 ? s.c(QUIET, (s.first == 0xFFFFFFFF ? 0.55f : 0.93f) * a) : s.c(Draw.mix(s.first, 0xFFFFFFFF, 0.15f), a), aid != 3);
            d.pop();
            if (pass == 1) d.unclip();
        }
    }

    /** Small lights that leave the edge of the light and rise. */
    private void sparks(Verse v, Row row, float left, float py, float em, float a, double at) {
        final int n = 7;
        final double life = 950;
        for (int i = 0; i < n; i++) {
            double age = (at + i * life / n) % life, born = at - age;
            if (born < v.from || born > v.done) continue;
            float f = front(row, (float) ((born - v.from) / (v.done - v.from)));
            if (f < 0 || f > row.width()) continue;
            long seed = (long) ((at + i * life / n) / life) * 31 + i * 17L;
            float r1 = (seed * 73 % 101) / 101f, r2 = (seed * 47 % 89) / 89f, t = (float) (age / life);
            float x = left + (f + (r1 - 0.5f) * 0.9f + (r2 - 0.4f) * 0.9f * t) * em, y = py + (0.55f - t * (0.75f + 0.45f * r2)) * em;
            float p = (1 - t) * Math.min(1, t * 7), size = em * (0.045f + 0.045f * r1);
            s.d.glow(x, y, size * 4, s.c(i % 2 == 0 ? s.first : s.second, 0.55f * p * a));
            s.d.circle(x, y, Math.max(1, size * (1 - 0.4f * t)), s.c(0xFFFFFFFF, 0.9f * p * a));
        }
    }

    /** Nobody sings: three notes that light up one after another until the next line comes. */
    private void silence(Verse v, float y, float size, float w, double at, float a) {
        float done = (float) Math.max(0, Math.min(1, (at - v.from) / Math.max(1, v.to - v.from - LEAD_MS)));
        float icon = size * 0.62f, step = size * 1.25f;
        for (int i = 0; i < 3; i++) {
            float on = MusicStage.soft(done * 3 - i), bob = s.moves ? (float) Math.sin(at / 1000 * 3.1 - i * 0.9) * size * 0.055f * s.play : 0;
            float cx = w / 2 + (i - 1) * step, cy = y + size * 0.62f + bob;
            int c = Draw.mix(s.first, s.second, i / 2f);
            float px = Math.round(s.x(cx - icon / 2)), py = Math.round(s.y(cy - icon / 2)), is = icon * s.k;
            if (aid == 0) s.d.glow(s.x(cx), s.y(cy), size * 0.95f * s.k, s.c(0xFF000000, 0.32f * a));
            if (glows && on > 0) s.glow(cx, cy, size * (0.85f + 0.12f * s.breath(1.05f, i)), c, 0.55f * on * a);
            if (aid != 3) s.d.icon("music", px + Math.max(1, s.k * 0.3f), py + Math.max(1, s.k * 0.42f), is, s.c(0xFF000000, 0.6f * a));
            s.d.icon("music", px, py, is, s.c(Draw.mix(0xFFFFFFFF, Draw.mix(c, 0xFFFFFFFF, 0.2f), on), (0.42f + 0.58f * on) * a));
        }
    }
}
