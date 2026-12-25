package pl.hammershop.client.ui;

import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** What is drawn later stays on top, also with a mod that paints the HUD kind by kind (ImmediatelyFast, 1.21.2 – 1.21.5). */
class DrawOrderTest {
    /** Paints like that mod: one open batch per kind, in the order the kinds were first used; text and items at the end. */
    private static final class Batches {
        final DrawOrder order = new DrawOrder();
        final Map<String, List<Integer>> open = new LinkedHashMap<>();
        final List<Integer> screen = new ArrayList<>();
        int paints;

        void draw(String kind, int what, boolean ordered) {
            if (ordered && order.mustPaint(kind)) paint();
            open.computeIfAbsent(kind, k -> new ArrayList<>()).add(what);
        }

        void paint() {
            paints++;
            open.forEach((kind, things) -> { if (!kind.equals(DrawOrder.TEXT) && !kind.equals(DrawOrder.ITEM)) screen.addAll(things); });
            for (String kind : new String[]{DrawOrder.TEXT, DrawOrder.ITEM}) if (open.containsKey(kind)) screen.addAll(open.get(kind));
            open.clear();
        }
    }

    /** The minimap: its plate, the map, the letter N, the dark edge of the arrow and the arrow. */
    private static final String[] MINIMAP = {DrawOrder.FILL, "ui", "minimap", "font", DrawOrder.FILL, DrawOrder.FILL};

    @Test
    void theArrowIsOverTheMap() {
        Batches without = new Batches();
        Batches with = new Batches();
        for (int i = 0; i < MINIMAP.length; i++) {
            without.draw(MINIMAP[i], i, false);
            with.draw(MINIMAP[i], i, true);
        }
        without.paint();
        with.paint();
        assertTrue(without.screen.indexOf(5) < without.screen.indexOf(2), "this is how the arrow got lost under the map");
        assertEquals(List.of(0, 1, 2, 3, 4, 5), with.screen);
        assertEquals(2, with.paints, "and no more painting than the order needs");
    }

    @Test
    void anyOrderHolds() {
        String[] kinds = {DrawOrder.FILL, "ui", "icons", "font", "minimap", DrawOrder.TEXT, DrawOrder.ITEM};
        Random random = new Random(120);
        for (int run = 0; run < 500; run++) {
            Batches b = new Batches();
            List<Integer> wanted = new ArrayList<>();
            for (int i = 0; i < 60; i++) {
                b.draw(kinds[random.nextInt(kinds.length)], i, true);
                wanted.add(i);
                if (random.nextInt(20) == 0) {
                    // a clip begins or ends: the game paints by itself
                    b.paint();
                    b.order.painted();
                }
            }
            b.paint();
            assertEquals(wanted, b.screen);
        }
    }

    @Test
    void oneKindAfterAnotherStaysOneBatch() {
        DrawOrder order = new DrawOrder();
        for (String kind : new String[]{DrawOrder.FILL, DrawOrder.FILL, "ui", "ui", "font", "font"}) assertEquals(false, order.mustPaint(kind));
    }
}
