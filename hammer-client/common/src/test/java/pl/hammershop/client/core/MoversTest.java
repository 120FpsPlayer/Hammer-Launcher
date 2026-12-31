package pl.hammershop.client.core;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** When a walk and a pose may be seen ({@link Movers}): softly in and out, and never over what matters in a fight. */
class MoversTest {
    private static final long START = 1_000_000;

    /** A player drawn sixty times a second, as the game has them at each of those moments. */
    private static final class Player {
        final Movers.Mover m = new Movers.Mover();
        final Movers.Seen s = new Movers.Seen();
        long now = START;
        String walk = "walk_zombie", pose = "pose_crossed";

        Player() {
            s.upright = true;
            s.grounded = true;
        }

        Player walking() {
            s.speed = 0.86f;
            return this;
        }

        Player pass(int ms) {
            for (int t = 0; t < ms; t += 16) {
                now += 16;
                s.limb += s.speed * 16 / 50f;
                Movers.step(m, walk, pose, s, now);
            }
            return this;
        }
    }

    @Test
    void whoComesIntoSightIsSeenAsTheyAre() {
        Player p = new Player().walking().pass(16);
        assertEquals("walk_zombie", p.m.walk);
        assertEquals(1, p.m.walkOn, "no walk growing out of nothing when somebody comes round the corner");
        assertEquals(0, p.m.poseOn);
        Player q = new Player().pass(16);
        assertEquals("pose_crossed", q.m.pose);
        assertEquals(1, q.m.poseOn, "and who stood there has been standing");
    }

    @Test
    void thePoseComesAfterAMomentOfStandingAndGoesWithTheFirstStep() {
        Player p = new Player().walking().pass(1000);
        p.s.speed = 0;
        p.pass(160);
        assertEquals(0, p.m.poseOn, "only just stopped");
        p.pass(200);
        assertTrue(p.m.poseOn > 0 && p.m.poseOn < 1, "coming: " + p.m.poseOn);
        p.pass(400);
        assertEquals(1, p.m.poseOn);
        p.s.speed = 0.5f;
        p.pass(64);
        assertTrue(p.m.poseOn < 1);
        p.pass(200);
        assertEquals(0, p.m.poseOn, "gone within a fifth of a second");
    }

    @Test
    void aBlowTakesTheArmAtOnceAndGivesItBackSlowly() {
        Player p = new Player().walking().pass(1000);
        assertEquals(1, p.m.right);
        p.s.rightBusy = true;
        p.pass(16);
        assertEquals(0, p.m.right, "the very first picture of the blow is the game's");
        assertEquals(1, p.m.left, "the other arm goes on");
        p.pass(300);
        p.s.rightBusy = false;
        p.pass(300);
        assertEquals(0, p.m.right, "the next blow of a fight finds it still there");
        p.pass(250);
        assertTrue(p.m.right > 0 && p.m.right < 1);
        p.pass(200);
        assertEquals(1, p.m.right);
    }

    @Test
    void aFightEndsThePose() {
        for (int k = 0; k < 2; k++) {
            Player p = new Player().pass(1000);
            assertEquals(1, p.m.poseOn);
            if (k == 0) p.s.leftBusy = true;
            else p.s.hurt = true;
            p.pass(200);
            assertEquals(0, p.m.poseOn, "gone " + (k == 0 ? "with a drawn bow" : "with a hit"));
            p.s.leftBusy = p.s.hurt = false;
            p.pass(1200);
            assertEquals(0, p.m.poseOn, "not in the middle of a fight");
            p.pass(1000);
            assertEquals(1, p.m.poseOn, "and back when it is over");
        }
    }

    /** Sneaking, swimming, climbing, riding, an emote…: nothing of ours, the model is the game's again. */
    @Test
    void whereTheGameHasItsOwnAnimationThereIsNone() {
        Player p = new Player().walking().pass(1000);
        p.s.upright = false;
        p.pass(100);
        assertTrue(p.m.on > 0 && p.m.on < 1, "softly: " + p.m.on);
        p.pass(150);
        assertEquals(0, p.m.on);
        p.s.upright = true;
        p.pass(250);
        assertEquals(1, p.m.on);
    }

    @Test
    void aJumpKeepsTheWalkAndEndsThePose() {
        Player p = new Player().pass(1000);
        p.s.grounded = false;
        p.pass(200);
        assertEquals(0, p.m.poseOn, "nobody crosses their arms falling down");
        assertEquals(1, p.m.on);
    }

    /** A jump as the game does it (twelve ticks): seen at once, gone with the ground, then the landing; every other time the other knee. */
    @Test
    void aJumpIsSeenFromTheGroundToTheGround() {
        Player p = new Player().pass(500);
        boolean[] knees = new boolean[2];
        for (int n = 0; n < 2; n++) {
            float v = 0.42f;
            p.s.grounded = false;
            for (int tick = 0; tick < 12; tick++) {
                p.s.rise = v;
                p.pass(50);
                v = (v - 0.08f) * 0.98f;
                if (tick >= 2) assertEquals(1, p.m.air, "in the air at tick " + tick);
            }
            assertTrue(p.m.leaps && p.m.pace < -0.5f, "coming down: " + p.m.pace);
            knees[n] = p.m.knee;
            p.s.rise = 0;
            p.s.grounded = true;
            p.pass(16);
            assertEquals(p.now, p.m.landAt);
            p.pass(400);
            assertEquals(0, p.m.air);
            assertTrue(p.now - p.m.landAt > Movers.LAND_MS);
        }
        assertTrue(knees[0] != knees[1], "the knees take turns");
    }

    /** Hop, hop, hop: the game does not always tell of the moment another player's feet touched the ground in between. */
    @Test
    void oneJumpAfterAnotherWithoutTheGround() {
        Player p = new Player().pass(500);
        p.s.grounded = false;
        boolean knee = false;
        for (int n = 0; n < 4; n++) {
            float v = 0.42f;
            for (int tick = 0; tick < 12; tick++) {
                p.s.rise = v;
                p.pass(50);
                v = (v - 0.08f) * 0.98f;
                if (n > 0 || tick >= 2) assertEquals(1, p.m.air, "jump " + n + ", tick " + tick);
                if (tick == 2) {
                    assertTrue(p.m.pace > 0.3f, "going up: " + p.m.pace);
                    if (n > 0) assertTrue(p.m.knee != knee, "the other knee");
                    knee = p.m.knee;
                }
            }
        }
    }

    /** A step down a stair is no jump, a long fall is one, and whoever floats, flies or hangs in the air stands as the game has them. */
    @Test
    void whatIsNoJump() {
        Player p = new Player().walking().pass(500);
        p.s.grounded = false;
        p.s.rise = -0.3f;
        p.pass(250);
        assertEquals(0, p.m.air, "a stair");
        p.s.rise = -0.7f;
        p.pass(250);
        assertEquals(1, p.m.air, "off a cliff");
        p.pass(3000);
        assertEquals(1, p.m.air, "and all the way down");
        p.s.rise = -0.05f;
        p.pass(200);
        assertEquals(0, p.m.air, "slow falling");
        Player q = new Player().pass(500);
        q.s.grounded = false;
        q.s.floats = true;
        q.s.rise = 0.3f;
        q.pass(300);
        assertEquals(0, q.m.air, "in water, or flying");
    }

    @Test
    void anotherOnePickedInTheLauncherChangesPlacesSoftly() {
        Player p = new Player().walking().pass(1000);
        p.walk = "walk_king";
        p.pass(64);
        assertEquals("walk_zombie", p.m.walk, "the old one goes first");
        assertTrue(p.m.walkOn < 1);
        p.pass(500);
        assertEquals("walk_king", p.m.walk);
        assertEquals(1, p.m.walkOn);
        p.walk = null;
        p.pass(400);
        assertEquals(0, p.m.walkOn);
        assertEquals(null, p.m.walk);
        p.walk = "walk_ninja";
        p.pass(64);
        assertTrue(p.m.walkOn > 0 && p.m.walkOn < 1);
    }

    @Test
    void itemsComeIntoTheHandsSoftlyAndTheBodyBanksIntoABend() {
        Player p = new Player().walking().pass(1000);
        p.s.rightHolds = true;
        p.pass(96);
        assertTrue(p.m.holdR > 0 && p.m.holdR < 1);
        p.pass(200);
        assertEquals(1, p.m.holdR);
        assertEquals(0, p.m.holdL);
        // turning right (the game's angle grows): over the right wing, which is the negative side of the model
        for (int i = 0; i < 40; i++) {
            p.s.bodyYaw += 3;
            p.pass(16);
        }
        assertTrue(p.m.turn < -0.6f, "" + p.m.turn);
        for (int i = 0; i < 40; i++) {
            p.s.bodyYaw -= 3;
            p.pass(16);
        }
        assertTrue(p.m.turn > 0.6f, "" + p.m.turn);
        // once round is no turn at all
        p.pass(1500);
        p.s.bodyYaw += 360;
        p.pass(16);
        assertEquals(0, p.m.turn, 0.02f);
    }

    /** The skin and each piece of armour are posed one after another in a picture: they must not differ. */
    @Test
    void everyPartOfOnePictureGetsTheSame() {
        Player p = new Player().walking().pass(1000);
        p.s.upright = false;
        p.pass(48);
        float on = p.m.on;
        Movers.step(p.m, p.walk, p.pose, p.s, p.now + 1);
        Movers.step(p.m, p.walk, p.pose, p.s, p.now + 2);
        assertEquals(on, p.m.on);
    }

    @Test
    void nobodyWithoutOneIsTouched() {
        float[] rig = new float[EmoteRig.SIZE], was = new float[EmoteRig.SIZE];
        EmoteRig.stand(rig);
        EmoteRig.stand(was);
        Movers.Seen s = new Movers.Seen();
        s.upright = s.grounded = true;
        s.speed = 1;
        pl.hammershop.client.module.Modules.moves = null; // (a game version that cannot pose a player)
        assertFalse(Movers.pose("b".repeat(32), false, s, START, rig));
        assertFalse(Movers.pose(null, true, s, START, rig));
        assertArrayEquals(was, rig);
    }
}
