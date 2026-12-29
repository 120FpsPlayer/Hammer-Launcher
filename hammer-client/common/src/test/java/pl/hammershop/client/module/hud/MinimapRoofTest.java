package pl.hammershop.client.module.hud;

import org.junit.jupiter.api.Test;
import pl.hammershop.client.api.Platform;
import pl.hammershop.client.core.CaveSight;
import pl.hammershop.client.preview.FakePlatform;

import java.nio.file.Path;

import static org.junit.jupiter.api.Assertions.assertEquals;

/** The minimap in the Nether: rock and what is hidden in it are painted the same – one plain colour. */
class MinimapRoofTest {
    @Test
    void rockAndWhatItHidesLookTheSame() {
        FakePlatform p = new FakePlatform(Path.of("."));
        // a room of 9 × 9; at (20, 0) ore in the rock, round (30, 0) a closed cave
        p.land = (x, y, z) -> {
            boolean room = Math.abs(x) < 5 && Math.abs(z) < 5 && y >= 60 && y < 64;
            boolean closed = Math.abs(x - 30) < 5 && Math.abs(z) < 5 && y >= 60 && y < 64;
            if (room || closed) return Platform.OPEN;
            return Platform.SOLID | (x == 20 && z == 0 ? 0x191919 : 0x700200);
        };
        CaveSight s = CaveSight.shared();
        s.look(p, "minimap-roof-test", 0.5, 60, 0.5);
        for (int i = 0; i < 100_000 && !s.searched(0, 0); i++) s.look(p, "minimap-roof-test", 0.5, 60, 0.5);
        assertEquals(59L << 32 | 0x700200, Minimap.underRoof(s, 0, 0));
        assertEquals(Minimap.ROCK, Minimap.underRoof(s, 10, 0));
        assertEquals(Minimap.ROCK, Minimap.underRoof(s, 20, 0));
        assertEquals(Minimap.ROCK, Minimap.underRoof(s, 30, 0));
        assertEquals(Long.MIN_VALUE, Minimap.underRoof(s, 5000, 0), "not looked at yet: nothing at all");
    }
}
