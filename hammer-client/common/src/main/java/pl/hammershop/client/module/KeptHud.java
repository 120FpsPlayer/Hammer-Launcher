package pl.hammershop.client.module;

import pl.hammershop.client.Hammer;
import pl.hammershop.client.api.Game;
import pl.hammershop.client.api.Gfx;
import pl.hammershop.client.api.Platform;
import pl.hammershop.client.ui.Draw;
import pl.hammershop.client.ui.Sketch;
import pl.hammershop.client.ui.SketchBook;

import java.util.ArrayList;
import java.util.List;

/**
 * The HUD kept from frame to frame. Drawn anew with every frame it took up to two fifths of the processor's time at a few
 * hundred FPS – for a picture that is nearly always the one of the frame before. So every module is looked at again only now
 * and then, and the finished picture is drawn in a handful of calls.
 *
 * How often a module is looked at follows from what it does: while it changes (a key fades out, a bar moves) about seventy
 * times a second; once it stands still the pauses grow to {@link #CALM}; a pressed key wakes all of them at once; and what turns
 * with the view (compass, minimap – {@link HudModule#lively}) is looked at as often as the screen shows a picture. What follows the world itself – waypoints, pings,
 * the crosshair – is not kept at all ({@link Hammer#renderHud}).
 */
public final class KeptHud {
    /** Between two looks, in nanoseconds: at something that turns with the view, at something that changes, at something that stands still. */
    private static final long LIVELY = 7_000_000, BUSY = 14_000_000, CALM = 50_000_000;

    /** What is kept of one module. */
    static final class Kept {
        Sketch shown = new Sketch(), next = new Sketch();
        long due, pause = BUSY;
        float left, top, size;
        boolean there;
    }

    private final SketchBook book = new SketchBook();
    private final List<Sketch> sketches = new ArrayList<>();
    private int width, height, keys;
    private double scale;
    private String glass;
    private boolean smooth;
    private long arranged;

    /** One frame of the HUD. */
    public void draw(Draw d, Game game, Platform platform, boolean smooth) {
        draw(d, game, platform, smooth, System.nanoTime());
    }

    void draw(Draw d, Game game, Platform platform, boolean smooth, long now) {
        Gfx g = d.g;
        float sw = g.width() / d.scale(), sh = g.height() / d.scale();
        // another window, another size of the interface, glass with a picture or without: all of it is old
        boolean all = g.width() != width || g.height() != height || g.guiScale() != scale || smooth != this.smooth || !java.util.Objects.equals(glass, g.glass());
        if (all) {
            width = g.width();
            height = g.height();
            scale = g.guiScale();
            glass = g.glass();
            this.smooth = smooth;
        }
        int held = held(platform);
        boolean wake = all || held != keys;
        keys = held;
        boolean changed = false, moved = false;
        long lively = Math.max(3_000_000L, Math.min(LIVELY, 1_000_000_000L / Math.max(60, platform.screenHz())));
        if (wake || now - arranged >= BUSY || now < arranged) {
            arranged = now;
            Hammer.arrangeHud(d, sw, sh, false);
        }
        for (HudModule m : Modules.HUD) {
            Kept k = m.kept;
            if (!m.enabled()) {
                if (k != null && k.there) {
                    k.there = false;
                    changed = true;
                }
                continue;
            }
            if (k == null) k = m.kept = new Kept();
            float left = m.left(sw), top = m.top(sh), size = m.size();
            boolean look = wake || !k.there || now >= k.due || left != k.left || top != k.top || size != k.size;
            if (!look) continue;
            float w = m.w, h = m.h;
            k.next.begin(g);
            sketch(m, k.next, left, top, size, game, platform, smooth);
            k.left = left;
            k.top = top;
            k.size = size;
            boolean same = k.there && k.next.same(k.shown);
            if (!same) {
                Sketch t = k.shown;
                k.shown = k.next;
                k.next = t;
                changed = true;
                k.pause = BUSY;
            } else k.pause = Math.min(CALM, k.pause + k.pause / 2);
            if (m.lively()) k.pause = same ? Math.min(k.pause, BUSY) : lively;
            k.due = now + k.pause;
            k.there = true;
            moved |= m.w != w || m.h != h; // (its neighbours in the stack stand somewhere else now)
        }
        if (moved) arranged = 0;
        if (changed) {
            sketches.clear();
            for (HudModule m : Modules.HUD) if (m.kept != null && m.kept.there && !m.kept.shown.empty()) sketches.add(m.kept.shown);
            book.compose(sketches);
        }
        book.draw(g);
    }

    private static void sketch(HudModule m, Sketch to, float left, float top, float size, Game game, Platform platform, boolean smooth) {
        Draw d = new Draw(to);
        d.push();
        d.translate(left, top);
        d.scale(size);
        try {
            m.render(new HudCanvas(d, game, platform, false, smooth));
        } catch (RuntimeException e) {
            // One broken module must never take the whole HUD (or the game) down.
            to.clear();
            m.w = 0;
            m.h = 0;
            Hammer.hudProblem(m, e);
            return;
        }
        d.pop();
    }

    /** The keys and buttons held right now, as bits: a change is shown with the very next frame. */
    private static int held(Platform p) {
        int bits = 0;
        for (Platform.Move key : MOVES) bits = bits << 1 | (p.moveKey(key) ? 1 : 0);
        return bits;
    }

    private static final Platform.Move[] MOVES = Platform.Move.values();

    /** Everything is looked at again with the next frame (a setting was changed, a profile, the world). */
    public void forget() {
        width = 0;
    }

    public SketchBook book() {
        return book;
    }
}
