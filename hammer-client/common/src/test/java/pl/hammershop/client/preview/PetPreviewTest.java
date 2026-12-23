package pl.hammershop.client.preview;

import org.junit.jupiter.api.Test;
import pl.hammershop.client.core.Cosmetics;
import pl.hammershop.client.core.Pets;

import javax.imageio.ImageIO;
import java.awt.Color;
import java.awt.Font;
import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import java.io.File;
import java.util.ArrayList;
import java.util.List;
import java.util.function.Consumer;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * The pets out in a little world, without the game: a player walks, jumps, stands still and swims, and their pet
 * follows ({@link Pets}); each moment is drawn with a small software renderer from the same quads and matrices the game
 * draws ({@link Cosmetics#petMatrix}) into build/preview/70-pets-*.png. The checks are about how the pets move.
 */
public class PetPreviewTest {
    private static final int CELL = 300;

    /** Flat grass at y 0; a step of one block from x 6; water from x -12 to -4 (surface at 0.9, bottom at -2). */
    public static final Pets.Floor WORLD = (x, z, from, to, water) -> {
        water[0] = false;
        double top;
        if (x >= -12 && x < -4) {
            if (from > -2 && to <= 0.9) {
                water[0] = true;
                return 0.9;
            }
            top = -2;
        } else top = x >= 6 ? 1 : 0;
        // the column is solid up to `top`: looking down from inside it, the top of that block (a wall)
        if (from < top) return Math.min(Math.floor(from) + 1, top);
        return top >= to ? top : Double.NaN;
    };

    /** A player's position and body yaw for one tick. */
    public record Owner(double x, double y, double z, float yaw) {
    }

    private interface Script {
        Owner at(int tick);
    }

    public record Frame(String label, Pets.View view, Cosmetics.Item item, Owner owner, double camYaw) {
        public Frame(String label, Pets.View view, Cosmetics.Item item, Owner owner) {
            this(label, view, item, owner, -130);
        }
    }

    @Test
    void foxWalksJumpsSitsAndSwims() throws Exception {
        List<Frame> frames = new ArrayList<>();
        // walking east along the flat ground, then up the step at x 6
        Script walk = t -> new Owner(-2 + Math.min(t, 70) * 0.216, t * 0.216 - 2 >= 6 ? 1 : 0, 0, -90);
        run("fox", walk, 76, pet -> {
        }, (t, v, o) -> {
            if (t >= 24 && t <= 34 && t % 2 == 0) frames.add(new Frame("idzie " + (t - 24) / 2, v, Cosmetics.item("fox"), o));
        });
        // up the step: the jump
        int[] jumped = {0};
        run("fox", walk, 90, pet -> {
        }, (t, v, o) -> {
            if (v.air > 0.15f && jumped[0] < 3) {
                frames.add(new Frame("skok", v, Cosmetics.item("fox"), o, 140));
                jumped[0]++;
            }
        });
        assertTrue(jumped[0] > 0, "the fox jumps up the step");
        // standing still: after three seconds it sits
        float[] sat = {0};
        Script stand = t -> new Owner(0, 0, 0, -90);
        run("fox", stand, 120, pet -> {
        }, (t, v, o) -> {
            sat[0] = v.sit;
            if (t == 119) {
                frames.add(new Frame("siedzi", v, Cosmetics.item("fox"), o));
                frames.add(new Frame("siedzi z boku", v, Cosmetics.item("fox"), o, 160));
            }
        });
        assertEquals(1f, sat[0], 0.01f, "the fox sits down by a player who stands still");
        // into the water: it swims
        float[] swam = {0};
        Script swim = t -> new Owner(-3 - Math.min(t, 30) * 0.15, 0.4, 0, 90);
        run("fox", swim, 60, pet -> {
        }, (t, v, o) -> {
            swam[0] = Math.max(swam[0], v.swim);
            if (t == 50 || t == 54) frames.add(new Frame("pływa", v, Cosmetics.item("fox"), o));
        });
        assertTrue(swam[0] > 0.9f, "the fox swims in water");
        sheet("70-pets-fox", frames);
    }

    @Test
    void flyersFollowBesideTheHead() throws Exception {
        List<Frame> frames = new ArrayList<>();
        for (String id : new String[] {"babydragon", "bee", "ghost", "minihammer"}) {
            Script fly = t -> new Owner(Math.min(t, 50) * 0.28, 0, 0, -90);
            double[] minY = {9};
            run(id, fly, 90, pet -> {
            }, (t, v, o) -> {
                if (t > 20) minY[0] = Math.min(minY[0], v.y);
                if (t == 40) frames.add(new Frame(name(id) + " leci", v, Cosmetics.item(id), o));
                if (t == 89) frames.add(new Frame(name(id) + " czeka", v, Cosmetics.item(id), o));
            });
            assertTrue(minY[0] > 1.0, id + " flies by the head, not on the ground");
        }
        sheet("71-pets-flying", frames);
    }

    @Test
    void newWalkersWalkWaitAndSwim() throws Exception {
        List<Frame> frames = new ArrayList<>();
        for (String id : new String[] {"cat", "dog", "panda", "penguin", "axolotl", "slime", "turtle"}) {
            Cosmetics.Item item = Cosmetics.item(id);
            assertTrue(item != null && item.walks, id + " walks on the ground");
            Script walk = t -> new Owner(-2 + Math.min(t, 70) * 0.216, 0, 0, -90);
            double[] high = {0};
            run(id, walk, 40, pet -> {
            }, (t, v, o) -> {
                high[0] = Math.max(high[0], Math.abs(v.y));
                if (t == 28 || t == 31) frames.add(new Frame(id + " idzie", v, item, o));
            });
            assertTrue(high[0] < 0.05, id + " stays on flat ground: " + high[0]);
            float[] sat = {0};
            run(id, t -> new Owner(0, 0, 0, -90), 120, pet -> {
            }, (t, v, o) -> {
                sat[0] = v.sit;
                if (t == 119) frames.add(new Frame(id + " czeka", v, item, o));
            });
            assertEquals(1f, sat[0], 0.01f, id + " settles down by a player who stands still");
            float[] swam = {0};
            run(id, t -> new Owner(-3 - Math.min(t, 30) * 0.15, 0.4, 0, 90), 60, pet -> {
            }, (t, v, o) -> {
                swam[0] = Math.max(swam[0], v.swim);
                if (t == 52) frames.add(new Frame(id + " pływa", v, item, o));
            });
            assertTrue(swam[0] > 0.9f, id + " swims in water");
        }
        sheet("72-pets-new-walkers", frames);
    }

    @Test
    void newFlyersFollowBesideTheHead() throws Exception {
        List<Frame> frames = new ArrayList<>();
        for (String id : new String[] {"owl", "robot", "bat"}) {
            Cosmetics.Item item = Cosmetics.item(id);
            assertTrue(item != null && !item.walks, id + " flies");
            double[] minY = {9};
            run(id, t -> new Owner(Math.min(t, 50) * 0.28, 0, 0, -90), 90, pet -> {
            }, (t, v, o) -> {
                if (t > 20) minY[0] = Math.min(minY[0], v.y);
                if (t == 38 || t == 41) frames.add(new Frame(id + " leci", v, item, o));
                if (t == 80 || t == 89) frames.add(new Frame(id + " czeka", v, item, o));
            });
            assertTrue(minY[0] > 1.0, id + " flies by the head, not on the ground");
        }
        sheet("73-pets-new-flyers", frames);
    }

    @Test
    void foxFollowsAndComesBack() {
        Pets.clear();
        // walk 40 blocks away: the fox keeps up (or comes round) and stays on the ground
        for (int t = 0; t < 200; t++) {
            Pets.begin();
            double x = Math.min(t, 180) * 0.28;
            Pets.follow("me", "fox", x, x >= 6 ? 1 : 0, 0, -90, true, WORLD);
            Pets.end();
        }
        Pets.Pet pet = Pets.all().iterator().next();
        Pets.View v = pet.view(1, new Pets.View());
        assertFalse(pet.hidden());
        assertTrue(Math.abs(v.x - 50.4) < 2.5, "it caught up: " + v.x);
        assertEquals(1, v.y, 1e-6, "on the raised ground");
        // the player takes the pet off: it goes
        Pets.begin();
        Pets.end();
        assertTrue(Pets.all().isEmpty());
    }

    private static String name(String id) {
        return switch (id) {
            case "babydragon" -> "Smoczek";
            case "bee" -> "Pszczółka";
            case "ghost" -> "Duszek";
            default -> "Młotek";
        };
    }

    private interface Sink {
        void at(int tick, Pets.View view, Owner owner);
    }

    private static void run(String id, Script script, int ticks, Consumer<Pets.Pet> setup, Sink sink) {
        Pets.clear();
        for (int t = 0; t < ticks; t++) {
            Owner o = script.at(t);
            Pets.begin();
            Pets.follow("me", id, o.x, o.y, o.z, o.yaw, true, WORLD);
            Pets.end();
            Pets.Pet pet = Pets.all().iterator().next();
            if (t == 0) setup.accept(pet);
            sink.at(t, pet.view(1, new Pets.View()), o);
        }
    }

    // ───────────── a tiny renderer ─────────────

    private static void sheet(String name, List<Frame> frames) throws Exception {
        sheet(name, frames, 4, 330);
    }

    /** The frames in rows of `cols`; `scale`: pixels to a block (330: close up). A frame without an owner shows the pet alone. */
    public static void sheet(String name, List<Frame> frames, int cols, double scale) throws Exception {
        int rows = (frames.size() + cols - 1) / cols;
        BufferedImage img = new BufferedImage(cols * CELL, rows * CELL, BufferedImage.TYPE_INT_ARGB);
        for (int i = 0; i < frames.size(); i++) {
            BufferedImage cell = render(frames.get(i), scale);
            Graphics2D g = img.createGraphics();
            g.drawImage(cell, (i % cols) * CELL, (i / cols) * CELL, null);
            g.dispose();
        }
        File out = new File(System.getProperty("hammer.preview.dir", "build/preview"));
        out.mkdirs();
        ImageIO.write(img, "png", new File(out, name + ".png"));
    }

    private static BufferedImage render(Frame f, double scale) throws Exception {
        BufferedImage img = new BufferedImage(CELL, CELL, BufferedImage.TYPE_INT_ARGB);
        float[] depth = new float[CELL * CELL];
        java.util.Arrays.fill(depth, Float.MAX_VALUE);
        int sky = 0xFF2A1E16;
        for (int i = 0; i < CELL * CELL; i++) img.setRGB(i % CELL, i / CELL, sky);
        Pets.View v = f.view;
        // the camera looks at the pet from the right of its player (east and south), a little from above
        Cam cam = new Cam(v.x, v.y + (f.item.walks ? 0.25 : 0), v.z, Math.toRadians(f.camYaw), Math.toRadians(22), scale);
        // the ground (or the water) under the pet, and the step
        for (int gx = -4; gx < 4; gx++) {
            for (int gz = -4; gz < 4; gz++) {
                double x0 = Math.floor(v.x) + gx;
                double z0 = Math.floor(v.z) + gz;
                boolean[] w = new boolean[1];
                double top = WORLD.at(x0 + 0.5, z0 + 0.5, 3, -3, w);
                int c = w[0] ? 0xFF2F5FA8 : ((gx + gz) & 1) == 0 ? 0xFF4F8A3A : 0xFF477F34;
                quad(img, depth, cam, new double[][] {{x0, top, z0}, {x0 + 1, top, z0}, {x0 + 1, top, z0 + 1}, {x0, top, z0 + 1}}, c, null, null);
            }
        }
        // the player, as plain boxes: legs, body, head (for size)
        Owner o = f.owner;
        if (o != null) {
            box(img, depth, cam, o.x, o.y, o.z, o.yaw, -0.25, 0, -0.125, 0.5, 0.75, 0.25, 0xFF3B4A8C);
            box(img, depth, cam, o.x, o.y, o.z, o.yaw, -0.25, 0.75, -0.125, 0.5, 0.75, 0.25, 0xFF2E9AB0);
            box(img, depth, cam, o.x, o.y, o.z, o.yaw, -0.25, 1.5, -0.25, 0.5, 0.5, 0.5, 0xFFC99A76);
        }
        // the pet
        BufferedImage tex = ImageIO.read(PetPreviewTest.class.getResource("/assets/hammerclient/" + f.item.texture()));
        float[] m = new float[16];
        float[] scratch = new float[Cosmetics.MOVE];
        double yaw = Math.toRadians(180 - v.yaw);
        for (int i = 0; i < f.item.parts.size(); i++) {
            if (!Cosmetics.petMatrix(f.item, i, v, m, scratch)) continue;
            float[] q = f.item.parts.get(i).quads;
            for (int k = 0; k < q.length; k += 4 * Cosmetics.STRIDE) {
                double[][] pts = new double[4][];
                double[][] uv = new double[4][];
                for (int c = 0; c < 4; c++) {
                    int s = k + c * Cosmetics.STRIDE;
                    double px = m[0] * q[s] + m[4] * q[s + 1] + m[8] * q[s + 2] + m[12];
                    double py = m[1] * q[s] + m[5] * q[s + 1] + m[9] * q[s + 2] + m[13];
                    double pz = m[2] * q[s] + m[6] * q[s + 1] + m[10] * q[s + 2] + m[14];
                    // the pet's frame: y down, x mirrored (scale -1, -1, 1), turned by 180 - yaw, at the pet
                    px = -px;
                    py = -py;
                    double wx = Math.cos(yaw) * px + Math.sin(yaw) * pz;
                    double wz = -Math.sin(yaw) * px + Math.cos(yaw) * pz;
                    pts[c] = new double[] {v.x + wx, v.y + py, v.z + wz};
                    uv[c] = new double[] {q[s + 3], q[s + 4]};
                }
                quad(img, depth, cam, pts, 0, uv, tex);
            }
        }
        Graphics2D g = img.createGraphics();
        g.setRenderingHint(RenderingHints.KEY_TEXT_ANTIALIASING, RenderingHints.VALUE_TEXT_ANTIALIAS_ON);
        g.setFont(new Font(Font.SANS_SERIF, Font.BOLD, 18));
        g.setColor(new Color(255, 214, 160));
        g.drawString(f.label, 10, 24);
        g.dispose();
        return img;
    }

    private record Cam(double x, double y, double z, double yaw, double pitch, double scale) {
        double[] project(double[] p) {
            double dx = p[0] - x;
            double dy = p[1] - y;
            double dz = p[2] - z;
            double rx = Math.cos(yaw) * dx - Math.sin(yaw) * dz;
            double rz = Math.sin(yaw) * dx + Math.cos(yaw) * dz;
            // looking down by `pitch`: up on the screen leans away from the camera, higher points are nearer
            double ry = Math.cos(pitch) * dy + Math.sin(pitch) * rz;
            double depth = -Math.sin(pitch) * dy + Math.cos(pitch) * rz;
            return new double[] {CELL / 2.0 + rx * scale, CELL * 0.6 - ry * scale, depth};
        }
    }

    private static void box(BufferedImage img, float[] depth, Cam cam, double ox, double oy, double oz, float yawDeg, double x, double y, double z, double w, double h, double d, int color) {
        double yaw = Math.toRadians(-yawDeg);
        double[][] c = new double[8][];
        for (int i = 0; i < 8; i++) {
            double px = x + ((i >> 2) & 1) * w;
            double py = y + ((i >> 1) & 1) * h;
            double pz = z + (i & 1) * d;
            c[i] = new double[] {ox + Math.cos(yaw) * px + Math.sin(yaw) * pz, oy + py, oz - Math.sin(yaw) * px + Math.cos(yaw) * pz};
        }
        int[][] faces = {{0, 1, 3, 2}, {4, 6, 7, 5}, {0, 4, 5, 1}, {2, 3, 7, 6}, {0, 2, 6, 4}, {1, 5, 7, 3}};
        for (int[] f : faces) quad(img, depth, cam, new double[][] {c[f[0]], c[f[1]], c[f[2]], c[f[3]]}, color, null, null);
    }

    private static void quad(BufferedImage img, float[] depth, Cam cam, double[][] pts, int color, double[][] uv, BufferedImage tex) {
        double[] n = cross(sub(pts[1], pts[0]), sub(pts[2], pts[0]));
        double len = Math.sqrt(n[0] * n[0] + n[1] * n[1] + n[2] * n[2]);
        if (len < 1e-9) n = cross(sub(pts[2], pts[0]), sub(pts[3], pts[0]));
        len = Math.max(1e-9, Math.sqrt(n[0] * n[0] + n[1] * n[1] + n[2] * n[2]));
        double light = 0.62 + 0.38 * Math.abs((n[0] * -0.4 + n[1] * 0.8 + n[2] * -0.45) / len);
        double[][] s = new double[4][];
        for (int i = 0; i < 4; i++) s[i] = cam.project(pts[i]);
        tri(img, depth, s[0], s[1], s[2], uv == null ? null : new double[][] {uv[0], uv[1], uv[2]}, tex, color, light);
        tri(img, depth, s[0], s[2], s[3], uv == null ? null : new double[][] {uv[0], uv[2], uv[3]}, tex, color, light);
    }

    private static void tri(BufferedImage img, float[] depth, double[] a, double[] b, double[] c, double[][] uv, BufferedImage tex, int color, double light) {
        int x0 = (int) Math.max(0, Math.floor(Math.min(a[0], Math.min(b[0], c[0]))));
        int x1 = (int) Math.min(CELL - 1, Math.ceil(Math.max(a[0], Math.max(b[0], c[0]))));
        int y0 = (int) Math.max(0, Math.floor(Math.min(a[1], Math.min(b[1], c[1]))));
        int y1 = (int) Math.min(CELL - 1, Math.ceil(Math.max(a[1], Math.max(b[1], c[1]))));
        double area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
        if (Math.abs(area) < 1e-9) return;
        for (int y = y0; y <= y1; y++) {
            for (int x = x0; x <= x1; x++) {
                double px = x + 0.5;
                double py = y + 0.5;
                double w0 = ((b[0] - px) * (c[1] - py) - (b[1] - py) * (c[0] - px)) / area;
                double w1 = ((c[0] - px) * (a[1] - py) - (c[1] - py) * (a[0] - px)) / area;
                double w2 = 1 - w0 - w1;
                if (w0 < 0 || w1 < 0 || w2 < 0) continue;
                float z = (float) (w0 * a[2] + w1 * b[2] + w2 * c[2]);
                int i = y * CELL + x;
                if (z >= depth[i]) continue;
                int argb = color;
                if (uv != null) {
                    double u = w0 * uv[0][0] + w1 * uv[1][0] + w2 * uv[2][0];
                    double v = w0 * uv[0][1] + w1 * uv[1][1] + w2 * uv[2][1];
                    int tx = (int) Math.min(tex.getWidth() - 1, Math.max(0, Math.floor(u * tex.getWidth())));
                    int ty = (int) Math.min(tex.getHeight() - 1, Math.max(0, Math.floor(v * tex.getHeight())));
                    argb = tex.getRGB(tx, ty);
                    if ((argb >>> 24) < 26) continue;
                }
                depth[i] = z;
                int r = (int) Math.min(255, ((argb >> 16) & 0xFF) * light);
                int g = (int) Math.min(255, ((argb >> 8) & 0xFF) * light);
                int bl = (int) Math.min(255, (argb & 0xFF) * light);
                img.setRGB(x, y, 0xFF000000 | (r << 16) | (g << 8) | bl);
            }
        }
    }

    private static double[] sub(double[] a, double[] b) {
        return new double[] {a[0] - b[0], a[1] - b[1], a[2] - b[2]};
    }

    private static double[] cross(double[] a, double[] b) {
        return new double[] {a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]};
    }
}
