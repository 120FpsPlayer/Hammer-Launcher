package pl.hammershop.client.module;

import java.util.ArrayList;
import java.util.List;

/**
 * „Uporządkuj” of the HUD editor: elements that lie on each other are moved apart, each only as far as it must – beside,
 * above or below the ones that stay, on the screen. Pure numbers (GUI pixels), so it can be tested without a game.
 */
public final class HudTidy {
    /** Two elements overlap when they share more than this many pixels both ways (a touching edge is no mistake). */
    static final float TOUCH = 1.5f;

    private HudTidy() {
    }

    public static boolean overlap(float[] a, float[] b) {
        return Math.min(a[0] + a[2], b[0] + b[2]) - Math.max(a[0], b[0]) > TOUCH && Math.min(a[1] + a[3], b[1] + b[3]) - Math.max(a[1], b[1]) > TOUCH;
    }

    /** Which of these ({x, y, w, h}) lie on another one, where at least one of the two was placed by hand. */
    public static boolean[] crossing(List<float[]> all, List<Boolean> placed) {
        boolean[] out = new boolean[all.size()];
        for (int i = 0; i < out.length; i++) {
            for (int j = i + 1; j < out.length; j++) {
                if ((placed.get(i) || placed.get(j)) && overlap(all.get(i), all.get(j))) out[i] = out[j] = true;
            }
        }
        return out;
    }

    /**
     * The new top-left corners ({x, y}) for the elements that have to move, null for every one that stays. all: {x, y, w, h};
     * placed: put there by hand (only those are moved – the stacks look after themselves); the big ones stay, the small ones go
     * round them.
     */
    public static List<float[]> apart(List<float[]> all, List<Boolean> placed, float sw, float sh, float gap) {
        List<float[]> out = new ArrayList<>();
        List<Integer> order = new ArrayList<>();
        for (int i = 0; i < all.size(); i++) {
            out.add(null);
            order.add(i);
        }
        order.sort((a, b) -> {
            if (!placed.get(a).equals(placed.get(b))) return placed.get(a) ? 1 : -1;
            return Float.compare(all.get(b)[2] * all.get(b)[3], all.get(a)[2] * all.get(a)[3]);
        });
        List<float[]> kept = new ArrayList<>();
        for (int i : order) {
            float[] r = all.get(i);
            float[] at = placed.get(i) && hits(r[0], r[1], r[2], r[3], kept) ? free(r, kept, sw, sh, gap) : null;
            if (at != null) out.set(i, at);
            kept.add(at == null ? r : new float[] {at[0], at[1], r[2], r[3]});
        }
        return out;
    }

    private static boolean hits(float x, float y, float w, float h, List<float[]> kept) {
        float[] me = {x, y, w, h};
        for (float[] k : kept) if (overlap(me, k)) return true;
        return false;
    }

    /** The nearest free place: in a line with, or right beside, one of the elements that stay. Null: the screen is full. */
    private static float[] free(float[] r, List<float[]> kept, float sw, float sh, float gap) {
        List<Float> xs = new ArrayList<>(List.of(r[0], gap, sw - r[2] - gap)), ys = new ArrayList<>(List.of(r[1], gap, sh - r[3] - gap));
        for (float[] k : kept) {
            xs.addAll(List.of(k[0], k[0] + k[2] - r[2], k[0] - r[2] - gap, k[0] + k[2] + gap));
            ys.addAll(List.of(k[1], k[1] + k[3] - r[3], k[1] - r[3] - gap, k[1] + k[3] + gap));
        }
        float[] best = null;
        float near = Float.MAX_VALUE;
        for (float x : xs) {
            if (x < 0 || x + r[2] > sw) continue;
            for (float y : ys) {
                if (y < 0 || y + r[3] > sh) continue;
                float d = (x - r[0]) * (x - r[0]) + (y - r[1]) * (y - r[1]);
                if (d >= near || hits(x, y, r[2], r[3], kept)) continue;
                near = d;
                best = new float[] {x, y};
            }
        }
        return best;
    }
}
