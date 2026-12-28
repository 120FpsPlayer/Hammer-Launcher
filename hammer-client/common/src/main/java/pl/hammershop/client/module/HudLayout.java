package pl.hammershop.client.module;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;

/** Stacks the HUD modules that the player has not placed by hand, per anchor, so they never overlap. */
public final class HudLayout {
    /** From the edge of the screen and between two plates; glass needs a little air round it for its shadow. */
    private static float margin() {
        return pl.hammershop.client.ui.Glass.on() ? 5f : 2f;
    }

    private static float gap() {
        return pl.hammershop.client.ui.Glass.on() ? 3f : 2f;
    }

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
        final float MARGIN = margin(), GAP = gap();
        for (HudModule.Anchor anchor : HudModule.Anchor.values()) {
            List<HudModule> stack = new ArrayList<>();
            for (HudModule m : modules) if (m.anchor == anchor && m.stacked() && m.enabled() && !m.placed() && (m.w > 0 || editor)) stack.add(m);
            stack.sort(Comparator.comparingInt(m -> m.order));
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
                boolean down = anchor == HudModule.Anchor.TOP_LEFT || anchor == HudModule.Anchor.TOP_RIGHT || anchor == HudModule.Anchor.TOP_CENTER || anchor == HudModule.Anchor.MIDDLE;
                m.autoX = switch (anchor) {
                    case TOP_LEFT, BOTTOM_LEFT -> MARGIN;
                    case TOP_RIGHT, BOTTOM_RIGHT -> sw - w - MARGIN;
                    default -> (sw - w) / 2f;
                };
                if (down) {
                    m.autoY = cursor;
                    cursor += h + GAP;
                } else {
                    m.autoY = cursor - h;
                    cursor -= h + GAP;
                }
                m.autoX = Math.max(0, Math.min(sw - w, m.autoX));
                m.autoY = Math.max(0, Math.min(sh - h, m.autoY));
            }
        }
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
