package pl.hammershop.client.module;

import pl.hammershop.client.api.Game;
import pl.hammershop.client.api.Platform;
import pl.hammershop.client.ui.Draw;
import pl.hammershop.client.ui.Font;
import pl.hammershop.client.ui.Glass;

/** What a HUD module draws on: its own little coordinate space starting at (0, 0), in GUI pixels × the module's scale. */
public final class HudCanvas {
    public static final int LINE = 10;

    public final Draw d;
    public final Game game;
    public final Platform platform;
    /** In the HUD editor: show sample content even when there is nothing to show. */
    public final boolean editor;
    /** Smooth Hammer font instead of Minecraft's pixel font. */
    public final boolean smooth;
    float w;
    float h;

    public HudCanvas(Draw d, Game game, Platform platform, boolean editor, boolean smooth) {
        this.d = d;
        this.game = game;
        this.platform = platform;
        this.editor = editor;
        this.smooth = smooth;
    }

    /** The module reports how big it drew itself (0 × 0 = nothing to show). */
    public void size(float w, float h) {
        this.w = w;
        this.h = h;
    }

    public float textWidth(String text) {
        return ours(text) ? d.textWidth(text, 8f, Font.MEDIUM) : d.g.mcTextWidth(text);
    }

    /** Written in our own letters: the player wants them and they have every character („☕” or a Cyrillic name has the game's). */
    private boolean ours(String text) {
        return smooth && Font.MEDIUM.covers(text);
    }

    /** Text with its 8-pixel-tall glyph box starting at (x, y); returns the x after it. */
    public float text(String text, float x, float y, int argb, boolean shadow) {
        if (ours(text)) {
            if (shadow) shade(text, x, y - 1f, 8f, argb, Font.MEDIUM);
            return d.text(text, x, y - 1f, 8f, argb, Font.MEDIUM);
        }
        d.g.mcText(text, Math.round(x), Math.round(y), argb, shadow);
        return x + d.g.mcTextWidth(text);
    }

    /** The heavier letters of the drawing (names, big numbers) – with the pixel font just the usual text. */
    public float bold(String text, float x, float y, float size, int argb, boolean shadow) {
        if (ours(text)) {
            if (shadow) shade(text, x, y - size * 0.125f, size, argb, Font.BOLD);
            return d.text(text, x, y - size * 0.125f, size, argb, Font.BOLD);
        }
        return text(text, x, y, argb, shadow);
    }

    public float boldWidth(String text, float size) {
        return ours(text) ? d.textWidth(text, size, Font.BOLD) : d.g.mcTextWidth(text);
    }

    /** The soft dark behind smooth letters, so white reads on snow too. */
    private void shade(String text, float x, float y, float size, int argb, Font font) {
        float a = ((argb >>> 24) & 0xFF) / 255f;
        if (Glass.on()) {
            float o = Math.max(d.pixel(), size * 0.045f);
            d.text(text, x, y + o * 1.6f, size, Draw.alpha(0xFF12060E, a * 0.34f), font);
            d.text(text, x + o * 0.5f, y + o * 0.7f, size, Draw.alpha(0xFF12060E, a * 0.42f), font);
        } else d.text(text, x + 0.6f, y + 0.6f, size, Draw.alpha(0xFF000000, a * 0.7f), font);
    }

    /** The plates are glass: a little more room round the words, and quiet words are pale instead of the accent. */
    public boolean glass() {
        return Glass.on() && !"outline".equals(pl.hammershop.client.Hammer.config().hudStyleInUse());
    }

    /** The module's background plate. */
    public void plate(float w, float h, int argb) {
        plate(w, h, argb, 1f);
    }

    /** … that fades with `fade` (0–1). */
    public void plate(float w, float h, int argb, float fade) {
        plate(0, 0, w, h, argb, fade);
    }

    /** The roundness of a plate this large: a line of text gets nearly half its height, a card stops growing. */
    public static float corner(float w, float h) {
        return Math.min(8.5f, Math.min(w, h) * 0.40f);
    }

    public void plate(float x, float y, float w, float h, int argb, float fade) {
        if (fade <= 0.004f) return;
        float alpha = ((argb >>> 24) & 0xFF) / 255f;
        String style = pl.hammershop.client.Hammer.config().hudStyleInUse();
        switch (style) {
            case "neon" -> {
                int accent = pl.hammershop.client.ui.Theme.accent();
                float r = Glass.on() ? Glass.round(corner(w, h)) : 2.5f;
                d.shadow(x, y, w, h, 5, Draw.alpha(accent, 0.42f * fade));
                d.rrect(x, y, w, h, r, Draw.alpha(0xFF050403, Math.max(0.55f, alpha) * fade));
                d.frame(x, y, w, h, r, 1, Draw.alpha(accent, 0.95f * fade));
            }
            case "outline" -> d.frame(x, y, w, h, Glass.on() ? Glass.round(corner(w, h)) : 1.5f, 1, Draw.alpha(0xFFFFFFFF, 0.61f * fade));
            default -> {
                if (Glass.on()) {
                    // the module's own background colour: black (every module's default) is clear glass, another one colours it
                    int rgb = argb & 0xFFFFFF;
                    if ("glass".equals(style)) d.shadow(x, y, w, h, 7, Draw.alpha(pl.hammershop.client.ui.Theme.accent(), 0.34f * fade));
                    Glass.plate(d, x, y, w, h, corner(w, h), fade, rgb == 0 ? -1 : rgb);
                    if ("glass".equals(style)) d.frame(x, y, w, h, Glass.round(corner(w, h)), Math.max(d.pixel(), 0.5f), Draw.alpha(pl.hammershop.client.ui.Theme.accentLight(), 0.75f * fade));
                } else if ("glass".equals(style)) {
                    d.rrect(x, y, w, h, 3.5f, Draw.alpha(argb, alpha * 0.8f * fade));
                    d.rrect(x, y, w, h, 3.5f, Draw.alpha(0xFFFFFFFF, 0.086f * fade));
                    d.fill(x + 2, y + 1, w - 4, 1, Draw.alpha(0xFFFFFFFF, 0.22f * fade));
                    d.frame(x, y, w, h, 3.5f, 1, Draw.alpha(0xFFFFFFFF, 0.15f * fade));
                } else d.rrect(x, y, w, h, 2.5f, Draw.alpha(argb, fade));
            }
        }
    }

    /**
     * A short warning – an icon and a line – as a small plate in the warning's own colour; reports its size. `tint` is that
     * colour (0xRRGGBB), `solid` the ground of the classic look, `pulse` 0–1 how strongly it glows right now.
     */
    public void banner(String text, String icon, int iconColor, int textColor, int tint, int solid, float pulse) {
        if (!Glass.on()) {
            float w = textWidth(text) + 22;
            d.rrect(0, 0, w, 14, 3, solid);
            d.icon(icon, 4, 2.5f, 9, Draw.alpha(iconColor, pulse));
            text(text, 17, 3, Draw.alpha(textColor, pulse), true);
            size(w, 14);
            return;
        }
        float w = textWidth(text) + 30, h = 18;
        d.shadow(0, 0, w, h, 7, Draw.alpha(0xFF000000 | tint, 0.30f * pulse));
        plate(0, 0, w, h, 0xFF000000 | tint, 1f);
        d.glow(12.5f, h / 2f, 11, Draw.alpha(iconColor, 0.34f * pulse));
        d.icon(icon, 7.5f, 4f, 10, Draw.alpha(iconColor, 0.55f + 0.45f * pulse));
        text(text, 22, 5, textColor, true);
        size(w, h);
    }

    /** A key, a slot: a small plate that fills with a colour while `on` 0–1 – with its glow. */
    public void key(float x, float y, float w, float h, int ground, int lit, float on) {
        if (!Glass.on()) {
            d.rrect(x, y, w, h, 2.5f, Draw.mix(ground, lit, on));
            return;
        }
        if (on > 0.01f) {
            d.g.layer(pl.hammershop.client.ui.Sketch.SHADOW); // (it lies under the plate, like a shadow)
            d.shadow(x, y, w, h, 5, Draw.alpha(lit | 0xFF000000, 0.40f * on));
            d.g.layer(pl.hammershop.client.ui.Sketch.CONTENT);
        }
        plate(x, y, w, h, ground, 1f);
        if (on > 0.01f) {
            float r = Glass.round(corner(w, h));
            d.rrect(x, y, w, h, r, Draw.alpha(lit, on));
            d.frame(x, y, w, h, r, Math.max(d.pixel(), 0.5f), Draw.alpha(0xFFFFFFFF, 0.6f * on));
        }
    }
}
