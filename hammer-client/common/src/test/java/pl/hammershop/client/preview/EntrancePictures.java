package pl.hammershop.client.preview;

import pl.hammershop.client.core.EntranceScenes;
import pl.hammershop.client.core.Fx;

import javax.imageio.ImageIO;
import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import java.io.File;
import java.io.IOException;
import java.util.Arrays;

/**
 * Pictures of „Wejście z efektem”, drawn without the game from the very quads the game draws ({@link EntranceScenes}): a
 * small software rasteriser with a depth for the solid things (our robot, the floor) and the light drawn over them from
 * the farthest to the nearest quad – as the game sorts them.
 *
 * <pre>./gradlew :common:entrancePictures</pre> writes the launcher's pictures (256 × 256, clear background) at each
 * entrance's best moment; with a second argument, a file, also a sheet with every entrance through its whole time.
 */
public final class EntrancePictures {
    /** What each picture shows: the height it looks at, how many blocks fit into it, the camera's height over that, how far to the right. */
    private static final double[][] VIEW = {
            {2.75, 6.6, 1.2, 0}, {1.4, 4.7, 0.5, 0}, {3.6, 8.2, 1.0, 0}, {2.0, 5.6, 1.0, 0}, {1.5, 5.4, 1.9, -0.55}, {2.35, 6.2, 1.5, 1.25},
            {1.4, 5.0, 1.2, 0}, {2.2, 6.2, 1.7, 0}, {1.95, 5.2, 1.4, 0}, {1.3, 5.4, 2.0, 0}, {2.35, 6.4, 1.5, 0}, {1.25, 4.5, 1.3, 0},
            {2.5, 7.4, 0.8, 0}, {2.0, 5.6, 1.3, 0}, {1.75, 6.0, 1.1, 0},
    };
    /** The light each throws on the robot. */
    private static final int[] TINT = {0xBFD8FF, 0xD9A8FF, 0xFFE2B8, 0xFFF1DC, 0xFFC890, 0xFFB280, 0xB9AEE8, 0xFFEBB8, 0xFFD3E6, 0xC4ECFF, 0xFFB070, 0xA8F4FF, 0xFFC078, 0xD4ECFF, 0xA8E8FF};
    private static final int SS = 3;
    private static final double FOV = Math.toRadians(42);

    private final int w, h;
    private final float[] r, g, b, a, z;
    final double[] eye = new double[3];
    final double yaw, pitch;
    private final double scale;
    /** How the figure stands ({@link EffectPictures}): turned, fallen to its side (radians), off the ground, moved aside (blocks); its right arm swung forward (radians). */
    double turn = Math.toRadians(-22), fall, lift, aside, arm;

    EntrancePictures(int w, int h, double lookY, double span, double up, double right) {
        this(w, h, lookY, span, up, right, FOV, Double.NaN);
    }

    private EntrancePictures(int w, int h, double lookY, double span, double up, double right, double lens, double down) {
        this.w = w * SS;
        this.h = h * SS;
        int n = this.w * this.h;
        r = new float[n];
        g = new float[n];
        b = new float[n];
        a = new float[n];
        z = new float[n];
        Arrays.fill(z, Float.MAX_VALUE);
        double dist = span / 2 / Math.tan(lens / 2);
        // the camera stands to the south and looks north (the game's yaw 180), a little from above
        eye[0] = right;
        eye[1] = lookY + up;
        eye[2] = Math.sqrt(dist * dist - up * up);
        yaw = 180;
        pitch = down == down ? down : Math.toDegrees(Math.asin(up / dist));
        scale = this.h / 2.0 / Math.tan(lens / 2);
    }

    /** Through a player's own eyes: standing `back` blocks south of the middle, looking at it, `fov` degrees high. */
    EntrancePictures(int size, double back, double fov, double down) {
        this(size, size, 1.62, 1, 0, 0, Math.toRadians(fov), down);
        eye[2] = back;
    }

    public static void main(String[] args) throws IOException {
        if (args[0].endsWith(".png")) {
            sheet(new File(args[0]), args.length > 1 ? Integer.parseInt(args[1]) : 200, args.length > 2 ? Integer.parseInt(args[2]) : 0, args.length > 3 ? Integer.parseInt(args[3]) : EntranceScenes.count());
            return;
        }
        File out = new File(args[0]);
        out.mkdirs();
        int tile = pl.hammershop.client.module.feature.EntranceModule.TILE, cols = pl.hammershop.client.module.feature.EntranceModule.COLS, n = EntranceScenes.count();
        BufferedImage atlas = new BufferedImage(tile * cols, tile * ((n + cols - 1) / cols), BufferedImage.TYPE_INT_ARGB);
        for (int k = 0; k < n; k++) {
            int kind = k;
            String id = EntranceScenes.id(k);
            ImageIO.write(picture(kind, EntranceScenes.best(kind), 256, false, 5), "png", new File(out, id + ".png"));
            atlas.getGraphics().drawImage(picture(kind, EntranceScenes.best(kind), tile, false, 5), k % cols * tile, k / cols * tile, null);
        }
        ImageIO.write(atlas, "png", new File(args[1]));
        System.out.println("pictures: " + out + ", " + args[1]);
    }

    /** Eight moments of each show on a floor under a dusk sky, one show a row (for looking at them, not for the game). */
    private static void sheet(File file, int cell, int from, int to) throws IOException {
        int cols = 8;
        BufferedImage all = new BufferedImage(cols * cell, (to - from) * cell, BufferedImage.TYPE_INT_RGB);
        for (int k = from; k < to; k++) {
            for (int c = 0; c < cols; c++) {
                float t = EntranceScenes.length(k) * (c < 4 ? (c + 0.5f) * 0.09f + 0.02f : 0.42f + (c - 4) * 0.165f);
                all.getGraphics().drawImage(picture(k, t, cell, true, 5), c * cell, (k - from) * cell, null);
            }
        }
        ImageIO.write(all, "png", file);
        System.out.println("sheet: " + file);
    }

    /** One picture: entrance `kind` at `t` seconds; `scene`: with a floor and a dusk sky, else on a clear background. */
    static BufferedImage picture(int kind, float t, int size, boolean scene, int salt) throws IOException {
        double[] v = VIEW[kind];
        EntrancePictures p = new EntrancePictures(size, size, v[0], v[1], v[2], v[3]);
        if (scene) p.floor();
        p.robot(TINT[kind]);
        Fx.Pen pen = new Fx.Pen();
        pen.begin(p.eye[0], p.eye[1], p.eye[2], (float) p.yaw, (float) p.pitch);
        EntranceScenes.draw(pen, kind, t, 0, 0, 0, 0f, salt, false, false);
        if (pen.dropped > 0) System.out.println(EntranceScenes.id(kind) + " at " + t + ": " + pen.dropped + " quads too many");
        p.light(pen);
        return p.image(size, scene);
    }

    // ───────────── the solid things ─────────────

    private void floor() {
        for (int i = 0; i < w * h; i++) {
            float f = (i / w) / (float) h;
            r[i] = 0.16f + 0.24f * f;
            g[i] = 0.2f + 0.2f * f;
            b[i] = 0.34f + 0.12f * f;
            a[i] = 1;
        }
        for (int x = -9; x < 9; x++) {
            for (int zz = -9; zz < 6; zz++) {
                float k = 0.30f + 0.05f * ((x * 7 + zz * 13 & 3) / 3f);
                solid(new double[][] {{x, 0, zz}, {x + 1, 0, zz}, {x + 1, 0, zz + 1}, {x, 0, zz + 1}}, k * 0.86f, k * 1.05f, k * 0.72f);
            }
        }
    }

    /** Our robot, two texels of its skin at a time, standing a little turned. */
    void robot(int tint) throws IOException {
        figure(asset("emotes/hammer-bot.png"), tint);
    }

    private static BufferedImage asset(String name) throws IOException {
        File f = new File("../../hammer-launcher/src/renderer/assets/" + name);
        if (!f.isFile()) f = new File("../hammer-launcher/src/renderer/assets/" + name);
        if (!f.isFile()) f = new File("hammer-launcher/src/renderer/assets/" + name);
        return ImageIO.read(f);
    }

    /** Our sword as one holds it: from the hand to the tip at (r, u, f) – right, up and forward of the eyes. */
    void ownSword(double r, double u, double f) throws IOException {
        BufferedImage sword = asset("itemskins/sword_hammer.png");
        int k = sword.getHeight() / 16; // (the picture is drawn bigger than its 16 pixels)
        double[] d = {r - 0.95, u + 1.25, f - 0.72};
        double l = Math.sqrt(d[0] * d[0] + d[1] * d[1] + d[2] * d[2]), px = 1.12 / 20;
        for (int i = 0; i < 3; i++) d[i] /= l;
        // across the blade, in the plane of the view
        double al = Math.hypot(d[0], d[1]), ar = d[1] / al, au = -d[0] / al, r2 = Math.sqrt(0.5);
        for (int i = 0; i < 16; i++) {
            for (int j = 0; j < 16; j++) {
                int rgb = sword.getRGB(i * k + k / 2, j * k + k / 2);
                if (rgb >>> 24 < 128) continue;
                double[][] q = new double[4][];
                for (int n = 0; n < 4; n++) {
                    double di = i + (n == 1 || n == 2 ? 1 : 0), dj = j + (n > 1 ? 1 : 0);
                    double along = ((di + 16 - dj) * r2 - 22) * px, across = (di - 16 + dj) * r2 * px;
                    double cr = r + d[0] * along + ar * across, cu = u + d[1] * along + au * across, cf = f + d[2] * along;
                    q[n] = new double[] {eye[0] + rightX() * cr + upX() * cu + ahead(0) * cf, eye[1] + upY() * cu + ahead(1) * cf, eye[2] + rightZ() * cr + upZ() * cu + ahead(2) * cf};
                }
                float light = (i + j) % 2 == 0 ? 1f : 0.96f;
                solid(q, (rgb >> 16 & 255) / 255f * light, (rgb >> 8 & 255) / 255f * light, (rgb & 255) / 255f * light);
            }
        }
    }

    private double ahead(int axis) {
        double p = Math.toRadians(pitch), y = Math.toRadians(yaw);
        return axis == 0 ? -Math.sin(y) * Math.cos(p) : axis == 1 ? -Math.sin(p) : Math.cos(y) * Math.cos(p);
    }

    private double rightX() {
        return -Math.cos(Math.toRadians(yaw));
    }

    private double rightZ() {
        return -Math.sin(Math.toRadians(yaw));
    }

    private double upX() {
        return -rightZ() * ahead(1);
    }

    private double upY() {
        return rightZ() * ahead(0) - rightX() * ahead(2);
    }

    private double upZ() {
        return rightX() * ahead(1);
    }

    /** A figure with this skin, `turn`ed, `fall`en, `lift`ed; its right arm (to the picture's left) `arm` forward. */
    void figure(BufferedImage skin, int tint) {
        part(skin, tint, 0, 0, 8, 8, 8, -4, 24, -4);
        part(skin, tint, 16, 16, 8, 12, 4, -4, 12, -2);
        part(skin, tint, 40, 16, 4, 12, 4, -8, 12, -2);
        part(skin, tint, 32, 48, 4, 12, 4, 4, 12, -2);
        part(skin, tint, 0, 16, 4, 12, 4, -4, 0, -2);
        part(skin, tint, 16, 48, 4, 12, 4, 0, 0, -2);
    }

    /** One box of the model: its place in the skin, its size and its lower left front corner (model pixels, front = +z). */
    private void part(BufferedImage skin, int tint, int u, int v, int bw, int bh, int bd, int x0, int y0, int z0) {
        for (int side = 0; side < 5; side++) {
            int fw = side == 0 || side == 4 ? bw : side == 1 || side == 2 ? bd : bw, fh = side == 3 ? bd : bh;
            if (side == 4) continue; // the back is never seen
            for (int i = 0; i < fw; i++) {
                for (int j = 0; j < fh; j++) {
                    int tu, tv;
                    double[][] q = new double[4][];
                    for (int n = 0; n < 4; n++) {
                        double di = i + (n == 1 || n == 2 ? 1 : 0), dj = j + (n > 1 ? 1 : 0);
                        double px, py, pz;
                        if (side == 0) {
                            px = x0 + di;
                            py = y0 + bh - dj;
                            pz = z0 + bd;
                        } else if (side == 1) { // to the picture's left
                            px = x0;
                            py = y0 + bh - dj;
                            pz = z0 + di;
                        } else if (side == 2) {
                            px = x0 + bw;
                            py = y0 + bh - dj;
                            pz = z0 + bd - di;
                        } else {
                            px = x0 + di;
                            py = y0 + bh;
                            pz = z0 + dj;
                        }
                        q[n] = stand(px, py, pz, u == 40 && v == 16 ? arm : 0);
                    }
                    if (side == 0) {
                        tu = u + bd + i;
                        tv = v + bd + j;
                    } else if (side == 1) {
                        tu = u + i;
                        tv = v + bd + j;
                    } else if (side == 2) {
                        tu = u + bd + bw + i;
                        tv = v + bd + j;
                    } else {
                        tu = u + bd + i;
                        tv = v + j;
                    }
                    int rgb = skin.getRGB(tu, tv);
                    if (rgb >>> 24 < 128) continue;
                    float l = side == 3 ? 1.05f : side == 0 ? 0.95f : 0.7f;
                    solid(q, (rgb >> 16 & 255) / 255f * l * (0.35f + 0.65f * (tint >> 16 & 255) / 255f), (rgb >> 8 & 255) / 255f * l * (0.35f + 0.65f * (tint >> 8 & 255) / 255f), (rgb & 255) / 255f * l * (0.35f + 0.65f * (tint & 255) / 255f));
                }
            }
        }
    }

    /** A place of the model (pixels, front = +z) in the world: the arm's swing round its shoulder, then how the figure stands. */
    double[] stand(double px, double py, double pz, double swing) {
        if (swing != 0) {
            double cs = Math.cos(swing), sn = Math.sin(swing), dy = py - 22;
            double ny = dy * cs + pz * sn, nz = pz * cs - dy * sn;
            py = 22 + ny;
            pz = nz;
        }
        double k = 0.9375 / 16, c = Math.cos(turn), s = Math.sin(turn), x = (px * c + pz * s) * k, y = py * k, z = (-px * s + pz * c) * k;
        double cf = Math.cos(fall), sf = Math.sin(fall);
        return new double[] {x * cf + y * sf + aside, y * cf - x * sf + lift, z};
    }

    void solid(double[][] q, float cr, float cg, float cb) {
        float[][] s = new float[4][];
        for (int i = 0; i < 4; i++) {
            s[i] = project(q[i][0] - eye[0], q[i][1] - eye[1], q[i][2] - eye[2]);
            if (s[i] == null) return;
        }
        float[] col = {cr, cg, cb, 1};
        triangle(s[0], s[1], s[2], col, col, col, true);
        triangle(s[0], s[2], s[3], col, col, col, true);
    }

    // ───────────── the light ─────────────

    void light(Fx.Pen pen) {
        int n = pen.vertices / 4;
        Integer[] order = new Integer[n];
        float[] far = new float[n];
        for (int i = 0; i < n; i++) {
            order[i] = i;
            int o = i * 12;
            float mx = (pen.xyz[o] + pen.xyz[o + 6]) / 2, my = (pen.xyz[o + 1] + pen.xyz[o + 7]) / 2, mz = (pen.xyz[o + 2] + pen.xyz[o + 8]) / 2;
            far[i] = mx * mx + my * my + mz * mz;
        }
        Arrays.sort(order, (p, q) -> Float.compare(far[q], far[p]));
        for (int i : order) {
            float[][] s = new float[4][], c = new float[4][];
            boolean ok = true;
            for (int k = 0; k < 4; k++) {
                int v = i * 4 + k;
                s[k] = project(pen.xyz[v * 3], pen.xyz[v * 3 + 1], pen.xyz[v * 3 + 2]);
                ok &= s[k] != null;
                int argb = pen.argb[v];
                c[k] = new float[] {(argb >> 16 & 255) / 255f, (argb >> 8 & 255) / 255f, (argb & 255) / 255f, (argb >>> 24) / 255f};
            }
            if (!ok) continue;
            triangle(s[0], s[1], s[2], c[0], c[1], c[2], false);
            triangle(s[0], s[2], s[3], c[0], c[2], c[3], false);
        }
    }

    /** Camera-relative place → {picture x, y, depth}, or null behind the camera. */
    private float[] project(double x, double y, double zz) {
        double p = Math.toRadians(pitch), ay = Math.toRadians(yaw);
        double fx = -Math.sin(ay) * Math.cos(p), fy = -Math.sin(p), fz = Math.cos(ay) * Math.cos(p), rx = -Math.cos(ay), rz = -Math.sin(ay);
        double ux = -rz * fy, uy = rz * fx - rx * fz, uz = rx * fy;
        double d = x * fx + y * fy + zz * fz;
        if (d < 0.05) return null;
        return new float[] {(float) (w / 2.0 + (x * rx + zz * rz) / d * scale), (float) (h / 2.0 - (x * ux + y * uy + zz * uz) / d * scale), (float) d};
    }

    private void triangle(float[] p, float[] q, float[] s, float[] c0, float[] c1, float[] c2, boolean solid) {
        float area = (q[0] - p[0]) * (s[1] - p[1]) - (s[0] - p[0]) * (q[1] - p[1]);
        if (Math.abs(area) < 1e-6f) return;
        int x0 = Math.max(0, (int) Math.floor(Math.min(p[0], Math.min(q[0], s[0])))), x1 = Math.min(w - 1, (int) Math.ceil(Math.max(p[0], Math.max(q[0], s[0]))));
        int y0 = Math.max(0, (int) Math.floor(Math.min(p[1], Math.min(q[1], s[1])))), y1 = Math.min(h - 1, (int) Math.ceil(Math.max(p[1], Math.max(q[1], s[1]))));
        for (int y = y0; y <= y1; y++) {
            for (int x = x0; x <= x1; x++) {
                float fx = x + 0.5f, fy = y + 0.5f;
                float k1 = ((fx - p[0]) * (s[1] - p[1]) - (s[0] - p[0]) * (fy - p[1])) / area, k2 = ((q[0] - p[0]) * (fy - p[1]) - (fx - p[0]) * (q[1] - p[1])) / area, k0 = 1 - k1 - k2;
                if (k0 < 0 || k1 < 0 || k2 < 0) continue;
                float i0 = k0 / p[2], i1 = k1 / q[2], i2 = k2 / s[2], d = 1 / (i0 + i1 + i2);
                int at = y * w + x;
                if (d >= z[at]) continue;
                float cr = (c0[0] * i0 + c1[0] * i1 + c2[0] * i2) * d, cg = (c0[1] * i0 + c1[1] * i1 + c2[1] * i2) * d, cb = (c0[2] * i0 + c1[2] * i1 + c2[2] * i2) * d, ca = (c0[3] * i0 + c1[3] * i1 + c2[3] * i2) * d;
                if (solid) z[at] = d;
                r[at] = cr * ca + r[at] * (1 - ca);
                g[at] = cg * ca + g[at] * (1 - ca);
                b[at] = cb * ca + b[at] * (1 - ca);
                a[at] = ca + a[at] * (1 - ca);
            }
        }
    }

    BufferedImage image(int size, boolean opaque) {
        BufferedImage out = new BufferedImage(size, size, opaque ? BufferedImage.TYPE_INT_RGB : BufferedImage.TYPE_INT_ARGB);
        for (int y = 0; y < size; y++) {
            for (int x = 0; x < size; x++) {
                float sr = 0, sg = 0, sb = 0, sa = 0;
                for (int j = 0; j < SS; j++) for (int i = 0; i < SS; i++) {
                    int at = (y * SS + j) * w + x * SS + i;
                    sr += r[at];
                    sg += g[at];
                    sb += b[at];
                    sa += a[at];
                }
                float k = opaque ? 1f / SS / SS : sa > 1e-4f ? 1 / sa : 0;
                // the edge of a clear picture fades: nothing is cut off hard
                float al = sa / SS / SS;
                if (!opaque) al *= edge(x, y, size);
                out.setRGB(x, y, Math.round(Math.min(1, al) * 255) << 24 | Math.round(Math.min(1, sr * k) * 255) << 16 | Math.round(Math.min(1, sg * k) * 255) << 8 | Math.round(Math.min(1, sb * k) * 255));
            }
        }
        return out;
    }

    private static float edge(int x, int y, int size) {
        // a square with very round corners: 1 inside, 0 at its rim
        double u = Math.abs(x + 0.5 - size / 2.0) / (size / 2.0), v = Math.abs(y + 0.5 - size / 2.0) / (size / 2.0);
        float d = (float) ((1 - Math.pow(Math.pow(u, 5) + Math.pow(v, 5), 0.2)) / 0.24);
        return d >= 1 ? 1 : d <= 0 ? 0 : d * d * (3 - 2 * d);
    }
}
