package pl.hammershop.client.preview;

import static org.junit.jupiter.api.Assertions.assertTrue;

import java.awt.image.BufferedImage;
import java.util.Map;
import javax.imageio.ImageIO;
import org.junit.jupiter.api.Test;

/** ui.png is drawn smoothed, so a sprite's edge takes half of what lies beside it: nothing but empty space may (Draw.rrect, ring, glow…). */
class UiSheetTest {
    private static final Map<String, int[]> SPRITES = Map.of("disc", new int[] {160, 104, 64, 64}, "shadow", new int[] {64, 0, 96, 96},
            "glow", new int[] {160, 0, 96, 96}, "ring", new int[] {0, 96, 64, 64}, "check", new int[] {64, 96, 64, 64});

    @Test
    void nothingShinesIntoASprite() throws Exception {
        BufferedImage sheet;
        try (var in = UiSheetTest.class.getResourceAsStream("/assets/hammerclient/textures/ui.png")) {
            sheet = ImageIO.read(in);
        }
        SPRITES.forEach((name, r) -> {
            for (int y = r[1] - 1; y <= r[1] + r[3]; y++) {
                for (int x = r[0] - 1; x <= r[0] + r[2]; x++) {
                    boolean inside = x >= r[0] && x < r[0] + r[2] && y >= r[1] && y < r[1] + r[3];
                    if (inside || x < 0 || y < 0 || x >= sheet.getWidth() || y >= sheet.getHeight()) continue;
                    int alpha = sheet.getRGB(x, y) >>> 24;
                    assertTrue(alpha <= 8, name + ": " + alpha + " beside its edge at " + x + ", " + y);
                }
            }
        });
    }
}
