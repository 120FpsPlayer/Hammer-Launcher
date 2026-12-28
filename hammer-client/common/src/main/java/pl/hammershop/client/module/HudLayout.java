package pl.hammershop.client.module;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;

/**
 * Stacks the HUD modules that the player has not placed by hand, per anchor, so they never overlap – nor lie on what the game itself
 * shows there: a stack starts under a boss bar, and goes on under a server's scoreboard (beside it when there is no room below).
 */
public final class HudLayout {
    /** From the edge of the screen and between two plates; glass needs a little air round it for its shadow. */
    private static float margin() {
        return pl.hammershop.client.ui.Glass.on() ? 5f : 2f;
    }

    private static float gap() {
        return pl.hammershop.client.ui.Glass.on() ? 3f : 2f;
    }

    private static final HudModule.Anchor[] ANCHORS = HudModule.Anchor.values();
    /** The modules of one stack, filled again for each (render thread only). */
    private static final List<HudModule> STACK = new ArrayList<>();
    private static final Comparator<HudModule> BY_ORDER = Comparator.comparingInt(m -> m.order);

    private HudLayout() {
    }

    /** Takes in the window of this frame (before {@link #arrange} and before anything asks a module for its size). */
    public static void measure(pl.hammershop.client.api.Gfx g) {
        HudModule.measure((float) (g.height() * g.guiScale()), g.guiScale());
    }

    /**
     * @param topRightOffset space to leave at the top right (the game's own effect icons live there)
     * @param editor         in the editor even hidden modules keep their slot, so the layout does not jump
     */
    public static void arrange(List<HudModule> modules, float sw, float sh, float topRightOffset, boolean editor) {
        List<float[]> shown = obstacles(modules, sw, sh, false);
        List<float[]> round = editor ? obstacles(modules, sw, sh, true) : shown;
        for (HudModule.Anchor anchor : ANCHORS) {
            List<HudModule> stack = STACK;
            stack.clear();
            for (HudModule m : modules) if (m.anchor == anchor && m.stacked() && m.enabled() && !m.placed() && (m.w > 0 || editor)) stack.add(m);
            if (stack.size() > 1) stack.sort(BY_ORDER);
            // (in the editor everything is shown at once: where that is too much, only what the game really shows is gone round)
            if (!stack(anchor, stack, round, sw, sh, topRightOffset) && round.size() > shown.size()) stack(anchor, stack, shown, sw, sh, topRightOffset);
        }
    }

    private static List<float[]> obstacles(List<HudModule> modules, float sw, float sh, boolean editor) {
        List<float[]> out = new ArrayList<>();
        for (HudModule m : modules) {
            float[] o = m.obstacle(sw, sh, editor);
            if (o != null) out.add(o);
        }
        return out;
    }

    /** Places one stack going round the given things (GUI pixels); false: it does not fit on the screen. */
    private static boolean stack(HudModule.Anchor anchor, List<HudModule> stack, List<float[]> round, float sw, float sh, float topRightOffset) {
        final float MARGIN = margin(), GAP = gap();
        boolean down = anchor == HudModule.Anchor.TOP_LEFT || anchor == HudModule.Anchor.TOP_RIGHT || anchor == HudModule.Anchor.TOP_CENTER || anchor == HudModule.Anchor.MIDDLE;
        boolean right = anchor == HudModule.Anchor.TOP_RIGHT || anchor == HudModule.Anchor.BOTTOM_RIGHT;
        boolean left = anchor == HudModule.Anchor.TOP_LEFT || anchor == HudModule.Anchor.BOTTOM_LEFT;
        boolean fits = true;
        float cursor = switch (anchor) {
            case TOP_LEFT, TOP_CENTER -> MARGIN;
            case TOP_RIGHT -> MARGIN + topRightOffset;
            case MIDDLE -> sh / 2f + 16f;
            case BOTTOM_CENTER -> sh - 70f;
            default -> sh - MARGIN;
        };
        for (HudModule m : stack) {
            float w = m.scaledW();
            float h = m.scaledH();
            m.autoX = left ? MARGIN : right ? sw - w - MARGIN : (sw - w) / 2f;
            for (float[] o : round) {
                float top = down ? cursor : cursor - h;
                if (m.autoX >= o[2] || m.autoX + w <= o[0] || top >= o[3] || top + h <= o[1]) continue;
                // down a side it goes on under it, as long as there is room above the hotbar's height; else beside it, towards the middle
                if (down && (right || left) && o[3] + GAP + h <= sh * 0.88f) cursor = o[3] + GAP;
                else if (right && o[0] - GAP - w >= sw / 2f) m.autoX = o[0] - GAP - w;
                else if (left && o[2] + GAP + w <= sw / 2f) m.autoX = o[2] + GAP;
                else if (down && o[3] + GAP + h <= sh) cursor = o[3] + GAP;
                else if (!down && o[1] - GAP - h >= 0) cursor = o[1] - GAP;
            }
            m.autoY = down ? cursor : cursor - h;
            cursor = down ? cursor + h + GAP : cursor - h - GAP;
            if (m.autoY < 0 || m.autoY + h > sh) fits = false;
            m.autoX = Math.max(0, Math.min(sw - w, m.autoX));
            m.autoY = Math.max(0, Math.min(sh - h, m.autoY));
        }
        return fits;
    }

    /**
     * How wide an element may be drawn round its own middle before it reaches one that stands beside it – in its own units, `most`
     * when nothing is near. (The words of a song share the middle of the screen with the card of the song.)
     */
    public static float room(HudModule m, List<HudModule> modules, float sw, float sh, float most) {
        float k = m.size(), mid = m.left(sw) + m.scaledW() / 2f, top = m.top(sh), bottom = top + m.scaledH(), half = most * k / 2f;
        for (HudModule o : modules) {
            if (o == m || !o.enabled() || !o.stacked() || o.w <= 0 || o.h <= 0) continue;
            float y = o.top(sh), left = o.left(sw), right = left + o.scaledW();
            if (y >= bottom || y + o.scaledH() <= top) continue;
            if (left >= mid) half = Math.min(half, left - 2 * gap() - mid);
            else if (right <= mid) half = Math.min(half, mid - 2 * gap() - right);
        }
        return 2f * half / k;
    }
}
