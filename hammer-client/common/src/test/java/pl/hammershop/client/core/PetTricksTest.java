package pl.hammershop.client.core;

import com.google.gson.JsonObject;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.List;
import java.util.Random;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** Sztuczki zwierzaka: every pet's every trick, dancing along, and what the poll says about others' pets. */
class PetTricksTest {
    /** Flat ground at y 0. */
    private static final Pets.Floor FLAT = (x, z, from, to, water) -> {
        water[0] = false;
        return from >= 0 && to <= 0 ? 0 : Double.NaN;
    };
    private static final String THEM = "0123456789ab4def8123456789abcdef";

    @BeforeEach
    @AfterEach
    void clean() {
        Pets.clear();
        PetTricks.clear();
    }

    private static List<Cosmetics.Item> pets() {
        List<Cosmetics.Item> out = new ArrayList<>();
        for (Cosmetics.Item i : Cosmetics.items()) if (Cosmetics.PET.equals(i.slot)) out.add(i);
        return out;
    }

    /** A pet by a player who stands at 0, 0 looking south, `before` ticks after it came, then `ticks` more doing `act`. */
    private static Pets.Pet run(String pet, int act, String with, int ticks) {
        Pets.clear();
        for (int t = 0; t < 30 + ticks; t++) {
            Pets.begin();
            if (t < 30) Pets.follow("me", pet, 0, 0, 0, 0, true, FLAT);
            else Pets.follow("me", pet, 0, 0, 0, 0, true, FLAT, act, (t - 30) * 0.05f, with, false);
            Pets.end();
        }
        return Pets.all().iterator().next();
    }

    @Test
    void everyPetHasEveryTrickAndComesBackToItself() {
        List<Cosmetics.Item> pets = pets();
        assertEquals(3, pets.stream().filter(p -> p.season > 0).count(), "three of them from the seasons");
        assertTrue(pets.size() > 30, pets.size() + " pets");
        float[] f = new float[PetMoves.SIZE];
        for (Cosmetics.Item item : pets) {
            PetMoves.Build build = new PetMoves.Build(item);
            for (String trick : PetTricks.IDS) {
                int act = act(trick);
                float len = "sit".equals(trick) ? 8 : PetTricks.length(trick) / 1000f;
                float moved = 0;
                float[] last = null;
                for (float t = 0; t <= len + 0.001f; t += 0.02f) {
                    PetMoves.fill(item, build, act, t, Math.max(0, t - PetMoves.GO) * PetTricks.BEAT, null, f);
                    for (int i = 0; i < f.length; i++) assertTrue(Float.isFinite(f[i]), item.id + " " + trick + " " + i + " at " + t);
                    assertTrue(f[PetMoves.TALL] > 0.45f && f[PetMoves.TALL] < 1.7f, item.id + " " + trick + " squashed to " + f[PetMoves.TALL]);
                    assertTrue(Math.abs(f[PetMoves.SIDE]) < 0.8f && Math.abs(f[PetMoves.AHEAD]) < 0.8f, item.id + " " + trick + " stays on its stage");
                    assertTrue(f[PetMoves.UP] > -0.35f && f[PetMoves.UP] < 1.4f, item.id + " " + trick + " jumps " + f[PetMoves.UP]);
                    for (int i = 0; i < PetMoves.SHUT; i++) if (i != PetMoves.WIDE && i != PetMoves.TALL) moved = Math.max(moved, Math.abs(f[i]));
                    // no jerk: between two frames of 50 FPS nothing jumps (a click of a machine and a spin are quick, not instant)
                    if (last != null) for (int i = 0; i < PetMoves.SHUT; i++) {
                        boolean angle = i == PetMoves.YAW || i == PetMoves.PITCH || i == PetMoves.ROLL || i == PetMoves.LOOK;
                        double by = angle ? Math.IEEEremainder(f[i] - last[i], 2 * Math.PI) : f[i] - last[i];
                        assertTrue(Math.abs(by) < (angle ? 1.25 : 0.45), item.id + " " + trick + " jerks (" + i + ") at " + t + ": " + last[i] + " → " + f[i]);
                    }
                    last = f.clone();
                }
                assertTrue(moved > (trick.equals("sit") ? 0.05f : 0.3f), item.id + " really does " + trick);
                if (trick.equals("sit")) continue;
                // at the end it is what it was: whole turns, nothing leaning, nothing squashed
                double turn = 2 * Math.PI;
                for (int i = 0; i < PetMoves.SHUT; i++) {
                    float rest = i == PetMoves.WIDE || i == PetMoves.TALL ? 1 : 0;
                    double off = f[i] - rest;
                    if (i == PetMoves.YAW || i == PetMoves.PITCH || i == PetMoves.ROLL || i == PetMoves.LOOK) off = Math.IEEEremainder(off, turn);
                    assertEquals(0, off, 0.06, item.id + " after " + trick + " (" + i + ")");
                }
            }
        }
    }

    @Test
    void aSpinAndASaltoAreDifferentFromPetToPet() {
        // the same moment of the same trick is not the same pose for everybody
        java.util.Set<String> spins = new java.util.HashSet<>();
        java.util.Set<String> flips = new java.util.HashSet<>();
        java.util.Set<String> dances = new java.util.HashSet<>();
        float[] f = new float[PetMoves.SIZE];
        for (Cosmetics.Item item : pets()) {
            PetMoves.Build build = new PetMoves.Build(item);
            PetMoves.fill(item, build, PetMoves.SPIN, 1.9f, 0, null, f);
            spins.add(java.util.Arrays.toString(f));
            PetMoves.fill(item, build, PetMoves.FLIP, 1.55f, 0, null, f);
            flips.add(java.util.Arrays.toString(f));
            PetMoves.fill(item, build, PetMoves.DANCE, 2.4f, 1.7f * PetTricks.BEAT, null, f);
            dances.add(java.util.Arrays.toString(f));
        }
        assertTrue(spins.size() >= 11, "ways to spin: " + spins.size());
        assertTrue(flips.size() >= 9, "ways to flip: " + flips.size());
        assertTrue(dances.size() >= 24, "ways to dance: " + dances.size());
    }

    @Test
    void siadHoldsUntilItsPlayerIsFarAway() {
        for (String id : new String[] {"fox", "penguin", "slime", "owl", "ghost", "ufo"}) {
            Cosmetics.Item item = Cosmetics.item(id);
            Pets.Pet p = run(id, PetMoves.SIT, null, 120);
            Pets.View v = p.view(1, new Pets.View());
            assertEquals(1f, v.sit, 0.01f, id + " sits");
            assertEquals(PetMoves.SIT, p.act());
            assertEquals(item.walks ? 0 : item.bottom, v.y, 0.08, id + " sits on the ground");
            double sx = v.x;
            double sz = v.z;
            // turned to its player, looking up at them
            double to = Math.toDegrees(Math.atan2(v.x, -v.z));
            assertEquals(0, Math.IEEEremainder(v.yaw - to, 360), 12, id + " looks at its player");
            assertTrue(v.gaze > 0.15f, id + " looks up at them");
            // they walk 7 blocks away: it stays; 12: it gets up and comes after them
            for (int t = 0; t < 40; t++) step(id, 7, PetMoves.SIT, 6 + t * 0.05f);
            v = Pets.all().iterator().next().view(1, v);
            assertEquals(sx, v.x, 0.3, id + " stays where it was told to");
            assertEquals(sz, v.z, 0.3);
            assertFalse(Pets.released("me"));
            for (int t = 0; t < 160; t++) step(id, 12, PetMoves.SIT, 8 + t * 0.05f);
            assertTrue(Pets.released("me"));
            v = Pets.all().iterator().next().view(1, v);
            assertTrue(Math.hypot(v.x - 12, v.z) < 2.5, id + " runs after its player: " + v.x);
        }
    }

    private static void step(String pet, double x, int act, float t) {
        Pets.begin();
        Pets.follow("me", pet, x, 0, 0, 0, true, FLAT, act, t, null, false);
        Pets.end();
    }

    @Test
    void tricksAreShownInFrontOfTheirPlayer() {
        for (Cosmetics.Item item : pets()) {
            for (int act : new int[] {PetMoves.SPIN, PetMoves.FLIP, PetMoves.DANCE}) {
                Pets.Pet p = run(item.id, act, null, 30);
                Pets.View v = p.view(1, new Pets.View());
                assertTrue(v.z > 0.9, item.id + " comes round to the front: " + v.z);
                assertEquals(act, p.act(), item.id + " is at it");
                assertEquals(0, Math.IEEEremainder(v.yaw - Math.toDegrees(Math.atan2(v.x, -v.z)), 360), 25, item.id + " faces its player");
            }
            Pets.Pet p = run(item.id, PetMoves.LOVE, null, 40);
            Pets.View v = p.view(1, new Pets.View());
            assertTrue(Math.hypot(v.x, v.z) < 1.25, item.id + " comes close: " + Math.hypot(v.x, v.z));
            // a wall in front: it shows it beside them instead, never inside the wall
            Pets.Floor wall = (x, z, from, to, water) -> {
                water[0] = false;
                double top = z > 0.9 ? 3 : 0;
                return from < top ? Math.min(Math.floor(from) + 1, top) : to <= top ? top : Double.NaN;
            };
            Pets.clear();
            for (int t = 0; t < 60; t++) {
                Pets.begin();
                Pets.follow("me", item.id, 0, 0, 0, 0, true, wall, t < 20 ? PetMoves.NONE : PetMoves.SPIN, Math.max(0, t - 20) * 0.05f, null, false);
                Pets.end();
            }
            v = Pets.all().iterator().next().view(1, v);
            assertTrue(v.z < 0.95, item.id + " is not in the wall: " + v.z);
            assertEquals(PetMoves.SPIN, Pets.all().iterator().next().act());
        }
    }

    /** Seen through the player's own eyes everything happens where they see it: out in front, on the ground too. */
    @Test
    void inFirstPersonThePetComesIntoSight() {
        for (Cosmetics.Item item : pets()) {
            for (int act : new int[] {PetMoves.SIT, PetMoves.SPIN, PetMoves.FLIP, PetMoves.DANCE, PetMoves.LOVE}) {
                Pets.clear();
                for (int t = 0; t < 75; t++) {
                    Pets.begin();
                    Pets.follow("me", item.id, 0, 0, 0, 0, true, FLAT, t < 30 ? PetMoves.NONE : act, Math.max(0, t - 30) * 0.05f, null, true);
                    Pets.end();
                }
                Pets.Pet p = Pets.all().iterator().next();
                Pets.View v = p.view(1, new Pets.View());
                // the eyes are 1.62 up, the view reaches 35° down: its middle has to be above that line
                double middle = v.y + (item.walks ? 0.35 : 0);
                double down = Math.toDegrees(Math.atan2(1.62 - middle, v.z));
                assertTrue(v.z > 1 && down < 33 && Math.abs(v.x) < 1.2, item.id + " " + act + " at " + v.x + " " + v.y + " " + v.z);
                assertEquals(act, p.act(), item.id);
            }
        }
    }

    @Test
    void petsDanceAlongOnTheSameBeat() {
        for (String e : new String[] {"dance", "floss", "guitar", "robot", "chicken", "jacks", "duodance", "cheer"}) assertTrue(PetTricks.dances(e), e);
        for (String e : new String[] {"nod", "cry", "salute", "hug", "tpose"}) assertFalse(PetTricks.dances(e), e);
        assertFalse(PetTricks.dances(null));
        float[] f = new float[PetMoves.SIZE];
        for (Cosmetics.Item item : pets()) {
            PetMoves.Build build = new PetMoves.Build(item);
            for (String e : Emotes.IDS) {
                if (!PetTricks.dances(e)) continue;
                float len = Emotes.length(e) / 1000f;
                float moved = 0;
                for (float t = 0; t <= len; t += 0.02f) {
                    PetMoves.fill(item, build, PetMoves.ALONG, t, PetTricks.beatOf(e, t), e, f);
                    for (float v : f) assertTrue(Float.isFinite(v));
                    assertTrue(f[PetMoves.TALL] > 0.45f && f[PetMoves.TALL] < 1.7f, item.id + " " + e);
                    moved = Math.max(moved, Math.abs(f[PetMoves.UP]) + Math.abs(f[PetMoves.ROLL]) + Math.abs(f[PetMoves.NOD]) + Math.abs(f[PetMoves.PITCH]) + Math.abs(f[PetMoves.YAW]) + Math.abs(f[PetMoves.LEG_FL]));
                }
                assertTrue(moved > 0.3f, item.id + " dances to " + e + ": " + moved);
            }
            // beside its player, facing the same way
            Pets.Pet p = run(item.id, PetMoves.ALONG, "dance", 50);
            Pets.View v = p.view(1, new Pets.View());
            assertEquals(PetMoves.ALONG, p.act());
            assertTrue(Math.abs(v.x) > 0.8 && Math.abs(v.z) < 0.5, item.id + " beside its player: " + v.x + ", " + v.z);
            assertEquals(0, Math.IEEEremainder(v.yaw, 360), 10, item.id + " faces the way its player does");
        }
    }

    @Test
    void theWheelsPage() {
        assertEquals("sit", PetTricks.at(0));
        List<String> all = new ArrayList<>();
        for (int s = 0; s < Emotes.PAGE; s++) if (PetTricks.at(s) != null) all.add(PetTricks.at(s));
        assertEquals(PetTricks.IDS, all, "clockwise in the website's order");
        assertNull(PetTricks.at(8));
        for (String id : PetTricks.IDS) assertTrue(id.equals("sit") || PetTricks.length(id) > 3000 && PetTricks.length(id) <= 6000, id);
        assertFalse(PetTricks.known("emote"));
        assertFalse(PetTricks.known(null));
    }

    @Test
    void whatThePollSaysAboutOthersPets() {
        long now = System.currentTimeMillis();
        PetTricks.accept(List.of(THEM), tricks("sit", 60_000), now);
        PetTricks.Doing d = PetTricks.of(THEM, false);
        assertNotNull(d);
        assertEquals("sit", d.id());
        // the same answer a second later: it keeps its start
        PetTricks.accept(List.of(THEM), tricks("sit", 61_300), now + 1000);
        assertEquals(d, PetTricks.of(THEM, false));
        // a new trick, half a second old
        PetTricks.accept(List.of(THEM), tricks("flip", 500), now);
        d = PetTricks.of(THEM, false);
        assertEquals("flip", d.id());
        assertEquals(now - 500, d.at());
        // one that is over, one nobody knows, none at all
        PetTricks.accept(List.of(THEM), tricks("flip", 5900), now);
        assertNull(PetTricks.of(THEM, false));
        PetTricks.accept(List.of(THEM), tricks("sit", 0), now);
        PetTricks.accept(List.of(THEM), tricks("somersault", 0), now);
        assertNull(PetTricks.of(THEM, false));
        PetTricks.accept(List.of(THEM), tricks("sit", 0), now);
        PetTricks.accept(List.of(THEM), null, now);
        assertNull(PetTricks.of(THEM, false), "it got up");
    }

    private static JsonObject tricks(String id, long ago) {
        JsonObject t = new JsonObject();
        t.addProperty("trick", id);
        t.addProperty("ago", ago);
        JsonObject o = new JsonObject();
        o.add(THEM, t);
        return o;
    }

    @Test
    void sparksHeartsAndNotesComeOnTheirMoments() {
        for (Cosmetics.Item item : pets()) {
            for (int act : new int[] {PetMoves.SPIN, PetMoves.FLIP, PetMoves.DANCE, PetMoves.LOVE}) {
                java.util.Map<String, Integer> seen = new java.util.HashMap<>();
                int[] most = {0};
                int[] tick = {0};
                Pets.clear();
                Random rnd = new Random(1);
                for (int t = 0; t < 30 + 115; t++) {
                    Pets.begin();
                    Pets.follow("me", item.id, 0, 0, 0, 0, true, FLAT, t < 30 || t > 30 + lengthOf(act) / 50 ? PetMoves.NONE : act, Math.max(0, t - 30) * 0.05f, null, false);
                    Pets.end();
                    tick[0] = 0;
                    PetEffects.tick(Pets.all().iterator().next(), false, rnd, (type, x, y, z, color, size, vx, vy, vz) -> {
                        seen.merge(type, 1, Integer::sum);
                        tick[0]++;
                        assertTrue(Math.abs(x) < 3 && y > -0.5 && y < 3.5 && Math.abs(z) < 4, item.id + " " + type + " at " + x + ", " + y + ", " + z);
                    });
                    most[0] = Math.max(most[0], tick[0]);
                }
                assertTrue(most[0] <= 12, item.id + ": " + most[0] + " particles in one tick");
                if (act == PetMoves.LOVE) assertEquals(8, seen.getOrDefault("heart", 0), item.id + " hearts");
                else if (act == PetMoves.DANCE) assertTrue(seen.getOrDefault("note", 0) >= 8, item.id + " notes: " + seen);
                else assertFalse(seen.isEmpty(), item.id + " sparks");
            }
            // sitting is quiet
            Pets.Pet p = run(item.id, PetMoves.SIT, null, 60);
            PetEffects.tick(p, false, new Random(1), (type, x, y, z, color, size, vx, vy, vz) -> {
                throw new AssertionError("a sitting pet has no particles");
            });
        }
    }

    private static long lengthOf(int act) {
        return PetTricks.length(PetTricks.IDS.get(act - 1));
    }

    private static int act(String id) {
        return PetTricks.IDS.indexOf(id) + 1;
    }
}
