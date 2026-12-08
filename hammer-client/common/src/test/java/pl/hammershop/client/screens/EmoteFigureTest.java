package pl.hammershop.client.screens;

import org.junit.jupiter.api.Test;
import pl.hammershop.client.core.Emotes;
import pl.hammershop.client.preview.Java2DGfx;
import pl.hammershop.client.ui.Draw;

import java.awt.Color;
import java.awt.Font;
import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.io.File;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Every emote as the wheel's little figure, at several moments of it, side by side in build/preview/64-emote-poses.png
 * (one row per emote: five moments seen like on the wheel, the last one from the side) – to look at the poses without
 * the game. The checks: the lists the wheel and the website rely on, the paging, and that every pose really moves.
 */
class EmoteFigureTest {
    private static final int CELL_W = 132;
    private static final int CELL_H = 168;
    private static final int LABEL_W = 150;
    private static final float[] MOMENTS = {0.12f, 0.3f, 0.48f, 0.66f, 0.84f};
    private static final EmoteFigure.Look LOOK = new EmoteFigure.Look(0xFFF2DCC2, 0xFFE8892F, 0xFF4E3726, 0xFF20150D, PlusBadge.GOLD);

    @Test
    void theListsTheWheelAndTheWebsiteUse() {
        List<String> ids = Emotes.IDS;
        assertEquals(ids.size(), new HashSet<>(ids).size(), "no emote twice");
        assertEquals(3, Emotes.FREE.size());
        assertEquals(Emotes.FREE, ids.subList(0, Emotes.FREE.size()), "the free emotes come first on the wheel");
        assertEquals(List.of("wave", "dance", "clap", "cheer", "bow", "facepalm", "point", "dab"), ids.subList(3, 11),
            "the first eight Hammer+ emotes keep their ids (older clients and the website know them)");
        for (String id : ids) {
            assertTrue(Emotes.known(id), id);
            assertTrue(id.matches("[a-z]{2,16}"), id + " is a short id");
            assertTrue(Emotes.length(id) >= 1500 && Emotes.length(id) <= 6000, id + " plays 1.5–6 s");
        }
        assertFalse(Emotes.known("taniec"));
        assertFalse(Emotes.free("wave"));
        assertTrue(Emotes.free("nod"));
    }

    @Test
    void pagesOfEightGoingRound() {
        int pages = Emotes.pages();
        assertEquals((Emotes.IDS.size() + 7) / 8, pages);
        assertTrue(pages >= 2);
        // every emote is on exactly one page and slot, in the order of the list; the rest of the last page is empty
        Set<String> seen = new HashSet<>();
        for (int p = 0; p < pages; p++) {
            for (int s = 0; s < Emotes.PAGE; s++) {
                String id = Emotes.at(p, s);
                int i = p * Emotes.PAGE + s;
                if (i < Emotes.IDS.size()) {
                    assertEquals(Emotes.IDS.get(i), id);
                    assertTrue(seen.add(id));
                } else assertNull(id, "an empty slot on the last page");
            }
        }
        assertEquals(Emotes.IDS.size(), seen.size());
        assertNull(Emotes.at(pages, 0));
        assertNull(Emotes.at(-1, 0));
        assertNull(Emotes.at(0, 8));
        assertEquals(Emotes.FREE.get(0), Emotes.at(0, 0), "the first page starts with the free emotes");
        // the next page after the last is the first, the one before the first is the last
        assertEquals(1, Emotes.turn(0, 1));
        assertEquals(0, Emotes.turn(pages - 1, 1));
        assertEquals(pages - 1, Emotes.turn(0, -1));
        assertEquals(0, Emotes.turn(0, pages));
    }

    @Test
    void everyPoseMovesAndTheSheetIsDrawn() throws Exception {
        List<String> ids = Emotes.IDS;
        int w = LABEL_W + CELL_W * (MOMENTS.length + 1);
        int h = CELL_H * ids.size();
        Java2DGfx g = new Java2DGfx(w, h, 1);
        g.gradient(0, 0, w, h, 0xFF2A2420, 0xFF15110E);
        Draw d = new Draw(g);
        float[] pose = new float[Emotes.SIZE];
        for (int row = 0; row < ids.size(); row++) {
            String id = ids.get(row);
            float len = Emotes.length(id) / 1000f;
            // in the middle of it the pose differs from the game's, fully shown; at the start and after the end it is the game's
            Emotes.pose(id, len * 0.5f, pose);
            assertEquals(1f, pose[Emotes.WEIGHT], 1e-3f, id);
            boolean moves = pose[Emotes.BEND] != 0;
            for (int i = 0; i < Emotes.BEND; i++) if (!Float.isNaN(pose[i]) && pose[i] != 0) moves = true;
            assertTrue(moves, id + " moves something");
            Emotes.pose(id, 0, pose);
            assertEquals(0f, pose[Emotes.WEIGHT], 1e-4f, id + " starts from the game's pose");
            Emotes.pose(id, len + 0.05f, pose);
            assertEquals(0f, pose[Emotes.WEIGHT], id + " is over");
            for (int c = 0; c <= MOMENTS.length; c++) {
                boolean side = c == MOMENTS.length;
                Emotes.pose(id, len * (side ? 0.42f : MOMENTS[c]), pose);
                pose[Emotes.WEIGHT] = 1;
                float cx = LABEL_W + CELL_W * c + CELL_W / 2f;
                float cy = CELL_H * row + CELL_H / 2f + 6;
                EmoteFigure.draw(d, pose, cx, cy, CELL_H * 0.62f, side ? -1.35f : -0.45f, LOOK, 1);
            }
        }
        Graphics2D t = g.image.createGraphics();
        t.setRenderingHint(RenderingHints.KEY_TEXT_ANTIALIASING, RenderingHints.VALUE_TEXT_ANTIALIAS_ON);
        t.setFont(new Font(Font.SANS_SERIF, Font.BOLD, 18));
        for (int row = 0; row < ids.size(); row++) {
            String id = ids.get(row);
            t.setColor(new Color(Emotes.free(id) ? 0xFF9BE37A : 0xFFFFC83D, true));
            t.drawString(id, 14, CELL_H * row + CELL_H / 2 + 6);
            t.setColor(new Color(0x30FFFFFF, true));
            t.drawLine(0, CELL_H * row, w, CELL_H * row);
        }
        t.dispose();
        g.save(new File(System.getProperty("hammer.preview.dir", "build/preview"), "64-emote-poses.png"));
    }
}
