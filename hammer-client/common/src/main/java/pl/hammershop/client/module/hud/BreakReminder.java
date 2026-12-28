package pl.hammershop.client.module.hud;

import pl.hammershop.client.Hammer;
import pl.hammershop.client.core.Lang;
import pl.hammershop.client.module.HudCanvas;
import pl.hammershop.client.module.HudModule;
import pl.hammershop.client.module.Setting;
import pl.hammershop.client.ui.Draw;

/**
 * A friendly note after every so many minutes of play: time for a short break (stand up, drink some water). It shows
 * for a few seconds at the top of the screen – movable in the HUD editor – with a soft sound and, if wanted, a line in
 * the chat. Only time in a world counts.
 */
public final class BreakReminder extends HudModule {
    /** How long the note stays on screen (ms), with its fade in and out. */
    static final long SHOWN = 12_000;
    static final long FADE = 600;
    private static final int TIPS = 4;

    private final Setting.Slider every = slider("break_every", 60f, 15f, 180f, 15f, "");
    private final Setting.Bool sound = bool("break_sound", true);
    private final Setting.Bool chat = bool("break_chat", false);

    /** Ticks played in a world since the last note (20 per second). */
    private long played;
    /** When the note appeared (0 = not shown) and how long the player had played by then. */
    private long shownAt;
    private long minutes;
    private int tip;

    public BreakReminder() {
        super("breakreminder", "coffee", Category.GAMEPLAY, false, Anchor.TOP_CENTER);
        order = 5;
    }

    @Override
    public void onEnable() {
        played = 0;
    }

    @Override
    public void tick() {
        if (!Hammer.platform().game().inWorld()) return;
        played++;
        if (played < limitTicks(every.value())) return;
        minutes += Math.round(every.value());
        played = 0;
        shownAt = System.currentTimeMillis();
        tip = (tip + 1) % TIPS;
        if (sound.on()) Hammer.platform().pingSound();
        if (chat.on()) Hammer.platform().localChat("☕ " + Lang.t("break.title") + " " + Lang.t("break.text", time(minutes)));
    }

    /** Ticks in `minutes` minutes of play. */
    static long limitTicks(float minutes) {
        return Math.max(1, Math.round(minutes * 60f * 20f));
    }

    /** "1 h 30 min", "45 min". */
    static String time(long minutes) {
        long h = minutes / 60;
        long m = minutes % 60;
        if (h == 0) return m + " min";
        return m == 0 ? h + " h" : h + " h " + m + " min";
    }

    /** How visible the note is at `now` (0 = gone): fades in, stays, fades out. */
    static float visibility(long shownAt, long now) {
        if (shownAt <= 0) return 0f;
        long t = now - shownAt;
        if (t < 0 || t >= SHOWN) return 0f;
        if (t < FADE) return t / (float) FADE;
        if (t > SHOWN - FADE) return (SHOWN - t) / (float) FADE;
        return 1f;
    }

    @Override
    protected void draw(HudCanvas c) {
        float a = c.editor ? 1f : visibility(shownAt, System.currentTimeMillis());
        if (a <= 0.01f) {
            if (!c.editor) shownAt = 0;
            return;
        }
        boolean glass = c.glass();
        String title = (glass ? "" : "☕ ") + Lang.t("break.title");
        String text = Lang.t("break.text", time(c.editor ? Math.round(every.value()) : minutes));
        String hint = Lang.t("break.tip." + (c.editor ? 0 : tip));
        float w = Math.max(c.textWidth(title) + (glass ? 14 : 0), Math.max(c.textWidth(text), c.textWidth(hint))) + (glass ? 30 : 24);
        float h = glass ? 46 : 40;
        float slide = (1f - a) * -6f;
        c.d.push();
        c.d.translate(0, slide);
        float pulse = 0.75f + 0.25f * (float) Math.sin(System.currentTimeMillis() / 260.0);
        if (glass) {
            c.d.shadow(0, 0, w, h, 9, Draw.alpha(0xFFFFB347, 0.24f * a * pulse));
            c.plate(0, 0, w, h, 0xFFB56A14, a);
            c.d.rrect(8, 10, 2.4f, h - 20, 1.2f, Draw.alpha(0xFFFFD27A, a * pulse));
            c.d.translate(5, 3);
            c.d.icon("coffee", 12, 3.5f, 10, Draw.alpha(0xFFFFD27A, a));
        } else {
            c.d.rrect(0, 0, w, h, 5, Draw.alpha(0xE0201610, a));
            c.d.frame(0, 0, w, h, 5, 1, Draw.alpha(0xFFFFB347, a * 0.55f));
            c.d.fill(6, 1, w - 12, 1, Draw.alpha(0xFFFFD9A0, a * 0.5f));
            c.d.fill(0, 6, 2, h - 12, Draw.alpha(0xFFFFB347, a * pulse));
        }
        c.text(title, glass ? 26 : 12, 5, Draw.alpha(0xFFFFD27A, a), true);
        c.text(text, 12, 17, Draw.alpha(0xFFFFFFFF, a), true);
        c.text(hint, 12, 28, Draw.alpha(glass ? 0xDCFFF0E0 : 0xFFC9B9A6, a), true);
        c.d.pop();
        c.size(w, h);
    }
}
