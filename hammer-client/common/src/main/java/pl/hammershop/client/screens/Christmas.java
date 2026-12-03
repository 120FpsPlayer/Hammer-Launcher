package pl.hammershop.client.screens;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import pl.hammershop.client.Hammer;
import pl.hammershop.client.core.Config;
import pl.hammershop.client.ui.Draw;
import pl.hammershop.client.ui.Font;
import pl.hammershop.client.ui.Ui;

import java.io.InputStream;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;

/**
 * The Christmas look of our menus, on only while the launcher says "season": "christmas" (Config.christmas): falling
 * snow, a Santa hat on the logo, a greeting, and a winter night behind the free background's hills (Backdrop). Without
 * it nothing here is drawn and the menus look as always. The pictures come from tools/gen_christmas.py.
 */
public final class Christmas {
    private Christmas() {
    }

    /** What christmas.json says – read the first time it is needed, so the usual look never even opens the file. */
    private static final class Art {
        /** The hat at each size of the logo: {logo size, u, v, w, h, dx, dy} smallest first (dx, dy from the logo's corner). */
        static final int[][] HAT;
        static final int HAT_W;
        static final int HAT_H;
        /** The moon of the winter background in its pixels: {picture width, height}, {left, top, side}, craters {left, top, side}. */
        static final int[] PICTURE;
        static final int[] MOON;
        static final int[][] CRATERS;

        static {
            try (InputStream in = Christmas.class.getResourceAsStream("/assets/hammerclient/christmas.json")) {
                JsonObject o = JsonParser.parseReader(new InputStreamReader(in, StandardCharsets.UTF_8)).getAsJsonObject();
                JsonObject hat = o.getAsJsonObject("hat");
                HAT = rows(hat.getAsJsonArray("levels"));
                HAT_W = hat.get("width").getAsInt();
                HAT_H = hat.get("height").getAsInt();
                JsonObject moon = o.getAsJsonObject("moon");
                PICTURE = row(moon.getAsJsonArray("background"));
                MOON = row(moon.getAsJsonArray("square"));
                CRATERS = rows(moon.getAsJsonArray("craters"));
            } catch (Exception e) {
                throw new IllegalStateException("christmas.json", e);
            }
        }

        private static int[] row(JsonArray a) {
            int[] out = new int[a.size()];
            for (int i = 0; i < out.length; i++) out[i] = a.get(i).getAsInt();
            return out;
        }

        private static int[][] rows(JsonArray a) {
            int[][] out = new int[a.size()][];
            for (int i = 0; i < out.length; i++) out[i] = row(a.get(i).getAsJsonArray());
            return out;
        }
    }

    /** One snowfall for all menus, so it carries on from one screen to the next. */
    private static final Snow SNOW = new Snow(110, 0x5A1E5L);

    public static boolean on() {
        Config c = Hammer.config();
        return c != null && c.christmas();
    }

    /** Snow falling over the whole screen (still when the player turned animations off). */
    public static void snow(Ui ui, float strength) {
        if (Hammer.animations()) SNOW.step(ui.dt);
        SNOW.draw(ui.d, ui.w, ui.h, strength);
    }

    /**
     * The Santa hat for the logo drawn with {@link Draw#logo}(x, y, size, …) – drawn first, as it sits behind the
     * hammer's head. Only on the smooth logo: so small that the pixel-art hammer is drawn, it would not fit.
     */
    public static void hat(Draw d, float x, float y, float size, int argb) {
        float real = size * d.unit();
        if ((argb >>> 24) == 0 || real < Draw.PIXEL_LOGO_BELOW) return;
        int[] level = Art.HAT[Art.HAT.length - 1];
        for (int[] l : Art.HAT) {
            if (l[0] >= real * 0.98f) {
                level = l;
                break;
            }
        }
        // in the pixels of the logo picture of that size, exactly where Draw.logo puts it
        d.g.push();
        d.g.translate(Math.round(x), Math.round(y));
        float k = Math.round(size) / (float) level[0];
        d.g.scale(k, k);
        d.g.image("christmas_hat", level[5], level[6], level[3], level[4], level[1], level[2], level[3], level[4], Art.HAT_W, Art.HAT_H, argb);
        d.g.pop();
    }

    /**
     * The moon of the winter background, drawn over the menu's shade so it stays bright (its light is in the picture).
     * zoom, px and py: the crop the background was drawn with ({@link Draw#cover}) over the w × h screen.
     */
    public static void moon(Draw d, float w, float h, float zoom, float px, float py) {
        // the picture's pixels → the screen, exactly as Draw.cover crops it
        int texW = Art.PICTURE[0];
        int texH = Art.PICTURE[1];
        float uw = texW;
        float vh = texH;
        if (w / h > (float) texW / texH) vh = texW / (w / h);
        else uw = texH * (w / h);
        uw /= zoom;
        vh /= zoom;
        float k = w / Math.round(uw); // the part of the picture shown is a whole number of its pixels
        float x = (Art.MOON[0] - (texW - uw) / 2f * (1 + px)) * k;
        float y = (Art.MOON[1] - (texH - vh) / 2f * (1 + py)) * (h / Math.round(vh));
        float side = Art.MOON[2] * k;
        d.glow(x + side / 2, y + side / 2, side * 1.5f, 0x40DCE6FF);
        d.fill(x, y, side, side, 0xFFF0F4FF);
        for (int[] c : Art.CRATERS) d.fill(x + c[0] * k, y + c[1] * k, c[2] * k, c[2] * k, 0xFFC8D2EA);
    }

    /** "Merry Christmas!" with a little star, its line box starting at (x, y). */
    public static void greeting(Draw d, float x, float y, float alpha) {
        d.icon("star", x, y + 0.5f, 9, Draw.alpha(0xFFFFD27A, alpha));
        d.text(Hammer.t("christmas.greeting"), x + 13, y, 9, Draw.alpha(0xFFFFE6B0, alpha), Font.BOLD);
    }
}
