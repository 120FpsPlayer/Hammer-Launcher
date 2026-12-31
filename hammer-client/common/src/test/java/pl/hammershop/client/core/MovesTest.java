package pl.hammershop.client.core;

import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** „Chód” and „Poza” ({@link Moves}): every one of them goes round without a jump, says every number, and – the rule – never takes the drawn body out of the place the game has it in. */
class MovesTest {
    private static final float TAU = (float) (Math.PI * 2);
    private static final float[][] HANDS = {{0, 0}, {1, 0}, {0, 1}, {1, 1}, {0.5f, 0.3f}};

    private interface At {
        void take(String id, String when, float[] pose);
    }

    /** Every walk (at several paces, turning, with and without things in the hands) and every pose, at many moments. */
    private static void all(At at) {
        float[] pose = new float[Emotes.SIZE];
        for (float[] h : HANDS) {
            for (String id : Styles.WALKS) {
                for (float amount : new float[] {0, 0.3f, 0.86f, 1}) for (float run : new float[] {0, 0.5f, 1}) for (float turn : new float[] {-1, 0, 1}) {
                    for (float c = 0; c < Moves.round(id); c += 0.013f) {
                        Moves.walk(id, c, amount, run, turn, h[0], h[1], pose);
                        at.take(id, "cycle " + c + ", amount " + amount + ", run " + run + ", turn " + turn + ", hands " + h[0] + " " + h[1], pose);
                    }
                }
            }
            for (float run : new float[] {0, 0.5f, 1}) for (boolean knee : new boolean[] {true, false}) {
                for (float pace = -1; pace <= 1; pace += 0.02f) {
                    Moves.leap(pace, run, knee, h[0], h[1], pose);
                    at.take("jump", "pace " + pace + ", run " + run + ", knee " + knee + ", hands " + h[0] + " " + h[1], pose);
                }
                for (float t = 0; t <= 1; t += 0.02f) {
                    Moves.land(t, run, h[0], h[1], pose);
                    at.take("landing", t + ", on the move " + run + ", hands " + h[0] + " " + h[1], pose);
                }
            }
            for (String id : Styles.POSES) {
                for (float t = 0; t < Moves.seconds(id); t += 0.017f) {
                    Moves.pose(id, t, h[0], h[1], pose);
                    at.take(id, "second " + t + ", hands " + h[0] + " " + h[1], pose);
                }
            }
        }
    }

    /** The jump: one knee and the other arm go up, the next time it is the other side's turn – the very mirror of it; at its ends it is a stand. */
    @Test
    void theJumpTakesTurns() {
        float[] a = new float[Emotes.SIZE], c = new float[Emotes.SIZE];
        for (float pace = -1; pace <= 1; pace += 0.1f) {
            Moves.leap(pace, 0.3f, true, 0, 0, a);
            Moves.leap(pace, 0.3f, false, 0, 0, c);
            Emotes.mirror(c);
            for (int i = 0; i < Emotes.SIZE; i++) assertEquals(a[i], c[i], 1e-5, "pace " + pace + ", number " + i);
        }
        Moves.leap(1, 0, true, 0, 0, a);
        assertTrue(a[Emotes.RIGHT_LEG] < -0.8f && a[Emotes.LEFT_ARM] < -2.2f && a[Emotes.LEFT_LEG] > 0 && a[Emotes.RIGHT_ARM] > 0.3f, "off the ground");
        Moves.leap(1, 0, false, 1, 1, a);
        assertTrue(a[Emotes.RIGHT_ARM] > -1.3f, "a sword is not waved over the head: " + a[Emotes.RIGHT_ARM]);
        Moves.leap(-1, 0, true, 0, 0, a);
        assertTrue(aside(a, Emotes.RIGHT_ARM) < -0.9f && aside(a, Emotes.LEFT_ARM) > 0.9f, "wings on the way down");
        for (float pace = -1; pace <= 1; pace += 0.05f) for (float run : new float[] {0, 0.5f, 1}) {
            Moves.leap(pace, run, true, 0, 0, a);
            assertTrue(aside(a, Emotes.LEFT_ARM) > -0.05f && aside(a, Emotes.RIGHT_ARM) < 0.05f, "no arm across the face or the chest: pace " + pace + ", run " + run);
        }
        for (float t : new float[] {0, 1}) {
            Moves.land(t, 0, 0, 0, a);
            assertEquals(0, a[Emotes.HOP], 1e-4);
            assertEquals(0, a[Emotes.BEND], 1e-4);
        }
    }

    /** Where the hand of a turned arm points: below 0 to the player's right, above 0 to the left. */
    private static float aside(float[] pose, int arm) {
        return (float) (-Math.sin(pose[arm + 2]) * Math.cos(pose[arm]));
    }

    @Test
    void theListsAreTheOnesOfTheWebsite() {
        assertEquals(10, Styles.WALKS.size());
        assertEquals(8, Styles.POSES.size());
        for (String id : Styles.WALKS) assertTrue(id.startsWith("walk_"), id);
        for (String id : Styles.POSES) assertTrue(id.startsWith("pose_"), id);
        float[] pose = new float[Emotes.SIZE];
        for (String id : Styles.WALKS) {
            Moves.walk(id, 0.2f, 1, 0, 0, 0, 0, pose);
            assertEquals(1, pose[Emotes.WEIGHT], id + " moves");
            assertTrue(Moves.still(id) >= 0 && Moves.still(id) < Moves.round(id), id + ": its telling moment");
        }
        for (String id : Styles.POSES) {
            Moves.pose(id, 0.2f, 0, 0, pose);
            assertEquals(1, pose[Emotes.WEIGHT], id + " stands");
            assertTrue(Moves.still(id) >= 0 && Moves.still(id) < Moves.seconds(id), id + ": its telling moment");
        }
        Moves.walk("walk_nobody", 0, 1, 0, 0, 0, 0, pose);
        assertEquals(0, pose[Emotes.WEIGHT], "one from a newer client: nothing");
        Moves.pose("pose_nobody", 0, 0, 0, pose);
        assertEquals(0, pose[Emotes.WEIGHT]);
    }

    @Test
    void everyNumberIsSaidAndTheHeadGoesOnLooking() {
        all((id, when, pose) -> {
            for (int i = 0; i < Emotes.SIZE; i++) assertTrue(Float.isFinite(pose[i]), id + ", " + when + ": number " + i);
            assertTrue(Math.abs(pose[Emotes.HEAD]) <= Moves.HEAD_MOST, id + ", " + when + ": the nod " + pose[Emotes.HEAD]);
            assertTrue(Math.abs(pose[Emotes.HEAD + 1]) <= Moves.HEAD_MOST, id + ", " + when + ": the turn " + pose[Emotes.HEAD + 1]);
            assertTrue(Math.abs(pose[Emotes.HEAD + 2]) <= Moves.TILT_MOST, id + ", " + when + ": the tilt " + pose[Emotes.HEAD + 2]);
            assertEquals(0, pose[Emotes.TURN], id + ": the body goes where the player goes");
            assertEquals(0, pose[Emotes.STEP], id);
        });
    }

    /** The drawn body stays over the player's feet: the head and the chest inside the hitbox, about two pixels up or down at most. */
    @Test
    void theBodyStaysWhereTheGameHasIt() {
        float half = 0.3f * 16 / 0.9375f; // half the hitbox in pixels of the model
        float[] rig = new float[EmoteRig.SIZE];
        all((id, when, pose) -> {
            EmoteRig.stand(rig);
            Moves.lay(pose, 1, 1, rig);
            String what = id + ", " + when;
            // the middle of the head (four pixels over the neck, along the bent back) and of the chest
            float bend = pose[Emotes.BEND], lean = pose[Emotes.LEAN];
            float hx = rig[EmoteRig.HEAD] + 4 * (float) Math.sin(lean), hz = rig[EmoteRig.HEAD + 2] - 4 * (float) Math.sin(bend);
            assertTrue(Math.abs(hx) <= 3 && Math.abs(hz) <= 3 && 3 < half, what + ": the head at " + hx + ", " + hz);
            float cx = (rig[EmoteRig.HEAD] + rig[EmoteRig.RIGHT_LEG] + 1.9f) / 2, cz = (rig[EmoteRig.HEAD + 2] + rig[EmoteRig.RIGHT_LEG + 2]) / 2;
            assertTrue(Math.abs(cx) <= 2.2f && Math.abs(cz) <= 2.6f, what + ": the chest at " + cx + ", " + cz);
            // up and down: the hips by the hop alone, the neck a little more when the back bends
            float hips = 12 - rig[EmoteRig.RIGHT_LEG + 1], neck = -rig[EmoteRig.HEAD + 1];
            assertTrue(hips <= 2.05f && hips >= -2.4f, what + ": the hips " + hips);
            assertTrue(neck <= 2.1f && neck >= -3.1f, what + ": the neck " + neck);
        });
    }

    @Test
    void aWalkGoesRoundWithoutAJump() {
        float[] a = new float[Emotes.SIZE], b = new float[Emotes.SIZE];
        for (String id : Styles.WALKS) {
            float n = Moves.round(id), step = 0.002f;
            for (float c = 0; c < n; c += step) {
                Moves.walk(id, c, 1, 0.5f, 0, 0, 0, a);
                Moves.walk(id, c + step, 1, 0.5f, 0, 0, 0, b); // (the last one is already in the next round)
                near(a, b, id.equals("walk_robot") ? 0.27f : 0.09f, id + " at " + c); // (a robot snaps)
            }
            Moves.walk(id, 0.3f, 1, 0, 0, 0, 0, a);
            Moves.walk(id, 0.3f + n * 40, 1, 0, 0, 0, 0, b);
            near(a, b, 0.02f, id + ": forty rounds later");
        }
    }

    @Test
    void aPoseGoesRoundWithoutAJumpAndNeverStandsStill() {
        float[] a = new float[Emotes.SIZE], b = new float[Emotes.SIZE];
        for (String id : Styles.POSES) {
            float len = Moves.seconds(id), step = 0.005f;
            for (float t = 0; t < len; t += step) {
                Moves.pose(id, t, 0, 0, a);
                Moves.pose(id, t + step, 0, 0, b);
                near(a, b, 0.21f, id + " at " + t); // (a salute is cut down fast)
            }
            for (float[] h : HANDS) {
                for (float t = 0; t < len; t += 1) {
                    Moves.pose(id, t, h[0], h[1], a);
                    float moved = 0;
                    for (float u = 0.1f; u < 1.5f; u += 0.1f) {
                        Moves.pose(id, t + u, h[0], h[1], b);
                        for (int i = 0; i < Emotes.SIZE; i++) moved = Math.max(moved, Math.abs(a[i] - b[i]));
                    }
                    assertTrue(moved > 0.008f, id + " at " + t + ": breathes (" + moved + ")");
                }
            }
        }
    }

    /** Slow steps are short ones: at no pace at all the feet stand, and nothing swings any more. */
    @Test
    void theStepsAreAsLongAsThePlayerIsFast() {
        float[] pose = new float[Emotes.SIZE];
        for (String id : Styles.WALKS) {
            float[] most = new float[3];
            float[] paces = {0, 0.4f, 1};
            for (int k = 0; k < 3; k++) {
                for (float c = 0; c < Moves.round(id); c += 0.01f) {
                    Moves.walk(id, c, paces[k], 0, 0, 0, 0, pose);
                    most[k] = Math.max(most[k], Math.max(Math.abs(pose[Emotes.RIGHT_LEG]), Math.abs(pose[Emotes.LEFT_LEG])));
                }
            }
            assertEquals(0, most[0], 1e-6, id + ": standing");
            assertTrue(most[1] > 0.1f && most[1] < most[2] * 0.6f, id + ": slowly " + most[1] + ", quickly " + most[2]);
            assertTrue(most[2] < 1.2f, id + ": no splits " + most[2]);
        }
    }

    /** Both feet are never forward at once: the legs take turns, and the arms of a plain walk go against them. */
    @Test
    void theLegsTakeTurns() {
        float[] pose = new float[Emotes.SIZE];
        for (String id : Styles.WALKS) {
            float together = 0, apart = 0;
            for (float c = 0; c < Moves.round(id); c += 0.01f) {
                Moves.walk(id, c, 1, 0, 0, 0, 0, pose);
                float d = pose[Emotes.RIGHT_LEG] - pose[Emotes.LEFT_LEG];
                together = Math.min(together, d);
                apart = Math.max(apart, d);
            }
            assertTrue(together < -0.25f && apart > 0.25f, id + ": right first, then left (" + together + ", " + apart + ")");
        }
    }

    // ───────────── on the model ─────────────

    /** A player as the game has just posed them: looking up to the left, a blow with the right arm. */
    private static float[] fighting() {
        float[] rig = new float[EmoteRig.SIZE];
        EmoteRig.stand(rig);
        rig[EmoteRig.HEAD + 3] = -0.4f;
        rig[EmoteRig.HEAD + 4] = 0.6f;
        rig[EmoteRig.BODY + 4] = 0.17f;
        rig[EmoteRig.RIGHT_ARM + 3] = -1.7f;
        rig[EmoteRig.RIGHT_ARM + 4] = 0.35f;
        rig[EmoteRig.RIGHT_ARM + 5] = 0.21f;
        return rig;
    }

    @Test
    void anArmInABlowIsTheGamesAndTheHeadLooksWhereThePlayerLooks() {
        float[] pose = new float[Emotes.SIZE];
        List<String> all = new ArrayList<>(Styles.WALKS);
        all.addAll(Styles.POSES);
        for (String id : all) {
            float[] was = fighting(), rig = fighting();
            if (id.startsWith("walk_")) Moves.walk(id, 0.4f, 1, 1, 0, 0, 0, pose);
            else Moves.pose(id, 2, 0, 0, pose);
            float[] asked = pose.clone();
            Moves.lay(pose, 0, 1, rig);
            for (int k = 3; k < 6; k++) assertEquals(was[EmoteRig.RIGHT_ARM + k], rig[EmoteRig.RIGHT_ARM + k], 1e-6, id + ": the arm of the blow");
            assertTrue(Math.abs(rig[EmoteRig.LEFT_ARM + 3] - was[EmoteRig.LEFT_ARM + 3]) + Math.abs(rig[EmoteRig.LEFT_ARM + 5] - was[EmoteRig.LEFT_ARM + 5]) + Math.abs(rig[EmoteRig.LEFT_ARM + 4] - was[EmoteRig.LEFT_ARM + 4]) > 0.03f || id.equals("pose_salute"), id + ": the other one is its own");
            assertEquals(-0.4f + asked[Emotes.HEAD], rig[EmoteRig.HEAD + 3], 1e-5, id + ": looks up as far as the player");
            assertEquals(0.6f + asked[Emotes.HEAD + 1], rig[EmoteRig.HEAD + 4], 1e-5, id);
            for (int i = 0; i < Emotes.SIZE; i++) assertEquals(asked[i], pose[i], id + ": the pose is left as it was, number " + i);
        }
    }

    @Test
    void byItsWeightItComesAndGoes() {
        float[] pose = new float[Emotes.SIZE], stand = new float[EmoteRig.SIZE], rig = new float[EmoteRig.SIZE], full = new float[EmoteRig.SIZE];
        EmoteRig.stand(stand);
        Moves.walk("walk_zombie", 0.3f, 1, 0, 0, 0, 0, pose);
        EmoteRig.stand(full);
        Moves.lay(pose, 1, 1, full);
        float last = 0;
        for (float w : new float[] {0, 0.25f, 0.5f, 0.75f, 1}) {
            pose[Emotes.WEIGHT] = w;
            EmoteRig.stand(rig);
            Moves.lay(pose, 1, 1, rig);
            float raised = -rig[EmoteRig.RIGHT_ARM + 3];
            assertTrue(w == 0 ? java.util.Arrays.equals(stand, rig) : raised > last, "weight " + w + ": " + raised);
            last = raised;
        }
        assertEquals(-full[EmoteRig.RIGHT_ARM + 3], last, 1e-6);
        // half of the arm: between the game's and its own
        pose[Emotes.WEIGHT] = 1;
        EmoteRig.stand(rig);
        Moves.lay(pose, 0.5f, 1, rig);
        assertEquals((stand[EmoteRig.RIGHT_ARM + 3] + full[EmoteRig.RIGHT_ARM + 3]) / 2, rig[EmoteRig.RIGHT_ARM + 3], 1e-4);
    }

    @Test
    void aThingInTheHandKeepsTheArmDownAndTheKingDoesNotWaveIt() {
        float[] free = new float[Emotes.SIZE], holds = new float[Emotes.SIZE];
        for (float c = 0; c < 8; c += 0.05f) {
            Moves.walk("walk_king", c, 1, 0, 0, 1, 0, holds);
            assertTrue(holds[Emotes.RIGHT_ARM + 2] < 0.3f, "the right hand stays down: " + holds[Emotes.RIGHT_ARM + 2]);
        }
        Moves.walk("walk_king", 5.5f, 1, 0, 0, 0, 0, free);
        assertTrue(free[Emotes.RIGHT_ARM + 2] > 2, "… and waves when it is empty");
        for (String id : Styles.POSES) {
            if (id.equals("pose_guard") || id.equals("pose_salute")) continue; // (these two show it)
            Moves.pose(id, 1, 1, 0, holds);
            assertTrue(holds[Emotes.RIGHT_ARM] > -0.75f && holds[Emotes.RIGHT_ARM] < 0 && Math.abs(holds[Emotes.RIGHT_ARM + 2]) < 0.2f, id + ": the hand with the item hangs: " + holds[Emotes.RIGHT_ARM]);
        }
        // a thinker with a full right hand puts the left one to the chin
        Moves.pose("pose_think", 1, 1, 0, holds);
        assertTrue(holds[Emotes.LEFT_ARM] < -1.5f, "" + holds[Emotes.LEFT_ARM]);
    }

    private static void near(float[] a, float[] b, float most, String what) {
        for (int i = 0; i < Emotes.SIZE; i++) {
            float d = Math.abs(a[i] - b[i]);
            if (i < Emotes.BEND) d = Math.abs((float) Math.IEEEremainder(a[i] - b[i], TAU));
            boolean pixels = i == Emotes.HOP || i == Emotes.SWAY || i == Emotes.GLIDE_X || i == Emotes.GLIDE_Z;
            assertTrue(d <= (pixels ? Math.max(0.2f, most) : most), what + ": number " + i + " jumps from " + a[i] + " to " + b[i]);
        }
    }
}
