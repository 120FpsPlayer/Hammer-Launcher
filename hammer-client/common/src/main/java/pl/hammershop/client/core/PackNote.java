package pl.hammershop.client.core;

import pl.hammershop.client.api.Platform.Span;

import java.util.ArrayList;
import java.util.List;

/**
 * What a server writes under „this server wants its resource pack”, made ready for our own window: the words in the server's colours, without the
 * lines and arrows it draws of letters – those were measured for the game's window and point at nothing in ours. No drawing here.
 */
public final class PackNote {
    /** One line: words, or (`rule`) a thin line in the colour `rgb` where the server drew one of dashes. */
    public record Line(List<Span> words, boolean rule, int rgb) {
    }

    private PackNote() {
    }

    /** The part of a text after `mark` („Message from server:”), in its colours; nothing when it is not in it. */
    public static List<Span> after(List<Span> text, String mark) {
        StringBuilder all = new StringBuilder();
        for (Span s : text) all.append(s.text());
        int at = mark == null || mark.isEmpty() ? -1 : all.indexOf(mark);
        List<Span> out = new ArrayList<>();
        if (at < 0) return out;
        int skip = at + mark.length();
        for (Span s : text) {
            int n = s.text().length();
            if (skip < n) out.add(new Span(s.text().substring(Math.max(0, skip)), s.rgb(), s.style()));
            skip -= n;
        }
        return out;
    }

    /** The message in lines: drawn lines become rules, arrows and empty lines at the ends go, never two empty ones in a row. */
    public static List<Line> lines(List<Span> message) {
        List<Line> out = new ArrayList<>();
        List<Span> line = new ArrayList<>();
        for (Span s : ServerText.expand(message)) {
            String[] parts = s.text().split("\n", -1);
            for (int i = 0; i < parts.length; i++) {
                if (i > 0) {
                    put(out, line);
                    line = new ArrayList<>();
                }
                if (!parts[i].isEmpty()) line.add(new Span(parts[i], s.rgb(), s.style()));
            }
        }
        put(out, line);
        while (!out.isEmpty() && out.get(out.size() - 1).words().isEmpty()) out.remove(out.size() - 1);
        return out;
    }

    private static void put(List<Line> out, List<Span> line) {
        StringBuilder b = new StringBuilder();
        int colour = -1, longest = 0, struck = 0;
        for (Span s : line) {
            b.append(s.text());
            if (s.text().length() > longest) {
                longest = s.text().length();
                colour = s.rgb();
            }
            if ((s.style() & Span.STRIKE) != 0) struck += s.text().length();
        }
        String text = b.toString(), bare = text.replaceAll("[\\s\\u00A0]+", "");
        boolean first = out.isEmpty(), gap = !first && out.get(out.size() - 1).words().isEmpty();
        if (bare.isEmpty() ? struck >= 8 : art(bare) && bare.codePointCount(0, bare.length()) >= 5) {
            // (a line under the last words or over the first ones is the edge of our card already)
            if (first) return;
            if (gap) out.remove(out.size() - 1);
            out.add(new Line(List.of(), true, colour));
        } else if (bare.isEmpty()) {
            if (!first && !gap) out.add(new Line(List.of(), false, -1));
        } else if (!art(bare)) out.add(new Line(trim(line), false, -1));
    }

    /** Only dashes, bars, blocks and arrows: a drawing, not words. */
    static boolean art(String text) {
        for (int i = 0; i < text.length(); ) {
            int c = text.codePointAt(i);
            i += Character.charCount(c);
            boolean drawn = c >= 0x2190 && c <= 0x21FF || c >= 0x2500 && c <= 0x25FF || c >= 0x2758 && c <= 0x275A || c >= 0x2794 && c <= 0x27BF || c >= 0x27F0 && c <= 0x27FF
                || c >= 0x2900 && c <= 0x297F || c >= 0x2B00 && c <= 0x2B1C || c >= 0x2010 && c <= 0x2015 || "-_=~|+*#.<>^\u00AF\u2022\u23AF\u23D0".indexOf(c) >= 0;
            if (!drawn) return false;
        }
        return true;
    }

    /** Without the spaces at both ends: a server centres its words with them, we do it ourselves. */
    private static List<Span> trim(List<Span> line) {
        List<Span> out = new ArrayList<>(line);
        while (!out.isEmpty()) {
            Span s = out.get(0);
            String t = s.text().replaceFirst("^[\\s\\u00A0]+", "");
            if (!t.isEmpty()) {
                out.set(0, new Span(t, s.rgb(), s.style()));
                break;
            }
            out.remove(0);
        }
        while (!out.isEmpty()) {
            Span s = out.get(out.size() - 1);
            String t = s.text().replaceFirst("[\\s\\u00A0]+$", "");
            if (!t.isEmpty()) {
                out.set(out.size() - 1, new Span(t, s.rgb(), s.style()));
                break;
            }
            out.remove(out.size() - 1);
        }
        return out;
    }
}
