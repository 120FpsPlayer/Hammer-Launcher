package pl.hammershop.client.screens;

import java.util.List;
import pl.hammershop.client.api.Platform.Span;
import pl.hammershop.client.ui.Draw;
import pl.hammershop.client.ui.Font;
import pl.hammershop.client.ui.Theme;

/**
 * The game's coloured text (a world's info line, a server's description) in our own typeface: every run keeps the
 * colour and weight the game gave it. A run with letters our typeface does not have is drawn with the game's font.
 */
final class SpanText {
    private SpanText() {
    }

    /** Whether our typeface can draw every run of this line. */
    static boolean covered(List<Span> line) {
        for (Span s : line) if (!Font.MEDIUM.covers(s.text())) return false;
        return true;
    }

    static float width(Draw d, List<Span> line, float size) {
        float w = 0;
        for (Span s : line) w += runWidth(d, s, size);
        return w;
    }

    private static Font font(Span s) {
        return (s.style() & Span.BOLD) != 0 ? Font.BOLD : Font.MEDIUM;
    }

    private static float gameWidth(Draw d, String text, float size) {
        return d.g.mcTextWidth(text) * GameText.fontPx(d, size * 0.86f) / d.unit();
    }

    private static float runWidth(Draw d, Span s, float size) {
        Font f = font(s);
        return f.covers(s.text()) ? d.textWidth(s.text(), size, f) : gameWidth(d, s.text(), size);
    }

    /**
     * One line, cut with „…” at `maxW`. `usual` is the colour of runs without one; `alpha` fades the whole line.
     * Returns the width drawn.
     */
    static float line(Draw d, List<Span> line, float x, float y, float size, float maxW, int usual, float alpha) {
        float at = x;
        float end = x + maxW;
        for (int i = 0; i < line.size(); i++) {
            Span s = line.get(i);
            String text = s.text();
            if (text.isEmpty()) continue;
            Font f = font(s);
            int colour = Draw.alpha(s.rgb() < 0 ? usual : readable(s.rgb()), alpha * ((usual >>> 24) / 255f));
            boolean own = f.covers(text);
            float w = own ? d.textWidth(text, size, f) : gameWidth(d, text, size);
            boolean last = at + w > end;
            if (last) text = own ? d.ellipsis(text, Math.max(0, end - at), size, f) : GameText.cut(d, text, Math.max(0, end - at), size * 0.86f);
            if (own) {
                d.text(text, at, y, size, colour, f);
                if ((s.style() & Span.UNDERLINE) != 0) d.fill(at, y + size * 1.12f, w, Math.max(0.6f, size * 0.07f), colour);
                if ((s.style() & Span.STRIKE) != 0) d.fill(at, y + size * 0.62f, w, Math.max(0.6f, size * 0.07f), colour);
                at += last ? d.textWidth(text, size, f) : w;
            } else {
                at += GameText.text(d, text, at, y + size * 0.1f, size * 0.86f, colour);
            }
            if (last) break;
        }
        return at - x;
    }

    /** A server's own colour, only lighter when it is one of the dark ones (dark red, dark blue, black): our glass is dark. */
    static int readable(int rgb) {
        float light = 0.30f * (rgb >> 16 & 255) / 255f + 0.59f * (rgb >> 8 & 255) / 255f + 0.11f * (rgb & 255) / 255f;
        return light >= 0.42f ? 0xFF000000 | rgb : Draw.mix(0xFF000000 | rgb, 0xFFFFFFFF, Math.min(0.55f, (0.42f - light) * 1.35f));
    }

    /** A dim fallback for a line that is empty. */
    static int usual() {
        return Theme.MUTED;
    }
}
