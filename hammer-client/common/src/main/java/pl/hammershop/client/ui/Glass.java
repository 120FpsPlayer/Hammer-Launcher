package pl.hammershop.client.ui;

import pl.hammershop.client.Hammer;
import pl.hammershop.client.core.Config;
import pl.hammershop.client.module.Modules;

/**
 * „Styl szkła” – the one place that draws a glass plate: the blurred picture of what lies behind it (with a soft bend at
 * the rim, as thick glass has), a sheen that falls from the top left, a rim of light that is brightest on top, and a
 * shadow round it. Where the game cannot give the blurred picture ({@link pl.hammershop.client.api.Gfx#glass}: 1.8.9,
 * „Tryb turbo”, the launcher's presets for weak computers, or when anything about it failed) the plate is tinted instead –
 * the same rim, sheen and shadow over a warm dark film.
 *
 * What the player sets lives in the client's own settings ({@link Config#glass} …); the measures below are those of the
 * drawing the owner picked: a screen 768 units high, one unit there is {@link #css}.
 */
public final class Glass {
    public static final String LIGHT = "light";
    public static final String DARK = "dark";
    public static final String COLOR = "color";
    public static final String CLASSIC = "classic";
    public static final String[] STYLES = {LIGHT, DARK, COLOR, CLASSIC};
    /** How many strengths of blur there are (0 = none): one of the platform's blur chains each. */
    public static final int BLUR_STEPS = 10;
    /** The colours offered for the glass; the last place on the row is the player's own. */
    public static final int[] COLORS = {0xFFFFFF, 0xFF9F43, 0xFF6B9A, 0xB18CFF, 0x5CA8FF, 0x5EE08D};

    private Glass() {
    }

    // ───────────── what is set ─────────────

    /** The glass look is on (not „Klasyczny”). */
    public static boolean on() {
        Config c = Hammer.config();
        return c != null && !CLASSIC.equals(c.glassInUse());
    }

    /** The menus are drawn in glass. */
    static boolean menus() {
        return on();
    }

    /**
     * Something saves the computer's strength – „Tryb turbo”, „Słaby komp / laptop”, the graphics „Słaby komputer”: no blur
     * then, only tinted glass. („Maks. FPS” keeps it: one picture of 480 × 270 a frame is nothing a strong card would feel.)
     */
    public static boolean saving() {
        Config c = Hammer.config();
        if (c == null) return true;
        return c.turbo || "low".equals(c.graphics) || Modules.turbo != null && Modules.turbo.enabled();
    }

    /** The blur the platform should make now, 1 … {@link #BLUR_STEPS}; 0 = none is wanted. */
    public static int blurStep() {
        if (!on() || saving()) return 0;
        int blur = Hammer.config().glassBlur;
        return blur <= 0 ? 0 : Math.max(1, Math.min(BLUR_STEPS, Math.round(blur * BLUR_STEPS / 100f)));
    }

    /** A corner in the roundness the player set (`r` is meant for the default, 80 %). */
    public static float round(float r) {
        return on() ? r * Hammer.config().glassRound / 80f : r;
    }

    // ───────────── the plates ─────────────

    private static final Mesh M = new Mesh();
    private static final Mesh.Outline A = new Mesh.Outline();
    private static final Mesh.Outline B = new Mesh.Outline();
    private static final Mesh.Outline C = new Mesh.Outline();
    private static final Mesh.Outline D = new Mesh.Outline();
    private static final int[] OUT = new int[Mesh.POINTS];
    private static final int[] IN = new int[Mesh.POINTS];

    /** One pixel of the drawing (768 high) in units of the current space, never less than one real pixel. */
    static float css(Draw d) {
        float real = (float) (d.g.height() * d.g.guiScale());
        return Math.max(1f, real / 768f) * d.pixel();
    }

    /** What one kind of glass looks like at the settings of this moment. */
    private static final class Look {
        /** The blurred picture is multiplied by this (0xRRGGBB). */
        int light;
        /** The film over it at the top left, at 40 % and at the bottom right. */
        int film0, film1, film2;
        /** The colour under the film when there is no blurred picture (its alpha for a plate and for a window). */
        int tint;
        int rim;
        float rimAlpha;
        /** Extra solid haze when the player wants less see-through glass. */
        int haze;
    }

    private static final Look LOOK = new Look();

    private static int argb(float a, int rgb) {
        return (Math.max(0, Math.min(255, Math.round(a * 255f))) << 24) | (rgb & 0xFFFFFF);
    }

    private static int rgbMix(int a, int b, float t) {
        return Draw.mix(a | 0xFF000000, b | 0xFF000000, t) & 0xFFFFFF;
    }

    /** `tint` – a colour of its own for this plate (0xRRGGBB), or -1; `window` – a large panel one reads in. */
    private static Look look(int tint, boolean window) {
        Config c = Hammer.config();
        Look l = LOOK;
        String style = c.glassInUse();
        int own = c.glassColor & 0xFFFFFF;
        boolean colored = own != 0xFFFFFF;
        float clear = c.glassClear / 100f;
        // 55 % is the drawing; to the left the film gets thicker, to the right it nearly goes
        float film = clear < 0.55f ? 1f + (0.55f - clear) / 0.55f * 0.55f : 1f - (clear - 0.55f) / 0.45f * 0.6f;
        float haze = clear < 0.55f ? (0.55f - clear) / 0.55f * 0.62f : 0f;
        l.rim = 0xFFFFFF;
        l.rimAlpha = c.glassShine / 62f;
        float thin = (window ? 0.98f : 0.88f) - clear * (window ? 0.18f : 0.50f); // without the blur the tint alone carries the words
        switch (style) {
            case DARK -> {
                l.light = window ? 0x7C7484 : 0x857D8D;
                int base = colored ? rgbMix(0x140D1A, own, 0.22f) : 0x140D1A;
                l.film0 = argb(0.42f * film, rgbMix(base, 0xFFFFFF, 0.14f));
                l.film1 = argb(0.46f * film, base);
                l.film2 = argb(0.56f * film, rgbMix(base, 0x000000, 0.4f));
                l.tint = argb(Math.min(0.97f, thin + 0.14f), rgbMix(base, 0x000000, 0.1f));
                l.haze = argb(haze, base);
                l.rim = colored ? rgbMix(0xFFFFFF, own, 0.35f) : 0xFFF4E8;
                l.rimAlpha *= 0.62f;
            }
            case COLOR -> {
                int col = colored ? own : Theme.accent() & 0xFFFFFF;
                l.light = rgbMix(0xC4BCC4, col, 0.18f);
                l.film0 = argb(0.60f * film, window ? rgbMix(col, 0x24121A, 0.22f) : rgbMix(col, 0xFFFFFF, 0.18f));
                l.film1 = argb(0.46f * film, rgbMix(col, 0x24121A, window ? 0.42f : 0.16f));
                l.film2 = argb(0.52f * film, rgbMix(col, 0x1A0A14, 0.45f));
                l.tint = argb(thin, rgbMix(col, 0x24121A, 0.76f));
                l.haze = argb(haze, rgbMix(col, 0x24121A, 0.35f));
                l.rim = rgbMix(0xFFFFFF, col, 0.18f);
            }
            default -> {
                l.light = colored ? rgbMix(0xDBD6DC, own, 0.16f) : 0xDBD6DC;
                int white = colored ? rgbMix(0xFFFFFF, own, 0.42f) : 0xFFFFFF;
                l.film0 = argb(0.22f * film, white);
                l.film1 = argb(0.075f * film, white);
                l.film2 = argb(0.20f * film, colored ? rgbMix(0x1E1028, own, 0.25f) : 0x1E1028);
                l.tint = argb(thin, colored ? rgbMix(0x3E3040, own, 0.22f) : 0x3E3040);
                l.haze = argb(haze, colored ? rgbMix(0x5C4C60, own, 0.3f) : 0x5C4C60);
                l.rim = colored ? rgbMix(0xFFFFFF, own, 0.25f) : 0xFFFFFF;
            }
        }
        if (tint >= 0) {
            // a module with a background colour of its own: that colour in the glass
            l.film0 = argb(0.50f, rgbMix(tint, 0xFFFFFF, 0.22f));
            l.film1 = argb(0.40f, tint);
            l.film2 = argb(0.48f, rgbMix(tint, 0x000000, 0.35f));
            l.tint = argb(Math.max(0.45f, l.tint >>> 24) / 255f, tint);
        }
        return l;
    }

    /** `over` laid on `under` (both see-through). */
    private static int over(int over, int under) {
        float ao = (over >>> 24) / 255f, au = (under >>> 24) / 255f;
        float a = ao + au * (1 - ao);
        if (a <= 0.001f) return 0;
        int out = Math.round(a * 255f) << 24;
        for (int shift = 16; shift >= 0; shift -= 8) {
            float co = (over >>> shift) & 0xFF, cu = (under >>> shift) & 0xFF;
            out |= Math.max(0, Math.min(255, Math.round((co * ao + cu * au * (1 - ao)) / a))) << shift;
        }
        return out;
    }

    /** A small plate of the HUD. `alpha` fades all of it; `tint` is its own background colour (0xRRGGBB) or -1. */
    public static void plate(Draw d, float x, float y, float w, float h, float r, float alpha, int tint) {
        glass(d, x, y, w, h, round(r), alpha, tint, false, 26f, 0.40f);
    }

    /** A round pane (the wheels), whatever roundness the player set. */
    public static void disc(Draw d, float cx, float cy, float r, float alpha) {
        glass(d, cx - r, cy - r, 2 * r, 2 * r, r, alpha, -1, true, 44f, 0.44f);
    }

    /** A window: the module panel, a menu, a dropdown. */
    public static void panel(Draw d, float x, float y, float w, float h, float r, float alpha) {
        glass(d, x, y, w, h, round(r), alpha, -1, true, 44f, 0.44f);
    }

    /** A dropdown over a window: glass as well, but thicker – the words of the window must not shine through it. */
    public static void popup(Draw d, float x, float y, float w, float h, float r) {
        panel(d, x, y, w, h, r, 1f);
        boolean picture = blurStep() > 0 && d.g.glass() != null;
        d.rrect(x, y, w, h, Math.min(round(r), Math.min(w, h) / 2f), picture ? 0x4D170E1B : 0xB8170E1B);
    }

    /** A pane of glass that stands on a window: a second, lighter layer without a picture of its own. */
    public static void pane(Draw d, float x, float y, float w, float h, float r, float alpha) {
        film(d, x, y, w, h, round(r), argb(0.17f * alpha, 0xFFFFFF), argb(0.05f * alpha, 0xFFFFFF), argb(0.15f * alpha, 0x1E1028), 0xFFFFFF, 0.36f * alpha, 0.62f * alpha);
    }

    /**
     * A tile on a window: glass film and rim; `hover` 0–1 lights it up, `on` 0–1 fills it with the accent colour (a module
     * that is on, the tab that is open).
     */
    public static void tile(Draw d, float x, float y, float w, float h, float r, float hover, float on) {
        tile(d, x, y, w, h, r, hover, on, 1f);
    }

    public static void tile(Draw d, float x, float y, float w, float h, float r, float hover, float on, float alpha) {
        int light = Theme.accentLight() & 0xFFFFFF, main = Theme.accent() & 0xFFFFFF, dark = Theme.accentDark() & 0xFFFFFF;
        int c0 = Draw.mix(argb((0.15f + 0.10f * hover) * alpha, 0xFFFFFF), argb((0.62f + 0.08f * hover) * alpha, light), on);
        int c1 = Draw.mix(argb((0.06f + 0.07f * hover) * alpha, 0xFFFFFF), argb((0.44f + 0.06f * hover) * alpha, main), on);
        int c2 = Draw.mix(argb((0.13f - 0.05f * hover) * alpha, 0x1E1028), argb((0.34f + 0.06f * hover) * alpha, dark), on);
        int rim = Draw.mix(0xFFFFFFFF, 0xFF000000 | rgbMix(light, 0xFFFFFF, 0.45f), on) & 0xFFFFFF;
        film(d, x, y, w, h, round(r), c0, c1, c2, rim, (0.30f + 0.16f * hover + 0.42f * on) * alpha, (0.48f + 0.16f * hover + 0.36f * on) * alpha);
    }

    /** A dark hollow in the glass: a text field, a slider's groove, the well behind a list. `focus` 0–1 lights its rim in the accent. */
    public static void hollow(Draw d, float x, float y, float w, float h, float r, float focus) {
        int rim = Draw.mix(0xFFFFFFFF, Theme.accentLight() | 0xFF000000, focus) & 0xFFFFFF;
        film(d, x, y, w, h, round(r), argb(0.32f, 0x120A16), argb(0.26f, 0x120A16), argb(0.18f, 0x120A16), rim, 0.22f + 0.62f * focus, 0.12f + 0.72f * focus);
    }

    /** The one bright button of a screen: three colours from top to bottom, a light upper edge and a glow under it. */
    public static void bright(Draw d, float x, float y, float w, float h, float r, float hover, int light, int main, int dark, boolean enabled) {
        r = round(r);
        if (enabled) d.shadow(x, y + 2 * css(d), w, h, (9 + 7 * hover) * css(d), Draw.alpha(main | 0xFF000000, 0.36f + 0.22f * hover));
        int top = Draw.mix(light, 0xFFFFFFFF, 0.24f + 0.22f * hover), low = Draw.mix(dark, main, 0.55f * hover);
        final float y0 = y, height = h;
        float a = enabled ? 1f : 0.42f;
        d.shape(x, y, w, h, Math.min(r, Math.min(w, h) / 2f), (px, py) -> {
            float t = (py - y0) / height;
            return Draw.alpha(t < 0.45f ? Draw.mix(top, main, t / 0.45f) : Draw.mix(main, low, (t - 0.45f) / 0.55f), a);
        }, 0, 0, 0);
        film(d, x, y, w, h, r, 0, 0, 0, 0xFFFFFF, 0.24f * a, (0.82f + 0.12f * hover) * a);
    }

    // ───────────── how it is made ─────────────

    /** The film's colour at a point: a light that comes from the top left at 155°. */
    private static int film(float x, float y, float x0, float y0, float w, float h, int c0, int c1, int c2) {
        float length = w * 0.4226f + h * 0.9063f;
        float t = ((x - x0) * 0.4226f + (y - y0) * 0.9063f) / Math.max(0.001f, length);
        return t < 0.4f ? Draw.mix(c0, c1, t / 0.4f) : Draw.mix(c1, c2, (t - 0.4f) / 0.6f);
    }

    /** How bright the rim is where it looks this way: brightest on top, a little on the left, soft at the bottom. */
    private static float rimAt(float nx, float ny, float base, float top) {
        float up = Math.max(0f, -ny), left = Math.max(0f, -nx);
        return Math.min(1f, base + (top - base) * up * up + base * 0.28f * left * (1 - up) - base * 0.22f * Math.max(0f, ny));
    }

    private static void glass(Draw d, float x, float y, float w, float h, float r, float alpha, int tint, boolean window, float shadow, float dark) {
        if (w <= 0 || h <= 0 || alpha <= 0.004f) return;
        alpha = Math.min(1f, alpha);
        Look l = look(tint, window);
        float px = d.pixel(), half = px / 2f, css = css(d);
        float x0 = d.snapX(x), y0 = d.snapY(y);
        w = Math.max(px, d.snapX(x + w) - x0);
        h = Math.max(px, d.snapY(y + h) - y0);
        r = Math.min(r, Math.min(w, h) / 2f);
        int steps = Mesh.steps(r * d.unit());
        Mesh m = M;
        d.g.plate(x0, y0, x0 + w, y0 + h);

        // the shadow lies round the plate only – never under it, or see-through glass would turn grey
        float strength = Hammer.config().glassShadow / 40f * dark * alpha;
        if (strength > 0.01f) {
            float size = Math.min(shadow * css, Math.min(w, h) * 1.4f + 6 * css);
            Baked.key(1);
            Baked.with(x0, y0, w, h);
            Baked.with(r, size, strength, steps);
            if (!Baked.draw(d, null)) {
                m.clear();
                shadow(m, x0, y0, w, h, r, size, strength, Math.max(3, steps * 2 / 3)); // (it is soft: fewer corners do)
                Baked.draw(d, m, null);
            }
        }

        d.g.layer(Sketch.GLASS);
        String picture = blurStep() > 0 ? d.g.glass() : null;
        if (picture != null) body(d, m, picture, x0, y0, w, h, r, l.light, alpha, css, steps);

        int under = picture != null ? l.haze : l.tint;
        int c0 = over(l.film0, under), c1 = over(l.film1, under), c2 = over(l.film2, under);
        d.g.layer(Sketch.FILM);
        film(d, x0, y0, w, h, r, Draw.alpha(c0, alpha), Draw.alpha(c1, alpha), Draw.alpha(c2, alpha), l.rim, 0.36f * l.rimAlpha * alpha, 0.78f * l.rimAlpha * alpha);
        d.g.layer(Sketch.CONTENT);
    }

    /** The blurred picture in the plate; near the rim it is bent outwards, as light in the edge of thick glass. */
    private static void body(Draw d, Mesh m, String picture, float x, float y, float w, float h, float r, int light, float alpha, float css, int steps) {
        float half = d.pixel() / 2f;
        float deep = Math.min(9 * css, Math.min(w, h) * 0.32f);
        float bend = Math.min(12 * css, Math.min(w, h) * 0.45f);
        int full = argb(alpha, light), none = light & 0xFFFFFF;
        boolean flipped = d.g.glassFlipped();
        Baked.key(flipped ? 2 : 3);
        Baked.with(x, y, w, h);
        Baked.with(r, half, deep, bend);
        Baked.with(d.shareX(0), d.shareX(1), d.shareY(0), d.shareY(1)); // (where on the screen it is: that part of the picture shows)
        Baked.with(full);
        if (Baked.draw(d, picture)) return;
        Mesh.outline(A, x, y, w, h, r, half, steps);
        Mesh.outline(B, x, y, w, h, r, -half, steps);
        Mesh.outline(C, x, y, w, h, r, -deep * 0.45f, steps);
        Mesh.outline(D, x, y, w, h, r, -deep, steps);
        m.clear();
        for (int i = 0; i < A.n; i++) {
            int j = i + 1 == A.n ? 0 : i + 1;
            at(d, m, A, i, bend, none, flipped);
            at(d, m, A, j, bend, none, flipped);
            at(d, m, B, j, bend, full, flipped);
            at(d, m, B, i, bend, full, flipped);
            at(d, m, B, i, bend, full, flipped);
            at(d, m, B, j, bend, full, flipped);
            at(d, m, C, j, bend * 0.3f, full, flipped);
            at(d, m, C, i, bend * 0.3f, full, flipped);
            at(d, m, C, i, bend * 0.3f, full, flipped);
            at(d, m, C, j, bend * 0.3f, full, flipped);
            at(d, m, D, j, 0, full, flipped);
            at(d, m, D, i, 0, full, flipped);
        }
        float cx = x + w / 2f, cy = y + h / 2f;
        for (int i = 0; i < D.n; i += 2) {
            uv(d, m, cx, cy, full, flipped);
            at(d, m, D, i, 0, full, flipped);
            at(d, m, D, (i + 1) % D.n, 0, full, flipped);
            at(d, m, D, (i + 2) % D.n, 0, full, flipped);
        }
        Baked.draw(d, m, picture);
    }

    private static void at(Draw d, Mesh m, Mesh.Outline o, int i, float bend, int color, boolean flipped) {
        float u = d.shareX(o.x[i] + o.nx[i] * bend), v = d.shareY(o.y[i] + o.ny[i] * bend);
        m.corner(o.x[i], o.y[i], clamp(u), clamp(flipped ? 1f - v : v), color);
    }

    private static void uv(Draw d, Mesh m, float x, float y, int color, boolean flipped) {
        float v = d.shareY(y);
        m.corner(x, y, clamp(d.shareX(x)), clamp(flipped ? 1f - v : v), color);
    }

    private static float clamp(float v) {
        return Math.max(0f, Math.min(1f, v));
    }

    private static final float[] FAR = {0f, 0.22f, 0.5f, 1f};
    private static final float[] DARKNESS = {0.52f, 0.30f, 0.10f, 0f};

    /** A soft shadow round a rounded rectangle, a little lower than it. */
    private static void shadow(Mesh m, float x, float y, float w, float h, float r, float size, float strength, int steps) {
        float[] far = FAR, dark = DARKNESS;
        float drop = size * 0.36f;
        Mesh.Outline in = A, out = B;
        Mesh.outline(in, x, y, w, h, r, 0, steps);
        for (int s = 1; s < far.length; s++) {
            Mesh.outline(out, x, y + drop * far[s], w, h, r, size * far[s], steps);
            m.strip(out, in, argb(strength * dark[s], 0x14081E), argb(strength * dark[s - 1], 0x14081E));
            Mesh.Outline t = in;
            in = out;
            out = t;
        }
    }

    /** The film of light and the rim: colours at the top left, at 40 % and at the bottom right; the rim's strength round and on top. */
    private static void film(Draw d, float x, float y, float w, float h, float r, int c0, int c1, int c2, int rim, float base, float top) {
        if (w <= 0 || h <= 0) return;
        float px = d.pixel(), half = px / 2f, css = css(d);
        float x0 = d.snapX(x), y0 = d.snapY(y);
        w = Math.max(px, d.snapX(x + w) - x0);
        h = Math.max(px, d.snapY(y + h) - y0);
        r = Math.max(0, Math.min(r, Math.min(w, h) / 2f));
        int steps = Mesh.steps(r * d.unit());
        float line = Math.max(px, css * 1.05f);
        Baked.key(4);
        Baked.with(x0, y0, w, h);
        Baked.with(r, px, css, base);
        Baked.with(top);
        Baked.with(c0);
        Baked.with(c1);
        Baked.with(c2);
        Baked.with(rim);
        if (Baked.draw(d, null)) return;
        Mesh m = M;
        m.clear();
        // the rim: a real pixel of soft edge, the line itself, then a glow that sinks into the glass
        Mesh.outline(A, x0, y0, w, h, r, half, steps);
        Mesh.outline(B, x0, y0, w, h, r, -half, steps);
        Mesh.outline(C, x0, y0, w, h, r, -Math.max(half * 1.5f, line - half), steps);
        Mesh.outline(D, x0, y0, w, h, r, -(line + half), steps);
        int n = A.n;
        int[] lit = OUT, inside = IN;
        for (int i = 0; i < n; i++) {
            int under = film(B.x[i], B.y[i], x0, y0, w, h, c0, c1, c2);
            lit[i] = over(argb(rimAt(B.nx[i], B.ny[i], base, top), rim), under);
        }
        for (int i = 0; i < n; i++) {
            int j = i + 1 == n ? 0 : i + 1;
            m.corner(A.x[i], A.y[i], lit[i] & 0xFFFFFF);
            m.corner(A.x[j], A.y[j], lit[j] & 0xFFFFFF);
            m.corner(B.x[j], B.y[j], lit[j]);
            m.corner(B.x[i], B.y[i], lit[i]);
        }
        m.strip(B, C, lit, lit);
        float glow = Math.min(8 * css, Math.min(w, h) * 0.3f);
        for (int i = 0; i < n; i++) {
            float up = Math.max(0f, -D.ny[i]);
            inside[i] = over(argb(top * (0.05f + 0.19f * up), rim), film(D.x[i], D.y[i], x0, y0, w, h, c0, c1, c2));
        }
        m.strip(C, D, lit, inside);
        Mesh.outline(A, x0, y0, w, h, r, -(line + half + glow), steps);
        for (int i = 0; i < n; i++) lit[i] = film(A.x[i], A.y[i], x0, y0, w, h, c0, c1, c2);
        m.strip(D, A, inside, lit);
        float cx = x0 + w / 2f, cy = y0 + h / 2f;
        int middle = film(cx, cy, x0, y0, w, h, c0, c1, c2);
        for (int i = 0; i < n; i += 2) {
            int b = (i + 1) % n, c = (i + 2) % n;
            m.corner(cx, cy, middle);
            m.corner(A.x[i], A.y[i], lit[i]);
            m.corner(A.x[b], A.y[b], lit[b]);
            m.corner(A.x[c], A.y[c], lit[c]);
        }
        Baked.draw(d, m, null);
    }
}
