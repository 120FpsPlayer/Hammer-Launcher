package pl.hammershop.client.core;

/**
 * „Kuźnia stylów” – lays a style over a picture the game has loaded. The picture keeps its shape: every shade of it finds
 * its place in the style's row of colours, from its darkest to its lightest, so edges, blade and highlights stay where the
 * game (or the player's resource pack) drew them. The alpha of every pixel is handed back as it came.
 *
 * <p>Animated colours are a function of the time alone, so all copies of a thing move together and a picture painted twice
 * for the same moment is the same.
 */
public final class Styles208Paint {
    /** How light the pixels of a picture that will be painted are (its guard's apart): worked out once from the full-size one, used for its smaller copies too. */
    public record Range(float dark, float light, float hiltDark, float hiltLight) {
    }

    private Styles208Paint() {
    }

    // ───────────── what a pixel is ─────────────

    private static final int STYLE = 0, HILT = 1, KEEP = 2;

    /**
     * On a thing held by a wooden handle: the brown wood stays, and at the lower end of a blade what is not wood is the
     * guard. u, v: the place in the picture, 0 … 1 from the upper left.
     */
    private static int role(Styles208Things.Thing thing, Styles208Things.Layout layout, int argb, float u, float v) {
        if (layout != Styles208Things.Layout.ITEM || !(thing.blade() || thing.group().equals("tools"))) return STYLE;
        float along = (u + 1 - v) / 2;
        if (along < 0.62f && wood(argb)) return KEEP;
        return thing.blade() && along < 0.37f ? HILT : STYLE;
    }

    /** The brown of a wooden handle (a stick): orange-brown, not light and not a gold's strong yellow. */
    private static boolean wood(int argb) {
        int r = argb >> 16 & 255, g = argb >> 8 & 255, b = argb & 255;
        if (r > 172 || r <= g || g <= b || r < 24) return false;
        float s = (r - b) / (float) r, h = (g - b) / (float) (r - b);
        return s > 0.42f && s < 0.9f && h > 0.5f && h < 0.86f;
    }

    private static boolean rock(int argb, int base) {
        return Math.abs((argb >> 16 & 255) - (base >> 16 & 255)) + Math.abs((argb >> 8 & 255) - (base >> 8 & 255)) + Math.abs((argb & 255) - (base & 255)) <= 18;
    }

    private static float luma(int argb) {
        return (0.299f * (argb >> 16 & 255) + 0.587f * (argb >> 8 & 255) + 0.114f * (argb & 255)) / 255f;
    }

    /** The lightest and darkest of what will be painted, a few stray pixels at each end left out. px: rows of w pixels, made of frames h high. */
    public static Range range(Styles208Things.Thing thing, Styles208Things.Layout layout, int[] px, int rowW, int w, int h, int[] base) {
        int[] blade = new int[257], hilt = new int[257]; // (the last number: how many)
        for (int i = 0; i < px.length; i++) {
            if ((px[i] >>> 24) < 16 || base != null && !rock(px[i], base[i % base.length])) continue;
            int role = role(thing, layout, px[i], (i % rowW % w + 0.5f) / w, (i / rowW % h + 0.5f) / h);
            if (role == KEEP) continue;
            int[] count = role == STYLE ? blade : hilt;
            count[Math.round(luma(px[i]) * 255)]++;
            count[256]++;
        }
        float[] a = ends(blade), b = ends(hilt);
        return new Range(a[0], a[1], b[0], b[1]);
    }

    private static float[] ends(int[] count) {
        if (count[256] == 0) return new float[] {0, 1};
        int skip = count[256] / 50, lo = 0, hi = 255;
        for (int left = skip; lo < 255 && (left -= count[lo]) >= 0; ) lo++;
        for (int left = skip; hi > lo && (left -= count[hi]) >= 0; ) hi--;
        // a picture of nearly one shade (snow, smooth stone) sits in the middle of the row instead of being pulled apart
        float dark = lo / 255f, light = hi / 255f, mid = (light + dark) / 2, half = Math.max(0.08f, (light - dark) / 2);
        return new float[] {mid - half, mid + half};
    }

    // ───────────── laying the colours ─────────────

    /**
     * The picture in this style at a moment. px: rowW pixels a row, made of frames of w × h (an animated picture); base:
     * the bare rock at the same size (an ore), or null; time: seconds.
     */
    public static int[] paint(Styles208Things.Thing thing, Styles208Things.Layout layout, Styles208.Spec spec, int[] px, int rowW, int w, int h, int[] base, Range range, float time) {
        Styles208.Style look = spec.look();
        Styles208.Shift shift = Styles208.Shift.of(spec);
        int[] ramp = shift.apply(look.ramp()), second = shift.apply(look.second());
        // (a guard keeps its own metal under an own colour: gold stays gold)
        int[] hilt = look.hilt();
        float t = spec.moving() ? time : 0, span = range.light() - range.dark(), lift = spec.glow() / 100f * 0.10f, shine = spec.shine() / 100f;
        // where the band of light is now: it crosses the thing and then waits a while
        float band = shine > 0 ? time * 0.55f % 1.9f - 0.35f : 0;
        boolean face = layout == Styles208Things.Layout.FACE;
        // blocks fill the screen: their colours stay in the calmer part of the row
        boolean dark = thing.id().equals("obsidian"); // stays the darkest block there is
        float from = dark ? 0.03f : face ? 0.10f : 0f, to = dark ? 0.56f : face ? 0.80f : 0.86f;
        float cells = face ? 5 : layout == Styles208Things.Layout.MODEL ? 9 : 4;
        int[] out = new int[px.length];
        for (int i = 0; i < px.length; i++) {
            int p = px[i];
            if ((p >>> 24) == 0) {
                out[i] = p;
                continue;
            }
            if (base != null && !rock(p, base[i % base.length])) {
                out[i] = p; // the ore itself: the game's own pixel
                continue;
            }
            int x = i % rowW % w, y = i / rowW % h;
            float u = (x + 0.5f) / w, v = (y + 0.5f) / h;
            int role = role(thing, layout, p, u, v);
            if (role == KEEP) {
                out[i] = p;
                continue;
            }
            float own = luma(p), l = Math.max(0, Math.min(1, (own - range.dark()) / span));
            int c;
            if (look == Styles208.GAME) c = (spec.color() < 0 ? p : ForgeColor.apply(p, spec.color())) & 0xFFFFFF;
            else if (role == HILT) c = at(hilt == null ? ramp : hilt, 0.12f + 0.88f * (own - range.hiltDark()) / (range.hiltLight() - range.hiltDark()));
            else c = pattern(look.pattern(), ramp, second, from + l * (to - from), l, u, v, cells, t, spec.moving(), face);
            if (lift > 0) c = mix(c, 0xFFFFFF, lift * (0.4f + 0.6f * l));
            if (shine > 0) {
                float d = ((u + 1 - v) / 2 - band) / 0.10f;
                if (d > -3 && d < 3) c = mix(c, 0xFFFFFF, shine * 0.75f * (float) Math.exp(-d * d) * (0.35f + 0.65f * l));
            }
            if (thing.mix() < 1 && look != Styles208.GAME) c = mix(p & 0xFFFFFF, c, thing.mix());
            if (thing.even()) c = even(c, own);
            out[i] = p & 0xFF000000 | c;
        }
        return out;
    }

    private static int pattern(Styles208.Pattern pattern, int[] ramp, int[] second, float k, float l, float u, float v, float cells, float t, boolean moving, boolean face) {
        // along: 0 at the lower left (where a thing is held) … 1 at the upper right; side: below 0 one half of a blade, above 0 the other
        float along = (u + 1 - v) / 2, side = u + v - 1;
        // a light that walks along a thing whose colours move
        float walk = moving ? 0.13f * (float) Math.sin((along * 1.6f - t * 0.55f) * TAU) : 0;
        switch (pattern) {
            case SPLIT -> {
                float s = face ? (float) Math.sin((u + v * 0.5f + t * 0.12f) * TAU) : moving ? side + 0.22f * (float) Math.sin((along * 1.3f - t * 0.5f) * TAU) : side;
                return mix(at(ramp, k + walk), at(second, k + walk), smooth(s, -0.05f, 0.05f));
            }
            case SWEEP -> {
                float s = face ? 0.5f + 0.5f * (float) Math.sin((u * 0.5f + v + t * 0.10f) * TAU) : 0.5f - 0.62f * (float) Math.cos(along * Math.PI + (moving ? Math.sin(t * 0.8f) * 0.9f : 0));
                return mix(at(ramp, k + walk * 0.6f), at(second, k + walk * 0.6f), Math.max(0, Math.min(1, s)));
            }
            case STRIPES -> {
                float s = (float) Math.sin(((face ? u + v : along * 2) * (face ? 2 : 3) - t * 0.45f) * TAU);
                return mix(at(ramp, k), at(second, k), smooth(s, -0.25f, 0.25f));
            }
            case EMBERS -> {
                float n = noise(u * cells + 7.3f, v * cells + t * 2.4f, 11) * 0.6f + noise(u * cells * 2.1f, v * cells * 2.1f + t * 3.9f, 12) * 0.4f;
                return at(ramp, k * 0.78f + (n - 0.42f) * 0.75f);
            }
            case STARS -> {
                int c = at(ramp, k * 0.82f + walk * 0.7f);
                // clouds of a second colour far away, and stars that come and go
                float n = noise(u * cells * 0.8f + t * 0.10f, v * cells * 0.8f, 21);
                c = mix(c, at(second, k), Math.max(0, n - 0.52f) * 1.3f);
                float star = hash((int) (u * 16), (int) (v * 16), 23);
                if (star > 0.90f) c = mix(c, 0xFFFFFF, (0.45f + 0.45f * (float) Math.sin(t * 3.1f + star * 700)) * (0.4f + 0.6f * l));
                return c;
            }
            case VEINS -> {
                float a = Math.abs(noise(u * cells + t * 0.07f, v * cells, 31) - 0.5f), glow = 1 - smooth(a, 0.02f, 0.10f);
                float beat = 0.8f + (moving ? 0.2f * (float) Math.sin(t * 2.2f + along * 5) : 0);
                return mix(at(ramp, k), at(second, 0.35f + 0.6f * k + 0.1f * glow), glow * beat);
            }
            case LIGHTNING -> {
                float x = side + 0.32f * (noise(along * 7 + (moving ? (int) (t * 5) * 3.7f : 0), 0.5f, 41) - 0.5f);
                if (face) x = u - 0.5f + 0.5f * (noise(v * 6 + (moving ? (int) (t * 3) * 3.7f : 0), 0.5f, 41) - 0.5f);
                float glow = 1 - smooth(Math.abs(x), 0.02f, 0.13f);
                if (moving) glow *= 0.35f + 0.65f * hash((int) (t * 5), 3, 42);
                return mix(at(ramp, k + walk * 0.5f), at(second, 0.3f + 0.7f * k), glow * 0.85f);
            }
            case CRYSTAL -> {
                // facets: every few pixels another cut, one of them bright at a time
                float cut = hash((int) Math.floor((u + v) * cells * 0.8f), (int) Math.floor((u - v) * cells * 0.8f + 40), 51);
                float glint = moving ? Math.max(0, (float) Math.sin(t * 1.6f + cut * TAU)) : cut > 0.7f ? 1 : 0;
                return at(ramp, k + (cut - 0.5f) * 0.16f + glint * 0.10f);
            }
            case WAVES -> {
                float s = (float) Math.sin((v * (face ? 2 : 2.6f) + 0.10f * Math.sin((u * 1.5f + t * 0.2f) * TAU) + t * 0.35f) * TAU);
                return at(ramp, k + 0.085f * s);
            }
            case BUBBLES -> {
                float best = 0;
                for (int b = 0; b < 7; b++) {
                    float bx = hash(b, 1, 61), up = hash(b, 2, 61) + t * (0.10f + 0.12f * hash(b, 3, 61)), by = 1 - (up - (float) Math.floor(up)), r = 0.05f + 0.09f * hash(b, 4, 61);
                    float dx = u - bx, dy = v - by, d = (float) Math.sqrt(dx * dx + dy * dy);
                    best = Math.max(best, d < r ? 0.45f + 0.55f * smooth(d, r * 0.45f, r) : 0);
                }
                return mix(at(ramp, k + walk * 0.4f), at(second, 0.25f + 0.7f * k), best * 0.8f);
            }
            case RAINBOW -> {
                int c = at(ramp, k);
                float[] hsv = Styles208.hsv(c);
                return Styles208.rgb((face ? (u + v) * 0.5f : along) * 1.05f + t * 0.16f + hsv[0], hsv[1], hsv[2]);
            }
            case PEARL -> {
                int c = at(ramp, k);
                float n = noise(u * cells * 0.7f, v * cells * 0.7f + t * 0.35f, 71);
                return mix(c, Styles208.rgb(0.78f + n * 0.75f, 0.35f, Math.max(0.4f, Styles208.hsv(c)[2])), 0.42f);
            }
            default -> {
                return at(ramp, k + walk);
            }
        }
    }

    /** The same colour as light as the pixel it replaces (rock with ores in it: nothing gets easier or harder to see). */
    private static int even(int c, float own) {
        for (int round = 0; round < 4; round++) {
            float is = luma(c);
            if (Math.abs(own - is) < 0.01f) break;
            int max = Math.max(1, Math.max(c >> 16 & 255, Math.max(c >> 8 & 255, c & 255)));
            // darker or lighter by the same share of every channel (the colour stays strong); only what is at its strongest goes paler
            float k = is <= 0.002f ? 255f / max : Math.min(own / is, 255f / max);
            c = Math.round((c >> 16 & 255) * k) << 16 | Math.round((c >> 8 & 255) * k) << 8 | Math.round((c & 255) * k);
            float now = luma(c);
            if (own - now > 0.01f) c = mix(c, 0xFFFFFF, (own - now) / Math.max(0.01f, 1 - now));
        }
        return c;
    }

    // ───────────── particles ─────────────

    /** The colour of one speck of this style (0 … 1: which one, by chance): from the lighter half of its rows; -1 = the game's own. */
    public static int speck(Styles208.Spec spec, float which) {
        Styles208.Style look = spec.look();
        Styles208.Shift shift = Styles208.Shift.of(spec);
        if (look.pattern() == Styles208.Pattern.RAINBOW) return Styles208.rgb(which, 0.62f, 1);
        if (look == Styles208.GAME) return spec.color() < 0 ? -1 : mix(spec.color(), which < 0.5f ? 0xFFFFFF : 0x000000, 0.25f * (which * 13 % 1));
        boolean other = look.second() != null && which * 97 % 1 < (look.pattern() == Styles208.Pattern.VEINS ? 0.75f : 0.5f);
        return shift.apply(at(other ? look.second() : look.ramp(), 0.45f + 0.5f * (which * 13 % 1)));
    }

    // ───────────── small helpers ─────────────

    private static final float TAU = (float) (Math.PI * 2);

    /** A colour of a row, 0 dark … 1 light, in between its six. */
    public static int at(int[] row, float t) {
        float f = Math.max(0, Math.min(1, t)) * (row.length - 1);
        int i = Math.min(row.length - 2, (int) f);
        return mix(row[i], row[i + 1], f - i);
    }

    static int mix(int a, int b, float t) {
        if (t <= 0) return a & 0xFFFFFF;
        if (t >= 1) return b & 0xFFFFFF;
        int r = Math.round((a >> 16 & 255) + ((b >> 16 & 255) - (a >> 16 & 255)) * t);
        int g = Math.round((a >> 8 & 255) + ((b >> 8 & 255) - (a >> 8 & 255)) * t);
        int l = Math.round((a & 255) + ((b & 255) - (a & 255)) * t);
        return r << 16 | g << 8 | l;
    }

    private static float smooth(float x, float a, float b) {
        float t = Math.max(0, Math.min(1, (x - a) / (b - a)));
        return t * t * (3 - 2 * t);
    }

    private static float hash(int x, int y, int seed) {
        int n = x * 374761393 + y * 668265263 + seed * 1274126177;
        n = (n ^ n >>> 13) * 1103515245;
        return ((n ^ n >>> 16) & 0xFFFFFF) / (float) 0x1000000;
    }

    /** Smooth noise 0 … 1 that repeats nowhere. */
    private static float noise(float x, float y, int seed) {
        int ix = (int) Math.floor(x), iy = (int) Math.floor(y);
        float fx = x - ix, fy = y - iy;
        fx = fx * fx * (3 - 2 * fx);
        fy = fy * fy * (3 - 2 * fy);
        float a = hash(ix, iy, seed), b = hash(ix + 1, iy, seed), c = hash(ix, iy + 1, seed), d = hash(ix + 1, iy + 1, seed);
        return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
    }
}
