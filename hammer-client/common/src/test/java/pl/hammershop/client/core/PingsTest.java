package pl.hammershop.client.core;

import com.google.gson.JsonObject;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import pl.hammershop.client.Hammer;
import pl.hammershop.client.api.Keys;
import pl.hammershop.client.module.Modules;
import pl.hammershop.client.preview.FakePlatform;
import pl.hammershop.client.screens.PingsScreen;

import java.nio.file.Files;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** „Pingi”: a mark where one looks, friends in the very same place see it, and the website never learns where that is. */
class PingsTest {
    static final String ALA = "a".repeat(32);
    private FakePlatform platform;

    @BeforeEach
    void fresh() throws Exception {
        platform = new FakePlatform(Files.createTempDirectory("hammer-pings"));
        platform.inWorld = true;
        Hammer.init(platform);
        Chats.clear();
        Pings.clear();
        Sprays.world = null;
        platform.aimed = new double[] {12.5, 64, -30.25};
        Pings.tick();
    }

    @AfterEach
    void tidy() {
        Pings.clear();
        Chats.clear();
    }

    /** What a friend's game would have sent from the same place. */
    static JsonObject from(String by, String kind, String words, double x, double y, double z, long ago) {
        Pings.Place p = Pings.Place.of(words);
        JsonObject o = new JsonObject();
        o.addProperty("id", 7);
        o.addProperty("by", by);
        o.addProperty("kind", kind);
        o.addProperty("place", p.hash());
        o.addProperty("x", x + p.dx());
        o.addProperty("y", y);
        o.addProperty("z", z + p.dz());
        o.addProperty("ago", ago);
        return o;
    }

    private String here() {
        return Sprays.place(platform.worldHome(), platform.server(), platform.dimension());
    }

    private void tap(int heldTicks) throws InterruptedException {
        platform.pressed.add(Keys.PING.id);
        if (heldTicks > 0) platform.heldKeys.add(Keys.PING.id);
        Pings.tick();
        for (int i = 0; i < heldTicks; i++) {
            Thread.sleep(50);
            Pings.tick();
        }
        platform.heldKeys.remove(Keys.PING.id);
        Pings.tick();
    }

    @Test
    void aTapMarksTheSpotAndHoldingOpensTheWheel() throws Exception {
        tap(1);
        assertEquals(1, Pings.marks().size());
        Pings.Mark m = Pings.marks().get(0);
        assertArrayEquals(new double[] {12.5, 64, -30.25}, new double[] {m.x, m.y, m.z});
        assertTrue(m.own);
        assertEquals("here", m.kind);
        assertEquals(List.of(2), platform.softSounds);
        assertTrue(platform.chat.stream().anyMatch(s -> s.contains("Znajomi")), "said once why nobody else sees it: " + platform.chat);
        int said = platform.chat.size();
        // held: the wheel, and the mark goes where one looked when the key went down
        Thread.sleep(460);
        platform.pressed.add(Keys.PING.id);
        platform.heldKeys.add(Keys.PING.id);
        Pings.tick();
        for (int i = 0; i < 6; i++) {
            Thread.sleep(50);
            Pings.tick();
        }
        assertTrue(platform.shown instanceof PingsScreen);
        platform.aimed = new double[] {500, 10, 500};
        Pings.ping("danger");
        assertEquals(1, Pings.marks().size(), "the same spot: the new one in place of the old");
        assertEquals("danger", Pings.marks().get(0).kind);
        assertEquals(12.5, Pings.marks().get(0).x);
        assertEquals(said, platform.chat.size(), "not at every ping");
    }

    /** A key of ours without its place in the games' own numbering would be bound to nothing – and nothing would say so. */
    @Test
    void everyKeyWithADefaultHasOneInEveryGame() throws Exception {
        for (String file : List.of("../versions/src/main/java/pl/hammershop/client/fabric/FabricPlatform.java", "../versions/legacy/src/main/java/pl/hammershop/client/legacy/LegacyKeys.java")) {
            String source = Files.readString(java.nio.file.Path.of(file));
            for (Keys k : Keys.values()) if (k.defaultKey > 0 && !(k == Keys.SPRAY && file.contains("legacy"))) assertTrue // (1.8.9 has no graffiti)
                (source.contains("case " + k.name() + " ->"), k + " in " + file);
        }
    }

    @Test
    void nothingToAimAtIsSaidAndOnlyThreeOfOnesOwnStay() throws Exception {
        platform.aimed = null;
        tap(1);
        assertTrue(Pings.marks().isEmpty());
        assertEquals(1, platform.actionBars.size());
        for (int i = 0; i < 5; i++) {
            platform.aimed = new double[] {i * 5, 64, 0};
            tap(1);
            Thread.sleep(460);
        }
        assertEquals(List.of(10.0, 15.0, 20.0), Pings.marks().stream().map(m -> m.x).toList());
    }

    @Test
    void aFriendInTheSamePlaceIsSeenAnybodyElseIsNot() {
        platform.online = new java.util.ArrayList<>(List.of(platform.playerUuid(), ALA));
        Pings.accept(from(ALA, "go", here(), 100, 70, 5, 300));
        assertEquals(1, Pings.marks().size());
        Pings.Mark m = Pings.marks().get(0);
        assertEquals(100, m.x, 0.001);
        assertEquals(5, m.z, 0.001);
        assertFalse(m.own);
        // the newest of one kind counts
        Pings.accept(from(ALA, "go", here(), 90, 70, 5, 300));
        assertEquals(1, Pings.marks().size());
        // another server, another dimension, an old one, nonsense
        Pings.accept(from(ALA, "here", "ainny.pl|minecraft:overworld", 100, 70, 5, 0));
        Pings.accept(from(ALA, "here", here().replace("overworld", "the_nether"), 100, 70, 5, 0));
        Pings.accept(from(ALA, "here", here(), 100, 70, 5, 60_000));
        Pings.accept(from(ALA, "atak", here(), 100, 70, 5, 0));
        Pings.accept(from(ALA, "here", here(), 9e7, 70, 5, 0));
        Pings.accept(new JsonObject());
        assertEquals(1, Pings.marks().size());
        // another lobby behind the same address: the friend is not in this Tab list
        platform.online.remove(ALA);
        Pings.accept(from(ALA, "loot", here(), 100, 70, 5, 0));
        assertEquals(1, Pings.marks().size());
        // a server that paints its own Tab list says nothing: near ones are believed
        platform.online.clear();
        Pings.accept(from(ALA, "loot", here(), platform.x() + 30, platform.y(), platform.z(), 0));
        assertEquals(2, Pings.marks().size());
    }

    @Test
    void theWebsiteLearnsNeitherTheServerNorThePlace() {
        Pings.Place a = Pings.Place.of("aexample.com|minecraft:overworld"), b = Pings.Place.of("aexample.com|minecraft:the_nether"), again = Pings.Place.of("aexample.com|minecraft:overworld");
        assertEquals(a, again);
        assertNotEquals(a.hash(), b.hash());
        assertNotEquals(a.dx(), b.dx());
        assertTrue(a.hash().matches("[0-9a-f]{32}"));
        assertTrue(Math.abs(a.dx()) > 1000 || Math.abs(a.dz()) > 1000, "moved far away");
        assertEquals(null, Pings.Place.of(null));
    }

    @Test
    void whatIsOutOfSightHasAnArrowWhereToTurn() {
        // looking south (yaw 0) from the origin; the screen 400 × 200
        float[] ahead = Pings.spot(0, 0, 20, 0, 0, 0, 0, 0, 70, 400, 200, 20);
        assertArrayEquals(new float[] {200, 100, 1}, ahead, 0.01f);
        float[] left = Pings.spot(40, 0, 1, 0, 0, 0, 0, 0, 70, 400, 200, 20); // east is on the left of who looks south
        assertEquals(0, left[2]);
        assertEquals(20, left[0], 0.5f);
        float[] right = Pings.spot(-40, 0, -5, 0, 0, 0, 0, 0, 70, 400, 200, 20); // a little behind
        assertEquals(380, right[0], 0.5f);
        float[] behind = Pings.spot(0, 0, -20, 0, 0, 0, 0, 0, 70, 400, 200, 20);
        assertEquals(180, behind[1], 0.5f);
        assertEquals(0, behind[2]);
        float[] above = Pings.spot(0, 60, 1, 0, 0, 0, 0, 0, 70, 400, 200, 20);
        assertEquals(20, above[1], 0.5f);
        assertFalse(Float.isNaN(Pings.spot(0, 0, 0, 0, 0, 0, 0, 0, 70, 400, 200, 20)[0]));
    }

    @Test
    void theLabelSaysWhatWhoAndHowFar() {
        Pings.Mark friend = new Pings.Mark("danger", ALA, "Ala_Buduje", false, 0, 0, 0, "", 0, 0), own = new Pings.Mark("here", "", "", true, 0, 0, 0, "", 0, 0);
        assertEquals("Uwaga!  Ala_Buduje  24 m", Pings.label(friend, "24 m"));
        assertEquals("24 m", Pings.label(own, "24 m"));
        assertEquals("", Pings.label(own, ""));
        Modules.streamer.setEnabled(true);
        try {
            assertEquals("Uwaga!  Znajomy", Pings.label(friend, ""), "streamer mode names nobody");
        } finally {
            Modules.streamer.setEnabled(false);
        }
    }
}
