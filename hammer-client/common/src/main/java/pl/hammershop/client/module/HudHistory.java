package pl.hammershop.client.module;

import pl.hammershop.client.core.Config;

import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Deque;
import java.util.List;

/**
 * Undo / redo for the HUD editor. A step is the whole layout as it was: the place, the size and the on / off state
 * of every HUD element plus the size of the whole HUD – so any change (a drag, a resize, „Resetuj”, hiding an
 * element) is taken back the same way.
 */
public final class HudHistory {
    /** Steps kept; older ones fall off the end. */
    public static final int LIMIT = 60;

    /** One element as it was. */
    public record Entry(String id, float x, float y, float scale, boolean enabled) {
    }

    /** The whole layout as it was. */
    public record State(float hudScale, List<Entry> entries) {
    }

    private final Deque<State> undo = new ArrayDeque<>();
    private final Deque<State> redo = new ArrayDeque<>();

    public static State capture(List<HudModule> modules, Config config) {
        List<Entry> entries = new ArrayList<>(modules.size());
        for (HudModule m : modules) entries.add(new Entry(m.id, m.data().x, m.data().y, m.scale.value(), m.enabled()));
        return new State(config.hudScaleInUse(), List.copyOf(entries));
    }

    /** Puts the layout back as it was in `state` (elements the state does not know stay as they are). */
    public static void apply(State state, List<HudModule> modules, Config config) {
        config.setHudScale(state.hudScale);
        for (Entry e : state.entries) {
            for (HudModule m : modules) {
                if (!m.id.equals(e.id)) continue;
                m.data().x = e.x;
                m.data().y = e.y;
                if (Math.abs(m.scale.value() - e.scale) > 0.0005f) m.scale.set(e.scale);
                if (m.enabled() != e.enabled) m.setEnabled(e.enabled);
                break;
            }
        }
        config.markDirty();
    }

    /** A change was made: `before` is the layout it started from. A step that changed nothing is not kept. */
    public void record(State before, State now) {
        if (before == null || before.equals(now)) return;
        undo.push(before);
        while (undo.size() > LIMIT) undo.removeLast();
        redo.clear();
    }

    public boolean canUndo() {
        return !undo.isEmpty();
    }

    public boolean canRedo() {
        return !redo.isEmpty();
    }

    public int undoSteps() {
        return undo.size();
    }

    /** The layout to go back to (null = nothing to undo); `now` can be brought back with {@link #redo}. */
    public State undo(State now) {
        if (undo.isEmpty()) return null;
        redo.push(now);
        return undo.pop();
    }

    public State redo(State now) {
        if (redo.isEmpty()) return null;
        undo.push(now);
        return redo.pop();
    }

    public void clear() {
        undo.clear();
        redo.clear();
    }
}
