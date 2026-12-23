package pl.hammershop.client.core;

import com.google.gson.JsonObject;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import pl.hammershop.client.api.Game;
import pl.hammershop.client.module.Modules;
import pl.hammershop.client.module.Setting;
import pl.hammershop.client.preview.FakePlatform;

import java.awt.image.BufferedImage;
import java.util.List;

import javax.imageio.ImageIO;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Emotki w duecie and Reakcje: whom an invite goes to, the turn and step towards the partner, the poll's answer
 * (duo emotes with a start ahead, the invite, reactions), the two halves of a duo – and that the hands of a high five
 * really meet.
 */
class DuoTest {
    private static final String A = "0123456789abcdef0123456789abcdef";
    private static final String B = "fedcba9876543210fedcba9876543210";

    @BeforeAll
    static void start() throws java.io.IOException {
        pl.hammershop.client.Hammer.init(new FakePlatform(java.nio.file.Files.createTempDirectory("hammer-duo")));
        Lang.load("pl_pl");
    }

    @AfterEach
    void clean() {
        Emotes.clear();
        Duo.clear();
        Reactions.clear();
        switchSetting(Modules.emotes, "duo", true);
        switchSetting(Modules.reactions, "others", true);
    }

    private static void switchSetting(pl.hammershop.client.module.Module m, String id, boolean on) {
        for (Setting<?> s : m.settings) if (s.id.equals(id)) ((Setting.Bool) s).set(on);
    }

    // ───────────── the lists ─────────────

    @Test
    void theDuoEmotesAndReactions() {
        assertEquals(List.of("highfive", "hug", "duodance"), Emotes.DUO);
        assertEquals(List.of("highfive"), Emotes.FREE_DUO);
        for (String id : Emotes.DUO) {
            assertTrue(Emotes.known(id) && Emotes.duo(id), id);
            assertFalse(Emotes.IDS.contains(id), id + " is not played alone");
            assertTrue(Lang.has("emote." + id), id + " has a name");
        }
        assertTrue(Emotes.allowed("highfive", false, null), "everyone may invite to a high five");
        assertFalse(Emotes.allowed("hug", false, null), "a hug needs Hammer+ (or owning it)");
        assertTrue(Emotes.allowed("hug", true, null));
        assertEquals(List.of("gg", "heart", "laugh", "thumbsup", "wow", "sad", "fire", "hammer"), Reactions.IDS);
        for (String id : Reactions.IDS) assertTrue(Lang.has("reaction." + id), id);
    }

    @Test
    void theWheelHasAPageForTwo() {
        int duo = Emotes.duoPage();
        assertEquals(Emotes.petPage() - 1, duo, "„W duecie” comes after the emotes played alone, before „Zwierzak”");
        int found = 0;
        for (int s = 0; s < Emotes.PAGE; s++) {
            String id = Emotes.at(duo, s);
            if (id == null) continue;
            assertTrue(Emotes.duo(id));
            found++;
        }
        assertEquals(Emotes.DUO.size(), found);
        assertEquals("highfive", Emotes.at(duo, 0), "the free one at the top");
        for (int p = 0; p < duo; p++) for (int s = 0; s < Emotes.PAGE; s++) assertFalse(Emotes.duo(Emotes.at(p, s)), "no duo emote on the other pages");
    }

    // ───────────── whom an invite goes to ─────────────

    private static Game.Nearby at(String uuid, double x, double z) {
        return new Game.Nearby(uuid, uuid.substring(0, 4), x, 64, z);
    }

    @Test
    void theInviteGoesToWhoIsLookedAtOrRightInFront() {
        // facing +z (yaw 0), level
        Game.Nearby ahead = at(A, 0.2, 3);
        Game.Nearby side = at(B, 2.5, 1.2);
        assertEquals(A, Duo.target(0, 64, 0, 0, 0, List.of(side, ahead)).uuid(), "the one looked at");
        // looking at B (to the right of the line of sight is -x, so B at +x is to the left: yaw -64° faces it)
        float yawToB = (float) Math.toDegrees(Math.atan2(-2.5, 1.2));
        assertEquals(B, Duo.target(0, 64, 0, yawToB, 0, List.of(ahead, side)).uuid());
        // nobody looked at: the nearest one within 60° in front
        Game.Nearby off = at(A, 1.5, 2.2);
        assertEquals(A, Duo.target(0, 64, 0, 0, 0, List.of(off)).uuid());
        // behind, or too far: nobody
        assertNull(Duo.target(0, 64, 0, 0, 0, List.of(at(A, 0, -2))));
        assertNull(Duo.target(0, 64, 0, 0, 0, List.of(at(A, 0, Duo.RANGE + 0.5))));
        assertNull(Duo.target(0, 64, 0, 0, 0, List.of()));
        // looking down at the feet of one close by still counts
        assertEquals(A, Duo.target(0, 64, 0, 0, 40, List.of(at(A, 0, 1.6))).uuid());
    }

    @Test
    void closeEnoughToAccept() {
        assertTrue(Duo.closeEnough(0, 64, 0, at(A, 2, 2)));
        assertFalse(Duo.closeEnough(0, 64, 0, at(A, 3, 2)));
        assertFalse(Duo.closeEnough(0, 64, 0, null));
    }

    // ───────────── turned to each other, a step in ─────────────

    @Test
    void theBodyTurnsToThePartner() {
        // facing +z, partner straight ahead: no turn; on the left (+x): a quarter turn one way, on the right the other
        assertEquals(0, Duo.face(0, 0, 0, 0, 3), 1e-5);
        assertEquals(-Math.PI / 2, Duo.face(0, 0, 0, 3, 0), 1e-5);
        assertEquals(Math.PI / 2, Duo.face(0, 0, 0, -3, 0), 1e-5);
        assertEquals(Math.PI, Math.abs(Duo.face(0, 0, 0, 0, -3)), 1e-5, "behind: half a turn");
        // the body's own yaw is taken off, the answer stays within half a turn
        assertEquals(0, Duo.face(270, 0, 0, 3, 0), 1e-5, "yaw 270 faces +x already");
        assertEquals(0, Duo.face(-90, 0, 0, 3, 0), 1e-5);
        for (float yaw = -720; yaw <= 720; yaw += 37) {
            float f = Duo.face(yaw, 1, 2, -4, 7);
            assertTrue(f >= -Math.PI - 1e-5 && f <= Math.PI + 1e-5);
        }
    }

    @Test
    void theStepClosesTheGapButNeverWalksThrough() {
        assertEquals(0, Duo.reach("highfive", 0.7), 1e-5, "closer than the hands want: no step");
        assertEquals(0, Duo.reach("highfive", Duo.contact("highfive")), 1e-5);
        assertEquals((2.15 - Duo.contact("highfive")) / 2 * 16, Duo.reach("highfive", 2.15), 1e-4, "each one half the gap (model pixels)");
        assertEquals(1.5 * 16, Duo.reach("highfive", 9), 1e-5, "never more than a block and a half each");
        assertTrue(Duo.contact("hug") < Duo.contact("highfive"), "a hug stands closer");
        assertEquals(0, Duo.reach("hug", Double.NaN), 1e-5);
    }

    /**
     * Where a hand is (blocks, in the world): a player at (px, pz) whose drawn body faces `yaw` (degrees, the game's),
     * posed with `pose` – through EmoteRig as the game's model and the wheel's figure do. right: the right hand.
     */
    private static double[] hand(float[] pose, double px, double pz, float yaw, boolean right) {
        float[] rig = new float[EmoteRig.SIZE];
        EmoteRig.stand(rig);
        EmoteRig.apply(pose, rig);
        int part = right ? 2 : 3;
        double[] p = {rig[part * 6], rig[part * 6 + 1], rig[part * 6 + 2]};
        double xr = rig[part * 6 + 3], yr = rig[part * 6 + 4], zr = rig[part * 6 + 5];
        // the hand: the middle of the arm's lower end, 10 pixels down from the shoulder's pivot (1 to the outside)
        double[] v = {right ? -1 : 1, 10, 0};
        v = rotX(v, xr);
        v = rotY(v, yr);
        v = rotZ(v, zr);
        double mx = p[0] + v[0], my = p[1] + v[1], mz = p[2] + v[2];
        // the model's space to the world: mirrored (x and y), turned by 180° - yaw, feet at 24 pixels
        double sx = -mx / 16, sy = (24 - my) / 16, sz = mz / 16;
        double a = Math.toRadians(180 - yaw);
        double wx = Math.cos(a) * sx + Math.sin(a) * sz;
        double wz = -Math.sin(a) * sx + Math.cos(a) * sz;
        return new double[] {px + wx, sy, pz + wz};
    }

    private static double dist(double[] a, double[] b) {
        return Math.sqrt(Math.pow(a[0] - b[0], 2) + Math.pow(a[1] - b[1], 2) + Math.pow(a[2] - b[2], 2));
    }

    private static double[] rotX(double[] v, double a) {
        double c = Math.cos(a), s = Math.sin(a);
        return new double[] {v[0], c * v[1] - s * v[2], s * v[1] + c * v[2]};
    }

    private static double[] rotY(double[] v, double a) {
        double c = Math.cos(a), s = Math.sin(a);
        return new double[] {c * v[0] + s * v[2], v[1], -s * v[0] + c * v[2]};
    }

    private static double[] rotZ(double[] v, double a) {
        double c = Math.cos(a), s = Math.sin(a);
        return new double[] {c * v[0] - s * v[1], s * v[0] + c * v[1], v[2]};
    }

    /** The pose of one half at `t`, turned to and stepping towards a partner `apart` blocks away, straight ahead. */
    private static float[] half(String id, float t, int role, double apart) {
        float[] pose = new float[Emotes.SIZE];
        Emotes.pose(id, t, role, pose);
        pose[Emotes.FACE] = 0;
        pose[Emotes.STEP] *= Duo.reach(id, apart);
        return pose;
    }

    @Test
    void theHandsOfAHighFiveMeet() {
        // from close by to three blocks apart: the step in brings the two palms together at the slap
        for (double apart : new double[] {1.2, 1.6, 2.2, 3.0}) {
            float t = Emotes.HIGHFIVE_HIT;
            double[] mine = hand(half("highfive", t, 0, apart), 0, 0, 0, true);
            double[] theirs = hand(half("highfive", t, 1, apart), 0, apart, 180, false);
            double gap = dist(mine, theirs);
            assertTrue(gap < 0.3, "the palms meet " + apart + " blocks apart (" + String.format("%.2f", gap) + " between them)");
            assertTrue(mine[1] > 1.6, "high up: " + mine[1]);
        }
        for (double apart : new double[] {1.2, 2.2, 3.0}) {
            float t = Emotes.DUO_FIVE;
            double[] r0 = hand(half("duodance", t, 0, apart), 0, 0, 0, true);
            double[] l1 = hand(half("duodance", t, 1, apart), 0, apart, 180, false);
            double[] l0 = hand(half("duodance", t, 0, apart), 0, 0, 0, false);
            double[] r1 = hand(half("duodance", t, 1, apart), 0, apart, 180, true);
            assertTrue(dist(r0, l1) < 0.3 && dist(l0, r1) < 0.3, "the double five of the dance meets " + apart + " blocks apart");
        }
        // a moment before, the hands are still apart
        double[] mine = hand(half("highfive", 0.3f, 0, 2.2), 0, 0, 0, true);
        double[] theirs = hand(half("highfive", 0.3f, 1, 2.2), 0, 2.2, 180, false);
        assertTrue(Math.abs(mine[2] - theirs[2]) > 0.5);
    }

    @Test
    void theTwoHalvesAreMirrorImages() {
        float[] a = new float[Emotes.SIZE];
        float[] b = new float[Emotes.SIZE];
        for (String id : List.of("highfive", "duodance")) {
            float t = Emotes.length(id) / 2000f;
            Emotes.pose(id, t, 0, a);
            Emotes.pose(id, t, 1, b);
            assertEquals(a[Emotes.RIGHT_ARM], b[Emotes.LEFT_ARM], 1e-5, id + ": my right arm is their left");
            assertEquals(a[Emotes.RIGHT_ARM + 2], -b[Emotes.LEFT_ARM + 2], 1e-5, id);
            assertEquals(a[Emotes.SWAY], -b[Emotes.SWAY], 1e-5, id);
            assertEquals(a[Emotes.STEP], b[Emotes.STEP], 1e-5, id + ": both step in alike");
            assertEquals(a[Emotes.WEIGHT], b[Emotes.WEIGHT], 1e-5);
        }
        // the hug: the same arms (one over the shoulder, one under), who accepted a moment behind
        Emotes.pose("hug", 2.0f, 0, a);
        Emotes.pose("hug", 2.08f, 1, b);
        assertEquals(a[Emotes.RIGHT_ARM], b[Emotes.RIGHT_ARM], 1e-5);
        // every duo pose is whole and in reach of the game's numbers
        for (String id : Emotes.DUO) {
            float len = Emotes.length(id) / 1000f;
            for (int role = 0; role < 2; role++) {
                for (float t = 0; t <= len; t += 0.05f) {
                    Emotes.pose(id, t, role, a);
                    for (int k = Emotes.BEND; k < Emotes.SIZE; k++) assertTrue(Float.isFinite(a[k]), id + " " + t + " " + k);
                    assertTrue(a[Emotes.STEP] >= -1e-4 && a[Emotes.STEP] <= 1 + 1e-4, id + ": the step is a share of the way");
                }
                Emotes.pose(id, len * 0.5f, role, a);
                assertEquals(1, a[Emotes.WEIGHT], 1e-3);
                Emotes.pose(id, -0.4f, role, a);
                assertEquals(0, a[Emotes.WEIGHT], "not yet started (the website starts it a little ahead)");
            }
        }
    }

    // ───────────── the poll's answer ─────────────

    @Test
    void thePollTellsADuoWithItsPartnerAndAStartAhead() {
        long now = System.currentTimeMillis();
        String body = "{\"emotes\":{\"" + A + "\":{\"emote\":\"highfive\",\"ago\":-900,\"with\":\"" + B + "\",\"role\":0},"
                + "\"" + B + "\":{\"emote\":\"highfive\",\"ago\":-900,\"with\":\"" + A + "\",\"role\":1}}}";
        Emotes.accept(List.of(A, B), body, now);
        Emotes.Playing a = Emotes.of(A, false);
        Emotes.Playing b = Emotes.of(B, false);
        assertNotNull(a);
        assertNotNull(b);
        assertEquals(B, a.with());
        assertEquals(0, a.role());
        assertEquals(1, b.role());
        assertEquals(a.startedAt(), b.startedAt(), "the same moment for both");
        assertTrue(a.seconds(System.currentTimeMillis()) != 0);
        // a duo without a proper partner, or an unknown one, is nothing
        Emotes.accept(List.of(A), "{\"emotes\":{\"" + A + "\":{\"emote\":\"hug\",\"ago\":0,\"with\":\"nobody\"}}}", now);
        assertNull(Emotes.of(A, false));
        Emotes.accept(List.of(A), "{\"emotes\":{\"" + A + "\":{\"emote\":\"kiss\",\"ago\":0,\"with\":\"" + B + "\"}}}", now);
        assertNull(Emotes.of(A, false));
        // a start too far ahead is cut to the most the website gives
        Emotes.accept(List.of(A), "{\"emotes\":{\"" + A + "\":{\"emote\":\"hug\",\"ago\":-60000,\"with\":\"" + B + "\",\"role\":1}}}", now);
        Emotes.Playing late = Emotes.of(A, false);
        assertNotNull(late);
        assertTrue(late.startedAt() - now <= Duo.LEAD_MAX_MS);
    }

    @Test
    void anInviteIsShownOnlyWhileInvitesAreWanted() {
        long now = System.currentTimeMillis();
        JsonObject o = new JsonObject();
        o.addProperty("from", A);
        o.addProperty("emote", "hug");
        o.addProperty("ago", 3000);
        o.addProperty("left", 12000);
        assertTrue(Duo.listening(), "invites are wanted by default");
        Duo.offered(o, now);
        Duo.Offer offer = Duo.offer();
        assertNotNull(offer);
        assertEquals(A, offer.from());
        assertEquals("hug", offer.emote());
        assertEquals(0.8f, offer.left(now), 1e-3, "12 of 15 seconds left");
        assertFalse(offer.over(now));
        assertTrue(offer.over(now + 12_001));
        // a solo emote or a bad account is never an invite
        Duo.clear();
        o.addProperty("emote", "wave");
        Duo.offered(o, now);
        assertNull(Duo.offer());
        o.addProperty("emote", "highfive");
        o.addProperty("from", "x");
        Duo.offered(o, now);
        assertNull(Duo.offer());
        // „Zaproszenia do emotek w duecie” off
        o.addProperty("from", A);
        switchSetting(Modules.emotes, "duo", false);
        assertFalse(Duo.listening());
        Duo.offered(o, now);
        assertNull(Duo.offer());
    }

    // ───────────── Reakcje ─────────────

    @Test
    void reactionsComeWithThePoll() {
        assertTrue(Reactions.on() && Reactions.showOthers(), "on by default");
        long now = System.currentTimeMillis();
        Emotes.accept(List.of(A, B), "{\"emotes\":{},\"reactions\":{\"" + A + "\":{\"reaction\":\"gg\",\"ago\":800},\"" + B + "\":{\"reaction\":\"boo\",\"ago\":0}}}", now);
        Reactions.Shown s = Reactions.of(A, false);
        assertNotNull(s);
        assertEquals("gg", s.id());
        assertNull(Reactions.of(B, false), "an unknown reaction is nothing");
        // „Reakcje innych graczy” off: not drawn
        switchSetting(Modules.reactions, "others", false);
        assertNull(Reactions.of(A, false));
        // an answer from an older website without "reactions": nobody shows one
        switchSetting(Modules.reactions, "others", true);
        Emotes.accept(List.of(A), "{\"emotes\":{}}", now);
        assertNull(Reactions.of(A, false));
    }

    @Test
    void theReactionPopsUpBouncesAndFades() {
        assertEquals(0, Reactions.scale(0), 1e-4, "out of nothing");
        assertTrue(Reactions.scale(0.15f) > 1.05f, "a little too big");
        assertEquals(1, Reactions.scale(1.2f), 0.04, "settled");
        assertEquals(0, Reactions.scale(Reactions.SHOW_MS / 1000f + 0.01f), 1e-4, "gone");
        assertEquals(1, Reactions.alpha(1.0f), 1e-4);
        assertTrue(Reactions.alpha(2.9f) < 0.5f, "fading at the end");
        assertTrue(Reactions.rise(2.5f) > Reactions.rise(0.5f), "floats up");
        for (float t = 0; t <= 3.2f; t += 0.01f) {
            assertTrue(Reactions.scale(t) >= 0 && Reactions.scale(t) < 1.5f);
            assertTrue(Reactions.alpha(t) >= 0 && Reactions.alpha(t) <= 1);
            assertTrue(Math.abs(Reactions.tilt(t)) < 0.3f);
        }
    }

    @Test
    void theAtlasHasEveryPicture() throws Exception {
        BufferedImage atlas = ImageIO.read(DuoTest.class.getResourceAsStream("/assets/hammerclient/textures/reactions.png"));
        assertEquals(Reactions.ATLAS_W, atlas.getWidth());
        assertEquals(Reactions.ATLAS_H, atlas.getHeight());
        assertNull(DuoTest.class.getResource("/assets/hammerclient/textures/reactions.png.mcmeta"), "sharp pixels: no blur");
        for (int i = 0; i < Reactions.IDS.size(); i++) {
            int drawn = 0;
            int dark = 0;
            for (int y = 0; y < Reactions.CELL; y++) {
                for (int x = 0; x < Reactions.CELL; x++) {
                    int c = atlas.getRGB(i * Reactions.CELL + x, y);
                    if (c >>> 24 == 0) continue;
                    drawn++;
                    if (((c >> 16) & 0xFF) + ((c >> 8) & 0xFF) + (c & 0xFF) < 120) dark++;
                }
            }
            assertTrue(drawn > 250, Reactions.IDS.get(i) + " is drawn");
            assertTrue(dark > 40, Reactions.IDS.get(i) + " has its dark outline");
        }
    }
}
