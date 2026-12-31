package pl.hammershop.client.module.hud;

import pl.hammershop.client.Hammer;
import pl.hammershop.client.api.Keys;
import pl.hammershop.client.api.Platform;
import pl.hammershop.client.core.CoverArt;
import pl.hammershop.client.core.Lang;
import pl.hammershop.client.core.Music;
import pl.hammershop.client.module.HudCanvas;
import pl.hammershop.client.module.HudModule;
import pl.hammershop.client.module.PanelHeader;
import pl.hammershop.client.module.Setting;
import pl.hammershop.client.ui.BakedImages;
import pl.hammershop.client.ui.BakedImages.Kind;
import pl.hammershop.client.ui.Draw;
import pl.hammershop.client.ui.Font;
import pl.hammershop.client.ui.Glass;
import pl.hammershop.client.ui.Theme;
import pl.hammershop.client.ui.Ui;

/**
 * „Co teraz gra” and „Tekst piosenki”: the song that plays on the player's computer ({@link Music}) as a card – and
 * its words, sung along line by line. Both show themselves only while something plays, in the cover's own colours.
 */
public final class MusicHuds {
    private MusicHuds() {
    }

    private static final String[] COLOURS = {"cover", "theme", "own", "white"};

    /** What the panel says under the module's name: the song – or what is missing for one. */
    private static String state(HudModule m) {
        if (!m.enabled()) return Lang.t("music.state.module");
        return switch (Music.status()) {
            case SILENT -> Lang.t("music.state.launcher");
            case OFF -> Lang.t("music.state.off");
            case UNSUPPORTED -> Lang.t("music.state.windows");
            case OK -> {
                Music.Song s = Music.song();
                if (s == null) yield Lang.t("music.state.nothing");
                yield Lang.t("music.state.song", s.artist.isEmpty() ? s.title : s.title + " – " + s.artist);
            }
        };
    }

    /** The ground of a preview in the panel: a piece of evening sky, so the glows can be seen. */
    private static void backdrop(Ui ui, float x, float y, float w, float h) {
        ui.d.rgradient(x, y, w, h, 8, 0xFF1A2036, 0xFF35283A);
        ui.d.frame(x, y, w, h, 8, 1, Draw.alpha(Theme.accent(), 0.22f));
    }

    // ───────────── Co teraz gra ─────────────

    public static final class NowPlaying extends HudModule implements PanelHeader {
        private final Setting.Choice layout = choice("music_layout", 0, "music_card", "music_strip", "music_record");
        /** What the card is made of: glass like the rest of the HUD, or painted in the cover's colours. */
        private final Setting.Choice base = choice("music_base", 0, "music_base_glass", "music_base_cover");
        private final Setting.Choice colours = choice("music_colors", 0, "music_cover", "music_theme", "music_own");
        private final Setting.Color own = color("music_own", 0xFFFF9F43, true);
        private final Setting.Slider ground = slider("music_ground", 0.95f, 0f, 1f, 0.05f, "%");
        private final Setting.Bool bars = bool("music_bars", true);
        private final Setting.Bool glow = bool("music_glow", true);
        private final Setting.Bool times = bool("music_times", true);
        private final Setting.Choice paused = choice("music_paused", 0, "music_dim", "music_stay", "music_hide");
        private final MusicStage hud = new MusicStage();
        private final MusicStage preview = new MusicStage();
        private double last;

        private final MusicStage.Label title = new MusicStage.Label();
        private final MusicStage.Label artist = new MusicStage.Label();
        private final MusicStage.Label titleBefore = new MusicStage.Label();
        private final MusicStage.Label artistBefore = new MusicStage.Label();
        private final MusicStage.Label app = new MusicStage.Label();

        public NowPlaying() {
            super("nowplaying", "music", true, Anchor.TOP_RIGHT);
            also = Category.MUSIC;
            order = 12; // under the clock, the potions and the to-do list
            own.shown = () -> colours.get() == 2;
            base.shown = Glass::on;
        }

        private boolean glass() {
            return Glass.on() && base.get() == 0;
        }

        @Override
        public String note() {
            String s = state(this);
            if (!enabled() || !Music.controls() || Music.song() == null) return s;
            Platform p = Hammer.platform();
            return s + "\n" + Lang.t("module.nowplaying.note.keys", p.keyName(Keys.MUSIC_PLAY.id), p.keyName(Keys.MUSIC_NEXT.id), p.keyName(Keys.MUSIC_PREVIOUS.id), p.keyName(Keys.MUSIC_LOUDER.id), p.keyName(Keys.MUSIC_QUIETER.id));
        }

        private MusicStage.Paused whenPaused() {
            return MusicStage.Paused.values()[paused.get()];
        }

        static float width(int layout) {
            return layout == 1 ? 166 : layout == 2 ? 170 : 164;
        }

        static float height(int layout) {
            return layout == 1 ? 17 : layout == 2 ? 60 : 54;
        }

        @Override
        protected void draw(HudCanvas c) {
            boolean sample = c.editor && Music.song() == null;
            Music.Song song = sample ? Music.sample() : Music.song();
            boolean plays = sample || Music.playing();
            if (!hud.update(song, plays, whenPaused(), c.editor)) return;
            int l = layout.get();
            c.size(width(l), height(l));
            if (song != null) last = sample ? Music.samplePosition() : Music.position(); // (sliding away it stands still)
            paint(hud, c.d, c.platform, l, last);
            if (!sample) pressed(c.d, width(l), height(l));
        }

        /** What was just pressed (Keys.MUSIC_…), over the card for a moment: the button – or how loud the player is now. */
        private static void pressed(Draw d, float w, float h) {
            String what = Music.pressed(PRESSED_MS);
            if (what.isEmpty()) return;
            float age = Music.pressedAgo(), a = Math.min(1f, age / 90f) * Math.min(1f, (PRESSED_MS - age) / 260f);
            float grow = Hammer.animations() ? 0.82f + 0.18f * MusicStage.soft(age / 160f) : 1f;
            if (what.equals("volume")) {
                int loud = Music.volume();
                if (loud < 0) return; // (the launcher asks Windows first)
                float bw = Math.min(118, w - 20), bh = 17, x = (w - bw) / 2, y = (h - bh) / 2;
                d.shadow(x, y, bw, bh, 7, Draw.alpha(0xFF000000, 0.5f * a));
                d.panel(x, y, bw, bh, bh / 2, Draw.alpha(0xFF140E08, 0.94f * a), Draw.alpha(Theme.accent(), 0.5f * a));
                d.icon(loud == 0 ? "mute" : loud < 45 ? "quieter" : "volume", x + 7, y + 4.5f, 8, Draw.alpha(Theme.accentLight(), a));
                float line = bw - 52;
                d.rrect(x + 20, y + bh / 2 - 1.5f, line, 3, 1.5f, Draw.alpha(0xFFFFFFFF, 0.16f * a));
                if (loud > 0) d.rrect(x + 20, y + bh / 2 - 1.5f, Math.max(3, line * loud / 100f), 3, 1.5f, Draw.alpha(Theme.accent(), a));
                d.textRight(loud + "%", x + bw - 8, y + 4.8f, 7.5f, Draw.alpha(Theme.TEXT, a), Font.BOLD);
                return;
            }
            float r = Math.min(h / 2 - 1, 11) * grow, cx = w / 2, cy = h / 2;
            d.glow(cx, cy, r * 2.1f, Draw.alpha(0xFF000000, 0.55f * a));
            d.circle(cx, cy, r, Draw.alpha(0xFF140E08, 0.94f * a));
            String icon = what.equals("toggle") ? Music.playing() ? "play" : "hold" : what;
            d.icon(icon, cx - r * 0.5f, cy - r * 0.5f, r, Draw.alpha(Theme.accentLight(), a));
        }

        private static final long PRESSED_MS = 1300;

        @Override
        public float headerHeight(float w) {
            return 92;
        }

        @Override
        public void header(Ui ui, float x, float y, float w) {
            boolean sample = Music.song() == null;
            Music.Song song = sample ? Music.sample() : Music.song();
            preview.update(song, sample || Music.playing(), MusicStage.Paused.STAY, true);
            backdrop(ui, x, y, w, 92);
            int l = layout.get();
            float z = Math.min(1.35f, (w - 24) / width(l));
            Draw d = ui.d;
            d.push();
            d.translate(x + (w - width(l) * z) / 2, y + (92 - height(l) * z) / 2);
            d.scale(z);
            paint(preview, d, Hammer.platform(), l, sample ? Music.samplePosition() : Music.position());
            d.pop();
        }

        private void paint(MusicStage s, Draw d, Platform p, int l, double at) {
            s.colours(COLOURS[colours.get()], own.argb());
            float in = MusicStage.soft(s.shown);
            d.push();
            d.translate(0, -(1 - in) * 7);
            s.begin(d, p, in);
            if (l == 1) strip(s, at);
            else if (l == 2) record(s, at);
            else card(s, at);
            s.end();
            d.pop();
        }

        /** The soft ground in the cover's colours, with its light drifting about. */
        private void ground(MusicStage s, float x, float y, float w, float h, float r) {
            float g = ground.value();
            if (g <= 0) return;
            if (glass()) {
                g = Math.min(1f, g / 0.95f);
                if (glow.on()) {
                    float b = s.breath(4.2f, 0) * s.play;
                    s.shadow(x + 1, y + 1, w * 0.55f, h - 2, 8, s.first, (0.20f + 0.12f * b) * g);
                    s.shadow(x + w * 0.5f, y + 2, w * 0.49f, h - 3, 8, s.second, (0.16f + 0.12f * (1 - b)) * g);
                }
                Glass.plate(s.d, s.x(x), s.y(y), w * s.k, h * s.k, Math.min(8.5f, h * 0.40f) * s.k, s.alpha * g, -1);
                return;
            }
            s.shadow(x, y + 1.5f, w, h, 5, 0xFF000000, 0.42f * g);
            if (glow.on()) {
                float b = s.breath(4.2f, 0) * s.play;
                s.shadow(x + 1, y + 1, w * 0.62f, h - 2, 10, s.first, (0.42f + 0.2f * b) * g);
                s.shadow(x + w * 0.42f, y + 2, w * 0.57f, h - 3, 10, s.second, (0.36f + 0.2f * (1 - b)) * g);
            }
            boolean turns = s.artBefore != null;
            if (turns) s.baked(Kind.GROUND, s.artBefore, x, y, w, h, r, g);
            boolean there = s.baked(Kind.GROUND, s.art, x, y, w, h, r, turns ? MusicStage.soft(s.flip) * g : g);
            if (!there && !turns) s.plate(x, y, w, h, r, Draw.alpha(s.art.deep, 0.9f * g));
            if (!s.rich || !glow.on()) return;
            s.d.clip(s.x(x + 1), s.y(y + 1), (w - 2) * s.k, (h - 2) * s.k);
            float a = (float) (s.now % 86_400_000L / 1000.0);
            float mx = x + w * (0.52f + 0.2f * (float) Math.sin(a * 0.37)), my = y + h * (0.15f + 0.25f * (float) Math.sin(a * 0.53 + 1));
            s.glow(mx, my, h * 0.85f, s.first, 0.17f * g);
            s.glow(x + w * (0.78f + 0.1f * (float) Math.cos(a * 0.29)), y + h * (0.8f + 0.12f * (float) Math.sin(a * 0.41)), h * 0.75f, s.second, 0.15f * g);
            for (int i = 0; i < 9 && s.moves; i++) {
                // embers of the song rise through the card
                float life = 4.6f + i * 7 % 5 * 0.8f, t1 = (a + i * 1.37f) % life / life;
                float ex = x + w * ((i * 0.618f + 0.21f) % 1) + 3.5f * (float) Math.sin(a * 0.9 + i * 2.1), ey = y + h * (1.05f - 1.15f * t1);
                float e = (float) Math.sin(Math.PI * t1) * (0.25f + 0.75f * s.play) * g, er = 1.5f + i % 3 * 0.7f;
                int ec = i % 2 == 0 ? s.first : s.second;
                s.glow(ex, ey, er * 2.2f, ec, 0.32f * e);
                s.glow(ex, ey, er, Draw.mix(ec, 0xFFFFFFFF, 0.55f), 0.6f * e);
            }
            s.d.unclip();
        }

        /** The title and the artist; when the song changes, the old ones leave to the left and the new ones come in. */
        private void names(MusicStage s, float x, float ty, float ay, float room, float ts, float as) {
            names(s, x, ty, ay, room, ts, as, 0);
        }

        /** `less`: how much shorter the artist's line is (the clock stands at its end). */
        private void names(MusicStage s, float x, float ty, float ay, float room, float ts, float as, float less) {
            float in = s.before == null ? 1 : MusicStage.soft((s.change - 0.38f) / 0.55f);
            if (s.before != null) {
                float out = MusicStage.soft(s.change / 0.42f);
                s.marquee(titleBefore.of(s.d, s.before.title, ts * s.k, Font.BOLD), x, ty, room, s.c(0xFFFFFFFF, 1 - out), -12 * out);
                s.marquee(artistBefore.of(s.d, s.before.artist, as * s.k, Font.MEDIUM), x, ay, room - less, s.c(Draw.mix(s.first, 0xFFFFFFFF, 0.55f), (1 - out) * 0.9f), -9 * out);
            }
            float slide = 14 * (1 - in);
            MusicStage.Label t = title.of(s.d, s.song.title, ts * s.k, Font.BOLD);
            s.marquee(t, x, ty + 0.45f, room, s.c(0xFF000000, 0.45f * in), slide); // a soft shadow under the letters
            s.marquee(t, x, ty, room, s.c(0xFFFFFFFF, in), slide);
            s.marquee(artist.of(s.d, s.song.artist, as * s.k, Font.MEDIUM), x, ay, room - less, s.c(Draw.mix(s.first, 0xFFFFFFFF, glass() ? 0.78f : 0.55f), in * 0.92f), slide * 1.4f);
        }

        /** Bars that stand on the line and dance; those behind the song's place are lit. */
        private void dance(MusicStage s, float x, float base, float w, float high, double at, float strong) {
            if (!bars.on()) return;
            if (glass()) {
                equaliser(s, x, base, w, high, at, strong);
                return;
            }
            int n = Math.max(4, Math.round(w / (s.rich ? 3.7f : 5f)));
            float step = w / n, bw = Math.max(1 / s.k, step * 0.56f);
            float done = s.song.durationMs > 0 ? (float) (at / s.song.durationMs) : 1;
            for (int i = 0; i < n; i++) {
                float f = (i + 0.5f) / n, h = Math.max(0.6f, s.bar(i, n) * high);
                float px = s.x(x + i * step + (step - bw) / 2), top = s.y(base - h), bottom = s.y(base);
                int c = Draw.mix(s.first, s.second, f);
                float a = (f <= done ? 0.95f : 0.36f) * strong;
                s.d.gradient(px, top, Math.max(1, Math.round(bw * s.k)), bottom - top, s.c(Draw.mix(c, 0xFFFFFFFF, 0.25f), a), s.c(c, a * 0.18f));
            }
        }

        /** On glass: round bars, pale on top and in the song's colour at the foot; what has been played is lit. */
        private void equaliser(MusicStage s, float x, float base, float w, float high, double at, float strong) {
            int n = Math.max(5, Math.round(w / (s.rich ? 3.7f : 5f)));
            float step = w / n, bw = Math.max(2 / s.k, step * 0.54f);
            float done = s.song.durationMs > 0 ? (float) (at / s.song.durationMs) : 1;
            for (int i = 0; i < n; i++) {
                float f = (i + 0.5f) / n, h = Math.max(bw, Math.min(1f, s.bar(i, n) * 1.55f) * high), px = s.x(x + i * step + (step - bw) / 2), top = s.y(base - h);
                float a = (f <= done ? 1f : 0.42f) * strong;
                int c = Draw.mix(s.first, s.second, f);
                s.d.rgradient(px, top, bw * s.k, h * s.k, bw * s.k / 2, s.c(Draw.mix(c, 0xFFFFFFFF, 0.82f), a), s.c(Draw.mix(c, 0xFFFFFFFF, 0.12f), a));
            }
        }

        /** „Karta” on glass: the cover, the names, and a row of dancing bars that is the song's own line. */
        private void glassCard(MusicStage s, double at) {
            final float w = 164, h = 54, side = 40, pad = 7;
            ground(s, 0, 0, w, h, 8);
            CoverArt art = s.facing();
            float r = 5.5f;
            s.ahead(Kind.SQUARE, side, side, r);
            float sx = s.turned(), lift = s.flip < 1 ? (float) Math.sin(Math.PI * s.flip) : 0, cx = pad + side / 2, cy = pad + side / 2 - lift * 1.5f, half = side / 2 * sx;
            if (glow.on()) s.glow(cx, cy, side * (0.80f + 0.05f * s.breath(1.05f, 0.4f) * s.play), art.first, 0.34f);
            s.shadow(cx - half + 0.5f, pad + 1.8f, half * 2 - 1, side, 4 + lift * 2, 0xFF14081E, 0.42f);
            if (!s.turned(Kind.SQUARE, art, cx, cy, side, side, 0.5f, 0.5f, r, sx, 0, 0xFFFFFFFF, 1)) s.plate(pad, pad, side, side, r, Draw.alpha(art.first, 0.35f));
            if (lift > 0) s.plate(cx - half, cy - side / 2, half * 2, side, Math.min(r, half), Draw.alpha(0xFF000000, 0.45f * lift));
            else s.d.frame(s.x(pad), s.y(pad), side * s.k, side * s.k, r * s.k, Math.max(1, s.k * 0.35f), s.c(0xFFFFFFFF, 0.38f));
            pause(s, cx, cy);
            final float x = pad + side + 8, room = w - x - 9;
            boolean clock = times.on() && s.song.durationMs > 0;
            names(s, x, 7.4f, 19.2f, room, 9.6f, 7.3f, clock ? 24 : 0);
            if (clock) {
                MusicStage.Label l = s.elapsed(at, 6.4f * s.k);
                s.text(l, s.x(x + room) - l.width, s.y(19.9f), s.c(0xFFFFF0E0, 0.82f));
            }
            if (bars.on()) equaliser(s, x, h - pad - 0.5f, room, 15.5f, at, 1f);
            else s.progress(x, h - pad - 6, room, 2.4f, at, s.song.durationMs, glow.on());
        }

        private void clocks(MusicStage s, float x, float y, float room, double at) {
            if (!times.on()) return;
            float size = 5.9f * s.k;
            int c = s.c(0xFFFFFFFF, 0.72f);
            boolean known = s.song.durationMs > 0;
            if (known) {
                s.text(s.elapsed(at, size), s.x(x), s.y(y), c);
                MusicStage.Label r = s.length(s.song.durationMs, size);
                s.text(r, s.x(x + room) - r.width, s.y(y), c);
            }
            MusicStage.Label a = app.of(s.d, s.song.app, 5.4f * s.k, Font.MEDIUM);
            s.text(a, known ? s.x(x + room / 2) - a.width / 2 : s.x(x), s.y(y + 0.3f), s.c(0xFFFFFFFF, 0.42f));
        }

        /** „Karta”. */
        private void card(MusicStage s, double at) {
            if (glass()) {
                glassCard(s, at);
                return;
            }
            final float w = 164, h = 54, side = 42;
            ground(s, 0, 0, w, h, 8);
            // the cover, turning over like a card when the song changes
            CoverArt art = s.facing();
            s.ahead(Kind.SQUARE, side, side, 5);
            float sx = s.turned(), lift = s.flip < 1 ? (float) Math.sin(Math.PI * s.flip) : 0, cx = 6 + side / 2, cy = 6 + side / 2 - lift * 1.5f;
            float half = side / 2 * sx;
            if (glow.on()) s.glow(cx, cy, side * (0.86f + 0.05f * s.breath(1.05f, 0.4f) * s.play), art.first, 0.42f);
            s.shadow(cx - half + 0.5f, 6 + 1.8f, half * 2 - 1, side, 4 + lift * 2, 0xFF000000, 0.55f);
            if (!s.turned(Kind.SQUARE, art, cx, cy, side, side, 0.5f, 0.5f, 5, sx, 0, 0xFFFFFFFF, 1)) s.plate(6, 6, side, side, 5, Draw.alpha(art.first, 0.35f));
            if (lift > 0) s.plate(cx - half, cy - side / 2, half * 2, side, Math.min(5, half), Draw.alpha(0xFF000000, 0.45f * lift));
            pause(s, cx, cy);
            final float x = 55, room = w - x - 9;
            dance(s, x, 37.4f, room, 10.2f, at, 0.8f);
            names(s, x, 6.4f, 18.4f, room, 9.6f, 7.3f);
            s.progress(x, 37.4f, room, 2.2f, at, s.song.durationMs, glow.on());
            clocks(s, x, 42.2f, room, at);
        }

        private void pause(MusicStage s, float cx, float cy) {
            float a = 1 - s.play;
            if (a <= 0.02f) return;
            s.glow(cx, cy, 15, 0xFF000000, 0.7f * a);
            for (int i = -1; i <= 1; i += 2) s.plate(cx + i * 2.5f - 1.2f, cy - 4.6f, 2.4f, 9.2f, 0.9f, Draw.alpha(0xFFFFFFFF, 0.95f * a));
        }

        /** „Pasek”: one slim line. */
        private void strip(MusicStage s, double at) {
            final float w = 166, h = 17;
            ground(s, 0, 0, w, h, h / 2);
            CoverArt art = s.facing();
            s.ahead(Kind.DISC, 13, 13, 0);
            if (glow.on()) s.glow(8.5f, 8.5f, 13, art.first, 0.4f);
            if (!s.turned(Kind.DISC, art, 8.5f, 8.5f, 13, 13, 0.5f, 0.5f, 0, s.turned(), s.spin, 0xFFFFFFFF, 1)) s.dot(8.5f, 8.5f, 6.5f, art.first, 0.5f);
            float x = 18.5f, right = w - 8, room = right - x - (bars.on() ? 19 : 0);
            float in = s.before == null ? 1 : MusicStage.soft((s.change - 0.38f) / 0.55f), slide = 10 * (1 - in);
            if (s.before != null) {
                float out = MusicStage.soft(s.change / 0.42f);
                s.marquee(titleBefore.of(s.d, s.before.title, 7.5f * s.k, Font.BOLD), x, 3.6f, room, s.c(0xFFFFFFFF, 1 - out), -10 * out);
            }
            // the title keeps its place, the artist gets what is left – and when that is nothing, the title goes round alone
            MusicStage.Label t = title.of(s.d, s.song.title, 7.5f * s.k, Font.BOLD), a = artist.of(s.d, s.song.artist, 6.9f * s.k, Font.MEDIUM);
            float tw = t.width / s.k, rest = room - tw - 5;
            s.marquee(t, x, 3.6f, rest < 18 ? room : tw + 1, s.c(0xFFFFFFFF, in), slide);
            if (rest >= 18 && !s.song.artist.isEmpty()) s.marquee(a, x + tw + 5, 4.05f, rest, s.c(Draw.mix(s.first, 0xFFFFFFFF, 0.5f), 0.92f * in), slide * 1.3f);
            float used = rest < 18 ? room : Math.min(room, tw + 5 + a.width / s.k);
            dance(s, x + Math.min(room, used) + 6, 12.6f, right - x - Math.min(room, used) - 7, 8.6f, at, 0.95f);
            s.progress(x, h - 2.7f, right - x, 1.1f, at, s.song.durationMs, glow.on());
        }

        /** „Płyta”: a record that turns, its label the cover, under an arm that follows the song. */
        private void record(MusicStage s, double at) {
            final float w = 170, h = 60, size = 58, cx = 29, cy = 30, plate = 28;
            ground(s, plate, 7, w - plate, 46, 8);
            float sx = s.turned();
            CoverArt art = s.facing();
            s.ahead(Kind.DISC, 23, 23, 2.6f);
            if (glow.on()) s.glow(cx, cy, 45 + 2.5f * s.breath(1.05f, 0) * s.play, Draw.mix(s.first, s.second, 0.25f), 0.5f);
            s.glow(cx + 1.2f, cy + 2.6f, size * 0.62f, 0xFF000000, 0.75f);
            if (!s.turned(Kind.RECORD, null, cx, cy, size, size, 0.5f, 0.5f, 0, sx, 0, 0xFFFFFFFF, 1)) s.dot(cx, cy, size / 2, 0xFF101014, 1);
            s.turned(Kind.DISC, art, cx, cy, 23, 23, 0.5f, 0.5f, 2.6f, sx, s.spin, 0xFFFFFFFF, 1);
            // a glint of the cover's colours on the grooves
            if (glow.on() && s.rich) {
                s.glow(cx - 12 * sx, cy + 14, 11, s.first, 0.30f);
                s.glow(cx + 12 * sx, cy - 14, 11, s.second, 0.30f);
            }
            arm(s, at);
            final float x = 65, room = w - x - 9;
            dance(s, x, 39.4f, room, 9.2f, at, 0.8f);
            names(s, x, 11.4f, 22.6f, room, 9.2f, 7.1f);
            s.progress(x, 39.4f, room, 2.2f, at, s.song.durationMs, glow.on());
            clocks(s, x, 43.8f, room, at);
        }

        private void arm(MusicStage s, double at) {
            float along = s.song.durationMs > 0 ? (float) Math.max(0, Math.min(1, at / s.song.durationMs)) : 0.4f;
            float down = s.play * Math.abs(2 * s.flip - 1); // lifted while the record is changed
            float angle = (float) Math.toRadians(-1 + MusicStage.soft(down) * (12 + 22 * along));
            float px = 60, py = 8.4f, w = 9.4f, high = w * 4, up = 1 + (1 - down) * 1.6f;
            s.turned(Kind.ARM, null, px + up * 0.7f, py + up * 1.1f, w, high, CoverArt.ARM_X, CoverArt.ARM_Y, 0, 1, angle, 0xFF000000, 0.4f);
            s.turned(Kind.ARM, null, px, py, w, high, CoverArt.ARM_X, CoverArt.ARM_Y, 0, 1, angle, 0xFFFFFFFF, 1);
        }
    }

    // ───────────── Tekst piosenki ─────────────

    public static final class Lyrics extends HudModule implements PanelHeader {
        private final Setting.Choice style = choice("lyrics_style", 0, "lyrics_big", "lyrics_karaoke", "lyrics_single", "lyrics_list");
        private final Setting.Choice colours = choice("music_colors", 0, "music_cover", "music_theme", "music_own", "music_white");
        private final Setting.Color own = color("music_own", 0xFFFF9F43, true);
        private final Setting.Choice aid = choice("lyrics_aid", 0, "lyrics_shadow", "lyrics_outline", "lyrics_plate", "lyrics_none");
        private final Setting.Bool glow = bool("music_glow", true);
        private final Setting.Bool next = bool("lyrics_next", true);
        private final Setting.Bool pulse = bool("lyrics_pulse", true);
        private final Setting.Bool notes = bool("lyrics_notes", true);
        private final Setting.Slider offset = slider("lyrics_offset", 0f, -3f, 3f, 0.1f, " s");
        private final MusicStage hud = new MusicStage();
        private final MusicStage preview = new MusicStage();
        private final MusicStage.Label empty = new MusicStage.Label();
        private final LyricsPainter painter = new LyricsPainter();
        private final LyricsPainter previewPainter = new LyricsPainter();
        private final BigWords big = new BigWords();
        private final BigWords previewBig = new BigWords();

        /** The first style is „Duże słowa” ({@link BigWords}), the others are LyricsPainter's, in its order. */
        private static float width(int style) {
            return style == 0 ? BigWords.WIDTH : LyricsPainter.width(style - 1);
        }

        private static float height(int style) {
            return style == 0 ? BigWords.HEIGHT : LyricsPainter.height(style - 1);
        }

        public Lyrics() {
            super("lyrics", "mic", true, Anchor.BOTTOM_CENTER);
            also = Category.MUSIC;
            order = 20; // over the warnings, which stand nearest the hotbar
            own.shown = () -> colours.get() == 2;
            next.shown = () -> style.get() == 0;
            pulse.shown = () -> style.get() == 0;
        }

        @Override
        public String note() {
            Music.Song s = Music.song();
            if (enabled() && s != null && s.lines.isEmpty()) return Lang.t(s.searching ? "music.state.searching" : "music.state.no_words");
            return state(this);
        }

        @Override
        protected void draw(HudCanvas c) {
            Music.Song song = Music.song();
            boolean sample = c.editor && song == null;
            if (sample) song = Music.sample();
            boolean words = song != null && !song.lines.isEmpty();
            int st = style.get();
            float w = width(st), h = height(st);
            if (c.editor && !words) {
                // the song has no words: said quietly, and only here
                c.size(w, h);
                hud.update(null, false, MusicStage.Paused.STAY, true);
                hud.begin(c.d, c.platform, 1);
                hud.plate(0, 0, w, h, 6, 0x50000000);
                empty.of(c.d, Lang.t("music.no_words"), 8 * hud.k, Font.MEDIUM);
                hud.text(empty, hud.x(w / 2) - empty.width / 2, hud.y(h / 2 - 5), 0xB0FFFFFF);
                hud.end();
                return;
            }
            boolean plays = sample || Music.playing();
            if (!hud.update(words ? song : null, plays, MusicStage.Paused.DIM, c.editor)) return;
            c.size(w, h);
            float free = w;
            if (st == 0 && !c.editor) {
                this.w = w;
                this.h = h;
                float k = c.d.scale() / size(); // (the HUD's own space, outside this element)
                free = pl.hammershop.client.module.HudLayout.room(this, pl.hammershop.client.module.Modules.HUD, c.d.g.width() / k, c.d.g.height() / k, w);
            }
            big.room(free);
            // fading out: the words of the song that just went stay where they were
            double at = sample ? Music.samplePosition() : words ? Music.position() : painter.at;
            paint(painter, big, hud, c.d, c.platform, st, at);
        }

        private void paint(LyricsPainter painter, BigWords big, MusicStage s, Draw d, Platform p, int st, double at) {
            s.colours(COLOURS[colours.get()], own.argb());
            s.begin(d, p, MusicStage.soft(s.shown) * (0.6f + 0.4f * s.play));
            painter.at = at;
            double sung = at + offset.value() * 1000;
            if (st == 0) big.draw(s, aid.get(), glow.on(), notes.on(), next.on(), pulse.on(), sung);
            else painter.draw(s, st - 1, aid.get(), glow.on(), notes.on(), sung);
            s.end();
        }

        @Override
        public float headerHeight(float w) {
            return 92;
        }

        @Override
        public void header(Ui ui, float x, float y, float w) {
            Music.Song song = Music.song();
            boolean sample = song == null || song.lines.isEmpty();
            if (sample) song = Music.sample();
            preview.update(song, sample || Music.playing(), MusicStage.Paused.STAY, true);
            backdrop(ui, x, y, w, 92);
            int st = style.get();
            float z = Math.min(1.25f, Math.min((w - 16) / width(st), 84 / height(st)));
            Draw d = ui.d;
            d.push();
            d.translate(x + (w - width(st) * z) / 2, y + (92 - height(st) * z) / 2);
            d.scale(z);
            paint(previewPainter, previewBig, preview, d, Hammer.platform(), st, sample ? Music.samplePosition() : Music.position());
            d.pop();
        }
    }

    /** Tests: nothing painted stays behind. */
    public static void reset() {
        BakedImages.reset();
    }
}
