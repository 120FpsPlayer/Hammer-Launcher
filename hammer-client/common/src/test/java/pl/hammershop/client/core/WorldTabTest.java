package pl.hammershop.client.core;

import org.junit.jupiter.api.Test;
import pl.hammershop.client.module.Module;
import pl.hammershop.client.module.Modules;
import pl.hammershop.client.module.feature.Tweaks;
import pl.hammershop.client.module.feature.World;
import pl.hammershop.client.preview.FakePlatform;
import pl.hammershop.client.preview.Java2DGfx;
import pl.hammershop.client.screens.RainDrops;
import pl.hammershop.client.ui.Draw;

import java.time.LocalTime;
import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** The „Świat” tab: what is in it and the features that are only numbers (footprints, sky effects, fog colour …). */
class WorldTabTest {
    @Test
    void theWorldTabHoldsTheWorldModules() throws java.io.IOException {
        Modules.init(new FakePlatform(java.nio.file.Files.createTempDirectory("hammer-world")));
        Set<String> world = Modules.ALL.stream().filter(m -> m.category == Module.Category.WORLD).map(m -> m.id).collect(Collectors.toSet());
        for (String id : List.of("sky", "weather", "timechanger", "clouds", "fog", "skyfx", "ambience", "raindrops", "breath", "footprints", "landingwave", "blockanims", "wetworld")) {
            assertTrue(world.contains(id), id + " is in „Świat”");
        }
        for (String id : List.of("moods", "jumpring", "dissolve", "neongrid", "colorfilter")) assertTrue(world.contains(id), id + " is in „Świat”");
        for (String id : List.of("killfx", "hitfx", "swordtrail", "aura")) assertFalse(world.contains(id), id + " is a fight effect: „Wygląd”");
        assertFalse(world.contains("fullbright"), "fullbright stays in „Wygląd”");
    }

    @Test
    void timeLikeTheClockOnTheWall() {
        assertEquals(0, Tweaks.TimeChanger.clockTime(LocalTime.of(6, 0)), "6:00 is the game's sunrise");
        assertEquals(6000, Tweaks.TimeChanger.clockTime(LocalTime.of(12, 0)));
        assertEquals(12000, Tweaks.TimeChanger.clockTime(LocalTime.of(18, 0)));
        assertEquals(18000, Tweaks.TimeChanger.clockTime(LocalTime.of(0, 0)), "midnight");
        assertEquals(500, Tweaks.TimeChanger.clockTime(LocalTime.of(6, 30)));
        assertEquals(0, Tweaks.TimeChanger.clockTime(LocalTime.of(5, 59, 59)), "never 24000");
    }

    @Test
    void footprintsAlternateFeetAndFade() {
        Footprints.clear();
        float[] xyz = new float[480 * 8 * 3];
        int[] argb = new int[480 * 8];
        // walking south (yaw 0) along +z from (0, 64, 0)
        for (int i = 0; i <= 40; i++) Footprints.walk(1, 0, 64, i * 0.1, 0f, 0xEEEEEE, 1000 + i * 50L);
        int steps = Footprints.count();
        assertEquals(5, steps, "4 blocks walked: a print every 0.78");
        int v = Footprints.quads(3000, 20f, 0, 64, 0, 48, xyz, argb);
        assertEquals(steps * 8, v, "sole + heel per print");
        // the newest print is written first: feet alternate to the left (+x walking south) and to the right
        float firstX = (xyz[0] + xyz[6]) / 2, secondX = (xyz[8 * 3] + xyz[8 * 3 + 6]) / 2;
        assertTrue(firstX * secondX < 0, "left, right, left …");
        assertEquals(0.012f, xyz[1], 1e-4f, "a hair above the ground, relative to the camera");
        int alpha = argb[0] >>> 24;
        assertTrue(alpha > 100, "fresh prints are clear");
        Footprints.quads(1000 + 18_500, 20f, 0, 64, 0, 48, xyz, argb);
        assertTrue((argb[argb.length > 0 ? 8 * (steps - 1) : 0] >>> 24) < alpha, "fade near their end");
        assertEquals(0, Footprints.quads(3000, 20f, 0, 64, 500, 48, xyz, argb), "too far from the camera");
        // a block that keeps no prints still counts the stride, a jump starts it afresh, a teleport too
        Footprints.walk(2, 100, 64, 0, 0f, -1, 5000);
        Footprints.walk(2, 100, 64, 1, 0f, -1, 5050);
        assertEquals(steps, Footprints.count(), "hard ground: no print");
        Footprints.walk(2, 100, 64, 50, 0f, 0x806040, 5100);
        assertEquals(steps, Footprints.count(), "a teleport is no step");
        assertTrue(Footprints.active(10_000, 20f));
        assertFalse(Footprints.active(1000 + 20_001 + 2000, 20f), "all gone after their time");
        assertTrue(Footprints.soft("snow") && Footprints.soft("red_sand") && Footprints.soft("mud"));
        assertFalse(Footprints.soft("stone"));
        Footprints.clear();
    }

    @Test
    void skyEffectsShowAtTheRightTime() {
        Skies.Frame f = new Skies.Frame();
        // a meteor shower at midnight: some meteor within a minute
        boolean meteor = false;
        for (double s = 0; s < 60 && !meteor; s += 0.25) meteor = Skies.effects(f, true, s, 0.5f, 0f, 3, 0f, 0f);
        assertTrue(meteor, "shooting stars at night");
        for (double s = 0; s < 60; s += 0.25) assertFalse(Skies.effects(f, true, s, 0f, 0f, 3, 0f, 0f), "none at noon");
        for (double s = 0; s < 60; s += 0.25) assertFalse(Skies.effects(f, true, s, 0.5f, 1f, 3, 0f, 1f), "none in the rain");
        assertTrue(Skies.effects(f, true, 10, 0.5f, 0f, 0, 0f, 1f), "an aurora at night");
        assertFalse(Skies.effects(f, true, 10, 0f, 0f, 0, 0f, 1f), "no aurora by day");
        assertTrue(Skies.effects(f, true, 10, 0.08f, 0f, 0, 1f, 0f), "a rainbow by day");
        // a rainbow stands opposite the sun and above the horizon
        double sx = 0, sy = 0;
        for (int i = 0; i < f.vertices; i++) {
            sx += f.xyz[i * 3];
            sy += f.xyz[i * 3 + 1];
        }
        assertTrue(sx > 0, "afternoon sun in the west (−x): the rainbow in the east");
        assertTrue(sy > 0, "above the horizon");
        // written after a Hammer sky, in an order the game keeps
        assertTrue(Skies.frame("sky_starry", 10, 0.5f, 0f, true, f));
        int sky = f.vertices;
        assertTrue(Skies.effects(f, false, 10, 0.5f, 0f, 0, 0f, 1f));
        assertTrue(f.vertices > sky, "added to the sky");
        double last = Double.MAX_VALUE;
        for (int q = 0; q + 3 < f.vertices; q += 4) {
            double mx = (f.xyz[q * 3] + f.xyz[(q + 2) * 3]) / 2, my = (f.xyz[q * 3 + 1] + f.xyz[(q + 2) * 3 + 1]) / 2, mz = (f.xyz[q * 3 + 2] + f.xyz[(q + 2) * 3 + 2]) / 2;
            double d = Math.sqrt(mx * mx + my * my + mz * mz);
            assertTrue(d < last, "quad " + q / 4 + " sorts behind the one before it");
            last = d;
        }
    }

    @Test
    void ownFogColourFollowsTheGamesBrightness() {
        int day = World.Fog.shade(0xFFFFFF, 0xC0D8FF), night = World.Fog.shade(0xFFFFFF, 0x0A0C14);
        assertTrue((night & 255) < 40, "a white mist stays dark at night");
        assertTrue((day & 255) > 200, "and bright by day");
        int red = World.Fog.shade(0xFF2020, 0x808080);
        assertTrue((red >> 16 & 255) > (red & 255) * 3, "keeps its own hue");
        float[] tinted = World.Clouds.tinted(0.5f, 0.5f, 0.5f, 0xFFFF8000);
        assertEquals(0.5f, tinted[0], 1e-6f);
        assertEquals(0.5f * 128 / 255f, tinted[1], 1e-6f);
        assertEquals(0f, tinted[2], 1e-6f);
    }

    @Test
    void raindropsComeWithTheRainAndGo() throws InterruptedException {
        RainDrops drops = new RainDrops();
        Draw d = new Draw(new Java2DGfx(320, 180, 1));
        for (int i = 0; i < 30; i++) {
            drops.render(d, 320, 180, 0f, 0f, 1f, 1f);
            Thread.sleep(5);
        }
        assertEquals(0, drops.alive(), "dry: nothing");
        for (int i = 0; i < 40; i++) {
            drops.render(d, 320, 180, 1f, 0f, 1f, 2f);
            Thread.sleep(10);
        }
        assertTrue(drops.alive() > 0, "rain lands on the screen");
        drops.clear();
        assertEquals(0, drops.alive());
    }
}
