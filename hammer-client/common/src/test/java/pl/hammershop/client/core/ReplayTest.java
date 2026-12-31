package pl.hammershop.client.core;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import pl.hammershop.client.Hammer;
import pl.hammershop.client.module.Modules;
import pl.hammershop.client.preview.FakePlatform;
import pl.hammershop.client.preview.Java2DGfx;
import pl.hammershop.client.screens.ReplayScreen;

import java.io.File;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** „Powtórki”: what is written down, what is kept, how it is played, where the camera may be. */
class ReplayTest {
    @TempDir
    Path dir;
    private FakePlatform p;
    private Fight fight;
    private Replay r;

    /** A made-up fight: the player walks, a zombie comes nearer, is hit and dies. */
    private static final class Fight implements Replay.Stage {
        int t;
        double[] me = new double[Replay.NUMBERS], zombie = new double[Replay.NUMBERS];
        boolean gone, wall;
        Object world = "world";
        List<Object> shown;
        final Map<Object, double[]> stands = new HashMap<>();

        public void look(Replay.Pen pen) {
            t++;
            me[Replay.X] = 0.1 * t;
            me[Replay.EYES] = 1.62;
            me[Replay.YAW] = 170 + 4 * t;
            me[Replay.WALK] = 0.5 * t;
            pen.write(1, "ja", "Ja", true, true, me.clone(), "stoi", null);
            if (gone) return;
            zombie[Replay.X] = me[Replay.X] + 3;
            zombie[Replay.EYES] = 1.74;
            pen.write(7, "zombie", "Zombie", false, false, zombie.clone(), "zombie", null);
        }

        public Object figure(Replay.Body b) {
            return "figure of " + b.name;
        }

        public void pose(Object figure, double[] v, Object data, Object gear) {
            stands.put(figure, v.clone());
        }

        public void show(List<Object> figures) {
            shown = figures;
        }

        public boolean clear(double x, double y, double z, double tx, double ty, double tz) {
            return !wall;
        }

        public Object world() {
            return world;
        }
    }

    @BeforeEach
    void fresh() throws Exception {
        p = new FakePlatform(Files.createDirectories(dir.resolve("config")));
        p.stage = fight = new Fight();
        Hammer.init(p);
        p.inWorld = true;
        p.px = p.py = p.pz = 0;
        r = Hammer.replay();
        r.clear();
    }

    private void play(int ticks) {
        for (int i = 0; i < ticks; i++) r.tick(p);
    }

    @Test
    void theLastSecondsAndNoMore() {
        assertFalse(r.any(p));
        play(10);
        assertTrue(r.moments(p).isEmpty() || r.moments(p).get(0).length() < 1);
        play(1000);
        List<Replay.Moment> all = r.moments(p);
        assertEquals(1, all.size());
        assertEquals(20, all.get(0).length(), 0.11);
        assertNull(all.get(0).what);
        for (Replay.Body b : all.get(0).bodies) assertTrue(b.frames.size() <= 402, b.name + " " + b.frames.size());
        // another world: nothing of the old one
        fight.world = "nether";
        play(1);
        assertFalse(r.any(p));
    }

    @Test
    void aKillAndAnOwnDeathAreKept() {
        play(100);
        r.hit(7);
        fight.zombie[Replay.HURT] = 10;
        play(20);
        r.hit(7);
        fight.zombie[Replay.DEATH] = 1;
        play(1);
        assertTrue(r.any(p));
        play(19);
        fight.gone = true;
        play(300);
        List<Replay.Moment> all = r.moments(p);
        assertEquals(List.of(Replay.What.KILL, "Zombie"), List.of(all.get(0).what, all.get(0).whom));
        assertNull(all.get(1).what);
        assertEquals(List.of(Replay.What.HIT, Replay.What.HIT, Replay.What.KILL), all.get(0).events().stream().map(Replay.Event::what).toList());
        // somebody else's victim is no kill
        r.clear();
        fight.gone = false;
        fight.zombie[Replay.DEATH] = 0;
        play(5);
        fight.zombie[Replay.DEATH] = 1;
        play(100);
        assertEquals(1, r.moments(p).size());
        // the own death
        fight.me[Replay.DEATH] = 1;
        play(60);
        p.px = fight.me[Replay.X];
        assertEquals(Replay.What.DEATH, r.moments(p).get(0).what);
        // far away since: the blocks round it are not there any more
        p.px = 500;
        assertTrue(r.moments(p).stream().noneMatch(m -> m.what == Replay.What.DEATH));
    }

    @Test
    void figuresStandWhereTheyStood() throws Exception {
        play(60);
        r.hit(7);
        play(40);
        Replay.Moment m = r.moments(p).get(0);
        r.open(p, m);
        assertTrue(r.active());
        assertTrue(p.hudHidden);
        assertEquals(1, p.camera);
        assertEquals(2, fight.shown.size());
        r.toggle();
        r.seek(0.5f);
        r.frame(p);
        double at = m.from + (m.to - m.from) * 0.5;
        assertEquals(0.1 * at, fight.stands.get("figure of Ja")[Replay.X], 0.02);
        // round the middle between the two – unless a wall is there, or it is switched off
        for (int i = 0; i < 60; i++) {
            r.frame(p);
            Thread.sleep(5);
        }
        double mine = fight.stands.get("figure of Ja")[Replay.X];
        assertTrue(r.focus(0) > mine + 0.8 && r.focus(0) <= mine + 1.51, r.focus(0) - mine + "");
        fight.wall = true;
        r.frame(p);
        assertEquals(mine, r.focus(0), 1e-6);
        // never far from the player
        for (int i = 0; i < 40; i++) r.closer(-1);
        assertEquals(Replay.MAX_DISTANCE, r.distance());
        assertEquals(Replay.MAX_DISTANCE, Hammer.cameraDistance(4));
        assertEquals(r.focus(1), Hammer.cameraAt(1, -5));
        r.close(p);
        assertNull(fight.shown);
        assertFalse(p.hudHidden);
        assertEquals(-5, Hammer.cameraAt(1, -5));
    }

    @Test
    void aHitEndsIt() {
        play(100);
        r.open(p, r.moments(p).get(0));
        play(5);
        assertFalse(r.interrupted());
        p.health -= 3;
        play(1);
        assertTrue(r.interrupted());
        assertFalse(r.interrupted(), "said once");
        Modules.replay.setEnabled(false);
        play(1);
        assertFalse(r.active());
        assertFalse(r.any(p));
        Modules.replay.setEnabled(true);
    }

    @Test
    void betweenTwoTicks() {
        Replay.Body b = new Replay.Body(1, "x", "x", false, true);
        double[] v = new double[Replay.NUMBERS], w = new double[Replay.NUMBERS], out = new double[Replay.NUMBERS];
        v[Replay.YAW] = 179;
        w[Replay.YAW] = -179;
        v[Replay.SWING] = 0.9;
        w[Replay.SWING] = 0.1;
        w[Replay.X] = 1;
        b.frames.add(new Replay.Frame(10, v, null, null));
        b.frames.add(new Replay.Frame(11, w, null, null));
        assertNotNull(Replay.between(b, 10.5, out));
        assertEquals(180, Math.abs(out[Replay.YAW]), 1e-6);
        assertEquals(0, out[Replay.SWING], 1e-6);
        assertEquals(0.5, out[Replay.X], 1e-6);
        assertNull(Replay.between(b, 9.9, out));
        assertNull(Replay.between(b, 13, out), "gone");
        w[Replay.X] = 100;
        Replay.between(b, 10.5, out);
        assertEquals(0, out[Replay.X], 1e-6, "a teleport is no walk");
    }

    @Test
    void pictures() throws Exception {
        play(60);
        r.hit(7);
        fight.me[Replay.HURT] = 9;
        play(5);
        fight.me[Replay.HURT] = 0;
        play(30);
        r.hit(7);
        fight.zombie[Replay.DEATH] = 1;
        play(45);
        File out = new File(System.getProperty("hammer.preview.dir", "build/preview"));
        out.mkdirs();
        ReplayScreen s = new ReplayScreen(null);
        s.opened();
        r.seek(0.62f);
        Java2DGfx g = new Java2DGfx(1366, 768, 2);
        for (int i = 0; i < 3; i++) {
            Hammer.renderScreen(s, g, 300, 330);
            Thread.sleep(60);
        }
        g.save(new File(out, "R-powtorka.png"));
        s.closed();
        assertFalse(r.active());
        assertEquals(0, Hammer.problemCount());
    }
}
