package pl.hammershop.client.core;

/**
 * „W drodze”: the things round the boat a player steers and on the horse they ride ({@link Cosmetics#BOAT},
 * {@link Cosmetics#HORSE}). Models like everything a player wears, only they stand in the vehicle's own space and go wherever
 * the game draws it: its place, its turn, a boat's rocking when it is hit or a column of bubbles lifts it, a horse that
 * rears up. This is only the arithmetic – the numbers of the game's own renderers (BoatRenderer, the equine models) –, the
 * version layer (RideRenderer) finds the vehicles and hands the faces to the game.
 *
 * <p>Nothing but the picture: the boat's and the horse's size, speed and hit box are the game's, nothing is sent to its server,
 * a wall hides the things as it hides the boat, and who is invisible has none (they would say who sits there).
 */
public final class Rides {
    /** Further from the camera than this (blocks) nothing is drawn. */
    public static final double RANGE = 96;
    /** The middle of a boat's model over the water line of the boat, and the ground under a horse's model (blocks). */
    private static final float BOAT_UP = 0.375f, HORSE_GROUND = 1.501f;
    /** Where a horse's body turns when it rears (pixels of its model). */
    private static final float[] HIP = {0, 11, 5};

    private Rides() {
    }

    /** How big the game draws this animal's model; 0 for everything our things do not fit (llamas, camels, striders …). */
    public static float size(String animal) {
        if (animal == null) return 0;
        return switch (animal) {
            case "horse" -> 1.1f;
            case "skeleton_horse", "zombie_horse" -> 1;
            case "donkey" -> 0.87f;
            case "mule" -> 0.92f;
            default -> 0;
        };
    }

    /**
     * From the space of a boat's things to the place of the boat, seen from its position in the world (column after column).
     * yaw: where it looks (degrees); hurt: ticks since it was hit, still to go (0 = none), damage, way: how hard and to which side
     * it rocks; bubbles: the angle a column of bubbles tips it by (degrees).
     */
    public static float[] boat(float yaw, float hurt, float damage, float way, float bubbles, float[] out) {
        still(out);
        Cosmetics.translate(out, 0, BOAT_UP, 0);
        Cosmetics.rotate(out, 0, (float) Math.toRadians(180 - yaw), 0);
        if (hurt > 0) Cosmetics.rotate(out, (float) Math.toRadians(Math.sin(hurt) * hurt * Math.max(0, damage) / 10 * way), 0, 0);
        if (Math.abs(bubbles) > 1e-4f) lean(out, (float) Math.toRadians(bubbles));
        Cosmetics.scale(out, -1, -1, 1);
        return out;
    }

    /** … of a horse's things: yaw: where its body looks, size: {@link #size} (and what a server made of it), rears: 0 … 1 on its hind legs. */
    public static float[] horse(float yaw, float size, float rears, float[] out) {
        still(out);
        Cosmetics.rotate(out, 0, (float) Math.toRadians(180 - yaw), 0);
        Cosmetics.scale(out, -size, -size, size);
        Cosmetics.translate(out, 0, -HORSE_GROUND, 0);
        if (rears > 0) {
            Cosmetics.translate(out, HIP[0] / 16, HIP[1] / 16, HIP[2] / 16);
            Cosmetics.rotate(out, (float) (-Math.PI / 4 * Math.min(1, rears)), 0, 0);
            Cosmetics.translate(out, -HIP[0] / 16, -HIP[1] / 16, -HIP[2] / 16);
        }
        return out;
    }

    private static void still(float[] m) {
        java.util.Arrays.fill(m, 0, 16, 0);
        m[0] = m[5] = m[10] = m[15] = 1;
    }

    /** m = m · a turn about the axis (1, 0, 1), as the game tips a boat over bubbles. */
    private static void lean(float[] m, float angle) {
        float c = (float) Math.cos(angle), s = (float) (Math.sin(angle) / Math.sqrt(2)), h = (1 - c) / 2;
        float[] r = {c + h, s, h, -s, c, s, h, -s, c + h}; // (column after column)
        for (int row = 0; row < 4; row++) {
            float x = m[row], y = m[4 + row], z = m[8 + row];
            for (int col = 0; col < 3; col++) m[4 * col + row] = x * r[3 * col] + y * r[3 * col + 1] + z * r[3 * col + 2];
        }
    }
}
