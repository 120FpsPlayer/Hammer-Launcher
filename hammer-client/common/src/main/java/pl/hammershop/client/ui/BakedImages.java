package pl.hammershop.client.ui;

import pl.hammershop.client.api.Platform;
import pl.hammershop.client.core.CoverArt;
import pl.hammershop.client.core.Music;

/**
 * The pictures of „Co teraz gra”, painted by {@link CoverArt} in exactly the size they are shown: asked for every
 * frame, painted once on a thread of our own, handed to the game as a texture when they are ready. A few textures are
 * used over and over; one that was drawn a moment ago is never taken away – the game may still hold it.
 */
public final class BakedImages {
    /** What there is to paint; `round` is the corners' radius (or the hole), in the same pixels as the size. */
    public enum Kind {
        /** The cover with round corners. */
        SQUARE(2),
        /** The cover as a disc. */
        DISC(3),
        /** The card's soft ground. */
        GROUND(1),
        RECORD(1),
        ARM(3);

        /** Painted this many times finer than shown: what is turned or squeezed stays smooth. */
        public final int over;

        Kind(int over) {
            this.over = over;
        }

        int[] paint(CoverArt art, int w, int h, float round) {
            return switch (this) {
                case SQUARE -> art.square(w, round, over);
                case DISC -> art.disc(w, round, over);
                case GROUND -> art.ground(w, h, round);
                case RECORD -> CoverArt.record(w);
                case ARM -> CoverArt.arm(w, h, over);
            };
        }
    }

    private static final int SLOTS = 14;
    private static final long IDLE_MS = 1500;

    private static final class Slot {
        final String texture;
        Kind kind;
        CoverArt art;
        int w;
        int h;
        float round;
        long used;
        volatile int job;
        volatile int[] pixels; // painted, waits for the render thread
        boolean ready;
        boolean failed;

        Slot(int i) {
            texture = "baked/music_" + i;
        }
    }

    private static final Slot[] ALL = new Slot[SLOTS];
    private static long uploaded;

    private BakedImages() {
    }

    static {
        reset();
    }

    /** The texture that holds this picture (w·over × h·over pixels), or null while it is not there yet. */
    public static String of(Platform p, Kind kind, CoverArt art, int w, int h, float round, long now) {
        Slot free = null;
        for (Slot s : ALL) {
            if (s.kind == kind && s.art == art && s.w == w && s.h == h && s.round == round) return ready(p, s, now);
            if (now - s.used > IDLE_MS && (free == null || s.used < free.used)) free = s;
        }
        if (free == null || w < 1 || h < 1 || w * kind.over > 2048 || h * kind.over > 2048) return null;
        Slot s = free;
        s.kind = kind;
        s.art = art;
        s.w = w;
        s.h = h;
        s.round = round;
        s.pixels = null;
        s.ready = false;
        s.failed = false;
        int job = ++s.job;
        Music.work(() -> {
            int[] pixels = kind.paint(art, w, h, round);
            if (s.job == job) s.pixels = pixels; // (else the texture was given to another picture meanwhile)
        });
        return ready(p, s, now);
    }

    private static String ready(Platform p, Slot s, long now) {
        s.used = now;
        if (s.ready) return s.texture;
        int[] pixels = s.pixels;
        // one a frame: a new song never costs a visible hitch
        if (pixels == null || s.failed || (uploaded == now && !Music.direct)) return null;
        uploaded = now;
        s.pixels = null;
        s.ready = p.setImage(s.texture, pixels, s.w * s.kind.over, s.h * s.kind.over);
        s.failed = !s.ready;
        return s.ready ? s.texture : null;
    }

    /** Tests: every picture is painted anew. */
    public static void reset() {
        for (int i = 0; i < SLOTS; i++) ALL[i] = new Slot(i);
        uploaded = 0;
    }
}
