package pl.hammershop.client.core;

import org.junit.jupiter.api.Test;

import javax.imageio.ImageIO;
import java.awt.AlphaComposite;
import java.awt.BasicStroke;
import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.geom.Arc2D;
import java.awt.geom.Ellipse2D;
import java.awt.geom.Path2D;
import java.awt.image.BufferedImage;
import java.io.File;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * The pictures of the wheel's page „Zwierzak”: every pet in the middle of each trick – drawn from the very model and
 * moves the game uses ({@link Cosmetics#petMatrix}, {@link PetMoves}), with a mark of what it does (an arrow round it, notes,
 * hearts). One atlas, textures/pet_tricks.png: a row per pet ({@link PetTricks#row}), a column per trick.
 * The committed file has to match; after a change to a pet or a move make it again:
 * <pre>HAMMER_BAKE_PETS=1 HAMMER_TARGETS=26.4 ./gradlew :common:cleanTest :common:test --tests '*PetWheelBakeTest*'</pre>
 */
class PetWheelBakeTest {
    private static final int CELL = PetTricks.CELL;
    /** Drawn this much bigger first, then made small: smooth edges. */
    private static final int FINE = 4;
    private static final int BIG = CELL * FINE;
    /** One unit of the drawing's own grid, 64 × 64 to a picture (the marks and the edge are laid out on it). */
    private static final int U = BIG / 64;

    private static final String FILE = "src/main/resources/assets/hammerclient/textures/pet_tricks.png";

    @Test
    void theCommittedPicturesAreTheMovesOfTheGame() throws Exception {
        List<Cosmetics.Item> pets = new ArrayList<>();
        for (Cosmetics.Item i : Cosmetics.items()) if (Cosmetics.PET.equals(i.slot)) pets.add(i);
        assertEquals(pets.size() * CELL, PetTricks.atlasHeight(), "a row for every pet");
        BufferedImage atlas = new BufferedImage(PetTricks.IDS.size() * CELL, pets.size() * CELL, BufferedImage.TYPE_INT_ARGB);
        Graphics2D g = atlas.createGraphics();
        // the moment of each trick that says it best
        float[] when = {2.5f, 1.75f, 2.0f, 2.75f, 2.45f};
        for (int r = 0; r < pets.size(); r++) {
            assertEquals(r, PetTricks.row(pets.get(r).id));
            for (int c = 0; c < when.length; c++) g.drawImage(cell(pets.get(r), c + 1, moment(pets.get(r), c + 1, when[c])), c * CELL, r * CELL, null);
        }
        g.dispose();
        File file = new File(FILE);
        if ("1".equals(System.getenv("HAMMER_BAKE_PETS"))) {
            ImageIO.write(atlas, "png", file);
            return;
        }
        assertTrue(file.isFile(), FILE);
        BufferedImage there = ImageIO.read(file);
        assertNotNull(there);
        assertEquals(atlas.getWidth(), there.getWidth());
        assertEquals(atlas.getHeight(), there.getHeight());
        // (another Java draws the odd edge a shade differently)
        long off = 0;
        for (int y = 0; y < atlas.getHeight(); y++) for (int x = 0; x < atlas.getWidth(); x++) {
            int a = atlas.getRGB(x, y);
            int b = there.getRGB(x, y);
            for (int s = 0; s < 32; s += 8) if (Math.abs(((a >>> s) & 255) * (a >>> 24) - ((b >>> s) & 255) * (b >>> 24)) > 40 * 255) off++;
        }
        assertTrue(off < atlas.getWidth() * atlas.getHeight() / 100, "pet_tricks.png is not what the pets do now (" + off + ") – bake it again");
    }

    /** The moment of a trick that shows it: for some pets another one says it better. */
    private static float moment(Cosmetics.Item item, int act, float t) {
        return switch (item.id + act) {
            case "minihammer3" -> 1.6f;
            case "turtle3" -> 1.55f;
            case "panda3" -> 1.1f;
            case "capybara3" -> 1.17f;
            case "ufo3" -> 1.55f;
            case "unicorn2" -> 2.0f;
            case "bat4" -> 3.7f;
            case "cat4", "panda4" -> 3.45f;
            default -> t;
        };
    }

    // ───────────── drawing ─────────────

    private static BufferedImage cell(Cosmetics.Item item, int act, float t) throws Exception {
        Pets.View v = new Pets.View();
        v.act = act;
        v.build = new PetMoves.Build(item);
        v.acting = true;
        v.show = 1;
        v.ticks = 40;
        v.flap = act == PetMoves.SIT ? 0 : 1.2f;
        v.gaze = act == PetMoves.SIT || act == PetMoves.LOVE ? 0.12f : 0;
        v.sit = act == PetMoves.SIT ? 1 : 0;
        PetMoves.fill(item, v.build, act, t, Math.max(0, t - PetMoves.GO) * PetTricks.BEAT, null, v.move);
        // seen a little from its right and from above
        double yaw = act == PetMoves.FLIP ? Math.toRadians(52) : Math.toRadians(28);
        double pitch = Math.toRadians(16);
        List<double[][]> quads = new ArrayList<>();
        List<double[][]> uvs = new ArrayList<>();
        List<Double> lights = new ArrayList<>();
        float[] m = new float[16];
        float[] scratch = new float[Cosmetics.MOVE];
        double x0 = 9, x1 = -9, y0 = 9, y1 = -9;
        for (int i = 0; i < item.parts.size(); i++) {
            Cosmetics.Part p = item.parts.get(i);
            if (!Cosmetics.petMatrix(item, i, v, m, scratch)) continue;
            // (the light under the saucer, a robot's flame: not in a still picture)
            if (p.anim == Cosmetics.Anim.FLICKER) continue;
            float[] q = p.quads;
            for (int k = 0; k < q.length; k += 4 * Cosmetics.STRIDE) {
                double[][] pts = new double[4][];
                double[][] uv = new double[4][];
                for (int c = 0; c < 4; c++) {
                    int s = k + c * Cosmetics.STRIDE;
                    double px = m[0] * q[s] + m[4] * q[s + 1] + m[8] * q[s + 2] + m[12];
                    double py = m[1] * q[s] + m[5] * q[s + 1] + m[9] * q[s + 2] + m[13];
                    double pz = m[2] * q[s] + m[6] * q[s + 1] + m[10] * q[s + 2] + m[14];
                    // the camera in front of it: its face is towards us
                    double rx = Math.cos(yaw) * px + Math.sin(yaw) * pz;
                    double rz = -Math.sin(yaw) * px + Math.cos(yaw) * pz;
                    double ry = Math.cos(pitch) * py - Math.sin(pitch) * -rz;
                    double depth = Math.sin(pitch) * -py + Math.cos(pitch) * rz;
                    pts[c] = new double[] {rx, ry, depth};
                    uv[c] = new double[] {q[s + 3], q[s + 4]};
                    x0 = Math.min(x0, rx);
                    x1 = Math.max(x1, rx);
                    y0 = Math.min(y0, ry);
                    y1 = Math.max(y1, ry);
                }
                double[] a = {pts[1][0] - pts[0][0], pts[1][1] - pts[0][1], pts[1][2] - pts[0][2]};
                double[] b = {pts[2][0] - pts[0][0], pts[2][1] - pts[0][1], pts[2][2] - pts[0][2]};
                double[] n = {a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]};
                double len = Math.max(1e-9, Math.sqrt(n[0] * n[0] + n[1] * n[1] + n[2] * n[2]));
                quads.add(pts);
                uvs.add(uv);
                lights.add(p.glow || item.glow ? 1.1 : 0.7 + 0.42 * Math.abs((n[0] * 0.3 + n[1] * 0.85 + n[2] * 0.45) / len));
            }
        }
        // as big as fits beside the mark
        double room = 64 - (act == PetMoves.SIT ? 8 : 16);
        double scale = Math.min(room / (x1 - x0), room / (y1 - y0)) * U;
        scale = Math.min(scale, 100 * U); // (a small one stays a little smaller)
        double cx = (x0 + x1) / 2;
        double cy = (y0 + y1) / 2;
        BufferedImage pet = new BufferedImage(BIG, BIG, BufferedImage.TYPE_INT_ARGB);
        float[] depth = new float[BIG * BIG];
        Arrays.fill(depth, Float.MAX_VALUE);
        BufferedImage tex = ImageIO.read(PetWheelBakeTest.class.getResource("/assets/hammerclient/" + item.texture()));
        double midY = BIG / 2.0 + (act == PetMoves.DANCE || act == PetMoves.LOVE ? 4 * U : 0);
        for (int i = 0; i < quads.size(); i++) {
            double[][] s = new double[4][];
            for (int c = 0; c < 4; c++) {
                double[] p = quads.get(i)[c];
                s[c] = new double[] {BIG / 2.0 + (p[0] - cx) * scale, midY + (p[1] - cy) * scale, p[2]};
            }
            double[][] uv = uvs.get(i);
            tri(pet, depth, s[0], s[1], s[2], uv[0], uv[1], uv[2], tex, lights.get(i));
            tri(pet, depth, s[0], s[2], s[3], uv[0], uv[2], uv[3], tex, lights.get(i));
        }
        BufferedImage img = new BufferedImage(BIG, BIG, BufferedImage.TYPE_INT_ARGB);
        Graphics2D g = img.createGraphics();
        g.setRenderingHint(RenderingHints.KEY_ANTIALIASING, RenderingHints.VALUE_ANTIALIAS_ON);
        g.setRenderingHint(RenderingHints.KEY_STROKE_CONTROL, RenderingHints.VALUE_STROKE_PURE);
        marks(g, act, true, item);
        // a dark edge round the pet, so it reads on the ring and on a lit slice
        BufferedImage dark = new BufferedImage(BIG, BIG, BufferedImage.TYPE_INT_ARGB);
        Graphics2D dg = dark.createGraphics();
        dg.drawImage(pet, 0, 0, null);
        dg.setComposite(AlphaComposite.SrcIn);
        dg.setColor(new Color(0x1B0F07));
        dg.fillRect(0, 0, BIG, BIG);
        dg.dispose();
        for (int i = 0; i < 24; i++) {
            double a = i * Math.PI / 12;
            g.drawImage(dark, (int) Math.round(Math.cos(a) * U * 1.3), (int) Math.round(Math.sin(a) * U * 1.3), null);
        }
        g.drawImage(pet, 0, 0, null);
        marks(g, act, false, item);
        g.dispose();
        return small(img);
    }

    /** What it does, as a sign: the back half of an arrow going round it (before it is drawn), the front half and the rest after. */
    private static void marks(Graphics2D g, int act, boolean behind, Cosmetics.Item item) {
        Color gold = new Color(0xFFC46B);
        double c = BIG / 2.0;
        switch (act) {
            case PetMoves.SPIN -> {
                // an ellipse round its middle, seen from above, with two arrow heads
                double w = 58 * U;
                double h = 20 * U;
                double y = c + 8 * U;
                if (behind) stroke(g, new Arc2D.Double(c - w / 2, y - h / 2, w, h, 20, 140, Arc2D.OPEN), new Color(0xB9782E), 2.6);
                else {
                    stroke(g, new Arc2D.Double(c - w / 2, y - h / 2, w, h, 200, 128, Arc2D.OPEN), gold, 3);
                    head(g, c + w / 2 * Math.cos(Math.toRadians(-28)), y + h / 2 * Math.sin(Math.toRadians(28)), -0.95, gold);
                }
            }
            case PetMoves.FLIP -> {
                if (behind) return;
                double r = 28 * U;
                stroke(g, new Arc2D.Double(c - r, c - r, r * 2, r * 2, 62, 74, Arc2D.OPEN), gold, 3);
                head(g, c + r * Math.cos(Math.toRadians(62)), c - r * Math.sin(Math.toRadians(62)), 0.62, gold);
                stroke(g, new Arc2D.Double(c - r, c - r, r * 2, r * 2, 242, 74, Arc2D.OPEN), gold, 3);
                head(g, c - r * Math.cos(Math.toRadians(62)), c + r * Math.sin(Math.toRadians(62)), 0.62 + Math.PI, gold);
            }
            case PetMoves.DANCE -> {
                if (behind) return;
                note(g, 9 * U, 17 * U, 1, new Color(0x7FE8FF));
                note(g, 51 * U, 12 * U, 1.15, new Color(0xFFB347));
            }
            case PetMoves.LOVE -> {
                if (behind) return;
                heart(g, 11 * U, 14 * U, 5.2 * U, new Color(0xFF6B8E));
                heart(g, 52 * U, 11 * U, 7.4 * U, new Color(0xFF4F78));
            }
            default -> {
            }
        }
    }

    private static final Color EDGE = new Color(0x1B0F07);

    private static void stroke(Graphics2D g, java.awt.Shape s, Color color, double w) {
        g.setStroke(new BasicStroke((float) ((w + 2.4) * U), BasicStroke.CAP_ROUND, BasicStroke.JOIN_ROUND));
        g.setColor(EDGE);
        g.draw(s);
        g.setStroke(new BasicStroke((float) (w * U), BasicStroke.CAP_ROUND, BasicStroke.JOIN_ROUND));
        g.setColor(color);
        g.draw(s);
    }

    private static void shape(Graphics2D g, java.awt.Shape s, Color color) {
        g.setStroke(new BasicStroke(2.4f * U, BasicStroke.CAP_ROUND, BasicStroke.JOIN_ROUND));
        g.setColor(EDGE);
        g.draw(s);
        g.setColor(color);
        g.fill(s);
    }

    /** An arrow head at (x, y) pointing along `a` (radians, 0 = right, down is positive). */
    private static void head(Graphics2D g, double x, double y, double a, Color color) {
        double s = 5.6 * U;
        Path2D p = new Path2D.Double();
        p.moveTo(x + Math.cos(a) * s, y + Math.sin(a) * s);
        p.lineTo(x + Math.cos(a + 2.2) * s, y + Math.sin(a + 2.2) * s);
        p.lineTo(x + Math.cos(a - 2.2) * s, y + Math.sin(a - 2.2) * s);
        p.closePath();
        shape(g, p, color);
    }

    private static void note(Graphics2D g, double x, double y, double k, Color color) {
        double u = U * k;
        java.awt.geom.Area a = new java.awt.geom.Area(new Ellipse2D.Double(x - 4.6 * u, y + 2.2 * u, 6.4 * u, 5 * u));
        a.add(new java.awt.geom.Area(new java.awt.geom.Rectangle2D.Double(x, y - 7 * u, 1.9 * u, 11.6 * u)));
        Path2D flag = new Path2D.Double();
        flag.moveTo(x + 0.4 * u, y - 7 * u);
        flag.curveTo(x + 2.5 * u, y - 4.2 * u, x + 6.6 * u, y - 4.4 * u, x + 5 * u, y + 0.6 * u);
        flag.curveTo(x + 5.2 * u, y - 2.2 * u, x + 2.6 * u, y - 2.4 * u, x + 0.8 * u, y - 2.6 * u);
        flag.closePath();
        a.add(new java.awt.geom.Area(flag));
        shape(g, a, color);
    }

    private static void heart(Graphics2D g, double x, double y, double r, Color color) {
        Path2D p = new Path2D.Double();
        p.moveTo(x, y + r);
        p.curveTo(x - r * 1.6, y - r * 0.1, x - r * 0.9, y - r * 1.2, x, y - r * 0.35);
        p.curveTo(x + r * 0.9, y - r * 1.2, x + r * 1.6, y - r * 0.1, x, y + r);
        p.closePath();
        shape(g, p, color);
        g.setColor(new Color(255, 255, 255, 150));
        g.fill(new Ellipse2D.Double(x - r * 0.68, y - r * 0.52, r * 0.42, r * 0.36));
    }

    private static BufferedImage small(BufferedImage big) {
        BufferedImage out = new BufferedImage(CELL, CELL, BufferedImage.TYPE_INT_ARGB);
        for (int y = 0; y < CELL; y++) for (int x = 0; x < CELL; x++) {
            long a = 0, r = 0, gr = 0, b = 0;
            for (int j = 0; j < FINE; j++) for (int i = 0; i < FINE; i++) {
                int p = big.getRGB(x * FINE + i, y * FINE + j);
                int al = p >>> 24;
                a += al;
                r += al * ((p >> 16) & 255);
                gr += al * ((p >> 8) & 255);
                b += al * (p & 255);
            }
            if (a == 0) continue;
            // (few steps of alpha and colour: a small file, no difference to see)
            int al = (int) Math.min(255, Math.round(a / (double) (FINE * FINE) / 17) * 17);
            out.setRGB(x, y, al << 24 | step(r / a) << 16 | step(gr / a) << 8 | step(b / a));
        }
        return out;
    }

    private static int step(long v) {
        return (int) Math.min(255, (v + 2) / 4 * 4);
    }

    private static void tri(BufferedImage img, float[] depth, double[] a, double[] b, double[] c, double[] ua, double[] ub, double[] uc, BufferedImage tex, double light) {
        int x0 = (int) Math.max(0, Math.floor(Math.min(a[0], Math.min(b[0], c[0]))));
        int x1 = (int) Math.min(BIG - 1, Math.ceil(Math.max(a[0], Math.max(b[0], c[0]))));
        int y0 = (int) Math.max(0, Math.floor(Math.min(a[1], Math.min(b[1], c[1]))));
        int y1 = (int) Math.min(BIG - 1, Math.ceil(Math.max(a[1], Math.max(b[1], c[1]))));
        double area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
        if (Math.abs(area) < 1e-9) return;
        for (int y = y0; y <= y1; y++) {
            for (int x = x0; x <= x1; x++) {
                double px = x + 0.5, py = y + 0.5;
                double w0 = ((b[0] - px) * (c[1] - py) - (b[1] - py) * (c[0] - px)) / area;
                double w1 = ((c[0] - px) * (a[1] - py) - (c[1] - py) * (a[0] - px)) / area;
                double w2 = 1 - w0 - w1;
                if (w0 < 0 || w1 < 0 || w2 < 0) continue;
                float z = (float) (w0 * a[2] + w1 * b[2] + w2 * c[2]);
                int i = y * BIG + x;
                if (z >= depth[i]) continue;
                double u = w0 * ua[0] + w1 * ub[0] + w2 * uc[0];
                double v = w0 * ua[1] + w1 * ub[1] + w2 * uc[1];
                int argb = tex.getRGB((int) Math.min(tex.getWidth() - 1, Math.max(0, Math.floor(u * tex.getWidth()))), (int) Math.min(tex.getHeight() - 1, Math.max(0, Math.floor(v * tex.getHeight()))));
                int al = argb >>> 24;
                if (al < 26) continue;
                int under = img.getRGB(x, y);
                double k = al >= 250 || (under >>> 24) == 0 ? 1 : al / 255.0;
                if (al >= 250) depth[i] = z;
                int r = mix((under >> 16) & 255, (argb >> 16) & 255, light, k);
                int g = mix((under >> 8) & 255, (argb >> 8) & 255, light, k);
                int bl = mix(under & 255, argb & 255, light, k);
                img.setRGB(x, y, Math.max(under >>> 24, al) << 24 | r << 16 | g << 8 | bl);
            }
        }
    }

    private static int mix(int under, int over, double light, double k) {
        return (int) Math.max(0, Math.min(255, under + (Math.min(255, over * light) - under) * k));
    }
}
