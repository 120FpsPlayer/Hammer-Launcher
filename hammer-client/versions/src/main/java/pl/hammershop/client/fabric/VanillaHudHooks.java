package pl.hammershop.client.fabric;

import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.world.BossEvent;
import pl.hammershop.client.module.Modules;
import pl.hammershop.client.module.hud.VanillaHud;

/**
 * The game's scoreboard and boss bars (called by ScoreboardMixin / BossBarMixin / FillMixin): measured while the game
 * draws them, and moved / scaled to where the player put them in the HUD editor.
 */
public final class VanillaHudHooks {
    /** The part the game is drawing right now, or null. */
    private static VanillaHud measuring;

    private VanillaHudHooks() {
    }

    /** Before the game draws the scoreboard (true) or the boss bars (false). True = a transform was pushed (see {@link #end}). */
    public static boolean begin(GuiGraphicsExtractor g, boolean scoreboard) {
        measuring = null;
        if (!FabricPlatform.ok()) return false;
        VanillaHud m = scoreboard ? Modules.scoreboard : Modules.bossBar;
        if (m == null) return false;
        measuring = m;
        m.beginMeasure();
        float[] t;
        try {
            t = m.transform(g.guiWidth(), g.guiHeight());
        } catch (RuntimeException e) {
            t = null; // never break the game's own HUD
        }
        if (t == null || !Float.isFinite(t[0]) || !Float.isFinite(t[1]) || !(t[2] > 0)) return false;
        //#if MC >= 1.21.6
        g.pose().pushMatrix();
        g.pose().translate(t[0], t[1]);
        g.pose().scale(t[2], t[2]);
        //#else
        g.pose().pushPose();
        g.pose().translate(t[0], t[1], 0f);
        g.pose().scale(t[2], t[2], 1f);
        //#endif
        return true;
    }

    public static void end(GuiGraphicsExtractor g, boolean pushed) {
        if (pushed) {
            //#if MC >= 1.21.6
            g.pose().popMatrix();
            //#else
            g.pose().popPose();
            //#endif
        }
        VanillaHud m = measuring;
        measuring = null;
        if (m != null) m.endMeasure();
    }

    /** A rectangle the game fills: part of the scoreboard while it is being drawn. */
    public static void fill(int x1, int y1, int x2, int y2) {
        VanillaHud m = measuring;
        if (m != null) m.measure(Math.min(x1, x2), Math.min(y1, y2), Math.max(x1, x2), Math.max(y1, y2));
    }

    /** One boss bar: the 182-pixel bar at (x, y) with its name centred above it. */
    public static void bossBar(GuiGraphicsExtractor g, int x, int y, BossEvent event) {
        VanillaHud m = measuring;
        if (m == null) return;
        int tw = Minecraft.getInstance().font.width(event.getName());
        int tx = g.guiWidth() / 2 - tw / 2;
        m.measure(Math.min(x, tx), y - 9, Math.max(x + 182, tx + tw), y + 5);
    }
}
