package pl.hammershop.client.preview;

import pl.hammershop.client.Hammer;
import pl.hammershop.client.core.Fx;
import pl.hammershop.client.core.FxHub;
import pl.hammershop.client.core.FxScenes;
import pl.hammershop.client.core.SwordTrail;
import pl.hammershop.client.module.Module;
import pl.hammershop.client.module.Modules;
import pl.hammershop.client.module.Setting;
import pl.hammershop.client.module.feature.FxModules;

import javax.imageio.ImageIO;
import java.awt.image.BufferedImage;
import java.io.File;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.Random;

/**
 * The moving pictures of the launcher's „Efekty” (Szafa → Efekty): every kill effect, hit effect, sword trail,
 * „Energia”, jump ring and dissolve as a short loop, drawn without the game from the very quads the game draws
 * ({@link FxHub}, {@link FxScenes}, {@link SwordTrail}) by the rasteriser of {@link EntrancePictures}. What gets hit is a
 * training dummy of our own. „Energia” and the jump ring are round the player: they are drawn without a figure, as two strips –
 * what is behind it and what is in front of it – and the launcher puts the player's own skin between them (the owner, 29 December).
 *
 * <pre>./gradlew :common:effectPictures && python3 tools/effects_webp.py</pre> The first writes one strip of frames per
 * option (PNG) and pictures.json into common/build/effects, the second puts them into the launcher as WebP.
 */
public final class EffectPictures {
    static final int SIZE = 176;
    /** The game's clock of these pictures – only ever forward, as the effects expect. */
    private static long clock = 1_000_000L;

    private final File out;
    private final StringBuilder index = new StringBuilder();

    private EffectPictures(File out) {
        this.out = out;
    }

    public static void main(String[] args) throws Exception {
        File out = new File(args[0]);
        out.mkdirs();
        Hammer.init(new FakePlatform(Files.createTempDirectory("hammer-effects")));
        EffectPictures p = new EffectPictures(out);
        for (int i = 0; i < FxScenes.KILL_RANDOM; i++) p.kill(i);
        for (int i = 0; i < FxScenes.HITS.length; i++) p.hit(i);
        for (int i = 0; i < SwordTrail.STYLES.length; i++) p.trail(i);
        for (int i = 0; i < FxModules.Aura.STYLES.length; i++) p.energy(i);
        for (int i = 0; i < FxScenes.RINGS.length; i++) p.jump(i);
        p.dissolve("dis_mine", false);
        p.dissolve("dis_all", true);
        Files.write(new File(out, "pictures.json").toPath(), ("{" + p.index + "\n}\n").getBytes(StandardCharsets.UTF_8));
        System.out.println("strips: " + out);
        System.exit(0);
    }

    /** What happens between two frames: `now` in the game's time, `t` seconds since the start, `tick` = one of the game's 20 a second. */
    private interface World {
        void step(long now, float t, boolean tick);
    }

    /** The solid things of a frame. */
    private interface Stage {
        void draw(EntrancePictures p, float t) throws IOException;
    }

    /**
     * One strip (two without a `stage`): `frames` frames of the game's time `ms` apart, shown `shown` ms each. warm: seconds that run before
     * the first frame (null view: through the player's own eyes; a loop of something that never stops), with its last `blend` frames melting into the first.
     */
    private void strip(String id, double[] view, int frames, float ms, int shown, int best, float warm, int blend, World world, Stage stage, Stage after) throws IOException {
        // (no stage: nobody stands there – two layers for the launcher's own figure)
        int sides = stage == null ? 2 : 1;
        Fx.clear();
        SwordTrail.clear();
        Fx.seed(id.hashCode() * 31L + 7);
        clock += 60_000;
        long start = clock;
        Fx.step(start);
        double at = -warm * 1000.0;
        long tick = (long) Math.ceil(at / 50.0);
        BufferedImage[][] all = new BufferedImage[sides][frames + blend];
        String figure = "";
        for (int f = 0; f < frames + blend; f++) {
            double until = f * ms;
            // small steps, as a game at 120 frames a second takes them
            while (at < until - 1e-6) {
                at = Math.min(until, at + 1000.0 / 120);
                long now = start + Math.round(at + warm * 1000);
                boolean ticks = false;
                while (tick * 50.0 <= at) {
                    tick++;
                    ticks = true;
                }
                world.step(now, (float) (at / 1000), ticks);
                Fx.step(now);
            }
            clock = Math.max(clock, start + Math.round(at + warm * 1000));
            float t = f * ms / 1000f;
            for (int side = 0; side < sides; side++) {
                EntrancePictures p = view == null ? new EntrancePictures(SIZE, 2.5, 66, 8) : new EntrancePictures(SIZE, SIZE, view[0], view[1], view[2], view[3]);
                if (stage != null) stage.draw(p, t);
                else p.side = side * 2 - 1;
                // (where whoever stands there has its feet: the launcher sets the big picture on the ledge of the Szafa by it)
                figure = stage != null ? String.format(java.util.Locale.ROOT, ", \"feet\": %.3f", p.feet()) : ", \"figure\": { " + p.figure() + " }";
                Fx.Pen pen = new Fx.Pen();
                pen.begin(p.eye[0], p.eye[1], p.eye[2], (float) p.yaw, (float) p.pitch);
                this.pen = pen;
                if (after != null) after.draw(p, t);
                Fx.draw(pen);
                p.light(pen);
                all[side][f] = p.image(SIZE, false);
            }
        }
        for (int side = 0; side < sides; side++) {
            BufferedImage strip = new BufferedImage(SIZE * frames, SIZE, BufferedImage.TYPE_INT_ARGB);
            for (int f = 0; f < frames; f++) {
                BufferedImage one = f < blend ? mix(all[side][frames + f], all[side][f], (f + 0.5f) / blend) : all[side][f];
                strip.getGraphics().drawImage(one, f * SIZE, 0, null);
            }
            ImageIO.write(strip, "png", new File(out, id + (sides == 1 ? "" : side == 0 ? "-back" : "-front") + ".png"));
        }
        index.append(index.length() > 0 ? "," : "").append(String.format(java.util.Locale.ROOT, "\n  \"%s\": { \"frames\": %d, \"ms\": %d, \"best\": %d%s }", id, frames, shown, best, figure));
    }

    private Fx.Pen pen;

    private static BufferedImage mix(BufferedImage a, BufferedImage b, float k) {
        BufferedImage o = new BufferedImage(SIZE, SIZE, BufferedImage.TYPE_INT_ARGB);
        for (int y = 0; y < SIZE; y++) {
            for (int x = 0; x < SIZE; x++) {
                int p = a.getRGB(x, y), q = b.getRGB(x, y);
                float pa = (p >>> 24) / 255f * (1 - k), qa = (q >>> 24) / 255f * k, al = pa + qa;
                if (al < 1e-4f) continue;
                int c = Math.round(Math.min(1, al) * 255) << 24;
                for (int s = 0; s <= 16; s += 8) c |= Math.round(((p >> s & 255) * pa + (q >> s & 255) * qa) / al) << s;
                o.setRGB(x, y, c);
            }
        }
        return o;
    }

    // ───────────── the scenes ─────────────

    private static final double[] AT_DUMMY = {1.25, 4.1, 0.9, 0.1};
    /** What the dying dummy looks like: hit at `hitAt`, red and falling for a second as in the game, then gone. */
    private static void dying(EntrancePictures p, float t, float hitAt) {
        float d = t - hitAt;
        if (d > 0.95f) return;
        p.fall = d < 0 ? 0 : Math.min(1, Math.sqrt(Math.min(1, d / 0.8f) * 1.0)) * Math.PI / 2;
        p.figure(DUMMY, d < 0 ? 0xFFFFFF : 0xFF7A70);
    }

    private void kill(int style) throws IOException {
        float hit = 0.2f;
        boolean[] done = {false};
        int[] c = {0xD9B27A, 0xC8402E};
        double[] view = switch (style) {
            case FxScenes.KILL_BOLT -> new double[] {1.55, 4.7, 0.9, 0.1};
            case FxScenes.KILL_PARTY -> new double[] {2.35, 6.2, 0.9, 0.1};
            case FxScenes.KILL_SOUL, FxScenes.KILL_COINS, FxScenes.KILL_PIXELS -> new double[] {1.5, 4.5, 0.9, 0.1};
            case FxScenes.KILL_SHOCK -> new double[] {0.9, 5.4, 2.0, 0};
            default -> AT_DUMMY;
        };
        // (the quick ones are over sooner: no tile waits on a dummy that only lies there)
        int frames = style == FxScenes.KILL_BOLT || style == FxScenes.KILL_SHOCK ? 17 : style == FxScenes.KILL_PIXELS ? 22 : 28;
        strip(FxScenes.KILLS[style], view, frames, 1000f / 15, 67, style == FxScenes.KILL_BOLT ? 4 : style == FxScenes.KILL_SHOCK ? 6 : style == FxScenes.KILL_PARTY ? 14 : 9, 0, 0, (now, t, tick) -> {
            if (done[0] || t < hit) return;
            done[0] = true;
            FxScenes.kill(style, now, 0, 0, 0, 0.6f, 1.95f, 1f, -1, c[0], c[1]);
        }, (p, t) -> dying(p, t, hit), null);
    }

    private void hit(int style) throws IOException {
        int[] n = {0};
        // a plain hit, then a critical one
        float[] at = {0.13f, 0.87f};
        strip(FxScenes.HITS[style], new double[] {1.35, 2.9, 0.45, 0}, 24, 1000f / 15, 67, 15, 0, 0, (now, t, tick) -> {
            if (n[0] >= 2 || t < at[n[0]]) return;
            FxScenes.hit(style, 0.02, 1.42, 0.3, 0, 0.25, 1, n[0] == 1, 1f, -1);
            n[0]++;
        }, (p, t) -> {
            float d = t >= at[1] ? t - at[1] : t - at[0];
            boolean hurt = d >= 0 && d < 0.4f;
            p.fall = hurt ? -0.06 * Math.sin(d / 0.4 * Math.PI) : 0;
            p.figure(DUMMY, hurt ? 0xFF7A70 : 0xFFFFFF);
        }, null);
    }

    /** One swing as one sees it oneself, played at half speed: a cut is over in six ticks. The dummy takes it. */
    private void trail(int style) throws IOException {
        FxModules.SwordTrailModule m = Modules.swordTrail;
        float first = 0.05f;
        java.util.function.DoubleUnaryOperator swing = t -> t < first || t > first + 0.3 ? 0 : (t - first) / 0.3;
        strip(SwordTrail.STYLES[style], null, 24, 1000f / 32, 62, 7, 0, 0, (now, t, tick) -> {
            pick(m, "trail_style", style);
            SwordTrail.update(now, (float) swing.applyAsDouble(t));
            clock = now;
            // (the draw lets the sparks fly off the blade – on the clock of the small steps)
            Fx.Pen p = new Fx.Pen();
            p.begin(0, 1.62, 2.5, 180, 8);
            SwordTrail.draw(p, now, true, false, 0, 0, 2.5, 180, m.style(), m.color(), m.color2(), 0.9f, 1.8f, true, true);
        }, (p, t) -> {
            boolean hurt = t > first + 0.12 && t < first + 0.52;
            p.turn = Math.toRadians(-8);
            p.fall = hurt ? 0.08 * Math.sin((t - first - 0.12) / 0.4 * Math.PI) : 0;
            p.figure(DUMMY, hurt ? 0xFF7A70 : 0xFFFFFF);
            // the blade ends where the arc does, and comes back up after it
            float u = t < first ? 0 : t <= first + 0.3 ? SwordTrail.headOf((float) swing.applyAsDouble(t)) : (float) Math.max(0, 1 - (t - first - 0.3) / 0.22);
            double back = t > first + 0.3 ? Math.sin(Math.min(1, (t - first - 0.3) / 0.22) * Math.PI) * 0.35 : 0;
            p.ownSword(0.78 - 1.42 * u + back * 0.6, 0.4 - 0.92 * u + 0.2 * Math.sin(Math.PI * u) - back, 0.9 + 0.42 * Math.sin(Math.PI * u) - 0.02);
        }, (p, t) -> SwordTrail.draw(pen, clock, true, false, 0, 0, 2.5, 180, style, m.color(), m.color2(), 0.9f, 1.8f, true, false));
    }

    private void energy(int style) throws IOException {
        on(Modules.aura);
        strip(FxModules.Aura.STYLES[style], new double[] {1.05, 3.3, 0.95, 0}, 28, 1000f / 15, 67, 10, 3f, 7, (now, t, tick) -> {
            pick(Modules.aura, "aura_style", style);
            if (tick) FxHub.player(now, 0, 0, 0, 0, true, false, false, 0, true, false);
        }, null, null);
        Modules.aura.setEnabled(false);
    }

    /** The jump: from the ground after 0.2 s, 1.25 blocks high, 0.62 s long (the launcher's figure takes the same one: styles.css fxp-hop). */
    private void jump(int style) throws IOException {
        on(Modules.jumpRing);
        double from = 0.2, long_ = 0.62;
        java.util.function.DoubleUnaryOperator height = t -> t < from || t > from + long_ ? 0 : 1.25 * (1 - Math.pow((t - from) / long_ * 2 - 1, 2));
        strip(FxScenes.RINGS[style], new double[] {1.4, 4.7, 1.7, 0}, 24, 1000f / 15, 67, style == 3 ? 7 : 5, 0, 0, (now, t, tick) -> {
            pick(Modules.jumpRing, "ring_style", style);
            if (!tick) return;
            boolean ground = t < from || t > from + long_;
            double y = height.applyAsDouble(t);
            FxHub.player(now, 0, y, 0, ground ? 0 : t < from + 0.08 ? Math.max(0.21, y) : -0.1, ground, false, true, 0, true, false);
        }, null, null);
        Modules.jumpRing.setEnabled(false);
    }

    private void dissolve(String id, boolean two) throws IOException {
        float hit = 0.2f;
        int[] ticks = {0};
        double[] at = two ? new double[] {-0.95, 0.95} : new double[] {0.1};
        strip(id, new double[] {two ? 1.35 : 1.25, two ? 4.6 : 3.9, 0.9, 0}, 28, 1000f / 15, 67, 12, 0, 0, (now, t, tick) -> {
            if (!tick || t < hit || ++ticks[0] > 20) return;
            for (double x : at) FxScenes.dissolve(x, 0, 0, 0.6f, 1.95f, 0xD9B27A, 0xC8402E, 1f, ticks[0] / 20f);
        }, (p, t) -> {
            float d = t - hit;
            if (d > 0.95f) return;
            for (double x : at) {
                p.aside = x;
                p.fall = d < 0 ? 0 : Math.sqrt(Math.min(1, d / 0.8f)) * Math.PI / 2 * (x < 0 ? -1 : 1);
                p.figure(DUMMY, d < 0 ? 0xFFFFFF : 0xFF7A70);
            }
        }, null);
    }

    private static void on(Module m) {
        m.setEnabled(true);
    }

    private static void pick(Module m, String id, int option) {
        for (Setting<?> s : m.settings) if (s.id.equals(id) && s instanceof Setting.Choice c && c.get() != option) c.set(option);
    }

    // ───────────── the dummy ─────────────

    /** A training dummy's skin: sacking with seams, crossed stitches for eyes, a target on its chest. */
    private static final BufferedImage DUMMY = dummy();

    private static BufferedImage dummy() {
        BufferedImage s = new BufferedImage(64, 64, BufferedImage.TYPE_INT_ARGB);
        Random r = new Random(4);
        for (int y = 0; y < 64; y++) {
            for (int x = 0; x < 64; x++) {
                int c = Fx.mix(0xD9B27A, 0xB98C54, (x + y) % 2 * 0.28f + r.nextFloat() * 0.3f);
                s.setRGB(x, y, 0xFF000000 | c);
            }
        }
        // the face: crossed stitches and a sewn mouth (the front of the head is 8 × 8 at 8, 8)
        String[] face = {"........", "........", "X.X..X.X", ".X....X.", "X.X..X.X", "........", ".XXXXXX.", "..X..X.."};
        paint(s, face, 8, 8, 'X', 0x4A2F1C);
        // the chest: a target (the front of the body is 8 × 12 at 20, 20)
        String[] target = {"..RRRR..", ".RWWWWR.", "RWWRRWWR", "RWRYYRWR", "RWRYYRWR", "RWWRRWWR", ".RWWWWR.", "..RRRR.."};
        paint(s, target, 20, 21, 'R', 0xC8402E);
        paint(s, target, 20, 21, 'W', 0xF3E6CF);
        paint(s, target, 20, 21, 'Y', 0xFFC83A);
        // ropes round the wrists and the ankles
        for (int[] band : new int[][] {{40, 29, 16}, {32, 61, 16}, {0, 29, 16}, {16, 61, 16}, {16, 30, 24}}) {
            for (int x = 0; x < band[2]; x++) s.setRGB(band[0] + x, band[1], 0xFF000000 | (x % 2 == 0 ? 0x7A5230 : 0x5E3D22));
        }
        return s;
    }

    private static void paint(BufferedImage s, String[] rows, int x0, int y0, char what, int rgb) {
        for (int y = 0; y < rows.length; y++) for (int x = 0; x < rows[y].length(); x++) if (rows[y].charAt(x) == what) s.setRGB(x0 + x, y0 + y, 0xFF000000 | rgb);
    }
}
