package pl.hammershop.client.core;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.*;

/** „Imię zwierzaka” ({@link PetNames}): how the words lie over a pet, that they face the camera, when they are not shown. */
class PetNamesTest {
    @Test
    void theLettersStandOverThePetInTheMiddle() {
        PetNames.Tag t = PetNames.tag("Pan Żbik!", null);
        assertSame(t, PetNames.tag("Pan Żbik!", null), "made once");
        assertEquals(8 * 4 * Cosmetics.STRIDE, t.letters().length, "eight letters, the space is empty");
        assertEquals(t.letters().length * 8, t.edge().length);
        float left = 9, right = -9, low = 9, high = -9;
        for (int i = 0; i < t.letters().length; i += Cosmetics.STRIDE) {
            left = Math.min(left, t.letters()[i]);
            right = Math.max(right, t.letters()[i]);
            low = Math.min(low, t.letters()[i + 1]);
            high = Math.max(high, t.letters()[i + 1]);
            assertTrue(t.letters()[i + 2] > t.edge()[i + 2], "the letters lie in front of their edge");
            assertTrue(t.letters()[i + 3] >= 0 && t.letters()[i + 3] <= 1 && t.letters()[i + 4] >= 0 && t.letters()[i + 4] <= 1);
        }
        assertEquals(0, (left + right) / 2, 0.02, "in the middle");
        assertTrue(low >= -0.01 && high <= PetNames.HEIGHT + 0.01, low + " " + high);
        assertEquals(t.width(), right - left, 0.04);
        // the front of a side is the one towards the camera (the game may not draw the back)
        float[] q = t.letters();
        int s = Cosmetics.STRIDE;
        assertTrue((q[s] - q[0]) * (q[2 * s + 1] - q[1]) - (q[s + 1] - q[1]) * (q[2 * s] - q[0]) > 0);
    }

    @Test
    void everyPetHasItOverItsHead() {
        for (Cosmetics.Item pet : Cosmetics.items()) {
            if (!Cosmetics.PET.equals(pet.slot)) continue;
            float over = PetNames.over(pet);
            assertTrue(over > 0.15f && over < 1.6f, pet.id + " " + over);
        }
    }

    @Test
    void itFacesTheCameraFromEverySide() {
        float[] m = new float[16];
        for (float yaw = -180; yaw <= 180; yaw += 30) {
            for (float pitch = -80; pitch <= 80; pitch += 20) {
                PetNames.face(1, 2, 3, yaw, pitch, m);
                double a = Math.toRadians(yaw), b = Math.toRadians(pitch);
                // the third column looks back at the camera
                assertEquals(Math.sin(a) * Math.cos(b), m[8], 1e-5);
                assertEquals(Math.sin(b), m[9], 1e-5);
                assertEquals(-Math.cos(a) * Math.cos(b), m[10], 1e-5);
                assertTrue(m[5] > 0, "upright");
                // no mirror: the first two make the third
                assertEquals(m[8], m[1] * m[6] - m[2] * m[5], 1e-5);
                assertEquals(m[9], m[2] * m[4] - m[0] * m[6], 1e-5);
                assertEquals(m[10], m[0] * m[5] - m[1] * m[4], 1e-5);
                assertEquals(1, m[4] * m[4] + m[5] * m[5] + m[6] * m[6], 1e-5);
                assertArrayEquals(new float[] {1, 2, 3, 1}, new float[] {m[12], m[13], m[14], m[15]});
            }
        }
    }

    @Test
    void farAwayItIsGoneAndAHiddenNickIsNotSaid() {
        assertEquals(1, PetNames.solid(3));
        assertEquals(1, PetNames.solid(17));
        assertEquals(0.5f, PetNames.solid(19.5), 1e-5);
        assertEquals(0, PetNames.solid(22));
        assertTrue(PetNames.secret("Pies Stevea", "Steve") && PetNames.secret("S_t_e_v_e", "steve") && !PetNames.secret("Reksio", "Steve") && !PetNames.secret("Reksio", null));
        assertFalse(PetNames.secret("Alek", "Al"), "too short to mean anything");
        assertNull(PetNames.of(null, true));
        assertNull(PetNames.of(new Forge.Mark(-1, -1, null, null), true));
        assertEquals(0xFFFFFF, PetNames.ink(-1));
        for (int c : new int[] {0xFF3B46, 0x5A6BFF, 0xA86BFF}) assertTrue(light(PetNames.ink(c)) > 2.5 * light(PetNames.rim(c)) + 60, Integer.toHexString(c));
    }

    private static double light(int c) {
        return 0.3 * (c >> 16 & 255) + 0.59 * (c >> 8 & 255) + 0.11 * (c & 255);
    }
}
