package pl.hammershop.client.module.hud;

import pl.hammershop.client.Hammer;
import pl.hammershop.client.api.Platform;
import pl.hammershop.client.core.CoverArt;
import pl.hammershop.client.core.Fmt;
import pl.hammershop.client.core.Music;
import pl.hammershop.client.ui.BakedImages;
import pl.hammershop.client.ui.Draw;
import pl.hammershop.client.ui.Font;

/**
 * One place where a song is shown (the card on the HUD, the words on the HUD, a preview in the settings): which song
 * is on it, how far a change of songs has got, whether it is fading in or out – and the brushes both HUD parts share.
 * Everything is drawn in whole screen pixels, so covers, hairlines and glows are sharp at any size of the interface.
 */
final class MusicStage {
    /** Turning from one song to the next (ms). */
    static final float CHANGE_MS = 700;
    /** A new song's cover is waited for this long before a drawn one is shown instead. */
    static final long COVER_WAIT_MS = 1200;

    Music.Song song;
    Music.Song before;
    /** 0 → 1 while one song turns into the next; 1 = settled. */
    float change = 1;
    /** The cover that is shown, the one it takes the place of, and how far that has got (it can come later than the title). */
    CoverArt art;
    CoverArt artBefore;
    float flip = 1;
    /** 0 = away, 1 = there. */
    float shown;
    /** 0 = paused, 1 = plays; eased, so a record runs down like a real one. */
    float play;
    /** How far the record has turned (radians). */
    float spin;
    /** When this song came on (ms) – long titles wait a moment before they move. */
    long since;
    private long pausedAt;
    private long last;

    Draw d;
    Platform platform;
    long now;
    /** Full look; false with the launcher's lightest graphics presets: no drifting lights, fewer glows. */
    boolean rich;
    boolean moves;
    int first;
    int second;
    /** Real pixels per unit of this HUD part, and where its corner lies in the space of real pixels. */
    float k;
    private float ox;
    private float oy;
    /** Everything drawn goes through this. */
    float alpha;

    static boolean light() {
        String g = Hammer.config().graphics;
        return "low".equals(g) || "fps".equals(g);
    }

    /** What a paused song does. */
    enum Paused { DIM, STAY, HIDE }

    /** Takes in what plays now; false = nothing to draw. */
    boolean update(Music.Song next, boolean playing, Paused paused, boolean sample) {
        now = Music.time.getAsLong();
        float dt = last == 0 ? 0 : Math.max(0, Math.min(100, now - last));
        last = now;
        moves = Hammer.animations();
        rich = !light();
        if (playing || next == null) pausedAt = 0;
        else if (pausedAt == 0) pausedAt = now;
        boolean wanted = next != null && (playing || sample || paused == Paused.STAY || paused == Paused.DIM && now - pausedAt < 30_000);
        if (next != null && next != song) {
            boolean turn = song != null && shown > 0.3f && moves;
            before = turn ? song : null;
            change = turn ? 0 : 1;
            song = next;
            since = now;
        }
        CoverArt cover = song == null ? null : song.cover;
        // the title comes first, its cover a moment later: the old one waits for it instead of turning twice
        if (cover != null && cover != art && (art == null || !cover.drawn() || art.drawn() || now - since > COVER_WAIT_MS)) {
            boolean turn = art != null && shown > 0.3f && moves;
            artBefore = turn ? facing() : null;
            flip = turn ? 0 : 1;
            art = cover;
        }
        if (flip < 1) flip = moves ? Math.min(1, flip + dt / CHANGE_MS) : 1;
        if (flip >= 1) artBefore = null;
        if (change < 1) change = moves ? Math.min(1, change + dt / CHANGE_MS) : 1;
        if (change >= 1) before = null;
        if (shown <= 0) play = playing ? 1 : 0; // it comes in as it is
        shown = sample || !moves ? (wanted ? 1 : 0) : ease(shown, wanted ? 1 : 0, dt / 260f);
        play = moves ? ease(play, playing ? 1 : 0, dt / (playing ? 500f : 900f)) : playing ? 1 : 0;
        spin = (spin + dt * 0.0021f * play) % (float) (Math.PI * 2);
        if (shown <= 0 && !wanted) {
            song = null;
            art = null;
        }
        return song != null && shown > 0;
    }

    private static float ease(float v, float to, float step) {
        return v < to ? Math.min(to, v + step) : Math.max(to, v - step);
    }

    /** 0…1 → 0…1, soft at both ends. */
    static float soft(float t) {
        t = Math.max(0, Math.min(1, t));
        return t * t * (3 - 2 * t);
    }

    /** Which of the two covers a turning picture shows now, and how wide it looks (it turns like a card). */
    CoverArt facing() {
        return flip < 0.5f && artBefore != null ? artBefore : art;
    }

    float turned() {
        return flip >= 1 ? 1 : Math.max(0.02f, Math.abs((float) Math.cos(Math.PI * soft(flip))));
    }

    /** The two colours now: picked by the player, or the cover's own – they flow over when the song changes. */
    void colours(String source, int own) {
        switch (source) {
            case "own" -> {
                first = own;
                second = Draw.mix(own, 0xFFFFFFFF, 0.45f);
            }
            case "theme" -> {
                first = pl.hammershop.client.ui.Theme.accent();
                second = pl.hammershop.client.ui.Theme.accentLight();
            }
            case "white" -> {
                first = 0xFFFFFFFF;
                second = 0xFFFFFFFF;
            }
            default -> {
                first = art.first;
                second = art.second;
                if (artBefore != null) {
                    first = Draw.mix(artBefore.first, first, soft(flip));
                    second = Draw.mix(artBefore.second, second, soft(flip));
                }
            }
        }
        first |= 0xFF000000;
        second |= 0xFF000000;
    }

    // ───────────── the brushes ─────────────

    /** Opens the space of real pixels for a part whose corner is the origin now. Close with {@link #end}. */
    void begin(Draw draw, Platform p, float a) {
        d = draw;
        platform = p;
        alpha = a;
        k = d.unit();
        float[] o = d.pushRealPixels(0, 0);
        ox = Math.round(o[0]);
        oy = Math.round(o[1]);
    }

    void end() {
        d.pop();
    }

    float x(float u) {
        return ox + u * k;
    }

    float y(float u) {
        return oy + u * k;
    }

    int c(int argb) {
        return Draw.alpha(argb, alpha);
    }

    int c(int argb, float a) {
        return Draw.alpha(argb, alpha * a);
    }

    void plate(float x, float y, float w, float h, float r, int argb) {
        d.rrect(x(x), y(y), w * k, h * k, r * k, c(argb));
    }

    void glow(float x, float y, float r, int argb, float a) {
        if ((argb & 0xFFFFFF) != 0) a *= 0.3f + 0.7f * play; // a paused song glows less
        d.glow(x(x), y(y), r * k, c(argb, a));
    }

    void shadow(float x, float y, float w, float h, float size, int argb, float a) {
        d.shadow(x(x), y(y), w * k, h * k, size * k, c(argb, a));
    }

    void dot(float x, float y, float r, int argb, float a) {
        d.circle(x(x), y(y), Math.max(1, r * k), c(argb, a));
    }

    /** A paused song stands in the shade: its pictures are drawn darker, not see-through. */
    private int quiet(int argb) {
        return Draw.mix(argb, 0xFF000000, 0.42f * (1 - play)) | 0xFF000000;
    }

    /** One of the painted pictures; false while it is still being painted. */
    boolean baked(BakedImages.Kind kind, CoverArt art, float x, float y, float w, float h, float round, float a) {
        int pw = Math.round(w * k), ph = Math.round(h * k);
        BakedImages.Picture t = BakedImages.of(platform, kind, art, pw, ph, round * k, now);
        if (t == null) return false;
        int tw = t.width(), th = t.height();
        d.g.image(t.texture, Math.round(x(x)), Math.round(y(y)), pw, ph, 0, 0, tw, th, tw, th, Draw.alpha(quiet(0xFFFFFFFF), alpha * a));
        return true;
    }

    /** The next side of a turning picture is painted while the old one is still seen. */
    void ahead(BakedImages.Kind kind, float w, float h, float round) {
        if (artBefore != null && flip < 0.5f) BakedImages.of(platform, kind, art, Math.round(w * k), Math.round(h * k), round * k, now);
    }

    /** The same round the point (cx, cy): squeezed to `sx` of its width and turned by `angle` round it. */
    boolean turned(BakedImages.Kind kind, CoverArt art, float cx, float cy, float w, float h, float px, float py, float round, float sx, float angle, int tint, float a) {
        int pw = Math.round(w * k), ph = Math.round(h * k);
        BakedImages.Picture t = BakedImages.of(platform, kind, art, pw, ph, round * k, now);
        if (t == null) return false;
        int tw = t.width(), th = t.height();
        d.push();
        d.translate(x(cx), y(cy));
        if (sx != 1) d.g.scale(sx, 1);
        if (angle != 0) d.g.rotate(angle);
        d.g.image(t.texture, -Math.round(pw * px), -Math.round(ph * py), pw, ph, 0, 0, tw, th, tw, th, Draw.alpha(quiet(tint), alpha * a));
        d.pop();
        return true;
    }

    // ───────────── text ─────────────

    /** A line of text measured once: titles hold anything, so what our font cannot write the game's font does. */
    static final class Label {
        String text = "";
        private float size;
        private Font font;
        /** In real pixels. */
        float width;
        boolean ours;

        Label of(Draw d, String t, float px, Font f) {
            if (t.equals(text) && px == size && f == font) return this;
            text = t;
            size = px;
            font = f;
            ours = f.covers(t);
            width = ours ? d.textWidth(t, px, f) : d.g.mcTextWidth(t) * gamePx(px);
            return this;
        }
    }

    /** Real pixels per pixel of the game's font at about this height – whole, so it stays sharp. */
    static int gamePx(float size) {
        return Math.max(1, Math.round(size / 9.5f));
    }

    /** The brush for lines of text: colours that run along the line, soft ends, the light that goes over sung words. */
    float cutL = Float.NEGATIVE_INFINITY;
    float cutR = Float.POSITIVE_INFINITY;
    float cutSoft = 1;

    /** Draws a label in one colour (space of real pixels); what lies outside cutL … cutR fades away. */
    void text(Label l, float px, float py, int argb) {
        argb = Draw.alpha(argb, 0.6f + 0.4f * play);
        if ((argb >>> 24) == 0 || l.text.isEmpty()) return;
        if (!l.ours) {
            int s = gamePx(l.size);
            boolean cut = px < cutL || px + l.width > cutR;
            if (cut) d.clip(cutL, py - 4, cutR - cutL, l.size * 1.5f + 8);
            d.push();
            d.translate(Math.round(px), Math.round(py + l.size * 0.62f - 4f * s));
            d.scale(s);
            d.g.mcText(l.text, 0, 0, argb, true);
            d.pop();
            if (cut) d.unclip();
            return;
        }
        Font.Atlas a = l.font.atlas(l.size, l.text);
        float z = l.size / a.size, pen = 0;
        d.push();
        d.translate(px, Math.round(py));
        d.scale(z);
        for (int i = 0, n = l.text.length(); i < n; i++) {
            float[] g = a.glyph(l.text.charAt(i));
            float mid = px + (pen + g[6] / 2) * z;
            float f = Math.min(1, Math.min((mid - cutL) / cutSoft, (cutR - mid) / cutSoft));
            if (g[2] > 0 && f > 0) d.g.image(a.texture, Math.round(pen + g[4]), Math.round(g[5]), (int) g[2], (int) g[3], g[0], g[1], (int) g[2], (int) g[3], a.texW, a.texH, f >= 1 ? argb : Draw.alpha(argb, f));
            pen += g[6];
        }
        d.pop();
    }

    /** A label in a window of `room` units: too long, it waits, then goes round without a break. */
    void marquee(Label l, float ux, float uy, float room, int argb, float slide) {
        float px = x(ux) + slide * k, py = y(uy), win = room * k;
        if (l.width <= win) {
            text(l, px, py, argb);
            return;
        }
        float gap = 26 * k, way = l.width + gap, speed = 0.022f * k; // px per ms
        float t = moves ? Math.max(0, (now - since) % (long) (way / speed + 2600) - 2600) * speed : 0;
        cutL = x(ux) - (t > 0 ? 0 : 2 * k);
        cutR = x(ux) + win + k;
        cutSoft = 5 * k;
        text(l, px - t, py, argb);
        text(l, px - t + way, py, argb);
        cutL = Float.NEGATIVE_INFINITY;
        cutR = Float.POSITIVE_INFINITY;
    }

    private int clockLeft = -1;
    private int clockRight = -1;
    private final Label left = new Label();
    private final Label right = new Label();
    private String leftText = "";
    private String rightText = "";

    /** "1:24" and "3:24" – new words only when a second has passed. */
    Label elapsed(double ms, float size) {
        int s = (int) (ms / 1000);
        if (s != clockLeft) leftText = Fmt.clock(clockLeft = s);
        return left.of(d, leftText, size, Font.MEDIUM);
    }

    Label length(long ms, float size) {
        int s = (int) Math.round(ms / 1000.0);
        if (s != clockRight) rightText = Fmt.clock(clockRight = s);
        return right.of(d, rightText, size, Font.MEDIUM);
    }

    // ───────────── moving things ─────────────

    /** A beat that is only made up: Hammer Client does not hear the music, the bars just dance while it plays. */
    float bar(int i, int of) {
        double t = now / 1000.0;
        double a = 0.5 + 0.5 * Math.sin(t * (5.1 + (i * 7 % 5) * 0.9) + i * 1.9), b = 0.5 + 0.5 * Math.sin(t * (2.3 + (i * 3 % 4) * 0.55) + i * 0.7);
        double beat = Math.pow(0.5 + 0.5 * Math.cos(t * Math.PI * 2 * 1.9 - i * 0.12), 4);
        double shape = 0.55 + 0.45 * Math.sin(Math.PI * (i + 0.6) / of);
        return (float) ((0.16 + 0.46 * a * b + 0.38 * beat * (0.4 + 0.6 * a)) * shape) * (moves ? 0.12f + 0.88f * play : 0.5f);
    }

    /** 0 … 1 … 0, slowly. */
    float breath(float seconds, float shift) {
        return moves ? 0.5f + 0.5f * (float) Math.sin(now % 3_600_000L / 1000.0 * Math.PI * 2 / seconds + shift) : 0.5f;
    }

    /** The progress bar with its glowing knob (units). */
    void progress(float x, float y, float w, float h, double at, long of, boolean glow) {
        int first = Draw.mix(this.first, 0xFF8A8A94, 0.55f * (1 - play)), second = Draw.mix(this.second, 0xFF8A8A94, 0.55f * (1 - play));
        plate(x, y, w, h, h / 2, 0x30FFFFFF);
        if (of <= 0) {
            // the player gives no time: a light that wanders along the line
            float t = moves ? now % 2600L / 2600f : 0.5f, len = w * 0.3f, from = x - len + (w + len) * t;
            float l = Math.max(x, from), r = Math.min(x + w, from + len);
            if (r > l) plate(l, y, r - l, h, h / 2, Draw.alpha(first, 0.4f + 0.5f * play));
            return;
        }
        float f = (float) Math.max(0, Math.min(1, at / of)), fill = Math.max(h, w * f);
        plate(x, y, fill, h, h / 2, second);
        if (fill > h * 2) d.fade(x(x + h / 2), y(y), (fill - h) * k, h * k, c(first), false);
        plate(x, y, h, h, h / 2, first);
        float cx = x + Math.max(h / 2, w * f), cy = y + h / 2;
        if (glow) {
            if (rich) shadow(x, y, fill, h, 3.4f, Draw.mix(first, second, f), 0.34f);
            glow(cx, cy, 7.5f + 1.2f * breath(1.05f, 0) * play, Draw.mix(first, second, f * 0.8f), 0.85f);
        }
        dot(cx, cy, h * 1.06f, 0xFFFFFFFF, 1);
    }
}
