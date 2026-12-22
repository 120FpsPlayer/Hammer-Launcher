package pl.hammershop.client.module;

import java.util.ArrayList;
import java.util.List;

/**
 * The HUD editor's snapping: a dragged element catches the screen's edges and centre, the edges and centres of the
 * other elements, a place right next to them and, when it is on, the grid. Pure numbers (GUI pixels), so it can be
 * tested without a game.
 */
public final class HudSnap {
    /** How near (GUI pixels) an edge must come to catch. */
    public static final float REACH = 5f;
    /** The gap left between two elements placed side by side (the automatic stacks use the same). */
    public static final float GAP = 2f;

    /** What a guide line marks: a screen edge, the screen's centre or another element. */
    public enum Kind {
        EDGE, CENTER, ELEMENT
    }

    /** A line to draw while dragging: vertical at x = at (from … to on y), or horizontal at y = at (from … to on x). */
    public record Guide(boolean vertical, float at, float from, float to, Kind kind) {
    }

    /** Where the element ends up and the lines that say why. */
    public record Result(float x, float y, List<Guide> guides, boolean snappedX, boolean snappedY) {
    }

    private record Catch(float target, float line, Kind kind, float[] other) {
    }

    private HudSnap() {
    }

    /**
     * @param x      wanted left edge of the dragged element, y its top (GUI pixels)
     * @param others the other elements on the screen, each {x, y, w, h}
     * @param reach  how near an edge must come to catch ({@link #REACH}); 0 = no snapping to edges and elements
     * @param grid   the grid's step in GUI pixels; 0 = no grid
     */
    public static Result snap(float x, float y, float w, float h, float sw, float sh, List<float[]> others, float reach, float grid) {
        List<Catch> xs = new ArrayList<>();
        List<Catch> ys = new ArrayList<>();
        if (reach > 0) {
            // the screen: centre first (at the same distance it wins), then the edges with and without the stacks' margin
            xs.add(new Catch((sw - w) / 2f, sw / 2f, Kind.CENTER, null));
            xs.add(new Catch(0, 0, Kind.EDGE, null));
            xs.add(new Catch(GAP, GAP, Kind.EDGE, null));
            xs.add(new Catch(sw - w, sw, Kind.EDGE, null));
            xs.add(new Catch(sw - w - GAP, sw - GAP, Kind.EDGE, null));
            ys.add(new Catch((sh - h) / 2f, sh / 2f, Kind.CENTER, null));
            ys.add(new Catch(0, 0, Kind.EDGE, null));
            ys.add(new Catch(GAP, GAP, Kind.EDGE, null));
            ys.add(new Catch(sh - h, sh, Kind.EDGE, null));
            ys.add(new Catch(sh - h - GAP, sh - GAP, Kind.EDGE, null));
            for (float[] o : others) {
                xs.add(new Catch(o[0], o[0], Kind.ELEMENT, o));                               // left edges in a line
                xs.add(new Catch(o[0] + o[2] - w, o[0] + o[2], Kind.ELEMENT, o));             // right edges in a line
                xs.add(new Catch(o[0] + (o[2] - w) / 2f, o[0] + o[2] / 2f, Kind.ELEMENT, o)); // centres in a line
                xs.add(new Catch(o[0] + o[2] + GAP, o[0] + o[2] + GAP / 2f, Kind.ELEMENT, o)); // right next to it
                xs.add(new Catch(o[0] - w - GAP, o[0] - GAP / 2f, Kind.ELEMENT, o));
                ys.add(new Catch(o[1], o[1], Kind.ELEMENT, o));
                ys.add(new Catch(o[1] + o[3] - h, o[1] + o[3], Kind.ELEMENT, o));
                ys.add(new Catch(o[1] + (o[3] - h) / 2f, o[1] + o[3] / 2f, Kind.ELEMENT, o));
                ys.add(new Catch(o[1] + o[3] + GAP, o[1] + o[3] + GAP / 2f, Kind.ELEMENT, o));
                ys.add(new Catch(o[1] - h - GAP, o[1] - GAP / 2f, Kind.ELEMENT, o));
            }
        }
        Catch bx = nearest(xs, x, reach);
        Catch by = nearest(ys, y, reach);
        float nx = bx != null ? bx.target : grid > 0 ? Math.round(x / grid) * grid : x;
        float ny = by != null ? by.target : grid > 0 ? Math.round(y / grid) * grid : y;
        nx = Math.max(0, Math.min(Math.max(0, sw - w), nx));
        ny = Math.max(0, Math.min(Math.max(0, sh - h), ny));
        List<Guide> guides = new ArrayList<>();
        // every line the element now sits on is shown (two elements in one line give two guides)
        if (bx != null) for (Catch c : xs) if (Math.abs(c.target - nx) < 0.01f) add(guides, guide(true, c, ny, h, sh));
        if (by != null) for (Catch c : ys) if (Math.abs(c.target - ny) < 0.01f) add(guides, guide(false, c, nx, w, sw));
        return new Result(nx, ny, guides, bx != null, by != null);
    }

    private static Catch nearest(List<Catch> list, float value, float reach) {
        Catch best = null;
        float bestDistance = reach;
        for (Catch c : list) {
            float distance = Math.abs(value - c.target);
            if (distance < bestDistance) {
                bestDistance = distance;
                best = c;
            }
        }
        return best;
    }

    /** A screen line runs across the whole screen; a line shared with an element runs from one to the other. */
    private static Guide guide(boolean vertical, Catch c, float start, float size, float screen) {
        if (c.other == null) return new Guide(vertical, c.line, 0, screen, c.kind);
        float oStart = vertical ? c.other[1] : c.other[0];
        float oSize = vertical ? c.other[3] : c.other[2];
        return new Guide(vertical, c.line, Math.min(start, oStart), Math.max(start + size, oStart + oSize), c.kind);
    }

    private static void add(List<Guide> guides, Guide g) {
        for (int i = 0; i < guides.size(); i++) {
            Guide o = guides.get(i);
            if (o.vertical != g.vertical || Math.abs(o.at - g.at) > 0.01f) continue;
            // the same line twice: keep one that covers both
            guides.set(i, new Guide(g.vertical, o.at, Math.min(o.from, g.from), Math.max(o.to, g.to), o.kind == Kind.ELEMENT ? g.kind : o.kind));
            return;
        }
        guides.add(g);
    }

    /** A resize that keeps the corner opposite the grabbed one where it is: the new top-left for the new size. */
    public static float[] keepCorner(int handle, float pivotX, float pivotY, float w, float h) {
        // handles: 0 top-left, 1 top-right, 2 bottom-left, 3 bottom-right – the pivot is the opposite corner
        float x = handle == 0 || handle == 2 ? pivotX - w : pivotX;
        float y = handle == 0 || handle == 1 ? pivotY - h : pivotY;
        return new float[] {x, y};
    }
}
