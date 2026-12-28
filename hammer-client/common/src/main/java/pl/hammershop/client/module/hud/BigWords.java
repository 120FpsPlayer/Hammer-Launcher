package pl.hammershop.client.module.hud;

import pl.hammershop.client.core.Music;
import pl.hammershop.client.ui.Draw;
import pl.hammershop.client.ui.Font;
import pl.hammershop.client.ui.Glass;

import java.util.ArrayList;
import java.util.List;

/**
 * „Duże słowa”: the line that is sung now stands large over the hotbar and its words light up one after another; the word
 * on the singer's lips glows in the song's colour and beats softly, and the next line waits below in a small pane of glass.
 * The source knows only when a line begins, so a line's time is shared out among its words by their length – as
 * {@link LyricsPainter} does for its letters. Everything follows from the song's time alone, so a jump, a pause or a lost
 * frame never leaves it out of step.
 */
final class BigWords {
    static final float WIDTH = 440, HEIGHT = 76;
    /** The size of the large letters, the most rows, and where the lowest row stands. */
    private static final float SIZE = 21.5f, ROW = 25, BASE = 27;
    private static final double LEAD = 260, GLIDE = 420, WAKE = 130;

    /** Takes in how much room there is; in steps, so a neighbour that grows by a digit does not move the words. */
    void room(float free) {
        float now = Math.max(180, Math.min(WIDTH, (float) Math.floor(free / 20) * 20));
        if (now == room) return;
        room = now;
        source = null; // the lines are put into rows again
    }

    /** One word: where it stands in its row (shares of the letters' size) and when it is sung (shares of the line's time). */
    record Word(String text, int row, float at, float width, float from, float to) {
    }

    private static final class Line {
        final LyricsPainter.Verse verse;
        Word[] words;
        float[] rows;
        float size;
        boolean ours;

        Line(LyricsPainter.Verse verse) {
            this.verse = verse;
        }
    }

    double at;
    /** How wide the lines may be: less than {@link #WIDTH} when something stands beside the words. */
    private float room = WIDTH;
    private Music.Song song;
    private List<Music.Line> source;
    private float unit;
    private final List<Line> lines = new ArrayList<>();
    private int now;
    private MusicStage s;
    private boolean glows;
    private boolean pulse;
    private int aid;

    /** A line's words with their times: a word's share of the time is its length in syllables, as far as letters tell. */
    static List<Word> words(String text) {
        List<Word> out = new ArrayList<>();
        double all = LyricsPainter.weight(text) + 0.6, before = 0;
        int i = 0, n = text.length();
        while (i < n) {
            while (i < n && text.charAt(i) == ' ') before += LyricsPainter.weight(text.charAt(i++));
            int from = i;
            double start = before;
            while (i < n && text.charAt(i) != ' ') before += LyricsPainter.weight(text.charAt(i++));
            if (i > from) out.add(new Word(text.substring(from, i), 0, 0, 0, (float) (start / all), (float) ((before + 0.3) / all)));
        }
        return out;
    }

    private float measure(String text, boolean ours) {
        return ours ? s.d.textWidth(text, 100, Font.BOLD) / 100f : s.d.g.mcTextWidth(text) / 9.5f;
    }

    /** Puts the words into one row, or two of about the same length; a very long line is written smaller. */
    private void lay(Line line) {
        List<Word> words = words(line.verse.text);
        line.ours = Font.BOLD.covers(line.verse.text);
        float gap = line.ours ? 0.31f : 0.5f, room = (this.room - 16) / SIZE, all = 0;
        float[] width = new float[words.size()];
        for (int i = 0; i < width.length; i++) all += (width[i] = measure(words.get(i).text(), line.ours)) + (i > 0 ? gap : 0);
        int cut = width.length; // the first word of the second row
        if (all > room && width.length > 1) {
            float left = 0, best = Float.MAX_VALUE;
            for (int i = 1; i < width.length; i++) {
                left += width[i - 1] + (i > 1 ? gap : 0);
                float wide = Math.max(left, all - left - gap);
                if (words.get(i - 1).text().endsWith(",")) wide -= 0.8f; // rather after a comma
                if (wide < best) {
                    best = wide;
                    cut = i;
                }
            }
        }
        line.rows = new float[cut < width.length ? 2 : 1];
        line.words = new Word[width.length];
        float x = 0;
        for (int i = 0; i < width.length; i++) {
            if (i == cut) x = 0;
            int row = i >= cut ? 1 : 0;
            Word w = words.get(i);
            line.words[i] = new Word(w.text(), row, x, width[i], w.from(), w.to());
            line.rows[row] = x + width[i];
            x += width[i] + gap;
        }
        float widest = 0;
        for (float r : line.rows) widest = Math.max(widest, r);
        line.size = SIZE * Math.min(1f, room / Math.max(0.1f, widest));
    }

    void draw(MusicStage stage, int aid, boolean glow, boolean notes, boolean next, boolean pulse, double at) {
        s = stage;
        this.aid = aid;
        this.pulse = pulse && s.moves;
        glows = glow;
        Music.Song song = s.song;
        if (song != this.song || song.lines != source || s.k != unit) {
            this.song = song;
            source = song.lines;
            unit = s.k;
            lines.clear();
            for (LyricsPainter.Verse v : LyricsPainter.verses(source, song.durationMs)) lines.add(new Line(v));
            now = 0;
        }
        if (lines.isEmpty()) return;
        double early = at + LEAD;
        if (now >= lines.size() || lines.get(now).verse.from > early) now = 0;
        while (now + 1 < lines.size() && lines.get(now + 1).verse.from <= early) now++;
        Line line = lines.get(now);
        boolean before = early < line.verse.from; // the song has not come to its first line
        float in = before ? 0 : s.moves ? MusicStage.soft((float) ((early - line.verse.from) / Math.max(140, Math.min(GLIDE, (line.verse.to - line.verse.from) * 0.7)))) : 1;

        // the old line is nearly gone before the new one shows: two lines on top of each other cannot be read
        float gone = Math.min(1, in * 2.1f), come = Math.max(0, (in - 0.3f) / 0.7f);
        if (gone < 1 && now > 0) verse(lines.get(now - 1), at, 1 - gone, -9 * gone, 1 - 0.10f * gone, notes);
        if (come > 0) verse(line, at, come, 13 * (1 - come), 0.70f + 0.30f * come, notes);
        if (next) {
            Line soon = null;
            for (int i = before ? now : now + 1; i < lines.size() && soon == null; i++) if (lines.get(i).verse.text != null) soon = lines.get(i);
            // the pane is already there for the next one while this one glides out of it
            if (soon != null && soon.verse.from - at < 14_000) pane(soon.verse.text, before ? 1 : in);
        }
    }

    /** The next line in its small pane. */
    private void pane(String text, float in) {
        Draw d = s.d;
        float size = 8.6f * s.k;
        boolean ours = Font.MEDIUM.covers(text);
        String t = ours ? d.ellipsis(text, (room - 60) * s.k, size, Font.MEDIUM) : text;
        int px = MusicStage.gamePx(size);
        float tw = ours ? d.textWidth(t, size, Font.MEDIUM) : d.g.mcTextWidth(t) * px;
        float w = tw + 26 * s.k, h = 17 * s.k, x = s.x(WIDTH / 2) - w / 2, y = s.y(HEIGHT) - h;
        float a = s.alpha * in;
        if (a <= 0.01f) return;
        if (Glass.on()) Glass.plate(d, x, y, w, h, 6.6f * s.k, a, -1);
        else d.rrect(x, y, w, h, 5 * s.k, Draw.alpha(0x78000000, a));
        int c = Draw.alpha(0xFFFFF6EC, 0.94f * a), dark = Draw.alpha(0xFF12060E, 0.45f * a);
        if (ours) {
            float ty = y + (h - d.lineHeight(size, Font.MEDIUM)) / 2f, o = Math.max(1, s.k * 0.4f);
            d.text(t, x + (w - tw) / 2 + o * 0.5f, ty + o, size, dark, Font.MEDIUM);
            d.text(t, x + (w - tw) / 2, ty, size, c, Font.MEDIUM);
        } else {
            d.push();
            d.translate(Math.round(x + (w - tw) / 2), Math.round(y + h / 2 - 4 * px));
            d.scale(px);
            d.g.mcText(t, 0, 0, c, true);
            d.pop();
        }
    }

    /** One line in large letters: `a` how much of it is there, `drop` how far it stands below its place, `grow` its size. */
    private void verse(Line line, double at, float a, float drop, float grow, boolean notes) {
        LyricsPainter.Verse v = line.verse;
        if (v.text == null) {
            if (notes) rest(v, at, a, drop);
            return;
        }
        if (line.words == null) lay(line);
        Draw d = s.d;
        float em = line.size * s.k * grow;
        float lowest = s.y(HEIGHT - BASE + drop) - line.size * s.k * 0.5f, step = ROW * s.k * line.size / SIZE * grow;
        double length = Math.max(1, v.done - v.from);
        int rows = line.rows.length;
        // the light of the song behind what is sung, and a soft dark cloud that carries it over snow and flowers
        for (int r = 0; r < rows; r++) {
            float w = line.rows[r] * em, x = s.x(WIDTH / 2) - w / 2, y = lowest - (rows - 1 - r) * step;
            if (aid == 2) {
                float px = 12 * s.k, h = em * 1.45f;
                if (r == 0) {
                    float most = 0;
                    for (float t : line.rows) most = Math.max(most, t * em);
                    float bx = s.x(WIDTH / 2) - most / 2 - px, by = y - em * 0.72f, bh = h + (rows - 1) * step;
                    if (Glass.on()) Glass.plate(d, bx, by, most + 2 * px, bh, 8 * s.k, s.alpha * a, -1);
                    else d.rrect(bx, by, most + 2 * px, bh, 6 * s.k, s.c(0x78000000, a));
                }
            } else if (aid == 0) d.shadow(x - em * 0.1f, y - em * 0.28f, w + em * 0.2f, em * 0.62f, em * 0.85f, s.c(0xFF10060C, 0.40f * a));
        }
        if (glows) {
            for (int r = 0; r < rows; r++) {
                float x = s.x(WIDTH / 2) - line.rows[r] * em / 2, y = lowest - (rows - 1 - r) * step, end = 0;
                for (Word w : line.words) if (w.row() == r) end = Math.max(end, (w.at() + w.width() * lit(w, v, length, at)) * em);
                if (end > em * 0.2f) d.shadow(x, y - em * 0.14f, end, em * 0.34f, em * 0.8f, s.c(Draw.mix(s.first, s.second, 0.35f), 0.40f * a * (0.45f + 0.55f * s.play)));
            }
        }
        for (Word w : line.words) {
            float y = lowest - (rows - 1 - w.row()) * step;
            word(line, w, s.x(WIDTH / 2) - line.rows[w.row()] * em / 2 + w.at() * em, y, em, v, length, at, a);
        }
    }

    /** How far the light has got through a word, 0–1. */
    private static float lit(Word w, LyricsPainter.Verse v, double length, double at) {
        double from = v.from + w.from() * length, to = v.from + w.to() * length;
        return (float) Math.max(0, Math.min(1, (at - from) / Math.max(1, to - from)));
    }

    private void word(Line line, Word w, float x, float middle, float em, LyricsPainter.Verse v, double length, double at, float a) {
        Draw d = s.d;
        double from = v.from + w.from() * length, to = v.from + w.to() * length;
        // it wakes just before it is sung and cools down after it
        float on = MusicStage.soft((float) ((at - from + WAKE * 0.6) / WAKE)), over = MusicStage.soft((float) ((at - to) / 260));
        float hot = on * (1 - over);
        float beat = pulse ? hot * (0.045f + 0.03f * (float) Math.sin(Math.PI * Math.max(0, Math.min(1, (at - from) / Math.max(1, to - from))))) * (0.4f + 0.6f * s.play) : 0;
        beat = Math.min(beat, 0.17f / Math.max(1f, w.width())); // (a long word must not beat into its neighbours)
        float size = em * (1 + beat), width = w.width() * size, left = x - (width - w.width() * em) / 2;
        if (glows && hot > 0.02f) {
            float g = a * hot * (0.5f + 0.5f * s.play), cx = left + width / 2;
            d.shadow(left, middle - em * 0.12f, width, em * 0.30f, em * 0.55f, s.c(s.first, 0.62f * g));
            d.glow(cx, middle, Math.min(width * 0.75f + em * 0.4f, em * 2.6f), s.c(s.first, 0.30f * g));
        }
        int white = 0xFFFFFFFF, sung = s.first == white ? white : Draw.mix(s.first, 0xFFFFFFFF, 0.24f);
        int c = Draw.mix(Draw.alpha(white, 0.50f), Draw.mix(sung, white, over), on);
        letters(line.ours, w.text(), left, middle, size, s.c(c, a), a * (0.45f + 0.55f * on));
    }

    /** A word with the soft dark under it, its middle on the line `middle`. */
    private void letters(boolean ours, String text, float x, float middle, float size, int argb, float a) {
        Draw d = s.d;
        if (!ours) {
            int z = MusicStage.gamePx(size);
            d.push();
            d.translate(Math.round(x), Math.round(middle - 4 * z));
            d.scale(z);
            d.g.mcText(text, 0, 0, argb, aid != 3);
            d.pop();
            return;
        }
        Font.Atlas atlas = Font.BOLD.atlas(size, text);
        float z = size / atlas.size, y = middle - size * 0.62f, drop = size * 0.045f;
        // (drawn between whole pixels while it beats, or the letters would tremble)
        d.push();
        d.translate(x, y);
        d.scale(z);
        a *= a; // (weaker under words that are only coming: it would be seen before them)
        int dark = s.c(0xFF10060C, 0.60f * a);
        if (aid == 1) for (int i = 0; i < 4; i++) run(atlas, text, (i == 0 ? -drop : i == 1 ? drop : 0) / z, (i == 2 ? -drop : i == 3 ? drop : 0) / z, s.c(0xFF10060C, 0.85f * a));
        else if (aid != 3) {
            run(atlas, text, drop * 0.3f / z, drop * 1.5f / z, s.c(0xFF10060C, 0.34f * a));
            run(atlas, text, drop * 0.3f / z, drop * 0.7f / z, dark);
        }
        run(atlas, text, 0, 0, argb);
        d.pop();
    }

    private void run(Font.Atlas a, String text, float x, float y, int argb) {
        Draw d = s.d;
        d.g.push();
        d.g.translate(x, y);
        float pen = 0;
        for (int i = 0; i < text.length(); i++) {
            float[] g = a.glyph(text.charAt(i));
            if (g[2] > 0) d.g.image(a.texture, Math.round(pen + g[4]), Math.round(g[5]), (int) g[2], (int) g[3], g[0], g[1], (int) g[2], (int) g[3], a.texW, a.texH, argb);
            pen += g[6];
        }
        d.g.pop();
    }

    /** Nobody sings: three notes that light up until the next line comes. */
    private void rest(LyricsPainter.Verse v, double at, float a, float drop) {
        float done = (float) Math.max(0, Math.min(1, (at - v.from) / Math.max(1, v.to - v.from - LEAD)));
        for (int i = 0; i < 3; i++) {
            float on = MusicStage.soft(done * 3 - i), bob = s.moves ? (float) Math.sin(at / 1000 * 3.1 - i * 0.9) * 1.3f * s.play : 0;
            float size = 13, cx = WIDTH / 2 + (i - 1) * 24, cy = HEIGHT - BASE - 8 + drop + bob;
            int c = Draw.mix(s.first, s.second, i / 2f);
            if (glows && on > 0) s.glow(cx, cy, 15 + 1.6f * s.breath(1.05f, i), c, 0.5f * on * a);
            float x = Math.round(s.x(cx - size / 2)), y = Math.round(s.y(cy - size / 2));
            if (aid != 3) s.d.icon("music", x + Math.max(1, s.k * 0.4f), y + Math.max(1, s.k * 0.6f), size * s.k, s.c(0xFF10060C, 0.5f * a));
            s.d.icon("music", x, y, size * s.k, s.c(Draw.mix(0xFFFFFFFF, Draw.mix(c, 0xFFFFFFFF, 0.25f), on), (0.45f + 0.55f * on) * a));
        }
    }
}
