package pl.hammershop.client.core;

import java.util.Random;

/**
 * The skies of the "Niebo" module: our own looks drawn instead of the game's sky – a galaxy, an aurora, hellfire, a
 * sunset, a black hole … Everything is plain coloured geometry: a dome around the camera (vertex colours) plus stars,
 * suns, moons, planets, rings and ribbons on top. The game version only draws the quads this class writes into a
 * {@link Frame} (directions on a unit sphere, scaled to a distance behind the terrain) and asks {@link #fog} for the
 * colour the horizon and the distant terrain should fade to.
 *
 * <p>Directions: x east, y up, z south (the game's own). Azimuth 0 = north, 90 = east, 180 = south, 270 = west.
 *
 * <p>How a sky is put together: the dome carries only its gradient and wide soft lights (so most domes are drawn
 * coarse), every detail is geometry over it. There are no textures – softness comes from vertex colours fading to
 * nothing (glows in rings, clouds of soft puffs), and anything that touches the horizon fades out toward it, so the
 * fog still matches. Shapes that never change (a moon's craters, a planet's bands, a galaxy's arms) are worked out
 * once and kept as a {@link Sprite} or a set of {@link Puffs}; what moves is a function of the steady clock only –
 * slow, looping, nothing random per frame – so a frame is built without allocating anything. Written on the game's
 * render thread only (the drawing helpers share their scratch fields).
 */
public final class Skies {
    /** Option ids, in the order of the picker. Every one is for everybody (the owner, 30 December: „za darmo masz wszystkie”; until then all but six needed Hammer+). */
    public static final String[] IDS = {
            "sky_blue", "sky_sunset", "sky_starry", "sky_galaxy", "sky_aurora", "sky_hellfire",
            "sky_space", "sky_blackhole", "sky_eclipse", "sky_retro", "sky_nebula", "sky_bloodmoon",
            "sky_golden", "sky_dawn", "sky_pastel", "sky_icy", "sky_storm", "sky_toxic",
            "sky_ocean", "sky_alien", "sky_rainbow", "sky_cherry", "sky_amethyst", "sky_neon",
            "sky_ringworld", "sky_moonrise", "sky_comet", "sky_violet",
    };

    /** Dome: azimuth segments and the elevations (degrees) of its rings – denser near the horizon. */
    static final int SEGMENTS = 72;
    static final float[] RINGS = {-90, -40, -16, -8, -4, -1, 1, 3, 5, 7.5f, 10, 13, 16.5f, 20, 24.5f, 29, 35, 42, 50, 59, 68, 78, 90};
    /** The ring at 1° – the horizon the fog fades to – and the lowest ring with a colour of its own (-1°). */
    static final int HORIZON_RING = 6, LOW_RING = 5;
    /**
     * Everything is written back to front and the game draws it in that order (the preview pictures too). Newer games
     * sort translucent quads by the distance of the middle of their vertices 0 and 2 before drawing them, so every
     * quad is scaled (towards or away from the eye: it looks the same) until that middle lies a little nearer than the
     * one before ({@link #QUAD_STEP}), and everything after the dome a bit nearer still ({@link #AFTER_DOME}).
     */
    static final float AFTER_DOME = 0.985f, QUAD_STEP = 1e-6f;
    /**
     * A sky writes at most {@link #BUDGETS}[quality] vertices (four a quad) whatever the time, the weather and the
     * player's settings – {@link #SKY_BUDGET} at „Ultra” – and "Efekty na niebie" at most {@link #EFFECTS_BUDGET} more:
     * a {@link Frame} holds both from the start and never has to grow while the game runs. The default settings fit
     * their budget without anything being left out ({@link Frame#dropped}); a layer turned far up is cut at the budget.
     */
    static final int[] BUDGETS = {12288, 19456, 24576, 36864};
    static final int SKY_BUDGET = 36864, EFFECTS_BUDGET = 8192;

    private Skies() {
    }

    public static int index(String id) {
        for (int i = 0; i < IDS.length; i++) if (IDS[i].equals(id)) return i;
        return -1;
    }

    /** What one frame of a sky is made of: quads, four vertices each. */
    public static final class Frame {
        /** x, y, z of every vertex: a direction (≈ unit length) – the game multiplies it by the dome's distance. */
        public float[] xyz = new float[3 * (SKY_BUDGET + EFFECTS_BUDGET)];
        public int[] argb = new int[SKY_BUDGET + EFFECTS_BUDGET];
        public int vertices;
        /** Vertices are written up to here only (a multiple of four – whole quads); what is left out is counted. */
        int cap = Integer.MAX_VALUE;
        public int dropped;
        /** Quads in plain coordinates (blocks around the camera): not scaled for the sort order of the sky. */
        boolean raw;
        /** The first vertex after the dome (everything before it is the dome). */
        int domeEnd = Integer.MAX_VALUE;
        /** The horizon ring of this frame (RGB per segment), for {@link #fog}. */
        final int[] horizon = new int[SEGMENTS + 1];
        boolean hasHorizon;
        /** Which dome the horizon was taken from, and how far that dome is turned round (degrees). */
        long horizonKey;
        float horizonTurn;
        /** The glow along the horizon of this frame: its colour and strength – the fog takes some of it. */
        int glowRgb;
        float glowK;

        void begin() {
            vertices = 0;
            dropped = 0;
            raw = false;
            glowK = 0;
            domeEnd = Integer.MAX_VALUE;
        }

        void ensure(int more) {
            // what goes past the cap is left out anyway: no need to grow for it
            int need = (int) Math.min((long) vertices + more, cap);
            if (need <= argb.length) return;
            int n = Math.max(argb.length * 2, need);
            argb = java.util.Arrays.copyOf(argb, n);
            xyz = java.util.Arrays.copyOf(xyz, n * 3);
        }

        void vertex(double x, double y, double z, int c) {
            if (vertices >= cap) {
                dropped++;
                return;
            }
            int i = vertices % 4 * 3;
            quad[i] = x;
            quad[i + 1] = y;
            quad[i + 2] = z;
            argb[vertices++] = c;
            if (vertices % 4 == 0) place();
        }

        private final double[] quad = new double[12];

        /** Writes the finished quad, scaled so the game's sort key (the middle of vertices 0 and 2) keeps our order. */
        private void place() {
            int first = vertices - 4;
            if (raw) {
                for (int j = 0; j < 12; j++) xyz[first * 3 + j] = (float) quad[j];
                return;
            }
            double want = first < domeEnd ? 1.0 - (first >> 2) * QUAD_STEP : AFTER_DOME - ((first - domeEnd) >> 2) * QUAD_STEP;
            double mx = (quad[0] + quad[6]) / 2, my = (quad[1] + quad[7]) / 2, mz = (quad[2] + quad[8]) / 2;
            double mid = Math.sqrt(mx * mx + my * my + mz * mz);
            double k = mid > 1e-6 ? want / mid : want;
            for (int j = 0; j < 12; j++) xyz[first * 3 + j] = (float) (quad[j] * k);
        }
    }

    /** What changes from frame to frame: time, where the sun is, rain. */
    static final class Ctx {
        double t;
        /** The sun's direction (follows the time of day). */
        double sx, sy, sz;
        /** The angle the night sky has turned by (radians, around the north–south axis like the sun). */
        double turn;
        /** 0 at night … 1 by day (like the game's own sky darkening). */
        float day;
        float rain;
        /** Day skies get dark at night and show stars (the module's switch). */
        boolean darkenAtNight;
    }

    // ───────────── public entry points ─────────────

    private static final Ctx CTX = new Ctx();
    private static final DomeCache CACHE = new DomeCache();

    /**
     * Writes one frame of the sky `id` into `out`. seconds: a steady clock (animations); timeOfDay: the game's own
     * 0 … 1 (0 = noon, 0.5 = midnight); rain 0 … 1. Returns false for an unknown sky.
     */
    public static boolean frame(String id, double seconds, float timeOfDay, float rain, boolean darkenAtNight, Frame out) {
        return frame(id, seconds, timeOfDay, rain, darkenAtNight, DEFAULT_LOOK, out);
    }

    /**
     * The same as the player wants it ({@link Look}: palette, light, layers, the object on the sky, quality). At most
     * {@link #BUDGETS}[look.quality] vertices are written.
     */
    public static boolean frame(String id, double seconds, float timeOfDay, float rain, boolean darkenAtNight, Look look, Frame out) {
        int sky = index(id);
        if (sky < 0) return false;
        Ctx c = ctx(seconds, timeOfDay, rain, darkenAtNight);
        use(look == null ? DEFAULT_LOOK : look);
        out.begin();
        out.cap = BUDGETS[quality];
        try {
            CACHE.dome(sky, c, out);
            horizonGlow(sky, c, out);
            deepSky(sky, c, out);
            heroFrom = heroTo = 0;
            extras(sky, c, out);
            comets(sky, c, out);
            toneFrame(out, out.domeEnd);
        } finally {
            out.cap = Integer.MAX_VALUE;
            shifting = scaling = false;
            use(DEFAULT_LOOK);
        }
        return true;
    }

    private static Ctx ctx(double seconds, float timeOfDay, float rain, boolean darkenAtNight) {
        Ctx c = CTX;
        c.t = seconds;
        double a = timeOfDay * Math.PI * 2;
        c.sx = -Math.sin(a);
        c.sy = Math.cos(a);
        c.sz = 0;
        c.turn = a;
        c.day = clamp((float) Math.cos(a) * 2f + 0.5f, 0f, 1f);
        c.rain = clamp(rain, 0f, 1f);
        c.darkenAtNight = darkenAtNight;
        return c;
    }

    /** How many meteors „Efekty na niebie” shows: off, now and then, often, a shower. */
    private static final double[] METEOR_PERIOD = {0, 14, 6, 2.2};
    private static final int[] METEOR_LANES = {0, 1, 1, 3};

    /**
     * „Efekty na niebie” of one frame, written after what `out` holds (fresh: start an empty frame – over the game's
     * own sky): shooting stars at night (meteors: 0 off … 3 a shower), a rainbow opposite the sun (rainbow 0 … 1, by
     * day) and an aurora (aurora 0 … 1, at night). Returns false when nothing was written.
     */
    public static boolean effects(Frame out, boolean fresh, double seconds, float timeOfDay, float rain, int meteors, float rainbow, float aurora) {
        Ctx c = ctx(seconds, timeOfDay, rain, true);
        if (fresh) out.begin();
        int before = out.vertices;
        float night = (1f - c.day) * (1f - c.rain);
        if (aurora > 0.01f && night > 0.02f) aurora(out, c, aurora * night * 0.85f, 3, 0);
        int m = Math.max(0, Math.min(METEOR_PERIOD.length - 1, meteors));
        if (m > 0 && night > 0.2f) {
            for (int lane = 0; lane < METEOR_LANES[m]; lane++) meteor(out, c, METEOR_PERIOD[m], 9101 + lane * 37, lane * 0.73, night, 0);
            // a shower has its fireballs too: slower, bigger, with a long tail
            if (m == 3) meteor(out, c, 9.5, 9301, 0.4, night, 2);
        }
        if (rainbow > 0.01f && c.day > 0.05f) {
            // opposite the sun, low enough that the arc stands well above the horizon whatever the hour
            double az = c.sx > 0 ? 270 : 90;
            double sunEl = Math.toDegrees(Math.asin(clamp((float) c.sy, -1f, 1f)));
            rainbow(out, c, 1.2f * rainbow * c.day * (1f - c.rain * 0.5f), az, -Math.max(4, Math.min(14, sunEl)), 0.25f);
        }
        return out.vertices > before;
    }

    // ───────────── the player's look: palette, light, layers, the object on the sky, quality ─────────────

    /**
     * The object on the sky („Obiekt na niebie”): the sky's own (its sun, moon, planet … – or the one a new sky is
     * built around), none, or one of the big ones put on any sky.
     */
    public static final int HERO_OWN = 0, HERO_NONE = 1, HERO_PLANET = 2, HERO_MOON = 3, HERO_BLACKHOLE = 4, HERO_GIANT = 5, HERO_WORLD = 6, HERO_GALAXY = 7, HERO_COMET = 8;
    public static final String[] HEROES = {"hero_own", "hero_none", "hero_planet", "hero_moon", "hero_blackhole", "hero_giant", "hero_world", "hero_galaxy", "hero_comet"};

    /** Palettes: the sky's own colours, ready ones (dark, main, light) and the player's own two colours. */
    public static final String[] PALETTES = {"pal_own", "pal_violet", "pal_pink", "pal_ocean", "pal_emerald", "pal_gold", "pal_fire", "pal_ice", "pal_sunset", "pal_mono", "pal_custom"};
    public static final int PAL_CUSTOM = PALETTES.length - 1;
    private static final int[][] PALETTE_RGB = {null, {0x0E0620, 0x8A44F0, 0xF4E2FF}, {0x1C0614, 0xF0489E, 0xFFE4F2}, {0x020E1E, 0x1C86E0, 0xDCF6FF},
            {0x02140E, 0x18C488, 0xE2FFF2}, {0x1A0B02, 0xF0A02C, 0xFFF4DA}, {0x1C0302, 0xF0461A, 0xFFE8B4}, {0x07111C, 0x86BEEA, 0xFFFFFF},
            {0x1C0A30, 0xF2607E, 0xFFE4AA}, {0x050506, 0x80808A, 0xFFFFFF}, null};

    /** A palette's dark, main and light colour (the panel's swatches); for the own colours they come from `dark` and `light`. */
    public static int paletteColor(int palette, int which, int dark, int light) {
        if (palette == PAL_CUSTOM) return which == 0 ? dark & 0xFFFFFF : which == 2 ? light & 0xFFFFFF : customMain(dark, light);
        int[] p = PALETTE_RGB[Math.max(0, Math.min(PALETTE_RGB.length - 1, palette))];
        return p == null ? -1 : p[Math.max(0, Math.min(2, which))];
    }

    /** The main colour of the player's own palette: between their two, a little richer. */
    private static int customMain(int dark, int light) {
        return saturate(mixRgb(dark & 0xFFFFFF, light & 0xFFFFFF, 0.55f), 1.25f);
    }

    /**
     * How the player wants the skies to look – the „Niebo” settings. Mutable: the module keeps one and fills it in
     * before each frame (nothing is allocated); a new one is the look of every setting at its default.
     */
    public static final class Look {
        public static final int LOW = 0, MEDIUM = 1, HIGH = 2, ULTRA = 3;
        /** {@link #PALETTES}: 0 the sky's own colours; {@link #PAL_CUSTOM}: customDark … customLight. */
        public int palette;
        public int customDark = 0x1C0A36, customLight = 0xFFD2F4;
        /** How strongly the palette recolours the sky (0 … 1), its light (0.5 … 1.5) and colour (0 … 2). */
        public float paletteMix = 0.85f, brightness = 1f, saturation = 1f;
        /** 0 … 2 each (1 = the sky as it is made): stars, their twinkle, clouds and gas, aurora, the glow at the horizon, the glow round bright things. */
        public float stars = 1f, twinkle = 1f, clouds = 1f, aurora = 1f, horizon = 1f, bloom = 1f;
        /** Shooting stars and comets: 0 none … 3 three times as often. */
        public float meteors = 1f;
        /** {@link #HEROES}; its palette (0 = like the sky); its size (0.5 … 2.5); moved round (degrees, -180 … 180) and up (-30 … 40). */
        public int hero, heroPalette;
        public float heroSize = 1f, heroAz, heroEl;
        /** {@link #LOW} … {@link #ULTRA}: how many vertices the sky may use ({@link #BUDGETS}). */
        public int quality = HIGH;
    }

    static final Look DEFAULT_LOOK = new Look();
    /** Per quality: how much of the stars and the clouds is drawn, and how round the soft lights are. */
    private static final float[] DETAIL = {0.4f, 0.7f, 1f, 1.45f}, SEG_K = {0.5f, 0.75f, 1f, 1.3f};

    private static int quality = Look.HIGH;
    private static float detail = 1f, segK = 1f, starK = 1f, twinkleK = 1f, cloudK = 1f, auroraK = 1f, meteorK = 1f, horizonK = 1f, bloomK = 1f;
    private static int heroKind;
    private static double heroDAz, heroDEl, heroScale = 1, heroK = 1;
    /**
     * Between {@link #heroBegin} and {@link #heroEnd}: boards are moved as the player wants (a sky's own object) and
     * what is drawn on them is scaled (any object).
     */
    private static boolean shifting, scaling;
    private static int heroFrom, heroTo;
    private static final int[] SKY_PAL = new int[3], HERO_PAL = new int[3];
    private static boolean skyPal, heroPal, toneOn;
    private static float palMix = 0.85f, toneSat = 1f, toneBright = 1f;
    /** Everything of the look that changes the dome's cached colours. */
    private static long lookKey;

    /** Takes the look's settings in (clamped – a hand-edited config cannot break anything). */
    /** A setting clamped to its range; not a number at all (a broken config) counts as `def`. */
    private static float setting(float v, float lo, float hi, float def) {
        return v == v ? clamp(v, lo, hi) : def;
    }

    private static void use(Look l) {
        quality = Math.max(Look.LOW, Math.min(Look.ULTRA, l.quality));
        detail = DETAIL[quality];
        segK = SEG_K[quality];
        starK = setting(l.stars, 0f, 2f, 1f);
        twinkleK = setting(l.twinkle, 0f, 2f, 1f);
        cloudK = setting(l.clouds, 0f, 2f, 1f);
        auroraK = setting(l.aurora, 0f, 2f, 1f);
        meteorK = setting(l.meteors, 0f, 3f, 1f);
        horizonK = setting(l.horizon, 0f, 2f, 1f);
        bloomK = setting(l.bloom, 0f, 2f, 1f);
        heroKind = Math.max(0, Math.min(HEROES.length - 1, l.hero));
        heroDAz = Math.toRadians(setting(l.heroAz, -180f, 180f, 0f));
        heroDEl = Math.toRadians(setting(l.heroEl, -30f, 40f, 0f));
        heroScale = setting(l.heroSize, 0.5f, 2.5f, 1f);
        palMix = setting(l.paletteMix, 0f, 1f, 0.85f);
        toneSat = setting(l.saturation, 0f, 2f, 1f);
        toneBright = setting(l.brightness, 0.5f, 1.5f, 1f);
        skyPal = fillPalette(l.palette, l, SKY_PAL) && palMix > 0.004f;
        heroPal = l.heroPalette != 0 && fillPalette(l.heroPalette, l, HERO_PAL);
        toneOn = Math.abs(toneSat - 1f) > 0.004f || Math.abs(toneBright - 1f) > 0.004f;
        long k = skyPal ? (l.palette + 1) * 31L + (l.palette == PAL_CUSTOM ? (l.customDark & 0xFFFFFFL) * 16777259L + (l.customLight & 0xFFFFFF) : 0) : 0;
        k = k * 131 + Math.round(palMix * 100);
        k = k * 131 + Math.round(toneSat * 100);
        k = k * 131 + Math.round(toneBright * 100);
        k = k * 7 + quality;
        k = k * 719 + Math.round(Math.toDegrees(heroDAz));
        k = k * 211 + Math.round(Math.toDegrees(heroDEl));
        k = k * 3 + (heroKind == HERO_OWN ? 1 : 0);
        lookKey = k;
    }

    private static boolean fillPalette(int palette, Look l, int[] into) {
        if (palette <= 0 || palette > PAL_CUSTOM) return false;
        if (palette == PAL_CUSTOM) {
            into[0] = l.customDark & 0xFFFFFF;
            into[1] = customMain(l.customDark, l.customLight);
            into[2] = l.customLight & 0xFFFFFF;
        } else System.arraycopy(PALETTE_RGB[palette], 0, into, 0, 3);
        return true;
    }

    /**
     * A colour through the look: a palette maps how light it is onto dark → main → light (mixed with the colour
     * itself by `mix`), then colour and light. Alpha stays.
     */
    static int tone(int argb, int[] pal, float mix, float sat, float bright) {
        float r = (argb >> 16 & 255) / 255f, g = (argb >> 8 & 255) / 255f, b = (argb & 255) / 255f;
        if (pal != null && mix > 0) {
            // a square root of the light: a dark night still gets some of the palette's colour
            float l = (float) Math.sqrt(r * 0.2126f + g * 0.7152f + b * 0.0722f);
            int lo, hi;
            float t;
            if (l < 0.5f) {
                lo = pal[0];
                hi = pal[1];
                t = l * 2;
            } else {
                lo = pal[1];
                hi = pal[2];
                t = (l - 0.5f) * 2;
            }
            r = lerp(r, lerp(r(lo), r(hi), t), mix);
            g = lerp(g, lerp(g(lo), g(hi), t), mix);
            b = lerp(b, lerp(b(lo), b(hi), t), mix);
        }
        if (sat != 1f) {
            float l = r * 0.2126f + g * 0.7152f + b * 0.0722f;
            r = l + (r - l) * sat;
            g = l + (g - l) * sat;
            b = l + (b - l) * sat;
        }
        r *= bright;
        g *= bright;
        b *= bright;
        return argb & 0xFF000000 | Math.round(clamp(r, 0, 1) * 255) << 16 | Math.round(clamp(g, 0, 1) * 255) << 8 | Math.round(clamp(b, 0, 1) * 255);
    }

    /** A dome colour through the sky's look. */
    private static int toneSky(int argb) {
        return skyPal || toneOn ? tone(argb, skyPal ? SKY_PAL : null, palMix, toneSat, toneBright) : argb;
    }

    /** Everything after the dome through the look: the object on the sky in its own palette when it has one. */
    private static void toneFrame(Frame f, int from) {
        boolean sky = skyPal || toneOn;
        if (!sky && !heroPal) return;
        int[] argb = f.argb;
        for (int i = from, n = f.vertices; i < n; i++) {
            if (heroPal && i >= heroFrom && i < heroTo) argb[i] = tone(argb[i], HERO_PAL, 0.92f, toneSat, toneBright);
            else if (sky) argb[i] = tone(argb[i], skyPal ? SKY_PAL : null, palMix, toneSat, toneBright);
        }
    }

    private static int saturate(int rgb, float k) {
        float r = r(rgb), g = g(rgb), b = b(rgb), l = r * 0.2126f + g * 0.7152f + b * 0.0722f;
        return Math.round(clamp(l + (r - l) * k, 0, 1) * 255) << 16 | Math.round(clamp(l + (g - l) * k, 0, 1) * 255) << 8 | Math.round(clamp(l + (b - l) * k, 0, 1) * 255);
    }

    // ───────────── per sky: the far gas, the glow at the horizon, the motes, where a big object goes ─────────────

    /** How much far gas („Chmury i mgławice”) each sky has at 100 %, in its two colours. */
    private static final float[] NEB = {0, 0, 0.35f, 0.5f, 0.22f, 0, 0.55f, 0.5f, 0.3f, 0, 0.18f, 0.25f, 0, 0, 0, 0.15f, 0, 0.2f, 0, 0.35f, 0, 0, 0.45f, 0,
            0.6f, 0.16f, 0.55f, 0.5f};
    private static final int[][] NEB_RGB = {{0, 0}, {0, 0}, {0x3A5AA0, 0x6A4AA0}, {0x8A4CE0, 0x3A7CE0}, {0x1A8A7A, 0x5A3AA0}, {0, 0}, {0x2B4C9A, 0x6A3CA8},
            {0x5A2AA8, 0xB04A6A}, {0x3A4A8A, 0x8A4A3A}, {0, 0}, {0x2EC4B6, 0xE94BA5}, {0x6A0A14, 0x3A0A2A}, {0, 0}, {0, 0}, {0, 0}, {0x5AA8D0, 0x8A9AE0},
            {0, 0}, {0x5A8A0A, 0x2A6A2A}, {0, 0}, {0x3AA88A, 0x8A4AC8}, {0, 0}, {0, 0}, {0x8A44D8, 0xD06AC8}, {0, 0},
            {0x9A40E8, 0xE04AB8}, {0x2A4A8A, 0x4A6AA0}, {0x2A3A9A, 0x7A3AB8}, {0xC03AD0, 0x6A2AC0}};
    /** The glow along each sky's horizon: its colour and how strong it is at 100 %. */
    private static final int[] GLOW_RGB = {0xEAF4FF, 0xFFB070, 0x4A6AB0, 0x8A5CE0, 0x2AC890, 0xFF5A14, 0x4A5AA8, 0x6A3CC8, 0xD9823E, 0xFF4FA0, 0x2E8A9A, 0xB0101A,
            0xFFB050, 0xFFC8A0, 0xFFD0E8, 0xBFE8FF, 0x6E5A8A, 0xA8E61D, 0x3AB8E0, 0xFF9A7A, 0xF0F6FF, 0xFFC0D8, 0xA060E0, 0xFF1AC8,
            0xD070FF, 0x9AB8E0, 0x5A4AB0, 0xFF60C8};
    private static final float[] GLOW_K = {0.22f, 0.42f, 0.3f, 0.4f, 0.32f, 0.45f, 0.3f, 0.36f, 0.38f, 0.45f, 0.3f, 0.42f, 0.4f, 0.38f, 0.34f, 0.38f, 0.14f, 0.4f, 0.26f,
            0.38f, 0.24f, 0.38f, 0.4f, 0.34f, 0.72f, 0.5f, 0.45f, 0.7f};
    /** The two colours of the glowing motes in the air under each sky. */
    private static final int[][] MOTE_RGB = {{0xFFF6D8, 0xBFE0FF}, {0xFFC080, 0xFF8AB0}, {0xCFE0FF, 0xFFFFFF}, {0xE0A8FF, 0x8AC8FF}, {0x7AFFC8, 0xB08AFF},
            {0xFF8A2A, 0xFFD070}, {0xA8C8FF, 0xFFE0B0}, {0xFFB070, 0xB08AFF}, {0xFFD8A0, 0xA8B8FF}, {0xFF6AD0, 0x6AE8FF}, {0x8AF6E6, 0xFF9AD8},
            {0xFF4A4A, 0xFFA080}, {0xFFE8A0, 0xFFC070}, {0xFFE0C8, 0xFFB8D0}, {0xFFD8F0, 0xD8E0FF}, {0xE6F8FF, 0xBFE8FF}, {0xC8D8FF, 0xFFFFFF},
            {0xC6FF4A, 0x7AFFA0}, {0xA8F0FF, 0xE6FBFF}, {0x9CFFE0, 0xFFB080}, {0xFFF6D8, 0xD8F0FF}, {0xFFC6DC, 0xFFF0F6}, {0xE3A8FF, 0xFFD6F4},
            {0x00C8FF, 0xFF1AC8}, {0xE0A0FF, 0xFF9AE0}, {0xD8E8FF, 0xFFFFFF}, {0xA8E8FF, 0xD0B8FF}, {0xFF8AE8, 0xC88AFF}};
    /** Where a big object stands on each sky (azimuth, elevation), and how big next to the others. */
    private static final float[][] HERO_SPOT = {{120, 34}, {300, 30}, {160, 32}, {150, 30}, {200, 34}, {205, 30}, {62, 24}, {200, 32}, {150, 42}, {180, 30},
            {104, 33}, {100, 24}, {290, 30}, {120, 30}, {44, 25}, {300, 30}, {40, 35}, {210, 30}, {0, 50}, {60, 30}, {300, 30}, {200, 30}, {112, 39},
            {30, 25}, {36, 30}, {110, 15}, {220, 30}, {300, 44}};
    private static final float[] HERO_SIZE = {1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1.25f, 1.6f, 1.2f, 0.7f};
    /** How much bigger than first drawn each sky's own object is (a sky without one, or with a big one: 1). */
    private static final float[] OWN_SIZE = {1, 1.1f, 1.8f, 1.5f, 1, 1.3f, 1.15f, 1.5f, 1.5f, 1, 1.6f, 1.5f, 1, 1.6f, 1.35f, 1, 1, 1, 1, 1.3f, 1, 1,
            1.5f, 1.5f, 1, 1, 1, 1};
    /** „Own” object of each sky: drawn by the sky itself (HERO_OWN), none, or one of the big ones (the new skies). */
    private static final int[] OWN_HERO = {HERO_NONE, HERO_OWN, HERO_OWN, HERO_OWN, HERO_NONE, HERO_OWN, HERO_OWN, HERO_OWN, HERO_OWN, HERO_OWN, HERO_OWN,
            HERO_OWN, HERO_OWN, HERO_OWN, HERO_OWN, HERO_OWN, HERO_NONE, HERO_OWN, HERO_NONE, HERO_OWN, HERO_NONE, HERO_OWN, HERO_OWN, HERO_OWN,
            HERO_PLANET, HERO_MOON, HERO_COMET, HERO_WORLD};

    /** The two colours of the motes in the air under sky `id` through the look (the game draws them near you). */
    public static int moteColor(String id, int which, Look look) {
        int sky = Math.max(0, index(id));
        use(look);
        int c = toneSky(0xFF000000 | MOTE_RGB[sky][which & 1]) & 0xFFFFFF;
        use(DEFAULT_LOOK);
        return c;
    }

    /** Most motes in the air at 100 % ({@link #motes}) and the box round the camera they fill (blocks). */
    public static final int MOTES = 200;
    static final double MOTE_BOX = 30;

    /**
     * „Drobinki w powietrzu”: soft glowing specks in the air round the camera in the colours of sky `id` through the
     * look – fixed in the world (they drift slowly and the camera moves through them), in blocks from the camera, drawn
     * as they are (not scaled like the sky). amount 0 … 1; night 0 (day) … 1 (night: brighter); rain thins them out.
     * Returns false when there is nothing to draw.
     */
    public static boolean motes(Frame out, String id, Look look, double seconds, double camX, double camY, double camZ, float amount, float night, float rain) {
        out.begin();
        out.raw = true;
        int sky = index(id);
        if (sky < 0 || !(amount > 0.004f)) return false;
        Look l = look == null ? DEFAULT_LOOK : look;
        int q = Math.max(Look.LOW, Math.min(Look.ULTRA, l.quality));
        int n = Math.round(MOTES * clamp(amount, 0f, 1f) * (q == Look.LOW ? 0.45f : q == Look.MEDIUM ? 0.7f : 1f) * (1f - clamp(rain, 0f, 1f) * 0.7f));
        if (n <= 0) return false;
        use(l);
        int c0 = toneSky(0xFF000000 | MOTE_RGB[sky][0]) & 0xFFFFFF, c1 = toneSky(0xFF000000 | MOTE_RGB[sky][1]) & 0xFFFFFF;
        use(DEFAULT_LOOK);
        boolean core = q >= Look.HIGH;
        float vis = 0.5f + 0.5f * clamp(night, 0f, 1f);
        double half = MOTE_BOX / 2;
        out.ensure(n * (core ? 32 : 16));
        for (int i = 0; i < n; i++) {
            double h1 = rnd(i, 1), h2 = rnd(i, 2), h3 = rnd(i, 3), h4 = rnd(i, 4), h5 = rnd(i, 5);
            // a slow wander of its own round a spot fixed in the world, plus a breeze
            double wx = h1 * MOTE_BOX + seconds * (0.05 + h4 * 0.1) + Math.sin(seconds * (0.21 + h5 * 0.2) + h2 * 40) * 0.9;
            double wy = h2 * MOTE_BOX + Math.sin(seconds * (0.33 + h1 * 0.25) + h3 * 31) * 0.7;
            double wz = h3 * MOTE_BOX + seconds * 0.03 + Math.cos(seconds * (0.18 + h2 * 0.2) + h4 * 27) * 0.9;
            double x = wrap(wx - camX, half), y = wrap(wy - camY, half), z = wrap(wz - camZ, half);
            double edge = Math.min(half - Math.abs(x), Math.min(half - Math.abs(y), half - Math.abs(z)));
            double d = Math.sqrt(x * x + y * y + z * z);
            if (edge <= 0 || d < 0.8) continue;
            float a = (float) (Math.min(1, edge / 4) * Math.min(1, (d - 0.8) / 2.5)) * vis
                    * (float) (0.45 + 0.55 * (0.5 + 0.5 * Math.sin(seconds * (0.9 + h5 * 1.7) + h1 * 60)));
            if (a < 0.01f) continue;
            int rgb = mixRgb(c0, c1, (float) h4);
            double r = 0.09 + h5 * 0.1;
            // a disc facing the camera: u across, v up
            double dx = x / d, dy = y / d, dz = z / d;
            double ux = -dz, uz = dx, ul = Math.sqrt(ux * ux + uz * uz);
            if (ul < 1e-4) {
                ux = 1;
                uz = 0;
                ul = 1;
            }
            ux /= ul;
            uz /= ul;
            double vx = -dy * uz, vy = uz * dx - ux * dz, vz = dy * ux;
            moteDisc(out, x, y, z, ux, uz, vx, vy, vz, r * 2.6, argb(0.34f * a, rgb), argb(0f, rgb));
            if (core) moteDisc(out, x, y, z, ux, uz, vx, vy, vz, r * 0.75, argb(0.9f * a, mixRgb(rgb, 0xFFFFFF, 0.55f)), argb(0.1f * a, rgb));
        }
        return out.vertices > 0;
    }

    private static double wrap(double v, double half) {
        double box = half * 2;
        double m = v % box;
        if (m < 0) m += box;
        return m - half;
    }

    /** An octagon round (x, y, z) in the plane of u and v: `in` at the middle, `rim` at the edge (four quads). */
    private static void moteDisc(Frame f, double x, double y, double z, double ux, double uz, double vx, double vy, double vz, double r, int in, int rim) {
        for (int k = 0; k < 8; k += 2) {
            f.vertex(x, y, z, in);
            for (int j = 0; j < 3; j++) {
                double ang = (k + j) * (Math.PI / 4);
                double cu = Math.cos(ang) * r, cv = Math.sin(ang) * r;
                f.vertex(x + ux * cu + vx * cv, y + vy * cv, z + uz * cu + vz * cv, rim);
            }
        }
    }

    /** The colour (RGB) of the dome's top in this frame – what a puddle mirrors overhead – or -1 without a dome. */
    public static int zenith(Frame f) {
        int best = -1;
        float high = -2f;
        for (int i = 0, n = Math.min(f.domeEnd, f.vertices); i < n; i++) {
            float x = f.xyz[i * 3], y = f.xyz[i * 3 + 1], z = f.xyz[i * 3 + 2];
            float l = (float) Math.sqrt(x * x + y * y + z * z);
            if (l > 1e-6f && y / l > high) {
                high = y / l;
                best = i;
            }
        }
        return best < 0 ? -1 : f.argb[best] & 0xFFFFFF;
    }

    /** A sky that has stars the whole night (the fine far stars too). */
    private static boolean fineStars(int sky) {
        return switch (sky) {
            case 5, 16, 18 -> false;
            default -> true;
        };
    }

    /**
     * Where the object of this sky stands now: (px, py, pz) – its spot moved by the player's settings (the own
     * objects of the hand-made skies stand where their sky draws them).
     */
    private static void heroAim(int sky) {
        aim(HERO_SPOT[sky][0], HERO_SPOT[sky][1]);
        double h = Math.sqrt(px * px + pz * pz);
        double az = Math.atan2(px, -pz) + heroDAz, el = Math.min(1.5, Math.max(-0.02, Math.atan2(py, h) + heroDEl));
        double ce = Math.cos(el);
        px = ce * Math.sin(az);
        py = Math.sin(el);
        pz = -ce * Math.cos(az);
    }

    /**
     * Where the object goes in a sky's drawing order: true when the sky should draw its own one now (inside
     * heroBegin … {@link #heroEnd}, where boards are moved and what is on them scaled as the player wants); else
     * the chosen big object is drawn here, or nothing.
     */
    private static boolean heroBegin(Frame f, Ctx c, int sky) {
        heroFrom = f.vertices;
        int kind = heroKind == HERO_OWN ? OWN_HERO[sky] : heroKind;
        if (kind == HERO_NONE) return false;
        scaling = true;
        heroK = heroScale * (kind == HERO_OWN ? OWN_SIZE[sky] : 1);
        if (kind == HERO_OWN) {
            shifting = true;
            return true;
        }
        // a big object stands on its spot (moved by the settings already), its boards are not moved again
        heroAim(sky);
        board(px, py, pz, 0);
        bigObject(kind, f, c, sky);
        return false;
    }

    private static void heroEnd(Frame f) {
        shifting = false;
        scaling = false;
        heroTo = f.vertices;
    }

    /** A sky without an object of its own: the chosen big one, here in its drawing order. */
    private static void heroSlot(Frame f, Ctx c, int sky) {
        heroBegin(f, c, sky);
        heroEnd(f);
    }

    /** By day a big object is pale, like the moon in the afternoon. */
    private static float heroLight(int sky, Ctx c) {
        if (!daySky(sky)) return 1f - c.rain * 0.5f;
        float night = c.darkenAtNight ? 1f - c.day : 0f;
        return (0.5f + 0.5f * night) * (1f - c.rain * 0.6f);
    }

    /** One of the big objects on the board as it stands (its middle at the board's middle). */
    private static void bigObject(int kind, Frame f, Ctx c, int sky) {
        float a = heroLight(sky, c);
        double k = HERO_SIZE[sky];
        double bxs = bx, bys = by, bzs = bz;
        switch (kind) {
            case HERO_PLANET -> {
                board(bxs, bys, bzs, 0.3);
                planet(f, c, 0.25 * k, SPR_PLANET_V, SPR_RINGS_BACK_V, SPR_RINGS_FRONT_V, 0xA070F0, 0xF4E8FF, 0xC9A6FF, a);
            }
            case HERO_MOON -> bigMoon(f, c, 0.13 * k, a);
            case HERO_BLACKHOLE -> {
                board(bxs, bys, bzs, -0.3);
                blackHoleBody(f, c, 0.1 * k);
            }
            case HERO_GIANT -> gasGiant(f, c, 0.2 * k, a);
            case HERO_WORLD -> world(f, c, 0.16 * k, a);
            case HERO_GALAXY -> {
                board(bxs, bys, bzs, 0.5);
                glow(f, 0, 0, 0.55 * k, 0x6A5CC8, 0.22f * a, 24, 4);
                glow(f, 0, 0, 0.16 * k, 0xFFE2C0, 0.25f * a, 16, 3);
                playTurned(f, sprite(SPR_GALAXY), 0.38 * k, a, -c.t * 0.01, 0.56);
            }
            default -> {
                board(bxs, bys, bzs, 2.35);
                comet(f, c, 0.95 * k, a, 0);
            }
        }
    }

    // ───────────── the big objects ─────────────

    /** The giant moon: craters, seas, a soft terminator, a wide halo and a faint ring of ice light around it. */
    private static void bigMoon(Frame f, Ctx c, double r, float a) {
        glow(f, 0, 0, r * 9.5, 0x9FB6E8, 0.13f * a, 24, 5);
        glow(f, 0, 0, r * 3.4, 0xDCE6FF, 0.24f * a, 24, 4);
        hoop(f, 0, 0, r * 2.35, r * 2.5, 1, 0, argb(0f, 0xCFDCFF), argb(0.09f * a, 0xE6EEFF), 64, 0, Math.PI * 2);
        hoop(f, 0, 0, r * 2.5, r * 2.75, 1, 0, argb(0.09f * a, 0xE6EEFF), argb(0f, 0xB8C8F0), 64, 0, Math.PI * 2);
        play(f, sprite(SPR_BIG_MOON), 0, 0, r, a);
        // the lit limb glows a little brighter
        hoop(f, 0, 0, r * 0.97, r * 1.06, 1, 0, argb(0.32f * a, 0xFFFFFF), argb(0f, 0xDCE6FF), 32, Math.PI * 0.45, Math.PI * 1.3);
    }

    /** A banded giant without rings: its storms go round with it, a great red storm, a soft rim of air. */
    private static void gasGiant(Frame f, Ctx c, double r, float a) {
        glow(f, 0, 0, r * 3.2, 0xFFB070, 0.16f * a, 28, 4);
        play(f, sprite(SPR_GIANT), 0, 0, r, a);
        for (int i = 0; i < 6; i++) {
            double lat = -0.7 + i * 0.27, lon = c.t * (0.018 + 0.004 * (i % 3)) + i * 2.3;
            double front = cs(lon);
            if (front <= 0.05) continue;
            double w = Math.sqrt(1 - lat * lat), x = sn(lon) * w;
            double lit = clampD(-0.55 * x + 0.45 * lat + 0.7 * front * w, 0, 1);
            float k = (float) (Math.min(1, front * 2.2) * (0.25 + 0.75 * lit)) * a;
            boolean great = i == 2;
            glow(f, x * r, lat * r, r * (great ? 0.22 : 0.12) * front, r * (great ? 0.1 : 0.04), 0, great ? 0xE0602E : 0xFFF2E0, great ? 0xB8482A : 0xF2D8B8, (great ? 0.9f : 0.5f) * k, 10, 2);
        }
        hoop(f, 0, 0, r * 0.98, r * 1.1, 1, 0, argb(0.45f * a, 0xFFD8A8), argb(0f, 0xFFB070), 48, Math.PI * 0.35, Math.PI * 1.4);
    }

    /** A living world: seas, land, swirling white clouds and a cyclone, a thin blue rim of air on its day side. */
    private static void world(Frame f, Ctx c, double r, float a) {
        glow(f, 0, 0, r * 3.4, 0x6AA8FF, 0.16f * a, 28, 4);
        play(f, sprite(SPR_WORLD), 0, 0, r, a);
        hoop(f, 0, 0, r * 0.985, r * 1.13, 1, 0, argb(0.62f * a, 0x9ED4FF), argb(0f, 0x4A8AFF), 48, Math.PI * 0.3, Math.PI * 1.45);
        hoop(f, 0, 0, r * 0.99, r * 1.05, 1, 0, argb(0.2f * a, 0x9ED4FF), argb(0f, 0x4A8AFF), 48, 0, Math.PI * 2);
    }

    /**
     * A comet on the board: its head with a green coma, a wide curved tail of dust and a straight blue tail of gas,
     * both pointing along the board's a axis, with streaks running out along them. len: the tail's length (radians).
     */
    private static void comet(Frame f, Ctx c, double len, float a, int seed) {
        if (a <= 0.02f) return;
        int segs = Math.max(8, Math.round(18 * segK));
        // the dust tail: wide, curving away, warm white
        double prevX = 0, prevY = 0, prevW = 0.004;
        float prevA = 0.85f * a;
        room(f, segs * 8);
        for (int i = 1; i <= segs; i++) {
            double s = (double) i / segs;
            double x = s * len, y = s * s * len * 0.3, w = 0.008 + s * len * 0.2;
            float al = (float) (Math.pow(1 - s, 1.15) * 0.85 * (0.85 + 0.15 * sn(s * 23 - c.t * 0.9 + seed))) * a;
            band(f, prevX, prevY, prevW, prevA, x, y, w, al, 0xFFF4E0, 0xFFD8B0);
            prevX = x;
            prevY = y;
            prevW = w;
            prevA = al;
        }
        // the gas tail: straight and narrow, blue, with knots running out along it
        prevX = 0;
        prevY = 0;
        prevW = 0.003;
        prevA = 0.6f * a;
        room(f, segs * 8);
        for (int i = 1; i <= segs; i++) {
            double s = (double) i / segs;
            double x = s * len * 1.2, y = -s * len * 0.04, w = 0.004 + s * len * 0.045;
            float al = (float) ((1 - s) * 0.8 * (0.7 + 0.3 * sn(s * 40 - c.t * 2.1 + seed))) * a;
            band(f, prevX, prevY, prevW, prevA, x, y, w, al, 0xBFE4FF, 0x5A9AFF);
            prevX = x;
            prevY = y;
            prevW = w;
            prevA = al;
        }
        glow(f, 0, 0, 0.16 * len, 0x6AC8F0, 0.12f * a, 20, 3);
        glow(f, 0, 0, 0.055 * len, 0x8AF0D0, 0.4f * a, 16, 3);
        glow(f, 0, 0, 0.018 * len, 0xF0FFF8, 0.8f * a, 12, 2);
        glow(f, 0, 0, 0.006 * len, 0xFFFFFF, a, 8, 1);
    }

    /** A piece of a soft band from (x0, y0) to (x1, y1): bright along its middle, nothing at its half-widths. */
    private static void band(Frame f, double x0, double y0, double w0, float a0, double x1, double y1, double w1, float a1, int mid, int edge) {
        double dx = x1 - x0, dy = y1 - y0, l = Math.sqrt(dx * dx + dy * dy);
        if (l < 1e-9) return;
        double nx = -dy / l, ny = dx / l;
        int m0 = argb(a0, mid), m1 = argb(a1, mid), e = argb(0, edge);
        pt(f, x0 - nx * w0, y0 - ny * w0, e);
        pt(f, x1 - nx * w1, y1 - ny * w1, e);
        pt(f, x1, y1, m1);
        pt(f, x0, y0, m0);
        pt(f, x0, y0, m0);
        pt(f, x1, y1, m1);
        pt(f, x1 + nx * w1, y1 + ny * w1, e);
        pt(f, x0 + nx * w0, y0 + ny * w0, e);
    }

    // ───────────── layers every sky gets: the glow at the horizon, far gas, fine stars, comets ─────────────

    /** A wide soft glow along the whole horizon in the sky's colour, breathing slowly along it. */
    private static void horizonGlow(int sky, Ctx c, Frame f) {
        float k = GLOW_K[sky] * horizonK * (1f - c.rain * 0.7f);
        if (daySky(sky) && c.darkenAtNight) k *= 0.45f + 0.55f * c.day;
        if (k < 0.01f) return;
        int segs = quality >= Look.HIGH ? 48 : 24, rgb = GLOW_RGB[sky];
        int hot = mixRgb(rgb, 0xFFFFFF, 0.25f), mid = mixRgb(rgb, 0xFFFFFF, 0.12f);
        f.ensure(segs * 12);
        for (int i = 0; i < segs; i++) {
            double a0 = i * 360.0 / segs, a1 = (i + 1) * 360.0 / segs;
            float b0 = k * (float) (0.78 + 0.22 * sn(a0 * RAD * 3 + c.t * 0.05) * sn(a0 * RAD * 2 - c.t * 0.031));
            float b1 = k * (float) (0.78 + 0.22 * sn(a1 * RAD * 3 + c.t * 0.05) * sn(a1 * RAD * 2 - c.t * 0.031));
            // a soft hill of light, not a line: long gentle slopes on both sides of a low, wide top
            sky(f, a0, -7, argb(0, hot));
            sky(f, a1, -7, argb(0, hot));
            sky(f, a1, 0.5, argb(0.52f * b1, hot));
            sky(f, a0, 0.5, argb(0.52f * b0, hot));
            sky(f, a0, 0.5, argb(0.52f * b0, hot));
            sky(f, a1, 0.5, argb(0.52f * b1, hot));
            sky(f, a1, 6, argb(0.44f * b1, mid));
            sky(f, a0, 6, argb(0.44f * b0, mid));
            sky(f, a0, 6, argb(0.44f * b0, mid));
            sky(f, a1, 6, argb(0.44f * b1, mid));
            sky(f, a1, 24, argb(0, rgb));
            sky(f, a0, 24, argb(0, rgb));
        }
        f.glowRgb = toneSky(0xFF000000 | hot) & 0xFFFFFF;
        f.glowK = k;
    }

    private static final Puffs[] DEEP = new Puffs[IDS.length * 2];

    /** Far gas in the sky's colours at two depths (the far one turns with the stars, the near one drifts faster) and fine far stars. */
    private static void deepSky(int sky, Ctx c, Frame f) {
        boolean day = daySky(sky);
        float night = (day ? (c.darkenAtNight ? 1f - c.day : 0f) : 1f) * (1f - c.rain);
        float neb = NEB[sky] * night;
        // the low quality keeps the sky's own layers only
        if (quality == Look.LOW) return;
        if (neb > 0.01f && quality >= Look.HIGH) {
            for (int k = 0; k < 2; k++) {
                int slot = sky * 2 + k;
                Puffs p = DEEP[slot];
                if (p == null) {
                    int a = NEB_RGB[sky][0], b = NEB_RGB[sky][1];
                    DEEP[slot] = p = k == 0 ? gasClouds(200 + sky, 26, new int[] {a, b, mixRgb(mixRgb(a, b, 0.5f), 0xFFFFFF, 0.3f)}, 0.3, 0.8, 0.2)
                            : gasClouds(300 + sky, 20, new int[] {mixRgb(a, 0xFFFFFF, 0.15f), mixRgb(b, 0xFFFFFF, 0.15f), mixRgb(a, 0xFFFFFF, 0.5f)}, 0.11, 0.9, 0.5);
                }
                drawPuffs(f, c, p, neb * (k == 0 ? 0.9f : 0.7f), k == 0 ? c.turn : 0, k == 0 ? 0 : c.t * 0.0024, 6, 1, 0.3f, -0.05);
            }
        }
        if (fineStars(sky) && night > 0.01f) {
            // fine faint stars between the sky's own: a few at 100 %, the whole field at 200 %
            float amount = (0.28f + Math.max(0f, starK - 1f) * 0.72f) * Math.min(1f, starK);
            StarSet s = STARS[40 + sky % 8];
            if (s == null) STARS[40 + sky % 8] = s = makeStarSet(40 + sky % 8, 3200, 0, 0.0011, null, 0, 6, false);
            // never more than leaves half of the budget to the sky's own layers and its object, drawn after them
            int room = (int) Math.min(Integer.MAX_VALUE, (long) f.cap - f.vertices) - BUDGETS[quality] / 2;
            drawStars(f, c, s, 0.85f * night, mixRgb(GLOW_RGB[sky], 0xFFFFFF, 0.75f), 0, c.turn, Math.min(Math.round(s.n * amount * detail), Math.max(0, room / 4)));
        }
    }

    /** Now and then a comet crossing the night sky slowly, more often with more shooting stars. */
    private static void comets(int sky, Ctx c, Frame f) {
        if (meteorK <= 0.01f || !fineStars(sky)) return;
        boolean day = daySky(sky);
        float night = (day ? (c.darkenAtNight ? 1f - c.day : 0f) : 1f) * (1f - c.rain);
        if (night < 0.3f) return;
        double period = 150 / meteorK, life = 48;
        double t = c.t + 37;
        long slot = (long) Math.floor(t / period);
        double p = (t - slot * period - rnd(slot, 811) * Math.max(0, period - life)) / life;
        if (p <= 0 || p >= 1) return;
        double az = rnd(slot, 812) * 360, el = 24 + rnd(slot, 813) * 34;
        // it glides a few degrees while it is seen
        boardAt(az + p * 9 * (rnd(slot, 814) < 0.5 ? 1 : -1), el - p * 4, 2.1 + rnd(slot, 815) * 1.4);
        comet(f, c, 0.32 + 0.2 * rnd(slot, 816), pulse(p, 0.25, 0.35) * night * 0.85f, (int) slot);
        // with many shooting stars, a second lane of them
        if (meteorK > 1.5f) meteor(f, c, 9.0 / meteorK, 9711, 0.5, night, 0);
    }

    /** {@link #fog} weighs the horizon over this many segments to each side of the look direction (9 × 5° = 45°). */
    static final int FOG_SPAN = 9;

    /**
     * The colour (RGB) the fog and the far terrain should fade to when looking along (lookX, lookZ): the horizon of
     * the last frame around that direction. -1 before any frame.
     *
     * The game has one fog colour for the whole screen, and the screen shows about a hundred degrees of the horizon.
     * So it is the mean of the horizon 45° to each side, the middle counting most: where the horizon is one colour
     * all round that is this very colour, and where a low sun lights a narrow stretch of it the hills at the sides of
     * the screen do not glow in the colour of the sun's own spot.
     */
    public static int fog(Frame f, double lookX, double lookZ) {
        if (f == null || !f.hasHorizon) return -1;
        double az = Math.toDegrees(Math.atan2(lookX, -lookZ)) - f.horizonTurn;
        az -= Math.floor(az / 360.0) * 360.0;
        double s = az / 360.0 * SEGMENTS;
        int i = (int) Math.floor(s);
        float w = (float) (s - i);
        // a triangle around the look direction: these weights always add up to FOG_SPAN²
        float r = 0, g = 0, b = 0;
        for (int k = 1 - FOG_SPAN; k <= FOG_SPAN; k++) {
            float weight = FOG_SPAN - Math.abs(k - w);
            int rgb = f.horizon[Math.floorMod(i + k, SEGMENTS)];
            r += weight * (rgb >> 16 & 255);
            g += weight * (rgb >> 8 & 255);
            b += weight * (rgb & 255);
        }
        float sum = FOG_SPAN * FOG_SPAN;
        int rgb = Math.round(r / sum) << 16 | Math.round(g / sum) << 8 | Math.round(b / sum);
        // the far terrain melts into the glow along the horizon too
        return f.glowK > 0 ? mixRgb(rgb, f.glowRgb, Math.min(0.45f, f.glowK * 0.5f)) : rgb;
    }

    // ───────────── the dome ─────────────

    /** Directions of the dome's grid (static) and its colours (recomputed only when the look changes). */
    private static final class DomeCache {
        final float[] gx = new float[RINGS.length * (SEGMENTS + 1)];
        final float[] gy = new float[gx.length];
        final float[] gz = new float[gx.length];
        final int[] col = new int[gx.length];
        long key = Long.MIN_VALUE;

        DomeCache() {
            for (int r = 0; r < RINGS.length; r++) {
                double el = Math.toRadians(RINGS[r]);
                for (int s = 0; s <= SEGMENTS; s++) {
                    double az = Math.toRadians(s * 360.0 / SEGMENTS);
                    int i = r * (SEGMENTS + 1) + s;
                    gx[i] = (float) (Math.cos(el) * Math.sin(az));
                    gy[i] = (float) Math.sin(el);
                    gz[i] = (float) (-Math.cos(el) * Math.cos(az));
                }
            }
        }

        private final float[] rgb = new float[3];

        void dome(int sky, Ctx c, Frame out) {
            long key = sky;
            key = key * 1_000_003 + lookKey;
            key = key * 131 + Math.round(c.day * 48);
            key = key * 131 + Math.round(c.rain * 16);
            key = key * 3 + (c.darkenAtNight ? 1 : 0);
            if (sunOnDome(sky)) key = key * 1031 + Math.round(Math.atan2(c.sx, c.sy) * 160);
            int step = domeStep(sky);
            if (key != this.key) {
                this.key = key;
                for (int i = LOW_RING * (SEGMENTS + 1); i < col.length; i++) {
                    domeColor(sky, gx[i], gy[i], gz[i], c, rgb);
                    finish(sky, c, rgb, gy[i]);
                    col[i] = toneSky(argb(1f, rgb));
                }
                // below the horizon: the colour at -1°, a little darker further down – solid all the way, so nothing
                // of the game's own sky (its sunset glow, its dark lower half) ever shows through
                for (int r = 0; r < LOW_RING; r++) {
                    float dark = 1f - 0.3f * Math.min(1f, -RINGS[r] / 40f);
                    for (int s = 0; s <= SEGMENTS; s++) {
                        int low = col[LOW_RING * (SEGMENTS + 1) + s];
                        rgb[0] = (low >> 16 & 255) / 255f * dark;
                        rgb[1] = (low >> 8 & 255) / 255f * dark;
                        rgb[2] = (low & 255) / 255f * dark;
                        col[r * (SEGMENTS + 1) + s] = argb(1f, rgb);
                    }
                }
            }
            if (!out.hasHorizon || out.horizonKey != key) {
                // the horizon (the ring at 1°) – the fog fades to it: just what is drawn, also between the vertices of
                // a coarse dome
                int ring = HORIZON_RING * (SEGMENTS + 1);
                for (int s = 0; s <= SEGMENTS; s++) {
                    int s0 = s - s % step;
                    out.horizon[s] = s == s0 ? col[ring + s] & 0xFFFFFF : mixRgb(col[ring + s0] & 0xFFFFFF, col[ring + s0 + step] & 0xFFFFFF, (float) (s - s0) / step);
                }
                out.horizonKey = key;
                out.hasHorizon = true;
            }
            // a dome with clouds painted on it (the storm, the nebula) turns as a whole, slowly: they drift without
            // being painted again
            double turn = sky == 16 ? c.t * 0.004 % (Math.PI * 2) : sky == 10 ? c.t * 0.0012 % (Math.PI * 2) : sky == 27 ? c.t * 0.0016 % (Math.PI * 2) : 0;
            out.horizonTurn = (float) Math.toDegrees(turn);
            double ct = cs(turn), st = sn(turn);
            float flash = flash(sky, c);
            out.ensure((RINGS.length - 1) * (SEGMENTS / step) * 4);
            for (int r = 0; r < RINGS.length - 1; r++) {
                for (int s = 0; s < SEGMENTS; s += step) {
                    int a = r * (SEGMENTS + 1) + s, b = a + step, d = a + SEGMENTS + 1, e = d + step;
                    put(out, a, flash, ct, st);
                    put(out, b, flash, ct, st);
                    put(out, e, flash, ct, st);
                    put(out, d, flash, ct, st);
                }
            }
            out.domeEnd = out.vertices;
        }

        private void put(Frame out, int i, float flash, double ct, double st) {
            int c = col[i];
            if (flash > 0) c = lighten(c, flash);
            out.vertex(gx[i] * ct - gz[i] * st, gy[i], gz[i] * ct + gx[i] * st, c);
        }
    }

    /** Skies whose dome colours follow the moving sun. */
    private static boolean sunOnDome(int sky) {
        return sky == 0;
    }

    /**
     * How coarse the dome is drawn: every `step`-th segment. A dome that is one gradient from the horizon up looks the
     * same with a third of the quads, one with wide soft lights with half of them – the quads go to the stars and the
     * clouds instead. Only clouds painted on the dome itself (the storm) need them all.
     */
    private static int domeStep(int sky) {
        int step = switch (sky) {
            case 10, 16 -> 1;
            case 2, 3, 6, 14, 18, 20, 22, 26 -> 3;
            default -> 2;
        };
        // „Niska”: half the quads (SEGMENTS is a multiple of 2 × 3)
        return quality == Look.LOW ? step * 2 : step;
    }

    /** Skies the game's own clouds fit (the day ones and the storm); the night and space ones hide them. */
    public static boolean cloudy(String id) {
        int sky = index(id);
        return sky >= 0 && (daySky(sky) || sky == 16);
    }

    /**
     * The game's time of day (0 = noon, 0.5 = midnight, as the game's own sky has it) for a day time in ticks: the
     * sun lingers a little longer by day, like in the game.
     */
    public static float timeOfDay(double dayTime) {
        double d = dayTime / 24000.0 - 0.25;
        d -= Math.floor(d);
        double e = 0.5 - Math.cos(d * Math.PI) / 2.0;
        return (float) ((d * 2.0 + e) / 3.0);
    }

    /** Day skies: dark at night if the player wants (the time of day is then the game's own). */
    static boolean daySky(int sky) {
        return switch (sky) {
            case 0, 1, 12, 13, 14, 15, 20, 21 -> true;
            default -> false;
        };
    }

    /** Night-time and rain applied to a dome colour. */
    private static void finish(int sky, Ctx c, float[] rgb, float y) {
        if (daySky(sky) && c.darkenAtNight && c.day < 1f) {
            float night = 1f - c.day;
            // a deep blue night that keeps a hint of the sky's own colour, lighter toward the horizon
            float h = 1f - Math.max(0f, y);
            float nr = rgb[0] * 0.09f + 0.012f + 0.03f * h, ng = rgb[1] * 0.09f + 0.02f + 0.04f * h, nb = rgb[2] * 0.12f + 0.06f + 0.07f * h;
            rgb[0] = lerp(rgb[0], nr, night);
            rgb[1] = lerp(rgb[1], ng, night);
            rgb[2] = lerp(rgb[2], nb, night);
        }
        if (c.rain > 0) {
            float grey = (rgb[0] * 0.3f + rgb[1] * 0.59f + rgb[2] * 0.11f);
            float k = c.rain * 0.6f;
            rgb[0] = lerp(rgb[0], grey * 0.7f, k);
            rgb[1] = lerp(rgb[1], grey * 0.72f, k);
            rgb[2] = lerp(rgb[2], grey * 0.78f, k);
        }
    }

    /** The colours of each dome by elevation: pairs of (degrees, RGB), from below the horizon to the zenith. */
    private static final double[][] DOME = {
            {-8, 0xA9C9EC, 0, 0xCFE6FF, 3, 0xB6D8FF, 8, 0x93C4FC, 16, 0x6FAAF5, 30, 0x4E8EEA, 50, 0x3A78DD, 90, 0x2A5CC6},
            {-8, 0x6E2C4F, 0, 0xF3806A, 2.5, 0xF06A72, 6, 0xE25C80, 11, 0xC24E90, 18, 0x8E4696, 28, 0x5B3E94, 42, 0x383480, 60, 0x23296A, 90, 0x141843},
            {-8, 0x0C1429, 0, 0x1F3359, 2.5, 0x1D3560, 7, 0x16284F, 16, 0x0F1B3C, 32, 0x0A122B, 60, 0x060B1C, 90, 0x04070F},
            {-8, 0x1A0B33, 0, 0x2D1658, 4, 0x24104A, 12, 0x190B38, 30, 0x10072A, 60, 0x0A051E, 90, 0x070418},
            {-8, 0x0A1E26, 0, 0x15444E, 3, 0x103842, 10, 0x0C2A36, 22, 0x091E2E, 45, 0x06121F, 90, 0x040914},
            {-8, 0x7A1406, 0, 0xFF5A14, 2, 0xF04A10, 5, 0xD0360C, 9, 0xA6240A, 15, 0x761508, 24, 0x4A0A08, 38, 0x2A0507, 60, 0x180305, 90, 0x0C0103},
            {-8, 0x05070E, 0, 0x0C1122, 8, 0x080C19, 30, 0x04060E, 90, 0x020308},
            {-8, 0x120A20, 0, 0x1D1032, 6, 0x160C28, 30, 0x0C0718, 90, 0x06040E},
            {-8, 0x5A2E2A, 0, 0xD9823E, 2, 0xC46C3E, 5, 0xA05442, 9, 0x71444E, 15, 0x45385A, 24, 0x252A4A, 40, 0x121C36, 60, 0x0B1326, 90, 0x070C1C},
            {-8, 0x5A1260, 0, 0xFF4FA0, 3, 0xF03A98, 7, 0xD0268C, 12, 0xA6187F, 20, 0x741074, 32, 0x450C62, 50, 0x26084A, 70, 0x16053A, 90, 0x0E032A},
            {-8, 0x07131F, 0, 0x102636, 6, 0x0C1D2B, 20, 0x08131F, 50, 0x050C17, 90, 0x040810},
            {-8, 0x2A050A, 0, 0x641018, 3, 0x520C14, 8, 0x3E0810, 18, 0x2A050C, 35, 0x1A0308, 60, 0x100206, 90, 0x0A0105},
            {-8, 0xC9752E, 0, 0xFFA23F, 2.5, 0xFFAE52, 6, 0xFDBB6C, 11, 0xF2C68A, 18, 0xD6C7A6, 28, 0xAFC0C0, 42, 0x8CAFD4, 60, 0x6E9BD2, 90, 0x5587C8},
            {-8, 0xD9906E, 0, 0xFFC48E, 2.5, 0xFFB89A, 6, 0xF9AAAE, 11, 0xE6A6C2, 18, 0xC4A8D6, 28, 0x9FB1E0, 42, 0x82A2DC, 60, 0x6B92D2, 90, 0x527DC4},
            {-8, 0xEDB3CB, 0, 0xFFD9E8, 4, 0xFFC6DE, 10, 0xF9B8E0, 18, 0xE6B2EE, 30, 0xC9AEF8, 45, 0xB0AEFF, 65, 0x98B2FF, 90, 0x86B8FF},
            {-8, 0xB4DCEC, 0, 0xE4F7FF, 3, 0xCBEDFB, 8, 0xAEDFF6, 16, 0x8CCBEC, 28, 0x6AB0DC, 45, 0x4C90C8, 65, 0x3672AE, 90, 0x285A96},
            {-8, 0x2A323A, 0, 0x5A6874, 3, 0x4C5864, 8, 0x3C4652, 16, 0x2E3640, 28, 0x222830, 50, 0x191D24, 90, 0x12151A},
            {-8, 0x4E7A18, 0, 0xB0EA24, 2, 0x98D61E, 5, 0x7DBA1A, 9, 0x5F9A16, 15, 0x427A14, 24, 0x2C5A12, 38, 0x1B3C0E, 60, 0x10260B, 90, 0x0A180A},
            {-8, 0x011E33, 0, 0x01304F, 8, 0x024068, 18, 0x03558A, 30, 0x0469A8, 45, 0x0A80C4, 60, 0x1F9AD8, 75, 0x46B8E8, 90, 0x7AD8F6},
            {-8, 0x1F6A6A, 0, 0x35D0BC, 2.5, 0x30B4AE, 6, 0x2C929E, 11, 0x30708E, 18, 0x364E86, 28, 0x34367A, 42, 0x2A2466, 60, 0x1E1650, 90, 0x150B34},
            {-8, 0xBFD8EE, 0, 0xE6F2FC, 4, 0xD0E6F9, 10, 0xB4D6F5, 20, 0x94C4F0, 34, 0x78B0EA, 50, 0x629FE4, 70, 0x5492DC, 90, 0x4C88D6},
            {-8, 0xD98AA6, 0, 0xFFBED0, 3, 0xFCAAC4, 7, 0xF498BA, 12, 0xE48AB6, 19, 0xC87EB8, 28, 0xA674BC, 42, 0x8466B2, 60, 0x65549E, 90, 0x4A3C80},
            {-8, 0x3A1A5E, 0, 0x62308E, 3, 0x52267C, 8, 0x401C68, 16, 0x2E1352, 30, 0x1E0C3C, 55, 0x12062A, 90, 0x0D0420},
            {-8, 0x1A0B3D, 0, 0x2A1460, 8, 0x1A0B3D, 25, 0x0E0628, 90, 0x05010F},
            {-8, 0x3A0E50, 0, 0xC85AE8, 2.5, 0xA848D8, 6, 0x8236C0, 12, 0x5E26A0, 20, 0x3E1A7A, 32, 0x26104F, 50, 0x170A34, 70, 0x0E0624, 90, 0x0A041A},
            {-8, 0x1A2A44, 0, 0x6E90B8, 3, 0x56789E, 7, 0x3E5E86, 13, 0x2A466C, 22, 0x1C3354, 36, 0x12223C, 60, 0x0A162A, 90, 0x060E1E},
            {-8, 0x140E2A, 0, 0x3E2E6E, 4, 0x2E2460, 10, 0x201A4A, 22, 0x141236, 40, 0x0C0C26, 70, 0x07081A, 90, 0x050614},
            {-8, 0x4A0A40, 0, 0xF060C0, 3, 0xD848B4, 7, 0xB0329E, 13, 0x861E86, 22, 0x5C146C, 35, 0x3A0C50, 55, 0x220838, 90, 0x140428},
    };

    /**
     * The base colour of the dome in direction (x, y, z): its gradient and the wide soft lights on it. Everything
     * finer – suns, clouds, the milky way – is drawn over the dome, so the dome itself can be coarse.
     */
    static void domeColor(int sky, double x, double y, double z, Ctx c, float[] o) {
        double el = Math.toDegrees(Math.asin(clampD(y, -1, 1)));
        grad(el, o, DOME[sky]);
        // the light around the sky's object goes where the player moved the object: asked the other way round
        double hx = x, hy = y, hz = z;
        if (heroKind == HERO_OWN && (heroDAz != 0 || heroDEl != 0)) {
            double h = Math.sqrt(x * x + z * z);
            double az = Math.atan2(x, -z) - heroDAz, e = Math.atan2(y, h) - heroDEl, ce = Math.cos(e);
            hx = ce * Math.sin(az);
            hy = Math.sin(e);
            hz = -ce * Math.cos(az);
        }
        switch (sky) {
            case 0 -> { // Błękit: lighter around the real sun, an orange glow at sunrise and sunset
                double low = 1 - Math.min(1, Math.abs(c.sy) * 3);
                addRgb(o, 0xFFF4D6, (float) (around(x, y, z, c.sx, c.sy, c.sz, 0.45) * 0.2));
                addRgb(o, 0x9CC8FF, (float) (around(x, y, z, c.sx, c.sy, c.sz, 0.8) * 0.12));
                addRgb(o, 0xFF9A4A, (float) (around(x, y, z, c.sx, c.sy, c.sz, 0.9) * low * 0.6 * (1 - Math.min(1, Math.max(0, el / 35)))));
            }
            case 1 -> { // Zachód słońca: fire around the sun; opposite it a rosy band over the blue shadow of the earth
                double sun = around(hx, hy, hz, SUNSET_X, SUNSET_Y, SUNSET_Z, 1.0);
                mixRgb(o, 0xFF8A2A, (float) (sun * Math.max(0, 1 - Math.max(0, el) / 30)) * 0.85f);
                addRgb(o, 0xFFD36B, (float) (around(hx, hy, hz, SUNSET_X, SUNSET_Y, SUNSET_Z, 0.4) * 0.5));
                double far = around(hx, hy, hz, -SUNSET_X, SUNSET_Y, -SUNSET_Z, 1.3);
                mixRgb(o, 0x4A4486, (float) (far * 0.5 * Math.max(0, 1 - Math.abs(el - 2) / 6)));
                addRgb(o, 0xE890A8, (float) (far * 0.28 * Math.max(0, 1 - Math.abs(el - 11) / 8)));
            }
            case 4 -> addRgb(o, 0x1FAF7A, (float) (Math.max(0, -z) * Math.max(0, 1 - el / 40) * 0.28)); // a green glow over the north
            case 5 -> addRgb(o, 0xFF4A10, (float) (around(hx, hy, hz, HELL[0], HELL[1], HELL[2], 0.9) * 0.22));
            case 7 -> addRgb(o, 0x6A3CC8, (float) (around(hx, hy, hz, BH_X, BH_Y, BH_Z, 0.55) * 0.35));
            case 8 -> addRgb(o, 0x5B7BB8, (float) (around(hx, hy, hz, EC_X, EC_Y, EC_Z, 0.55) * 0.35));
            case 9 -> addRgb(o, 0xFF7A4A, (float) (around(hx, hy, hz, RETRO_X, RETRO_Y, RETRO_Z, 0.55) * 0.4 * Math.max(0, 1 - el / 25)));
            case 10 -> { // Mgławica: its big clouds, teal and magenta with golden edges and dark lanes of dust
                double wx = fbm(x * 1.5 + 4, y * 1.5, z * 1.5, 3) - 0.5, wy = fbm(x * 1.5, y * 1.5 + 7, z * 1.5, 3) - 0.5;
                double n = fbm(x * 2.2 + wx * 1.6, y * 2.2 + wy * 1.6, z * 2.2, 5), m = fbm(x * 2.0 + 13 + wy, y * 2.0, z * 2.0 + wx, 5);
                float a = (float) smooth(0.4, 0.75, n), b = (float) smooth(0.43, 0.78, m);
                addRgb(o, 0x2EC4B6, a * 0.72f);
                addRgb(o, 0xE94BA5, b * 0.68f);
                addRgb(o, 0x5A78F0, (float) (smooth(0.5, 0.7, fbm(x * 1.4 + 31, y * 1.4, z * 1.4 + 5, 3)) * 0.3));
                addRgb(o, 0xFFC86A, (float) (smooth(0.66, 0.8, n) * smooth(0.56, 0.75, m)) * 0.6f);
                mixRgb(o, 0x02060C, (float) smooth(0.55, 0.75, fbm(x * 5 + 3, y * 5, z * 5, 3)) * 0.35f);
            }
            case 11 -> addRgb(o, 0xB0101A, (float) (around(hx, hy, hz, BM_X, BM_Y, BM_Z, 0.6) * 0.4));
            case 12 -> {
                addRgb(o, 0xFFD27A, (float) (around(hx, hy, hz, GOLD_X, GOLD_Y, GOLD_Z, 0.5) * 0.38));
                addRgb(o, 0xFF8A2A, (float) (around(hx, hy, hz, GOLD_X, GOLD_Y, GOLD_Z, 0.9) * 0.18 * Math.max(0, 1 - el / 30)));
            }
            case 13 -> addRgb(o, 0xFFE6A8, (float) (around(hx, hy, hz, DAWN_X, DAWN_Y, DAWN_Z, 0.5) * 0.4));
            case 15 -> addRgb(o, 0xFFFFFF, (float) (around(hx, hy, hz, ICE_SUN[0], ICE_SUN[1], ICE_SUN[2], 0.6) * 0.2));
            case 16 -> { // Burza: heavy clouds painted on the dome (it turns as a whole: they drift), pale where they tear
                double n = fbm(x * 1.7, y * 2.3, z * 1.7, 3), mass = fbm(x * 1.1 + 9, y * 1.5, z * 1.1, 3);
                float cloud = (float) smooth(0.4, 0.62, n) * (float) Math.min(1, Math.max(0, (el + 4) / 12));
                mixRgb(o, 0x0C0E12, cloud * 0.8f);
                mixRgb(o, 0x07080B, (float) smooth(0.5, 0.72, mass) * 0.45f);
                addRgb(o, 0x7A8C99, (float) (smooth(0.55, 0.62, n) * (1 - smooth(0.62, 0.7, n))) * 0.45f);
                addRgb(o, 0x6E5A8A, (float) (around(x, y, z, 0.7, 0.3, -0.6, 0.6) * 0.15));
            }
            case 17 -> addRgb(o, 0xC6FF4A, (float) (around(hx, hy, hz, TOXIC_SUN[0], TOXIC_SUN[1], TOXIC_SUN[2], 0.7) * 0.2));
            case 19 -> {
                addRgb(o, 0xB45CFF, (float) (around(hx, hy, hz, AL_X, AL_Y, AL_Z, 0.8) * 0.18));
                addRgb(o, 0xFF9A7A, (float) (around(x, y, z, ALIEN_SUNS[0], ALIEN_SUNS[1], ALIEN_SUNS[2], 0.7) * 0.3 * Math.max(0, 1 - el / 25)));
            }
            case 21 -> addRgb(o, 0xFFD9B0, (float) (around(hx, hy, hz, CHERRY_X, CHERRY_Y, CHERRY_Z, 0.5) * 0.38));
            case 24 -> { // Planeta pierścieni: a pink glow low in the west, violet light around the planet
                addRgb(o, 0xFF6ADC, (float) (around(x, y, z, RINGW_GLOW[0], RINGW_GLOW[1], RINGW_GLOW[2], 0.9) * 0.32 * Math.max(0, 1 - el / 26)));
                aimHero(24);
                addRgb(o, 0x7A44D8, (float) (around(hx, hy, hz, HX, HY, HZ, 0.75) * 0.28));
            }
            case 25 -> { // Wschód księżyca: the moon lights the haze around it
                aimHero(25);
                addRgb(o, 0xBFD6F0, (float) (around(hx, hy, hz, HX, HY, HZ, 0.55) * 0.42));
                addRgb(o, 0x8AA8D0, (float) (around(hx, hy, hz, HX, HY, HZ, 1.2) * 0.12 * Math.max(0, 1 - el / 30)));
            }
            case 26 -> { // Kometa: a faint blue light around the comet's head
                aimHero(26);
                addRgb(o, 0x4A6AD0, (float) (around(hx, hy, hz, HX, HY, HZ, 0.8) * 0.2));
            }
            case 27 -> { // Fioletowa zorza: swirls of pink and violet painted on the dome (it turns: they flow)
                double n = fbm(x * 1.5 + 3, y * 2.6, z * 1.5, 4), m = fbm(x * 2.2 + 11, y * 1.6, z * 2.2 + 5, 3);
                float fade = (float) Math.max(0, 1 - Math.max(0, el) / 70);
                addRgb(o, 0xFF4ACD, (float) (smooth(0.45, 0.72, n) * 0.36 * fade));
                addRgb(o, 0x8A3CFF, (float) (smooth(0.48, 0.75, m) * 0.3 * fade));
                mixRgb(o, 0x10021C, (float) (smooth(0.56, 0.74, fbm(x * 4 + 7, y * 4, z * 4, 3)) * 0.3));
            }
            case 23 -> { // Neon: cyan on one side, magenta on the other
                float side = (float) (0.5 + 0.5 * x / Math.max(1e-6, Math.sqrt(x * x + z * z)));
                float low = (float) Math.max(0, 1 - Math.max(0, el) / 14);
                addRgb(o, 0x00C8FF, low * side * 0.85f);
                addRgb(o, 0xFF1AC8, low * (1 - side) * 0.85f);
                addRgb(o, 0x7A2AFF, (float) Math.max(0, 1 - Math.abs(el - 18) / 14) * 0.18f);
            }
            default -> {
            }
        }
    }

    /** The spot of a sky's big object without the player's moving – the dome's own light around it is moved by domeColor. */
    private static double HX, HY, HZ;

    private static void aimHero(int sky) {
        double ce = Math.cos(Math.toRadians(HERO_SPOT[sky][1]));
        HX = ce * Math.sin(Math.toRadians(HERO_SPOT[sky][0]));
        HY = Math.sin(Math.toRadians(HERO_SPOT[sky][1]));
        HZ = -ce * Math.cos(Math.toRadians(HERO_SPOT[sky][0]));
    }

    private static final double[] RINGW_GLOW = dir(250, 2);

    // fixed bodies of the fixed-look skies (unit directions)
    private static final double[] SUNSET = dir(270, 3), BH = dir(200, 32), EC = dir(150, 42), RETRO = dir(180, 11), BM = dir(100, 24);
    private static final double[] GOLD = dir(250, 8), DAWN = dir(90, 4), AL = dir(60, 30), CHERRY = dir(240, 10);
    private static final double SUNSET_X = SUNSET[0], SUNSET_Y = SUNSET[1], SUNSET_Z = SUNSET[2];
    private static final double BH_X = BH[0], BH_Y = BH[1], BH_Z = BH[2];
    private static final double EC_X = EC[0], EC_Y = EC[1], EC_Z = EC[2];
    private static final double RETRO_X = RETRO[0], RETRO_Y = RETRO[1], RETRO_Z = RETRO[2];
    private static final double BM_X = BM[0], BM_Y = BM[1], BM_Z = BM[2];
    private static final double GOLD_X = GOLD[0], GOLD_Y = GOLD[1], GOLD_Z = GOLD[2];
    private static final double DAWN_X = DAWN[0], DAWN_Y = DAWN[1], DAWN_Z = DAWN[2];
    private static final double AL_X = AL[0], AL_Y = AL[1], AL_Z = AL[2];
    private static final double CHERRY_X = CHERRY[0], CHERRY_Y = CHERRY[1], CHERRY_Z = CHERRY[2];

    /** A direction from an azimuth (0 = north, 90 = east) and an elevation, both in degrees. */
    static double[] dir(double azDeg, double elDeg) {
        double az = Math.toRadians(azDeg), el = Math.toRadians(elDeg);
        return new double[] {Math.cos(el) * Math.sin(az), Math.sin(el), -Math.cos(el) * Math.cos(az)};
    }

    /**
     * The night sky of the milky-way skies (Gwiaździsta noc, Galaktyka, Ametyst) turns around a pole that stands 42°
     * over the south instead of the game's own axis along the ground: what lies near that pole never sets, so the
     * bright core of the milky way is in the sky at every hour instead of under the horizon half of the day.
     * Everything of those skies is laid out around the south point (+z) and lifted by this tilt when it is drawn;
     * elsewhere the tilt is off (1, 0). POLE_TURN: where the turning stands at noon.
     */
    private static final double POLE_C = Math.cos(Math.toRadians(42)), POLE_S = Math.sin(Math.toRadians(42)), POLE_TURN = -1.339;
    private static double tiltC = 1, tiltS = 0;

    /** From here on the night sky turns around the lifted pole; returns the turn to hand back to {@link #poleOff}. */
    private static double poleOn(Ctx c) {
        double turn = c.turn;
        c.turn += POLE_TURN;
        tiltC = POLE_C;
        tiltS = POLE_S;
        return turn;
    }

    private static void poleOff(Ctx c, double turn) {
        c.turn = turn;
        tiltC = 1;
        tiltS = 0;
    }

    /** The milky way before the tilt: a great circle through the pole, its core 24° from it. */
    private static final double[] BAND_N = {0, 1, 0};
    private static final double[] GAL_CORE = {Math.sin(Math.toRadians(24)), 0, Math.cos(Math.toRadians(24))};

    // ───────────── what stands on each sky ─────────────

    private static void extras(int sky, Ctx c, Frame f) {
        boolean dayLook = daySky(sky);
        float clear = 1f - c.rain;
        // stars come out at night over a day sky (and stay for the night skies)
        float stars = (dayLook ? (c.darkenAtNight ? 1f - c.day : 0f) : 1f) * clear;
        // how much daylight a day sky has left: its sun, its rays, the colour of its clouds
        float light = dayLook && c.darkenAtNight ? c.day : 1f;
        switch (sky) {
            case 0 -> blueSky(f, c, stars, light, clear);
            case 1 -> sunsetSky(f, c, stars, light, clear);
            case 2 -> starrySky(f, c, stars);
            case 3 -> galaxySky(f, c, stars);
            case 4 -> {
                stars(f, c, 9, 1700, 20, 0.9f * stars, 0xE8FFF6, 0.002, 0);
                heroSlot(f, c, 4);
                aurora(f, c, 1f - c.rain * 0.6f, 4, 0);
            }
            case 5 -> hellSky(f, c);
            case 6 -> spaceSky(f, c, stars);
            case 7 -> {
                stars(f, c, 11, 2000, 22, stars, 0xFFFFFF, 0.002, 0);
                if (heroBegin(f, c, 7)) blackHole(f, c);
                heroEnd(f);
            }
            case 8 -> {
                stars(f, c, 12, 300, 10, 0.9f * stars, 0xFFFFFF, 0.0024, 8);
                if (heroBegin(f, c, 8)) eclipse(f, c);
                heroEnd(f);
            }
            case 9 -> retroSky(f, c, stars);
            case 10 -> nebulaSky(f, c, stars);
            case 11 -> bloodSky(f, c, stars);
            case 12 -> goldenSky(f, c, stars, light, clear);
            case 13 -> dawnSky(f, c, stars, light, clear);
            case 14 -> pastelSky(f, c, stars, light, clear);
            case 15 -> icySky(f, c, stars, light, clear);
            case 16 -> stormSky(f, c);
            case 17 -> toxicSky(f, c);
            case 18 -> oceanSky(f, c);
            case 19 -> alienSky(f, c, stars);
            case 20 -> rainbowSky(f, c, stars, light, clear);
            case 21 -> cherrySky(f, c, stars, light, clear);
            case 22 -> amethystSky(f, c, stars);
            case 23 -> neonSky(f, c, stars);
            case 24 -> ringworldSky(f, c, stars);
            case 25 -> moonriseSky(f, c, stars);
            case 26 -> cometSky(f, c, stars);
            default -> violetSky(f, c, stars);
        }
    }

    /** The colour of a cloud by day and what is left of it at night (a dark blue shape against the stars). */
    private static int dusk(int rgb, float light) {
        return light >= 0.999f ? rgb : mixRgb(mulRgb(mixRgb(rgb, 0x4A5A86, 0.5f), 0.2f), rgb, light);
    }

    // 0 Błękit: the real sun and moon, thin clouds high up, a bank of far clouds along the horizon
    private static void blueSky(Frame f, Ctx c, float stars, float light, float clear) {
        stars(f, c, 1, 1400, 14, 0.9f * stars, 0xFFFFFF, 0.002, 0);
        // sunrise and sunset warm the sun and everything it lights
        float low = 1f - Math.min(1f, (float) Math.abs(c.sy) * 3f);
        if (-c.sy > -0.2) realMoon(f, c, -c.sx, -c.sy, -c.sz, 0.036, (1f - c.rain * 0.7f) * clamp((float) -c.sy * 5f + 1f, 0f, 1f));
        if (c.sy > -0.2) {
            float a = (1f - c.rain * 0.8f) * clamp((float) c.sy * 5f + 1f, 0f, 1f);
            sun(f, c, c.sx, c.sy, c.sz, 0.04, mixRgb(0xFFFBEA, 0xFFE2B0, low), mixRgb(0xFFEEC0, 0xFF9C4E, low), a, 1f);
        }
        heroSlot(f, c, 0);
        int top = dusk(mixRgb(0xFFFFFF, 0xFFD9B8, low * 0.6f), light), bottom = dusk(mixRgb(0xC9D9EE, 0xE0907A, low * 0.7f), light);
        drawPuffsTinted(f, c, puffs(2), (0.55f + 0.45f * light) * (1f - c.rain * 0.5f), c.t * 0.0011, top);
        drawClouds(f, c, puffs(3), c.t * 0.0007, 0.6f + 0.4f * light, dusk(mixRgb(0xF3F7FF, 0xFFC9A8, low * 0.6f), light), top, bottom, 0xFFD9A0, c.sx, c.sy, c.sz, low * light);
    }

    // 1 Zachód słońca: the sun half under the horizon, shafts of light, long clouds lit from below
    private static void sunsetSky(Frame f, Ctx c, float stars, float light, float clear) {
        stars(f, c, 2, 1000, 12, 0.6f * Math.max(stars, 0.4f) * clear, 0xFFE6F0, 0.002, 22);
        float sunA = light * (1f - c.rain * 0.7f);
        if (heroBegin(f, c, 1)) {
            sunRays(f, c, SUNSET_X, SUNSET_Y, SUNSET_Z, 0xFFC680, 0.15f * sunA, 11, 0.09 * Math.PI, 0.91 * Math.PI, 1.05, 31);
            pillar(f, SUNSET_X, SUNSET_Y, SUNSET_Z, 0.05, 0.3, 0xFFD890, 0.3f * sunA);
            sun(f, c, SUNSET_X, SUNSET_Y, SUNSET_Z, 0.072, 0xFFF3C4, 0xFF8A38, sunA, 0.5f);
        }
        heroEnd(f);
        drawClouds(f, c, puffs(4), c.t * 0.0009, 0.9f - c.rain * 0.3f, dusk(0x6A3A6E, light), dusk(0x3C2654, light), dusk(0xFF9A52, light), 0xFFE0A0, SUNSET_X, SUNSET_Y, SUNSET_Z, light);
    }

    // 2 Gwiaździsta noc: the milky way with its dust lanes, clusters, a thin moon, shooting stars
    private static void starrySky(Frame f, Ctx c, float stars) {
        double turn = poleOn(c);
        drawPuffs(f, c, puffs(0), stars, c.turn, 0, 6, 1, 0.2f, -0.05);
        bandStars(f, c, 4, 1300, 0.85f * stars, 0xDDE6FF);
        drawPuffs(f, c, puffs(1), stars, c.turn, 0, 6, 1, 0f, -0.05);
        stars(f, c, 3, 1700, 22, stars, 0xFFFFFF, 0.002, 0);
        poleOff(c, turn);
        if (heroBegin(f, c, 2)) crescent(f, STARRY_MOON[0], STARRY_MOON[1], STARRY_MOON[2], 0.03, -0.5, 0xFFF6DC, 0x26334F, 1f - c.rain * 0.7f);
        heroEnd(f);
        shootingStar(f, c, 6.0, 5, 0, stars);
    }

    // 3 Galaktyka: a bright milky way in violet, pink and cyan with a warm core, and a spiral galaxy turning slowly
    private static void galaxySky(Frame f, Ctx c, float stars) {
        double turn = poleOn(c);
        drawPuffs(f, c, puffs(5), stars, c.turn, 0, 6, 1, 0.18f, -0.05);
        bandStars(f, c, 7, 1300, 0.9f * stars, 0xFFE9FF);
        drawPuffs(f, c, puffs(6), stars, c.turn, 0, 6, 1, 0f, -0.05);
        stars(f, c, 6, 1400, 16, stars, 0xFFFFFF, 0.002, 0);
        if (heroBegin(f, c, 3)) spiralGalaxy(f, c, stars);
        heroEnd(f);
        poleOff(c, turn);
        shootingStar(f, c, 6.0, 8, 0, stars);
    }

    // 6 Kosmos: a ringed giant with its storms and a moon going round it, far nebulae, a second moon
    private static void spaceSky(Frame f, Ctx c, float stars) {
        drawPuffs(f, c, puffs(7), 1f, 0, c.t * 0.0006, 6, 1, 0.3f, -0.05);
        stars(f, c, 10, 1800, 20, stars, 0xFFFFFF, 0.002, 0);
        if (heroBegin(f, c, 6)) planet(f, c);
        heroEnd(f);
        board(SPACE_MOON[0], SPACE_MOON[1], SPACE_MOON[2], 0.4);
        glow(f, 0, 0, 0.07, 0xBFC8DA, 0.2f, 16, 3);
        play(f, sprite(SPR_GREY_MOON), 0, 0, 0.02, 1f);
        shootingStar(f, c, 9.0, 31, 0, stars * 0.8f);
    }

    // 9 Retro: the striped sun sinking behind neon mountains, its stripes running down
    private static void retroSky(Frame f, Ctx c, float stars) {
        stars(f, c, 13, 800, 10, 0.85f * stars, 0xFFE0FF, 0.002, 18);
        if (heroBegin(f, c, 9)) retroSun(f, c);
        heroEnd(f);
        retroPeaks(f, c);
        shootingStar(f, c, 7.0, 77, 1, stars);
    }

    // 10 Mgławica: clouds of gas drifting in layers, young stars among them and a ring nebula
    private static void nebulaSky(Frame f, Ctx c, float stars) {
        // the far clouds are on the dome, which turns; nearer gas, dark dust and bright wisps drift across it faster,
        // each layer at its own pace
        drawPuffs(f, c, puffs(8), 1f, 0, c.t * 0.002, 6, 1, 0.3f, -0.05);
        stars(f, c, 14, 1300, 18, stars, 0xFFFFFF, 0.002, 0);
        drawPuffs(f, c, puffs(20), 1f, 0, c.t * 0.0028, 6, 1, 0f, -0.05);
        drawPuffs(f, c, puffs(9), 1f, 0, c.t * 0.0036, 6, 1, 0.45f, -0.05);
        if (heroBegin(f, c, 10)) ringNebula(f, c);
        heroEnd(f);
        shootingStar(f, c, 6.0, 15, 0, stars);
    }

    // 11 Krwawy księżyc: a huge red moon with its seas and craters, a glow that breathes, mist drifting across
    private static void bloodSky(Frame f, Ctx c, float stars) {
        stars(f, c, 16, 1500, 16, 0.8f * stars, 0xFFB0B0, 0.002, 0);
        if (heroBegin(f, c, 11)) bloodMoon(f, c);
        heroEnd(f);
    }

    // 12 Złota godzina: a low golden sun, shafts of light, warm clouds, dust glittering in the air
    private static void goldenSky(Frame f, Ctx c, float stars, float light, float clear) {
        stars(f, c, 17, 1200, 12, 0.8f * stars, 0xFFFFFF, 0.002, 10);
        float sunA = light * (1f - c.rain * 0.8f);
        if (heroBegin(f, c, 12)) {
            sunRays(f, c, GOLD_X, GOLD_Y, GOLD_Z, 0xFFF0B0, 0.3f * sunA, 13, 0.04 * Math.PI, 0.96 * Math.PI, 1.15, 41);
            sun(f, c, GOLD_X, GOLD_Y, GOLD_Z, 0.058, 0xFFFDEA, 0xFF9A2A, sunA, 1f);
        }
        heroEnd(f);
        drawClouds(f, c, puffs(10), c.t * 0.0008, 0.85f - c.rain * 0.3f, dusk(0xE9B27A, light), dusk(0xB57B58, light), dusk(0xFFE9B0, light), 0xFFF4D0, GOLD_X, GOLD_Y, GOLD_Z, light);
        dust(f, c, 0, 150, GOLD_X, GOLD_Y, GOLD_Z, 0xFFF6C8, sunA);
    }

    // 13 Świt: the sun coming up under a pillar of light, pink clouds, the last stars and a pale moon, birds far away
    private static void dawnSky(Frame f, Ctx c, float stars, float light, float clear) {
        stars(f, c, 18, 1200, 12, Math.max(0.8f * stars, 0.3f * clear), 0xFFFFFF, 0.002, 26);
        crescent(f, DAWN_MOON[0], DAWN_MOON[1], DAWN_MOON[2], 0.026, 0.9, 0xFFFFFF, 0xA9B8DE, (0.55f + 0.45f * (1f - light)) * clear);
        float sunA = light * (1f - c.rain * 0.8f);
        if (heroBegin(f, c, 13)) {
            sunRays(f, c, DAWN_X, DAWN_Y, DAWN_Z, 0xFFE2C0, 0.13f * sunA, 10, 0.1 * Math.PI, 0.9 * Math.PI, 0.9, 51);
            pillar(f, DAWN_X, DAWN_Y, DAWN_Z, 0.045, 0.36, 0xFFE9C8, 0.4f * sunA);
            sun(f, c, DAWN_X, DAWN_Y, DAWN_Z, 0.052, 0xFFF9E4, 0xFFBE86, sunA, 0.5f);
        }
        heroEnd(f);
        drawClouds(f, c, puffs(11), c.t * 0.0008, 0.85f - c.rain * 0.3f, dusk(0xE9A6BE, light), dusk(0x9A86C4, light), dusk(0xFFD9B8, light), 0xFFF0D0, DAWN_X, DAWN_Y, DAWN_Z, light);
        birds(f, c, 0.8f * sunA);
    }

    // 14 Pastele: cotton-candy clouds, a big pale moon, soft lights floating up, glitter
    private static void pastelSky(Frame f, Ctx c, float stars, float light, float clear) {
        stars(f, c, 19, 1200, 12, 0.8f * stars, 0xFFFFFF, 0.002, 10);
        if (heroBegin(f, c, 14)) {
            board(PASTEL_MOON[0], PASTEL_MOON[1], PASTEL_MOON[2], 0.3);
            glow(f, 0, 0, 0.36, 0xFFFFFF, 0.2f * clear, 20, 4);
            play(f, sprite(SPR_PASTEL_MOON), 0, 0, 0.1, (0.78f + 0.22f * (1f - light)) * clear);
        }
        heroEnd(f);
        drawClouds(f, c, puffs(12), c.t * 0.001, 0.9f - c.rain * 0.3f, dusk(0xFFE6F2, light), dusk(0xFFFFFF, light), dusk(0xE9A6DC, light), 0xFFFFFF, 0, 1, 0, 0f);
        bokeh(f, c, light * clear);
        sparkles(f, c, 20, 90, 0xFFFFFF, 0.75f * light, 0.009);
    }

    // 15 Lodowe: a cold sun inside a halo with two sun dogs, an icy aurora, diamond dust in the air
    private static void icySky(Frame f, Ctx c, float stars, float light, float clear) {
        stars(f, c, 21, 1200, 12, 0.8f * stars, 0xE6F8FF, 0.002, 10);
        aurora(f, c, (0.34f + 0.3f * (1f - light)) * (1f - c.rain * 0.6f), 2, 1);
        if (heroBegin(f, c, 15)) iceSun(f, c, light * (1f - c.rain * 0.8f));
        heroEnd(f);
        sparkles(f, c, 22, 150, 0xFFFFFF, 0.95f * (0.5f + 0.5f * light), 0.011);
    }

    // 16 Burza: forked lightning that lights the clouds from inside, flickers far away, rain hanging under the clouds
    private static void stormSky(Frame f, Ctx c) {
        heroSlot(f, c, 16);
        sheetLightning(f, c);
        // low clouds racing under the rest, lit from inside when the lightning strikes near them
        aim(strikeAz(c.t), 24);
        drawClouds(f, c, puffs(19), c.t * 0.011, 0.85f, 0x1B2028, 0x39434F, 0x0C0E12, 0xDCE6FF, px, py, pz, strike(c.t - strikeAt(c.t)));
        rainVeils(f, c);
        bolt(f, c);
    }

    // 17 Toksyczne: a sick green sun sending out rings, glowing spores, bubbles rising out of the haze
    private static void toxicSky(Frame f, Ctx c) {
        if (heroBegin(f, c, 17)) toxicSun(f, c);
        heroEnd(f);
        drawPuffs(f, c, puffs(13), 0.9f, 0, c.t * 0.004, 6, 2, 0.5f, -0.05);
        spores(f, c);
        bubbles(f, c, 0xD8FF7A, 0xA8E61D, 0.55f);
    }

    // 18 Głębia oceanu: shafts of light from the surface, rays gliding overhead, a shoal of fish, bubbles, drifting specks
    private static void oceanSky(Frame f, Ctx c) {
        oceanSurface(f, c);
        heroSlot(f, c, 18);
        oceanRays(f, c);
        mantas(f, c);
        shoal(f, c);
        motes(f, c);
        bubbles(f, c, 0xE6FBFF, 0x8FD8F0, 0.4f);
    }

    // 19 Obca planeta: two moons, the rings of a giant across the sky, two suns setting together
    private static void alienSky(Frame f, Ctx c, float stars) {
        stars(f, c, 23, 1200, 14, stars, 0xE6FFFF, 0.002, 0);
        alienRing(f, c);
        alienSuns(f, c);
        if (heroBegin(f, c, 19)) {
            board(AL_X, AL_Y, AL_Z, -0.25);
            glow(f, 0, 0, 0.42, 0xA6F5D0, 0.2f, 24, 4);
            play(f, sprite(SPR_ALIEN_MOON), 0, 0, 0.17, 1f);
        }
        heroEnd(f);
        board(ALIEN_MOON2[0], ALIEN_MOON2[1], ALIEN_MOON2[2], 0.5);
        glow(f, 0, 0, 0.17, 0xFFB080, 0.25f, 16, 3);
        play(f, sprite(SPR_RUST_MOON), 0, 0, 0.066, 1f);
        fireflies(f, c, 0x9CFFE0, 0.8f);
    }

    // 20 Tęcza: a double rainbow after the rain, a brighter sky inside it, clouds, drops glittering
    private static void rainbowSky(Frame f, Ctx c, float stars, float light, float clear) {
        stars(f, c, 24, 1200, 12, 0.8f * stars, 0xFFFFFF, 0.002, 10);
        rainbow(f, c, light * (1f - c.rain * 0.3f), 90, -12, 0.42f);
        heroSlot(f, c, 20);
        sun(f, c, RAINBOW_SUN[0], RAINBOW_SUN[1], RAINBOW_SUN[2], 0.042, 0xFFFDF0, 0xFFE9B0, light * (1f - c.rain * 0.8f), 1f);
        drawClouds(f, c, puffs(14), c.t * 0.0009, 0.9f - c.rain * 0.3f, dusk(0xF7FAFF, light), dusk(0xFFFFFF, light), dusk(0xB9CCE4, light), 0xFFFFFF, 0, 1, 0, 0f);
        sparkles(f, c, 28, 70, 0xFFFFFF, 0.6f * light * clear, 0.008);
    }

    // 21 Wiśniowe: petals falling in gusts, near and far, pink clouds around a soft sun
    private static void cherrySky(Frame f, Ctx c, float stars, float light, float clear) {
        stars(f, c, 25, 1200, 12, 0.8f * stars, 0xFFF0F6, 0.002, 10);
        float sunA = light * (1f - c.rain * 0.8f);
        if (heroBegin(f, c, 21)) {
            sunRays(f, c, CHERRY_X, CHERRY_Y, CHERRY_Z, 0xFFE3E0, 0.1f * sunA, 9, 0.1 * Math.PI, 0.9 * Math.PI, 0.85, 61);
            sun(f, c, CHERRY_X, CHERRY_Y, CHERRY_Z, 0.05, 0xFFF6E8, 0xFFB8A6, sunA, 0.6f);
        }
        heroEnd(f);
        drawClouds(f, c, puffs(15), c.t * 0.0009, 0.85f - c.rain * 0.3f, dusk(0xFFC6DC, light), dusk(0xB07AB8, light), dusk(0xFFE9E0, light), 0xFFF4E0, CHERRY_X, CHERRY_Y, CHERRY_Z, light);
        petals(f, c, 0.5f + 0.5f * light);
    }

    // 22 Ametyst: a violet milky way, a moon cut like a gem, crystals hanging in the sky and flashing
    private static void amethystSky(Frame f, Ctx c, float stars) {
        double turn = poleOn(c);
        drawPuffs(f, c, puffs(16), stars, c.turn, 0, 6, 1, 0.2f, -0.05);
        bandStars(f, c, 29, 1200, 0.8f * stars, 0xF0DDFF);
        stars(f, c, 26, 1600, 18, stars, 0xF0DDFF, 0.002, 0);
        poleOff(c, turn);
        if (heroBegin(f, c, 22)) gemMoon(f, c);
        heroEnd(f);
        turn = poleOn(c);
        crystals(f, c);
        poleOff(c, turn);
    }

    // 23 Neon: a grid of light running across the sky, glowing lines along the horizon, a neon sign, beams sweeping
    private static void neonSky(Frame f, Ctx c, float stars) {
        stars(f, c, 27, 700, 8, 0.8f * stars, 0xE0F8FF, 0.002, 14);
        neonGrid(f, c);
        neonBeams(f, c);
        if (heroBegin(f, c, 23)) neonGlobe(f, c);
        heroEnd(f);
        neonLines(f, c);
    }

    private static final double[] STARRY_MOON = dir(196, 15), DAWN_MOON = dir(118, 25), SPACE_MOON = dir(300, 52), PASTEL_MOON = dir(44, 25);
    private static final double[] ALIEN_MOON2 = dir(114, 40), RAINBOW_SUN = dir(270, 28);

    // ───────────── 24 Planeta pierścieni, 25 Wschód księżyca, 26 Kometa, 27 Fioletowa zorza ─────────────

    // 24 Planeta pierścieni: a violet night, curtains of pink light low along the horizon, a giant ringed planet
    private static void ringworldSky(Frame f, Ctx c, float stars) {
        stars(f, c, 30, 1500, 24, stars, 0xF4E6FF, 0.002, 0);
        aurora(f, c, 0.95f * (1f - c.rain * 0.6f), quality <= Look.MEDIUM ? 2 : 3, 2);
        heroSlot(f, c, 24);
        sparkles(f, c, 30, quality == Look.LOW ? 12 : 70, 0xFFE0FF, 0.7f * stars, 0.009);
        shootingStar(f, c, 6.5, 91, 1, stars);
    }

    // 25 Wschód księżyca: a giant moon rising out of the haze, silver clouds sailing past it, a cold night
    private static void moonriseSky(Frame f, Ctx c, float stars) {
        stars(f, c, 31, 1500, 16, 0.85f * stars, 0xE8F0FF, 0.002, 5);
        heroSlot(f, c, 25);
        heroAim(25);
        drawPuffsTinted(f, c, puffs(22), 0.5f * (1f - c.rain * 0.4f), c.t * 0.0013, 0xC8D8F0);
        drawClouds(f, c, puffs(23), c.t * 0.0011, 0.9f - c.rain * 0.3f, 0x1C2C48, 0x9AB4DA, 0x0E1828, 0xF0F6FF, px, py, pz, 1f);
        shootingStar(f, c, 8.0, 93, 0, stars);
    }

    // 26 Kometa: a great comet with its two tails over a deep violet milky way, meteors falling
    private static void cometSky(Frame f, Ctx c, float stars) {
        double turn = poleOn(c);
        drawPuffs(f, c, puffs(24), stars, c.turn, 0, 6, 1, 0.2f, -0.05);
        bandStars(f, c, 32, 1300, 0.85f * stars, 0xE6E0FF);
        stars(f, c, 33, 1700, 22, stars, 0xFFFFFF, 0.002, 0);
        poleOff(c, turn);
        heroSlot(f, c, 26);
        shootingStar(f, c, 4.5, 95, 0, stars);
        shootingStar(f, c, 11.0, 96, 2, stars);
    }

    // 27 Fioletowa zorza: a magenta sky with waves of pink light rolling across it, twinkling stars, a small blue world
    private static void violetSky(Frame f, Ctx c, float stars) {
        stars(f, c, 34, 1400, 26, stars, 0xFFE6FA, 0.002, 0);
        aurora(f, c, 1.3f * (1f - c.rain * 0.6f), quality == Look.LOW ? 2 : 3, 2);
        heroSlot(f, c, 27);
        sparkles(f, c, 34, quality == Look.LOW ? 20 : 90, 0xFFD6F4, 0.8f * stars, 0.009);
        shootingStar(f, c, 6.0, 97, 1, stars);
    }

    /** The planet's rings in violet, its body in lilac bands (the big ringed planet of any sky). */
    private static final int[] RING_TAN = {0xB8A078, 0xC9B48A, 0xD9C6A0, 0xF2E3BC, 0xD2BC92, 0x8A7A5A, 0xDCCBA6, 0xBBA680, 0xE6D8B8};
    private static final int[] RING_VIOLET = {0x9A80D0, 0xB098E4, 0xCDB8F6, 0xF2E8FF, 0xC6AEEE, 0x5E4E86, 0xDCCCFA, 0xA88ED8, 0xEEE4FF};
    private static int[] ringCols = RING_TAN;
    private static int gBelt = 0xB05A3A, gPole = 0x8E6A58;

    private static void bigSprites(int slot) {
        switch (slot) {
            case SPR_PLANET_V -> {
                gBelt = 0x7A4AC8;
                gPole = 0x5A3A8A;
                globe(26, 12, 1, 0xF6EEFF, 0x08040E, 0xA07ADC, -0.55, 0.45, 0.7, 0.06, 29, 1, 1);
                gBelt = 0xB05A3A;
                gPole = 0x8E6A58;
                hoop(null, 0, 0, 1.36, 1.6, 0.32, 0, argb(0f, 0x12081E), argb(0.36f, 0x12081E), 14, Math.PI * 1.5 - 0.8, Math.PI * 1.5 + 0.8);
                hoop(null, 0, 0, 1.6, 1.78, 0.32, 0, argb(0.36f, 0x12081E), argb(0f, 0x12081E), 14, Math.PI * 1.5 - 0.72, Math.PI * 1.5 + 0.72);
            }
            case SPR_RINGS_BACK_V, SPR_RINGS_FRONT_V -> {
                ringCols = RING_VIOLET;
                if (slot == SPR_RINGS_BACK_V) rings(0, Math.PI);
                else rings(Math.PI, Math.PI * 2);
                ringCols = RING_TAN;
            }
            case SPR_BIG_MOON -> {
                globe(28, 14, 0, 0xFAFAFC, 0x101018, 0xA6ACBA, -0.55, 0.42, 0.72, 0.07, 31, 0.75, 1.5);
                craters(31, 20, 0.025, 0.12, -0.55, 0.42, 0x989EAE, 0xFFFFFF, 0.6);
                craters(37, 16, 0.012, 0.035, -0.55, 0.42, 0x9CA2B2, 0xFFFFFF, 0.5);
                glow(null, -0.3, -0.48, 0.06, 0xFFFFFF, 0.65f, 8, 1);
                for (int i = 0; i < 7; i++) glint(null, -0.3, -0.48, 0.3 + i * 0.9, 0.42, 0.01, 0xFFFFFF, 0.22f);
            }
            case SPR_GIANT -> {
                gBelt = 0xC0502A;
                gPole = 0x7A5A48;
                globe(30, 14, 1, 0xFFF0DC, 0x0C0806, 0xD08A54, -0.55, 0.45, 0.7, 0.05, 41, 1, 1);
                gBelt = 0xB05A3A;
                gPole = 0x8E6A58;
            }
            default -> globe(36, 18, 2, 0xFFFFFF, 0x02040A, 0x0E3A78, -0.55, 0.45, 0.7, 0.04, 51, 1, 1);
        }
    }

    // ───────────── stars ─────────────

    /**
     * The colours stars come in: mostly the sky's own tint (-1), some blue-white, some warm, a few orange and red –
     * each mixed half-way with the tint, so a red or a violet sky keeps its mood.
     */
    private static final int[] STAR_RGB = {-1, -1, -1, -1, -1, -1, -1, -1, -1, -1, 0xC4D6FF, 0xC4D6FF, 0xB4CCFF, 0xDCE6FF, 0xFFF2D2, 0xFFE8BC, 0xFFECC6, 0xFFD6A8, 0xFFC2AC, 0xFFCCB8};
    private static final int[] STAR_PAL = new int[STAR_RGB.length];
    /** The colours a bright star flashes in while it twinkles. */
    private static final int[] TWINKLE_RGB = {0xA8C8FF, 0xFFD6A0, 0xFFB8E8, 0xB8FFF0};

    /** A star field made once: every star a little sprite of its own (a dot, the bigger ones with a soft halo). */
    static final class StarSet {
        int n;
        float[] cx, cy, cz;
        /** The first vertex of each star's sprite in {@link #xyz} (n + 1 entries). */
        int[] first;
        float[] xyz;
        /** Alpha of each vertex of the sprites, 0 … 255. */
        byte[] va;
        /** Per star: its colour (an index into {@link #STAR_RGB}), how bright it is, how it twinkles. */
        byte[] rgb;
        float[] bright, phase, speed, depth;
        /** The handful of bright ones (drawn with a glow and glints): where, how big, their twinkle, their colour. */
        int big;
        float[] bx, by, bz, bsize, bphase;
        byte[] brgb;
    }

    private static final StarSet[] STARS = new StarSet[48];

    /**
     * Stars: `count` of them scattered over the whole sky (seed picks the pattern; half are under the horizon at any
     * time) plus `big` bright ones, turning slowly with the time of day like the game's own; size: the half-width of
     * an average star (unit sphere); only above `minEl` degrees.
     */
    private static void stars(Frame f, Ctx c, int seed, int count, int big, float bright, int tint, double size, double minEl) {
        if (bright <= 0.01f || starK <= 0.01f) return;
        StarSet s = STARS[seed];
        if (s == null) STARS[seed] = s = makeStarSet(seed, count, big, size, null, 0, Math.max(1, count / 260), true);
        drawStars(f, c, s, bright, tint, minEl, c.turn, starsDrawn(s.n));
    }

    /** How many of a star set's stars are drawn: fewer with fewer stars wanted or a lower quality. */
    private static int starsDrawn(int n) {
        return Math.round(n * Math.min(1f, starK) * Math.min(1f, detail));
    }

    /** {x, y, z, size 0…1, phase, warmth} per star. */
    private static StarSet makeStarSet(int seed, int count, int big, double size, double[] bandNormal, double width, int clusters, boolean halos) {
        Random r = new Random(seed * 31L + 17);
        StarSet s = new StarSet();
        s.n = count;
        s.cx = new float[count];
        s.cy = new float[count];
        s.cz = new float[count];
        s.first = new int[count + 1];
        s.rgb = new byte[count];
        s.bright = new float[count];
        s.phase = new float[count];
        s.speed = new float[count];
        s.depth = new float[count];
        float[] xyz = new float[count * 12 * 2];
        byte[] va = new byte[count * 4 * 2];
        int v = 0;
        double[] u = new double[3], w = new double[3];
        // star clusters: the last stars of the set crowd around a few points
        int clustered = bandNormal == null ? Math.min(count / 5, clusters * 26) : 0;
        double[][] centres = new double[Math.max(1, clusters)][];
        for (int k = 0; k < centres.length; k++) centres[k] = normalize(r.nextGaussian(), r.nextGaussian(), r.nextGaussian());
        for (int i = 0; i < count; i++) {
            double x, y, z;
            boolean member = i >= count - clustered;
            if (member) {
                double[] ctr = centres[(i - (count - clustered)) % centres.length];
                double spread = 0.016 + 0.022 * ((i * 7 % 5) / 4.0);
                double[] p = normalize(ctr[0] + r.nextGaussian() * spread, ctr[1] + r.nextGaussian() * spread, ctr[2] + r.nextGaussian() * spread);
                x = p[0];
                y = p[1];
                z = p[2];
            } else {
                while (true) {
                    x = r.nextGaussian();
                    y = r.nextGaussian();
                    z = r.nextGaussian();
                    double l = Math.sqrt(x * x + y * y + z * z);
                    x /= l;
                    y /= l;
                    z /= l;
                    if (bandNormal == null) break;
                    double d = x * bandNormal[0] + y * bandNormal[1] + z * bandNormal[2];
                    if (Math.abs(d) > width * Math.abs(r.nextGaussian())) continue;
                    // clumps and gaps along the band instead of an even strip
                    if (fbm(x * 5 + 3, y * 5 + 1, z * 5, 3) > 0.34 + r.nextDouble() * 0.3) break;
                }
            }
            double m = r.nextDouble();
            m = m * m * m; // most stars faint, a few bright
            if (member) m *= 0.75;
            boolean halo = m > 0.8 && bandNormal == null && halos;
            double half = size * (0.55 + 0.75 * m);
            double rot = r.nextDouble() * Math.PI / 2;
            frame(x, y, z, u, w);
            double c = Math.cos(rot), sn = Math.sin(rot);
            double ax = u[0] * c + w[0] * sn, ay = u[1] * c + w[1] * sn, az = u[2] * c + w[2] * sn;
            double qx = w[0] * c - u[0] * sn, qy = w[1] * c - u[1] * sn, qz = w[2] * c - u[2] * sn;
            if (v + 32 > va.length) {
                va = java.util.Arrays.copyOf(va, va.length * 2);
                xyz = java.util.Arrays.copyOf(xyz, xyz.length * 2);
            }
            s.first[i] = v;
            if (halo) {
                // a soft six-sided halo under the dot
                double hr = half * 3.6;
                for (int k = 0; k < 6; k++) {
                    double a0 = k * Math.PI / 3, a1 = (k + 1) * Math.PI / 3;
                    v = starVertex(xyz, va, v, x, y, z, 150);
                    v = starVertex(xyz, va, v, x + (ax * Math.cos(a0) + qx * Math.sin(a0)) * hr, y + (ay * Math.cos(a0) + qy * Math.sin(a0)) * hr, z + (az * Math.cos(a0) + qz * Math.sin(a0)) * hr, 0);
                    v = starVertex(xyz, va, v, x + (ax * Math.cos(a1) + qx * Math.sin(a1)) * hr, y + (ay * Math.cos(a1) + qy * Math.sin(a1)) * hr, z + (az * Math.cos(a1) + qz * Math.sin(a1)) * hr, 0);
                    v = starVertex(xyz, va, v, x, y, z, 150);
                }
            }
            v = starVertex(xyz, va, v, x - (ax + qx) * half, y - (ay + qy) * half, z - (az + qz) * half, 255);
            v = starVertex(xyz, va, v, x + (ax - qx) * half, y + (ay - qy) * half, z + (az - qz) * half, 255);
            v = starVertex(xyz, va, v, x + (ax + qx) * half, y + (ay + qy) * half, z + (az + qz) * half, 255);
            v = starVertex(xyz, va, v, x - (ax - qx) * half, y - (ay - qy) * half, z - (az - qz) * half, 255);
            s.cx[i] = (float) x;
            s.cy[i] = (float) y;
            s.cz[i] = (float) z;
            s.rgb[i] = (byte) (member ? 10 + r.nextInt(4) : r.nextInt(STAR_RGB.length));
            s.bright[i] = (float) (0.3 + 0.7 * m);
            s.phase[i] = (float) (r.nextDouble() * Math.PI * 2);
            s.speed[i] = (float) (0.9 + r.nextDouble() * 2.6);
            s.depth[i] = (float) (0.16 + r.nextDouble() * 0.42);
        }
        s.first[count] = v;
        s.xyz = java.util.Arrays.copyOf(xyz, v * 3);
        s.va = java.util.Arrays.copyOf(va, v);
        s.big = big;
        s.bx = new float[big];
        s.by = new float[big];
        s.bz = new float[big];
        s.bsize = new float[big];
        s.bphase = new float[big];
        s.brgb = new byte[big];
        for (int i = 0; i < big; i++) {
            double[] p = normalize(r.nextGaussian(), r.nextGaussian(), r.nextGaussian());
            s.bx[i] = (float) p[0];
            s.by[i] = (float) p[1];
            s.bz[i] = (float) p[2];
            s.bsize[i] = (float) (size * (1.5 + 1.3 * r.nextDouble() * r.nextDouble()));
            s.bphase[i] = (float) (r.nextDouble() * Math.PI * 2);
            s.brgb[i] = (byte) (r.nextInt(3) == 0 ? 0 : 10 + r.nextInt(STAR_RGB.length - 10));
        }
        return s;
    }

    private static int starVertex(float[] xyz, byte[] va, int v, double x, double y, double z, int alpha) {
        double l = Math.sqrt(x * x + y * y + z * z);
        xyz[v * 3] = (float) (x / l);
        xyz[v * 3 + 1] = (float) (y / l);
        xyz[v * 3 + 2] = (float) (z / l);
        va[v] = (byte) alpha;
        return v + 1;
    }

    /** Draws a star set turned by `turn` radians around the north–south axis (like the sun), twinkling. */
    private static void drawStars(Frame f, Ctx c, StarSet s, float bright, int tint, double minEl, double turn, int limit) {
        double ca = cs(turn), sa = sn(turn);
        double minY = sn(minEl * RAD);
        for (int i = 0; i < STAR_RGB.length; i++) STAR_PAL[i] = STAR_RGB[i] < 0 ? tint : mixRgb(STAR_RGB[i], tint, tint == 0xFFFFFF ? 0f : 0.45f);
        float[] xyz = s.xyz;
        byte[] va = s.va;
        double t = c.t, tc = tiltC, ts = tiltS;
        // „Migotanie”: how deep the twinkle goes, and how much the bright ones flash in colour
        double deep = Math.min(1.6, twinkleK);
        float hue = 0.3f * Math.max(0f, twinkleK - 0.3f);
        for (int i = 0, n = Math.min(s.n, limit); i < n; i++) {
            double y = (s.cx[i] * sa + s.cy[i] * ca) * tc + s.cz[i] * ts;
            if (y <= minY) continue;
            double wave = sn(t * s.speed[i] + s.phase[i]);
            double tw = 1 - Math.min(0.92, s.depth[i] * deep) * (0.5 + 0.5 * wave);
            double a = bright * s.bright[i] * tw * Math.min(1, (y - minY) * 7);
            if (a < 0.025) continue;
            int a256 = (int) (Math.min(1, a) * 256);
            int rgb = STAR_PAL[s.rgb[i]];
            if (hue > 0 && s.bright[i] > 0.55f) rgb = mixRgb(rgb, TWINKLE_RGB[i & 3], hue * (float) (0.5 + 0.5 * sn(t * s.speed[i] * 0.61 + s.phase[i] * 3)));
            int from = s.first[i], to = s.first[i + 1];
            f.ensure(to - from);
            for (int v = from; v < to; v++) {
                double x0 = xyz[v * 3], y0 = xyz[v * 3 + 1], z0 = xyz[v * 3 + 2], y1 = x0 * sa + y0 * ca;
                f.vertex(x0 * ca - y0 * sa, y1 * tc + z0 * ts, z0 * tc - y1 * ts, ((va[v] & 255) * a256 >> 8) << 24 | rgb);
            }
        }
        for (int i = 0, nb = Math.round(s.big * Math.min(1f, starK)); i < nb; i++) {
            double x = s.bx[i] * ca - s.by[i] * sa, y1 = s.bx[i] * sa + s.by[i] * ca, y = y1 * tc + s.bz[i] * ts;
            if (y <= minY + 0.03) continue;
            double tw = 0.5 + 0.5 * sn(t * 1.7 + s.bphase[i]) * sn(t * 0.63 + s.bphase[i] * 3);
            float a = (float) (bright * Math.min(1, (y - minY - 0.03) * 6) * (1 - Math.min(0.5, 0.22 * deep) * (1 - tw)));
            if (a < 0.05f) continue;
            int rgb = STAR_PAL[s.brgb[i]];
            if (hue > 0) rgb = mixRgb(rgb, TWINKLE_RGB[i & 3], hue * (float) tw);
            brightStar(f, x, y, s.bz[i] * tc - y1 * ts, s.bsize[i], rgb, a, tw);
        }
    }

    /** A bright star: a soft coloured glow, a white heart and four thin glints that breathe with its twinkle. */
    private static void brightStar(Frame f, double x, double y, double z, double size, int rgb, float a, double tw) {
        board(x, y, z, 0);
        glow(f, 0, 0, size * 7.5, rgb, 0.3f * a, 8, 2);
        double len = size * (9.5 + 3.5 * tw);
        glint(f, 0, 0, 0, len, size * 0.5, mixRgb(rgb, 0xFFFFFF, 0.5f), 0.8f * a);
        glint(f, 0, 0, Math.PI / 2, len, size * 0.5, mixRgb(rgb, 0xFFFFFF, 0.5f), 0.8f * a);
        glow(f, 0, 0, size * 2.3, 0xFFFFFF, a, 8, 1);
    }

    /** Extra stars packed along the milky way. */
    private static void bandStars(Frame f, Ctx c, int seed, int count, float bright, int tint) {
        if (bright <= 0.01f) return;
        StarSet s = STARS[seed];
        if (s == null) STARS[seed] = s = makeStarSet(seed, count, 0, 0.0013, BAND_N, 0.16, 0, true);
        if (starK <= 0.01f) return;
        drawStars(f, c, s, bright, tint, -10, c.turn, starsDrawn(s.n));
    }

    // ───────────── suns, moons, clouds, light ─────────────

    /**
     * A sun: a white-hot heart inside a disc with a soft rim, three glows on top of each other that fall off smoothly
     * and two rings of thin rays turning slowly against each other. r: the disc's radius (radians); alpha fades all
     * of it (night, rain); rays 0 … 1: how strong the rays are.
     */
    private static void sun(Frame f, Ctx c, double x, double y, double z, double r, int core, int halo, float alpha, float rays) {
        if (alpha <= 0.01f) return;
        board(x, y, z, 0);
        glow(f, 0, 0, r * 8.5, r * 8.5, 0, halo, halo, 0.2f * alpha, 20, 4);
        glow(f, 0, 0, r * 4, r * 4, 0, mixRgb(halo, core, 0.35f), halo, 0.34f * alpha, 20, 4);
        if (rays > 0.01f) {
            for (int i = 0; i < 9; i++) {
                double ang = i * Math.PI / 9 + c.t * 0.021 + rnd(i, 71) * 0.25;
                double len = r * (4.4 + 2.8 * rnd(i, 72)) * (1 + 0.08 * sn(c.t * 0.6 + i * 1.7));
                glint(f, 0, 0, ang, len, r * 0.15, core, 0.2f * alpha * rays);
            }
            for (int i = 0; i < 7; i++) {
                double ang = i * Math.PI / 7 - c.t * 0.013 + rnd(i, 73) * 0.3;
                double len = r * (2.7 + 1.5 * rnd(i, 74)) * (1 + 0.1 * sn(c.t * 0.83 + i * 2.3));
                glint(f, 0, 0, ang, len, r * 0.2, core, 0.26f * alpha * rays);
            }
        }
        glow(f, 0, 0, r * 2.1, r * 2.1, 0, core, mixRgb(core, halo, 0.6f), 0.75f * alpha, 20, 3);
        ball(f, 0, 0, r, mixRgb(core, 0xFFFFFF, 0.6f), mixRgb(core, halo, 0.25f), alpha, 24);
    }

    /**
     * Shafts of light fanning out from a sun between the angles `from` and `to` (radians, 0 = to the right, counter-
     * clockwise): each one sways a little and brightens and fades in its own slow time. reach: how far they go (radians).
     */
    private static void sunRays(Frame f, Ctx c, double x, double y, double z, int rgb, float alpha, int count, double from, double to, double reach, int seed) {
        if (alpha <= 0.008f) return;
        board(x, y, z, 0);
        for (int i = 0; i < count; i++) {
            double ang = from + (to - from) * (i + 0.5 + 0.38 * sn(c.t * 0.045 + i * 2.1)) / count;
            double len = reach * (0.55 + 0.45 * rnd(i, seed));
            double w = len * (0.04 + 0.06 * rnd(i, seed + 1));
            float a = alpha * (float) (0.3 + 0.7 * (0.5 + 0.5 * sn(c.t * (0.11 + 0.09 * rnd(i, seed + 2)) + i * 1.9)));
            shaft(f, 0, 0, ang, 0.02, len, w * 0.12, w, rgb, a);
        }
    }

    /**
     * A shaft of light on the board from (a, b) outward at `ang`: brightest along its axis at the start, fading along
     * its length and to both sides (w0, w1: its half-width at the start and at the end).
     */
    private static void shaft(Frame f, double a, double b, double ang, double from, double len, double w0, double w1, int rgb, float alpha) {
        if (alpha <= 0.004f) return;
        double c = cs(ang), s = sn(ang);
        double mid = from + (len - from) * 0.45, wm = w0 + (w1 - w0) * 0.45;
        double ax = a + c * from, ay = b + s * from, mx = a + c * mid, my = b + s * mid, fx = a + c * len, fy = b + s * len;
        int bright = argb(alpha, rgb), half = argb(alpha * 0.42f, rgb), off = argb(0, rgb);
        room(f, 16);
        pt(f, ax, ay, bright);
        pt(f, mx, my, half);
        pt(f, mx - s * wm, my + c * wm, off);
        pt(f, ax - s * w0, ay + c * w0, off);
        pt(f, ax, ay, bright);
        pt(f, ax + s * w0, ay - c * w0, off);
        pt(f, mx + s * wm, my - c * wm, off);
        pt(f, mx, my, half);
        pt(f, mx, my, half);
        pt(f, fx, fy, off);
        pt(f, fx - s * w1, fy + c * w1, off);
        pt(f, mx - s * wm, my + c * wm, off);
        pt(f, mx, my, half);
        pt(f, mx + s * wm, my - c * wm, off);
        pt(f, fx + s * w1, fy - c * w1, off);
        pt(f, fx, fy, off);
    }

    /** A pillar of light standing over a low sun (ice in the air): a tall soft column, w wide and h high. */
    private static void pillar(Frame f, double x, double y, double z, double w, double h, int rgb, float alpha) {
        if (alpha <= 0.01f) return;
        board(x, y, z, 0);
        glow(f, 0, h * 0.4, w, h * 0.62, 0, rgb, rgb, alpha, 12, 3);
    }

    /** The real moon of the blue sky: full (it stands opposite the sun), with its seas and craters and a pale glow. */
    private static void realMoon(Frame f, Ctx c, double x, double y, double z, double r, float alpha) {
        if (alpha <= 0.01f) return;
        board(x, y, z, 0.35);
        glow(f, 0, 0, r * 6.5, 0xC2D2F2, 0.17f * alpha, 20, 4);
        glow(f, 0, 0, r * 2.3, 0xE8F0FF, 0.3f * alpha, 20, 3);
        play(f, sprite(SPR_MOON), 0, 0, r, alpha);
    }

    /**
     * A thin moon: a bright crescent on the right (turned by `tilt` radians), the rest of the disc faintly lit
     * (`dark`), a pale glow around it.
     */
    private static void crescent(Frame f, double x, double y, double z, double r, double tilt, int light, int dark, float alpha) {
        if (alpha <= 0.01f) return;
        board(x, y, z, tilt);
        glow(f, 0, 0, r * 5.5, light, 0.16f * alpha, 16, 3);
        ball(f, 0, 0, r, dark, dark, 0.8f * alpha, 20);
        // the lit crescent: from the limb in to the terminator (half an ellipse) with a soft inner edge
        int segs = 14;
        double k = 0.42;
        int lit = argb(alpha, light), in = argb(alpha, mixRgb(light, dark, 0.2f)), off = argb(0, mixRgb(light, dark, 0.5f));
        room(f, segs * 8);
        double c0 = 0, s0 = -r;
        for (int i = 1; i <= segs; i++) {
            double ang = -Math.PI / 2 + Math.PI * i / segs;
            double c1 = cs(ang) * r, s1 = sn(ang) * r;
            pt(f, c0, s0, lit);
            pt(f, c1, s1, lit);
            pt(f, c1 * k, s1, in);
            pt(f, c0 * k, s0, in);
            pt(f, c0 * k, s0, in);
            pt(f, c1 * k, s1, in);
            pt(f, c1 * (k - 0.24), s1, off);
            pt(f, c0 * (k - 0.24), s0, off);
            c0 = c1;
            s0 = s1;
        }
    }

    private static final int[] CL_IN = new int[10], CL_OUT = new int[10];

    /**
     * Far clouds (a puff set: every puff a lobe of a cloud lying along the horizon) drifting round the horizon by
     * `drift` radians: `body` in the middle, `top` along the upper edge, `bottom` along the flatter lower one. Clouds
     * near the light at (sx, sy, sz) take its colour `lit`, most of all from below (`sunny` 0 … 1: how much).
     */
    private static void drawClouds(Frame f, Ctx c, Puffs p, double drift, float alpha, int body, int top, int bottom, int lit, double sx, double sy, double sz, float sunny) {
        alpha = Math.min(1f, alpha * cloudK);
        if (alpha <= 0.01f) return;
        double cd = cs(drift), sd = sn(drift);
        float[] circ = circle(8);
        f.ensure(p.n * 64);
        for (int i = 0; i < p.n; i += quality == Look.LOW ? 2 : 1) {
            double x = p.x[i] * cd + p.z[i] * sd, z = p.z[i] * cd - p.x[i] * sd, y = p.y[i];
            float a = alpha * p.alpha[i];
            double dot = x * sx + y * sy + z * sz;
            float k = sunny <= 0 || dot <= 0 ? 0f : sunny * (float) (dot * dot * dot * dot);
            int mid = k > 0 ? mixRgb(body, lit, k * 0.45f) : body;
            int low = k > 0 ? mixRgb(bottom, lit, k * 0.8f) : bottom;
            board(x, y, z, 0);
            double rx = p.rx[i], ry = p.ry[i];
            for (int s = 0; s <= 8; s++) {
                float up = circ[s * 2 + 1];
                int edge = up > 0 ? top : low;
                CL_IN[s] = argb(a * 0.82f, mixRgb(mid, edge, Math.abs(up) * 0.75f));
                CL_OUT[s] = edge & 0xFFFFFF;
            }
            int c0 = argb(a, mid);
            for (int s = 0; s < 8; s++) {
                // the underside is flatter than the top
                double flat = s >= 4 ? 0.5 : 1;
                double x0 = circ[s * 2] * rx, y0 = circ[s * 2 + 1] * ry * flat, x1 = circ[s * 2 + 2] * rx, y1 = circ[s * 2 + 3] * ry * flat;
                pt(f, 0, 0, c0);
                pt(f, x0 * 0.5, y0 * 0.5, CL_IN[s]);
                pt(f, x1 * 0.5, y1 * 0.5, CL_IN[s + 1]);
                pt(f, 0, 0, c0);
                pt(f, x0 * 0.5, y0 * 0.5, CL_IN[s]);
                pt(f, x1 * 0.5, y1 * 0.5, CL_IN[s + 1]);
                pt(f, x1, y1, CL_OUT[s + 1]);
                pt(f, x0, y0, CL_OUT[s]);
            }
        }
    }

    private static int puffTint = -1;

    /** Puffs all in one colour, drifting round the zenith (thin white clouds that take the colour of the hour). */
    private static void drawPuffsTinted(Frame f, Ctx c, Puffs p, float alpha, double drift, int rgb) {
        puffTint = rgb;
        drawPuffs(f, c, p, alpha, 0, drift, 6, 2, 0.25f, -0.02);
        puffTint = -1;
    }

    /**
     * Far clouds for {@link #drawClouds}: `count` clouds around the horizon between the elevations lo and hi (degrees),
     * each w0 … w1 radians wide and made of a few lobes; flat: how thin they are (0.12: long streaks, 0.5: heaps).
     */
    private static Puffs cloudBank(int seed, int count, double lo, double hi, double w0, double w1, double flat, int maxLobes) {
        Random r = new Random(seed * 48611L + 5);
        Puffs p = new Puffs(count * maxLobes);
        for (int i = 0; i < count; i++) {
            double az = (i + r.nextDouble() * 0.9) / count * 360;
            double t = r.nextDouble();
            double el = lo + (hi - lo) * t * t; // more of them low
            double w = w0 + (w1 - w0) * r.nextDouble();
            int lobes = 2 + r.nextInt(Math.max(1, maxLobes - 1));
            double alpha = 0.55 + 0.4 * r.nextDouble();
            for (int k = 0; k < lobes; k++) {
                double u = k / (double) (lobes - 1) - 0.5;
                double rx = w * (0.34 + 0.2 * r.nextDouble()) * (1 - 0.5 * Math.abs(u));
                double ry = rx * flat * (0.7 + 0.6 * r.nextDouble()) * (1 + 0.6 * (0.5 - Math.abs(u)));
                double[] d = dir(az + Math.toDegrees(u * w * 0.9), el + Math.toDegrees(ry) * (0.2 + 0.5 * r.nextDouble()) * (1 - 2 * Math.abs(u)));
                p.add(d[0], d[1], d[2], -d[2], 0, d[0], rx, ry, alpha, 0, 0, i);
            }
        }
        return p;
    }

    /** Thin high clouds: long soft streaks between the elevations lo and hi (degrees), each lying its own way. */
    private static Puffs cirrus(int seed, int count, double lo, double hi) {
        Random r = new Random(seed * 15485863L + 9);
        Puffs p = new Puffs(count * 3);
        for (int i = 0; i < count; i++) {
            double az = r.nextDouble() * 360, el = lo + (hi - lo) * r.nextDouble();
            double tilt = (r.nextDouble() - 0.5) * 0.7;
            double len = 0.16 + 0.24 * r.nextDouble();
            for (int k = 0; k < 3; k++) {
                double off = (k - 1) * len * 0.75;
                double wide = 1 / Math.max(0.3, Math.cos(Math.toRadians(el)));
                double azk = az + Math.toDegrees(off * Math.cos(tilt)) * wide, elk = el + Math.toDegrees(off * Math.sin(tilt)) + r.nextGaussian() * 0.6;
                double[] d = dir(azk, elk), e = dir(azk + wide * Math.cos(tilt), elk + Math.sin(tilt));
                p.add(d[0], d[1], d[2], e[0] - d[0], e[1] - d[1], e[2] - d[2], len * (0.55 + 0.3 * r.nextDouble()), 0.014 + 0.03 * r.nextDouble(), 0.16 + 0.28 * r.nextDouble(), 0xFFFFFF, 0xFFFFFF, r.nextDouble() * 6.28);
            }
        }
        return p;
    }

    /** How thick the gas of a nebula is in a direction: two fields of it (0, 1), each 0 … 1. */
    private static double gasField(double x, double y, double z, int which) {
        return which == 0 ? smooth(0.42, 0.75, fbm(x * 1.3 + 4, y * 1.3, z * 1.3, 3)) : smooth(0.45, 0.78, fbm(x * 1.2 + 13, y * 1.2 + 5, z * 1.2, 3));
    }

    /**
     * Clouds of glowing gas where the two fields of {@link #gasField} are thick, each lying along the edge of its
     * field (so they string together into wisps): palette = the colour of each field and of the places where both
     * meet. size: the long radius of an average cloud (radians); dense: only the thickest places (0 … 1).
     */
    private static Puffs gasClouds(int seed, int count, int[] palette, double size, double strength, double dense) {
        Random r = new Random(seed * 32452843L + 1);
        Puffs p = new Puffs(count);
        double[] u = new double[3], w = new double[3];
        for (int tries = 0; p.n < count && tries < count * 200; tries++) {
            double[] d = normalize(r.nextGaussian(), r.nextGaussian(), r.nextGaussian());
            if (d[1] < -0.15) continue;
            double a = gasField(d[0], d[1], d[2], 0), b = gasField(d[0], d[1], d[2], 1), thick = Math.max(a, b);
            if (thick < dense + (1 - dense) * 0.8 * r.nextDouble()) continue;
            int which = a * r.nextDouble() > b * r.nextDouble() ? 0 : 1;
            // along the edge of the field: at right angles to where it thickens
            frame(d[0], d[1], d[2], u, w);
            double e = 0.06;
            double gu = gasField(d[0] + u[0] * e, d[1] + u[1] * e, d[2] + u[2] * e, which) - gasField(d[0] - u[0] * e, d[1] - u[1] * e, d[2] - u[2] * e, which);
            double gw = gasField(d[0] + w[0] * e, d[1] + w[1] * e, d[2] + w[2] * e, which) - gasField(d[0] - w[0] * e, d[1] - w[1] * e, d[2] - w[2] * e, which);
            if (Math.abs(gu) + Math.abs(gw) < 1e-4) {
                gu = r.nextGaussian();
                gw = r.nextGaussian();
            }
            int col = Math.min(a, b) > 0.45 ? mixRgb(palette[which], palette[2], 0.6f) : palette[which];
            double rx = size * (0.6 + 0.9 * r.nextDouble()), ry = rx * (0.3 + 0.3 * r.nextDouble());
            if (rx > 0.2) p.smooth[p.n] = true;
            p.add(d[0], d[1], d[2], w[0] * gu - u[0] * gw, w[1] * gu - u[1] * gw, w[2] * gu - u[2] * gw, rx, ry, strength * (0.14 + 0.3 * thick), col,
                    mixRgb(col, palette[1 - which], 0.35f), r.nextDouble() * 6.28);
        }
        return p;
    }

    /** Long thin veils between the elevations lo and hi (degrees) all around: mist, smoke, haze. */
    private static Puffs veils(int seed, int count, double lo, double hi, double len, double thick, int rgb, double strength) {
        Random r = new Random(seed * 86028121L + 13);
        Puffs p = new Puffs(count);
        for (int i = 0; i < count; i++) {
            double[] d = dir((i + r.nextDouble()) / count * 360, lo + (hi - lo) * r.nextDouble());
            double rx = len * (0.6 + 0.8 * r.nextDouble());
            p.add(d[0], d[1], d[2], -d[2], (r.nextDouble() - 0.5) * 0.12, d[0], rx, thick * (0.6 + 0.8 * r.nextDouble()), strength * (0.5 + 0.5 * r.nextDouble()), rgb, rgb, r.nextDouble() * 6.28);
        }
        return p;
    }

    private static final Puffs[] PUFFS = new Puffs[25];

    /** The puff sets, made when a sky first needs them. */
    private static Puffs puffs(int slot) {
        Puffs p = PUFFS[slot];
        if (p == null) {
            PUFFS[slot] = p = switch (slot) {
                case 0 -> milkyGlow(1, 100, new int[] {0xC4CEF6, 0x8FA2E0, 0x6176BC}, 0xEADBD0, 1.7);
                case 1 -> milkyDust(1, 30, 0x070C1C, 0.9);
                case 2 -> cirrus(2, 10, 24, 66);
                case 3 -> cloudBank(3, 16, 3.5, 10, 0.12, 0.26, 0.4, 3);
                case 4 -> cloudBank(4, 20, 4, 27, 0.2, 0.44, 0.13, 3);
                case 5 -> milkyGlow(5, 100, new int[] {0xFFA8E4, 0xE07CFF, 0xA06CFF, 0x6C7CFF, 0x4FB0FF}, 0xFFE2B4, 2.8);
                case 6 -> milkyDust(5, 34, 0x0A0520, 0.95);
                case 7 -> gasClouds(7, 30, new int[] {0x2B4C9A, 0x6A3CA8, 0x58B0E0}, 0.26, 0.75, 0.2);
                case 8 -> gasClouds(8, 34, new int[] {0x2EC4B6, 0xE94BA5, 0xFFC86A}, 0.2, 0.75, 0.3);
                case 9 -> gasClouds(9, 44, new int[] {0x8AF6E6, 0xFF9AD8, 0xFFE9B0}, 0.085, 1.0, 0.55);
                case 10 -> cloudBank(10, 16, 4, 26, 0.16, 0.34, 0.3, 4);
                case 11 -> cloudBank(11, 18, 4, 28, 0.18, 0.38, 0.2, 3);
                case 12 -> cloudBank(12, 15, 5, 34, 0.28, 0.56, 0.5, 5);
                case 13 -> veils(13, 16, 3, 16, 0.3, 0.035, 0x1C3A0C, 0.6);
                case 14 -> cloudBank(14, 15, 4, 30, 0.18, 0.36, 0.45, 4);
                case 15 -> cloudBank(15, 16, 4, 28, 0.18, 0.36, 0.3, 3);
                case 16 -> milkyGlow(16, 92, new int[] {0xE3A8FF, 0xB070F0, 0x7A44C8}, 0xFFD6F4, 2.0);
                case 17 -> veils(17, 20, 9, 44, 0.34, 0.06, 0x14080A, 0.6);
                case 18 -> veils(18, 14, 13, 34, 0.34, 0.02, 0x16020A, 0.75);
                case 19 -> cloudBank(19, 14, 7, 30, 0.3, 0.55, 0.3, 4);
                case 20 -> gasClouds(20, 22, new int[] {0x02060C, 0x02060C, 0x02060C}, 0.12, 1.5, 0.45);
                case 21 -> cloudBank(21, 13, 9, 46, 0.3, 0.62, 0.32, 4);
                case 22 -> cirrus(22, 12, 8, 40);
                case 23 -> cloudBank(23, 14, 2.5, 12, 0.16, 0.36, 0.22, 4);
                default -> milkyGlow(24, 100, new int[] {0x9AA8F6, 0x8A6CE0, 0x5A4CC0, 0xB07AE8}, 0xF0D8FF, 2.4);
            };
        }
        return p;
    }

    // ───────────── sprites: moons and planets made once ─────────────

    private static final int SPR_MOON = 0, SPR_GREY_MOON = 1, SPR_PASTEL_MOON = 2, SPR_ALIEN_MOON = 3, SPR_RUST_MOON = 4, SPR_BLOOD_MOON = 5;
    private static final int SPR_PLANET = 6, SPR_RINGS_BACK = 7, SPR_RINGS_FRONT = 8, SPR_GALAXY = 9, SPR_GEM = 10;
    private static final int SPR_PLANET_V = 11, SPR_RINGS_BACK_V = 12, SPR_RINGS_FRONT_V = 13, SPR_BIG_MOON = 14, SPR_GIANT = 15, SPR_WORLD = 16;
    private static final Sprite[] SPRITES = new Sprite[17];

    private static Sprite sprite(int slot) {
        Sprite s = SPRITES[slot];
        if (s != null) return s;
        record();
        switch (slot) {
            case SPR_MOON -> {
                globe(12, 7, 0, 0xF4F6FA, 0xB4BCCC, 0xA4ADC2, -0.25, 0.3, 0.92, 0.7, 3, 0.9, 1.7);
                craters(3, 8, 0.05, 0.14, -0.6, 0.6, 0x8E97AB, 0xFFFFFF, 0.8);
                // one young crater with bright rays
                glow(null, 0.18, -0.52, 0.07, 0xFFFFFF, 0.6f, 6, 1);
                for (int i = 0; i < 5; i++) glint(null, 0.18, -0.52, 0.4 + i * 0.63, 0.3, 0.012, 0xFFFFFF, 0.28f);
            }
            case SPR_GREY_MOON -> {
                globe(12, 7, 0, 0xDCD6CC, 0x17161E, 0x9A9088, -0.6, 0.45, 0.55, 0.07, 5, 0.8, 2.0);
                craters(5, 6, 0.06, 0.16, -0.6, 0.45, 0x5A544E, 0xF4EEE4, 0.7);
            }
            case SPR_PASTEL_MOON -> {
                globe(14, 8, 0, 0xFFFFFF, 0xF4CDEE, 0xE6D6FF, -0.4, 0.5, 0.75, 0.72, 8, 0.9, 1.5);
                craters(8, 9, 0.05, 0.15, -0.4, 0.5, 0xD9B8E8, 0xFFFFFF, 0.5);
            }
            case SPR_ALIEN_MOON -> {
                globe(20, 10, 0, 0xD8FCD2, 0x183438, 0x78C2A2, -0.55, 0.5, 0.6, 0.09, 11, 0.9, 1.8);
                craters(11, 13, 0.04, 0.14, -0.55, 0.5, 0x3E7868, 0xF2FFEA, 0.8);
            }
            case SPR_RUST_MOON -> {
                globe(14, 8, 0, 0xFFCB94, 0x34120A, 0xBE6638, -0.55, 0.5, 0.6, 0.09, 13, 0.9, 2.2);
                craters(13, 7, 0.06, 0.16, -0.55, 0.5, 0x7A3A1E, 0xFFE9C8, 0.7);
            }
            case SPR_BLOOD_MOON -> {
                globe(22, 11, 0, 0xFF7C5C, 0x4C0709, 0xA62A22, -0.3, 0.35, 0.89, 0.42, 17, 0.95, 1.7);
                craters(17, 16, 0.035, 0.14, -0.6, 0.6, 0x6A0C10, 0xFFB494, 0.85);
            }
            case SPR_PLANET -> {
                globe(26, 10, 1, 0xF2DDB0, 0x0C0A12, 0xC98A55, -0.55, 0.45, 0.7, 0.05, 23, 1, 1);
                // the shadow of the rings: a dark curve across the globe under them
                hoop(null, 0, 0, 1.36, 1.6, 0.32, 0, argb(0f, 0x1A1008), argb(0.34f, 0x1A1008), 12, Math.PI * 1.5 - 0.8, Math.PI * 1.5 + 0.8);
                hoop(null, 0, 0, 1.6, 1.78, 0.32, 0, argb(0.34f, 0x1A1008), argb(0f, 0x1A1008), 12, Math.PI * 1.5 - 0.72, Math.PI * 1.5 + 0.72);
            }
            case SPR_RINGS_BACK -> rings(0, Math.PI);
            case SPR_RINGS_FRONT -> rings(Math.PI, Math.PI * 2);
            case SPR_GALAXY -> galaxySprite();
            case SPR_GEM -> gemSprite();
            default -> bigSprites(slot);
        }
        return SPRITES[slot] = recorded();
    }

    private static double gLx, gLy, gLz, gAmbient, gSeas, gScale;
    private static int gKind, gLight, gDark, gSea, gSeed;

    /**
     * A globe of radius 1 on the board (recorded into a sprite): `light` where the sun at (lx, ly, lz) reaches it down
     * to `dark` on its night side (ambient 0 … 1: how much light the night side keeps), a soft rim. kind 0: rock with
     * seas of `sea` (seas 0 … 1: how much of it, scale: how big); kind 1: a gas giant, banded from `light` to `sea`.
     */
    private static void globe(int rows, int cols, int kind, int light, int dark, int sea, double lx, double ly, double lz, double ambient, int seed, double seas, double scale) {
        double ll = Math.sqrt(lx * lx + ly * ly + lz * lz);
        gLx = lx / ll;
        gLy = ly / ll;
        gLz = lz / ll;
        gAmbient = ambient;
        gSeas = seas;
        gScale = scale;
        gKind = kind;
        gLight = light;
        gDark = dark;
        gSea = sea;
        gSeed = seed;
        for (int i = 0; i < rows; i++) {
            double y0 = Math.sin(-Math.PI / 2 + Math.PI * i / rows), y1 = Math.sin(-Math.PI / 2 + Math.PI * (i + 1) / rows);
            double w0 = Math.sqrt(Math.max(0, 1 - y0 * y0)), w1 = Math.sqrt(Math.max(0, 1 - y1 * y1));
            for (int j = 0; j < cols; j++) {
                double u0 = Math.sin(-Math.PI / 2 + Math.PI * j / cols), u1 = Math.sin(-Math.PI / 2 + Math.PI * (j + 1) / cols);
                pt(null, u0 * w0, y0, globeColor(u0 * w0, y0, 1f));
                pt(null, u1 * w0, y0, globeColor(u1 * w0, y0, 1f));
                pt(null, u1 * w1, y1, globeColor(u1 * w1, y1, 1f));
                pt(null, u0 * w1, y1, globeColor(u0 * w1, y1, 1f));
            }
        }
        int segs = 40;
        for (int i = 0; i < segs; i++) {
            double a0 = i * Math.PI * 2 / segs, a1 = (i + 1) * Math.PI * 2 / segs;
            double x0 = Math.cos(a0), y0 = Math.sin(a0), x1 = Math.cos(a1), y1 = Math.sin(a1);
            pt(null, x0 * 0.985, y0 * 0.985, globeColor(x0 * 0.985, y0 * 0.985, 1f));
            pt(null, x1 * 0.985, y1 * 0.985, globeColor(x1 * 0.985, y1 * 0.985, 1f));
            pt(null, x1 * 1.03, y1 * 1.03, globeColor(x1, y1, 0f));
            pt(null, x0 * 1.03, y0 * 1.03, globeColor(x0, y0, 0f));
        }
    }

    private static int globeColor(double x, double y, float alpha) {
        double z = Math.sqrt(Math.max(0, 1 - x * x - y * y));
        double lit = clampD(gLx * x + gLy * y + gLz * z, -1, 1);
        double shade = gAmbient + (1 - gAmbient) * smooth(-0.12, 0.7, lit);
        int base;
        if (gKind == 1) {
            // bands of cloud running round the planet, wavy, darker toward the poles, one reddish storm belt
            double wave = Math.sin(x * 3 + y * 2) * 0.35 + fbm(x * 5 + 3, y * 16, z * 5, 3) * 1.2;
            double band = 0.5 + 0.42 * Math.sin(y * 12 + wave) + 0.12 * Math.sin(y * 31 + wave * 2);
            base = mixRgb(gSea, gLight, (float) band);
            if (Math.abs(y + 0.26) < 0.075) base = mixRgb(base, gBelt, 0.5f);
            base = mixRgb(base, gPole, (float) (Math.abs(y) * Math.abs(y) * 0.7));
        } else if (gKind == 2) {
            // a living world: seas of `sea`, green and dry land, swirling clouds of `light` and a cyclone
            double n = fbm(x * 1.7 + 11, y * 1.7 + 3, z * 1.7, 4);
            int ground = mixRgb(0x2E6A34, 0xA8925E, (float) smooth(0.55, 0.7, n));
            base = mixRgb(gSea, ground, (float) smooth(0.5, 0.545, n));
            base = mixRgb(base, 0x2A86B8, (float) (smooth(0.46, 0.5, n) * (1 - smooth(0.5, 0.52, n)) * 0.6));
            double wx = fbm(x * 2.2 + 5, y * 2.2, z * 2.2 + 3, 3) - 0.5;
            double cl = fbm(x * 2.6 + wx * 2.4, y * 6.5 + wx * 3, z * 2.6, 4);
            double dx = x - 0.3, dy = y - 0.24, rr = Math.sqrt(dx * dx + dy * dy);
            double spiral = 0.5 + 0.5 * Math.sin(Math.atan2(dy, dx) * 2 + Math.log(rr + 0.02) * 5.5);
            double cover = smooth(0.47, 0.63, cl) * 0.92 + Math.exp(-rr * rr * 16) * spiral * 0.95;
            base = mixRgb(base, gLight, (float) Math.min(1, cover));
        } else {
            double n = fbm(x * gScale + gSeed * 7.3, y * gScale + 1.7, z * gScale, 4);
            double fine = fbm(x * gScale * 4 + 5, y * gScale * 4, z * gScale * 4 + gSeed, 3);
            base = mixRgb(gLight, gSea, (float) (smooth(0.44, 0.6, n) * gSeas));
            base = mixRgb(base, gSea, (float) (smooth(0.5, 0.8, fine) * 0.3 * gSeas));
        }
        int col = mixRgb(gDark, base, (float) shade);
        return argb(alpha, mulRgb(col, (float) (0.78 + 0.22 * z)));
    }

    /** Craters on the recorded globe: a dark floor toward the light at (lx, ly), a bright wall on the far side. */
    private static void craters(int seed, int count, double r0, double r1, double lx, double ly, int dark, int bright, double strength) {
        Random r = new Random(seed * 2750159L + 7);
        double ll = Math.max(1e-6, Math.sqrt(lx * lx + ly * ly));
        lx /= ll;
        ly /= ll;
        for (int i = 0; i < count; i++) {
            double cr = r0 + (r1 - r0) * Math.pow(r.nextDouble(), 2.2);
            double ang = r.nextDouble() * Math.PI * 2, rad = Math.sqrt(r.nextDouble()) * (0.9 - cr * 1.5);
            double x = Math.cos(ang) * rad, y = Math.sin(ang) * rad;
            // flattened toward the limb, where the globe turns away
            double squash = Math.sqrt(Math.max(0.15, 1 - rad * rad));
            // less of them on the night side
            double lit = clampD(gLx * x + gLy * y + gLz * Math.sqrt(Math.max(0, 1 - rad * rad)), 0, 1);
            float k = (float) (strength * (0.25 + 0.75 * smooth(0, 0.5, lit) + gAmbient * 0.4));
            glow(null, x + lx * cr * 0.2, y + ly * cr * 0.2, cr * squash, cr, ang, dark, dark, 0.5f * k, 8, 1);
            glow(null, x - lx * cr * 0.5, y - ly * cr * 0.5, cr * 0.6 * squash, cr * 0.6, ang, bright, bright, 0.42f * k, 8, 1);
        }
    }

    /** One half of the giant's rings (recorded): bands of ice with gaps between them, the planet's shadow across. */
    private static void rings(double from, double to) {
        int first = rec.n, segs = 24;
        double q = 0.32;
        int[] rc = ringCols;
        hoop(null, 0, 0, 1.22, 1.3, q, 0, argb(0f, rc[0]), argb(0.16f, rc[0]), segs, from, to);
        hoop(null, 0, 0, 1.3, 1.5, q, 0, argb(0.16f, rc[0]), argb(0.34f, rc[1]), segs, from, to);
        hoop(null, 0, 0, 1.5, 1.72, q, 0, argb(0.62f, rc[2]), argb(0.9f, rc[3]), segs, from, to);
        hoop(null, 0, 0, 1.72, 1.92, q, 0, argb(0.9f, rc[3]), argb(0.66f, rc[4]), segs, from, to);
        hoop(null, 0, 0, 1.92, 1.99, q, 0, argb(0.1f, rc[5]), argb(0.1f, rc[5]), segs, from, to);
        hoop(null, 0, 0, 1.99, 2.22, q, 0, argb(0.7f, rc[6]), argb(0.5f, rc[7]), segs, from, to);
        hoop(null, 0, 0, 2.22, 2.3, q, 0, argb(0.5f, rc[7]), argb(0f, rc[7]), segs, from, to);
        hoop(null, 0, 0, 2.38, 2.42, q, 0, argb(0.3f, rc[8]), argb(0.3f, rc[8]), segs, from, to);
        // the shadow lies away from the light (which comes from the upper left of the board, and from our side): on the
        // far half of the rings only – the near half is lit, so no dark patch where it crosses the globe
        for (int i = first; i < rec.n && from < Math.PI * 0.5; i++) {
            double a = rec.ab[i * 2], b = rec.ab[i * 2 + 1];
            double along = a * 0.77 - b * 0.63, across = Math.abs(a * 0.63 + b * 0.77);
            if (along <= 0) continue;
            float k = (float) (smooth(1.1, 0.75, across) * 0.9);
            int col = rec.col[i];
            rec.col[i] = (col & 0xFF000000) | mulRgb(col & 0xFFFFFF, 1 - k);
        }
    }

    /** The fraction of x. */
    private static double frac(double x) {
        return x - Math.floor(x);
    }

    /** Glittering dust in the light around a sun: specks wandering slowly, each catching the light now and then. */
    private static void dust(Frame f, Ctx c, int slot, int count, double sx, double sy, double sz, int rgb, float alpha) {
        if (alpha <= 0.02f) return;
        board(sx, sy, sz, 0);
        f.ensure(count * 4);
        for (int i = 0; i < count; i++) {
            double ph = rnd(i, 302 + slot) * 6.28;
            double tw = sn(c.t * (0.5 + 0.8 * rnd(i, 303 + slot)) + ph);
            if (tw <= 0) continue;
            float a = alpha * (float) (tw * tw);
            if (a < 0.03f) continue;
            double x = (rnd(i, 300 + slot) - 0.5) * 1.5 + 0.05 * sn(c.t * 0.11 + ph), y = rnd(i, 301 + slot) * 0.75 - 0.03 + 0.04 * sn(c.t * 0.083 + ph * 1.7);
            double s = 0.003 + 0.0045 * rnd(i, 304 + slot);
            int col = argb(a, rgb);
            pt(f, x - s, y, col);
            pt(f, x, y - s, col);
            pt(f, x + s, y, col);
            pt(f, x, y + s, col);
        }
    }

    /** Glitter: four-pointed sparks that flare up and die down, each in its own time (ice crystals, drops, magic). */
    private static void sparkles(Frame f, Ctx c, int slot, int count, int rgb, float bright, double size) {
        if (bright <= 0.02f) return;
        for (int i = 0; i < count; i++) {
            double tw = sn(c.t * (0.5 + 0.9 * rnd(i, 400 + slot)) + rnd(i, 401 + slot) * 6.28);
            if (tw <= 0.25) continue;
            float a = (float) ((tw - 0.25) / 0.75);
            a = bright * a * a;
            if (a < 0.03f) continue;
            boardAt(rnd(i, 402 + slot) * 360 + 5 * sn(c.t * 0.05 + i), 4 + 62 * rnd(i, 403 + slot) + 2 * sn(c.t * 0.07 + i * 1.3), 0.25 * sn(c.t * 0.3 + i));
            double s = size * (0.6 + 0.8 * rnd(i, 404 + slot));
            glint(f, 0, 0, 0, s, s * 0.13, rgb, a);
            glint(f, 0, 0, Math.PI / 2, s, s * 0.13, rgb, a);
            glow(f, 0, 0, s * 0.42, rgb, a * 0.6f, 6, 1);
        }
    }

    /** A shooting star now and then (one every `period` seconds or so) – see {@link #meteor}. */
    private static void shootingStar(Frame f, Ctx c, double period, int seed, int kind, float bright) {
        if (bright < 0.2f || meteorK <= 0.01f) return;
        meteor(f, c, period / meteorK, seed, 0, bright, kind);
    }

    /**
     * A meteor: a white-hot head with a glow, a tail that thins out and fades behind it (period: seconds between two,
     * offset: shifts the lane in time). kind 0: white, now and then green or golden; 1: neon pink and cyan; 2: a
     * fireball – slower, bigger, golden or green, with a long tail.
     */
    private static void meteor(Frame f, Ctx c, double period, int seed, double offset, float bright, int kind) {
        double t = c.t + offset * period;
        long slot = (long) Math.floor(t / period);
        double start = slot * period + rnd(slot, seed) * Math.max(0.5, period - 1.4);
        boolean fireball = kind == 2;
        double p = (t - start) / ((fireball ? 1.7 : 0.8) + rnd(slot, seed + 1) * 0.5), big = fireball ? 2.1 : 1;
        if (p <= 0 || p >= 1) return;
        double az0 = rnd(slot, seed + 2) * 360, el0 = 36 + rnd(slot, seed + 3) * 40;
        double az1 = az0 + (rnd(slot, seed + 4) < 0.5 ? 1 : -1) * (20 + rnd(slot, seed + 5) * 24), el1 = 10 + rnd(slot, seed + 6) * 18;
        aim(az0, el0);
        double x0 = px, y0 = py, z0 = pz;
        aim(az1, el1);
        double x1 = px, y1 = py, z1 = pz;
        double h = p, q = Math.max(0, p - (fireball ? 0.6 : 0.42));
        double hx = x0 + (x1 - x0) * h, hy = y0 + (y1 - y0) * h, hz = z0 + (z1 - z0) * h;
        double tx = x0 + (x1 - x0) * q, ty = y0 + (y1 - y0) * q, tz = z0 + (z1 - z0) * q;
        float fade = pulse(p, 0.2, 0.5) * bright;
        double pick = rnd(slot, seed + 7);
        int tint = kind == 1 ? (pick < 0.5 ? 0xFF7AE0 : 0x7AF0FF) : fireball ? (pick < 0.5 ? 0xFFD08A : 0x9AFFC8) : pick < 0.2 ? 0xFFDCA8 : pick < 0.4 ? 0xA8FFDC : 0xD6E6FF;
        board(hx, hy, hz, 0);
        // the tail's end on the board
        double k = 1 / (tx * bx + ty * by + tz * bz);
        double ta = (tx * bux + ty * buy + tz * buz) * k, tb = (tx * bvx + ty * bvy + tz * bvz) * k;
        double l = Math.sqrt(ta * ta + tb * tb);
        if (l < 1e-6) return;
        double nx = -tb / l, ny = ta / l;
        room(f, 8);
        double w = 0.0075 * big;
        pt(f, nx * w, ny * w, argb(0.5f * fade, tint));
        pt(f, ta, tb, argb(0, tint));
        pt(f, -nx * w, -ny * w, argb(0.5f * fade, tint));
        pt(f, 0, 0, argb(0.5f * fade, tint));
        w = 0.0026 * big;
        pt(f, nx * w, ny * w, argb(fade, 0xFFFFFF));
        pt(f, ta * 0.8, tb * 0.8, argb(0, 0xFFFFFF));
        pt(f, -nx * w, -ny * w, argb(fade, 0xFFFFFF));
        pt(f, 0, 0, argb(fade, 0xFFFFFF));
        glow(f, 0, 0, 0.02 * big, tint, 0.45f * fade, 8, 2);
        glow(f, 0, 0, 0.0065 * big, 0xFFFFFF, fade, 6, 1);
    }

    // ───────────── 3 Galaktyka: a far spiral galaxy ─────────────

    /** Where the far galaxy is before the turn and the tilt: 40° from the pole, well off the milky way. */
    private static final double[] SPIRAL = {0.5086, 0.3974, 0.7636};

    /** The far galaxy seen from above its disc (recorded): a warm core, two arms of young blue stars and pink gas. */
    private static void galaxySprite() {
        glow(null, 0, 0, 1.15, 0x6A5CC8, 0.16f, 16, 2);
        Random r = new Random(4242);
        for (int arm = 0; arm < 2; arm++) {
            for (int k = 0; k < 20; k++) {
                double u = k / 19.0;
                double ang = arm * Math.PI + u * 4.3, rad = 0.12 + 0.82 * u;
                double x = Math.cos(ang) * rad + r.nextGaussian() * 0.02, y = Math.sin(ang) * rad + r.nextGaussian() * 0.02;
                int col = mixRgb(0xFFE2B8, k % 5 == 3 ? 0xFF7AC8 : 0x7AA8FF, (float) Math.min(1, u * 1.6));
                glow(null, x, y, 0.24 - 0.1 * u, 0.11 - 0.04 * u, ang + 1.25, col, col, (float) (0.5 * (1 - 0.6 * u)), 6, 1);
            }
        }
        // dust on the inner side of each arm
        for (int arm = 0; arm < 2; arm++) {
            for (int k = 2; k < 10; k++) {
                double u = k / 19.0, ang = arm * Math.PI + u * 4.3 - 0.4, rad = 0.1 + 0.8 * u;
                glow(null, Math.cos(ang) * rad, Math.sin(ang) * rad, 0.12, 0.035, ang + 1.25, 0x0A0520, 0x0A0520, 0.34f, 6, 1);
            }
        }
        glow(null, 0, 0, 0.3, 0xFFE9C8, 0.65f, 12, 3);
        glow(null, 0, 0, 0.1, 0xFFFFFF, 0.9f, 8, 1);
        // its brightest stars
        for (int i = 0; i < 30; i++) {
            double u = r.nextDouble(), ang = (i % 2) * Math.PI + u * 4.3 + r.nextGaussian() * 0.18, rad = 0.12 + 0.82 * u + r.nextGaussian() * 0.03;
            double s = 0.01 + 0.012 * r.nextDouble(), x = Math.cos(ang) * rad, y = Math.sin(ang) * rad;
            int col = argb(0.9f, i % 4 == 0 ? 0xFFC8E8 : 0xDCE8FF);
            pt(null, x - s, y, col);
            pt(null, x, y - s, col);
            pt(null, x + s, y, col);
            pt(null, x, y + s, col);
        }
    }

    /** The far galaxy on the sky: it turns with the stars and its arms go round, slowly. */
    private static void spiralGalaxy(Frame f, Ctx c, float alpha) {
        double ct = cs(c.turn), st = sn(c.turn);
        double x = SPIRAL[0] * ct - SPIRAL[1] * st, y1 = SPIRAL[0] * st + SPIRAL[1] * ct;
        double y = y1 * tiltC + SPIRAL[2] * tiltS, z = SPIRAL[2] * tiltC - y1 * tiltS;
        float a = alpha * (float) clampD((y - 0.03) * 5, 0, 1);
        if (a <= 0.02f) return;
        board(x, y, z, 0.5);
        playTurned(f, sprite(SPR_GALAXY), 0.24, a, -c.t * 0.012, 0.56);
    }

    /** A sprite turned by `rot` in its own plane, that plane tipped away from the player (squash 0 … 1). */
    private static void playTurned(Frame f, Sprite s, double scale, float alpha, double rot, double squash) {
        f.ensure(s.n);
        double cr = cs(rot) * scale, sr = sn(rot) * scale;
        int k = Math.round(alpha * 256);
        float[] ab = s.ab;
        for (int i = 0; i < s.n; i++) {
            int col = s.col[i];
            pt(f, ab[i * 2] * cr - ab[i * 2 + 1] * sr, (ab[i * 2] * sr + ab[i * 2 + 1] * cr) * squash, ((col >>> 24) * k >> 8) << 24 | (col & 0xFFFFFF));
        }
    }

    // ───────────── 5 Piekło ─────────────

    private static final double[] HELL = dir(205, 14);

    private static void hellSky(Frame f, Ctx c) {
        float beat = (float) (0.5 + 0.5 * sn(c.t * 1.1));
        // heavy smoke rolling across the sky: black above, its underside lit by the fire below, and thinner veils
        // drifting the other way under it
        drawClouds(f, c, puffs(21), c.t * 0.0028, 0.82f, 0x34090A, 0x120304, mixRgb(0xE0380C, 0xFF6A1A, beat), 0xFF9A3A, HELL[0], HELL[1], HELL[2], 1f);
        drawPuffs(f, c, puffs(17), 0.9f, 0, -c.t * 0.0035, 6, 2, 0.3f, -0.05);
        if (heroBegin(f, c, 5)) hellSun(f, c, beat);
        heroEnd(f);
        // the horizon breathes
        for (int i = 0; i < 8; i++) {
            boardAt(i * 45 + 12, 5.5, 0);
            glow(f, 0, 0, 0.5, 0.075, 0, 0xFF6A1A, 0xFF4A10, (float) (0.13 + 0.13 * sn(c.t * 0.45 + i * 2.3)), 10, 2);
        }
        flames(f, c);
        embers(f, c);
    }

    /** The sun of hellfire: tongues of fire around it, dark cells on its face, smoke across it. */
    private static void hellSun(Frame f, Ctx c, float beat) {
        board(HELL[0], HELL[1], HELL[2], 0);
        glow(f, 0, 0, 0.62, 0.5, 0, 0xFF3A0A, 0xFF3A0A, 0.3f + 0.08f * beat, 24, 4);
        glow(f, 0, 0, 0.3, 0xFF6A1A, 0.42f + 0.1f * beat, 24, 4);
        // tongues of fire around the sun, turning slowly
        for (int i = 0; i < 14; i++) {
            double ang = i * Math.PI * 2 / 14 + c.t * 0.05 + 0.3 * sn(c.t * 0.4 + i * 1.9);
            double len = 0.17 + 0.07 * sn(c.t * (0.7 + 0.4 * rnd(i, 501)) + i * 2.4);
            shaft(f, 0, 0, ang, 0.085, len, 0.032, 0.005, 0xFF8A2A, 0.6f);
        }
        double r = 0.11 * (1 + 0.015 * beat);
        ball(f, 0, 0, r, 0xFFE9A0, mixRgb(0xFF5A10, 0xFFB040, 0.3f + 0.4f * beat), 1f, 32);
        // darker cells wandering over its face
        for (int i = 0; i < 6; i++) {
            double a = 0.07 * sn(c.t * 0.07 + i * 2.1), b = 0.065 * sn(c.t * 0.05 + i * 3.3);
            glow(f, a, b, 0.03 + 0.012 * rnd(i, 502), 0xC23A08, 0.4f, 8, 1);
        }
        // bands of smoke across it
        for (int i = 0; i < 3; i++) {
            glow(f, 0.03 * sn(c.t * 0.13 + i * 2), -0.05 + i * 0.05 + 0.01 * sn(c.t * 0.2 + i), 0.2, 0.016 + i * 0.004, 0, 0x2A0806, 0x2A0806, 0.5f, 10, 2);
        }
    }

    /** Fire all along the horizon: tongues that sway, grow and sink, each in its own time. */
    private static void flames(Frame f, Ctx c) {
        int n = 64;
        f.ensure(n * 8);
        for (int i = 0; i < n; i++) {
            double az = i * 360.0 / n + 2.2 * sn(c.t * 0.3 + i * 1.3);
            double flick = 0.6 + 0.4 * sn(c.t * (1.1 + 1.3 * rnd(i, 511)) + rnd(i, 512) * 6.28) * sn(c.t * 0.37 + i);
            double h = (7 + 15 * rnd(i, 513)) * flick, w = 3.6 + 4 * rnd(i, 514), lean = 3.5 * sn(c.t * 0.5 + i * 0.7);
            int off = 0x00FF3A0A;
            // bright along its middle from the root, nothing at the tip and at both sides
            sky(f, az, -1.5, argb(0.8f, 0xFF9A2A));
            sky(f, az + w, -1.5, off);
            sky(f, az + lean, h, off);
            sky(f, az - w, -1.5, off);
            sky(f, az, -1.5, argb(0.85f, 0xFFE08A));
            sky(f, az + w * 0.4, -1.5, off);
            sky(f, az + lean * 0.5, h * 0.55, off);
            sky(f, az - w * 0.4, -1.5, off);
        }
    }

    /** Embers rising out of the fire, each with a tail, swaying. */
    private static void embers(Frame f, Ctx c) {
        int n = 280;
        f.ensure(n * 8);
        for (int i = 0; i < n; i++) {
            double speed = 0.9 + 2.2 * rnd(i, 521);
            double p = frac(rnd(i, 522) + c.t * speed / 62);
            float big = (float) rnd(i, 525);
            big *= big;
            float a = pulse(p, 0.1, 0.45) * (0.45f + 0.55f * big) * (float) (0.72 + 0.28 * sn(c.t * 5.3 + i));
            if (a <= 0.03f) continue;
            boardAt(rnd(i, 523) * 360 + 4 * sn(c.t * 0.4 + i * 1.7) + p * 14 * (rnd(i, 524) - 0.5), p * 62 - 3, 0);
            double s = 0.0026 + 0.004 * big;
            int col = mixRgb(0xFF5A10, 0xFFE070, big);
            int tail = argb(a * 0.55f, col), tip = argb(0, col), body = argb(a, col);
            pt(f, -s * 0.7, 0, tail);
            pt(f, 0.004 * sn(c.t * 0.9 + i), -s * (2.6 + 1.1 * speed), tip);
            pt(f, s * 0.7, 0, tail);
            pt(f, 0, s * 0.5, tail);
            pt(f, -s, 0, body);
            pt(f, 0, -s, body);
            pt(f, s, 0, body);
            pt(f, 0, s, body);
        }
    }

    // ───────────── 6 Kosmos: the ringed giant ─────────────

    private static final double[] PLANET = dir(62, 24);

    private static void planet(Frame f, Ctx c) {
        board(PLANET[0], PLANET[1], PLANET[2], 0.35);
        planet(f, c, 0.24, SPR_PLANET, SPR_RINGS_BACK, SPR_RINGS_FRONT, 0x6A86C8, 0xFFF2D6, 0xD9703C, 1f);
    }

    /**
     * A ringed giant on the board as it stands (radius r): the far half of its rings, the globe, its storms going
     * round, a rim of air on its day side, the near half of the rings, a moon going round in their plane.
     */
    private static void planet(Frame f, Ctx c, double r, int body, int back, int near, int glowRgb, int storm, int storm2, float alpha) {
        double q = 0.32;
        // the moon going round it in the plane of the rings: behind the planet on the upper half of its way
        double orbit = c.t * 0.03, ma = Math.cos(orbit) * 3.0, mb = Math.sin(orbit) * 3.0 * q;
        boolean behind = Math.sin(orbit) > 0;
        glow(f, 0, 0, r * 5.5, glowRgb, 0.1f * alpha, 28, 4);
        glow(f, 0, 0, r * 2.9, glowRgb, 0.2f * alpha, 24, 4);
        if (behind) planetMoon(f, ma * r, mb * r, r);
        play(f, sprite(back), 0, 0, r, alpha);
        play(f, sprite(body), 0, 0, r, alpha);
        // storms carried round by the planet's turning: pale ovals that come over the limb, cross and leave
        for (int i = 0, storms = quality == Look.LOW ? 2 : 5; i < storms; i++) {
            double lat = -0.62 + i * 0.3 + (i == 1 ? 0.06 : 0), lon = c.t * (0.021 + 0.004 * (i % 3)) + i * 1.9;
            double front = cs(lon);
            if (front <= 0.05) continue;
            double w = Math.sqrt(1 - lat * lat), x = sn(lon) * w;
            // only as bright as the sunlight there
            double lit = clampD(-0.55 * x + 0.45 * lat + 0.7 * front * w, 0, 1);
            float a = (float) (Math.min(1, front * 2.2) * (0.25 + 0.75 * lit)) * alpha;
            int in = i == 1 ? storm2 : storm;
            glow(f, x * r, lat * r, r * 0.13 * front, r * 0.045, 0, in, mixRgb(in, 0x000000, 0.12f), (i == 1 ? 0.85f : 0.5f) * a, 8, 2);
        }
        // its air: a thin rim lit on the day side (the light comes from the upper left of the board), fading out at
        // both ends instead of stopping short
        fadedHoop(f, r * 0.985, r * 1.09, argb(0.5f * alpha, mixRgb(storm, glowRgb, 0.4f)), argb(0f, glowRgb), quality == Look.LOW ? 16 : 40, Math.PI * 0.2, Math.PI * 1.55);
        play(f, sprite(near), 0, 0, r, alpha);
        if (!behind) planetMoon(f, ma * r, mb * r, r);
    }

    private static void planetMoon(Frame f, double a, double b, double r) {
        glow(f, a, b, r * 0.22, 0xCFE0FF, 0.25f, 10, 2);
        play(f, sprite(SPR_GREY_MOON), a, b, r * 0.075, 1f);
    }

    // ───────────── 7 Czarna dziura ─────────────

    private static final float[] DISK_C = new float[66], DISK_S = new float[66];

    static {
        for (int i = 0; i <= 64; i++) {
            DISK_C[i] = (float) Math.cos(i * Math.PI / 32);
            DISK_S[i] = (float) Math.sin(i * Math.PI / 32);
        }
    }

    /**
     * The black hole: its disc of glowing gas going round (faster near the hole, brighter on the side coming toward
     * us), the far side of the disc bent up over the hole by its gravity, the thin ring of light around the shadow,
     * gas falling in and two faint jets.
     */
    private static void blackHole(Frame f, Ctx c) {
        board(BH_X, BH_Y, BH_Z, -0.3);
        blackHoleBody(f, c, 0.1);
    }

    /** The black hole on the board as it stands, its shadow r across. */
    private static void blackHoleBody(Frame f, Ctx c, double r) {
        glow(f, 0, 0, r * 7.5, 0x7A44E8, 0.26f, 24, 4);
        glow(f, 0, 0, r * 3.6, 0xFF8A3A, 0.2f, 24, 3);
        // the jets, straight out of the poles
        for (int side = -1; side <= 1; side += 2) {
            float ja = (float) (0.2 + 0.07 * sn(c.t * 0.5 + side));
            shaft(f, 0, 0, side * Math.PI / 2, r * 1.1, r * 6.5, r * 0.1, r * 0.5, 0x9AB8FF, ja);
            // knots of gas running out along them
            for (int k = 0; k < 3; k++) {
                double p = frac(c.t * 0.07 + k / 3.0 + side * 0.2);
                glow(f, 0, side * r * (1.2 + 5 * p), r * 0.22, r * 0.5, 0, 0xCFE0FF, 0x9AB8FF, 0.3f * pulse(p, 0.2, 0.5), 6, 1);
            }
        }
        // the disc lights the dust around it
        glow(f, 0, 0, r * 5.2, r * 1.3, 0, 0xFFA850, 0xFF5A1A, 0.36f, 20, 3);
        // the far side of the disc: its light is bent round the hole, so it stands over the top like an arch
        gasRing(f, c, r * 1.02, r * 2.4, 1, 0.78, 0, 32, 4, 1f, 0xFFF6DC, 0xE0481A, true);
        // the far half of the disc itself, lying flat: the shadow hides its middle
        gasRing(f, c, r * 1.08, r * 4.6, 0.14, 0.14, 0, 32, 5, 1f, 0xFFF6DC, 0xD0401A, false);
        // the ring of light and the shadow
        hoop(f, 0, 0, r * 1.04, r * 1.2, 1, 0, argb(1f, 0xFFF6E0), argb(0f, 0xFFB45A), 48, 0, Math.PI * 2);
        ball(f, 0, 0, r * 1.05, 0x000000, 0x030106, 1f, 48);
        hoop(f, 0, 0, r * 1.0, r * 1.05, 1, 0, argb(0f, 0xFFE8C0), argb(0.95f, 0xFFF6E0), 48, 0, Math.PI * 2);
        // the underside of the far half, bent up from below: a thin arc under the shadow
        gasRing(f, c, r * 1.0, r * 1.5, 1, 0.92, 32, 64, 3, 0.75f, 0xFFF0CC, 0xE0481A, true);
        // the near half of the disc, across the hole
        gasRing(f, c, r * 1.08, r * 4.6, 0.14, 0.14, 32, 64, 5, 1f, 0xFFF6DC, 0xD0401A, false);
        // the light of the far side bent all the way round: a faint second ring just outside the bright one
        hoop(f, 0, 0, r * 1.28, r * 1.4, 1, 0, argb(0f, 0xFFD8A8), argb(0.22f, 0xFFE8C8), 48, 0, Math.PI * 2);
        hoop(f, 0, 0, r * 1.4, r * 1.6, 1, 0, argb(0.22f, 0xFFE8C8), argb(0f, 0xFFB070), 48, 0, Math.PI * 2);
        // gas falling in along the disc
        f.ensure(70 * 4);
        for (int i = 0; i < 70; i++) {
            double p = frac(rnd(i, 701) + c.t * (0.02 + 0.03 * rnd(i, 702)));
            double rad = r * (4.6 - 3.1 * p * p), ang = rnd(i, 703) * 6.28 - c.t * 0.5 * Math.pow(r * 1.3 / rad, 1.5) * 4 - p * 5;
            float a = pulse(p, 0.25, 0.1) * 0.9f;
            if (a < 0.04f) continue;
            double ca = cs(ang), sa = sn(ang), s = r * (0.012 + 0.014 * rnd(i, 704));
            double x = ca * rad, y = sa * rad * 0.14;
            if (sa > 0 && Math.abs(x) < r * 1.05) continue; // behind the shadow
            int col = argb(a, mixRgb(0xFFB060, 0xFFFFFF, (float) (p * 0.8)));
            // a short streak along its way round
            pt(f, x - sa * s * 3, y + ca * s * 3 * 0.14 + s * 0.5, 0x00FF9A4A);
            pt(f, x, y + s, col);
            pt(f, x + sa * s * 1.2, y - ca * s * 1.2 * 0.14, col);
            pt(f, x, y - s, col);
        }
    }

    /**
     * A ring of gas between the radii r0 and r1 around the middle of the board (flattened by squash0 at its inner
     * edge, squash1 at its outer), from segment `from` to `to` of 64 around: streaks of brighter gas go round it, the
     * inner ones faster. taper: it fades out toward both its ends.
     */
    private static void gasRing(Frame f, Ctx c, double r0, double r1, double squash0, double squash1, int from, int to, int bands, float alpha, int hot, int cool, boolean taper) {
        f.ensure((to - from) * bands * 4);
        for (int k = 0; k < bands; k++) {
            double u0 = (double) k / bands, u1 = (double) (k + 1) / bands;
            double ra = r0 + (r1 - r0) * u0 * u0, rb = r0 + (r1 - r0) * u1 * u1;
            double qa = squash0 + (squash1 - squash0) * u0, qb = squash0 + (squash1 - squash0) * u1;
            // how fast the gas goes round at each edge of the band, and how much of it is left that far out
            double wa = c.t * 0.42 * Math.pow(r0 / ra, 1.5), wb = c.t * 0.42 * Math.pow(r0 / rb, 1.5);
            // nothing at the very inner edge (a soft start), brightest just outside it
            float fa = k == 0 ? 0f : alpha * (float) Math.pow(1 - u0, 0.8), fb = alpha * (float) Math.pow(1 - u1, 0.8);
            int ca = gasColor(hot, cool, u0), cb = gasColor(hot, cool, u1);
            for (int i = from; i < to; i++) {
                double a0 = i * Math.PI / 32, a1 = (i + 1) * Math.PI / 32;
                // light bent round the hole thins out toward both ends, where it meets the flat disc
                float e0 = taper ? (float) Math.min(1, 0.3 + Math.abs(DISK_S[i]) * 2.4) : 1f, e1 = taper ? (float) Math.min(1, 0.3 + Math.abs(DISK_S[i + 1]) * 2.4) : 1f;
                pt(f, DISK_C[i] * ra, DISK_S[i] * ra * qa, argb(fa * e0 * gasLight(a0, wa, k), ca));
                pt(f, DISK_C[i + 1] * ra, DISK_S[i + 1] * ra * qa, argb(fa * e1 * gasLight(a1, wa, k), ca));
                pt(f, DISK_C[i + 1] * rb, DISK_S[i + 1] * rb * qb, argb(fb * e1 * gasLight(a1, wb, k + 1), cb));
                pt(f, DISK_C[i] * rb, DISK_S[i] * rb * qb, argb(fb * e0 * gasLight(a0, wb, k + 1), cb));
            }
        }
    }

    /** How bright the gas is at an angle of the disc: streaks that go round, more light on the left (it comes at us). */
    private static float gasLight(double ang, double turned, int band) {
        double streaks = 0.8 + 0.13 * sn((ang + turned) * 3 + band * 1.3) + 0.07 * sn((ang + turned) * 7 - band * 2.1);
        return (float) Math.min(1, streaks * (0.82 - 0.18 * cs(ang)) * 1.3);
    }

    /** The colour of the gas: white-hot at the inner edge, through orange, to a dull red far out. */
    private static int gasColor(int hot, int cool, double u) {
        return u < 0.35 ? mixRgb(hot, 0xFFA43C, (float) (u / 0.35)) : mixRgb(0xFFA43C, cool, (float) ((u - 0.35) / 0.65));
    }

    // ───────────── 8 Zaćmienie ─────────────

    private static void eclipse(Frame f, Ctx c) {
        double r = 0.065;
        board(EC_X, EC_Y, EC_Z, 0);
        glow(f, 0, 0, r * 9, 0x7E9CD8, 0.22f, 24, 4);
        glow(f, 0, 0, r * 4.6, 0xBFD2F6, 0.3f, 24, 4);
        // the corona: long streamers along the sun's equator, short plumes at its poles, all swaying slowly
        for (int i = 0; i < 22; i++) {
            double ang = i * Math.PI * 2 / 22 + 0.1 * sn(c.t * 0.11 + i * 1.7) + c.t * 0.004;
            double equator = Math.abs(cs(ang - 0.35));
            double len = r * (2.0 + 3.6 * equator * (0.6 + 0.4 * rnd(i, 801)) + 0.35 * sn(c.t * 0.23 + i * 2.9));
            shaft(f, 0, 0, ang, r * 0.9, len, r * (0.16 + 0.1 * rnd(i, 802)), r * 0.03, 0xEAF2FF, (float) (0.4 + 0.25 * equator));
        }
        f.ensure(48 * 4);
        for (int i = 0; i < 48; i++) {
            double ang = i * Math.PI * 2 / 48 + 0.03 * sn(c.t * 0.3 + i);
            double len = r * (1.5 + 0.8 * rnd(i, 803) + 0.2 * sn(c.t * 0.5 + i * 1.3));
            beam(f, 0, 0, ang, r * 0.95, len, r * 0.03, r * 0.004, argb(0.5f, 0xFFFFFF), argb(0f, 0xDCE8FF));
        }
        hoop(f, 0, 0, r * 0.98, r * 1.5, 1, 0, argb(0.9f, 0xFFFFFF), argb(0f, 0xDCE8FF), 40, 0, Math.PI * 2);
        // prominences: small red flames standing on the edge of the sun
        for (int i = 0; i < 4; i++) {
            double ang = 0.7 + i * 1.45 + 0.4 * rnd(i, 804), h = r * (0.1 + 0.05 * sn(c.t * 0.35 + i * 2));
            glow(f, cs(ang) * (r + h * 0.4), sn(ang) * (r + h * 0.4), h * 1.3, h * 0.8, ang, 0xFF5A8A, 0xFF2A5A, 0.95f, 8, 2);
        }
        // the diamond ring: the last bead of sunlight, breathing – its rays first, so the moon covers their inner halves
        float bead = (float) (0.8 + 0.2 * sn(c.t * 0.7));
        double ga = cs(2.4) * r, gb = sn(2.4) * r;
        glow(f, ga, gb, r * 1.1, 0xFFFFFF, 0.55f * bead, 16, 3);
        for (int i = 0; i < 3; i++) glint(f, ga, gb, 2.4 + i * Math.PI / 3 + 0.1 * sn(c.t * 0.2), r * (i == 0 ? 2.6 : 1.5) * bead, r * 0.05, 0xFFFFFF, 0.8f * bead);
        // the moon: black, with the faintest earthshine
        ball(f, 0, 0, r, 0x0B0F18, 0x04060A, 1f, 48);
        glow(f, ga * 1.03, gb * 1.03, r * 0.3, 0xFFFFFF, 1f, 12, 2);
        // smaller beads beside it
        glow(f, cs(2.62) * r, sn(2.62) * r, r * 0.09, 0xFFFFFF, 0.9f, 6, 1);
        glow(f, cs(2.2) * r, sn(2.2) * r, r * 0.07, 0xFFFFFF, 0.8f, 6, 1);
    }

    // ───────────── 9 Retro ─────────────

    /** The synthwave sun: yellow down to pink, cut by stripes that run down its lower half and grow as they go. */
    private static void retroSun(Frame f, Ctx c) {
        double r = 0.25;
        board(RETRO_X, RETRO_Y, RETRO_Z, 0);
        float beat = (float) (0.5 + 0.5 * sn(c.t * 0.8));
        glow(f, 0, 0, r * 2.6, 0xFF4FA0, 0.3f + 0.06f * beat, 24, 4);
        glow(f, 0, 0, r * 1.5, 0xFF7A5A, 0.3f, 24, 3);
        int stripes = 7;
        double shift = frac(c.t * 0.09);
        double top = 1;
        f.ensure(80 * 12);
        for (int i = 0; i <= stripes; i++) {
            // the gap under this piece: it starts as nothing near the middle and is at its widest at the bottom
            double p = (i + shift) / stripes, mid = 0.34 - p * 1.34, half = 0.06 * p;
            double bottom = i == stripes ? -1 : mid + half;
            for (double y1 = top; y1 > bottom + 1e-6; ) {
                double y0 = Math.max(bottom, y1 - (Math.abs(y1) > 0.8 ? 0.025 : 0.07));
                double w0 = Math.sqrt(Math.max(0, 1 - y0 * y0)) * r, w1 = Math.sqrt(Math.max(0, 1 - y1 * y1)) * r, e = r * 0.02;
                int c0 = argb(1f, retroColor(y0)), c1 = argb(1f, retroColor(y1)), t0 = c0 & 0xFFFFFF, t1 = c1 & 0xFFFFFF;
                pt(f, -w0, y0 * r, c0);
                pt(f, w0, y0 * r, c0);
                pt(f, w1, y1 * r, c1);
                pt(f, -w1, y1 * r, c1);
                // a soft edge on both sides
                pt(f, w0, y0 * r, c0);
                pt(f, w0 + e, y0 * r, t0);
                pt(f, w1 + e, y1 * r, t1);
                pt(f, w1, y1 * r, c1);
                pt(f, -w0 - e, y0 * r, t0);
                pt(f, -w0, y0 * r, c0);
                pt(f, -w1, y1 * r, c1);
                pt(f, -w1 - e, y1 * r, t1);
                y1 = y0;
            }
            top = mid - half;
            if (top <= -1) break;
        }
    }

    private static int retroColor(double y) {
        return y > 0.2 ? mixRgb(0xFF9A4A, 0xFFE85A, (float) ((y - 0.2) / 0.8)) : mixRgb(0xFF2E8A, 0xFF9A4A, (float) ((y + 1) / 1.2));
    }

    private static final float[] PEAKS = new float[121];

    static {
        for (int i = 0; i < 120; i++) {
            double az = i * 3.0, n = fbm(Math.cos(Math.toRadians(az)) * 3.1 + 5, 0.5, Math.sin(Math.toRadians(az)) * 3.1, 4);
            double ridge = 1 - Math.abs(2 * fbm(Math.cos(Math.toRadians(az)) * 7 + 1, 2.5, Math.sin(Math.toRadians(az)) * 7, 3) - 1);
            // lower in front of the sun, so it stands clear
            double gap = 1 - 0.75 * Math.exp(-Math.pow((az - 180) / 26, 2));
            PEAKS[i] = (float) ((1.2 + 9 * n * ridge) * gap + 0.6);
        }
        PEAKS[120] = PEAKS[0];
    }

    /** Mountains of the grid all around: dark shapes that melt into the haze below, edged with a line of neon. */
    private static void retroPeaks(Frame f, Ctx c) {
        f.ensure(120 * 20);
        for (int i = 0; i < 120; i++) {
            double a0 = i * 3.0, a1 = a0 + 3, h0 = PEAKS[i], h1 = PEAKS[i + 1];
            int fill = 0x12031F;
            sky(f, a0, 0.4, argb(0f, fill));
            sky(f, a1, 0.4, argb(0f, fill));
            sky(f, a1, h1, argb(0.9f, fill));
            sky(f, a0, h0, argb(0.9f, fill));
            // light runs along the ridge
            float l0 = (float) (0.62 + 0.38 * sn(a0 * RAD * 3 - c.t * 0.7)), l1 = (float) (0.62 + 0.38 * sn(a1 * RAD * 3 - c.t * 0.7));
            int n0 = mixRgb(0xFF3AC8, 0x4AE8FF, (float) (0.5 + 0.5 * sn(a0 * RAD * 2 + 1))), n1 = mixRgb(0xFF3AC8, 0x4AE8FF, (float) (0.5 + 0.5 * sn(a1 * RAD * 2 + 1)));
            sky(f, a0, h0 - 0.55, argb(0f, n0));
            sky(f, a1, h1 - 0.55, argb(0f, n1));
            sky(f, a1, h1, argb(0.9f * l1, n1));
            sky(f, a0, h0, argb(0.9f * l0, n0));
            sky(f, a0, h0, argb(0.9f * l0, n0));
            sky(f, a1, h1, argb(0.9f * l1, n1));
            sky(f, a1, h1 + 0.5, argb(0f, n1));
            sky(f, a0, h0 + 0.5, argb(0f, n0));
            // the lines of the grid down each slope
            sky(f, a0 - 0.12, h0, argb(0.5f * l0, n0));
            sky(f, a0 + 0.12, h0, argb(0.5f * l0, n0));
            sky(f, a0 + 0.12, 0.6, argb(0f, n0));
            sky(f, a0 - 0.12, 0.6, argb(0f, n0));
        }
    }

    // ───────────── 10 Mgławica ─────────────

    private static final double[] RING_NEBULA = dir(104, 33);

    /** A ring of gas blown off by a dying star: red outside, green and blue inside, the white dwarf in the middle. */
    private static void ringNebula(Frame f, Ctx c) {
        double r = 0.085;
        float breath = (float) (0.85 + 0.15 * sn(c.t * 0.25));
        board(RING_NEBULA[0], RING_NEBULA[1], RING_NEBULA[2], 0.5 + c.t * 0.004);
        glow(f, 0, 0, r * 2.6, r * 2.2, 0, 0xFF5A8A, 0x8A3AC8, 0.22f * breath, 20, 3);
        glow(f, 0, 0, r * 1.05, r * 0.8, 0, 0x3FE0D0, 0x3FA0FF, 0.5f, 16, 2);
        hoop(f, 0, 0, r * 0.62, r * 0.95, 0.78, 0, argb(0f, 0x58E0D0), argb(0.8f * breath, 0xFFB06A), 32, 0, Math.PI * 2);
        hoop(f, 0, 0, r * 0.95, r * 1.12, 0.78, 0, argb(0.8f * breath, 0xFFB06A), argb(0.75f * breath, 0xFF4A7A), 32, 0, Math.PI * 2);
        hoop(f, 0, 0, r * 1.12, r * 1.5, 0.78, 0, argb(0.75f * breath, 0xFF4A7A), argb(0f, 0xC83AA0), 32, 0, Math.PI * 2);
        // knots in the ring
        for (int i = 0; i < 9; i++) {
            double ang = i * 0.7 + rnd(i, 1001), rad = r * (0.95 + 0.14 * rnd(i, 1002));
            glow(f, cs(ang) * rad, sn(ang) * rad * 0.78, r * 0.16, 0xFFE9C8, (float) (0.3 + 0.2 * sn(c.t * 0.4 + i * 2)), 6, 1);
        }
        glint(f, 0, 0, 0.4, r * 0.5, r * 0.02, 0xFFFFFF, 0.7f);
        glint(f, 0, 0, 0.4 + Math.PI / 2, r * 0.5, r * 0.02, 0xFFFFFF, 0.7f);
        glow(f, 0, 0, r * 0.1, 0xFFFFFF, 1f, 8, 1);
    }

    // ───────────── 11 Krwawy księżyc ─────────────

    private static void bloodMoon(Frame f, Ctx c) {
        double r = 0.15;
        float breath = (float) (0.5 + 0.5 * sn(c.t * 0.45));
        board(BM_X, BM_Y, BM_Z, 0);
        glow(f, 0, 0, r * 5.2, 0xA80C16, 0.26f + 0.08f * breath, 24, 4);
        // red light streaming out of it, turning slowly
        for (int i = 0; i < 14; i++) {
            double ang = i * Math.PI * 2 / 14 + c.t * 0.012 + 0.2 * rnd(i, 1101);
            shaft(f, 0, 0, ang, r * 1.05, r * (2.6 + 1.6 * rnd(i, 1102)) * (1 + 0.12 * sn(c.t * 0.3 + i * 2.2)), r * 0.2, r * 0.5, 0xFF2A22, 0.11f + 0.05f * breath);
        }
        glow(f, 0, 0, r * 2.3, 0xFF3A2A, 0.34f + 0.12f * breath, 24, 4);
        board(BM_X, BM_Y, BM_Z, 0.25);
        play(f, sprite(SPR_BLOOD_MOON), 0, 0, r, 1f);
        // mist drifting across the sky and across the moon
        drawPuffs(f, c, puffs(18), 0.85f, 0, c.t * 0.006, 6, 2, 0.3f, 0);
    }

    // ───────────── 12–15, 20: day skies ─────────────

    /** Birds far away: a small flock in a loose V crossing the morning sky, wings beating. */
    private static void birds(Frame f, Ctx c, float alpha) {
        if (alpha <= 0.03f) return;
        double p = frac(c.t / 80);
        float a = alpha * pulse(p, 0.12, 0.12);
        if (a <= 0.03f) return;
        double az = 58 + p * 64, el = 17 + 2.5 * sn(c.t * 0.07);
        f.ensure(11 * 8);
        for (int i = 0; i < 11; i++) {
            int row = (i + 1) / 2, side = i % 2 == 0 ? 1 : -1;
            boardAt(az - row * 1.5 + 0.3 * sn(c.t * 0.5 + i), el + side * row * 0.8 + 0.2 * sn(c.t * 0.7 + i * 1.3), -0.1);
            double s = 0.0085, flap = 0.55 * sn(c.t * 6.2 + i * 1.1);
            int col = argb(a * 0.85f, 0x4A3050), tip = argb(a * 0.5f, 0x4A3050);
            // two wings from the body, their tips going up and down
            pt(f, 0, 0, col);
            pt(f, s * 0.5, s * (0.25 + 0.3 * flap), col);
            pt(f, s, s * flap, tip);
            pt(f, s * 0.5, s * (0.02 + 0.3 * flap), col);
            pt(f, 0, 0, col);
            pt(f, -s * 0.5, s * (0.02 + 0.3 * flap), col);
            pt(f, -s, s * flap, tip);
            pt(f, -s * 0.5, s * (0.25 + 0.3 * flap), col);
        }
    }

    private static final int[] BOKEH = {0xFFFFFF, 0xFFD9F0, 0xD9E0FF, 0xFFF0C8, 0xD0FFF4};

    /** Soft round lights floating up slowly, big and faint, in the colours of sweets. */
    private static void bokeh(Frame f, Ctx c, float alpha) {
        if (alpha <= 0.03f) return;
        for (int i = 0; i < 24; i++) {
            double p = frac(rnd(i, 1401) + c.t * (0.006 + 0.006 * rnd(i, 1402)));
            float a = alpha * pulse(p, 0.2, 0.3) * (float) (0.2 + 0.16 * rnd(i, 1403));
            if (a <= 0.01f) continue;
            boardAt(rnd(i, 1404) * 360 + 7 * sn(c.t * 0.05 + i * 2.1), 3 + p * 48, 0);
            double r = 0.022 + 0.05 * rnd(i, 1405);
            int col = BOKEH[i % BOKEH.length];
            glow(f, 0, 0, r, col, a, 12, 2);
            hoop(f, 0, 0, r * 0.62, r * 0.7, 1, 0, argb(0f, col), argb(a * 1.3f, col), 12, 0, Math.PI * 2);
            hoop(f, 0, 0, r * 0.7, r * 0.76, 1, 0, argb(a * 1.3f, col), argb(0f, col), 12, 0, Math.PI * 2);
        }
    }

    private static final double[] ICE_SUN = dir(300, 24);

    /** A cold sun in air full of ice: the ring of light around it, a sun dog on each side, a pillar through it. */
    private static void iceSun(Frame f, Ctx c, float alpha) {
        if (alpha <= 0.02f) return;
        float shimmer = (float) (0.88 + 0.12 * sn(c.t * 0.4));
        double h = 0.404; // 22° on the board
        sun(f, c, ICE_SUN[0], ICE_SUN[1], ICE_SUN[2], 0.034, 0xFFFFFF, 0xCFF0FF, alpha, 0.7f);
        board(ICE_SUN[0], ICE_SUN[1], ICE_SUN[2], 0);
        // the halo: a sharp reddish inner edge, pale blue outward
        hoop(f, 0, 0, h * 0.955, h, 1, 0, argb(0f, 0xFFD9C0), argb(0.34f * alpha * shimmer, 0xFFE9D8), 56, 0, Math.PI * 2);
        hoop(f, 0, 0, h, h * 1.16, 1, 0, argb(0.34f * alpha * shimmer, 0xFFFFFF), argb(0f, 0xBFE6FF), 56, 0, Math.PI * 2);
        // the line through the sun and the dogs, and the pillar
        glow(f, 0, 0, h * 1.9, 0.012, 0, 0xFFFFFF, 0xDFF4FF, 0.2f * alpha, 12, 2);
        glow(f, 0, 0.02, 0.016, h * 0.95, 0, 0xFFFFFF, 0xDFF4FF, 0.3f * alpha * shimmer, 12, 2);
        for (int side = -1; side <= 1; side += 2) {
            double a = side * h * 1.02;
            glow(f, a + side * 0.035, 0, 0.085, 0.024, 0, 0xD9F2FF, 0xBFE6FF, 0.42f * alpha * shimmer, 10, 2);
            glow(f, a, 0, 0.034, 0.03, 0, 0xFFF4E0, 0xFFD0A8, 0.85f * alpha * shimmer, 10, 2);
            glow(f, a, 0, 0.012, 0xFFFFFF, alpha, 8, 1);
        }
        // the arc touching the top of the halo
        glow(f, 0, h * 1.01, 0.11, 0.018, 0, 0xFFFFFF, 0xFFE9D8, 0.4f * alpha * shimmer, 10, 2);
    }

    // ───────────── 16 Burza ─────────────

    /** When the storm's lightning last struck before `seconds` – {@link #strikeAz} is where. */
    private static double strikeAt(double seconds) {
        long slot = (long) Math.floor(seconds / 5.0);
        return slot * 5.0 + rnd(slot, 7919) * 3.5;
    }

    private static double strikeAz(double seconds) {
        return rnd((long) Math.floor(seconds / 5.0), 7920) * 360;
    }

    /** How bright a lightning is `dt` seconds after it struck: up in a blink, two flickers, gone in half a second. */
    private static float strike(double dt) {
        if (dt <= 0 || dt >= 0.6) return 0f;
        double a = dt < 0.025 ? dt / 0.025 : Math.exp(-(dt - 0.025) / 0.07);
        if (dt > 0.16) {
            double d = dt - 0.16;
            a = Math.max(a, 0.8 * (d < 0.02 ? d / 0.02 : Math.exp(-(d - 0.02) / 0.1)));
        }
        return (float) (a * (1 - smooth(0.45, 0.6, dt)));
    }

    /** Lightning: the whole sky lights up for a moment every few seconds (Burza only). */
    private static float flash(int sky, Ctx c) {
        return sky == 16 ? strike(c.t - strikeAt(c.t)) * 0.5f : 0f;
    }

    /** Where the storm's lightning strikes at `seconds` (azimuth in degrees), NaN when there is none (for the pictures). */
    public static double boltAzimuth(double seconds) {
        double dt = seconds - strikeAt(seconds);
        return dt < 0 || dt > 0.07 ? Double.NaN : strikeAz(seconds);
    }

    /** Far lightning inside the clouds: a patch of cloud glows for a moment, now here, now there. */
    private static void sheetLightning(Frame f, Ctx c) {
        for (int lane = 0; lane < 2; lane++) {
            double period = 2.7 + lane * 1.9;
            long slot = (long) Math.floor(c.t / period);
            float a = strike((c.t - slot * period - rnd(slot, 1601 + lane) * (period - 0.7)) * 0.8);
            if (a <= 0.02f) continue;
            boardAt(rnd(slot, 1603 + lane) * 360, 9 + 22 * rnd(slot, 1605 + lane), 0);
            glow(f, 0, 0, 0.42, 0.2, 0, 0xDCE6FF, 0x8A9AD8, 0.5f * a, 12, 3);
            glow(f, 0, 0, 0.13, 0.07, 0, 0xFFFFFF, 0xDCE6FF, 0.55f * a, 10, 2);
        }
    }

    /** Rain hanging under the clouds far away: grey curtains leaning in the wind, shimmering as it falls. */
    private static void rainVeils(Frame f, Ctx c) {
        f.ensure(11 * 6 * 8);
        for (int i = 0; i < 11; i++) {
            double az = i * 32.7 + 9 * rnd(i, 1611) + c.t * 0.2, w = 5 + 6 * rnd(i, 1612), top = 13 + 9 * rnd(i, 1613), lean = 3 + 3 * rnd(i, 1614);
            for (int k = 0; k < 6; k++) {
                double u0 = (k - 3) / 3.0, u1 = (k - 2) / 3.0;
                float e0 = (float) ((1 - u0 * u0) * (0.75 + 0.25 * sn(c.t * 1.3 + k * 2.1 + i))), e1 = (float) ((1 - u1 * u1) * (0.75 + 0.25 * sn(c.t * 1.3 + (k + 1) * 2.1 + i)));
                int c0 = argb(0.24f * e0, 0x9AAAB8), c1 = argb(0.24f * e1, 0x9AAAB8), off = 0x009AAAB8;
                double a0 = az + u0 * w, a1 = az + u1 * w;
                sky(f, a0, top, off);
                sky(f, a1, top, off);
                sky(f, a1 + lean * 0.5, top * 0.5, c1);
                sky(f, a0 + lean * 0.5, top * 0.5, c0);
                sky(f, a0 + lean * 0.5, top * 0.5, c0);
                sky(f, a1 + lean * 0.5, top * 0.5, c1);
                sky(f, a1 + lean, 1.2, off);
                sky(f, a0 + lean, 1.2, off);
            }
        }
    }

    /** The lightning itself: a jagged channel from the cloud to the ground with branches, in a glow. */
    private static void bolt(Frame f, Ctx c) {
        double at = strikeAt(c.t), dt = c.t - at;
        float a = strike(dt);
        if (a <= 0.02f) return;
        long slot = (long) Math.floor(c.t / 5.0);
        boardAt(strikeAz(c.t), 17, 0);
        // the cloud lit from inside where it starts, the ground where it lands
        glow(f, 0, 0.36, 0.42, 0.17, 0, 0xEAF0FF, 0x8A9AD8, 0.6f * a, 14, 3);
        double x = 0.04 * (rnd(slot, 1621) - 0.5), y = 0.4, endX = x;
        for (int i = 0; i < 13; i++) {
            double nx = x + 0.05 * (rnd(slot * 64 + i, 1622) - 0.5), ny = y - 0.057;
            boltPiece(f, x, y, nx, ny, 0.0034, a);
            // a branch now and then, off to one side, thinner
            if (i % 3 == 1) {
                double bx = nx, by = ny, side = rnd(slot * 64 + i, 1623) < 0.5 ? -1 : 1;
                for (int k = 0; k < 4; k++) {
                    double cx = bx + side * (0.02 + 0.03 * rnd(slot * 64 + i * 8 + k, 1624)), cy = by - 0.02 - 0.03 * rnd(slot * 64 + i * 8 + k, 1625);
                    boltPiece(f, bx, by, cx, cy, 0.002 * (1 - k * 0.18), a * (0.7f - k * 0.13f));
                    bx = cx;
                    by = cy;
                }
            }
            x = nx;
            y = ny;
            endX = nx;
        }
        glow(f, endX, y, 0.07, 0.035, 0, 0xFFFFFF, 0xBFD4FF, 0.7f * a, 10, 2);
    }

    private static void boltPiece(Frame f, double a0, double b0, double a1, double b1, double w, float alpha) {
        softStroke(f, a0, b0, a1, b1, w * 7, 0xAFC6FF, 0.34f * alpha, 0.34f * alpha);
        softStroke(f, a0, b0, a1, b1, w, 0xFFFFFF, alpha, alpha);
    }

    // ───────────── 17 Toksyczne ─────────────

    private static final double[] TOXIC_SUN = dir(210, 26);

    private static void toxicSun(Frame f, Ctx c) {
        double r = 0.05;
        board(TOXIC_SUN[0], TOXIC_SUN[1], TOXIC_SUN[2], 0);
        // rings of sick light going out from it, one after another
        for (int k = 0; k < 4; k++) {
            double p = frac(c.t * 0.07 + k / 4.0), rad = r * (1.4 + 9.5 * p), w = r * (0.25 + 0.9 * p);
            float a = 0.4f * pulse(p, 0.1, 0.75);
            if (a <= 0.01f) continue;
            hoop(f, 0, 0, rad - w, rad, 1, 0, argb(0f, 0xC6FF4A), argb(a, 0xDFFF8A), 32, 0, Math.PI * 2);
            hoop(f, 0, 0, rad, rad + w * 0.5, 1, 0, argb(a, 0xDFFF8A), argb(0f, 0xA8E61D), 32, 0, Math.PI * 2);
        }
        sun(f, c, TOXIC_SUN[0], TOXIC_SUN[1], TOXIC_SUN[2], r, 0xF2FFC0, 0xA8E61D, 0.9f, 0.9f);
        board(TOXIC_SUN[0], TOXIC_SUN[1], TOXIC_SUN[2], 0);
        // blotches crawling over its face
        for (int i = 0; i < 4; i++) {
            glow(f, r * 0.6 * sn(c.t * 0.09 + i * 1.9), r * 0.55 * sn(c.t * 0.07 + i * 2.7), r * 0.3, 0x5A9A10, 0.5f, 8, 1);
        }
    }

    /** Glowing spores hanging in the air, wandering, each swelling and fading. */
    private static void spores(Frame f, Ctx c) {
        for (int i = 0; i < 110; i++) {
            double tw = 0.5 + 0.5 * sn(c.t * (0.3 + 0.5 * rnd(i, 1701)) + rnd(i, 1702) * 6.28);
            float a = (float) (0.2 + 0.7 * tw * tw);
            boardAt(rnd(i, 1703) * 360 + 6 * sn(c.t * 0.06 + i * 1.3) + c.t * 0.25, 2 + 56 * rnd(i, 1704) * rnd(i, 1705) + 3 * sn(c.t * 0.08 + i * 2.2), 0);
            double s = 0.003 + 0.006 * rnd(i, 1706);
            glow(f, 0, 0, s * 4, 0xC6FF4A, 0.3f * a, 6, 1);
            int col = argb(a, 0xF2FFC0);
            room(f, 4);
            pt(f, -s, 0, col);
            pt(f, 0, -s, col);
            pt(f, s, 0, col);
            pt(f, 0, s, col);
        }
    }

    /** Bubbles rising: thin rings with a glint of light, wobbling, each fading out as it climbs. */
    private static void bubbles(Frame f, Ctx c, int rim, int inside, float alpha) {
        for (int i = 0; i < 56; i++) {
            double p = frac(rnd(i, 1711) + c.t * (0.012 + 0.02 * rnd(i, 1712)));
            float a = alpha * pulse(p, 0.08, 0.3);
            if (a <= 0.03f) continue;
            boardAt(rnd(i, 1713) * 360 + 2.5 * sn(c.t * 0.9 + i), p * 60 - 3, 0);
            double r = 0.006 + 0.014 * rnd(i, 1714), wob = 1 + 0.08 * sn(c.t * 2.3 + i);
            hoop(f, 0, 0, r * 0.74, r, wob, 0, argb(a * 0.15f, inside), argb(a, rim), 10, 0, Math.PI * 2);
            glow(f, -r * 0.38, r * 0.4, r * 0.22, 0xFFFFFF, a * 0.9f, 6, 1);
        }
    }

    // ───────────── 18 Głębia oceanu ─────────────

    /** The surface far overhead: a bright window with ripples of light running across it. */
    private static void oceanSurface(Frame f, Ctx c) {
        board(0, 1, 0, 0);
        glow(f, 0, 0, 1.25, 0xD9F8FF, 0.5f, 24, 4);
        int rings = 5, segs = 24;
        f.ensure(rings * segs * 4);
        float[] circ = circle(segs);
        for (int k = 0; k < rings; k++) {
            double r0 = 0.16 * k, r1 = 0.16 * (k + 1);
            for (int i = 0; i < segs; i++) {
                pt(f, circ[i * 2] * r0, circ[i * 2 + 1] * r0, ripple(c, circ[i * 2] * r0, circ[i * 2 + 1] * r0, k, rings));
                pt(f, circ[i * 2 + 2] * r0, circ[i * 2 + 3] * r0, ripple(c, circ[i * 2 + 2] * r0, circ[i * 2 + 3] * r0, k, rings));
                pt(f, circ[i * 2 + 2] * r1, circ[i * 2 + 3] * r1, ripple(c, circ[i * 2 + 2] * r1, circ[i * 2 + 3] * r1, k + 1, rings));
                pt(f, circ[i * 2] * r1, circ[i * 2 + 1] * r1, ripple(c, circ[i * 2] * r1, circ[i * 2 + 1] * r1, k + 1, rings));
            }
        }
    }

    private static int ripple(Ctx c, double x, double y, int ring, int rings) {
        double w = sn(x * 13 + c.t * 0.9) * sn(y * 11 - c.t * 0.7) + sn((x + y) * 8 + c.t * 0.5);
        double light = Math.max(0, w * 0.5 + 0.15);
        return argb((float) (light * light * 0.8 * (1 - (double) ring / rings)), 0xFFFFFF);
    }

    /** Light coming down through the water: two rows of shafts swaying, brightening and fading. */
    private static void oceanRays(Frame f, Ctx c) {
        f.ensure(30 * 24);
        for (int i = 0; i < 30; i++) {
            boolean near = i >= 18;
            double az = (near ? (i - 18) * 30 + 11 : i * 20) + 7 * sn(c.t * (near ? 0.21 : 0.13) + i * 1.9);
            double w = (near ? 3.4 : 5.0) + 2 * rnd(i, 1801), low = near ? 4 : 12;
            float a = (float) ((near ? 0.3 : 0.24) * (0.55 + 0.45 * sn(c.t * (0.35 + 0.3 * rnd(i, 1802)) + i * 2.4)));
            int rgb = 0xD0F8FF, off = 0x0060C8F0;
            // bright along its middle near the surface, wider and fainter going down – in three pieces, so no quad
            // spans half the sky (a quad that long would reach past the far plane)
            for (int k = 0; k < 3; k++) {
                double u0 = k / 3.0, u1 = (k + 1) / 3.0, e0 = 84 + (low - 84) * u0, e1 = 84 + (low - 84) * u1;
                double w0 = w * (1 + 1.6 * u0), w1 = w * (1 + 1.6 * u1);
                int m0 = argb(a * (float) (1 - u0), rgb), m1 = argb(a * (float) (1 - u1), rgb);
                sky(f, az - w0, e0, off);
                sky(f, az, e0, m0);
                sky(f, az, e1, m1);
                sky(f, az - w1, e1, off);
                sky(f, az + w0, e0, off);
                sky(f, az + w1, e1, off);
                sky(f, az, e1, m1);
                sky(f, az, e0, m0);
            }
        }
    }

    /** Manta rays gliding slowly overhead, dark against the light, their wings beating. */
    private static void mantas(Frame f, Ctx c) {
        for (int i = 0; i < 3; i++) {
            // each one crosses the sky on a great circle of its own
            double ang = c.t * (0.028 + 0.006 * i) + i * 1.79, lean = 0.5 + 0.35 * i, head = i * 2.1;
            double cx = cs(ang), cy = sn(ang);
            if (cy < 0.15) continue;
            double x = cx, y = cy * cs(lean), z = cy * sn(lean);
            double hx = x * cs(head) - z * sn(head), hz = x * sn(head) + z * cs(head);
            // where it is heading: a little further along its way
            double x2 = cs(ang + 0.05), y2 = sn(ang + 0.05) * cs(lean), z2 = sn(ang + 0.05) * sn(lean);
            double tx = x2 * cs(head) - z2 * sn(head) - hx, ty = y2 - y, tz = x2 * sn(head) + z2 * cs(head) - hz;
            board(hx, y, hz, 0);
            double roll = Math.atan2(tx * bvx + ty * bvy + tz * bvz, tx * bux + ty * buy + tz * buz) - Math.PI / 2;
            board(hx, y, hz, roll);
            float a = 0.8f * (float) clampD((cy - 0.15) * 4, 0, 1);
            double s = 0.1 + 0.022 * i, flap = sn(c.t * (1.1 + 0.15 * i) + i * 2);
            int dark = argb(a, 0x01263E), edge = argb(a * 0.9f, 0x0A4468);
            room(f, (MANTA.length - 2) * 4 + 12);
            // a fan round the middle of the body, both sides: the wings rise and fall, so they look shorter and their
            // tips swing forward and back
            for (int side = -1; side <= 1; side += 2) {
                for (int k = 0; k + 3 < MANTA.length; k += 2) {
                    pt(f, 0, 0, dark);
                    mantaPoint(f, side, k, s, flap, edge);
                    mantaPoint(f, side, k + 2, s, flap, edge);
                    pt(f, 0, 0, dark);
                }
            }
            // the long tail, swinging
            double sway = s * 0.1 * sn(c.t * 0.9 + i);
            pt(f, -s * 0.025, -s * 0.52, dark);
            pt(f, sway * 0.4, -s * 0.95, edge);
            pt(f, s * 0.025, -s * 0.52, dark);
            pt(f, sway * 0.4, -s * 0.95, edge);
            softStroke(f, sway * 0.4, -s * 0.95, sway, -s * 1.5, s * 0.012, 0x0A4468, a * 0.85f, 0f);
        }
    }

    /** The outline of a manta ray seen from below, its right half from the nose round to the tail (in body sizes). */
    private static final double[] MANTA = {0, 0.5, 0.06, 0.52, 0.11, 0.7, 0.17, 0.66, 0.19, 0.47, 0.36, 0.42, 0.58, 0.31, 0.8, 0.14, 0.96, -0.04, 1.0, -0.16, 0.8, -0.14, 0.56,
            -0.19, 0.34, -0.3, 0.16, -0.44, 0.05, -0.54, 0, -0.56};

    private static void mantaPoint(Frame f, int side, int k, double s, double flap, int col) {
        double x = MANTA[k], y = MANTA[k + 1];
        pt(f, side * s * x * (1 - 0.12 * x * (0.5 + 0.5 * flap)), s * (y + 0.1 * x * x * flap), col);
    }

    /** A shoal of small fish circling far off, all turning together, a flank flashing silver now and then. */
    private static void shoal(Frame f, Ctx c) {
        f.ensure(96 * 8);
        double centre = c.t * 1.4;
        for (int i = 0; i < 96; i++) {
            double u = rnd(i, 1811) - 0.5, v = rnd(i, 1812) - 0.5;
            double az = centre + u * 34 + 1.6 * sn(c.t * 0.9 + i * 1.7) + 6 * sn(c.t * 0.11 + v * 4);
            double el = 33 + v * 15 * (1 - u * u * 2) + 5 * sn(c.t * 0.09 + u * 5) + 0.7 * sn(c.t * 1.3 + i);
            boardAt(az, el, 0.08 * sn(c.t * 0.09 + u * 5 + 1.5));
            double s = 0.0068 + 0.004 * rnd(i, 1813), wag = s * 0.35 * sn(c.t * 9 + i * 2.3);
            float flashA = (float) Math.max(0, sn(c.t * 0.8 + u * 6 + i * 0.05));
            flashA = flashA * flashA * flashA;
            int col = argb(0.78f, mixRgb(0x02304E, 0xC8F4FF, flashA * 0.8f));
            pt(f, s, 0, col);
            pt(f, 0, s * 0.34, col);
            pt(f, -s * 0.8, wag * 0.3, col);
            pt(f, 0, -s * 0.34, col);
            pt(f, -s * 0.75, wag * 0.3, col);
            pt(f, -s * 1.3, wag + s * 0.3, col);
            pt(f, -s * 1.15, wag, col);
            pt(f, -s * 1.3, wag - s * 0.3, col);
        }
    }

    /** Specks drifting down through the water, catching the light. */
    private static void motes(Frame f, Ctx c) {
        f.ensure(220 * 4);
        for (int i = 0; i < 220; i++) {
            double p = frac(rnd(i, 1821) + c.t * (0.004 + 0.008 * rnd(i, 1822)));
            float big = (float) rnd(i, 1823);
            float a = pulse(p, 0.12, 0.15) * (0.25f + 0.4f * big) * (float) (0.7 + 0.3 * sn(c.t * 0.9 + i));
            if (a <= 0.03f) continue;
            boardAt(rnd(i, 1824) * 360 + 2.5 * sn(c.t * 0.2 + i), 78 - p * 80, 0);
            double s = 0.0022 + 0.003 * big;
            int col = argb(a, 0xCFF7FF);
            pt(f, -s, 0, col);
            pt(f, 0, -s, col);
            pt(f, s, 0, col);
            pt(f, 0, s, col);
        }
    }

    // ───────────── 19 Obca planeta ─────────────

    private static final double[] RING_N = normalize(-0.55, 0.62, 0.56), RING_A = normalize(-RING_N[1], RING_N[0], 0), RING_B = cross(RING_N, RING_A);
    private static final double[] ALIEN_SUNS = dir(103, 8);
    /** The bands of the giant's rings: how far off the middle line (radians), how wide, how bright, which colour. */
    private static final double[][] RING_BANDS = {{-0.034, 0.009, 0.2, 0xC8B4FF}, {-0.022, 0.011, 0.5, 0xE6D7FF}, {-0.008, 0.005, 0.3, 0xFFD9F0}, {0, 0.016, 0.42, 0xA6F5E6}, {0.019, 0.004, 0.22, 0xD9FFF4}, {0.027, 0.012, 0.16, 0x8AD0E8}};

    /** The rings of the giant this world goes round, arching across the whole sky, light running along them. */
    private static void alienRing(Frame f, Ctx c) {
        int segs = 80;
        f.ensure(segs * RING_BANDS.length * 4);
        for (double[] band : RING_BANDS) {
            int rgb = (int) band[3];
            double o0 = band[0], o1 = band[0] + band[1];
            for (int i = 0; i < segs; i++) {
                float[] circ = circle(segs);
                double c0 = circ[i * 2], s0 = circ[i * 2 + 1], c1 = circ[i * 2 + 2], s1 = circ[i * 2 + 3];
                double y0 = RING_A[1] * c0 + RING_B[1] * s0, y1 = RING_A[1] * c1 + RING_B[1] * s1;
                if (y0 < -0.06 && y1 < -0.06) continue;
                // fainter toward the horizon, brighter where the light runs
                float a0 = (float) (band[2] * clampD(y0 * 5 + 0.25, 0, 1) * (0.78 + 0.22 * sn(i * 0.26 - c.t * 0.16 + o0 * 90)));
                float a1 = (float) (band[2] * clampD(y1 * 5 + 0.25, 0, 1) * (0.78 + 0.22 * sn((i + 1) * 0.26 - c.t * 0.16 + o0 * 90)));
                ringVertex(f, c0, s0, o0, argb(a0 * 0.35f, rgb));
                ringVertex(f, c1, s1, o0, argb(a1 * 0.35f, rgb));
                ringVertex(f, c1, s1, o1, argb(a1, rgb));
                ringVertex(f, c0, s0, o1, argb(a0, rgb));
            }
        }
    }

    private static void ringVertex(Frame f, double c, double s, double off, int col) {
        double x = RING_A[0] * c + RING_B[0] * s + RING_N[0] * off, y = RING_A[1] * c + RING_B[1] * s + RING_N[1] * off, z = RING_A[2] * c + RING_B[2] * s + RING_N[2] * off;
        double k = 1 / Math.sqrt(x * x + y * y + z * z);
        f.vertex(x * k, y * k, z * k, col);
    }

    /** Two suns going down together: a big rosy one and its small blue-white companion circling it. */
    private static void alienSuns(Frame f, Ctx c) {
        sun(f, c, ALIEN_SUNS[0], ALIEN_SUNS[1], ALIEN_SUNS[2], 0.04, 0xFFF0DC, 0xFF7A8A, 1f, 0.6f);
        board(ALIEN_SUNS[0], ALIEN_SUNS[1], ALIEN_SUNS[2], 0);
        double a = 0.115 * cs(c.t * 0.015 + 0.6), b = 0.045 + 0.04 * sn(c.t * 0.015 + 0.6);
        glow(f, a, b, 0.11, 0x7AD0FF, 0.3f, 16, 3);
        for (int i = 0; i < 4; i++) glint(f, a, b, i * Math.PI / 4 + c.t * 0.02, 0.07 + 0.02 * sn(c.t * 0.7 + i), 0.003, 0xE0F4FF, 0.45f);
        glow(f, a, b, 0.036, 0xFFFFFF, 0.8f, 12, 2);
        ball(f, a, b, 0.017, 0xFFFFFF, 0xD0F0FF, 1f, 16);
    }

    /** Small lights floating low over the land, wandering and pulsing. */
    private static void fireflies(Frame f, Ctx c, int rgb, float alpha) {
        for (int i = 0; i < 50; i++) {
            double tw = sn(c.t * (0.5 + 0.7 * rnd(i, 1901)) + rnd(i, 1902) * 6.28);
            float a = alpha * (float) (0.15 + 0.85 * Math.max(0, tw));
            boardAt(rnd(i, 1903) * 360 + 5 * sn(c.t * 0.07 + i * 1.3) + 3 * sn(c.t * 0.19 + i * 2.9), 2 + 26 * rnd(i, 1904) * rnd(i, 1905) + 2.5 * sn(c.t * 0.11 + i * 0.7), 0);
            double s = 0.0028 + 0.004 * rnd(i, 1906);
            glow(f, 0, 0, s * 4.5, rgb, 0.32f * a, 6, 1);
            int col = argb(a, mixRgb(rgb, 0xFFFFFF, 0.6f));
            room(f, 4);
            pt(f, -s, 0, col);
            pt(f, 0, -s, col);
            pt(f, s, 0, col);
            pt(f, 0, s, col);
        }
    }

    // ───────────── 20 Tęcza (and the rainbow of „Efekty na niebie”) ─────────────

    private static final int[] BOW = {0x8A4CFF, 0x8A4CFF, 0x4C6BFF, 0x3FB8FF, 0x4CE07A, 0xFFE24A, 0xFF9A3A, 0xFF4A4A, 0xFF4A4A};
    private static final float[] BOW_A = {0f, 0.2f, 0.3f, 0.32f, 0.34f, 0.34f, 0.32f, 0.24f, 0f};
    private static final double[] BOW_AT = {37.2, 38, 39.1, 40.2, 41.3, 42.4, 43.5, 44.7, 45.6};

    /**
     * A rainbow around the point at azimuth `az` and elevation `el` (degrees; under the horizon: an arc): its colours
     * run into each other, the sky inside it is a little brighter; second: how strong the second, fainter bow outside
     * it is, with the colours the other way round (0 = none).
     */
    private static void rainbow(Frame f, Ctx c, float alpha, double az, double el, float second) {
        if (alpha <= 0.02f) return;
        boardAt(az, el, 0);
        alpha *= (float) (0.93 + 0.07 * sn(c.t * 0.3));
        int segs = 48;
        // the brighter sky inside the bow
        bowBand(f, Math.tan(24 * RAD), Math.tan(37.6 * RAD), 0xFFFFFF, 0f, 0xFFFFFF, 0.1f * alpha, segs);
        for (int k = 0; k + 1 < BOW.length; k++) {
            bowBand(f, Math.tan(BOW_AT[k] * RAD), Math.tan(BOW_AT[k + 1] * RAD), BOW[k], BOW_A[k] * alpha, BOW[k + 1], BOW_A[k + 1] * alpha, segs);
        }
        if (second > 0) {
            for (int k = 0; k + 1 < BOW.length; k += 2) {
                int a = BOW.length - 1 - k, b = Math.max(0, a - 2);
                bowBand(f, Math.tan((50 + k * 0.6) * RAD), Math.tan((50 + (k + 2) * 0.6) * RAD), BOW[a], BOW_A[a] * alpha * second, BOW[b], BOW_A[b] * alpha * second, segs);
            }
        }
    }

    /** One band of a bow on the board (its upper half), from the radius r0 to r1, fading out toward the ground. */
    private static void bowBand(Frame f, double r0, double r1, int rgb0, float a0, int rgb1, float a1, int segs) {
        float[] circ = circle(segs * 2);
        f.ensure(segs * 4);
        for (int i = 0; i < segs; i++) {
            double c0 = circ[i * 2], s0 = circ[i * 2 + 1], c1 = circ[i * 2 + 2], s1 = circ[i * 2 + 3];
            // how high this piece of the bow stands (the sine of its elevation at its outer edge)
            double h0 = (by + bvy * s0 * r1) / Math.sqrt(1 + r1 * r1), h1 = (by + bvy * s1 * r1) / Math.sqrt(1 + r1 * r1);
            if (h0 < -0.03 && h1 < -0.03) continue;
            float f0 = (float) clampD(h0 * 7 + 0.12, 0, 1), f1 = (float) clampD(h1 * 7 + 0.12, 0, 1);
            pt(f, c0 * r0, s0 * r0, argb(a0 * f0, rgb0));
            pt(f, c1 * r0, s1 * r0, argb(a0 * f1, rgb0));
            pt(f, c1 * r1, s1 * r1, argb(a1 * f1, rgb1));
            pt(f, c0 * r1, s0 * r1, argb(a1 * f0, rgb1));
        }
    }

    // ───────────── 21 Wiśniowe ─────────────

    /** Cherry petals: far ones like dust on the wind, nearer ones tumbling as they fall, all carried by the gusts. */
    private static void petals(Frame f, Ctx c, float alpha) {
        if (alpha <= 0.03f) return;
        f.ensure(330 * 4);
        for (int i = 0; i < 330; i++) {
            int layer = i < 170 ? 0 : i < 280 ? 1 : 2;
            double fall = (0.008 + 0.006 * rnd(i, 2101)) * (1 + layer * 0.7), wind = (2.2 + 2.2 * rnd(i, 2102)) * (1 + layer * 0.8);
            double p = frac(rnd(i, 2103) + c.t * fall);
            float a = alpha * pulse(p, 0.1, 0.14) * (layer == 0 ? 0.62f : 0.85f);
            if (a <= 0.03f) continue;
            // gusts: the wind swells and drops, the same for every petal of a layer
            double gust = 5 * (1 + layer) * sn(c.t * 0.21 + layer * 1.3) + 2 * sn(c.t * 0.57 + i * 0.01);
            boardAt(rnd(i, 2104) * 360 + c.t * wind + gust + 3 * sn(c.t * 0.8 + i), 72 - p * 78 + 1.5 * sn(c.t * 0.6 + i * 1.9), c.t * (0.6 + 1.2 * rnd(i, 2105)) + i);
            double s = (0.006 + 0.005 * rnd(i, 2106)) * (1 + layer * 1.1);
            // tumbling: it turns its face toward us and away
            double face = cs(c.t * (1.1 + 1.4 * rnd(i, 2107)) + i * 1.7);
            double w = s * 0.62 * (0.25 + 0.75 * Math.abs(face));
            int rgb = mixRgb(i % 3 == 0 ? 0xFFE3EE : 0xFFC3D9, 0xFFFFFF, (float) (0.35 * Math.max(0, face)));
            int tip = argb(a, rgb), root = argb(a, mixRgb(rgb, 0xF27AA6, 0.45f));
            pt(f, 0, s, tip);
            pt(f, w, s * 0.1, tip);
            pt(f, 0, -s * 0.85, root);
            pt(f, -w, s * 0.1, tip);
        }
    }

    // ───────────── 22 Ametyst ─────────────

    private static final double[] GEM = dir(112, 39);
    private static final int[] GEM_SHADE = {0xF4D8FF, 0xD9A8FF, 0xA06AE0, 0x6A3CB0, 0x8A54CC, 0xC890F8};

    /** A cut stone seen from above (recorded): the table in the middle, six facets around it, lit from the upper left. */
    private static void gemSprite() {
        for (int k = 0; k < 6; k++) {
            double a0 = k * Math.PI / 3 + Math.PI / 6, a1 = a0 + Math.PI / 3;
            double x0 = Math.cos(a0), y0 = Math.sin(a0), x1 = Math.cos(a1), y1 = Math.sin(a1);
            int col = argb(1f, GEM_SHADE[k]), inner = argb(1f, mixRgb(GEM_SHADE[k], 0xFFFFFF, 0.3f)), table = argb(1f, mixRgb(GEM_SHADE[k], 0xFFE9FF, 0.6f));
            pt(null, x0 * 0.52, y0 * 0.52, inner);
            pt(null, x0, y0, col);
            pt(null, x1, y1, col);
            pt(null, x1 * 0.52, y1 * 0.52, inner);
            pt(null, 0, 0, argb(1f, 0xFFF4FF));
            pt(null, x0 * 0.52, y0 * 0.52, table);
            pt(null, x1 * 0.52, y1 * 0.52, table);
            pt(null, 0, 0, argb(1f, 0xFFF4FF));
        }
        for (int k = 0; k < 6; k++) {
            double a0 = k * Math.PI / 3 + Math.PI / 6, a1 = a0 + Math.PI / 3;
            double x0 = Math.cos(a0), y0 = Math.sin(a0), x1 = Math.cos(a1), y1 = Math.sin(a1);
            softStroke(null, x0 * 0.52, y0 * 0.52, x0, y0, 0.03, 0xFFFFFF, 0.75f, 0.4f);
            softStroke(null, x0 * 0.52, y0 * 0.52, x1 * 0.52, y1 * 0.52, 0.028, 0xFFFFFF, 0.7f, 0.7f);
            softStroke(null, x0, y0, x1, y1, 0.035, 0xFFE9FF, 0.6f, 0.6f);
        }
    }

    /** A moon cut like a gem, turning slowly: light runs round its facets, long glints stand out from its corners. */
    private static void gemMoon(Frame f, Ctx c) {
        double r = 0.07, turn = c.t * 0.03;
        board(GEM[0], GEM[1], GEM[2], 0);
        glow(f, 0, 0, r * 5.5, 0xB070F0, 0.26f, 24, 4);
        glow(f, 0, 0, r * 2.4, 0xFFB8F0, (float) (0.3 + 0.08 * sn(c.t * 0.5)), 20, 3);
        for (int i = 0; i < 6; i++) {
            float a = (float) (0.3 + 0.3 * Math.max(0, sn(c.t * 0.5 - i * 1.05)));
            glint(f, 0, 0, i * Math.PI / 6 - turn * 0.5, r * (i % 2 == 0 ? 4.2 : 2.6), r * 0.05, 0xFFE9FF, a);
        }
        board(GEM[0], GEM[1], GEM[2], turn);
        play(f, sprite(SPR_GEM), 0, 0, r, 1f);
        // the light going round: each facet in turn catches it
        f.ensure(24);
        for (int k = 0; k < 6; k++) {
            float a = (float) Math.max(0, sn(c.t * 0.6 - k * 1.047));
            a = a * a * a * 0.7f;
            if (a <= 0.02f) continue;
            double a0 = k * Math.PI / 3 + Math.PI / 6, a1 = a0 + Math.PI / 3;
            pt(f, cs(a0) * 0.52 * r, sn(a0) * 0.52 * r, argb(a * 0.3f, 0xFFFFFF));
            pt(f, cs(a0) * r, sn(a0) * r, argb(a, 0xFFFFFF));
            pt(f, cs(a1) * r, sn(a1) * r, argb(a * 0.3f, 0xFFFFFF));
            pt(f, cs(a1) * 0.52 * r, sn(a1) * 0.52 * r, argb(a * 0.2f, 0xFFFFFF));
        }
    }

    /** Crystals hanging in the sky among the stars: long shards, light on one side, flashing when they catch the light. */
    private static void crystals(Frame f, Ctx c) {
        double ct = cs(c.turn), st = sn(c.turn);
        for (int i = 0; i < 54; i++) {
            double z0 = rnd(i, 2201) * 2 - 1, w = Math.sqrt(1 - z0 * z0), ang = rnd(i, 2202) * 6.28;
            double x0 = w * cs(ang), y0 = w * sn(ang);
            double x = x0 * ct - y0 * st, y1 = x0 * st + y0 * ct, y = y1 * tiltC + z0 * tiltS, z = z0 * tiltC - y1 * tiltS;
            if (y < 0.1) continue;
            double kind = rnd(i, 2203);
            int rgb = kind < 0.33 ? 0xFF9BEA : kind < 0.66 ? 0xC7A2FF : 0xF4E6FF;
            double flashing = Math.max(0, sn(c.t * (0.35 + 0.5 * rnd(i, 2204)) + rnd(i, 2205) * 6.28));
            flashing = flashing * flashing * flashing;
            float a = (float) (Math.min(1, (y - 0.1) * 6) * (0.55 + 0.45 * flashing));
            board(x, y, z, (rnd(i, 2206) - 0.5) * 0.9);
            double s = 0.008 + 0.017 * rnd(i, 2207) * rnd(i, 2208);
            glow(f, 0, 0, s * 2.6, rgb, 0.26f * a, 6, 1);
            int light = argb(a, mixRgb(rgb, 0xFFFFFF, 0.55f)), dark = argb(a, mixRgb(rgb, 0x4A1E86, 0.45f));
            room(f, 8);
            pt(f, 0, s * 1.5, light);
            pt(f, 0, -s * 1.5, light);
            pt(f, -s * 0.42, -s * 0.2, light);
            pt(f, -s * 0.42, s * 0.5, light);
            pt(f, 0, s * 1.5, dark);
            pt(f, s * 0.42, s * 0.5, dark);
            pt(f, s * 0.42, -s * 0.2, dark);
            pt(f, 0, -s * 1.5, dark);
            if (flashing > 0.05) {
                float fa = (float) flashing * (float) Math.min(1, (y - 0.1) * 6);
                glint(f, 0, s * 0.5, 0, s * 3.2, s * 0.09, 0xFFFFFF, fa);
                glint(f, 0, s * 0.5, Math.PI / 2, s * 3.2, s * 0.09, 0xFFFFFF, fa);
            }
        }
    }

    // ───────────── 23 Neon ─────────────

    private static final double[] NEON_GLOBE = dir(30, 21);

    /** A line of neon on the board along an ellipse: a wide soft light with a thin bright tube inside it. */
    private static void neonHoop(Frame f, double a, double b, double r, double squash, double rot, int rgb, float alpha, int segs) {
        if (alpha <= 0.02f) return;
        double w = 0.011;
        hoop(f, a, b, r - w, r, squash, rot, argb(0f, rgb), argb(alpha * 0.55f, rgb), segs, 0, Math.PI * 2);
        hoop(f, a, b, r, r + w, squash, rot, argb(alpha * 0.55f, rgb), argb(0f, rgb), segs, 0, Math.PI * 2);
        hoop(f, a, b, r - 0.0016, r + 0.0016, squash, rot, argb(alpha, mixRgb(rgb, 0xFFFFFF, 0.7f)), argb(alpha, mixRgb(rgb, 0xFFFFFF, 0.7f)), segs, 0, Math.PI * 2);
    }

    /** A globe drawn in lines of neon, turning: its outline, three circles of latitude, the meridians going round. */
    private static void neonGlobe(Frame f, Ctx c) {
        double r = 0.16, tilt = 0.3;
        float hum = (float) (0.9 + 0.1 * sn(c.t * 2.1) * sn(c.t * 0.37));
        board(NEON_GLOBE[0], NEON_GLOBE[1], NEON_GLOBE[2], 0.2);
        glow(f, 0, 0, r * 2.6, 0xB040FF, 0.22f, 24, 4);
        ball(f, 0, 0, r, 0x10042A, 0x1A0840, 0.55f, 32);
        for (int k = 0; k < 4; k++) {
            double lon = k * Math.PI / 4 + c.t * 0.11, wide = Math.abs(sn(lon));
            if (wide < 0.04) continue;
            neonHoop(f, 0, 0, r, wide, Math.PI / 2, mixRgb(0xFF2AD0, 0x2AE8FF, (float) (0.5 + 0.5 * cs(lon))), 0.75f * hum * (float) Math.min(1, wide * 4), 24);
        }
        for (int k = -1; k <= 1; k++) {
            double lat = k * 0.72, rad = r * Math.cos(lat);
            neonHoop(f, 0, r * Math.sin(lat) * Math.cos(tilt), rad, Math.sin(tilt), 0, k == 0 ? 0x2AE8FF : 0xFF2AD0, 0.8f * hum, 24);
        }
        neonHoop(f, 0, 0, r, 1, 0, 0xFFFFFF, 0.9f * hum, 40);
    }

    /** A faint grid of light over the whole sky, pulses running up its lines. */
    private static void neonGrid(Frame f, Ctx c) {
        f.ensure(24 * 5 * 8 + 3 * 48 * 8 + 24 * 30);
        for (int m = 0; m < 24; m++) {
            double az = m * 15;
            int rgb = mixRgb(0xFF1AC8, 0x00C8FF, (float) (0.5 + 0.5 * sn(az * RAD)));
            double w = 0.22 / Math.max(0.3, 1);
            for (int k = 0; k < 5; k++) {
                double e0 = 24 + k * 12.4, e1 = e0 + 12.4;
                float a0 = 0.17f * (float) Math.min(1, k * 0.5 + 0.15), a1 = 0.17f * (float) Math.min(1, (k + 1) * 0.5 + 0.15) * (k == 4 ? 0f : 1f);
                double w0 = w / cs(e0 * RAD), w1 = w / Math.max(0.12, cs(e1 * RAD));
                sky(f, az - w0, e0, argb(0f, rgb));
                sky(f, az - w1, e1, argb(0f, rgb));
                sky(f, az, e1, argb(a1, rgb));
                sky(f, az, e0, argb(a0, rgb));
                sky(f, az, e0, argb(a0, rgb));
                sky(f, az, e1, argb(a1, rgb));
                sky(f, az + w1, e1, argb(0f, rgb));
                sky(f, az + w0, e0, argb(0f, rgb));
            }
            // a pulse of light climbing the line
            double p = frac(c.t * (0.05 + 0.03 * rnd(m, 2301)) + rnd(m, 2302));
            boardAt(az, 24 + p * 58, 0);
            glow(f, 0, 0, 0.007, 0.03, 0, 0xFFFFFF, rgb, 0.7f * pulse(p, 0.15, 0.3), 6, 1);
        }
        for (int k = 0; k < 3; k++) {
            double el = 36.4 + k * 12.4, w = 0.22;
            for (int i = 0; i < 48; i++) {
                double a0 = i * 7.5, a1 = a0 + 7.5;
                int r0 = mixRgb(0xFF1AC8, 0x00C8FF, (float) (0.5 + 0.5 * sn(a0 * RAD))), r1 = mixRgb(0xFF1AC8, 0x00C8FF, (float) (0.5 + 0.5 * sn(a1 * RAD)));
                float a = 0.15f;
                sky(f, a0, el - w, argb(0f, r0));
                sky(f, a1, el - w, argb(0f, r1));
                sky(f, a1, el, argb(a, r1));
                sky(f, a0, el, argb(a, r0));
                sky(f, a0, el, argb(a, r0));
                sky(f, a1, el, argb(a, r1));
                sky(f, a1, el + w, argb(0f, r1));
                sky(f, a0, el + w, argb(0f, r0));
            }
        }
    }

    /** Beams of searchlights sweeping slowly across the sky from beyond the horizon. */
    private static void neonBeams(Frame f, Ctx c) {
        for (int i = 0; i < 5; i++) {
            boardAt(i * 72 + 20, 1.5, 0);
            double ang = Math.PI / 2 + 0.75 * sn(c.t * (0.11 + 0.03 * i) + i * 1.7);
            shaft(f, 0, 0, ang, 0.02, 0.9, 0.012, 0.085, i % 2 == 0 ? 0x4AE8FF : 0xFF4AD8, 0.2f);
        }
    }

    private static final double[] NEON_ELS = {1.2, 3, 5.5, 9, 14, 21};

    /** Thin glowing lines along the horizon, light running round them. */
    private static void neonLines(Frame f, Ctx c) {
        int segs = 48;
        f.ensure(NEON_ELS.length * segs * 8);
        for (int k = 0; k < NEON_ELS.length; k++) {
            float beat = 0.7f + 0.3f * (float) sn(c.t * 1.3 + k);
            double el = NEON_ELS[k], w = 0.38 + k * 0.09, dir = k % 2 == 0 ? 1 : -1;
            for (int i = 0; i < segs; i++) {
                double a0 = i * 360.0 / segs, a1 = (i + 1) * 360.0 / segs;
                int c0 = mixRgb(0xFF00C8, 0x00E5FF, (float) (0.5 + 0.5 * sn(a0 * RAD))), c1 = mixRgb(0xFF00C8, 0x00E5FF, (float) (0.5 + 0.5 * sn(a1 * RAD)));
                float l0 = beat * (1f - k * 0.12f) * (float) (0.7 + 0.3 * sn(a0 * RAD * 4 - dir * c.t * 0.5 + k)), l1 = beat * (1f - k * 0.12f) * (float) (0.7 + 0.3 * sn(a1 * RAD * 4 - dir * c.t * 0.5 + k));
                sky(f, a0, el - w, argb(0, c0));
                sky(f, a1, el - w, argb(0, c1));
                sky(f, a1, el, argb(l1, c1));
                sky(f, a0, el, argb(l0, c0));
                sky(f, a0, el, argb(l0, c0));
                sky(f, a1, el, argb(l1, c1));
                sky(f, a1, el + w, argb(0, c1));
                sky(f, a0, el + w, argb(0, c0));
            }
        }
    }

    // ───────────── aurora (4 Zorza, 15 Lodowe and „Efekty na niebie”) ─────────────

    /** The colours of an aurora: its bright lower edge, its body, its top, the pale fringe under it. */
    private static final int[][] AURORA = {{0x3DFFA0, 0x4DE8C0, 0x8E5CFF, 0xE8FFF0}, {0x9FF0FF, 0xBFF6FF, 0xD9C8FF, 0xFFFFFF}, {0xFF7AE8, 0xC468FF, 0x6A34E0, 0xFFE6FF}};
    private static final float[] AU_AZ = new float[80], AU_EL = new float[80], AU_E = new float[80], AU_H = new float[80];

    /**
     * Aurora: curtains of light hanging across the northern sky, waving slowly; folds of brighter rays run along them
     * and swells of light pass through. curtains: how many (1 … 4).
     */
    private static void aurora(Frame f, Ctx c, float alpha, int curtains, int palette) {
        alpha *= auroraK;
        if (alpha <= 0.02f) return;
        // stronger than full: taller curtains, not only brighter ones
        double grow = Math.max(1, auroraK);
        int[] pal = AURORA[palette];
        int segs = 60, hem = mixRgb(pal[0], pal[3], 0.4f), top = mixRgb(pal[1], pal[2], 0.65f);
        double t = c.t;
        for (int k = 0; k < curtains; k++) {
            double az0 = 250 + k * 38 + sn(t * 0.05 + k) * 8, span = 120 + k * 10, base = 13 + k * 6.5, tall = (17 + 9 * sn(k * 1.7)) * grow;
            for (int i = 0; i <= segs; i++) {
                double s = (double) i / segs;
                AU_AZ[i] = (float) (az0 + span * s + sn(s * 9 + t * 0.35 + k) * 4 + sn(s * 23 - t * 0.21 + k * 2.2) * 1.3);
                AU_EL[i] = (float) (base + sn(s * 5 + t * 0.25 + k * 2) * 4 + sn(s * 13 - t * 0.6) * 1.5);
                double swell = 0.55 + 0.45 * sn(s * 7 - t * 0.23 + k * 1.3);
                double ray = 0.5 + 0.5 * sn(s * 58 + t * 0.7 + k * 4 + 2.5 * sn(s * 11 + t * 0.19));
                ray *= ray;
                AU_E[i] = (float) Math.min(1.25, sn(s * Math.PI) * swell * (0.4 + 0.6 * ray) * alpha * (k == 0 ? 0.95f : 0.82f));
                AU_H[i] = (float) (tall * (0.5 + 0.3 * swell + 0.4 * ray));
            }
            f.ensure(segs * 16);
            for (int i = 0; i < segs; i++) {
                double a0 = AU_AZ[i], a1 = AU_AZ[i + 1], e0 = AU_EL[i], e1 = AU_EL[i + 1], h0 = AU_H[i], h1 = AU_H[i + 1];
                float v0 = AU_E[i], v1 = AU_E[i + 1];
                int l0 = argb(0.85f * v0, hem), l1 = argb(0.85f * v1, hem), g0 = argb(0.62f * v0, pal[0]), g1 = argb(0.62f * v1, pal[0]);
                int m0 = argb(0.36f * v0, pal[1]), m1 = argb(0.36f * v1, pal[1]), t0 = argb(0.2f * v0, top), t1 = argb(0.2f * v1, top);
                sky(f, a0, e0 - 1.2, pal[3] & 0xFFFFFF);
                sky(f, a1, e1 - 1.2, pal[3] & 0xFFFFFF);
                sky(f, a1, e1, l1);
                sky(f, a0, e0, l0);
                sky(f, a0, e0, l0);
                sky(f, a1, e1, l1);
                sky(f, a1, e1 + h1 * 0.14, g1);
                sky(f, a0, e0 + h0 * 0.14, g0);
                sky(f, a0, e0 + h0 * 0.14, g0);
                sky(f, a1, e1 + h1 * 0.14, g1);
                sky(f, a1, e1 + h1 * 0.42, m1);
                sky(f, a0, e0 + h0 * 0.42, m0);
                sky(f, a0, e0 + h0 * 0.42, m0);
                sky(f, a1, e1 + h1 * 0.42, m1);
                sky(f, a1, e1 + h1 * 0.7, t1);
                sky(f, a0, e0 + h0 * 0.7, t0);
                sky(f, a0, e0 + h0 * 0.7, t0);
                sky(f, a1, e1 + h1 * 0.7, t1);
                sky(f, a1, e1 + h1, pal[2] & 0xFFFFFF);
                sky(f, a0, e0 + h0, pal[2] & 0xFFFFFF);
            }
        }
    }

    // ───────────── geometry helpers ─────────────

    /** Two tangent directions at d (u roughly east–west, v roughly up). */
    static void frame(double x, double y, double z, double[] u, double[] v) {
        double ux = -z, uy = 0, uz = x; // up × d
        double l = Math.sqrt(ux * ux + uz * uz);
        if (l < 1e-5) {
            ux = 1;
            uz = 0;
            l = 1;
        }
        u[0] = ux / l;
        u[1] = uy;
        u[2] = uz / l;
        // v = d × u
        v[0] = y * u[2] - z * u[1];
        v[1] = z * u[0] - x * u[2];
        v[2] = x * u[1] - y * u[0];
        // v should point up
        if (v[1] < 0) {
            v[0] = -v[0];
            v[1] = -v[1];
            v[2] = -v[2];
            u[0] = -u[0];
            u[2] = -u[2];
        }
    }

    private static double[] at(double[] d, double[] u, double[] v, double a, double b) {
        return new double[] {d[0] + u[0] * a + v[0] * b, d[1] + u[1] * a + v[1] * b, d[2] + u[2] * a + v[2] * b};
    }

    private static final double[] TMP_U = new double[3], TMP_V = new double[3];

    /** A four-pointed sparkle: two thin crossed quads. */
    private static void cross(Frame f, double x, double y, double z, double size, int col) {
        double[] u = TMP_U, v = TMP_V;
        frame(x, y, z, u, v);
        double t = size * 0.16;
        f.ensure(8);
        f.vertex(x - u[0] * size - v[0] * t, y - u[1] * size - v[1] * t, z - u[2] * size - v[2] * t, col);
        f.vertex(x + u[0] * size - v[0] * t, y + u[1] * size - v[1] * t, z + u[2] * size - v[2] * t, col);
        f.vertex(x + u[0] * size + v[0] * t, y + u[1] * size + v[1] * t, z + u[2] * size + v[2] * t, col);
        f.vertex(x - u[0] * size + v[0] * t, y - u[1] * size + v[1] * t, z - u[2] * size + v[2] * t, col);
        f.vertex(x - v[0] * size - u[0] * t, y - v[1] * size - u[1] * t, z - v[2] * size - u[2] * t, col);
        f.vertex(x + u[0] * t - v[0] * size, y + u[1] * t - v[1] * size, z + u[2] * t - v[2] * size, col);
        f.vertex(x + v[0] * size + u[0] * t, y + v[1] * size + u[1] * t, z + v[2] * size + u[2] * t, col);
        f.vertex(x + v[0] * size - u[0] * t, y + v[1] * size - u[1] * t, z + v[2] * size - u[2] * t, col);
    }

    /**
     * A flat ring (an ellipse: `sx`, `sy` squash it) around d in the plane (u, v), between radii `r0` and `r1`, from
     * angle `from` to `to`; colours at its inner and outer edge.
     */
    private static void ring(Frame f, double[] d, double[] u, double[] v, double r0, double r1, double sx, double sy, int segs, int inner, int outer, double from, double to) {
        ring(f, d, u, v, r0, r1, sx, sy, segs, inner, outer, from, to, 0f);
    }

    /** The same with a moving pattern of brighter and darker streaks (spin ≠ 0: an accretion disk). */
    private static void ring(Frame f, double[] d, double[] u, double[] v, double r0, double r1, double sx, double sy, int segs, int inner, int outer, double from, double to, float spin) {
        f.ensure(segs * 4);
        for (int i = 0; i < segs; i++) {
            double a0 = from + (to - from) * i / segs, a1 = from + (to - from) * (i + 1) / segs;
            int in0 = inner, in1 = inner, out0 = outer, out1 = outer;
            if (spin != 0f) {
                float k0 = 0.75f + 0.25f * (float) Math.sin(a0 * 6 + spin * 3), k1 = 0.75f + 0.25f * (float) Math.sin(a1 * 6 + spin * 3);
                in0 = scaleAlpha(inner, k0);
                in1 = scaleAlpha(inner, k1);
            }
            double[] p0 = at(d, u, v, Math.cos(a0) * r0 * sx, Math.sin(a0) * r0 * sy), p1 = at(d, u, v, Math.cos(a1) * r0 * sx, Math.sin(a1) * r0 * sy);
            double[] q1 = at(d, u, v, Math.cos(a1) * r1 * sx, Math.sin(a1) * r1 * sy), q0 = at(d, u, v, Math.cos(a0) * r1 * sx, Math.sin(a0) * r1 * sy);
            quad(f, p0, in0, p1, in1, q1, out1, q0, out0);
        }
    }

    private static void quad(Frame f, double[] a, int ca, double[] b, int cb, double[] c, int cc, double[] d, int cd) {
        f.ensure(4);
        f.vertex(a[0], a[1], a[2], ca);
        f.vertex(b[0], b[1], b[2], cb);
        f.vertex(c[0], c[1], c[2], cc);
        f.vertex(d[0], d[1], d[2], cd);
    }

    private static void quad(Frame f, double x, double y, double z, int ca, double[] b, int cb, double[] c, int cc) {
        f.ensure(4);
        f.vertex(x, y, z, ca);
        f.vertex(b[0], b[1], b[2], cb);
        f.vertex(c[0], c[1], c[2], cc);
        f.vertex(x, y, z, ca);
    }

    static double[] normalize(double x, double y, double z) {
        double l = Math.sqrt(x * x + y * y + z * z);
        return new double[] {x / l, y / l, z / l};
    }

    private static double[] cross(double[] a, double[] b) {
        return new double[] {a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]};
    }

    // ───────────── the kit: fast maths ─────────────

    private static final int SIN_N = 4096;
    private static final double SIN_K = SIN_N / (Math.PI * 2);
    private static final float[] SIN_T = new float[SIN_N + 2];

    static {
        for (int i = 0; i < SIN_T.length; i++) SIN_T[i] = (float) Math.sin(i * (Math.PI * 2 / SIN_N));
    }

    /** sin(x) from a table (off by less than a millionth): a frame asks for thousands of them. */
    static double sn(double x) {
        double p = x * SIN_K;
        double fl = Math.floor(p);
        int i = (int) ((long) fl & (SIN_N - 1));
        return SIN_T[i] + (SIN_T[i + 1] - SIN_T[i]) * (p - fl);
    }

    static double cs(double x) {
        return sn(x + Math.PI / 2);
    }

    private static final double RAD = Math.PI / 180;

    /** A steady random number 0 … 1 for (a, b): the same every frame, with no generator to make. */
    static double rnd(long a, long b) {
        long h = a * 0x9E3779B97F4A7C15L ^ b * 0xC2B2AE3D27D4EB4FL;
        h ^= h >>> 29;
        h *= 0xBF58476D1CE4E5B9L;
        h ^= h >>> 32;
        h *= 0x94D049BB133111EBL;
        h ^= h >>> 29;
        return (h >>> 11) * 0x1.0p-53;
    }

    /** 0 … 1 … 0 over p = 0 … 1, rising over `in` and falling over `out` (fractions of the whole), smooth at both ends. */
    private static float pulse(double p, double in, double out) {
        if (p <= 0 || p >= 1) return 0f;
        double k = p < in ? p / in : p > 1 - out ? (1 - p) / out : 1;
        return (float) (k * k * (3 - 2 * k));
    }

    /** Unit circles: {cos, sin} of `segs` + 1 angles around, made once per number of segments. */
    private static final float[][] CIRCLES = new float[130][];

    private static float[] circle(int segs) {
        float[] c = CIRCLES[segs];
        if (c == null) {
            c = new float[(segs + 1) * 2];
            for (int i = 0; i <= segs; i++) {
                c[i * 2] = (float) Math.cos(i * Math.PI * 2 / segs);
                c[i * 2 + 1] = (float) Math.sin(i * Math.PI * 2 / segs);
            }
            CIRCLES[segs] = c;
        }
        return c;
    }

    /** How a soft light falls off: the rings of a glow (radius 0 … 1) and what is left of its alpha at each. */
    private static final float[][] GLOW_R = new float[7][], GLOW_A = new float[7][];

    static {
        for (int n = 1; n < GLOW_R.length; n++) {
            GLOW_R[n] = new float[n];
            GLOW_A[n] = new float[n];
            for (int i = 0; i < n; i++) {
                float r = (float) Math.pow((i + 1) / (double) n, 1.6);
                GLOW_R[n][i] = r;
                GLOW_A[n][i] = (1 - r) * (1 - r);
            }
        }
    }

    // ───────────── the kit: the board ─────────────
    // A flat sheet touching the sky at one direction: `a` runs to the right and `b` up as the player sees it (radians
    // for small things). Everything drawn on it lands on the sky; while a sprite is recorded it lands in the sprite.

    private static double bx, by, bz, bux, buy, buz, bvx, bvy, bvz;
    private static Sprite rec;

    /** Puts the board at direction (x, y, z), turned by `roll` radians (counter-clockwise). */
    private static void board(double x, double y, double z, double roll) {
        double l = Math.sqrt(x * x + y * y + z * z);
        x /= l;
        y /= l;
        z /= l;
        if (shifting) {
            // a sky's own object, moved round and up as the player wants
            double h = Math.sqrt(x * x + z * z);
            double az = Math.atan2(x, -z) + heroDAz, el = Math.min(1.5, Math.max(-0.1, Math.atan2(y, h) + heroDEl)), ce = Math.cos(el);
            x = ce * Math.sin(az);
            y = Math.sin(el);
            z = -ce * Math.cos(az);
        }
        double h = Math.sqrt(x * x + z * z);
        double ux, uz, vx, vy, vz;
        if (h < 1e-5) { // straight up: east is to the right
            ux = 1;
            uz = 0;
            vx = 0;
            vy = 0;
            vz = y > 0 ? 1 : -1;
        } else {
            ux = -z / h;
            uz = x / h;
            vx = -x * y / h;
            vy = h;
            vz = -z * y / h;
        }
        bx = x;
        by = y;
        bz = z;
        if (roll != 0) {
            double c = cs(roll), s = sn(roll);
            bux = ux * c + vx * s;
            buy = vy * s;
            buz = uz * c + vz * s;
            bvx = vx * c - ux * s;
            bvy = vy * c;
            bvz = vz * c - uz * s;
        } else {
            bux = ux;
            buy = 0;
            buz = uz;
            bvx = vx;
            bvy = vy;
            bvz = vz;
        }
    }

    private static void boardAt(double azDeg, double elDeg, double roll) {
        double ce = cs(elDeg * RAD);
        board(ce * sn(azDeg * RAD), sn(elDeg * RAD), -ce * cs(azDeg * RAD), roll);
    }

    /** One vertex at (a, b) of the board. */
    private static void pt(Frame f, double a, double b, int col) {
        if (rec != null) {
            rec.add((float) a, (float) b, col);
            return;
        }
        if (scaling) {
            a *= heroK;
            b *= heroK;
        }
        double x = bx + bux * a + bvx * b, y = by + buy * a + bvy * b, z = bz + buz * a + bvz * b;
        double k = 1 / Math.sqrt(x * x + y * y + z * z);
        f.vertex(x * k, y * k, z * k, col);
    }

    private static void room(Frame f, int vertices) {
        if (rec == null) f.ensure(vertices);
    }

    private static double px, py, pz;

    /** The direction at an azimuth and an elevation (degrees) into {@link #px}, {@link #py}, {@link #pz}. */
    private static void aim(double azDeg, double elDeg) {
        double ce = cs(elDeg * RAD);
        px = ce * sn(azDeg * RAD);
        py = sn(elDeg * RAD);
        pz = -ce * cs(azDeg * RAD);
    }

    /** One vertex at an azimuth and an elevation (degrees). */
    private static void sky(Frame f, double azDeg, double elDeg, int col) {
        double ce = cs(elDeg * RAD);
        f.vertex(ce * sn(azDeg * RAD), sn(elDeg * RAD), -ce * cs(azDeg * RAD), col);
    }

    /**
     * A soft light around (a, b): `alpha` in the middle falling off smoothly to nothing at the radii rx (along the
     * board's a, turned by rot) and ry; the colour runs from `in` in the middle to `out` at the edge. rings: 1 … 6 –
     * more for big bright lights, so no ring of the falloff can be seen.
     */
    private static void glow(Frame f, double a, double b, double rx, double ry, double rot, int in, int out, float alpha, int segs, int rings) {
        if (rec == null) {
            // „Blask”: lights glow more or less; „Jakość”: rounder or coarser
            alpha *= bloomK;
            if (segK != 1f) segs = Math.max(6, Math.min(128, Math.round(segs * segK)));
        }
        if (alpha <= 0.004f) return;
        float[] c = circle(segs), rr = GLOW_R[rings], ra = GLOW_A[rings];
        double cr = 1, sr = 0;
        if (rot != 0) {
            cr = cs(rot);
            sr = sn(rot);
        }
        room(f, segs * rings * 4);
        int c0 = argb(alpha, in);
        double r0 = 0;
        for (int k = 0; k < rings; k++) {
            double r1 = rr[k];
            int c1 = argb(alpha * ra[k], in == out ? in : mixRgb(in, out, (float) r1));
            for (int i = 0; i < segs; i++) {
                double x0 = c[i * 2] * rx, y0 = c[i * 2 + 1] * ry, x1 = c[i * 2 + 2] * rx, y1 = c[i * 2 + 3] * ry;
                double ax0 = x0 * cr - y0 * sr, ay0 = x0 * sr + y0 * cr, ax1 = x1 * cr - y1 * sr, ay1 = x1 * sr + y1 * cr;
                if (k == 0) {
                    pt(f, a, b, c0);
                    pt(f, a + ax0 * r1, b + ay0 * r1, c1);
                    pt(f, a + ax1 * r1, b + ay1 * r1, c1);
                    pt(f, a, b, c0);
                } else {
                    pt(f, a + ax0 * r0, b + ay0 * r0, c0);
                    pt(f, a + ax1 * r0, b + ay1 * r0, c0);
                    pt(f, a + ax1 * r1, b + ay1 * r1, c1);
                    pt(f, a + ax0 * r1, b + ay0 * r1, c1);
                }
            }
            r0 = r1;
            c0 = c1;
        }
    }

    private static void glow(Frame f, double a, double b, double r, int rgb, float alpha, int segs, int rings) {
        glow(f, a, b, r, r, 0, rgb, rgb, alpha, segs, rings);
    }

    /** A solid round body: `mid` in the middle to `edge` at radius r, with a soft rim instead of a jagged one. */
    private static void ball(Frame f, double a, double b, double r, int mid, int edge, float alpha, int segs) {
        if (alpha <= 0.004f) return;
        float[] c = circle(segs);
        room(f, segs * 8);
        int c0 = argb(alpha, mid), c1 = argb(alpha, edge), c2 = argb(0, edge);
        double r1 = r * 0.965, r2 = r * 1.035;
        for (int i = 0; i < segs; i++) {
            double x0 = c[i * 2], y0 = c[i * 2 + 1], x1 = c[i * 2 + 2], y1 = c[i * 2 + 3];
            pt(f, a, b, c0);
            pt(f, a + x0 * r1, b + y0 * r1, c1);
            pt(f, a + x1 * r1, b + y1 * r1, c1);
            pt(f, a, b, c0);
        }
        for (int i = 0; i < segs; i++) {
            double x0 = c[i * 2], y0 = c[i * 2 + 1], x1 = c[i * 2 + 2], y1 = c[i * 2 + 3];
            pt(f, a + x0 * r1, b + y0 * r1, c1);
            pt(f, a + x1 * r1, b + y1 * r1, c1);
            pt(f, a + x1 * r2, b + y1 * r2, c2);
            pt(f, a + x0 * r2, b + y0 * r2, c2);
        }
    }

    /**
     * A ring around (a, b) between the radii r0 and r1 (an ellipse: `squash` flattens it across, `rot` turns it), from
     * angle `from` to `to` (radians); the colours at its inner and outer edge.
     */
    private static void hoop(Frame f, double a, double b, double r0, double r1, double squash, double rot, int inner, int outer, int segs, double from, double to) {
        double cr = cs(rot), sr = sn(rot);
        room(f, segs * 4);
        double step = (to - from) / segs;
        double c0 = cs(from), s0 = sn(from) * squash;
        for (int i = 0; i < segs; i++) {
            double ang = from + step * (i + 1);
            double c1 = cs(ang), s1 = sn(ang) * squash;
            double x0 = c0 * cr - s0 * sr, y0 = c0 * sr + s0 * cr, x1 = c1 * cr - s1 * sr, y1 = c1 * sr + s1 * cr;
            pt(f, a + x0 * r0, b + y0 * r0, inner);
            pt(f, a + x1 * r0, b + y1 * r0, inner);
            pt(f, a + x1 * r1, b + y1 * r1, outer);
            pt(f, a + x0 * r1, b + y0 * r1, outer);
            c0 = c1;
            s0 = s1;
        }
    }

    /**
     * A round ring about the middle between the radii r0 and r1, from angle `from` to `to`, whose colours fade in over
     * the first quarter of the way and out over the last – an arc of light with soft ends.
     */
    private static void fadedHoop(Frame f, double r0, double r1, int inner, int outer, int segs, double from, double to) {
        room(f, segs * 4);
        double step = (to - from) / segs;
        for (int i = 0; i < segs; i++) {
            double a0 = from + step * i, a1 = a0 + step;
            float k0 = arcFade((double) i / segs), k1 = arcFade((double) (i + 1) / segs);
            double c0 = cs(a0), s0 = sn(a0), c1 = cs(a1), s1 = sn(a1);
            pt(f, c0 * r0, s0 * r0, fade(inner, k0));
            pt(f, c1 * r0, s1 * r0, fade(inner, k1));
            pt(f, c1 * r1, s1 * r1, fade(outer, k1));
            pt(f, c0 * r1, s0 * r1, fade(outer, k0));
        }
    }

    /** 0 at both ends of an arc (t = 0 and 1), 1 over its middle half. */
    private static float arcFade(double t) {
        return (float) (smooth(0, 0.25, t) * smooth(1, 0.75, t));
    }

    /** The colour with its alpha times k. */
    private static int fade(int argb, float k) {
        return (Math.round(((argb >>> 24) & 255) * k) << 24) | (argb & 0xFFFFFF);
    }

    /** A thin ray through (a, b): brightest there, fading to nothing `len` away on both sides (a star's glint). */
    private static void glint(Frame f, double a, double b, double ang, double len, double half, int rgb, float alpha) {
        if (alpha <= 0.004f) return;
        double c = cs(ang), s = sn(ang);
        int mid = argb(alpha, rgb), tip = argb(0, rgb);
        room(f, 4);
        pt(f, a - s * half, b + c * half, mid);
        pt(f, a + c * len, b + s * len, tip);
        pt(f, a + s * half, b - c * half, mid);
        pt(f, a - c * len, b - s * len, tip);
    }

    /** A beam from (a, b) outward at `ang`: from the half-width w0 and colour c0 there to w1 and c1 at `len`. */
    private static void beam(Frame f, double a, double b, double ang, double from, double len, double w0, double w1, int c0, int c1) {
        double c = cs(ang), s = sn(ang);
        double x0 = a + c * from, y0 = b + s * from, x1 = a + c * len, y1 = b + s * len;
        room(f, 4);
        pt(f, x0 - s * w0, y0 + c * w0, c0);
        pt(f, x1 - s * w1, y1 + c * w1, c1);
        pt(f, x1 + s * w1, y1 - c * w1, c1);
        pt(f, x0 + s * w0, y0 - c * w0, c0);
    }

    /** A line with a soft edge: bright along the middle, nothing at `w` on both sides (two quads). */
    private static void softStroke(Frame f, double a0, double b0, double a1, double b1, double w, int rgb, float alpha0, float alpha1) {
        double dx = a1 - a0, dy = b1 - b0;
        double l = Math.sqrt(dx * dx + dy * dy);
        if (l < 1e-9) return;
        double nx = -dy / l * w, ny = dx / l * w;
        int m0 = argb(alpha0, rgb), m1 = argb(alpha1, rgb), e = argb(0, rgb);
        room(f, 8);
        pt(f, a0 - nx, b0 - ny, e);
        pt(f, a1 - nx, b1 - ny, e);
        pt(f, a1, b1, m1);
        pt(f, a0, b0, m0);
        pt(f, a0, b0, m0);
        pt(f, a1, b1, m1);
        pt(f, a1 + nx, b1 + ny, e);
        pt(f, a0 + nx, b0 + ny, e);
    }

    // ───────────── the kit: sprites ─────────────

    /** Something drawn once on a board (a moon with its craters, a planet) and put on the sky again every frame. */
    static final class Sprite {
        float[] ab = new float[512];
        int[] col = new int[256];
        int n;

        void add(float a, float b, int c) {
            if (n == col.length) {
                col = java.util.Arrays.copyOf(col, n * 2);
                ab = java.util.Arrays.copyOf(ab, n * 4);
            }
            ab[n * 2] = a;
            ab[n * 2 + 1] = b;
            col[n++] = c;
        }
    }

    private static Sprite record() {
        rec = new Sprite();
        return rec;
    }

    private static Sprite recorded() {
        Sprite s = rec;
        rec = null;
        s.n -= s.n % 4;
        return s;
    }

    /** Puts a sprite on the board: `scale` times its size around (a, b), its alpha times `alpha`. */
    private static void play(Frame f, Sprite s, double a, double b, double scale, float alpha) {
        if (alpha <= 0.004f) return;
        f.ensure(s.n);
        float[] ab = s.ab;
        int[] col = s.col;
        if (alpha >= 0.999f) {
            for (int i = 0; i < s.n; i++) pt(f, a + ab[i * 2] * scale, b + ab[i * 2 + 1] * scale, col[i]);
        } else {
            int k = Math.round(alpha * 256);
            for (int i = 0; i < s.n; i++) {
                int c = col[i];
                pt(f, a + ab[i * 2] * scale, b + ab[i * 2 + 1] * scale, ((c >>> 24) * k >> 8) << 24 | (c & 0xFFFFFF));
            }
        }
    }

    // ───────────── the kit: puffs ─────────────

    /** Soft clouds of light or dust made once (the milky way, a nebula, far clouds): where, how big, which colour. */
    static final class Puffs {
        int n;
        /** The middle of each puff and the direction its long side runs along (both on the unturned sky). */
        float[] x, y, z, ax, ay, az;
        float[] rx, ry, alpha, phase;
        int[] in, out;
        /** Puffs drawn with one ring more than the rest: the big ones, whose falloff must be smoother. */
        boolean[] smooth;

        Puffs(int max) {
            x = new float[max];
            y = new float[max];
            z = new float[max];
            ax = new float[max];
            ay = new float[max];
            az = new float[max];
            rx = new float[max];
            ry = new float[max];
            alpha = new float[max];
            phase = new float[max];
            in = new int[max];
            out = new int[max];
            smooth = new boolean[max];
        }

        /** A puff at p whose long side (rx) runs toward the direction t (need not be unit or at right angles to p). */
        void add(double px, double py, double pz, double tx, double ty, double tz, double rx, double ry, double alpha, int in, int out, double phase) {
            if (n == x.length) return;
            double l = Math.sqrt(px * px + py * py + pz * pz);
            px /= l;
            py /= l;
            pz /= l;
            double d = tx * px + ty * py + tz * pz;
            tx -= px * d;
            ty -= py * d;
            tz -= pz * d;
            l = Math.sqrt(tx * tx + ty * ty + tz * tz);
            if (l < 1e-9) {
                tx = -pz;
                ty = 0;
                tz = px;
                l = Math.max(1e-9, Math.sqrt(tx * tx + tz * tz));
            }
            x[n] = (float) px;
            y[n] = (float) py;
            z[n] = (float) pz;
            ax[n] = (float) (tx / l);
            ay[n] = (float) (ty / l);
            az[n] = (float) (tz / l);
            this.rx[n] = (float) rx;
            this.ry[n] = (float) ry;
            this.alpha[n] = (float) alpha;
            this.in[n] = in;
            this.out[n] = out;
            this.phase[n] = (float) phase;
            n++;
        }
    }

    /**
     * Draws puffs: turned with the night sky (`turn` radians around the north–south axis, then lifted by the tilt of
     * the milky-way skies) and / or drifting around the zenith (`drift` radians); `breathe` 0 … 1: how much each one's brightness swells and fades, slowly.
     */
    private static void drawPuffs(Frame f, Ctx c, Puffs p, float alpha, double turn, double drift, int segs, int rings, float breathe, double minY) {
        alpha *= cloudK;
        if (alpha <= 0.01f) return;
        double ct = cs(turn), st = sn(turn), cd = cs(drift), sd = sn(drift);
        // „Niska”: every other puff, a little stronger
        int every = quality == Look.LOW ? 2 : 1;
        if (every > 1) alpha = Math.min(1.5f, alpha * 1.35f);
        if (segK < 1f) segs = Math.max(4, Math.round(segs * segK));
        for (int i = 0; i < p.n; i += every) {
            // around the zenith first (y), then around the north–south axis (z)
            double x = p.x[i] * cd + p.z[i] * sd, z = p.z[i] * cd - p.x[i] * sd, y0 = p.y[i];
            double y = x * st + y0 * ct;
            x = x * ct - y0 * st;
            if (tiltS != 0) {
                double y1 = y;
                y = y1 * tiltC + z * tiltS;
                z = z * tiltC - y1 * tiltS;
            }
            double reach = Math.max(p.rx[i], p.ry[i]);
            if (y < minY - reach) continue;
            double tx = p.ax[i] * cd + p.az[i] * sd, tz = p.az[i] * cd - p.ax[i] * sd, ty0 = p.ay[i];
            double ty = tx * st + ty0 * ct;
            tx = tx * ct - ty0 * st;
            if (tiltS != 0) {
                double y1 = ty;
                ty = y1 * tiltC + tz * tiltS;
                tz = tz * tiltC - y1 * tiltS;
            }
            float a = alpha * p.alpha[i];
            if (breathe > 0) a *= 1 - breathe * (float) (0.5 + 0.5 * sn(c.t * 0.11 + p.phase[i]));
            // a puff sinking under the horizon fades instead of being cut
            a *= (float) clampD((y - minY + reach) / (reach * 1.5), 0, 1);
            if (a <= 0.006f) continue;
            board(x, y, z, 0);
            double cr = tx * bux + ty * buy + tz * buz, sr = tx * bvx + ty * bvy + tz * bvz;
            int more = p.smooth[i] ? 1 : 0;
            if (puffTint >= 0) glowTurned(f, p.rx[i], p.ry[i], cr, sr, puffTint, puffTint, a, segs, rings + more);
            else glowTurned(f, p.rx[i], p.ry[i], cr, sr, p.in[i], p.out[i], a, segs, rings + more);
        }
    }

    /** {@link #glow} around the middle of the board with the turn given as its cosine and sine. */
    private static void glowTurned(Frame f, double rx, double ry, double cr, double sr, int in, int out, float alpha, int segs, int rings) {
        float[] c = circle(segs), rr = GLOW_R[rings], ra = GLOW_A[rings];
        f.ensure(segs * rings * 4);
        int c0 = argb(alpha, in);
        double r0 = 0;
        for (int k = 0; k < rings; k++) {
            double r1 = rr[k];
            int c1 = argb(alpha * ra[k], in == out ? in : mixRgb(in, out, (float) r1));
            for (int i = 0; i < segs; i++) {
                double x0 = c[i * 2] * rx, y0 = c[i * 2 + 1] * ry, x1 = c[i * 2 + 2] * rx, y1 = c[i * 2 + 3] * ry;
                double ax0 = x0 * cr - y0 * sr, ay0 = x0 * sr + y0 * cr, ax1 = x1 * cr - y1 * sr, ay1 = x1 * sr + y1 * cr;
                if (k == 0) {
                    pt(f, 0, 0, c0);
                    pt(f, ax0 * r1, ay0 * r1, c1);
                    pt(f, ax1 * r1, ay1 * r1, c1);
                    pt(f, 0, 0, c0);
                } else {
                    pt(f, ax0 * r0, ay0 * r0, c0);
                    pt(f, ax1 * r0, ay1 * r0, c0);
                    pt(f, ax1 * r1, ay1 * r1, c1);
                    pt(f, ax0 * r1, ay0 * r1, c1);
                }
            }
            r0 = r1;
            c0 = c1;
        }
    }

    /** A point of the milky way: `phi` radians along it from the galaxy's core, `lat` radians off its middle line. */
    private static double[] bandPoint(double phi, double lat) {
        double[] e1 = GAL_CORE, n = BAND_N, e2 = cross(n, e1);
        double c = Math.cos(phi) * Math.cos(lat), s = Math.sin(phi) * Math.cos(lat), h = Math.sin(lat);
        return new double[] {e1[0] * c + e2[0] * s + n[0] * h, e1[1] * c + e2[1] * s + n[1] * h, e1[2] * c + e2[2] * s + n[2] * h};
    }

    /**
     * The glow of the milky way: clouds of light all along it, thicker and brighter around the core, in the colours of
     * `palette` (from its middle outward), `core` at the core.
     */
    private static Puffs milkyGlow(int seed, int count, int[] palette, int core, double strength) {
        Random r = new Random(seed * 7919L + 3);
        Puffs p = new Puffs(count + 40);
        // a wide faint glow under everything
        for (int i = 0; i < 28; i++) {
            double phi = (i + r.nextDouble()) / 28 * Math.PI * 2;
            double near = Math.exp(-Math.pow(Math.min(phi, Math.PI * 2 - phi) / 1.1, 2));
            double[] a = bandPoint(phi, r.nextGaussian() * 0.02), b = bandPoint(phi + 0.05, 0);
            p.smooth[p.n] = true;
            p.add(a[0], a[1], a[2], b[0] - a[0], b[1] - a[1], b[2] - a[2], 0.42, 0.2 + 0.1 * near, strength * (0.1 + 0.1 * near), palette[palette.length - 1], palette[palette.length - 1], r.nextDouble() * 6.28);
        }
        for (int i = 0; i < count; i++) {
            double phi = (i + r.nextDouble()) / count * Math.PI * 2;
            double near = Math.exp(-Math.pow(Math.min(phi, Math.PI * 2 - phi) / 0.9, 2)); // 1 at the core
            double lat = r.nextGaussian() * (0.04 + 0.045 * near);
            double[] a = bandPoint(phi, lat), b = bandPoint(phi + 0.05, lat + r.nextGaussian() * 0.012);
            double cloud = fbm(a[0] * 2.4 + seed, a[1] * 2.4, a[2] * 2.4, 4);
            double al = strength * (0.08 + 0.34 * smooth(0.3, 0.7, cloud)) * (0.55 + 0.75 * near);
            double rx = 0.12 + 0.16 * r.nextDouble() + 0.08 * near, ry = rx * (0.34 + 0.3 * r.nextDouble()) * (1 + 0.4 * near);
            int col = palette[(int) Math.min(palette.length - 1, Math.abs(lat) / 0.06 * palette.length * (0.4 + r.nextDouble()))];
            p.add(a[0], a[1], a[2], b[0] - a[0], b[1] - a[1], b[2] - a[2], rx, ry, al, col, mixRgb(col, palette[palette.length - 1], 0.6f), r.nextDouble() * 6.28);
        }
        // the bulge of the core: a few big warm lights on top of each other
        for (int i = 0; i < 5; i++) {
            double[] a = bandPoint(r.nextGaussian() * 0.06, r.nextGaussian() * 0.02), b = bandPoint(0.2, 0);
            p.smooth[p.n] = true;
            p.add(a[0], a[1], a[2], b[0] - a[0], b[1] - a[1], b[2] - a[2], 0.36 - i * 0.05, 0.2 - i * 0.03, strength * (0.14 + i * 0.05), core, mixRgb(core, palette[0], 0.7f), r.nextDouble() * 6.28);
        }
        return p;
    }

    /** The dark dust lanes across the milky way: thin clouds of the night's own colour along its middle. */
    private static Puffs milkyDust(int seed, int count, int dark, double strength) {
        Random r = new Random(seed * 104729L + 11);
        Puffs p = new Puffs(count);
        for (int i = 0; i < count; i++) {
            // most of the dust lies toward the core
            double phi = r.nextGaussian() * 1.5;
            double lat = r.nextGaussian() * 0.022 + 0.012 * Math.sin(phi * 5);
            double[] a = bandPoint(phi, lat), b = bandPoint(phi + 0.05, lat + r.nextGaussian() * 0.009);
            double rx = 0.1 + 0.16 * r.nextDouble();
            p.smooth[p.n] = true;
            p.add(a[0], a[1], a[2], b[0] - a[0], b[1] - a[1], b[2] - a[2], rx, rx * (0.3 + 0.22 * r.nextDouble()), strength * (0.2 + 0.24 * r.nextDouble()), dark, dark, r.nextDouble() * 6.28);
        }
        return p;
    }

    // ───────────── colour helpers ─────────────

    /** Colour by elevation: pairs of (degrees, RGB), from low to high. */
    static void grad(double el, float[] o, double... stops) {
        int n = stops.length / 2;
        if (el <= stops[0]) {
            set(o, (int) stops[1]);
            return;
        }
        for (int i = 1; i < n; i++) {
            double e1 = stops[i * 2];
            if (el <= e1) {
                double e0 = stops[i * 2 - 2];
                float t = (float) ((el - e0) / (e1 - e0));
                t = t * t * (3 - 2 * t);
                int a = (int) stops[i * 2 - 1], b = (int) stops[i * 2 + 1];
                o[0] = lerp(r(a), r(b), t);
                o[1] = lerp(g(a), g(b), t);
                o[2] = lerp(b(a), b(b), t);
                return;
            }
        }
        set(o, (int) stops[stops.length - 1]);
    }

    /** How close direction (x, y, z) is to (cx, cy, cz): 1 there, falling off over `width` radians. */
    static double around(double x, double y, double z, double cx, double cy, double cz, double width) {
        double dot = clampD(x * cx + y * cy + z * cz, -1, 1);
        double ang = Math.acos(dot);
        return Math.exp(-(ang * ang) / (width * width));
    }

    private static void set(float[] o, int c) {
        o[0] = r(c);
        o[1] = g(c);
        o[2] = b(c);
    }

    private static void addRgb(float[] o, int c, float a) {
        if (a <= 0) return;
        o[0] = Math.min(1f, o[0] + r(c) * a);
        o[1] = Math.min(1f, o[1] + g(c) * a);
        o[2] = Math.min(1f, o[2] + b(c) * a);
    }

    private static void mixRgb(float[] o, int c, float a) {
        if (a <= 0) return;
        a = Math.min(1f, a);
        o[0] = lerp(o[0], r(c), a);
        o[1] = lerp(o[1], g(c), a);
        o[2] = lerp(o[2], b(c), a);
    }

    static int mixRgb(int a, int b, float t) {
        t = clamp(t, 0f, 1f);
        int rr = Math.round(lerp(r(a), r(b), t) * 255), gg = Math.round(lerp(g(a), g(b), t) * 255), bb = Math.round(lerp(b(a), b(b), t) * 255);
        return rr << 16 | gg << 8 | bb;
    }

    private static int mulRgb(int c, float k) {
        return Math.min(255, Math.round((c >> 16 & 255) * k)) << 16 | Math.min(255, Math.round((c >> 8 & 255) * k)) << 8 | Math.min(255, Math.round((c & 255) * k));
    }

    static int argb(float a, float[] rgb) {
        return Math.round(clamp(a, 0, 1) * 255) << 24 | Math.round(clamp(rgb[0], 0, 1) * 255) << 16 | Math.round(clamp(rgb[1], 0, 1) * 255) << 8 | Math.round(clamp(rgb[2], 0, 1) * 255);
    }

    static int argb(float a, int rgb) {
        return Math.round(clamp(a, 0, 1) * 255) << 24 | (rgb & 0xFFFFFF);
    }

    private static int scaleAlpha(int argb, float k) {
        return Math.round(clamp(((argb >>> 24) / 255f) * k, 0, 1) * 255) << 24 | (argb & 0xFFFFFF);
    }

    private static int lighten(int argb, float k) {
        int a = argb >>> 24;
        int rr = (argb >> 16 & 255), gg = (argb >> 8 & 255), bb = (argb & 255);
        rr = Math.round(rr + (235 - rr) * k);
        gg = Math.round(gg + (240 - gg) * k);
        bb = Math.round(bb + (255 - bb) * k);
        return a << 24 | Math.max(0, Math.min(255, rr)) << 16 | Math.max(0, Math.min(255, gg)) << 8 | Math.max(0, Math.min(255, bb));
    }

    private static float r(int c) {
        return (c >> 16 & 255) / 255f;
    }

    private static float g(int c) {
        return (c >> 8 & 255) / 255f;
    }

    private static float b(int c) {
        return (c & 255) / 255f;
    }

    static float lerp(float a, float b, float t) {
        return a + (b - a) * t;
    }

    static float clamp(float v, float lo, float hi) {
        return v < lo ? lo : v > hi ? hi : v;
    }

    static double clampD(double v, double lo, double hi) {
        return v < lo ? lo : v > hi ? hi : v;
    }

    static double smooth(double e0, double e1, double x) {
        double t = clampD((x - e0) / (e1 - e0), 0, 1);
        return t * t * (3 - 2 * t);
    }

    // ───────────── noise ─────────────

    /** Fractal value noise, roughly 0 … 1. */
    static double fbm(double x, double y, double z, int octaves) {
        double sum = 0, amp = 0.5, norm = 0;
        for (int i = 0; i < octaves; i++) {
            sum += noise(x, y, z) * amp;
            norm += amp;
            amp *= 0.5;
            x = x * 2.03 + 17.1;
            y = y * 2.03 + 3.7;
            z = z * 2.03 + 9.2;
        }
        return sum / norm;
    }

    static double noise(double x, double y, double z) {
        int xi = (int) Math.floor(x), yi = (int) Math.floor(y), zi = (int) Math.floor(z);
        double xf = x - xi, yf = y - yi, zf = z - zi;
        double u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf), w = zf * zf * (3 - 2 * zf);
        double a = hash(xi, yi, zi), b = hash(xi + 1, yi, zi), c = hash(xi, yi + 1, zi), d = hash(xi + 1, yi + 1, zi);
        double e = hash(xi, yi, zi + 1), f = hash(xi + 1, yi, zi + 1), g = hash(xi, yi + 1, zi + 1), h = hash(xi + 1, yi + 1, zi + 1);
        double x1 = a + (b - a) * u, x2 = c + (d - c) * u, x3 = e + (f - e) * u, x4 = g + (h - g) * u;
        double y1 = x1 + (x2 - x1) * v, y2 = x3 + (x4 - x3) * v;
        return y1 + (y2 - y1) * w;
    }

    private static double hash(int x, int y, int z) {
        int h = x * 374761393 + y * 668265263 + z * 1274126177;
        h = (h ^ (h >>> 13)) * 1274126177;
        h ^= h >>> 16;
        return (h & 0xFFFFFF) / (double) 0xFFFFFF;
    }
}
