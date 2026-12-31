package pl.hammershop.client.core;

import com.google.gson.JsonObject;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import pl.hammershop.client.Hammer;
import pl.hammershop.client.preview.FakePlatform;

import java.nio.file.Files;
import java.nio.file.Path;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** „Pełny ekran bez ramki”: one switch, two doors – the last pick counts, here or in the launcher. */
class WindowFrameTest {
    @TempDir
    Path dir;

    @BeforeEach
    void fresh() {
        Hammer.init(new FakePlatform(dir));
    }

    private static JsonObject order(Object at, Object on) {
        JsonObject o = new JsonObject();
        if (at instanceof Number n) o.addProperty("at", n);
        if (at instanceof String s) o.addProperty("at", s);
        if (on instanceof Boolean b) o.addProperty("on", b);
        if (on instanceof String s) o.addProperty("on", s);
        return o;
    }

    @Test
    void pickedHereTheLauncherHearsIt() throws Exception {
        assertFalse(WindowFrame.on(), "full screen stays as the game does it until somebody picks this");
        WindowFrame.pick(true);
        assertTrue(WindowFrame.on() && WindowFrame.shown());
        String told = new String(Files.readAllBytes(Hammer.config().directory().resolve(WindowFrame.FILE)), java.nio.charset.StandardCharsets.UTF_8);
        assertEquals("{\"at\":" + Hammer.config().borderlessAt + ",\"on\":true}", told);
        long first = Hammer.config().borderlessAt;
        WindowFrame.pick(false);
        assertFalse(WindowFrame.on());
        assertTrue(Hammer.config().borderlessAt > first, "later even within one millisecond");
    }

    @Test
    void theLaterPickCounts() {
        Config c = Hammer.config();
        assertTrue(WindowFrame.read(c, order(100, true)));
        assertTrue(c.borderless);
        assertFalse(WindowFrame.read(c, order(100, false)), "the same order twice is no news");
        assertFalse(WindowFrame.read(c, order(50, false)), "an older one");
        assertTrue(c.borderless);
        for (JsonObject bad : new JsonObject[] {order(null, true), order("200", true), order(200, "on"), order(200, null), new JsonObject()}) assertFalse(WindowFrame.read(c, bad));
        assertFalse(WindowFrame.read(c, null));
        assertTrue(WindowFrame.read(c, order(200, false)), "switched off is an order too");
        assertFalse(c.borderless);
    }
}
