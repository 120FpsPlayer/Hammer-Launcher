package pl.hammershop.client.fabric;

import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.Font;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.network.chat.Component;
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
    /** The game is drawing the scoreboard right now (its numbers and background follow the module's settings). */
    private static boolean sidebar;

    private VanillaHudHooks() {
    }

    /** Before the game draws the scoreboard (true) or the boss bars (false). True = a transform was pushed (see {@link #end}). */
    public static boolean begin(GuiGraphicsExtractor g, boolean scoreboard) {
        measuring = null;
        sidebar = scoreboard;
        if (!FabricPlatform.ok()) return false;
        VanillaHud m = scoreboard ? Modules.scoreboard : Modules.bossBar;
        if (m == null) return false;
        measuring = m;
        m.beginMeasure();
        return push(g, m);
    }

    /**
     * Before the game draws the title (true) or the action bar (false): their place is known from the text before it is
     * drawn (the game's own layout), so it is measured here. True = a transform was pushed (see {@link #end}).
     */
    public static boolean beginText(GuiGraphicsExtractor g, boolean title, Component text, Component sub, int time) {
        measuring = null;
        sidebar = false;
        if (!FabricPlatform.ok() || text == null || time <= 0) return false;
        VanillaHud m = title ? Modules.title : Modules.actionBar;
        if (m == null) return false;
        Font font = Minecraft.getInstance().font;
        float cx = width(g) / 2;
        m.beginMeasure();
        if (title) {
            int w = font.width(text);
            float x = cx + 4 * (-(w / 2));
            float y = height(g) / 2 - 40;
            m.measure(x, y, x + 4 * w, y + 36);
            if (sub != null) {
                int sw = font.width(sub);
                float sx = cx + 2 * (-(sw / 2));
                m.measure(sx, y + VanillaHud.Title.SUB_GAP, sx + 2 * sw, y + VanillaHud.Title.SUB_GAP + 18);
            }
        } else {
            int w = font.width(text);
            float x = cx - w / 2;
            float y = height(g) - 72;
            m.measure(x, y, x + w, y + 9);
        }
        m.endMeasure();
        return push(g, m);
    }

    /** Moves / scales what the game draws next to where the player put `m`. True = pushed. */
    private static boolean push(GuiGraphicsExtractor g, VanillaHud m) {
        float[] t;
        try {
            t = m.transform(width(g), height(g));
        } catch (RuntimeException e) {
            t = null; // never break the game's own HUD
        }
        if (t == null || !Float.isFinite(t[0]) || !Float.isFinite(t[1]) || !(t[2] > 0)) return false;
        //#if MC >= 1.21.6
        g.pose().pushMatrix();
        g.pose().translate(t[0], t[1]);
        g.pose().scale(t[2], t[2]);
        //#elif MC >= 1.20
        g.pose().pushPose();
        g.pose().translate(t[0], t[1], 0f);
        g.pose().scale(t[2], t[2], 1f);
        //#else
        g.pushPose();
        g.translate(t[0], t[1], 0f);
        g.scale(t[2], t[2], 1f);
        //#endif
        return true;
    }

    public static void end(GuiGraphicsExtractor g, boolean pushed) {
        if (pushed) {
            //#if MC >= 1.21.6
            g.pose().popMatrix();
            //#elif MC >= 1.20
            g.pose().popPose();
            //#else
            g.popPose();
            //#endif
        }
        sidebar = false;
        VanillaHud m = measuring;
        measuring = null;
        if (m != null) m.endMeasure();
    }

    /** The colour of a rectangle the game fills: the scoreboard's background gets the alpha the player chose. */
    public static int fillColor(int color) {
        if (!sidebar || !FabricPlatform.ok() || Modules.scoreboard == null) return color;
        return Modules.scoreboard.background(color);
    }

    /** The scoreboard's numbers are left out right now ("Ukryj czerwone liczby"). */
    public static boolean hideScores() {
        return sidebar && FabricPlatform.ok() && Modules.scoreboard != null && Modules.scoreboard.hideNumbers();
    }

    /** A rectangle the game fills: part of the scoreboard while it is being drawn. */
    public static void fill(int x1, int y1, int x2, int y2) {
        VanillaHud m = measuring;
        if (m != null) m.measure(Math.min(x1, x2), Math.min(y1, y2), Math.max(x1, x2), Math.max(y1, y2));
    }

    private static int width(GuiGraphicsExtractor g) {
        //#if MC >= 1.20
        return g.guiWidth();
        //#else
        return Minecraft.getInstance().getWindow().getGuiScaledWidth();
        //#endif
    }

    private static int height(GuiGraphicsExtractor g) {
        //#if MC >= 1.20
        return g.guiHeight();
        //#else
        return Minecraft.getInstance().getWindow().getGuiScaledHeight();
        //#endif
    }

    /** One boss bar: the 182-pixel bar at (x, y) with its name centred above it. */
    public static void bossBar(GuiGraphicsExtractor g, int x, int y, BossEvent event) {
        VanillaHud m = measuring;
        if (m == null) return;
        int tw = Minecraft.getInstance().font.width(event.getName());
        int tx = width(g) / 2 - tw / 2;
        m.measure(Math.min(x, tx), y - 9, Math.max(x + 182, tx + tw), y + 5);
    }
}
