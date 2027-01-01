package pl.hammershop.client.module.hud;

import pl.hammershop.client.core.CaveSight;
import pl.hammershop.client.core.Lang;
import pl.hammershop.client.core.Waypoints;
import pl.hammershop.client.module.HudCanvas;
import pl.hammershop.client.module.HudModule;
import pl.hammershop.client.module.Setting;
import pl.hammershop.client.ui.Draw;
import pl.hammershop.client.ui.Glass;
import pl.hammershop.client.ui.Theme;

import java.util.Arrays;

/**
 * A small map of the land around the player, north up, shaded like a game map; your waypoints as dots and an arrow
 * for where you look. In the Nether it shows the floor of the caves you can get to instead of the roof ({@link CaveSight});
 * everything else there is one plain rock. It reads only what the game already loaded around you, and shows nothing that
 * is hidden in the ground.
 */
public final class Minimap extends HudModule {
    private static final String TEXTURE = "minimap";
    /** Blocks read past the visible edge on every side, so walking does not show an empty border. */
    private static final int MARGIN = 16;
    /** The area is moved under the player once they get this close to its scanned margin. */
    private static final int RECENTER = MARGIN / 2;
    /** A column not read yet (the low bits of a sample never have the top bit set). */
    private static final int UNKNOWN = 0x80000000;
    /** Under the Nether's roof: a column that cannot be got to. One and the same for solid rock and for what is hidden in it. */
    static final int ROCK = 1 << 30;
    private static final int ROCK_ARGB = 0xFF2B1211;
    /** Time the map may spend reading blocks per frame. */
    private static final long BUDGET_NS = 600_000L;
    /** After a full pass, wait this long before reading everything again for changed blocks. */
    private static final long PASS_PAUSE_NS = 1_000_000_000L;
    /** Under the roof the columns are only copied from what the search has found: looked at more often. */
    private static final long CAVE_PAUSE_NS = 250_000_000L;
    /** At most this often a new picture goes to the GPU while the map fills. */
    private static final long UPLOAD_NS = 150_000_000L;
    /** Light of a map pixel by its relief: lower, flat, higher than the block north of it (as on a game map). */
    private static final int[] SHADE = {180, 220, 255};

    private final Setting.Slider size = slider("map_size", 100, 60, 200, 10, "");
    private final Setting.Slider range = slider("map_range", 48, 16, 128, 8, "");
    private final Setting.Bool points = bool("map_waypoints", true);
    private final Setting.Bool coords = bool("map_coords", true);
    private final Setting.Bool caves = bool("map_caves", true);
    private final Setting.Bool background = bool("background", true);
    private final Setting.Color backgroundColor = color("background_color", 0x90000000, false);

    // The scanned area: span × span columns from the world column (ox, oz), north row first.
    private int span;
    private int ox;
    private int oz;
    private int[] low = new int[0];
    private int[] height = new int[0];
    private int[] pixels = new int[0];
    /** Which world and dimension (and mode) the area belongs to; another one starts from nothing. */
    private String area = "";
    private int cursor;
    /** Filling: only columns not read yet; else a pass over everything. */
    private boolean filling = true;
    private long passEnded;
    private boolean dirty;
    private long uploaded;
    // What the texture on the GPU shows.
    private boolean texture;
    private int texSpan;
    private int texOx;
    private int texOz;

    public Minimap() {
        super("minimap", "map", false, Anchor.TOP_RIGHT);
    }

    /** It turns with the view and runs along under the player. */
    @Override
    public boolean lively() {
        return true;
    }

    @Override
    protected void draw(HudCanvas c) {
        float s = size.value();
        int r = Math.round(range.value());
        boolean glass = c.glass() && background.on();
        float inset = glass ? 3.5f : 2;
        float map = s - inset * 2;
        boolean live = c.game.inWorld();
        if (!live && !c.editor) {
            c.size(0, 0);
            return;
        }
        if (background.on()) c.plate(s, s, backgroundColor.get());
        if (live) {
            update(c, r);
            if (texture) {
                double u = c.game.x() - r - texOx;
                double v = c.game.z() - r - texOz;
                if (u >= 0 && v >= 0 && u + 2 * r <= texSpan && v + 2 * r <= texSpan) {
                    if (glass) c.d.picture(TEXTURE, inset, inset, map, map, Glass.round(HudCanvas.corner(s, s)) - inset * 0.6f,
                            (float) (u / texSpan), (float) (v / texSpan), (float) ((u + 2 * r) / texSpan), (float) ((v + 2 * r) / texSpan), 0xFFFFFFFF);
                    else c.d.g.image(TEXTURE, Math.round(inset), Math.round(inset), Math.round(map), Math.round(map), (float) u, (float) v, 2 * r, 2 * r, texSpan, texSpan, 0xFFFFFFFF);
                }
            }
            if (glass) c.d.frame(inset, inset, map, map, Glass.round(HudCanvas.corner(s, s)) - inset * 0.6f, Math.max(c.d.pixel(), 0.5f), 0x59FFFFFF);
            if (points.on()) waypoints(c, r, inset, map);
        } else {
            // the HUD editor outside a world: an empty grid where the map will be
            for (int i = 1; i < 4; i++) {
                c.d.fill(inset + map * i / 4f, inset, 0.5f, map, 0x22FFFFFF);
                c.d.fill(inset, inset + map * i / 4f, map, 0.5f, 0x22FFFFFF);
            }
        }
        String north = Lang.t("compass.n");
        c.text(north, s / 2f - c.textWidth(north) / 2f, inset + 2, 0xFFFFFFFF, true);
        arrow(c, s / 2f, s / 2f, live ? c.game.yaw() : 180f, Math.max(0.85f, Math.min(1.4f, s / 100f)));
        float h = s;
        if (coords.on()) {
            String text = live && pl.hammershop.client.Hammer.streamerCoords() ? pl.hammershop.client.core.Lang.t("streamer.hidden") : live ? (int) Math.floor(c.game.x()) + ", " + (int) Math.floor(c.game.y()) + ", " + (int) Math.floor(c.game.z()) : "120, 64, -340";
            float tw = c.textWidth(text);
            c.d.push();
            c.d.translate(0, s + (glass ? 3 : 2));
            float ph = glass ? 15 : 12;
            if (background.on()) c.plate(s, ph, backgroundColor.get());
            c.text(text, s / 2f - tw / 2f, glass ? 3.6f : 2, 0xFFFFFFFF, true);
            c.d.pop();
            h = s + ph + (glass ? 3 : 2);
        }
        c.size(s, h);
    }

    // ───────────── reading the land ─────────────

    private void update(HudCanvas c, int r) {
        String dim = c.game.dimension();
        boolean cave = caves.on() && dim.equals("minecraft:the_nether");
        String key = c.game.worldKey() + "|" + dim + (cave ? "|cave" : "");
        int want = 2 * r + 2 * MARGIN;
        int px = (int) Math.floor(c.game.x());
        int pz = (int) Math.floor(c.game.z());
        if (!key.equals(area) || want != span) {
            area = key;
            reset(want, px - want / 2, pz - want / 2);
            texture = false;
        } else if (Math.abs(px - (ox + span / 2)) > RECENTER || Math.abs(pz - (oz + span / 2)) > RECENTER) {
            move(px - span / 2, pz - span / 2);
        }
        // (another floor is not wiped first: the old columns stay until the new ones take their place, so nothing blinks)
        if (cave) CaveSight.shared().look(c.platform, c.game.worldKey() + "|" + dim, c.game.x(), c.game.y(), c.game.z());
        long now = System.nanoTime();
        scan(c, cave, now);
        if (dirty && (now - uploaded >= UPLOAD_NS || !texture)) upload(c, now);
    }

    private void reset(int span, int ox, int oz) {
        this.span = span;
        this.ox = ox;
        this.oz = oz;
        low = new int[span * span];
        height = new int[span * span];
        pixels = new int[span * span];
        Arrays.fill(low, UNKNOWN);
        cursor = 0;
        filling = true;
        passEnded = 0;
        dirty = true;
    }

    /** The area follows the player: what was read already moves along, the new edge is read first. */
    private void move(int nx, int nz) {
        int dx = nx - ox;
        int dz = nz - oz;
        int[] l = new int[span * span];
        int[] h = new int[span * span];
        Arrays.fill(l, UNKNOWN);
        for (int z = 0; z < span; z++) {
            int sz = z + dz;
            if (sz < 0 || sz >= span) continue;
            int from = Math.max(0, dx);
            int to = Math.min(span, span + dx);
            if (to <= from) continue;
            System.arraycopy(low, sz * span + from, l, z * span + from - dx, to - from);
            System.arraycopy(height, sz * span + from, h, z * span + from - dx, to - from);
        }
        low = l;
        height = h;
        ox = nx;
        oz = nz;
        cursor = 0;
        filling = true;
        passEnded = 0;
        dirty = true;
    }

    private void scan(HudCanvas c, boolean cave, long now) {
        if (!filling && cursor == 0 && passEnded != 0 && now - passEnded < (cave ? CAVE_PAUSE_NS : PASS_PAUSE_NS)) return;
        int total = span * span;
        int done = 0;
        long budget = pl.hammershop.client.Hammer.stats().share(BUDGET_NS);
        while (cursor < total) {
            int i = cursor++;
            if (filling && low[i] != UNKNOWN) continue;
            long sample = cave ? underRoof(CaveSight.shared(), ox + i % span, oz + i / span) : c.platform.surface(ox + i % span, oz + i / span);
            if (sample != Long.MIN_VALUE) {
                int l = (int) sample;
                int h = (int) (sample >> 32);
                if (l != low[i] || h != height[i]) {
                    low[i] = l;
                    height[i] = h;
                    dirty = true;
                }
            }
            if ((++done & 63) == 0 && System.nanoTime() - now > budget) return;
        }
        // the end of a pass: after filling, check everything once right away; then wait a moment
        cursor = 0;
        if (filling) filling = false;
        else passEnded = now;
    }

    /** A column under the Nether's roof: its ground when one can get there, else the plain rock (nothing until the search was there). */
    static long underRoof(CaveSight sight, int x, int z) {
        long ground = sight.ground(x, z);
        return ground == Long.MIN_VALUE && sight.searched(x, z) ? ROCK : ground;
    }

    private void upload(HudCanvas c, long now) {
        for (int z = 0; z < span; z++) {
            for (int x = 0; x < span; x++) {
                int i = z * span + x;
                pixels[i] = pixel(i, x, z);
            }
        }
        if (c.platform.setImage(TEXTURE, pixels, span, span)) {
            texture = true;
            texSpan = span;
            texOx = ox;
            texOz = oz;
        }
        dirty = false;
        uploaded = now;
    }

    /** The colour of one column as a game map would paint it (ARGB; transparent where nothing is known). */
    private int pixel(int i, int x, int z) {
        int l = low[i];
        if (l == UNKNOWN) return 0;
        if (l == ROCK) return ROCK_ARGB; // no light and shade: it says nothing about what is in there
        int rgb = l & 0xFFFFFF;
        boolean water = (l >>> 24 & 1) != 0;
        if (rgb == 0 && !water) return 0;
        // the same chequer the game uses so flat ground is not one flat colour; by world position, so it stays put
        int odd = (ox + x + oz + z) & 1;
        int shade;
        if (water) {
            double d = (l >>> 25 & 63) * 0.1 + odd * 0.2;
            shade = d < 0.5 ? 2 : d > 0.9 ? 0 : 1;
        } else {
            int north = z > 0 && low[i - span] != UNKNOWN && low[i - span] != ROCK ? height[i - span] : height[i];
            double d = (height[i] - north) * 0.8 + (odd - 0.5) * 0.4;
            shade = d > 0.6 ? 2 : d < -0.6 ? 0 : 1;
        }
        int m = SHADE[shade];
        return 0xFF000000 | ((rgb >> 16 & 0xFF) * m / 255) << 16 | ((rgb >> 8 & 0xFF) * m / 255) << 8 | (rgb & 0xFF) * m / 255;
    }

    // ───────────── marks ─────────────

    private void waypoints(HudCanvas c, int r, float inset, float map) {
        String dim = c.game.dimension();
        double px = c.game.x();
        double pz = c.game.z();
        float k = map / (2f * r);
        float centre = inset + map / 2f;
        for (Waypoints.Point p : Waypoints.of(c.game.worldKey())) {
            if (!p.visible || (p.dim != null && !p.dim.isEmpty() && !p.dim.equals(dim))) continue;
            mark(c, centre + (float) ((p.x + 0.5 - px) * k), centre + (float) ((p.z + 0.5 - pz) * k), inset, map, p.color);
        }
        if (pl.hammershop.client.module.Modules.pings == null || !pl.hammershop.client.module.Modules.pings.maps()) return;
        for (pl.hammershop.client.core.Pings.Mark m : pl.hammershop.client.core.Pings.marks()) mark(c, centre + (float) ((m.x - px) * k), centre + (float) ((m.z - pz) * k), inset, map, m.color());
    }

    /** A dot at (x, y) of the map – what lies past it stays at its edge, smaller. */
    private static void mark(HudCanvas c, float x, float y, float inset, float map, int color) {
        float lo = inset + 3.5f;
        float hi = inset + map - 3.5f;
        boolean edge = x < lo || x > hi || y < lo || y > hi;
        x = Math.max(lo, Math.min(hi, x));
        y = Math.max(lo, Math.min(hi, y));
        float d = edge ? 3 : 4;
        c.d.rrect(x - d / 2f - 0.5f, y - d / 2f - 0.5f, d + 1, d + 1, (d + 1) / 2f, 0xC0000000);
        c.d.rrect(x - d / 2f, y - d / 2f, d, d, d / 2f, Draw.alpha(color | 0xFF000000, edge ? 0.7f : 1f));
    }

    // The arrow as runs of pixels {x, y, width, colour} round its middle, kept until the view turns or the size changes.
    private int[] arrow = new int[0];
    private int arrowTurn = -1;
    private float arrowUnit;
    private int arrowAccent;

    /**
     * You: an arrow in the middle of the map pointing where you look (yaw: 0 = south), in the colour of the client with
     * a white rim and a dark edge, so it stands out on snow, sand, water and forest alike.
     */
    private void arrow(HudCanvas c, float cx, float cy, float yaw, float grow) {
        int turn = Math.floorMod(Math.round(yaw), 360);
        // on a big screen one step is two or three real pixels: as sharp to the eye, and few pieces to draw
        int step = Math.max(1, (int) Math.ceil(c.d.unit() * grow / 3.2f));
        float unit = c.d.unit() * grow / step;
        int accent = Theme.accent() | 0xFF000000;
        if (turn != arrowTurn || unit != arrowUnit || accent != arrowAccent) {
            arrow = arrowOf(turn, unit, accent);
            arrowTurn = turn;
            arrowUnit = unit;
            arrowAccent = accent;
        }
        float[] o = c.d.pushRealPixels(cx, cy);
        int x = Math.round(o[0]);
        int y = Math.round(o[1]);
        for (int i = 0; i < arrow.length; i += 4) {
            c.d.fill(x + arrow[i] * step, y + arrow[i + 1] * step, arrow[i + 2] * step, step, arrow[i + 3]);
        }
        c.d.pop();
    }

    /** The runs of an arrow turned by `yaw` degrees; `unit` = pixels in one unit of its shape. */
    static int[] arrowOf(int yaw, float unit, int accent) {
        double a = Math.toRadians(yaw);
        float fx = (float) -Math.sin(a);
        float fy = (float) Math.cos(a);
        // an arrowhead: the tip ahead, two back corners, a notch in the middle of the back
        float[][] poly = {point(fx, fy, 5.2f, 0), point(fx, fy, -4.2f, 3.9f), point(fx, fy, -2f, 0), point(fx, fy, -4.2f, -3.9f)};
        float rim = 0.95f;
        float edge = rim + 0.85f;
        float soft = edge + 0.5f / unit; // half a real pixel more, half see-through: no steps on the slanted sides
        int r = (int) Math.ceil((5.2f + soft) * unit) + 1;
        int[] runs = new int[256];
        int n = 0;
        for (int y = -r; y < r; y++) {
            int start = 0;
            int colour = 0;
            for (int x = -r; x <= r; x++) {
                float d = x == r ? Float.MAX_VALUE : distance((x + 0.5f) / unit, (y + 0.5f) / unit, poly);
                int next = d <= 0 ? accent : d <= rim ? 0xFFFFFFFF : d <= edge ? 0xFF151515 : d <= soft ? 0x80151515 : 0;
                if (next == colour) continue;
                if (colour != 0) {
                    if (n + 4 > runs.length) runs = Arrays.copyOf(runs, runs.length * 2);
                    runs[n++] = start;
                    runs[n++] = y;
                    runs[n++] = x - start;
                    runs[n++] = colour;
                }
                start = x;
                colour = next;
            }
        }
        return Arrays.copyOf(runs, n);
    }

    private static float[] point(float fx, float fy, float ahead, float aside) {
        return new float[] {fx * ahead - fy * aside, fy * ahead + fx * aside};
    }

    /** How far a point lies outside the arrowhead (0 inside). */
    private static float distance(float x, float y, float[][] p) {
        if (inside(x, y, p[0], p[1], p[2]) || inside(x, y, p[0], p[2], p[3])) return 0;
        float best = Float.MAX_VALUE;
        for (int i = 0; i < p.length; i++) {
            float[] a = p[i];
            float[] b = p[(i + 1) % p.length];
            float dx = b[0] - a[0];
            float dy = b[1] - a[1];
            float t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy)));
            float ex = a[0] + t * dx - x;
            float ey = a[1] + t * dy - y;
            best = Math.min(best, ex * ex + ey * ey);
        }
        return (float) Math.sqrt(best);
    }

    private static boolean inside(float x, float y, float[] a, float[] b, float[] c) {
        float d1 = (x - b[0]) * (a[1] - b[1]) - (a[0] - b[0]) * (y - b[1]);
        float d2 = (x - c[0]) * (b[1] - c[1]) - (b[0] - c[0]) * (y - c[1]);
        float d3 = (x - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (y - a[1]);
        boolean neg = d1 < 0 || d2 < 0 || d3 < 0;
        boolean pos = d1 > 0 || d2 > 0 || d3 > 0;
        return !(neg && pos);
    }
}
