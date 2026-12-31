package pl.hammershop.client.core;

import org.junit.jupiter.api.Test;

import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

/**
 * The emotes with an instrument: a stick lies on the skin of the very drum it strikes at that moment, the hands are on the neck and before the
 * strings, the trumpet stays at the lips, nobody sinks into the ground or jumps from one place to another – and what BandEmotes says about the
 * places of things is where tools/gen_band.py has put them.
 */
class BandEmotesTest {
    private static final List<String> PROPS = List.of("guitar", "drumkit", "trumpet", "keytar", "micstand", "campguitar", "marshmallow", "tambourine", "discoball", "blaster", "pompoms", "glowsticks");
    private static final Object[][] ALL = {{"guitar", 1}, {"trumpet", 1}, {"drums", 1}, {"teamband", 5}, {"teamcamp", 5}};

    private static float[] pose(String id, float t, int role) {
        float[] pose = new float[Emotes.SIZE];
        Emotes.pose(id, t, role, 5, pose);
        return pose;
    }

    private static float[] rig(float[] pose) {
        float[] rig = new float[EmoteRig.SIZE];
        EmoteRig.stand(rig);
        EmoteRig.apply(pose, rig);
        return rig;
    }

    /** A place in a part's own frame, in the player's: joint + Rz · Ry · Rx · p. */
    private static float[] on(float[] r, int at, double x, double y, double z) {
        double a = r[at + 3], b = r[at + 4], c = r[at + 5];
        double y1 = y * Math.cos(a) - z * Math.sin(a), z1 = y * Math.sin(a) + z * Math.cos(a);
        double x2 = x * Math.cos(b) + z1 * Math.sin(b), z2 = -x * Math.sin(b) + z1 * Math.cos(b);
        return new float[] {(float) (r[at] + x2 * Math.cos(c) - y1 * Math.sin(c)), (float) (r[at + 1] + x2 * Math.sin(c) + y1 * Math.cos(c)), (float) (r[at + 2] + z2)};
    }

    private static double apart(float[] a, float[] b) {
        return Math.sqrt(Math.pow(a[0] - b[0], 2) + Math.pow(a[1] - b[1], 2) + Math.pow(a[2] - b[2], 2));
    }

    /** Where the end of the stick in that hand is. */
    private static float[] stick(float[] rig, boolean right) {
        return on(rig, right ? EmoteRig.RIGHT_ARM : EmoteRig.LEFT_ARM, 0, BandEmotes.STICK * Math.cos(BandEmotes.STICK_LIFT), -BandEmotes.STICK * Math.sin(BandEmotes.STICK_LIFT));
    }

    /** How far a place on a guitar's neck is from the line of the neck. */
    private static double fromNeck(float[] p, float[] at, float[] way) {
        double s = 0, d = 0;
        for (int k = 0; k < 3; k++) s += (p[k] - at[k]) * way[k];
        for (int k = 0; k < 3; k++) d += Math.pow(p[k] - at[k] - s * way[k], 2);
        return Math.sqrt(d);
    }

    @Test
    void everyStrokeLandsOnItsDrum() {
        for (boolean band : new boolean[] {false, true}) {
            BandEmotes.Hit[] hits = band ? BandEmotes.BAND_HITS : BandEmotes.DRUM_HITS;
            float before = 0;
            int hands = 0;
            for (BandEmotes.Hit h : hits) {
                assertTrue(h.t() >= before, "in order");
                before = h.t();
                assertEquals(0, Math.IEEEremainder(h.t(), BandEmotes.BEAT / 4), 1e-4, "on the grid: " + h);
                if (h.drum() == BandEmotes.KICK) continue;
                hands++;
                float[] tip = stick(rig(pose(band ? "teamband" : "drums", h.t(), 1)), h.right()), at = BandEmotes.DRUMS[h.drum()];
                double aside = Math.hypot(tip[0] - at[0], tip[2] - at[2]);
                assertTrue(Math.abs(tip[1] - at[1]) < 1.3 && aside < (h.drum() >= BandEmotes.CRASH_LEFT ? 3.8 : 2.8), h + ": the stick is " + (tip[1] - at[1]) + " under it, " + aside + " from its middle");
            }
            assertTrue(hands > 20, "a lot to do: " + hands);
        }
        assertEquals(BandEmotes.CRASH, BandEmotes.DRUM_HITS[BandEmotes.DRUM_HITS.length - 1].t(), 1e-4);
        // the count in: both sticks meet overhead
        for (float t : BandEmotes.DRUM_CLICKS) {
            float[] rig = rig(pose("drums", t, 0));
            assertTrue(apart(stick(rig, true), stick(rig, false)) < 1.3, "clicked at " + t + ": " + apart(stick(rig, true), stick(rig, false)));
        }
    }

    @Test
    void theHandsAreOnTheStrings() {
        for (float t = 0.45f; t < 3.6f; t += 0.03f) {
            float[] pose = pose("guitar", t, 0), rig = rig(pose), near = new float[3], far = new float[3];
            // the neck as it stands now, and the left hand's grip (nine pixels down the arm)
            BandEmotes.onBody(pose, BandEmotes.GUITAR[0], BandEmotes.GUITAR[1], BandEmotes.GUITAR[2], near);
            BandEmotes.onBody(pose, BandEmotes.GUITAR[0] + BandEmotes.GUITAR_NECK[0], BandEmotes.GUITAR[1] + BandEmotes.GUITAR_NECK[1], BandEmotes.GUITAR[2] + BandEmotes.GUITAR_NECK[2], far);
            float[] way = {far[0] - near[0], far[1] - near[1], far[2] - near[2]};
            assertTrue(fromNeck(on(rig, EmoteRig.LEFT_ARM, 0, 8.5, 0), near, way) < 2.4, "the left hand at " + t);
            if (t < 1.5f || t > 2.3f && t < 3.1f) assertTrue(fromNeck(on(rig, EmoteRig.RIGHT_ARM, 0, 9.5, 0), near, way) < 4.2, "the right hand at " + t);
        }
        // the windmill: once right round, back past the hip and over the top, down onto the strings
        float low = 0, high = 99;
        for (float t = BandEmotes.GUITAR_MILL_FROM; t < BandEmotes.GUITAR_MILL_HIT; t += 0.01f) {
            float[] hand = on(rig(pose("guitar", t, 0)), EmoteRig.RIGHT_ARM, 0, 10, 0);
            low = Math.max(low, hand[2]);
            high = Math.min(high, hand[1]);
        }
        assertTrue(low > 6 && high < -6, "behind " + low + ", over the head " + high);
    }

    @Test
    void theTrumpetStaysAtTheLips() {
        float[] m = new float[9], bell = new float[3];
        BandEmotes.aim(m, BandEmotes.VALVES[0] + 5, BandEmotes.VALVES[1] - 2, BandEmotes.VALVES[2]);
        // the mouthpiece in the frame of the right arm
        double x = BandEmotes.LIPS[0] + 5, y = BandEmotes.LIPS[1] - 2, z = BandEmotes.LIPS[2];
        double[] p = {m[0] * x + m[3] * y + m[6] * z, m[1] * x + m[4] * y + m[7] * z, m[2] * x + m[5] * y + m[8] * z};
        float top = 0;
        for (float t = 0.72f; t < BandEmotes.TRUMPET_HIGH_TO; t += 0.02f) {
            float[] pose = pose("trumpet", t, 0), rig = rig(pose);
            double d = apart(on(rig, EmoteRig.RIGHT_ARM, p[0], p[1], p[2]), on(rig, EmoteRig.HEAD, BandEmotes.LIPS[0], BandEmotes.LIPS[1], BandEmotes.LIPS[2]));
            assertTrue(d < 1.6, "at " + t + " it is " + d + " from the mouth");
            BandEmotes.bell(pose, bell);
            top = Math.min(top, bell[1]);
        }
        assertTrue(top < -12, "the last note goes up to the sky: " + top);
        BandEmotes.bell(pose("trumpet", 1.3f, 0), bell);
        assertEquals(BandEmotes.BELL[2], bell[2], 1.5f, "ahead of the player");
    }

    @Test
    void nobodySinksOrJumps() {
        for (Object[] all : ALL) {
            String id = (String) all[0];
            float len = Emotes.length(id) / 1000f;
            for (int role = 0; role < (int) all[1]; role++) {
                float[] last = null;
                for (float t = 0; t <= len; t += 1 / 60f) {
                    float[] pose = pose(id, t, role), rig = rig(pose);
                    for (float v : pose) assertTrue(Float.isFinite(v), id + " " + role + " at " + t);
                    float under = EmoteRig.lowest(rig) - EmoteRig.GROUND;
                    assertTrue(under < 0.9f, id + " " + role + " at " + t + " is " + under + " pixels in the ground");
                    assertTrue(under > -13, id + " " + role + " at " + t + " flies away: " + under);
                    if (last != null) for (int p = 0; p < EmoteRig.SIZE; p += 6) {
                        double d = apart(on(rig, p, 0, 0, 0), on(last, p, 0, 0, 0)), end = p < EmoteRig.RIGHT_ARM ? 0 : apart(on(rig, p, 0, 10, 0), on(last, p, 0, 10, 0));
                        assertTrue(d < 4.2 && end < 10.5, id + " " + role + " at " + t + ": part " + p / 6 + " jumps " + d + ", its end " + end);
                    }
                    last = rig;
                }
                // standing at both ends
                for (float t : new float[] {0, len}) {
                    float[] rig = rig(pose(id, t, role)), stand = new float[EmoteRig.SIZE];
                    EmoteRig.stand(stand);
                    assertArrayEquals(stand, rig, 1e-3f, id + " " + role + " at " + t);
                }
            }
        }
        assertTrue(EmoteRig.lowest(rig(pose("guitar", (BandEmotes.GUITAR_LEAP + BandEmotes.GUITAR_LAND) / 2, 0))) < EmoteRig.GROUND - 5, "the leap");
        for (int role = 0; role < 5; role++) if (role != 1) assertTrue(EmoteRig.lowest(rig(pose("teamband", BandEmotes.BAND_DROP + 0.17f, role))) < EmoteRig.GROUND - 6, "everybody jumps on the drop: " + role);
        for (int role = 0; role < 5; role++) {
            float[] rig = rig(pose("teamcamp", 4, role));
            assertTrue(rig[EmoteRig.BODY + 1] > 8.5f, "sits on the ground: " + role + ", the neck at " + rig[EmoteRig.BODY + 1]);
            rig = rig(pose("teamcamp", BandEmotes.CAMP_CHEER + 0.15f, role));
            assertTrue(on(rig, EmoteRig.RIGHT_ARM, 0, 10, 0)[1] < rig[EmoteRig.HEAD + 1] - 4, "a hand in the air: " + role);
        }
    }

    @Test
    void thingsAreWhereThePosesCountWithThem() {
        for (String id : PROPS) {
            Cosmetics.Item item = Cosmetics.item(EmoteEffects.propItem("dj", null).slot, id);
            assertNotNull(item, id);
            assertEquals("prop", item.slot);
            assertTrue(item.parts.size() < 20, id + " is drawn in " + item.parts.size() + " pieces: they should join");
        }
        for (String id : BandEmotes.BAND) assertTrue(PROPS.contains(id), id);
        for (String id : BandEmotes.CAMP) assertTrue(id == null || PROPS.contains(id), id);
        for (float[] drum : BandEmotes.DRUMS) near("drumkit", Cosmetics.Bone.ROOT, drum, drum == BandEmotes.DRUMS[BandEmotes.KICK] ? 7 : 4.5);
        for (float[] cone : BandEmotes.AMP_CONES) near("guitar", Cosmetics.Bone.ROOT, cone, 4.5);
        near("guitar", Cosmetics.Bone.BODY, BandEmotes.GUITAR, 1.8);
        near("campguitar", Cosmetics.Bone.BODY, BandEmotes.CAMP_GUITAR, 1.8);
        near("keytar", Cosmetics.Bone.BODY, BandEmotes.KEYTAR, 1.8);
        near("micstand", Cosmetics.Bone.ROOT, BandEmotes.MIC, 1.8);
        near("micstand", Cosmetics.Bone.ROOT, BandEmotes.MONITOR, 4.5);
        near("marshmallow", Cosmetics.Bone.RIGHT_ARM, BandEmotes.MARSHMALLOW, 2.6);
        near("discoball", Cosmetics.Bone.ROOT, BandEmotes.DISCO_BALL, 4.6);
        for (float[] cone : BandEmotes.BOOMBOX) near("blaster", Cosmetics.Bone.ROOT, cone, 3.4);
        // from the front the player is seen between the amplifiers, not behind them
        for (Cosmetics.Part p : Cosmetics.item("prop", "guitar").parts) {
            if (p.bone == Cosmetics.Bone.ROOT) for (int i = 0; i < p.quads.length; i += Cosmetics.STRIDE) assertTrue(p.quads[i + 2] > 0.35f && Math.abs(p.quads[i]) > 0.3f, "an amplifier before the player");
        }
    }

    /** A corner of the prop lies within so many pixels of that place. */
    private static void near(String id, Cosmetics.Bone bone, float[] at, double much) {
        double best = 99;
        for (Cosmetics.Part p : Cosmetics.item("prop", id).parts) {
            if (p.bone != bone) continue;
            for (int i = 0; i < p.quads.length; i += Cosmetics.STRIDE) best = Math.min(best, apart(new float[] {(p.px + p.quads[i]) * 16, (p.py + p.quads[i + 1]) * 16, (p.pz + p.quads[i + 2]) * 16}, at));
        }
        assertTrue(best < much, id + ": nothing of it within " + much + " of " + java.util.Arrays.toString(at) + " (" + best + ")");
    }
}
