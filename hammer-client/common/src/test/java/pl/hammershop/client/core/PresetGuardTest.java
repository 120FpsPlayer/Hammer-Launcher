package pl.hammershop.client.core;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;

/** A graphics preset of the game changes how it looks, not how far the player sees – and on a card inside the processor nothing heavy. */
class PresetGuardTest {
    private final PresetGuard guard = new PresetGuard();

    private Object view(int now, int next) {
        return guard.keep(PresetGuard.VIEW, false, now, next);
    }

    @Test
    void neverBeyondWhatThePlayerHad() {
        assertEquals(12, view(12, 32), "„Bajeczna” leaves 12 chunks alone");
        assertEquals(12, view(12, 16));
        assertEquals(8, view(12, 8), "„Szybka” may bring it down");
        assertEquals(12, view(8, 16), "and „Dokładna” gives the player's own back");
        assertEquals(12, view(12, 32), "the same once more at the next start");
    }

    @Test
    void whatIsSetByHandIsThePlayersOwn() {
        assertEquals(8, view(12, 8));
        assertEquals(20, view(20, 32), "moved to 20 by hand after the preset");
        assertEquals(16, view(20, 16));
        assertEquals(6, view(6, 32), "moved to 6 by hand");
        assertEquals(5, guard.keep(PresetGuard.SIMULATION, false, 5, 12), "each distance for itself");
    }

    @Test
    void aCardInsideTheProcessorKeepsItsTexturesAndNoHeavyWater() {
        assertEquals(false, guard.keep(PresetGuard.TRANSPARENCY, true, false, true));
        assertEquals(true, guard.keep(PresetGuard.TRANSPARENCY, true, true, true), "switched on by hand: it stays");
        assertEquals(false, guard.keep(PresetGuard.TRANSPARENCY, true, true, false), "off is always fine");
        assertEquals(2, guard.keep(PresetGuard.TEXTURES, true, 2, 4));
        // a real card gets all of the preset
        assertEquals(true, guard.keep(PresetGuard.TRANSPARENCY, false, false, true));
        assertEquals(4, guard.keep(PresetGuard.TEXTURES, false, 2, 4));
    }

    @Test
    void anythingElsePassesThrough() {
        assertEquals("x", guard.keep(PresetGuard.VIEW, true, 12, "x"));
        assertEquals(5, guard.keep(PresetGuard.VIEW, true, null, 5));
        assertEquals(1.25, guard.keep("entityDistanceScaling", true, 1.0, 1.25));
    }
}
