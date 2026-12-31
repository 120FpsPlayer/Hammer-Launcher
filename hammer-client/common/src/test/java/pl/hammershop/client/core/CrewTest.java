package pl.hammershop.client.core;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import pl.hammershop.client.Hammer;
import pl.hammershop.client.api.Game;
import pl.hammershop.client.preview.FakePlatform;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** „Emotki dla ekipy”: who is called, what the website's answers do, how the figures stand and move. */
class CrewTest {
    private static final String ME = "a".repeat(32), ANNA = "b".repeat(32), OLEK = "c".repeat(32);
    @TempDir
    Path dir;
    private FakePlatform p;

    @BeforeEach
    void fresh() throws Exception {
        p = new FakePlatform(Files.createDirectories(dir.resolve("config")));
        Hammer.init(p);
        p.inWorld = true;
        Emotes.clear();
    }

    @Test
    void theWheelHasAPageForThem() {
        assertEquals(List.of("teamhands", "teamwave", "teamdance", "teamband", "teamcamp"), Emotes.CREW);
        List<String> page = new ArrayList<>();
        for (int s = 0; s < Emotes.PAGE; s++) if (Emotes.at(Emotes.crewPage(), s) != null) page.add(Emotes.at(Emotes.crewPage(), s));
        assertEquals(Emotes.CREW, page);
        assertTrue(Emotes.allowed("teamhands", false, null));
        assertFalse(Emotes.allowed("teamdance", false, null));
        Emotes.play("teamhands");
        assertNull(Emotes.own(), "never alone");
    }

    @Test
    void theNearestAreCalled() {
        List<Game.Nearby> all = List.of(new Game.Nearby(OLEK, "daleko", 9, 64, 0), new Game.Nearby(OLEK, "Olek", 4, 64, 0), new Game.Nearby(ANNA, "Anna", 0, 64, -2), new Game.Nearby(null, "bez konta", 1, 64, 0));
        assertEquals(List.of("Anna", "Olek"), Duo.around(0, 64, 0, all).stream().map(Game.Nearby::name).toList());
    }

    private static com.google.gson.JsonObject json(String s) {
        return Json.parse(s.replace('\'', '"')).getAsJsonObject();
    }

    @Test
    void gatheringAndStarting() {
        long now = System.currentTimeMillis();
        Duo.offered(json("{'from':'" + ANNA + "','emote':'teamwave','ago':500,'left':8000}"), now);
        assertEquals("teamwave", Duo.offer().emote());
        Duo.gathered(json("{'from':'" + ANNA + "','emote':'teamwave','joined':2,'asked':4,'in':7000}"), now);
        assertNull(Duo.offer(), "joined: the invite is answered");
        assertTrue(Duo.waiting(), "the poll asks about this player too");
        assertEquals(now + 7000, Duo.crew().starts());
        Duo.gathered(json("{'from':'" + ANNA + "','emote':'teamwave','joined':3,'asked':4,'in':6200}"), now + 1000);
        assertEquals(3, Duo.crew().joined());
        assertEquals(now + 7000, Duo.crew().starts(), "the bar does not jump by a slow answer");
        Duo.gathered(json("{'from':'" + ANNA + "','emote':'teamwave','joined':4,'asked':4,'in':1200}"), now + 2000);
        assertEquals(now + 3200, Duo.crew().starts(), "everybody is here: sooner");
        String crew = "['" + ANNA + "','" + ME + "','" + OLEK + "']";
        Emotes.accept(List.of(ANNA, ME), "{\"emotes\":" + ("{'" + ANNA + "':{'emote':'teamwave','ago':-900,'crew':" + crew + ",'role':0},'" + ME + "':{'emote':'teamwave','ago':-900,'crew':" + crew + ",'role':1}}").replace('\'', '"') + "}", now + 2300, ME);
        assertNull(Duo.crew());
        Emotes.Playing own = Emotes.own();
        assertNotNull(own);
        assertEquals(List.of(1, 3), List.of(own.role(), own.count()));
        assertTrue(own.duo());
        assertNull(own.with());
        assertEquals(own.startedAt(), Emotes.of(ANNA, false).startedAt());
        // called off while it waited
        Emotes.clear();
        Duo.gathered(json("{'from':'" + ANNA + "','emote':'teamwave','joined':2,'asked':4,'in':7000}"), now);
        Duo.gathered(null, now + 1000);
        assertNull(Duo.crew());
        // nonsense
        Duo.gathered(json("{'from':'x','emote':'teamwave'}"), now);
        Duo.gathered(json("{'from':'" + ANNA + "','emote':'hug'}"), now);
        assertNull(Duo.crew());
        assertNull(Emotes.parse(json("{'emote':'teamwave','ago':0,'crew':['" + ANNA + "'],'role':0}"), now), "alone is no crew");
        assertNull(Emotes.parse(json("{'emote':'teamwave','ago':0,'crew':" + crew + ",'role':7}"), now));
    }

    @Test
    void theyStandAroundTheMiddleAndNeverFarFromTheirPlace() {
        for (String id : Emotes.CREW) {
            float[] pose = new float[Emotes.SIZE];
            for (int count = 2; count <= Duo.CREW; count++) {
                assertEquals(0, Duo.reach(id, 0.3, count), "near enough already");
                assertEquals(24, Duo.reach(id, 9, count), 1e-3, "a block and a half at most");
                for (int role = 0; role < count; role++) {
                    float len = Emotes.length(id) / 1000f, before = 0;
                    for (float t = 0; t <= len; t += 0.01f) {
                        Emotes.pose(id, t, role, count, pose);
                        for (int i = 0; i < Emotes.SIZE; i++) assertFalse(Float.isInfinite(pose[i]), id);
                        assertTrue(pose[Emotes.STEP] >= -0.001 && pose[Emotes.STEP] <= 1.001, id);
                        assertTrue(Math.abs(pose[Emotes.GLIDE_X]) <= 8 && (pose[Emotes.GLIDE_Z] == 0 || id.equals("teamcamp") && Math.abs(pose[Emotes.GLIDE_Z]) <= 14), id);
                        assertTrue(pose[Emotes.HOP] > (id.equals("teamband") ? -6 : id.equals("teamcamp") ? -12 : -4) && pose[Emotes.HOP] < 9, id + " " + pose[Emotes.HOP]);
                        // nothing jumps from one picture to the next
                        float arm = pose[Emotes.WEIGHT] * pose[Emotes.RIGHT_ARM];
                        // (an arm that has gone all the way round starts its angle anew: the same place)
                        double turned = pose[Emotes.WEIGHT] < 1 ? arm - before : Math.IEEEremainder(arm - before, Math.PI * 2);
                        assertTrue(Math.abs(turned) < 0.45f, id + " at " + t + ": " + before + " → " + arm);
                        before = arm;
                    }
                    Emotes.pose(id, len, role, count, pose);
                    assertEquals(0, pose[Emotes.WEIGHT], 1e-3);
                }
            }
        }
        // the dance: neighbours stand arm to arm
        for (int n = 3; n <= 5; n++) assertEquals(1.16, 2 * Duo.circle("teamdance", n) * Math.sin(Math.PI / n), 0.08);
    }
}
