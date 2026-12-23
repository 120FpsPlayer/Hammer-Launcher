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

    /** A finished picture: its texture and how big that is. */
    public static final class Picture {
        public final String texture;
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

        Picture(int i) {
            texture = "baked/music_" + i;
        }

        public int width() {
            return w * kind.over;
        }

        public int height() {
            return h * kind.over;
        }
    }

    private static final Picture[] ALL = new Picture[SLOTS];
    private static long uploaded;

    private BakedImages() {
    }

    static {
        reset();
    }

    /**
     * This picture, painted for w × h pixels. While it is not there yet (the HUD part is being made bigger, say) the
     * same one in another size, and null when there is none at all.
     */
    public static Picture of(Platform p, Kind kind, CoverArt art, int w, int h, float round, long now) {
        Picture free = null;
        for (Picture s : ALL) {
            if (s.kind == kind && s.art == art && s.w == w && s.h == h && s.round == round) return ready(p, s, now) ? s : another(kind, art, now);
            if (now - s.used > IDLE_MS && (free == null || s.used < free.used)) free = s;
        }
        if (free == null || w < 1 || h < 1 || w * kind.over > 2048 || h * kind.over > 2048) return another(kind, art, now);
        Picture s = free;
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
        return ready(p, s, now) ? s : another(kind, art, now);
    }

    /** The newest finished picture of this kind and cover, whatever its size. */
    private static Picture another(Kind kind, CoverArt art, long now) {
        Picture best = null;
        for (Picture s : ALL) if (s.ready && s.kind == kind && s.art == art && (best == null || s.used > best.used)) best = s;
        if (best != null) best.used = now;
        return best;
    }

    private static boolean ready(Platform p, Picture s, long now) {
        s.used = now;
        if (s.ready) return true;
        int[] pixels = s.pixels;
        // one a frame: a new song never costs a visible hitch
        if (pixels == null || s.failed || (uploaded == now && !Music.direct)) return false;
        uploaded = now;
        s.pixels = null;
        s.ready = p.setImage(s.texture, pixels, s.w * s.kind.over, s.h * s.kind.over);
        s.failed = !s.ready;
        return s.ready;
    }

    /** Tests: every picture is painted anew. */
    public static void reset() {
        for (int i = 0; i < SLOTS; i++) ALL[i] = new Picture(i);
        uploaded = 0;
    }
}
