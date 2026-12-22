package pl.hammershop.client.preview;

import pl.hammershop.client.core.ColorGrade;
import pl.hammershop.client.core.FxScenes;
import pl.hammershop.client.core.Moods;
import pl.hammershop.client.core.Skies;
import pl.hammershop.client.module.feature.MoodsModule;

import javax.imageio.ImageIO;
import java.awt.BasicStroke;
import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import java.io.File;
import java.io.IOException;
import java.util.Random;

/**
 * The picture tiles of „Klimaty” (assets/hammerclient/textures/moods.png): every mood as its own sky over the blocky
 * landscape ({@link SkyPictures}), with its fog, its specks in the air and its colour filter laid over – made from the
 * same numbers the game uses ({@link Moods}, {@link ColorGrade}).
 * <pre>./gradlew :common:moodPictures</pre>
 */
public final class MoodPictures {
    private MoodPictures() {
    }

    public static void main(String[] args) throws IOException {
        File atlas = new File(args[0]);
        atlas.getParentFile().mkdirs();
        ImageIO.write(atlas(), "png", atlas);
        System.out.println("atlas: " + atlas);
    }

    public static BufferedImage atlas() {
        int cols = MoodsModule.COLS, rows = (Moods.ALL.length + cols - 1) / cols;
        BufferedImage out = new BufferedImage(cols * MoodsModule.TILE_W, rows * MoodsModule.TILE_H, BufferedImage.TYPE_INT_ARGB);
        Graphics2D g = out.createGraphics();
        for (int i = 0; i < Moods.ALL.length; i++) g.drawImage(tile(i), (i % cols) * MoodsModule.TILE_W, (i / cols) * MoodsModule.TILE_H, null);
        g.dispose();
        return out;
    }

    /** The game's time of day (0 = noon) for a „Pora dnia” option. */
    static float timeOf(Object option) {
        if (option == null) return SkyPictures.TIME_OF_DAY;
        return switch (String.valueOf(option)) {
            case "time_morning" -> 0.86f;
            case "time_noon" -> 0f;
            case "time_sunset" -> 0.24f;
            case "time_night" -> 0.4f;
            case "time_midnight" -> 0.5f;
            case "time_sunrise" -> 0.77f;
            default -> SkyPictures.TIME_OF_DAY;
        };
    }

    public static BufferedImage tile(int index) {
        Moods.Mood m = Moods.ALL[index];
        int w = MoodsModule.TILE_W, h = MoodsModule.TILE_H;
        int sky = Math.max(0, Skies.index(String.valueOf(m.value("sky", "sky"))));
        BufferedImage img = SkyPictures.view(sky, SkyPictures.SECONDS, timeOf(m.value("timechanger", "time_of_day")), SkyPictures.VIEW[sky][0], SkyPictures.VIEW[sky][1], w, h, 2);
        BufferedImage out = new BufferedImage(w, h, BufferedImage.TYPE_INT_ARGB);
        Graphics2D g = out.createGraphics();
        g.setRenderingHint(RenderingHints.KEY_ANTIALIASING, RenderingHints.VALUE_ANTIALIAS_ON);
        g.drawImage(img, 0, 0, null);
        // the fog: its colour lies over the far land, thicker toward the horizon line
        Object fogColor = m.value("fog", "fog_color");
        float fog = switch (String.valueOf(m.value("fog", "fog_mode"))) {
            case "fog_light" -> 0.28f;
            case "fog_thick" -> 0.5f;
            case "fog_mist" -> 0.66f;
            default -> 0f;
        };
        if (fogColor instanceof Number n && fog > 0f) {
            int rgb = (int) n.longValue() & 0xFFFFFF;
            for (int y = h * 40 / 100; y < h; y++) {
                float k = Math.min(1f, (y - h * 0.4f) / (h * 0.22f)) * (1f - 0.55f * Math.max(0f, (y - h * 0.7f) / (h * 0.3f))) * fog;
                g.setColor(new Color(rgb >> 16 & 255, rgb >> 8 & 255, rgb & 255, Math.max(0, Math.min(255, Math.round(255 * k)))));
                g.fillRect(0, y, w, 1);
            }
        }
        if (m.turnsOn("neongrid")) grid(g, w, h, m);
        specks(g, w, h, m.air, new Random(index * 7919L + 11));
        g.dispose();
        // the colour filter over everything, with its vignette
        Object filter = m.value("colorfilter", "cf_filter");
        if (filter != null) {
            int f = ColorGrade.index(String.valueOf(filter)), step = ColorGrade.step(((Number) m.value("colorfilter", "cf_strength")).floatValue());
            float vignette = ColorGrade.at(f, step)[13];
            float[] rgb = new float[3];
            for (int y = 0; y < h; y++) {
                for (int x = 0; x < w; x++) {
                    int c = out.getRGB(x, y);
                    rgb[0] = (c >> 16 & 255) / 255f;
                    rgb[1] = (c >> 8 & 255) / 255f;
                    rgb[2] = (c & 255) / 255f;
                    float[] o = ColorGrade.through(f, step, rgb);
                    float dx = (x + 0.5f) / w - 0.5f, dy = (y + 0.5f) / h - 0.5f, d = (dx * dx + dy * dy) * 2f;
                    float t = Math.max(0f, Math.min(1f, (d - 0.18f) / (0.75f - 0.18f)));
                    float dark = 1f - vignette * t * t * (3f - 2f * t);
                    out.setRGB(x, y, 0xFF000000 | Math.round(o[0] * dark * 255) << 16 | Math.round(o[1] * dark * 255) << 8 | Math.round(o[2] * dark * 255));
                }
            }
        }
        return out;
    }

    /** „Siatka” on the ground of the picture: lines running to the horizon and across. */
    private static void grid(Graphics2D g, int w, int h, Moods.Mood m) {
        int rgb = (int) ((Number) m.value("neongrid", "grid_color")).longValue() & 0xFFFFFF, rgb2 = (int) ((Number) m.value("neongrid", "grid_color2")).longValue() & 0xFFFFFF;
        float horizon = h * 0.6f;
        g.setStroke(new BasicStroke(1f));
        for (int i = -9; i <= 9; i++) {
            g.setColor(new Color(rgb >> 16 & 255, rgb >> 8 & 255, rgb & 255, 150));
            g.drawLine(Math.round(w / 2f + i * 4f), Math.round(horizon), Math.round(w / 2f + i * 34f), h);
        }
        for (int k = 0; k < 7; k++) {
            float y = horizon + (h - horizon) * (float) Math.pow((k + 1) / 7.0, 1.9);
            int c = k % 3 == 2 ? rgb2 : rgb;
            g.setColor(new Color(c >> 16 & 255, c >> 8 & 255, c & 255, 90 + k * 20));
            g.drawLine(0, Math.round(y), w, Math.round(y));
        }
    }

    private static void specks(Graphics2D g, int w, int h, int air, Random r) {
        if (air == FxScenes.AIR_NONE) return;
        for (int i = 0; i < 46; i++) {
            float x = r.nextFloat() * w, y = r.nextFloat() * h, s = 1f + r.nextFloat() * 2.2f;
            switch (air) {
                case FxScenes.AIR_EMBERS -> glowDot(g, x, y, s, r.nextBoolean() ? 0xFFB03A : 0xFF6A1F);
                case FxScenes.AIR_PETALS -> {
                    g.setColor(new Color(255, 170 + r.nextInt(50), 205 + r.nextInt(30), 230));
                    java.awt.geom.AffineTransform before = g.getTransform();
                    g.rotate(r.nextFloat() * 3f, x, y);
                    g.fillOval(Math.round(x), Math.round(y), Math.round(s * 2.2f), Math.round(s * 1.2f));
                    g.setTransform(before);
                }
                case FxScenes.AIR_SNOW -> {
                    g.setColor(new Color(255, 255, 255, 235));
                    g.fillOval(Math.round(x), Math.round(y), Math.round(s), Math.round(s));
                }
                case FxScenes.AIR_NEON -> {
                    int c = r.nextBoolean() ? 0x3AF0FF : 0xFF3AD8;
                    g.setColor(new Color(c >> 16 & 255, c >> 8 & 255, c & 255, 230));
                    g.fillRect(Math.round(x), Math.round(y), Math.round(s), Math.round(s));
                }
                case FxScenes.AIR_BUBBLES -> {
                    g.setColor(new Color(207, 246, 255, 200));
                    g.drawOval(Math.round(x), Math.round(y), Math.round(s * 1.8f), Math.round(s * 1.8f));
                }
                case FxScenes.AIR_ASH -> {
                    int v = 70 + r.nextInt(70);
                    g.setColor(new Color(v, v, v, 220));
                    g.fillRect(Math.round(x), Math.round(y), Math.round(s), Math.round(s));
                }
                case FxScenes.AIR_FIREFLIES -> glowDot(g, x, y * 0.5f + h * 0.5f, s * 0.8f, 0xE8FF7A);
                default -> { // AIR_DREAM: little four-pointed stars
                    g.setColor(new Color(255, 255, 255, 235));
                    int cx = Math.round(x), cy = Math.round(y), len = Math.round(s * 1.4f);
                    g.drawLine(cx - len, cy, cx + len, cy);
                    g.drawLine(cx, cy - len, cx, cy + len);
                }
            }
        }
    }

    private static void glowDot(Graphics2D g, float x, float y, float s, int rgb) {
        g.setColor(new Color(rgb >> 16 & 255, rgb >> 8 & 255, rgb & 255, 70));
        g.fillOval(Math.round(x - s * 1.5f), Math.round(y - s * 1.5f), Math.round(s * 4f), Math.round(s * 4f));
        g.setColor(new Color(255, 240, 200, 240));
        g.fillOval(Math.round(x), Math.round(y), Math.max(1, Math.round(s)), Math.max(1, Math.round(s)));
    }
}
