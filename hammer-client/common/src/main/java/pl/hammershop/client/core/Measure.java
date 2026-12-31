package pl.hammershop.client.core;

import pl.hammershop.client.Hammer;
import pl.hammershop.client.api.Game;
import pl.hammershop.client.api.Keys;
import pl.hammershop.client.api.Platform;
import pl.hammershop.client.module.Modules;

/**
 * „Miarka”: two blocks the player looked at, the box between them drawn in the world, and its numbers on the HUD – how many blocks
 * wide, high and deep, how many in all, how far from one to the other. The first press of the key sets one corner, the second the other,
 * the third starts again; holding the key opens the screen with the plans ({@link Plans}).
 */
public final class Measure {
    /** How far a corner may be. */
    public static final double REACH = 192;
    private static final long HOLD_MS = 280;

    private static int[] a, b;
    private static String where = "";
    private static long keyDown;
    private static int[] aimed;

    private Measure() {
    }

    public static boolean on() {
        return Modules.measure != null && Modules.measure.enabled();
    }

    /** The first corner {x, y, z}, or null. */
    public static int[] first() {
        return a;
    }

    /** The second one – while it is not set, the block looked at now. */
    public static int[] second() {
        return b;
    }

    public static boolean done() {
        return a != null && b != null;
    }

    public static void clear() {
        a = b = aimed = null;
    }

    public static void tick() {
        Platform p = Hammer.platform();
        if (p == null) return;
        Game g = p.game();
        // (the same key held opens the plans – also for whoever has the tape itself switched off)
        boolean plans = Modules.plans != null && Modules.plans.enabled();
        if (!on()) clear();
        if (!on() && !plans || !g.inWorld()) {
            clear();
            keyDown = 0;
            return;
        }
        String now = g.worldKey() + "|" + g.dimension();
        if (!now.equals(where)) {
            where = now;
            clear();
        }
        // the open end of the tape follows the crosshair
        int[] at = new int[6];
        aimed = a != null && b == null && p.aimedBlock(at, REACH) ? new int[] {at[0], at[1], at[2]} : null;
        key(p, System.currentTimeMillis());
    }

    private static void key(Platform p, long now) {
        String id = Keys.MEASURE.id;
        boolean may = p.inGameFocus();
        if (p.keyPressed(id) && may && keyDown == 0) keyDown = now;
        if (keyDown == 0) return;
        if (!may) keyDown = 0;
        else if (!p.keyDownNow(id)) {
            keyDown = 0;
            if (on()) press(p);
        } else if (now - keyDown >= HOLD_MS) {
            keyDown = 0;
            Hammer.open(new pl.hammershop.client.screens.PlansScreen());
        }
    }

    /** One corner more; with both set, the tape is put away and starts anew. */
    static void press(Platform p) {
        int[] at = new int[6];
        if (!p.aimedBlock(at, REACH)) {
            p.actionBar(Lang.t("measure.too_far"));
            return;
        }
        int[] spot = {at[0], at[1], at[2]};
        if (a == null || b != null) {
            a = spot;
            b = null;
            p.actionBar(Lang.t("measure.first", p.keyName(Keys.MEASURE.id)));
        } else {
            b = spot;
            aimed = null;
            p.actionBar(sizes(a, b) + "  ·  " + Lang.t("measure.blocks", Fmt.grouped(volume(a, b))));
        }
        p.clickSound();
    }

    /** What is drawn and counted now: both corners, or the first and the block looked at; null when there is nothing. */
    public static int[][] box() {
        if (!on() || a == null) return null;
        int[] end = b != null ? b : aimed != null ? aimed : a;
        return new int[][] {a, end};
    }

    public static String sizes(int[] a, int[] b) {
        return (Math.abs(a[0] - b[0]) + 1) + " × " + (Math.abs(a[1] - b[1]) + 1) + " × " + (Math.abs(a[2] - b[2]) + 1);
    }

    public static long volume(int[] a, int[] b) {
        return (Math.abs(a[0] - b[0]) + 1L) * (Math.abs(a[1] - b[1]) + 1L) * (Math.abs(a[2] - b[2]) + 1L);
    }

    /** From the middle of one block to the middle of the other. */
    public static double distance(int[] a, int[] b) {
        double x = a[0] - b[0], y = a[1] - b[1], z = a[2] - b[2];
        return Math.sqrt(x * x + y * y + z * z);
    }

    /** „7 stacków + 32” for a number of blocks, „” below one stack. */
    public static String stacks(long n) {
        if (n < 64) return "";
        long chests = n / (64 * 27), s = n / 64, rest = n % 64;
        if (chests >= 1) return Lang.t("measure.chests", Fmt.num(n / (64.0 * 27), 1));
        return rest == 0 ? Lang.t("measure.stacks", s) : Lang.t("measure.stacks_rest", s, rest);
    }

    /** Tests: these corners. */
    static void put(int[] first, int[] second) {
        a = first;
        b = second;
        Platform p = Hammer.platform();
        if (p != null) where = p.game().worldKey() + "|" + p.game().dimension();
    }
}
