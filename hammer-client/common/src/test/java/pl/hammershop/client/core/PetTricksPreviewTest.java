package pl.hammershop.client.core;

import org.junit.jupiter.api.Test;
import pl.hammershop.client.preview.PetPreviewTest;
import pl.hammershop.client.preview.PetPreviewTest.Frame;

import java.util.ArrayList;
import java.util.List;

/**
 * The pets' tricks drawn without the game (build/preview/74-pets-tricks*.png): every pet in a moment of each of them.
 * With -Dhammer.preview.tricks=true (or a pet's id) also every trick moment after moment, for looking at the motion.
 */
class PetTricksPreviewTest {
    @Test
    void everyTrick() throws Exception {
        List<Frame> frames = new ArrayList<>();
        for (Cosmetics.Item item : Cosmetics.items()) {
            if (!Cosmetics.PET.equals(item.slot)) continue;
            frames.add(at(item, PetMoves.SIT, null, 2.5f));
            frames.add(at(item, PetMoves.SPIN, null, 1.7f));
            frames.add(at(item, PetMoves.FLIP, null, 2.25f));
            frames.add(at(item, PetMoves.DANCE, null, 3.7f));
            frames.add(at(item, PetMoves.LOVE, null, 2.5f));
        }
        PetPreviewTest.sheet("74-pets-tricks", frames, 5, 210);
        String more = System.getProperty("hammer.preview.tricks", "");
        if (more.isEmpty()) return;
        for (int act = PetMoves.SIT; act <= PetMoves.ALONG; act++) {
            frames.clear();
            for (Cosmetics.Item item : Cosmetics.items()) {
                if (!Cosmetics.PET.equals(item.slot) || !"true".equals(more) && !java.util.Arrays.asList(more.split(",")).contains(item.id)) continue;
                for (int i = 0; i < 12; i++) {
                    float t = act == PetMoves.SIT ? 0.2f + i * 0.45f : act == PetMoves.ALONG ? 0.3f + i * 0.23f : PetMoves.GO + 0.05f + i * (PetTricks.length(PetTricks.IDS.get(act - 1)) / 1000f - PetMoves.GO) / 12;
                    frames.add(at(item, act, act == PetMoves.ALONG ? "jacks" : null, Math.round(t * 20) / 20f));
                }
            }
            PetPreviewTest.sheet("75-pets-" + act, frames, 12, 190);
        }
    }

    /** The pet `t` seconds into what it was told, by a player who stands still. */
    private static Frame at(Cosmetics.Item item, int act, String with, float t) {
        Pets.clear();
        int ticks = Math.round(t * 20);
        for (int i = -25; i <= ticks; i++) {
            Pets.begin();
            if (i < 0) Pets.follow("me", item.id, 0, 0, 0, 0, true, PetPreviewTest.WORLD);
            else Pets.follow("me", item.id, 0, 0, 0, 0, true, PetPreviewTest.WORLD, act, i * 0.05f, with, false);
            Pets.end();
        }
        Pets.View v = Pets.all().iterator().next().view(1, new Pets.View());
        // seen from in front of the pet, a little from the side
        return new Frame(item.id + " " + (act == PetMoves.ALONG ? with : PetTricks.IDS.get(act - 1)) + " " + t, v, item, null, 180 - baseYaw(v) - 28);
    }

    private static double baseYaw(Pets.View v) {
        return v.yaw;
    }
}
