package pl.hammershop.client.screens;

import pl.hammershop.client.ui.Draw;
import pl.hammershop.client.ui.Font;
import pl.hammershop.client.ui.Theme;

/** Soft shaded edges of the screen: the warnings' red and amber, photo mode's dark frame, the AFK veil. */
public final class Vignette {
    private Vignette() {
    }

    /** Edges fading from the colour `rgb` to nothing towards the middle of a w × h screen; `strength` 0–1. */
    public static void draw(Draw d, float w, float h, int rgb, float strength) {
        float a = Math.max(0f, Math.min(1f, strength));
        if (a <= 0.004f) return;
        int solid = rgb | 0xFF000000, none = rgb & 0x00FFFFFF;
        float band = h * 0.30f;
        d.gradient(0, 0, w, band, Draw.alpha(solid, 0.50f * a), none);
        d.gradient(0, h - band, w, band, none, Draw.alpha(solid, 0.55f * a));
        // the sides and the corners: wide glows whose middles sit on and beyond the edges
        float r = h * 0.62f;
        d.glow(-r * 0.30f, h / 2f, r, Draw.alpha(solid, 0.60f * a));
        d.glow(w + r * 0.30f, h / 2f, r, Draw.alpha(solid, 0.60f * a));
        float c = h * 0.55f;
        d.glow(0, 0, c, Draw.alpha(solid, 0.50f * a));
        d.glow(w, 0, c, Draw.alpha(solid, 0.50f * a));
        d.glow(0, h, c, Draw.alpha(solid, 0.55f * a));
        d.glow(w, h, c, Draw.alpha(solid, 0.55f * a));
    }

    /** „Tryb AFK”: the dimmed screen with the hammer, "AFK – 12:34" and how to come back. `a` 0–1 fades it in. */
    public static void afk(Draw d, float w, float h, float a, String time, String title, String hint) {
        d.fill(0, 0, w, h, Draw.alpha(0xFF060403, 0.66f * a));
        draw(d, w, h, 0x000000, 0.9f * a);
        float cx = w / 2f, cy = h / 2f;
        float breathe = 0.85f + 0.15f * (float) Math.sin(System.currentTimeMillis() / 900.0);
        d.glow(cx, cy - 8, 96, Draw.alpha(Theme.accent(), 0.16f * a * breathe));
        d.glow(cx, cy - 30, 34, Draw.alpha(Theme.accentLight(), 0.22f * a * breathe));
        d.logo(cx - 15, cy - 46, 30, Draw.alpha(0xFFFFFFFF, a));
        d.textCentered(title + " – " + time, cx, cy - 6, 17, Draw.alpha(Theme.TEXT, a), Font.BOLD);
        d.textCentered(hint, cx, cy + 17, 7.5f, Draw.alpha(Theme.MUTED, a), Font.MEDIUM);
    }
}
