package pl.hammershop.client.module;

import pl.hammershop.client.api.Game;

import java.util.ArrayList;
import java.util.List;

/** A HUD module made of "label + value" lines, with the shared look options (format, colours, background). */
public abstract class TextHud extends HudModule {
    public final Setting.Choice format = choice("format", 0, "label_value", "value_label", "brackets");
    public final Setting.Color valueColor = color("text_color", 0xFFFFFFFF, true);
    public final Setting.Color labelColor = color("label_color", 0xFFFF9F43, true);
    public final Setting.Bool background = bool("background", true);
    public final Setting.Color backgroundColor = color("background_color", 0x70000000, false);
    public final Setting.Bool shadow = bool("shadow", true);

    private final List<String[]> lines = new ArrayList<>();

    protected TextHud(String id, String icon, boolean defaultOn, Anchor anchor) {
        super(id, icon, defaultOn, anchor);
    }

    protected TextHud(String id, String icon, Category category, boolean defaultOn, Anchor anchor) {
        super(id, icon, category, defaultOn, anchor);
    }

    /** Adds {label, value} lines (label may be ""). Add nothing to hide the module. */
    protected abstract void lines(Game game, boolean editor, List<String[]> out);

    /** The lines as they would be drawn now (tests and previews). */
    public final List<String[]> currentLines(Game game, boolean editor) {
        List<String[]> out = new ArrayList<>();
        lines(game, editor, out);
        return out;
    }

    protected static String[] line(String label, String value) {
        return new String[] {label, value};
    }

    /** The label is a unit that reads better behind its number („240 FPS”) – in the glass look, while the format is left alone. */
    protected boolean unit() {
        return false;
    }

    /** What a line is made of in the glass look: label and value by turns (coordinates have three of them). */
    protected String[] parts(String[] line) {
        return line;
    }

    /** Quiet labels on glass: the accent of the solid look would drown in a sunset. A colour the player picked stays. */
    private static final int PALE = 0xD6FFF0E0;
    private static final float PAD = 7.5f, STEP = 10.6f;

    /** The glass look: numbers in heavy letters, quiet labels, no colons. */
    private void glass(HudCanvas c) {
        int fmt = format.get();
        boolean plain = !format.changed(), sh = shadow.on();
        int label = labelColor.changed() || labelColor.chroma() ? labelColor.argb() : PALE;
        int value = valueColor.argb(0.15f);
        float width = 0;
        for (String[] l : lines) width = Math.max(width, plain ? run(c, l, 0, 0, 0, 0, false, false) : c.textWidth(compose(l, fmt)));
        boolean plate = background.on();
        float pad = plate ? PAD : 1;
        float w = width + 2 * pad, h = lines.size() * STEP + (plate ? 6.6f : 0);
        if (plate) c.plate(w, h, backgroundColor.get());
        float y = plate ? 4.6f : 1;
        for (String[] l : lines) {
            if (plain) run(c, l, pad, y, label, value, sh, true);
            else formatted(c, l, fmt, pad, y, label, value, sh);
            y += STEP;
        }
        c.size(w, h);
    }

    /** One line in the plain glass look; returns how wide it is (and draws it, when asked to). */
    private float run(HudCanvas c, String[] line, float x, float y, int label, int value, boolean shadow, boolean draw) {
        String[] p = parts(line);
        float from = x;
        for (int i = 0; i + 1 < p.length; i += 2) {
            if (i > 0) x += 6;
            String name = p[i], v = p[i + 1];
            boolean behind = unit();
            if (!behind && !name.isEmpty()) x = word(c, name, x, y, label, false, shadow, draw) + 3.2f;
            x = word(c, v, x, y, value, true, shadow, draw);
            if (behind && !name.isEmpty()) x = word(c, name, x + 2.8f, y, label, false, shadow, draw);
        }
        return x - from;
    }

    private static float word(HudCanvas c, String text, float x, float y, int argb, boolean heavy, boolean shadow, boolean draw) {
        if (heavy) return draw ? c.bold(text, x, y, 8f, argb, shadow) : x + c.boldWidth(text, 8f);
        return draw ? c.text(text, x, y, argb, shadow) : x + c.textWidth(text);
    }

    @Override
    protected void draw(HudCanvas c) {
        lines.clear();
        lines(c.game, c.editor, lines);
        if (lines.isEmpty()) return;
        if (c.glass()) {
            glass(c);
            return;
        }
        int fmt = format.get();
        float width = 0;
        for (String[] l : lines) width = Math.max(width, c.textWidth(compose(l, fmt)));
        float w = width + 8;
        float h = lines.size() * HudCanvas.LINE + 4;
        if (background.on()) c.plate(w, h, backgroundColor.get());
        int label = labelColor.argb();
        int value = valueColor.argb(0.15f);
        boolean sh = shadow.on();
        float y = 3;
        for (String[] l : lines) {
            formatted(c, l, fmt, 4, y, label, value, sh);
            y += HudCanvas.LINE;
        }
        c.size(w, h);
    }

    private static void formatted(HudCanvas c, String[] l, int fmt, float x, float y, int label, int value, boolean sh) {
        if (l[0].isEmpty()) c.text(l[1], x, y, value, sh);
        else if (fmt == 0) {
            x = c.text(l[0] + ": ", x, y, label, sh);
            c.text(l[1], x, y, value, sh);
        } else if (fmt == 1) {
            x = c.text(l[1] + " ", x, y, value, sh);
            c.text(l[0], x, y, label, sh);
        } else {
            x = c.text("[", x, y, label, sh);
            x = c.text(l[1] + " " + l[0], x, y, value, sh);
            c.text("]", x, y, label, sh);
        }
    }

    private static String compose(String[] l, int fmt) {
        if (l[0].isEmpty()) return l[1];
        return fmt == 0 ? l[0] + ": " + l[1] : fmt == 1 ? l[1] + " " + l[0] : "[" + l[1] + " " + l[0] + "]";
    }
}
