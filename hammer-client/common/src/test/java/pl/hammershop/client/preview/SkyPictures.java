package pl.hammershop.client.preview;

import pl.hammershop.client.core.Skies;

import javax.imageio.ImageIO;
import java.awt.image.BufferedImage;
import java.io.File;
import java.io.IOException;

/**
 * Pictures of the skies of the "Niebo" module, drawn without the game from the very quads the game draws
 * ({@link Skies#frame}): a small software rasteriser plus a blocky landscape under the horizon that fades into the sky's
 * own fog colour, like the far terrain in the game.
 *
 * <pre>./gradlew :common:skyPictures</pre> writes the module panel's atlas (assets/hammerclient/textures/skies.png, 6 × 5
 * tiles); with a second argument, a folder, also a bigger picture of every sky into it (&lt;id&gt;.png).
 */
public final class SkyPictures {
    /** Where each picture looks: azimuth (0 north, 90 east), pitch (degrees up) – toward what makes the sky. */
    public static final double[][] VIEW = {
            {268, 14}, {270, 7}, {158, 27}, {140, 28}, {330, 20}, {205, 11},
            {62, 18}, {200, 22}, {150, 28}, {180, 7}, {120, 22}, {100, 16},
            {250, 7}, {90, 6}, {20, 14}, {300, 16}, {10, 14}, {210, 14},
            {0, 40}, {80, 24}, {90, 16}, {240, 9}, {138, 27}, {30, 6},
            {36, 22}, {110, 12}, {214, 26}, {300, 26},
    };
    /** The time of day of every picture (the game's 0 = noon): a western afternoon sun for the blue sky. */
    static final float TIME_OF_DAY = 0.17f;
    static final double SECONDS = 12.0;

    public static final int ATLAS_COLS = 6, TILE_W = 192, TILE_H = 108;

    private SkyPictures() {
    }

    public static void main(String[] args) throws IOException {
        File atlas = new File(args[0]);
        File big = args.length > 1 ? new File(args[1]) : null;
        BufferedImage all = atlas();
        atlas.getParentFile().mkdirs();
        ImageIO.write(all, "png", atlas);
        System.out.println("atlas: " + atlas);
        if (big != null) {
            big.mkdirs();
            for (int i = 0; i < Skies.IDS.length; i++) {
                File out = new File(big, Skies.IDS[i].substring(4) + ".png");
                ImageIO.write(render(i, 400, 225, 2), "png", out);
            }
            System.out.println("pictures: " + big);
        }
    }

    /** All skies, 6 per row, each TILE_W × TILE_H (drawn 2× and scaled down for smooth edges). */
    public static BufferedImage atlas() {
        int rows = (Skies.IDS.length + ATLAS_COLS - 1) / ATLAS_COLS;
        BufferedImage out = new BufferedImage(ATLAS_COLS * TILE_W, rows * TILE_H, BufferedImage.TYPE_INT_ARGB);
        for (int i = 0; i < Skies.IDS.length; i++) {
            BufferedImage tile = render(i, TILE_W, TILE_H, 2);
            out.getGraphics().drawImage(tile, (i % ATLAS_COLS) * TILE_W, (i / ATLAS_COLS) * TILE_H, null);
        }
        return out;
    }

    /** One sky as seen in the game, w × h, drawn `ss` times bigger and averaged down. */
    public static BufferedImage render(int sky, int w, int h, int ss) {
        double seconds = SECONDS, view = VIEW[sky][0];
        if (Skies.IDS[sky].equals("sky_storm")) {
            // the storm at the moment its lightning strikes, looking at it
            for (double t = 10; t < 400; t += 0.01) {
                double bolt = Skies.boltAzimuth(t);
                if (!Double.isNaN(bolt)) {
                    seconds = t + 0.02;
                    view = bolt + 12;
                    break;
                }
            }
        }
        return view(sky, seconds, TIME_OF_DAY, view, VIEW[sky][1], w, h, ss);
    }

    /**
     * A sky at any moment (`seconds` of the steady clock, the game's time of day), seen looking toward azimuth
     * `view` and `up` degrees above the horizon.
     */
    public static BufferedImage view(int sky, double seconds, float timeOfDay, double view, double up, int w, int h, int ss) {
        int W = w * ss, H = h * ss;
        float[] img = new float[W * H * 3];
        Skies.Frame f = new Skies.Frame();
        Skies.frame(Skies.IDS[sky], seconds, timeOfDay, 0f, true, f);
        double az = Math.toRadians(view), pitch = Math.toRadians(up);
        // camera axes
        double fx = Math.cos(pitch) * Math.sin(az), fy = Math.sin(pitch), fz = -Math.cos(pitch) * Math.cos(az);
        double rx = Math.cos(az), ry = 0, rz = Math.sin(az); // to the right of the look direction
        double ux = ry * fz - rz * fy, uy = rz * fx - rx * fz, uz = rx * fy - ry * fx;
        double focal = (W / 2.0) / Math.tan(Math.toRadians(80) / 2);
        // what lies under the sky in the game: the fog colour (the clear colour)
        int fog = Skies.fog(f, Math.sin(az), -Math.cos(az));
        for (int i = 0; i < W * H; i++) {
            img[i * 3] = ((fog >> 16) & 255) / 255f;
            img[i * 3 + 1] = ((fog >> 8) & 255) / 255f;
            img[i * 3 + 2] = (fog & 255) / 255f;
        }
        double[] sx = new double[4], sy = new double[4];
        boolean[] ok = new boolean[4];
        for (int q = 0; q + 3 < f.vertices; q += 4) {
            boolean any = true;
            for (int k = 0; k < 4; k++) {
                double x = f.xyz[(q + k) * 3], y = f.xyz[(q + k) * 3 + 1], z = f.xyz[(q + k) * 3 + 2];
                double cz = x * fx + y * fy + z * fz;
                double cx = x * rx + y * ry + z * rz;
                double cy = x * ux + y * uy + z * uz;
                ok[k] = cz > 0.02;
                if (!ok[k]) any = false;
                sx[k] = W / 2.0 + cx / cz * focal;
                sy[k] = H / 2.0 - cy / cz * focal;
            }
            if (!any) continue;
            tri(img, W, H, sx, sy, f.argb, q, 0, 1, 2);
            tri(img, W, H, sx, sy, f.argb, q, 0, 2, 3);
        }
        land(img, W, H, fx, fy, fz, rx, rz, ux, uy, uz, focal, fog, sky);
        BufferedImage out = new BufferedImage(w, h, BufferedImage.TYPE_INT_ARGB);
        for (int y = 0; y < h; y++) {
            for (int x = 0; x < w; x++) {
                float r = 0, g = 0, b = 0;
                for (int j = 0; j < ss; j++) {
                    for (int i = 0; i < ss; i++) {
                        int p = ((y * ss + j) * W + x * ss + i) * 3;
                        r += img[p];
                        g += img[p + 1];
                        b += img[p + 2];
                    }
                }
                float n = ss * ss;
                out.setRGB(x, y, 0xFF000000 | c(r / n) << 16 | c(g / n) << 8 | c(b / n));
            }
        }
        return out;
    }

    private static int c(float v) {
        return Math.max(0, Math.min(255, Math.round(v * 255)));
    }

    /** One triangle, colours blended over what is there (the game's translucent quads). */
    private static void tri(float[] img, int W, int H, double[] sx, double[] sy, int[] col, int q, int a, int b, int c) {
        double x0 = sx[a], y0 = sy[a], x1 = sx[b], y1 = sy[b], x2 = sx[c], y2 = sy[c];
        double area = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
        if (Math.abs(area) < 1e-9) return;
        int minX = (int) Math.max(0, Math.floor(Math.min(x0, Math.min(x1, x2))));
        int maxX = (int) Math.min(W - 1, Math.ceil(Math.max(x0, Math.max(x1, x2))));
        int minY = (int) Math.max(0, Math.floor(Math.min(y0, Math.min(y1, y2))));
        int maxY = (int) Math.min(H - 1, Math.ceil(Math.max(y0, Math.max(y1, y2))));
        if (minX > maxX || minY > maxY) return;
        int ca = col[q + a], cb = col[q + b], cc = col[q + c];
        for (int y = minY; y <= maxY; y++) {
            for (int x = minX; x <= maxX; x++) {
                double px = x + 0.5, py = y + 0.5;
                double w0 = ((x1 - px) * (y2 - py) - (x2 - px) * (y1 - py)) / area;
                double w1 = ((x2 - px) * (y0 - py) - (x0 - px) * (y2 - py)) / area;
                double w2 = 1 - w0 - w1;
                if (w0 < 0 || w1 < 0 || w2 < 0) continue;
                float al = (float) ((ca >>> 24) * w0 + (cb >>> 24) * w1 + (cc >>> 24) * w2) / 255f;
                if (al <= 0) continue;
                float r = (float) (((ca >> 16) & 255) * w0 + ((cb >> 16) & 255) * w1 + ((cc >> 16) & 255) * w2) / 255f;
                float g = (float) (((ca >> 8) & 255) * w0 + ((cb >> 8) & 255) * w1 + ((cc >> 8) & 255) * w2) / 255f;
                float bl = (float) ((ca & 255) * w0 + (cb & 255) * w1 + (cc & 255) * w2) / 255f;
                int p = (y * W + x) * 3;
                img[p] += (r - img[p]) * al;
                img[p + 1] += (g - img[p + 1]) * al;
                img[p + 2] += (bl - img[p + 2]) * al;
            }
        }
    }

    /**
     * Blocky hills under the horizon: three rows of them, the far ones almost lost in the fog, and grass over a dark
     * green forest in front – lit as brightly as the sky is.
     */
    private static void land(float[] img, int W, int H, double fx, double fy, double fz, double rx, double rz, double ux, double uy, double uz, double focal, int fog, int sky) {
        float fr = ((fog >> 16) & 255) / 255f, fg = ((fog >> 8) & 255) / 255f, fb = (fog & 255) / 255f;
        float light = Math.min(1f, 0.25f + (fr * 0.3f + fg * 0.59f + fb * 0.11f) * 1.3f);
        float[] grass = {0.33f * light, 0.56f * light, 0.2f * light};
        float[] side = {0.17f * light, 0.36f * light, 0.12f * light}; // the leaves of a forest below the grass line
        double[][] layers = {{0.82, 9, 1.4}, {0.5, 6, 2.2}, {0.14, 3.5, 3.4}}; // fog amount, block size (°), hill height (°)
        for (int x = 0; x < W; x++) {
            // the azimuth of this column
            double cx = (x + 0.5 - W / 2.0) / focal;
            double dx = fx + rx * cx, dz = fz + rz * cx;
            double azc = Math.toDegrees(Math.atan2(dx, -dz));
            for (int li = 0; li < layers.length; li++) {
                double[] L = layers[li];
                double block = L[1];
                double cell = Math.floor((azc + 720) / block);
                double hill = (Math.sin(cell * 0.7 + li * 3) * 0.5 + Math.sin(cell * 0.23 + li) * 0.5 + 1) / 2 * L[2] + li * 0.6 - 0.4;
                double top = Math.round(hill / (block * 0.35)) * block * 0.35; // blocky steps
                double sinTop = Math.sin(Math.toRadians(top));
                for (int y = 0; y < H; y++) {
                    double cy = (H / 2.0 - (y + 0.5)) / focal;
                    double vx = fx + rx * cx + ux * cy, vy = fy + uy * cy, vz = fz + rz * cx + uz * cy;
                    double l = Math.sqrt(vx * vx + vy * vy + vz * vz);
                    if (vy / l > sinTop) continue;
                    float fogK = (float) L[0];
                    boolean top2 = vy / l > sinTop - 0.012;
                    float[] base = top2 || li < 2 ? grass : side;
                    int p = (y * W + x) * 3;
                    img[p] = base[0] + (fr - base[0]) * fogK;
                    img[p + 1] = base[1] + (fg - base[1]) * fogK;
                    img[p + 2] = base[2] + (fb - base[2]) * fogK;
                }
            }
        }
    }
}
