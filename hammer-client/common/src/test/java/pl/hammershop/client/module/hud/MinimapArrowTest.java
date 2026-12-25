package pl.hammershop.client.module.hud;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** The marker „you are here” on the minimap: always there, whatever the size, and pointing where the player looks. */
class MinimapArrowTest {
    private static final int ACCENT = 0xFFFF8A1F;

    /** The colour of the pixel (x, y) from the arrow's middle. */
    private static int at(int[] runs, int x, int y) {
        for (int i = 0; i < runs.length; i += 4) if (runs[i + 1] == y && x >= runs[i] && x < runs[i] + runs[i + 2]) return runs[i + 3];
        return 0;
    }

    @Test
    void pointsWhereThePlayerLooks() {
        for (float unit : new float[]{1, 1.7f, 2, 3, 3.2f}) {
            for (int yaw = 0; yaw < 360; yaw += 5) {
                int[] runs = Minimap.arrowOf(yaw, unit, ACCENT);
                assertEquals(ACCENT, at(runs, 0, 0), "the middle is the player's colour at " + yaw + "° × " + unit);
                double a = Math.toRadians(yaw);
                double fx = -Math.sin(a);
                double fz = Math.cos(a);
                double ahead = 0;
                double behind = 0;
                int white = 0;
                int dark = 0;
                for (int i = 0; i < runs.length; i += 4) {
                    for (int x = runs[i]; x < runs[i] + runs[i + 2]; x++) {
                        double along = (x + 0.5) * fx + (runs[i + 1] + 0.5) * fz;
                        ahead = Math.max(ahead, along);
                        behind = Math.max(behind, -along);
                    }
                    if (runs[i + 3] == 0xFFFFFFFF) white += runs[i + 2];
                    if (runs[i + 3] == 0xFF151515) dark += runs[i + 2];
                }
                assertTrue(ahead > behind, "the tip is ahead at " + yaw + "°");
                assertTrue(white > 8 * unit && dark > 8 * unit, "a white rim and a dark edge all round at " + yaw + "° × " + unit);
                assertTrue(runs.length / 4 <= 280, "few enough pieces to draw every frame: " + runs.length / 4);
            }
        }
    }
}
