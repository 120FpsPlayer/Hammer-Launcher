package pl.hammershop.client.screens;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import pl.hammershop.client.Hammer;
import pl.hammershop.client.module.Modules;
import pl.hammershop.client.preview.FakePlatform;

import java.nio.file.Path;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;

/** „Tryb streamera” in Hammer's own windows: no server address in the panel's settings and the waypoints. */
class StreamerScreensTest {
    @Test
    void noAddressAnywhere(@TempDir Path dir) {
        Hammer.init(new FakePlatform(dir));
        assertEquals("mc.example.pl", ModMenuScreen.ellipsisHost("mc.example.pl"));
        assertEquals("a.pl, b.pl", ModMenuScreen.serverList(List.of("a.pl", "b.pl")));
        Modules.streamer.setEnabled(true);
        for (String s : List.of(ModMenuScreen.ellipsisHost("mc.example.pl"), ModMenuScreen.serverList(List.of("mc.example.pl", "b.pl")), Hammer.worldLabel("mc.example.pl"))) assertFalse(s.contains(".pl"), s);
        Modules.streamer.setEnabled(false);
    }
}
