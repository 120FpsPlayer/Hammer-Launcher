package pl.hammershop.client.module.feature;

import pl.hammershop.client.Hammer;
import pl.hammershop.client.core.CrosshairPixels;
import pl.hammershop.client.module.Module;
import pl.hammershop.client.module.Setting;
import pl.hammershop.client.ui.Draw;

/**
 * Your own crosshair instead of the vanilla one: shape, size, gap, thickness, colour, outline. With Hammer+: three
 * more shapes, animation (pulse, breathing gap, a gap that opens when you move or hit) and a crosshair drawn pixel by
 * pixel in the editor (CrosshairEditorScreen), stored in the profile under {@link #PIXELS}.
 */
public final class Crosshair extends Module {
    private final Setting.Choice style = choice("crosshair_style", 0, "cross", "plus", "dot", "circle", "square", "chevron", "tee", "diamond", "custom");
    private final Setting.Choice animation = choice("crosshair_anim", 0, "anim_none", "anim_pulse", "anim_breathe", "anim_dynamic");
    private final Setting.Slider size = slider("size", 5, 2, 14, 1, "");
    private final Setting.Slider gap = slider("gap", 2, 0, 8, 1, "");
    private final Setting.Slider thickness = slider("thickness", 1, 1, 4, 1, "");
    private final Setting.Color color = color("color", 0xFFFFFFFF, true);
    private final Setting.Bool outline = bool("outline", true);
    private final Setting.Bool centerDot = bool("center_dot", false);
    private final Setting.Bool hideInThirdPerson = bool("hide_third_person", true);

    /** The profile key of the hand-drawn crosshair (CrosshairPixels.store()). */
    public static final String PIXELS = "crosshair_pixels";
    public static final String CUSTOM = "custom";

    private Object pixelsKey;
    private CrosshairPixels pixels = new CrosshairPixels();

    public Crosshair() {
        super("crosshair", "crosshair", Category.VISUAL, false);
        style.premiumFrom = 5;
        animation.premiumFrom = 1;
    }

    /** The hand-drawn crosshair (empty when none was drawn yet). */
    public CrosshairPixels pixels() {
        Object stored = data().values.get(PIXELS);
        if (stored != pixelsKey) {
            pixelsKey = stored;
            pixels = CrosshairPixels.load(stored);
        }
        return pixels;
    }

    /** Saves a drawing and switches to it (Hammer+ only – without it the drawing is kept but not used). */
    public void setPixels(CrosshairPixels p) {
        data().values.put(PIXELS, p.store());
        Hammer.config().markDirty();
    }

    public void useCustom() {
        for (int i = 0; i < style.options.length; i++) if (style.options[i].equals(CUSTOM)) style.set(i);
    }

    public boolean custom() {
        return style.is(CUSTOM);
    }

    public String style() {
        return style.option();
    }

    /** The style ids of the ready-made shapes (everything but the drawn one). */
    public String[] presets() {
        return java.util.Arrays.stream(style.options).filter(o -> !o.equals(CUSTOM)).toArray(String[]::new);
    }

    public int sizeValue() {
        return Math.round(size.value());
    }

    public int gapValue() {
        return Math.round(gap.value());
    }

    public int thicknessValue() {
        return Math.round(thickness.value());
    }

    public Setting.Color colorSetting() {
        return color;
    }

    public boolean hiddenInThirdPerson() {
        return hideInThirdPerson.on();
    }

    /** Draws the crosshair centred on (cx, cy), in GUI pixels. */
    public void render(Draw d, float cx, float cy) {
        // Drawn in real screen pixels, so an animated size moves smoothly and thin lines stay sharp at any GUI scale.
        float u = Math.max(1f, d.unit());
        d.push();
        d.translate(cx, cy);
        d.scale(1f / u);
        try {
            draw(d, u);
        } finally {
            d.pop();
        }
    }

    /** A drawing as it looks in the game (real size, this crosshair's colour, outline and pixel size), centred on (cx, cy). */
    public void renderDrawing(Draw d, float cx, float cy, CrosshairPixels p) {
        float u = Math.max(1f, d.unit());
        d.push();
        d.translate(cx, cy);
        d.scale(1f / u);
        try {
            int c = color.argb();
            int o = outline.on() ? Draw.alpha(0xFF000000, ((c >>> 24) & 0xFF) / 255f * 0.85f) : 0;
            drawPixels(d, p, c, o, thickness.value() * u, Math.max(1f, Math.round(u * 0.5f)));
        } finally {
            d.pop();
        }
    }

    private void draw(Draw d, float u) {
        int c = color.argb();
        int o = outline.on() ? Draw.alpha(0xFF000000, ((c >>> 24) & 0xFF) / 255f * 0.85f) : 0;
        float s = size.value() * u;
        float g = gap.value() * u;
        float t = thickness.value() * u;
        double time = System.nanoTime() / 1e9;
        switch (animation.option()) {
            case "anim_pulse" -> s *= 1f + 0.2f * (float) Math.sin(time * 4.5);
            case "anim_breathe" -> g += (float) (Math.sin(time * 3.0) + 1.0) * 1.6f * u;
            case "anim_dynamic" -> {
                float kick = Math.max(0f, 1f - Hammer.stats().sinceHit() / 260f);
                g += (Math.min(6f, (float) Hammer.stats().speed() * 0.75f) + kick * 3.5f) * u;
            }
            default -> {
            }
        }
        s = Math.round(s);
        g = Math.round(g);
        float half = t / 2f;
        float edge = Math.max(1f, Math.round(u * 0.5f)); // outline width in real pixels
        String st = style.option();
        switch (st) {
            case CUSTOM -> drawPixels(d, pixels(), c, o, t * (animation.is("anim_pulse") ? 1f + 0.2f * (float) Math.sin(time * 4.5) : 1f), edge);
            case "dot" -> {
                if (o != 0) d.circle(0, 0, t + 1.6f * u, o);
                d.circle(0, 0, t + 0.8f * u, c);
            }
            case "circle" -> {
                if (o != 0) d.ring(0, 0, s + 0.8f * u, o);
                d.ring(0, 0, s, c);
                if (centerDot.on()) d.circle(0, 0, u, c);
            }
            case "square" -> {
                bar(d, -s, -s, s * 2, t, c, o, edge);
                bar(d, -s, s - t, s * 2, t, c, o, edge);
                bar(d, -s, -s + t, t, s * 2 - t * 2, c, o, edge);
                bar(d, s - t, -s + t, t, s * 2 - t * 2, c, o, edge);
                if (centerDot.on()) bar(d, -half, -half, t, t, c, 0, edge);
            }
            case "chevron" -> {
                // two strokes that meet at the aim point and open downwards
                for (int pass = o != 0 ? 0 : 1; pass < 2; pass++) {
                    float grow = pass == 0 ? edge : 0;
                    int col = pass == 0 ? o : c;
                    for (float i = 0; i <= s; i += t) {
                        d.fill(-i - half - grow, g + i - grow, t + grow * 2, t + grow * 2, col);
                        d.fill(i - half - grow, g + i - grow, t + grow * 2, t + grow * 2, col);
                    }
                }
                if (centerDot.on()) bar(d, -half, -half, t, t, c, o, edge);
            }
            case "diamond" -> {
                for (int pass = o != 0 ? 0 : 1; pass < 2; pass++) {
                    float grow = pass == 0 ? edge : 0;
                    int col = pass == 0 ? o : c;
                    float r = s + g;
                    for (float i = 0; i <= r; i += t) {
                        d.fill(-r + i - half - grow, -i - half - grow, t + grow * 2, t + grow * 2, col);
                        d.fill(r - i - half - grow, -i - half - grow, t + grow * 2, t + grow * 2, col);
                        d.fill(-r + i - half - grow, i - half - grow, t + grow * 2, t + grow * 2, col);
                        d.fill(r - i - half - grow, i - half - grow, t + grow * 2, t + grow * 2, col);
                    }
                }
                if (centerDot.on()) bar(d, -half, -half, t, t, c, o, edge);
            }
            default -> {
                boolean top = !st.equals("tee");
                float gg = st.equals("plus") ? 0 : g;
                boolean dot = centerDot.on() || st.equals("plus");
                // outlines first, so they never cover a neighbouring arm
                if (o != 0) {
                    if (top) d.fill(-half - edge, -gg - s - edge, t + edge * 2, s + edge * 2, o);
                    d.fill(-half - edge, gg - edge, t + edge * 2, s + edge * 2, o);
                    d.fill(-gg - s - edge, -half - edge, s + edge * 2, t + edge * 2, o);
                    d.fill(gg - edge, -half - edge, s + edge * 2, t + edge * 2, o);
                    if (dot) d.fill(-half - edge, -half - edge, t + edge * 2, t + edge * 2, o);
                }
                if (top) d.fill(-half, -gg - s, t, s, c);
                d.fill(-half, gg, t, s, c);
                d.fill(-gg - s, -half, s, t, c);
                d.fill(gg, -half, s, t, c);
                if (dot) d.fill(-half, -half, t, t, c);
            }
        }
    }

    /**
     * A drawing in real pixels, `cell` per grid pixel, centred on the aim point: colour 1 is `c` (rainbow too),
     * the others are fixed; with an outline, the black edge goes under all of it first. Runs of one colour in a row
     * are one rectangle.
     */
    public static void drawPixels(Draw d, CrosshairPixels p, int c, int o, float cell, float edge) {
        int n = CrosshairPixels.SIZE;
        float origin = -(CrosshairPixels.CENTER + 0.5f) * cell;
        int alpha = c >>> 24;
        for (int pass = o != 0 ? 0 : 1; pass < 2; pass++) {
            for (int y = 0; y < n; y++) {
                int x = 0;
                while (x < n) {
                    int v = p.get(x, y);
                    if (v == 0) {
                        x++;
                        continue;
                    }
                    int end = x + 1;
                    while (end < n && (pass == 0 ? p.get(end, y) != 0 : p.get(end, y) == v)) end++;
                    float px = origin + x * cell;
                    float py = origin + y * cell;
                    float w = (end - x) * cell;
                    if (pass == 0) d.fill(px - edge, py - edge, w + edge * 2, cell + edge * 2, o);
                    else d.fill(px, py, w, cell, v == 1 ? c : Draw.alpha(CrosshairPixels.PALETTE[v], alpha / 255f));
                    x = end;
                }
            }
        }
    }

    private static void bar(Draw d, float x, float y, float w, float h, int c, int o, float edge) {
        if (o != 0) d.fill(x - edge, y - edge, w + edge * 2, h + edge * 2, o);
        d.fill(x, y, w, h, c);
    }
}
