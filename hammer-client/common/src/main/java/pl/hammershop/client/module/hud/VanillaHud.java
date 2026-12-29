package pl.hammershop.client.module.hud;

import pl.hammershop.client.core.Lang;
import pl.hammershop.client.module.HudCanvas;
import pl.hammershop.client.module.HudModule;
import pl.hammershop.client.module.Setting;

/**
 * One of the game's own HUD parts (the scoreboard on the right, the boss bar at the top) that the HUD editor can move
 * and resize like our modules. The game still draws it; the platform measures where it drew it and, before the next
 * frame, moves and scales the game's drawing to the place and size the player chose. Off, or untouched in the
 * editor, it stays exactly where the game puts it.
 */
public abstract class VanillaHud extends HudModule {
    /** The game drew it this recently (in nanoseconds) – it is on the screen now. */
    private static final long SEEN_NANOS = 300_000_000L;

    /** Where the game drew it last time, before our transform (GUI pixels). */
    private float vx;
    private float vy;
    private float vw;
    private float vh;
    private long seenAt;
    // while the game draws it
    private float x1;
    private float y1;
    private float x2;
    private float y2;
    private boolean any;

    protected VanillaHud(String id, String icon) {
        super(id, icon, true, Anchor.MIDDLE);
    }

    /** Sample size and look for the HUD editor while the game shows none (no scoreboard / no boss on the server). */
    protected abstract void sample(HudCanvas c);

    /** Where the game puts it when there is nothing to measure yet: the sample's top-left corner. */
    protected abstract float defaultX(float sw, float w);

    protected abstract float defaultY(float sh, float h);

    /** The point that stays still while it is resized in place (not moved by hand yet). */
    protected abstract float pivotX(float sw, float x, float w);

    protected abstract float pivotY(float sh, float y, float h);

    @Override
    public boolean stacked() {
        return false; // it keeps the game's own place, not one of our corner stacks
    }

    /** Only its own size: the size of the whole Hammer HUD does not change the game's parts. */
    @Override
    public float size() {
        return scale.value();
    }

    public boolean present() {
        return seenAt != 0 && System.nanoTime() - seenAt < SEEN_NANOS;
    }

    @Override
    protected void draw(HudCanvas c) {
        if (present()) c.size(vw, vh); // the game draws it; the editor only needs its outline
        else if (c.editor) sample(c);
    }

    private float baseX(float sw) {
        return present() ? vx : defaultX(sw, w);
    }

    private float baseY(float sh) {
        return present() ? vy : defaultY(sh, h);
    }

    @Override
    public float left(float sw) {
        if (placed()) return super.left(sw);
        float x = baseX(sw);
        float p = pivotX(sw, x, w);
        return p + (x - p) * size();
    }

    @Override
    public float top(float sh) {
        if (placed()) return super.top(sh);
        float y = baseY(sh);
        float p = pivotY(sh, y, h);
        return p + (y - p) * size();
    }

    /** Where it is now (also while the module is off: the game draws it all the same), null while there is none. */
    final float[] bounds(float sw, float sh, boolean editor) {
        if (present() && !enabled()) return new float[] {vx, vy, vx + vw, vy + vh};
        if (!enabled() || !present() && !editor || w <= 0 || h <= 0) return null;
        float x = left(sw), y = top(sh);
        return new float[] {x, y, x + scaledW(), y + scaledH()};
    }

    // ───────────── called by the platform around the game's drawing ─────────────

    public void beginMeasure() {
        any = false;
    }

    /** A rectangle the game drew as part of it (GUI pixels, before our transform). */
    public void measure(float ax, float ay, float bx, float by) {
        if (!any) {
            x1 = ax;
            y1 = ay;
            x2 = bx;
            y2 = by;
            any = true;
            return;
        }
        x1 = Math.min(x1, ax);
        y1 = Math.min(y1, ay);
        x2 = Math.max(x2, bx);
        y2 = Math.max(y2, by);
    }

    public void endMeasure() {
        if (!any || x2 <= x1 || y2 <= y1) return;
        vx = x1;
        vy = y1;
        vw = x2 - x1;
        vh = y2 - y1;
        w = vw;
        h = vh;
        seenAt = System.nanoTime();
    }

    /**
     * How to draw the game's part this frame on a sw × sh GUI: {move x, move y, scale}, applied to the game's own
     * coordinates – or null to leave it as the game draws it.
     */
    public float[] transform(float sw, float sh) {
        if (!enabled() || !present()) return null;
        float s = size();
        if (!placed() && Math.abs(s - 1f) < 0.001f) return null;
        return new float[] {left(sw) - vx * s, top(sh) - vy * s, s};
    }

    /** Text in the game's own pixel font, as the game draws it. */
    static float mcText(HudCanvas c, String text, float x, float y, int argb) {
        c.d.g.mcText(text, Math.round(x), Math.round(y), argb, false);
        return c.d.g.mcTextWidth(text);
    }

    /** The scoreboard ("sidebar") on the right edge, in the middle of the screen. */
    public static final class Scoreboard extends VanillaHud {
        /** The red numbers on the right: most servers use them only to keep the lines in order. */
        private final Setting.Bool hideNumbers = bool("hide_numbers", false);
        /** How much of the game's dark background stays: 1 = as in the game, 0 = none. */
        private final Setting.Slider background = slider("background_opacity", 1f, 0f, 1f, 0.05f, "%");

        public Scoreboard() {
            super("scoreboard", "list");
        }

        @Override
        public float[] obstacle(float sw, float sh, boolean editor) {
            return bounds(sw, sh, editor);
        }

        /** The numbers are left out (the board gets narrower, as the game does for an empty number). */
        public boolean hideNumbers() {
            return enabled() && hideNumbers.on();
        }

        /** One of the game's background colours (ARGB) with the alpha the player chose. */
        public int background(int argb) {
            float k = background.value();
            if (!enabled() || k >= 0.999f) return argb;
            int a = Math.round(((argb >>> 24) & 0xFF) * Math.max(0f, k));
            return (a << 24) | (argb & 0xFFFFFF);
        }

        @Override
        protected void sample(HudCanvas c) {
            String title = Lang.t("hud.sample_scoreboard");
            String[] lines = {Lang.t("hud.sample_line", 1), Lang.t("hud.sample_line", 2), Lang.t("hud.sample_line", 3)};
            boolean numbers = !hideNumbers();
            float inner = c.d.g.mcTextWidth(title);
            for (String l : lines) inner = Math.max(inner, c.d.g.mcTextWidth(numbers ? l + ": 3" : l));
            float w = inner + 4;
            float h = lines.length * 9 + 10;
            // the game's own look: a darker title row over the lines
            c.d.fill(0, 0, w, 10, background(0x66000000));
            c.d.fill(0, 10, w, h - 10, background(0x4C000000));
            mcText(c, title, 2 + (inner - c.d.g.mcTextWidth(title)) / 2f, 1, 0xFFFFFFFF);
            for (int i = 0; i < lines.length; i++) {
                float y = 10 + i * 9;
                mcText(c, lines[i], 2, y, 0xFFFFFFFF);
                if (!numbers) continue;
                String score = String.valueOf(lines.length - i);
                mcText(c, score, w - 1 - c.d.g.mcTextWidth(score), y, 0xFFFF5555);
            }
            c.size(w, h);
        }

        @Override
        protected float defaultX(float sw, float w) {
            return sw - 1 - w;
        }

        @Override
        protected float defaultY(float sh, float h) {
            return sh / 2f + (h - 10) / 3f - h + 10; // like the game: a third of the lines below the middle
        }

        @Override
        protected float pivotX(float sw, float x, float w) {
            return x + w; // it stays against the right edge
        }

        @Override
        protected float pivotY(float sh, float y, float h) {
            return y + h / 2f;
        }
    }

    /** The boss bars at the top of the screen (a boss fight, or a server's own message bar). */
    public static final class BossBar extends VanillaHud {
        private static final float BAR = 182;

        public BossBar() {
            super("bossbar", "skull");
        }

        @Override
        public float[] obstacle(float sw, float sh, boolean editor) {
            return bounds(sw, sh, editor);
        }

        @Override
        protected void sample(HudCanvas c) {
            String name = Lang.t("hud.sample_bossbar");
            float tw = c.d.g.mcTextWidth(name);
            float w = Math.max(BAR, tw);
            float bar = (w - BAR) / 2f;
            mcText(c, name, (w - tw) / 2f, 0, 0xFFFFFFFF);
            c.d.fill(bar, 9, BAR, 5, 0xFF3E0F2E);
            c.d.fill(bar, 9, BAR * 0.65f, 5, 0xFFE03DA6);
            c.d.fill(bar, 9, BAR * 0.65f, 1, 0xFFF59AD5);
            c.size(w, 14);
        }

        @Override
        protected float defaultX(float sw, float w) {
            return (sw - w) / 2f;
        }

        @Override
        protected float defaultY(float sh, float h) {
            return 3;
        }

        @Override
        protected float pivotX(float sw, float x, float w) {
            return x + w / 2f; // it stays in the middle
        }

        @Override
        protected float pivotY(float sh, float y, float h) {
            return y; // and at the top
        }
    }

    /** The big text in the middle of the screen (a server's title and subtitle). */
    public static final class Title extends VanillaHud {
        /** The title is drawn 4× and the subtitle 2× the font; the subtitle's top is this far below the title's. */
        public static final float SUB_GAP = 50;

        public Title() {
            super("title", "title");
        }

        @Override
        protected void sample(HudCanvas c) {
            String title = Lang.t("hud.sample_title");
            String sub = Lang.t("hud.sample_subtitle");
            float tw = c.d.g.mcTextWidth(title) * 4f;
            float sw = c.d.g.mcTextWidth(sub) * 2f;
            float w = Math.max(tw, sw);
            scaledText(c, title, (w - tw) / 2f, 0, 4f, passing());
            scaledText(c, sub, (w - sw) / 2f, SUB_GAP, 2f, passing());
            c.size(w, SUB_GAP + 18);
        }

        @Override
        protected float defaultX(float sw, float w) {
            return (sw - w) / 2f;
        }

        @Override
        protected float defaultY(float sh, float h) {
            return sh / 2f - 40; // the game: 4 × (−10) above the middle
        }

        @Override
        protected float pivotX(float sw, float x, float w) {
            return x + w / 2f;
        }

        @Override
        protected float pivotY(float sh, float y, float h) {
            return y + 40; // the middle of the screen stays where it is
        }
    }

    /** The line above the hotbar (a server's action bar: money, cooldowns, "you can't sleep now"). */
    public static final class ActionBar extends VanillaHud {
        public ActionBar() {
            super("actionbar", "message");
        }

        @Override
        protected void sample(HudCanvas c) {
            String text = Lang.t("hud.sample_actionbar");
            float w = c.d.g.mcTextWidth(text);
            mcText(c, text, 0, 0, passing());
            c.size(w, 9);
        }

        @Override
        protected float defaultX(float sw, float w) {
            return (sw - w) / 2f;
        }

        @Override
        protected float defaultY(float sh, float h) {
            return sh - 72; // the game: 68 above the bottom, the text 4 higher
        }

        @Override
        protected float pivotX(float sw, float x, float w) {
            return x + w / 2f;
        }

        @Override
        protected float pivotY(float sh, float y, float h) {
            return y + h; // it grows upwards, away from the hotbar
        }
    }

    /** Text `k` times the game's font size, with the game's shadow. */
    /**
     * The colour of a sample that is only there for a moment in the game (a title, the words over the hotbar): pale in the HUD
     * editor until it is meant, so it does not lie over everything else in the middle of the screen.
     */
    int passing() {
        return pl.hammershop.client.ui.Draw.alpha(0xFFFFFFFF, 0.34f + 0.66f * meant);
    }

    static void scaledText(HudCanvas c, String text, float x, float y, float k, int argb) {
        c.d.g.push();
        c.d.g.translate(x, y);
        c.d.g.scale(k, k);
        c.d.g.mcText(text, 0, 0, argb, true);
        c.d.g.pop();
    }
}
