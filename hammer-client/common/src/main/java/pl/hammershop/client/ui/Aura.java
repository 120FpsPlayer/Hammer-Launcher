package pl.hammershop.client.ui;

import pl.hammershop.client.Hammer;

/**
 * The warm "aura" of our menus, in the accent colour: a breathing glow behind a panel, a light that runs round its
 * edge, a halo with orbiting sparks behind the logo and a shine that sweeps over the main button. With animations
 * off only the still glows stay.
 */
public final class Aura {
    /** Seconds for one lap of the light round a panel. */
    private static final float LAP = 10f;

    private Aura() {
    }

    /** A soft glow around a panel that slowly breathes – draw it before the panel. */
    public static void panel(Ui ui, float x, float y, float w, float h, float r, float in) {
        float breathe = Hammer.animations() ? 0.5f + 0.5f * (float) Math.sin(ui.time * 1.15f) : 0.5f;
        ui.d.shadow(x, y, w, h, 26 + 8 * breathe, Draw.alpha(Theme.accent(), (0.09f + 0.07f * breathe) * in));
    }

    /** A light on the top edge of a panel and, with animations on, a glowing comet running round its border. */
    public static void edge(Ui ui, float x, float y, float w, float h, float r, float in) {
        Draw d = ui.d;
        // a thin warm highlight along the top border, brightest in the middle
        float half = w * 0.36f;
        int line = Draw.alpha(Theme.accentLight(), 0.55f * in);
        d.fade(x + w / 2f - half, y, half, 1, line, true);
        d.fade(x + w / 2f, y, half, 1, line, false);
        d.glow(x + w / 2f, y, Math.min(70, w * 0.12f), Draw.alpha(Theme.accent(), 0.10f * in));
        if (!Hammer.animations() || in < 0.05f) return;
        float length = perimeter(w, h, r);
        float head = (ui.time / LAP % 1f) * length;
        comet(d, x, y, w, h, r, head, 1f * in);
        comet(d, x, y, w, h, r, head + length / 2f, 0.35f * in);
    }

    private static void comet(Draw d, float x, float y, float w, float h, float r, float head, float strength) {
        float length = perimeter(w, h, r);
        int trail = 22;
        float[] p = new float[2];
        for (int i = trail; i >= 0; i--) {
            float s = head - i * 3.6f;
            point(x, y, w, h, r, ((s % length) + length) % length, p);
            float k = 1f - i / (float) trail;
            d.glow(p[0], p[1], 3f + 6f * k, Draw.alpha(i < 3 ? Theme.accentLight() : Theme.accent(), 0.55f * k * k * strength));
        }
        point(x, y, w, h, r, ((head % length) + length) % length, p);
        d.glow(p[0], p[1], 16, Draw.alpha(Theme.accent(), 0.28f * strength));
        d.circle(p[0], p[1], 1.6f, Draw.alpha(0xFFFFF1DC, 0.9f * strength));
    }

    private static float perimeter(float w, float h, float r) {
        return 2 * (w - 2 * r) + 2 * (h - 2 * r) + (float) (2 * Math.PI * r);
    }

    /** The point `s` units clockwise along the rounded border, starting where the top edge leaves the top-left corner. */
    static void point(float x, float y, float w, float h, float r, float s, float[] out) {
        float top = w - 2 * r;
        float side = h - 2 * r;
        float arc = (float) (Math.PI * r / 2);
        float[] lengths = {top, arc, side, arc, top, arc, side, arc};
        int part = 0;
        while (part < 7 && s > lengths[part]) {
            s -= lengths[part];
            part++;
        }
        float t = lengths[part] <= 0 ? 0 : Math.min(1f, s / lengths[part]);
        switch (part) {
            case 0 -> set(out, x + r + t * top, y);
            case 1 -> corner(out, x + w - r, y + r, r, -90 + 90 * t);
            case 2 -> set(out, x + w, y + r + t * side);
            case 3 -> corner(out, x + w - r, y + h - r, r, 90 * t);
            case 4 -> set(out, x + w - r - t * top, y + h);
            case 5 -> corner(out, x + r, y + h - r, r, 90 + 90 * t);
            case 6 -> set(out, x, y + h - r - t * side);
            default -> corner(out, x + r, y + r, r, 180 + 90 * t);
        }
    }

    private static void set(float[] out, float x, float y) {
        out[0] = x;
        out[1] = y;
    }

    private static void corner(float[] out, float cx, float cy, float r, float degrees) {
        double a = Math.toRadians(degrees);
        out[0] = cx + (float) Math.cos(a) * r;
        out[1] = cy + (float) Math.sin(a) * r;
    }

    /** Behind a logo: a breathing glow, a ring that grows and fades, and (with `sparks`) three sparks on an orbit. */
    public static void halo(Ui ui, float cx, float cy, float size, float in, boolean sparks) {
        Draw d = ui.d;
        boolean anim = Hammer.animations();
        float t = ui.time;
        float breathe = anim ? 0.5f + 0.5f * (float) Math.sin(t * 1.3f) : 0.5f;
        d.glow(cx, cy, size * (0.95f + 0.12f * breathe), Draw.alpha(Theme.accent(), (0.19f + 0.12f * breathe) * in));
        d.glow(cx, cy, size * 0.55f, Draw.alpha(Theme.accentLight(), (0.10f + 0.06f * breathe) * in));
        if (!anim || !sparks) return;
        // a ring that grows out of the logo every few seconds
        float cycle = (t % 3.6f) / 3.6f;
        d.ring(cx, cy, size * (0.45f + 0.6f * cycle), Draw.alpha(Theme.accentLight(), 0.22f * (1 - cycle) * (1 - cycle) * in));
        // sparks on a slightly flattened orbit, each with a short tail
        float rx = size * 0.62f;
        float ry = size * 0.58f;
        for (int s = 0; s < 3; s++) {
            double base = t * 0.9 + s * Math.PI * 2 / 3;
            for (int i = 7; i >= 0; i--) {
                double a = base - i * 0.07;
                float x = cx + (float) Math.cos(a) * rx;
                float y = cy + (float) Math.sin(a) * ry;
                float k = 1f - i / 8f;
                d.glow(x, y, 2.2f + 4.5f * k, Draw.alpha(s == 0 ? Theme.accentLight() : Theme.accent(), 0.45f * k * k * in));
            }
            d.circle(cx + (float) Math.cos(base) * rx, cy + (float) Math.sin(base) * ry, 1.3f, Draw.alpha(0xFFFFF1DC, 0.85f * in));
        }
    }

    /** A soft band of light that sweeps over a button every few seconds (`delay` shifts when). */
    public static void sheen(Ui ui, float x, float y, float w, float h, float r, float delay, float in) {
        if (!Hammer.animations()) return;
        float period = 5.5f;
        float sweep = 1.1f;
        float t = ((ui.time - delay) % period + period) % period;
        if (t > sweep) return;
        float k = t / sweep;
        float band = Math.max(18, h * 1.1f);
        float cx = x - band + (w + band * 2) * k;
        float a = (float) Math.sin(Math.PI * k) * 0.42f * in;
        Draw d = ui.d;
        d.clip(x + r * 0.5f, y, w - r, h);
        d.fade(cx - band, y, band, h, Draw.alpha(0xFFFFFFFF, a), true);
        d.fade(cx, y, band, h, Draw.alpha(0xFFFFFFFF, a), false);
        d.unclip();
    }
}
