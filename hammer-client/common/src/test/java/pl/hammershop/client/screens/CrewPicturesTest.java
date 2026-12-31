package pl.hammershop.client.screens;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import pl.hammershop.client.Hammer;
import pl.hammershop.client.core.Duo;
import pl.hammershop.client.core.Emotes;
import pl.hammershop.client.preview.FakePlatform;
import pl.hammershop.client.preview.Java2DGfx;
import pl.hammershop.client.ui.Draw;

import java.io.File;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;

/** „Emotki dla ekipy” to look at: build/preview/C-*.png. */
class CrewPicturesTest {
    private static final String ANNA = "b".repeat(32);
    @TempDir
    Path dir;

    private static String answer(String key, String json) {
        return "{\"emotes\":{},\"" + key + "\":" + json.replace('\'', '"') + "}";
    }

    /** The three emotes of a crew of four, seven moments each, and the page of the wheel with the card on the screen. */
    @Test
    void pictures() throws Exception {
        FakePlatform p = new FakePlatform(Files.createDirectories(dir.resolve("config")));
        Hammer.init(p);
        p.inWorld = true;
        File out = new File(System.getProperty("hammer.preview.dir", "build/preview"));
        out.mkdirs();
        Java2DGfx g = new Java2DGfx(1400, 660, 2);
        Draw d = new Draw(g);
        d.rrect(0, 0, 700, 330, 0, 0xFF4A4454);
        float[] pose = new float[Emotes.SIZE];
        EmoteFigure.Look look = EmotesScreen.PLUS_LOOK;
        for (int row = 0; row < 3; row++) {
            String id = Emotes.CREW.get(row);
            int n = 4;
            double r0 = Duo.circle(id, n) + 0.5;
            for (int k = 0; k < 7; k++) {
                float t = Emotes.length(id) / 1000f * (0.12f + 0.12f * k);
                float cx = 50 + k * 100, cy = 62 + row * 108, tall = 44, block = tall / 1.9f;
                Integer[] order = {0, 1, 2, 3};
                java.util.Arrays.sort(order, java.util.Comparator.comparingDouble(i -> Math.cos(i * Math.PI * 2 / n + 0.6)));
                for (int i : order) {
                    double a = i * Math.PI * 2 / n + 0.6;
                    Emotes.pose(id, t, i, n, pose);
                    pose[Emotes.STEP] = (Float.isNaN(pose[Emotes.STEP]) ? 0 : pose[Emotes.STEP]) * Duo.reach(id, r0, n);
                    float yaw = (float) -Math.atan2(-Math.sin(a), -Math.cos(a));
                    EmoteFigure.draw(d, pose, cx + (float) (Math.sin(a) * r0 * block), cy + (float) (Math.cos(a) * r0 * block * 0.45), tall, yaw, look, 1);
                }
            }
        }
        g.save(new File(out, "C-ekipa.png"));
        g = new Java2DGfx(1366, 768, 2);
        p.shown = new EmotesScreen(Emotes.crewPage());
        for (int i = 0; i < 4; i++) { Hammer.renderScreen(p.shown, g, 683 / 2f, 110); Thread.sleep(180); }
        g.save(new File(out, "C-kolo.png"));
        long now = System.currentTimeMillis();
        Emotes.accept(List.of(), answer("invite", "{'from':'" + ANNA + "','emote':'teamwave','ago':3500,'left':5000}"), now, "");
        g = new Java2DGfx(800, 200, 2);
        Duo.render(new Draw(g), 400, 100);
        g.save(new File(out, "C-karta1.png"));
        Emotes.accept(List.of(), answer("crew", "{'from':'" + ANNA + "','emote':'teamwave','joined':3,'asked':5,'in':6000}"), now - 2000, "");
        g = new Java2DGfx(800, 200, 2);
        Duo.render(new Draw(g), 400, 100);
        g.save(new File(out, "C-karta2.png"));
    }
}
