package pl.hammershop.client.screens;

import pl.hammershop.client.core.Emotes;
import pl.hammershop.client.ui.Draw;

import java.util.ArrayList;
import java.util.List;

/**
 * A little 3D player figure in an emote's pose, for the emote wheel: the six boxes of the player model (head, body,
 * arms, legs) turned exactly like {@code FabricPlatform.applyEmote} turns the real model, seen a little from the right
 * and from above, lit from the upper left, each face filled row by row on whole screen pixels – sharp at any size and
 * no texture needed. Two eyes on the face and a small gold badge on the chest; the faces furthest away are drawn first.
 */
final class EmoteFigure {
    /** Each part: the box (x, y, z, width, height, depth) in model pixels around its pivot. */
    private static final float[][] BOX = {
        {-4, -8, -4, 8, 8, 8},
        {-4, 0, -2, 8, 12, 4},
        {-3, -2, -2, 4, 12, 4},
        {-1, -2, -2, 4, 12, 4},
        {-2, 0, -2, 4, 12, 4},
        {-2, 0, -2, 4, 12, 4}};
    private static final float[][] PIVOT = {{0, 0, 0}, {0, 0, 0}, {-5, 2, 0}, {5, 2, 0}, {-1.9f, 12, 0}, {1.9f, 12, 0}};
    private static final int[] AT = {Emotes.HEAD, Emotes.BODY, Emotes.RIGHT_ARM, Emotes.LEFT_ARM, Emotes.RIGHT_LEG, Emotes.LEFT_LEG};
    private static final int HEAD = 0;
    private static final int BODY = 1;
    /** The faces of a box: the corner bits (x, y, z) of its four corners and its outward normal. */
    private static final int[][] FACES = {
        {0b000, 0b010, 0b011, 0b001, -1, 0, 0},
        {0b100, 0b101, 0b111, 0b110, 1, 0, 0},
        {0b000, 0b001, 0b101, 0b100, 0, -1, 0},
        {0b010, 0b110, 0b111, 0b011, 0, 1, 0},
        {0b000, 0b100, 0b110, 0b010, 0, 0, -1},
        {0b001, 0b011, 0b111, 0b101, 0, 0, 1}};
    private static final float PITCH = 0.2f;
    /** Light from the upper left, a little from the front (view space, pointing at the light). */
    private static final float LX = -0.42f;
    private static final float LY = -0.78f;
    private static final float LZ = -0.46f;

    private EmoteFigure() {
    }

    /** Colours of the figure: skin (head, arms), shirt, trousers, eyes and the chest badge. */
    record Look(int skin, int shirt, int pants, int eyes, int badge) {
    }

    private record Face(float depth, float[] xs, float[] ys, int color, float[][] decals, int decalColor) {
    }

    /**
     * Draws the figure: the middle of its height at (x, y), `height` units from the top of the head to the feet, turned
     * by `yaw` radians (negative: its right side towards us). `alpha` fades all of it.
     */
    static void draw(Draw d, float[] pose, float x, float y, float height, float yaw, Look look, float alpha) {
        if (alpha <= 0.004f) return;
        float[][] rot = new float[6][3];
        float[][] piv = new float[6][];
        float w = Math.max(0, Math.min(1, pose[Emotes.WEIGHT]));
        for (int i = 0; i < 6; i++) {
            piv[i] = PIVOT[i].clone();
            for (int k = 0; k < 3; k++) {
                float v = pose[AT[i] + k];
                rot[i][k] = Float.isNaN(v) ? 0 : v * w;
            }
        }
        // hanging arms stand off the body a little, as in the game
        if (Float.isNaN(pose[Emotes.RIGHT_ARM + 2])) rot[2][2] = 0.07f;
        if (Float.isNaN(pose[Emotes.LEFT_ARM + 2])) rot[3][2] = -0.07f;
        float b = rot[BODY][1];
        if (b != 0) {
            // the shoulders go round with the body
            piv[2][0] = (float) -Math.cos(b) * 5;
            piv[2][2] = (float) Math.sin(b) * 5;
            piv[3][0] = (float) Math.cos(b) * 5;
            piv[3][2] = (float) -Math.sin(b) * 5;
            rot[2][1] += b;
            rot[3][1] += b;
        }
        float bend = pose[Emotes.BEND] * w;
        if (bend != 0) {
            float c = (float) Math.cos(bend);
            float s = (float) Math.sin(bend);
            for (int i : new int[] {HEAD, BODY}) {
                rot[i][0] += bend;
                piv[i][1] += 12 - 12 * c;
                piv[i][2] -= 12 * s;
            }
            for (int i : new int[] {2, 3}) {
                rot[i][0] += bend;
                piv[i][1] += 10 - 10 * c;
                piv[i][2] -= 10 * s;
            }
        }

        float[] view = mul(rotX(PITCH), rotY(yaw));
        float u = height / 32f * d.unit(); // real pixels per model pixel (worked out before the pixel space is pushed)
        float[] o = d.pushRealPixels(x, y);
        try {
            List<Face> faces = new ArrayList<>(24);
            for (int i = 0; i < 6; i++) {
                float[] m = mul(view, mul(rotZ(rot[i][2]), mul(rotY(rot[i][1]), rotX(rot[i][0]))));
                float[] t = apply(view, piv[i][0], piv[i][1], piv[i][2]);
                float[] bx = BOX[i];
                float[] cx = new float[8];
                float[] cy = new float[8];
                float[] cz = new float[8];
                for (int c = 0; c < 8; c++) {
                    float[] p = apply(m, bx[0] + ((c >> 2) & 1) * bx[3], bx[1] + ((c >> 1) & 1) * bx[4], bx[2] + (c & 1) * bx[5]);
                    cx[c] = o[0] + (p[0] + t[0]) * u;
                    cy[c] = o[1] + (p[1] + t[1] - 8) * u;
                    cz[c] = p[2] + t[2];
                }
                for (int[] f : FACES) {
                    float[] n = apply(m, f[4], f[5], f[6]);
                    if (n[2] >= -0.02f) continue; // facing away
                    float light = 0.6f + 0.4f * Math.max(0, n[0] * LX + n[1] * LY + n[2] * LZ) / len(LX, LY, LZ);
                    int base = i == HEAD || i == 2 || i == 3 ? look.skin : i == BODY ? look.shirt : look.pants;
                    float[] xs = {cx[f[0]], cx[f[1]], cx[f[2]], cx[f[3]]};
                    float[] ys = {cy[f[0]], cy[f[1]], cy[f[2]], cy[f[3]]};
                    float depth = (cz[f[0]] + cz[f[1]] + cz[f[2]] + cz[f[3]]) / 4;
                    float[][] decals = null;
                    int decalColor = 0;
                    if (f[6] == -1 && i == HEAD) {
                        // the eyes: two dark marks on the face, 2 × 1 pixels, four pixels down
                        decals = new float[][] {quad(m, t, o, u, -3, -4, -1, -3, -4.02f), quad(m, t, o, u, 1, -4, 3, -3, -4.02f)};
                        decalColor = look.eyes;
                    } else if (f[6] == -1 && i == BODY) {
                        decals = new float[][] {quad(m, t, o, u, -1, 2.5f, 1, 4.5f, -2.02f)};
                        decalColor = look.badge;
                    }
                    faces.add(new Face(depth, xs, ys, shade(base, light), decals, decalColor));
                }
            }
            faces.sort((a, c) -> Float.compare(c.depth, a.depth));
            for (Face f : faces) {
                fill(d, f.xs, f.ys, Draw.alpha(f.color, alpha * ((f.color >>> 24) / 255f)));
                if (f.decals != null) {
                    for (float[] q : f.decals) fill(d, new float[] {q[0], q[2], q[4], q[6]}, new float[] {q[1], q[3], q[5], q[7]}, Draw.alpha(f.decalColor, alpha));
                }
            }
        } finally {
            d.pop();
        }
    }

    /** A flat rectangle (x0, y0) – (x1, y1) at depth z of a part, as four screen points x, y, x, y, … */
    private static float[] quad(float[] m, float[] t, float[] o, float u, float x0, float y0, float x1, float y1, float z) {
        float[] out = new float[8];
        float[][] pts = {{x0, y0}, {x1, y0}, {x1, y1}, {x0, y1}};
        for (int k = 0; k < 4; k++) {
            float[] p = apply(m, pts[k][0], pts[k][1], z);
            out[k * 2] = o[0] + (p[0] + t[0]) * u;
            out[k * 2 + 1] = o[1] + (p[1] + t[1] - 8) * u;
        }
        return out;
    }

    /** Fills a convex polygon row by row (rows of the same width are merged into one rectangle). */
    private static void fill(Draw d, float[] xs, float[] ys, int color) {
        if ((color >>> 24) == 0) return;
        float top = Float.MAX_VALUE;
        float bottom = -Float.MAX_VALUE;
        for (float v : ys) {
            top = Math.min(top, v);
            bottom = Math.max(bottom, v);
        }
        int first = (int) Math.ceil(top - 0.5f);
        int last = (int) Math.floor(bottom - 0.5f);
        int runStart = first;
        int runA = 0;
        int runB = 0;
        boolean run = false;
        for (int row = first; row <= last + 1; row++) {
            int a = 0;
            int b = 0;
            boolean any = false;
            if (row <= last) {
                float yc = row + 0.5f;
                float lo = Float.MAX_VALUE;
                float hi = -Float.MAX_VALUE;
                for (int i = 0; i < xs.length; i++) {
                    int j = (i + 1) % xs.length;
                    float y0 = ys[i];
                    float y1 = ys[j];
                    if ((y0 <= yc && yc < y1) || (y1 <= yc && yc < y0)) {
                        float xi = xs[i] + (yc - y0) * (xs[j] - xs[i]) / (y1 - y0);
                        lo = Math.min(lo, xi);
                        hi = Math.max(hi, xi);
                    }
                }
                if (hi > lo) {
                    a = Math.round(lo);
                    b = Math.round(hi);
                    any = b > a;
                }
            }
            if (run && (!any || a != runA || b != runB)) {
                d.fill(runA, runStart, runB - runA, row - runStart, color);
                run = false;
            }
            if (any && !run) {
                run = true;
                runStart = row;
                runA = a;
                runB = b;
            }
        }
    }

    private static int shade(int argb, float k) {
        int r = Math.min(255, Math.round(((argb >> 16) & 0xFF) * k));
        int g = Math.min(255, Math.round(((argb >> 8) & 0xFF) * k));
        int b = Math.min(255, Math.round((argb & 0xFF) * k));
        return (argb & 0xFF000000) | (r << 16) | (g << 8) | b;
    }

    private static float len(float x, float y, float z) {
        return (float) Math.sqrt(x * x + y * y + z * z);
    }

    // 3 × 3 matrices, row by row

    private static float[] rotX(float a) {
        float c = (float) Math.cos(a);
        float s = (float) Math.sin(a);
        return new float[] {1, 0, 0, 0, c, -s, 0, s, c};
    }

    private static float[] rotY(float a) {
        float c = (float) Math.cos(a);
        float s = (float) Math.sin(a);
        return new float[] {c, 0, s, 0, 1, 0, -s, 0, c};
    }

    private static float[] rotZ(float a) {
        float c = (float) Math.cos(a);
        float s = (float) Math.sin(a);
        return new float[] {c, -s, 0, s, c, 0, 0, 0, 1};
    }

    private static float[] mul(float[] a, float[] b) {
        float[] r = new float[9];
        for (int i = 0; i < 3; i++) {
            for (int j = 0; j < 3; j++) r[i * 3 + j] = a[i * 3] * b[j] + a[i * 3 + 1] * b[3 + j] + a[i * 3 + 2] * b[6 + j];
        }
        return r;
    }

    private static float[] apply(float[] m, float x, float y, float z) {
        return new float[] {m[0] * x + m[1] * y + m[2] * z, m[3] * x + m[4] * y + m[5] * z, m[6] * x + m[7] * y + m[8] * z};
    }
}
