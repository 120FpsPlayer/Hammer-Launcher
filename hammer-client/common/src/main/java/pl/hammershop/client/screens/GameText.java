package pl.hammershop.client.screens;

import pl.hammershop.client.api.Platform.Span;
import pl.hammershop.client.core.ServerText;
import pl.hammershop.client.ui.Draw;
import pl.hammershop.client.ui.Font;
import pl.hammershop.client.ui.Theme;

import java.util.List;

/**
 * Words that come from the game, a server or a player (server names and descriptions, the game's own option names in
 * any language): our smooth font has a fixed set of characters, the game's own font has them all – so such text is
 * drawn with the game's font, sharp, at whole pixels.
 */
final class GameText {
    /** The base colour of a server's description, as the game draws it. */
    static final int MOTD = 0xFFAAAAAA;

    private GameText() {
    }

    /** Real pixels per font pixel for the game's font at about `size` units – whole, so the pixel font stays sharp. */
    static int fontPx(Draw d, float size) {
        return Math.max(1, Math.round(d.unit() * size / 8f));
    }

    /** `units` of width in the game's font pixels at this size. */
    static int widthPx(Draw d, float units, float size) {
        return Math.max(8, (int) (units * d.unit() / fontPx(d, size)));
    }

    /** The height of a line of the game's font at this size, in units. */
    static float lineStep(Draw d, float size) {
        return (9f * fontPx(d, size) + 1) / d.unit();
    }

    /** Text in the game's own font; returns its width in units. */
    static float text(Draw d, String text, float x, float y, float size, int argb) {
        int px = fontPx(d, size);
        float unit = d.unit();
        d.pushRealPixels(x, y);
        d.scale(px);
        d.g.mcText(text, 0, 0, argb, true);
        d.pop();
        return d.g.mcTextWidth(text) * px / unit;
    }

    /** Plain text of the game's font cut to a width with "…". */
    static String cut(Draw d, String text, float maxW, float size) {
        int max = widthPx(d, maxW, size);
        if (d.g.mcTextWidth(text) <= max) return text;
        String s = text;
        while (s.length() > 1 && d.g.mcTextWidth(s + "…") > max) s = s.substring(0, s.length() - 1);
        return s + "…";
    }

    /** One line in our smooth font when it has every character, in the game's font otherwise – cut to `maxW`. */
    static void line(Draw d, String text, float x, float y, float size, float maxW, int argb, Font font) {
        if (font.covers(text)) {
            d.text(d.ellipsis(text, maxW, size, font), x, y, size, argb, font);
            return;
        }
        text(d, cut(d, text, maxW, size), x, y + 0.5f, size, argb);
    }

    /** A server's or a world's name (see {@link #line}). */
    static void name(Draw d, String name, float x, float y, float size, float maxW) {
        line(d, name, x, y, size, maxW, Theme.TEXT, Font.BOLD);
    }

    /** Lines of a description in the server's own colours. */
    static void spans(Draw d, List<List<Span>> lines, float x, float y, float size, float step) {
        int px = fontPx(d, size);
        for (List<Span> line : lines) {
            d.pushRealPixels(x, y);
            d.scale(px);
            int pen = 0;
            for (Span s : line) {
                String styled = ServerText.styled(s);
                d.g.mcText(styled, pen, 0, s.rgb() < 0 ? MOTD : SpanText.readable(s.rgb()), true);
                pen += d.g.mcTextWidth(styled);
            }
            d.pop();
            y += step;
        }
    }
}
