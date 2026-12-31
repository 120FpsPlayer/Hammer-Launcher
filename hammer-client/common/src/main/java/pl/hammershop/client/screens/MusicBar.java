package pl.hammershop.client.screens;

import pl.hammershop.client.Hammer;
import pl.hammershop.client.core.CoverArt;
import pl.hammershop.client.core.Music;
import pl.hammershop.client.ui.BakedImages;
import pl.hammershop.client.ui.Draw;
import pl.hammershop.client.ui.Font;
import pl.hammershop.client.ui.Theme;
import pl.hammershop.client.ui.Ui;

/** The song that plays on the computer with its buttons – the one before, play / pause, the next – and how loud that player is ({@link Music#press}). */
public final class MusicBar {
    public static final float H = 62;

    private MusicBar() {
    }

    /** There is a song, and a launcher that can steer it. */
    public static boolean there() {
        return Music.song() != null && Music.controls();
    }

    /** At (x, y), `w` wide, {@link #H} tall. */
    public static void render(Ui ui, float x, float y, float w) {
        Music.Song song = Music.song();
        if (song == null) return;
        Draw d = ui.d;
        CoverArt art = song.cover;
        float side = 30;
        d.shadow(x, y, side, side, 5, Draw.alpha(art.first, 0.45f));
        cover(d, art, x, y, side);
        float tx = x + side + 8, room = w - side - 8;
        d.text(d.ellipsis(song.title, room, 9, Font.BOLD), tx, y + 4, 9, Theme.TEXT, Font.BOLD);
        d.text(d.ellipsis(song.artist.isEmpty() ? song.app : song.artist, room, 7.5f, Font.MEDIUM), tx, y + 17, 7.5f, Theme.MUTED, Font.MEDIUM);
        float by = y + side + 9;
        var p = Hammer.platform();
        if (ui.iconButton("music.previous", "previous", x, by, 18, Hammer.t("music.previous"))) Music.press(p, "previous");
        if (ui.iconButton("music.toggle", Music.playing() ? "hold" : "play", x + 21, by, 18, Hammer.t(Music.playing() ? "music.pause" : "music.play"))) Music.press(p, "toggle");
        if (ui.iconButton("music.next", "next", x + 42, by, 18, Hammer.t("music.next"))) Music.press(p, "next");
        int loud = Music.volume();
        if (loud < 0) return; // (this player has no volume of its own in Windows)
        float sx = x + 70;
        if (ui.iconButton("music.mute", loud == 0 ? "mute" : loud < 45 ? "quieter" : "volume", sx, by, 18, Hammer.t("music.volume", song.app.isEmpty() ? Hammer.t("music.player") : song.app))) {
            if (loud > 0) before = loud;
            Music.setVolume(p, loud > 0 ? 0 : before);
        }
        float sl = sx + 24, sw = w - (sl - x) - 26;
        float next = ui.slider("music.volume", loud, 0, 100, 1, sl, by + 2, sw);
        if (Math.round(next) != loud) Music.setVolume(p, Math.round(next));
        d.textRight(Math.round(next) + "%", x + w, by + 5.5f, 7.5f, Theme.MUTED, Font.BOLD);
    }

    /** The cover with round corners, painted for exactly the pixels it takes. */
    private static void cover(Draw d, CoverArt art, float x, float y, float side) {
        float k = d.unit();
        int px = Math.max(1, Math.round(side * k));
        BakedImages.Picture t = BakedImages.of(Hammer.platform(), BakedImages.Kind.SQUARE, art, px, px, 5 * k, Music.time.getAsLong());
        if (t == null) {
            d.rrect(x, y, side, side, 5, Draw.alpha(art.first, 0.6f));
            return;
        }
        float[] o = d.pushRealPixels(x, y);
        d.g.image(t.texture, Math.round(o[0]), Math.round(o[1]), px, px, 0, 0, t.width(), t.height(), t.width(), t.height(), 0xFFFFFFFF);
        d.pop();
    }

    private static int before = 60; // the volume a second click on the loudspeaker brings back
}
