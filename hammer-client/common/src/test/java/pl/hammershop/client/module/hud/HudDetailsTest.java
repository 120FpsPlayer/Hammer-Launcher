package pl.hammershop.client.module.hud;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import pl.hammershop.client.Hammer;
import pl.hammershop.client.core.Lang;
import pl.hammershop.client.module.Modules;
import pl.hammershop.client.preview.FakePlatform;

import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

class HudDetailsTest {
    @TempDir
    Path dir;
    private FakePlatform platform;

    @BeforeEach
    void start() {
        platform = new FakePlatform(dir);
        Hammer.init(platform);
    }

    /** „Tryb streamera”: the Nether portal's place and the chunk give the coordinates away just as XYZ does. */
    @Test
    void streamerModeCoversEveryCoordinate() {
        String hidden = Lang.t("streamer.hidden");
        List<String[]> open = new ArrayList<>(), covered = new ArrayList<>();
        new MoreHuds.Portal().lines(platform, false, open);
        new MoreHuds.Chunk().lines(platform, false, open);
        assertEquals("16 -43", open.get(0)[1]);
        Modules.streamer.setEnabled(true);
        new MoreHuds.Portal().lines(platform, false, covered);
        platform.dimension = "minecraft:the_nether";
        new MoreHuds.Portal().lines(platform, false, covered);
        new MoreHuds.Chunk().lines(platform, false, covered);
        for (int i = 0; i < 3; i++) assertEquals(hidden, covered.get(i)[1]);
        Modules.streamer.setEnabled(false);
    }

    /** „Minutnik” goes on through a change of the profile (a server can bring one along); switching the module off ends it. */
    @Test
    void theCountdownOutlivesAProfile() {
        ExtraHuds.TimerHud timer = Modules.timer;
        timer.setEnabled(true);
        timer.press();
        assertTrue(timer.countdown.running());
        String first = Hammer.config().profile, second = Hammer.config().addProfile("PvP", true);
        Hammer.switchProfile(second);
        Hammer.switchProfile(first);
        assertTrue(timer.countdown.running());
        timer.setEnabled(false);
        assertFalse(timer.countdown.set());
    }

    /** 0 ms is „no answer yet” right after joining, and a real ping on a server in the same house. */
    @Test
    void aServerNextDoorHasZeroPing() {
        PerfHuds.PingGraph graph = new PerfHuds.PingGraph();
        assertFalse(graph.known(-1, 1_000));
        assertFalse(graph.known(0, 2_000));
        assertFalse(graph.known(0, 20_000));
        assertTrue(graph.known(23, 25_000));
        assertFalse(graph.known(0, 26_000), "another server: from the start");
        assertTrue(graph.known(0, 26_000 + PerfHuds.PingGraph.ZERO_MS));
    }
}
