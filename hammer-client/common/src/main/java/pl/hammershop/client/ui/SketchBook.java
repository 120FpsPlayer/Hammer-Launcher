package pl.hammershop.client.ui;

import pl.hammershop.client.api.Gfx;
import pl.hammershop.client.api.KeptMesh;

import java.util.ArrayList;
import java.util.List;

/**
 * Many sketches as few draws. What has the same texture goes into one {@link KeptMesh} – as long as nothing that lies over the
 * one thing and under the other is drawn between them. Put together only when a sketch is another one; drawing it costs a
 * handful of calls, however much stands on the screen.
 */
public final class SketchBook {
    /** Something drawn in one go: a mesh, or items / words of the game's own, one after another. */
    private static final class Step {
        final List<Sketch> of = new ArrayList<>();
        final List<Sketch.Op> ops = new ArrayList<>();
        KeptMesh mesh;
    }

    private static final int LAYERS = 4;
    private final List<List<Step>> groups = new ArrayList<>();
    private final List<Step> steps = new ArrayList<>();
    private final List<Step> spare = new ArrayList<>();
    private final List<KeptMesh> meshes = new ArrayList<>();

    /** The sketches from the lowest to the highest – each lies over those before it where they meet. */
    public void compose(List<Sketch> sketches) {
        for (List<Step> g : groups) g.clear();
        for (Step s : steps) {
            s.of.clear();
            s.ops.clear();
            s.mesh = null;
            spare.add(s);
        }
        steps.clear();
        int n = sketches.size();
        int[] base = new int[n];
        float[][] rects = new float[n][];
        for (int i = 0; i < n; i++) {
            rects[i] = rect(sketches.get(i));
            for (int j = 0; j < i; j++) {
                // (two modules the player laid on each other: the later one is drawn after all of the other)
                if (rects[i] != null && rects[j] != null && rects[i][0] < rects[j][2] && rects[j][0] < rects[i][2] && rects[i][1] < rects[j][3] && rects[j][1] < rects[i][3]) {
                    base[i] = Math.max(base[i], base[j] + sketches.get(j).epochs);
                }
            }
            for (int k = 0; k < sketches.get(i).count; k++) put(sketches.get(i), sketches.get(i).ops[k], base[i]);
        }
        for (List<Step> g : groups) steps.addAll(g);
        int used = 0;
        for (Step s : steps) {
            if (s.ops.get(0).kind != Sketch.MESH) continue;
            if (used == meshes.size()) meshes.add(new KeptMesh());
            fill(s, meshes.get(used++));
        }
        for (int i = used; i < meshes.size(); i++) meshes.get(i).corners = 0;
    }

    /** Where a sketch stands on the screen, its shadows left out; null = nowhere. */
    private static float[] rect(Sketch s) {
        float[] r = null;
        for (int i = 0; i < s.count; i++) {
            Sketch.Op o = s.ops[i];
            if (o.layer == Sketch.SHADOW) continue;
            if (r == null) r = new float[] {o.left, o.top, o.right, o.bottom};
            else {
                r[0] = Math.min(r[0], o.left);
                r[1] = Math.min(r[1], o.top);
                r[2] = Math.max(r[2], o.right);
                r[3] = Math.max(r[3], o.bottom);
            }
        }
        return r;
    }

    /** Into the draw of its picture, or a new one right after the last draw it lies on. */
    private void put(Sketch of, Sketch.Op op, int base) {
        int at = (base + op.epoch) * LAYERS + op.layer;
        while (groups.size() <= at) groups.add(new ArrayList<>());
        List<Step> group = groups.get(at);
        int after = 0;
        for (int i = group.size() - 1; i >= 0; i--) {
            Step s = group.get(i);
            Sketch.Op first = s.ops.get(0);
            if (op.kind == Sketch.MESH ? op.joins(first) : op.kind == first.kind) {
                s.of.add(of);
                s.ops.add(op);
                return;
            }
            if (op.layer == Sketch.SHADOW) continue; // (soft dark on soft dark: whichever comes first)
            boolean meets = false;
            for (int k = 0; k < s.ops.size() && !meets; k++) meets = s.ops.get(k).meets(op);
            if (meets) { // it lies on something of this draw: it must come after it
                after = i + 1;
                break;
            }
        }
        Step s = spare.isEmpty() ? new Step() : spare.remove(spare.size() - 1);
        s.of.add(of);
        s.ops.add(op);
        group.add(after, s);
    }

    private static void fill(Step s, KeptMesh m) {
        s.mesh = m;
        int corners = 0;
        for (Sketch.Op o : s.ops) corners += o.corners;
        Sketch.Op first = s.ops.get(0);
        if (m.corners == corners && m.tinted == first.tinted && m.tint == first.tint && java.util.Objects.equals(m.texture, first.texture) && java.util.Arrays.equals(m.clip, first.clip) && holds(s, m)) return;
        m.room(corners);
        m.texture = first.texture;
        m.tinted = first.tinted;
        m.tint = first.tint;
        m.clip = first.clip;
        m.left = m.top = Float.MAX_VALUE;
        m.right = m.bottom = -Float.MAX_VALUE;
        int at = 0;
        for (int i = 0; i < s.ops.size(); i++) {
            Sketch.Op o = s.ops.get(i);
            Sketch from = s.of.get(i);
            System.arraycopy(from.xy, o.from * 2, m.xy, at * 2, o.corners * 2);
            if (m.texture != null) System.arraycopy(from.uv, o.from * 2, m.uv, at * 2, o.corners * 2);
            System.arraycopy(from.argb, o.from, m.argb, at, o.corners);
            at += o.corners;
            m.left = Math.min(m.left, o.left);
            m.top = Math.min(m.top, o.top);
            m.right = Math.max(m.right, o.right);
            m.bottom = Math.max(m.bottom, o.bottom);
        }
        m.corners = corners;
        m.version++;
    }

    /** The mesh has these very corners already: most of the HUD stands still while a number in it changes. */
    private static boolean holds(Step s, KeptMesh m) {
        int at = 0;
        for (int i = 0; i < s.ops.size(); i++) {
            Sketch.Op o = s.ops.get(i);
            Sketch from = s.of.get(i);
            int a = o.from, b = o.from + o.corners;
            if (!java.util.Arrays.equals(from.argb, a, b, m.argb, at, at + o.corners)) return false;
            if (!java.util.Arrays.equals(from.xy, a * 2, b * 2, m.xy, at * 2, (at + o.corners) * 2)) return false;
            if (m.texture != null && !java.util.Arrays.equals(from.uv, a * 2, b * 2, m.uv, at * 2, (at + o.corners) * 2)) return false;
            at += o.corners;
        }
        return true;
    }

    /** Draws it all. */
    public void draw(Gfx g) {
        for (Step s : steps) {
            if (s.mesh != null) {
                if (s.mesh.corners > 0) g.kept(s.mesh);
                continue;
            }
            for (Sketch.Op o : s.ops) {
                if (o.clip != null) g.clip(o.clip[0], o.clip[1], o.clip[2], o.clip[3]);
                g.push();
                g.translate(o.e, o.f);
                if (o.b != 0 || o.c != 0) g.rotate((float) Math.atan2(o.b, o.a));
                g.scale((float) Math.hypot(o.a, o.b), (float) Math.hypot(o.c, o.d));
                if (o.kind == Sketch.ITEM) g.item(o.what, o.x, o.y);
                else g.mcText((String) o.what, o.x, o.y, o.argb, o.shadow);
                g.pop();
                if (o.clip != null) g.unclip();
            }
        }
    }

    /** How many draws it is, and how many corners (tests, measuring). */
    public int draws() {
        return steps.size();
    }

    /** The versions of the meshes, one after another (tests). */
    int[] versions() {
        int[] out = new int[meshes.size()];
        for (int i = 0; i < out.length; i++) out[i] = meshes.get(i).version;
        return out;
    }

    /** Every draw in words: layer, kind, picture, how many pieces and corners. */
    public String toString() {
        StringBuilder out = new StringBuilder();
        for (int i = 0; i < groups.size(); i++) {
            for (Step s : groups.get(i)) {
                Sketch.Op o = s.ops.get(0);
                int n = 0;
                for (Sketch.Op k : s.ops) n += k.corners;
                out.append(i / LAYERS).append('.').append(i % LAYERS).append(' ').append(o.kind == Sketch.MESH ? o.texture == null ? "plain" : o.texture : o.kind == Sketch.ITEM ? "items" : "words")
                        .append(o.tinted ? " tinted" : "").append(o.clip != null ? " clipped" : "").append(" ×").append(s.ops.size()).append(", ").append(n).append(" corners\n");
            }
        }
        return out.toString();
    }

    public int corners() {
        int n = 0;
        for (KeptMesh m : meshes) n += m.corners;
        return n;
    }
}
