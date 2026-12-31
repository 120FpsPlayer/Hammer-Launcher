package pl.hammershop.client.core;

import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.List;
import java.util.Random;

import static org.junit.jupiter.api.Assertions.*;

/**
 * The nine big emotes of 30 December – somersaults, a windmill on the floor, things that come out of smoke: the figure touches the
 * ground with whatever is lowest of it and never goes through it, nothing jumps, every round ends where it began, and what is
 * held and what flies about belongs to the moment of the pose.
 */
class BigEmotesTest {
    private static final List<String> NEW = List.of("backflip", "breakdance", "hero", "meditate", "dj", "rich", "trophy", "boom", "magic");
    /** Those that roll over or leave the ground: here the ground is where the figure is lowest. */
    private static final List<String> GROUNDED = List.of("backflip", "breakdance", "hero", "rich", "trophy", "boom", "magic", "laugh", "kick");

    private record Speck(String type, float t, double x, double y, double z) {
    }

    private static float[] rig(String id, float t) {
        float[] pose = new float[Emotes.SIZE], rig = new float[EmoteRig.SIZE];
        Emotes.pose(id, t, pose);
        EmoteRig.stand(rig);
        EmoteRig.apply(pose, rig);
        return rig;
    }

    /** The end of an arm or a leg (ten pixels from its joint): joint + Rz · Ry · Rx · (0, 10, 0). */
    private static float[] tip(float[] r, int at) {
        double y = 10 * Math.cos(r[at + 3]), z = 10 * Math.sin(r[at + 3]);
        double x = Math.sin(r[at + 4]) * z, back = Math.cos(r[at + 4]) * z;
        return new float[] {(float) (r[at] + Math.cos(r[at + 5]) * x - Math.sin(r[at + 5]) * y), (float) (r[at + 1] + Math.sin(r[at + 5]) * x + Math.cos(r[at + 5]) * y), (float) (r[at + 2] + back)};
    }

    /** Everything an emote throws about; the player stands at (0, 0, 0) and looks along +z. */
    private static List<Speck> specks(String id) {
        List<Speck> all = new ArrayList<>();
        Random rnd = new Random(3);
        for (int tick = 0; tick * 0.05f <= Emotes.length(id) / 1000f; tick++) {
            float t = tick * 0.05f;
            EmoteEffects.tick(id, t, 0, 0, 0, 0, rnd, (type, x, y, z, color, size, vx, vy, vz) -> {
                assertTrue(Double.isFinite(x + y + z + vx + vy + vz), id);
                all.add(new Speck(type, t, x, y, z));
            });
        }
        return all;
    }

    @Test
    void theyStandAtTheEndOfTheList() {
        int from = Emotes.IDS.indexOf("backflip");
        assertEquals(NEW, Emotes.IDS.subList(from, from + NEW.size()), "older clients and the website know the list by its order");
        assertEquals("chicken", Emotes.IDS.get(from - 1));
        assertEquals(List.of("trumpet", "drums"), Emotes.IDS.subList(from + NEW.size(), Emotes.IDS.size()), "the instruments came after them");
        for (String id : NEW) assertFalse(Emotes.free(id) || Emotes.duo(id) || Emotes.SEASON.contains(id), id);
    }

    @Test
    void theLowestPointOfAFigure() {
        float[] rig = new float[EmoteRig.SIZE], pose = new float[Emotes.SIZE];
        EmoteRig.stand(rig);
        assertEquals(EmoteRig.GROUND, EmoteRig.lowest(rig), 1e-4);
        java.util.Arrays.fill(pose, 0, Emotes.BEND, Float.NaN);
        pose[Emotes.WEIGHT] = 1;
        // on its back: half the head is lower than the back; the front of the figure looks up
        pose[Emotes.FLIP] = (float) -Math.PI / 2;
        EmoteRig.apply(pose, rig);
        assertEquals(12 + 4, EmoteRig.lowest(rig), 1e-3);
        assertEquals(12, rig[EmoteRig.HEAD + 2], 1e-3, "the head behind");
        // on its head: 20 pixels from the hips down to the top of the head
        EmoteRig.stand(rig);
        pose[Emotes.FLIP] = (float) -Math.PI;
        EmoteRig.apply(pose, rig);
        assertEquals(12 + 20, EmoteRig.lowest(rig), 1e-3);
        // once over and round its spine: standing again
        EmoteRig.stand(rig);
        pose[Emotes.FLIP] = (float) (-2 * Math.PI);
        pose[Emotes.TWIST] = (float) (2 * Math.PI);
        EmoteRig.apply(pose, rig);
        assertEquals(EmoteRig.GROUND, EmoteRig.lowest(rig), 1e-3);
        // sideways the head goes to the player's left
        EmoteRig.stand(rig);
        pose[Emotes.FLIP] = pose[Emotes.TWIST] = 0;
        pose[Emotes.ROLL] = 0.5f;
        EmoteRig.apply(pose, rig);
        assertTrue(rig[EmoteRig.HEAD] > 3);
    }

    @Test
    void nobodySinksJumpsOrSpinsBack() {
        float[] pose = new float[Emotes.SIZE];
        List<String> all = new ArrayList<>(NEW);
        all.addAll(List.of("laugh", "kick", "salute", "point", "wave"));
        for (String id : all) {
            float len = Emotes.length(id) / 1000f;
            float[] last = null;
            boolean over = false;
            for (float t = 0; t <= len; t += 1 / 60f) {
                float[] rig = rig(id, t);
                float low = EmoteRig.lowest(rig) - EmoteRig.GROUND;
                assertTrue(low < (GROUNDED.contains(id) ? 0.35f : 1f), id + " at " + t + " is " + low + " pixels in the ground");
                if (last != null) {
                    for (int p = 0; p < EmoteRig.SIZE; p += 6) {
                        double d = Math.sqrt(Math.pow(rig[p] - last[p], 2) + Math.pow(rig[p + 1] - last[p + 1], 2) + Math.pow(rig[p + 2] - last[p + 2], 2));
                        assertTrue(d < 4.2, id + " at " + t + ": part " + p / 6 + " jumps " + d);
                    }
                    // … nor a hand or a foot
                    for (int p = EmoteRig.RIGHT_ARM; p < EmoteRig.SIZE; p += 6) {
                        float[] now = tip(rig, p), before = tip(last, p);
                        double d = Math.sqrt(Math.pow(now[0] - before[0], 2) + Math.pow(now[1] - before[1], 2) + Math.pow(now[2] - before[2], 2));
                        assertTrue(d < 10.5, id + " at " + t + ": the end of part " + p / 6 + " jumps " + d);
                    }
                }
                last = rig;
                Emotes.pose(id, t, pose);
                over |= Math.abs(pose[Emotes.FLIP]) > 2;
                // while the emote fades into the game's own pose no round is left to be turned back
                if (t > len - 0.28f) for (int k : new int[] {Emotes.FLIP, Emotes.ROLL, Emotes.TWIST, Emotes.TURN}) assertEquals(0, pose[k], 0.06f, id + " at " + t + ": " + k);
            }
            assertEquals(id.equals("backflip") || id.equals("breakdance"), over, id + " goes upside down");
        }
    }

    @Test
    void inTheAirAndOnTheGround() {
        // the backflip: high up in the middle, feet on the ground before and after
        assertTrue(EmoteRig.lowest(rig("backflip", (Emotes.FLIP_OFF + Emotes.FLIP_LAND) / 2)) < EmoteRig.GROUND - 5);
        assertEquals(EmoteRig.GROUND, EmoteRig.lowest(rig("backflip", 0.5f)), 0.05);
        assertEquals(EmoteRig.GROUND, EmoteRig.lowest(rig("backflip", 1.6f)), 0.05);
        // the windmill never leaves the floor, and the head is under the hips there
        for (float t = Emotes.MILL_FROM + 0.2f; t < Emotes.FREEZE; t += 0.05f) {
            float[] rig = rig("breakdance", t);
            assertEquals(EmoteRig.GROUND, EmoteRig.lowest(rig), 0.05);
            assertTrue(rig[EmoteRig.HEAD + 1] > rig[EmoteRig.RIGHT_LEG + 1], "at " + t);
        }
        // the hero's fist is on the ground
        float[] rig = rig("hero", Emotes.HERO_LAND + 0.3f);
        double fist = rig[EmoteRig.RIGHT_ARM + 1] + 10 * Math.cos(rig[EmoteRig.RIGHT_ARM + 5]) * Math.cos(rig[EmoteRig.RIGHT_ARM + 3]);
        assertEquals(EmoteRig.GROUND, fist, 1.2);
        // who meditates floats
        assertTrue(EmoteRig.lowest(rig("meditate", 2.5f)) < EmoteRig.GROUND - 4);
        // two slow steps forward, and back again
        assertTrue(rig("boom", Emotes.BOOM)[EmoteRig.BODY + 2] < -14);
        assertEquals(0, rig("boom", 4.1f)[EmoteRig.BODY + 2], 0.05);
    }

    @Test
    void whatIsHeldComesAndGoesWithTheSmoke() {
        assertEquals("djdesk", EmoteEffects.prop("dj"));
        assertEquals("purse", EmoteEffects.prop("rich"));
        assertEquals("goldcup", EmoteEffects.prop("trophy"));
        assertEquals("shades", EmoteEffects.prop("boom"));
        assertEquals("magichat", EmoteEffects.prop("magic"));
        for (String id : List.of("backflip", "hero", "meditate")) {
            assertNull(EmoteEffects.prop(id), id);
            assertFalse(EmoteEffects.holding(id, 1.5f), id);
        }
        assertFalse(EmoteEffects.holding("magic", 0.8f), "empty hands");
        assertTrue(EmoteEffects.holding("magic", 1.5f));
        assertFalse(EmoteEffects.holding("magic", 4.4f), "gone in smoke");
        assertFalse(EmoteEffects.holding("trophy", 0.4f));
        assertTrue(EmoteEffects.holding("trophy", 2f));
        assertFalse(EmoteEffects.holding("boom", 0.3f), "still in the hand");
        assertTrue(EmoteEffects.holding("boom", Emotes.BOOM));
        assertFalse(EmoteEffects.holding("rich", 3f), "thrown");
        assertTrue(EmoteEffects.holding("dj", 5f));
    }

    @Test
    void whatFliesAboutBelongsToItsMoment() {
        for (String id : NEW) {
            int n = specks(id).size();
            assertTrue(n > 100 && n < 700, id + ": " + n);
        }
        // the fist: sparks at that moment only, ahead of him and near the ground
        List<Speck> crit = specks("hero").stream().filter(s -> s.type.equals("crit")).toList();
        assertTrue(crit.size() >= 10 && crit.stream().allMatch(s -> Math.abs(s.t - Emotes.HERO_LAND) < 0.06f && s.z > 0.4 && s.y < 0.3));
        // the fire is behind his back (he looks along +z), and there is none before it goes up
        List<Speck> fire = specks("boom").stream().filter(s -> s.type.equals("flame") || s.type.equals("lava")).toList();
        assertTrue(fire.size() > 30 && fire.stream().allMatch(s -> s.z < -1 && s.t >= Emotes.BOOM - 0.001f));
        // one hat out of the smoke and back into it
        List<Speck> smoke = specks("magic").stream().filter(s -> s.type.equals("poof")).toList();
        assertTrue(smoke.stream().allMatch(s -> Math.abs(s.t - Emotes.HAT_FROM) < 0.06f || Math.abs(s.t - Emotes.HAT_TO) < 0.06f));
        assertTrue(smoke.stream().anyMatch(s -> s.t < 2) && smoke.stream().anyMatch(s -> s.t > 4));
        // coins off the palm go to his right (−x) and ahead, not across the face
        assertTrue(specks("rich").stream().filter(s -> s.t < 2.7f && s.y > 1.45).allMatch(s -> s.x < 0.3 && s.z > 0.4));
        // the ring of a landing runs out from the feet
        double before = 0;
        for (int tick = 0; tick < 4; tick++) {
            float at = Emotes.FLIP_LAND + tick * 0.05f;
            double far = specks("backflip").stream().filter(s -> s.type.equals("dust") && s.y < 0.06 && s.t >= at - 0.001f && s.t < at + 0.049f).mapToDouble(s -> Math.hypot(s.x, s.z)).max().orElse(0);
            assertTrue(far > before, "wave " + tick);
            before = far;
        }
    }

    /** The title and the name glide over a cup that is held up, and are back when it is over. */
    @Test
    void theNameGlidesOverWhatIsHeldUp() {
        Emotes.Playing cup = new Emotes.Playing("trophy", 1000);
        assertEquals(0, Emotes.overhead(null, 1000));
        assertEquals(0, Emotes.overhead(new Emotes.Playing("wave", 1000), 2000));
        assertEquals(0, Emotes.overhead(cup, 1000));
        assertTrue(Emotes.overhead(cup, 2500) > 1.2f);
        float before = 0;
        for (long ms = 1000; ms <= 1000 + Emotes.length("trophy"); ms += 16) {
            float now = Emotes.overhead(cup, ms);
            assertTrue(Math.abs(now - before) < 0.2f, "no jump at " + ms);
            before = now;
        }
        assertEquals(0, Emotes.overhead(cup, 1000 + Emotes.length("trophy")), 1e-6f);
    }
}
