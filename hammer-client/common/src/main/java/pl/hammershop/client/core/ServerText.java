package pl.hammershop.client.core;

import pl.hammershop.client.api.Platform.ServerEntry;
import pl.hammershop.client.api.Platform.Span;

import java.text.Normalizer;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.function.ToIntFunction;

/**
 * The words of a server card: a server's description (MOTD) in its own colours cut into lines, the old "§" colour
 * codes, the search and the ping bars. No drawing here – widths come from a measuring function (the game's font).
 */
public final class ServerText {
    /** The sixteen colours of the codes §0 … §f. */
    private static final int[] LEGACY = {
            0x000000, 0x0000AA, 0x00AA00, 0x00AAAA, 0xAA0000, 0xAA00AA, 0xFFAA00, 0xAAAAAA,
            0x555555, 0x5555FF, 0x55FF55, 0x55FFFF, 0xFF5555, 0xFF55FF, 0xFFFF55, 0xFFFFFF,
    };

    private ServerText() {
    }

    /** Which of the sixteen old colours (0–15, as after „§”) is the closest to this one. */
    public static int nearest(int rgb) {
        int best = 15;
        long far = Long.MAX_VALUE;
        for (int i = 1; i < 16; i++) { // (never black: it cannot be read on the player list)
            int c = LEGACY[i], r = (c >> 16 & 255) - (rgb >> 16 & 255), g = (c >> 8 & 255) - (rgb >> 8 & 255), b = (c & 255) - (rgb & 255);
            long d = 3L * r * r + 4L * g * g + 2L * b * b;
            if (d < far) {
                far = d;
                best = i;
            }
        }
        return best;
    }

    /** A text with "§" codes (old servers, games in the local network) as spans: colours 0–9 a–f, k l m n o, r. */
    public static List<Span> fromLegacy(String text) {
        List<Span> out = new ArrayList<>();
        legacy(text, -1, 0, out);
        return out;
    }

    /**
     * Spans whose own text still holds "§" codes (servers mix both ways of colouring) cut at those codes – the game's
     * font reads them the same way.
     */
    public static List<Span> expand(List<Span> spans) {
        boolean any = false;
        for (Span s : spans) any |= s.text().indexOf('§') >= 0;
        if (!any) return spans;
        List<Span> out = new ArrayList<>();
        for (Span s : spans) {
            if (s.text().indexOf('§') < 0) out.add(s);
            else legacy(s.text(), s.rgb(), s.style(), out);
        }
        return out;
    }

    private static void legacy(String text, int baseRgb, int baseStyle, List<Span> out) {
        if (text == null || text.isEmpty()) return;
        StringBuilder run = new StringBuilder();
        int rgb = baseRgb;
        int style = baseStyle;
        for (int i = 0; i < text.length(); i++) {
            char c = text.charAt(i);
            if (c != '§' || i + 1 >= text.length()) {
                run.append(c);
                continue;
            }
            char code = Character.toLowerCase(text.charAt(++i));
            int colour = "0123456789abcdef".indexOf(code);
            int flag = switch (code) {
                case 'l' -> Span.BOLD;
                case 'o' -> Span.ITALIC;
                case 'n' -> Span.UNDERLINE;
                case 'm' -> Span.STRIKE;
                case 'k' -> Span.MAGIC;
                default -> 0;
            };
            if (colour < 0 && flag == 0 && code != 'r') continue; // an unknown code is left out, as the game does
            if (run.length() > 0) {
                out.add(new Span(run.toString(), rgb, style));
                run.setLength(0);
            }
            if (colour >= 0) {
                rgb = LEGACY[colour];
                style = 0; // a colour ends the styles before it
            } else if (code == 'r') {
                rgb = baseRgb;
                style = baseStyle;
            } else style |= flag;
        }
        if (run.length() > 0) out.add(new Span(run.toString(), rgb, style));
    }

    /** A span as the game's own font takes it: its styles as "§" codes in front (the colour is given apart). */
    public static String styled(Span s) {
        if (s.style() == 0) return clean(s.text());
        StringBuilder b = new StringBuilder();
        if ((s.style() & Span.BOLD) != 0) b.append("§l");
        if ((s.style() & Span.ITALIC) != 0) b.append("§o");
        if ((s.style() & Span.UNDERLINE) != 0) b.append("§n");
        if ((s.style() & Span.STRIKE) != 0) b.append("§m");
        if ((s.style() & Span.MAGIC) != 0) b.append("§k");
        return b.append(clean(s.text())).toString();
    }

    /** No "§" in the text itself – a code hidden in a server's words must not recolour the rest of our screen. */
    private static String clean(String text) {
        return text.indexOf('§') < 0 ? text : text.replaceAll("§.?", "");
    }

    /** The words alone, lines joined by a space (for the search and for narrow places). */
    public static String plain(List<Span> spans) {
        StringBuilder b = new StringBuilder();
        for (Span s : spans) b.append(s.text());
        return b.toString().replace('\n', ' ').replaceAll("§.?", "").trim();
    }

    /**
     * A description cut into lines: a new line at each "\n", and a line wider than `width` breaks at a space, as the
     * game does. At most `maxLines` – what does not fit ends with "…". `measure` gives the width of a styled piece
     * (see {@link #styled}) in the same unit as `width`.
     */
    public static List<List<Span>> lines(List<Span> motd, int width, int maxLines, ToIntFunction<String> measure) {
        List<List<Span>> lines = new ArrayList<>();
        if (maxLines < 1) return lines;
        motd = expand(motd);
        List<Span> line = new ArrayList<>();
        int used = 0;
        boolean more = false;
        outer:
        for (Span span : motd) {
            String[] parts = span.text().split("\n", -1);
            for (int p = 0; p < parts.length; p++) {
                if (p > 0) { // a line break of the server's own
                    if (lines.size() + 1 >= maxLines) {
                        more = hasWords(motd, span, parts, p);
                        break outer;
                    }
                    lines.add(line);
                    line = new ArrayList<>();
                    used = 0;
                }
                for (String word : words(parts[p])) {
                    Span piece = new Span(word, span.rgb(), span.style());
                    int w = measure.applyAsInt(styled(piece));
                    if (used + w > width && used > 0) {
                        if (lines.size() + 1 >= maxLines) {
                            more = true;
                            break outer;
                        }
                        lines.add(line);
                        line = new ArrayList<>();
                        used = 0;
                        // the space the line broke at is not carried over
                        String rest = word.stripLeading();
                        if (rest.isEmpty()) continue;
                        piece = new Span(rest, span.rgb(), span.style());
                        w = measure.applyAsInt(styled(piece));
                    }
                    line.add(piece);
                    used += w;
                }
            }
        }
        if (!line.isEmpty() || !lines.isEmpty() || more) lines.add(line);
        if (!lines.isEmpty()) fit(lines.get(lines.size() - 1), width, more, measure);
        while (!lines.isEmpty() && blank(lines.get(lines.size() - 1))) lines.remove(lines.size() - 1);
        return lines;
    }

    private static boolean hasWords(List<Span> motd, Span from, String[] parts, int part) {
        for (int i = part; i < parts.length; i++) if (!parts[i].isBlank()) return true;
        boolean after = false;
        for (Span s : motd) {
            if (after && !s.text().isBlank()) return true;
            if (s == from) after = true;
        }
        return false;
    }

    private static boolean blank(List<Span> line) {
        for (Span s : line) if (!s.text().isBlank()) return false;
        return true;
    }

    /** Words with the spaces before them ("  ab", " cd"), so leading spaces (servers centre with them) stay. */
    private static List<String> words(String text) {
        List<String> out = new ArrayList<>();
        int start = 0;
        boolean inWord = false;
        for (int i = 0; i < text.length(); i++) {
            boolean space = text.charAt(i) == ' ';
            if (space && inWord) {
                out.add(text.substring(start, i));
                start = i;
                inWord = false;
            } else if (!space) inWord = true;
        }
        if (start < text.length()) out.add(text.substring(start));
        return out;
    }

    /** Shortens the last line until it (with "…" when something was left out) fits. */
    private static void fit(List<Span> line, int width, boolean more, ToIntFunction<String> measure) {
        while (true) {
            int w = more ? measure.applyAsInt("…") : 0;
            for (Span s : line) w += measure.applyAsInt(styled(s));
            if (w <= width || line.isEmpty()) break;
            more = true;
            Span last = line.remove(line.size() - 1);
            if (last.text().length() > 1) line.add(new Span(last.text().substring(0, last.text().length() - 1), last.rgb(), last.style()));
        }
        if (more) {
            // "…" in the look of the words before it
            Span last = line.isEmpty() ? new Span("", -1, 0) : line.get(line.size() - 1);
            line.add(new Span("…", last.rgb(), last.style() & Span.BOLD));
        }
    }

    /** Lower case without accents (ą → a, ł → l), so „lodz” finds „Łódź”. */
    public static String fold(String text) {
        if (text == null) return "";
        String s = Normalizer.normalize(text.toLowerCase(Locale.ROOT), Normalizer.Form.NFD).replaceAll("\\p{M}+", "");
        return s.replace('ł', 'l').replaceAll("§.", "");
    }

    /** Whether a server fits the search: its name, its description or (unless hidden) its address. */
    public static boolean matches(ServerEntry e, String query, boolean addressHidden) {
        String q = fold(query).trim();
        if (q.isEmpty()) return true;
        if (fold(e.name()).contains(q) || fold(plain(e.motd())).contains(q)) return true;
        return !addressHidden && fold(e.address()).contains(q);
    }

    /** The bars of a ping as the game's own icon counts them: 5 below 150 ms … 1 from a second on; 0 = no answer. */
    public static int bars(long ping) {
        if (ping < 0) return 0;
        if (ping < 150) return 5;
        if (ping < 300) return 4;
        if (ping < 600) return 3;
        if (ping < 1000) return 2;
        return 1;
    }

    /** The Polish plural form for a count: 0 = one (1), 1 = few (2–4, 22–24 …), 2 = many. English uses 0 and 2. */
    public static int plural(int n) {
        if (n == 1) return 0;
        int d = n % 10;
        int h = n % 100;
        return d >= 2 && d <= 4 && (h < 12 || h > 14) ? 1 : 2;
    }
}
