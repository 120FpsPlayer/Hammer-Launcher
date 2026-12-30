package pl.hammershop.client.core;

import java.util.List;
import java.util.Map;
import java.util.Random;

/**
 * What a reforged thing gives off („Przekuwanie” → specks): a few little shapes at a time – sparks, snow, hearts, stars,
 * bubbles, leaves, notes, embers – round the very place the thing is worn or held, drawn by the effects engine
 * ({@link Fx}, bounded). And a trail in a colour of its own: the same steps as the trail's particles, in the shapes of
 * that engine where the game's particle has a colour nobody can change (a flame, a heart).
 */
public final class ForgeSpecks {
    /**
     * Where a slot is on an upright player: the middle (to the right, up, forward, blocks from the feet) and how far the
     * specks spread each way.
     */
    private static final Map<String, float[]> PLACES = Map.ofEntries(
            Map.entry(Cosmetics.WINGS, new float[] {0, 1.25f, -0.38f, 0.95f, 0.55f, 0.18f}), Map.entry(Forge.CAPE, new float[] {0, 0.95f, -0.24f, 0.32f, 0.5f, 0.08f}),
            Map.entry(Cosmetics.BACK, new float[] {0, 1.15f, -0.38f, 0.34f, 0.38f, 0.12f}), Map.entry(Cosmetics.HALO, new float[] {0, 2.15f, 0, 0.36f, 0.07f, 0.36f}),
            Map.entry(Cosmetics.HAT, new float[] {0, 1.98f, 0, 0.32f, 0.16f, 0.32f}), Map.entry(Cosmetics.FACE, new float[] {0, 1.62f, 0.32f, 0.22f, 0.14f, 0.05f}),
            Map.entry(Cosmetics.NECK, new float[] {0, 1.40f, 0.16f, 0.20f, 0.10f, 0.08f}), Map.entry(Cosmetics.SHIRT, new float[] {0, 1.10f, 0, 0.42f, 0.34f, 0.26f}),
            Map.entry(Cosmetics.PANTS, new float[] {0, 0.52f, 0, 0.26f, 0.32f, 0.22f}), Map.entry(Cosmetics.SHOES, new float[] {0, 0.10f, 0, 0.27f, 0.08f, 0.27f}),
            Map.entry(Cosmetics.HANDS, new float[] {0, 0.78f, 0.05f, 0.44f, 0.12f, 0.12f}), Map.entry(Cosmetics.AURA, new float[] {0, 0.25f, 0, 0.85f, 0.28f, 0.85f}),
            Map.entry(Cosmetics.PET, new float[] {0, 0.25f, 0, 0.28f, 0.22f, 0.28f}));
    /** The item in a hand, as others see it. */
    private static final float[] HELD = {0.38f, 0.95f, 0.45f, 0.14f, 0.36f, 0.24f};
    /** One speck every so many ticks. */
    private static final int EVERY = 4;

    private ForgeSpecks() {
    }

    /**
     * One tick of one thing's specks. x, y, z: the player's feet (a pet: its own); yaw: where the body faces (degrees, the
     * game's); time: the world's ticks. left: held in the left hand.
     */
    public static void worn(Forge.Mark mark, String slot, double x, double y, double z, float yaw, boolean left, long time) {
        if (mark == null || mark.specks() == null || Math.floorMod(time + slot.hashCode(), EVERY) != 0) return;
        float[] at = PLACES.get(slot);
        if (at == null) at = HELD;
        Random r = Fx.random();
        double a = Math.toRadians(yaw), sin = Math.sin(a), cos = Math.cos(a);
        double side = at[0] * (left ? -1 : 1) + spread(r) * at[3], up = at[1] + spread(r) * at[4], front = at[2] + spread(r) * at[5];
        // facing yaw: forward is (−sin, cos), to the right (−cos, −sin)
        spawn(mark, x - cos * side - sin * front, y + up, z - sin * side + cos * front, 1, r);
    }

    /** … of the item in one's own hand, seen in first person: where it is on the screen. The camera and where it looks. */
    public static void firstPerson(Forge.Mark mark, double x, double y, double z, float yaw, float pitch, boolean left, long time) {
        if (mark == null || mark.specks() == null || Math.floorMod(time, EVERY) != 0) return;
        Random r = Fx.random();
        double a = Math.toRadians(yaw), p = Math.toRadians(pitch);
        double fx = -Math.sin(a) * Math.cos(p), fy = -Math.sin(p), fz = Math.cos(a) * Math.cos(p), rx = -Math.cos(a), rz = -Math.sin(a);
        double ux = -rz * fy, uy = rz * fx - rx * fz, uz = rx * fy;
        double side = (0.62 + 0.16 * spread(r)) * (left ? -1 : 1), up = -0.16 + 0.30 * spread(r), front = 1.05 + 0.10 * spread(r);
        spawn(mark, x + fx * front + rx * side - ux * up, y + fy * front - uy * up, z + fz * front + rz * side - uz * up, 0.45f, r);
    }

    private static double spread(Random r) {
        return r.nextDouble() * 2 - 1;
    }

    /** The colour the specks have when the thing has no colour of its own. */
    private static int own(String specks) {
        return switch (specks) {
            case "snow" -> 0xDDF3FF;
            case "hearts" -> 0xFF5C8A;
            case "stars" -> 0xFFE27A;
            case "bubbles" -> 0x9ADCFF;
            case "leaves" -> 0x7BD64A;
            case "notes" -> 0xB98CFF;
            case "embers" -> 0xFF7A1A;
            case "petals" -> 0xFF9CCB;
            case "bolts" -> 0x8FD0FF;
            case "skulls" -> 0xE8E2D4;
            case "crowns" -> 0xFFC93C;
            case "hammers" -> 0xFF9A3C;
            case "souls" -> 0x5CF0E0;
            default -> 0xFFC24A;
        };
    }

    private static void spawn(Forge.Mark mark, double x, double y, double z, float size, Random r) {
        int c = mark.glow() >= 0 ? mark.light(System.currentTimeMillis()) : mark.color() >= 0 ? mark.color() : own(mark.specks()), light = Fx.mix(c, 0xFFFFFF, 0.55f);
        double dx = spread(r) * 0.10 * size, dz = spread(r) * 0.10 * size;
        int p;
        switch (mark.specks()) {
            case "snow" -> {
                p = Fx.spawn(Fx.FLAKE, x, y, z, dx, -0.30 * size, dz, (0.055f + r.nextFloat() * 0.03f) * size, 1.5f, light, c);
                Fx.tune(p, 0.05f, 0.4f, 1.2f, -0.2f);
            }
            case "hearts" -> {
                p = Fx.spawn(Fx.HEART, x, y, z, dx, 0.34 * size, dz, (0.075f + r.nextFloat() * 0.03f) * size, 1.2f, light, c);
                Fx.tune(p, 0, 0.5f, 0, 0.1f);
            }
            case "stars" -> {
                p = Fx.spawn(Fx.STAR, x, y, z, dx, 0.10 * size, dz, (0.085f + r.nextFloat() * 0.05f) * size, 0.9f, 0xFFFFFF, c);
                Fx.tune(p, 0, 0.3f, 1.4f, 0);
            }
            case "bubbles" -> {
                p = Fx.spawn(Fx.RINGLET, x, y, z, dx, 0.42 * size, dz, (0.05f + r.nextFloat() * 0.05f) * size, 1.3f, light, c);
                Fx.tune(p, -0.1f, 0.3f, 0, 0.35f);
            }
            case "leaves" -> {
                p = Fx.spawn(Fx.PETAL, x, y, z, dx * 2.4, -0.24 * size, dz * 2.4, (0.07f + r.nextFloat() * 0.03f) * size, 1.7f, light, c);
                Fx.tune(p, 0.08f, 0.5f, 2.6f, -0.1f);
            }
            case "notes" -> {
                p = Fx.spawn(Fx.NOTE, x, y, z, dx, 0.36 * size, dz, (0.085f + r.nextFloat() * 0.03f) * size, 1.2f, light, c);
                Fx.tune(p, 0, 0.5f, 0, 0);
            }
            case "embers" -> {
                p = Fx.spawn(Fx.SPECK, x, y, z, dx * 1.6, (0.45 + 0.3 * r.nextDouble()) * size, dz * 1.6, (0.045f + r.nextFloat() * 0.035f) * size, 1.1f, light, c);
                Fx.tune(p, -0.25f, 0.5f, 0, -0.8f);
            }
            case "petals" -> {
                p = Fx.spawn(Fx.PETAL, x, y, z, dx * 3, -0.20 * size, dz * 3, (0.085f + r.nextFloat() * 0.03f) * size, 1.9f, light, c);
                Fx.tune(p, 0.05f, 0.5f, 2.0f, -0.1f);
            }
            case "bolts" -> {
                p = Fx.spawn(Fx.SPARK, x, y, z, dx * 1.5, 0.16 * size, dz * 1.5, (0.095f + r.nextFloat() * 0.035f) * size, 0.55f, 0xFFFFFF, c);
                Fx.tune(p, 0, 0.6f, 0, 0.1f);
            }
            case "skulls", "crowns", "hammers" -> {
                byte sign = mark.specks().equals("skulls") ? Fx.SKULL : mark.specks().equals("crowns") ? Fx.CROWN : Fx.HAMMER;
                p = Fx.spawn(sign, x, y, z, dx, 0.30 * size, dz, (0.085f + r.nextFloat() * 0.03f) * size, 1.3f, light, c);
                Fx.tune(p, 0, 0.5f, 0, 0);
            }
            case "souls" -> {
                p = Fx.spawn(Fx.SOUL, x, y, z, dx * 1.4, 0.46 * size, dz * 1.4, (0.085f + r.nextFloat() * 0.035f) * size, 1.6f, light, c);
                Fx.tune(p, -0.1f, 0.6f, 0, -0.3f);
            }
            default -> {
                p = Fx.spawn(Fx.SPECK, x, y, z, dx * 5, (0.5 + 0.5 * r.nextDouble()) * size, dz * 5, (0.04f + r.nextFloat() * 0.03f) * size, 0.75f, 0xFFFFFF, c);
                Fx.tune(p, 1.8f * size, 0.6f, 0, -0.6f);
            }
        }
    }

    // ───────────── a trail in a colour of its own ─────────────

    /** The kinds of the game's particles whose colour the trail says itself. */
    private static final List<String> COLOURED = List.of("dust");

    /** Hands a trail's particle on in the picked colour: dust as dust, everything else as a shape of ours. */
    public static Trails.Spawner trail(int color, Trails.Spawner game) {
        return (type, x, y, z, c, size, vx, vy, vz) -> {
            int own = ForgeColor.apply(0xFF000000 | c, color) & 0xFFFFFF;
            if (COLOURED.contains(type)) {
                game.spawn(type, x, y, z, own, size, vx, vy, vz);
                return;
            }
            Random r = Fx.random();
            int light = Fx.mix(color, 0xFFFFFF, 0.5f), p;
            switch (type) {
                case "heart" -> {
                    p = Fx.spawn(Fx.HEART, x, y, z, 0, 0.35, 0, 0.10f, 1.1f, light, color);
                    Fx.tune(p, 0, 0.4f, 0, 0);
                }
                case "note" -> {
                    p = Fx.spawn(Fx.NOTE, x, y, z, 0, 0.35, 0, 0.11f, 1.1f, light, color);
                    Fx.tune(p, 0, 0.4f, 0, 0);
                }
                case "snowflake", "white_ash" -> {
                    p = Fx.spawn(Fx.FLAKE, x, y, z, spread(r) * 0.15, -0.12, spread(r) * 0.15, 0.07f, 1.5f, light, color);
                    Fx.tune(p, 0.03f, 0.4f, 1, -0.2f);
                }
                case "cherry" -> {
                    p = Fx.spawn(Fx.PETAL, x, y, z, spread(r) * 0.3, -0.25, spread(r) * 0.3, 0.08f, 1.6f, light, color);
                    Fx.tune(p, 0.05f, 0.4f, 2.4f, 0);
                }
                case "flame", "small_flame" -> {
                    p = Fx.spawn(Fx.SPECK, x, y, z, 0, 0.5, 0, type.equals("flame") ? 0.09f : 0.06f, 0.8f, light, color);
                    Fx.tune(p, -0.4f, 0.4f, 0, -0.85f);
                }
                default -> {
                    p = Fx.spawn(Fx.STAR, x, y, z, vx * 8, 0.15 + vy * 4, vz * 8, 0.10f, 1.0f, 0xFFFFFF, color);
                    Fx.tune(p, 0, 0.6f, 1.2f, -0.2f);
                }
            }
        };
    }

    // ───────────── the mask of the soft shell ─────────────

    /**
     * The white, soft-edged picture a glowing thing's shell is drawn with ({@link ItemMesh#shell}): as see-through as the
     * thing's own texture, softened – every face for itself, so nothing of the neighbour on the sheet shines in.
     */
    public static int[] mask(int[] argb, int w, int h, List<float[]> quads) {
        float[] out = new float[w * h];
        int s = Cosmetics.STRIDE;
        boolean[] done = new boolean[w * h];
        for (float[] q : quads) {
            for (int f = 0; f + 4 * s <= q.length; f += 4 * s) {
                float u0 = 9, v0 = 9, u1 = -9, v1 = -9;
                for (int i = 0; i < 4; i++) {
                    u0 = Math.min(u0, q[f + i * s + 3]);
                    u1 = Math.max(u1, q[f + i * s + 3]);
                    v0 = Math.min(v0, q[f + i * s + 4]);
                    v1 = Math.max(v1, q[f + i * s + 4]);
                }
                int x0 = Math.max(0, Math.round(u0 * w)), x1 = Math.min(w, Math.round(u1 * w)), y0 = Math.max(0, Math.round(v0 * h)), y1 = Math.min(h, Math.round(v1 * h));
                if (x1 <= x0 || y1 <= y0 || done[y0 * w + x0] && done[(y1 - 1) * w + x1 - 1]) continue;
                int r = Math.max(1, Math.min(4, Math.min(x1 - x0, y1 - y0) / 8));
                for (int y = y0; y < y1; y++) {
                    for (int x = x0; x < x1; x++) {
                        float sum = 0, n = 0;
                        for (int j = -r; j <= r; j++) {
                            for (int i = -r; i <= r; i++) {
                                int px = Math.max(x0, Math.min(x1 - 1, x + i)), py = Math.max(y0, Math.min(y1 - 1, y + j));
                                float k = 1f / (1 + i * i + j * j);
                                sum += k * (argb[py * w + px] >>> 24) / 255f;
                                n += k;
                            }
                        }
                        out[y * w + x] = Math.max(out[y * w + x], sum / n);
                        done[y * w + x] = true;
                    }
                }
            }
        }
        int[] px = new int[w * h];
        for (int i = 0; i < px.length; i++) px[i] = Math.round(Math.min(1, out[i]) * 255) << 24 | 0xFFFFFF;
        return px;
    }
}
