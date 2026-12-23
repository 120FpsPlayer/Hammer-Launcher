package pl.hammershop.client.preview;

import java.awt.image.BufferedImage;
import java.util.Random;
import pl.hammershop.client.ui.IconTint;

/** Pictures for the previews: 64 × 64 icons of worlds (small pixel landscapes) and servers (a letter on a pattern). */
public final class FakeIcons {
    private FakeIcons() {
    }

    /** What a landscape is made of: sky top, sky bottom, far hills, ground, ground detail, sun. */
    public static final int[] PLAINS = {0xFF6FB4F2, 0xFFCFE9FF, 0xFF4E9A4A, 0xFF5DB84F, 0xFF3F8A3C, 0xFFFFF3B0};
    public static final int[] DESERT = {0xFF58A7E8, 0xFFFBE3B0, 0xFFD9B36A, 0xFFE8CC84, 0xFFC79A52, 0xFFFFFFFF};
    public static final int[] SNOW = {0xFF8FB6D9, 0xFFE9F3FA, 0xFFB7CFE0, 0xFFF4FAFF, 0xFFCFE0EC, 0xFFFFFFFF};
    public static final int[] NETHER = {0xFF2A0606, 0xFF7A1408, 0xFF5A0E0A, 0xFF8A2A1E, 0xFFFF8A1E, 0xFFFFC04A};
    public static final int[] OCEAN = {0xFF4FA3E8, 0xFFBDE4FF, 0xFF2F6FBE, 0xFF2A62B0, 0xFF3F84D6, 0xFFFFF7C0};
    public static final int[] CHERRY = {0xFF8FC4F5, 0xFFFFE3F0, 0xFFF09CC4, 0xFF6DBE5E, 0xFFF7B6D6, 0xFFFFFFFF};
    public static final int[] NIGHT = {0xFF0B1030, 0xFF2A2E66, 0xFF1C2A44, 0xFF243A3A, 0xFF1A2C2C, 0xFFE8ECFF};
    public static final int[] END = {0xFF0C0814, 0xFF2A1840, 0xFF3A2A52, 0xFFE2E6A6, 0xFFC8CC8C, 0xFFD070FF};

    /** A world's icon under `name` (also told to {@link IconTint}). */
    public static String world(String name, int[] look, long seed) {
        BufferedImage img = new BufferedImage(64, 64, BufferedImage.TYPE_INT_ARGB);
        Random rnd = new Random(seed);
        double p1 = rnd.nextDouble() * 6, p2 = rnd.nextDouble() * 6, p3 = rnd.nextDouble() * 6;
        int sunX = 10 + rnd.nextInt(44), sunY = 8 + rnd.nextInt(12);
        for (int x = 0; x < 64; x++) {
            int far = (int) (30 + 6 * Math.sin(x / 9.0 + p1) + 3 * Math.sin(x / 4.0 + p2));
            int near = (int) (42 + 5 * Math.sin(x / 13.0 + p3) + 2 * Math.sin(x / 5.0 + p1));
            for (int y = 0; y < 64; y++) {
                int c;
                if (y < far) {
                    c = mix(look[0], look[1], y / 34f);
                    int dx = x - sunX, dy = y - sunY;
                    if (dx * dx + dy * dy <= 20) c = look[5];
                    else if (dx * dx + dy * dy <= 60) c = mix(c, look[5], 0.35f);
                } else if (y < near) c = mix(look[2], look[1], Math.max(0, 0.35f - (y - far) * 0.05f));
                else c = ((x / 2 + y / 2 + (int) seed) % 5 == 0) ? look[4] : mix(look[3], look[4], (y - near) / 44f);
                img.setRGB(x, y, c);
            }
        }
        // a few „trees” or pillars on the near ground
        for (int i = 0; i < 4; i++) {
            int tx = 4 + rnd.nextInt(54), base = (int) (43 + 5 * Math.sin(tx / 13.0 + p3));
            int h = 5 + rnd.nextInt(6);
            for (int y = base - h; y <= base; y++) for (int x = tx; x < tx + 2; x++) img.setRGB(x, Math.max(0, y), mix(look[4], 0xFF000000, 0.45f));
            for (int y = base - h - 4; y < base - h + 2; y++) for (int x = tx - 2; x < tx + 4; x++) if (x >= 0 && x < 64 && y >= 0) img.setRGB(x, y, mix(look[2], look[4], rnd.nextFloat() * 0.6f));
        }
        return put(name, img);
    }

    /** A server's icon under `name`: a letter block on two colours. */
    public static String server(String name, char letter, int a, int b, long seed) {
        BufferedImage img = new BufferedImage(64, 64, BufferedImage.TYPE_INT_ARGB);
        Random rnd = new Random(seed);
        for (int y = 0; y < 64; y++) for (int x = 0; x < 64; x++) {
            int c = mix(a, b, (x + y) / 126f);
            if (((x / 8) + (y / 8)) % 2 == 0) c = mix(c, 0xFF000000, 0.10f);
            img.setRGB(x, y, c);
        }
        for (int i = 0; i < 26; i++) img.setRGB(rnd.nextInt(64), rnd.nextInt(64), mix(b, 0xFFFFFFFF, 0.6f));
        java.awt.Graphics2D g = img.createGraphics();
        g.setFont(new java.awt.Font(java.awt.Font.SANS_SERIF, java.awt.Font.BOLD, 44));
        String s = String.valueOf(letter);
        int w = g.getFontMetrics().stringWidth(s);
        g.setColor(new java.awt.Color(0, 0, 0, 110));
        g.drawString(s, 32 - w / 2 + 2, 49);
        g.setColor(java.awt.Color.WHITE);
        g.drawString(s, 32 - w / 2, 47);
        g.dispose();
        return put(name, img);
    }

    private static String put(String name, BufferedImage img) {
        Java2DGfx.put(name, img);
        IconTint.learn(name, img.getRGB(0, 0, 64, 64, null, 0, 64));
        return name;
    }

    private static int mix(int a, int b, float t) {
        t = Math.max(0, Math.min(1, t));
        int r = Math.round((a >> 16 & 0xFF) * (1 - t) + (b >> 16 & 0xFF) * t);
        int g = Math.round((a >> 8 & 0xFF) * (1 - t) + (b >> 8 & 0xFF) * t);
        int bl = Math.round((a & 0xFF) * (1 - t) + (b & 0xFF) * t);
        return 0xFF000000 | r << 16 | g << 8 | bl;
    }
}
