package pl.hammershop.client.screens;

import pl.hammershop.client.Hammer;
import pl.hammershop.client.api.Gfx;
import pl.hammershop.client.ui.Draw;
import pl.hammershop.client.ui.Font;
import pl.hammershop.client.ui.Glass;
import pl.hammershop.client.ui.Input;
import pl.hammershop.client.ui.Theme;
import pl.hammershop.client.ui.Ui;
import pl.hammershop.client.ui.UiState;

import java.util.Map;
import java.util.WeakHashMap;

/**
 * The game's own buttons, sliders, tick boxes, tabs and text fields in the Hammer look – on every screen of the game we have no
 * screen of our own for (making a world, its settings, packs, keys, statistics…) and on those of other mods that use the game's
 * widgets. Everything stays where the game put it and works as it did: only the picture is ours. All sizes in GUI pixels.
 */
public final class GameWidgets {
    /** How far under the mouse a widget is (0 … 1), eased; a widget that is gone is forgotten with it. */
    private static final Map<Object, float[]> HOT = new WeakHashMap<>();
    private static final UiState SCENE = new UiState();
    private static final Input NO_INPUT = new Input();

    private GameWidgets() {
    }

    private static float ease(Object widget, boolean hot) {
        long now = System.nanoTime();
        float[] st = HOT.computeIfAbsent(widget, k -> new float[] {0, 0});
        float at = (now / 1_000_000L) % 100_000_000L, dt = Math.min(0.1f, Math.max(0, at - st[1]) / 1000f);
        st[1] = at;
        float to = hot ? 1 : 0;
        st[0] = Hammer.animations() ? st[0] + (to - st[0]) * (1f - (float) Math.exp(-dt * 16f)) : to;
        return st[0];
    }

    private static float round(float h) {
        return Glass.on() ? Math.min(7, h * 0.36f) : Math.min(4, h / 2f);
    }

    public static void button(Gfx g, Object widget, float x, float y, float w, float h, boolean on, boolean hot, float alpha) {
        Draw d = new Draw(g);
        float a = ease(widget, hot && on), r = round(h);
        // a dark ground first: the game's words are white, and what is behind may be anything
        d.rrect(x, y, w, h, r, Draw.alpha(0xFF140E0A, (on ? 0.62f : 0.42f) * alpha));
        if (Glass.on()) {
            Glass.tile(d, x, y, w, h, r, a, 0, (on ? 1f : 0.55f) * alpha);
            if (a > 0.01f) d.frame(x, y, w, h, Glass.round(r), 0.75f, Draw.alpha(Theme.accentLight(), 0.85f * a * alpha));
        } else d.panel(x, y, w, h, r, Draw.alpha(Draw.mix(Theme.CARD, Theme.CARD_HOVER, a), alpha), Draw.alpha(Draw.mix(Theme.LINE, Theme.accent(), a), alpha));
        if (a > 0.01f) d.rrect(x + w * (0.5f - 0.28f * a), y + h - 1.5f, w * 0.56f * a, 1f, 0.5f, Draw.alpha(Theme.accentLight(), 0.9f * a * alpha));
    }

    /**
     * The words of a widget in our typeface, a little smaller when they need it. False when it has a letter we do not have or is
     * far too long – the game writes it then. rgb: the colour the game gave the words, -1 for the usual one.
     */
    public static boolean label(Gfx g, String text, float x, float y, float w, float h, boolean on, int rgb, float alpha) {
        Draw d = new Draw(g);
        float size = labelSize(d, text, w);
        if (size <= 0) return false;
        int color = rgb >= 0 ? 0xFF000000 | rgb : on ? Theme.TEXT : Theme.DIM;
        float tw = d.textWidth(text, size, Font.BOLD);
        d.textIn(text, x + (w - tw) / 2f, y, h, size, Draw.alpha(color, alpha * (on || rgb < 0 ? 1f : 0.6f)), Font.BOLD);
        return true;
    }

    /** The size the words fit with, 0 when the game has to write them. */
    private static float labelSize(Draw d, String text, float w) {
        if (!Font.BOLD.covers(text)) return 0;
        for (float size = 8.25f; size >= 6.4f; size -= 0.45f) if (d.textWidth(text, size, Font.BOLD) <= w - 8) return size;
        return 0;
    }

    public static boolean fits(Gfx g, String text, float w) {
        return labelSize(new Draw(g), text, w) > 0;
    }

    /** value 0 … 1; the words stand on it. */
    public static void slider(Gfx g, Object widget, float x, float y, float w, float h, float value, boolean on, boolean hot, float alpha) {
        Draw d = new Draw(g);
        float a = ease(widget, hot && on), r = round(h);
        value = Math.max(0, Math.min(1, value));
        d.rrect(x, y, w, h, r, Draw.alpha(0xFF140E0A, 0.62f * alpha));
        Glass.hollow(d, x, y, w, h, r, 0.75f * a);
        float knob = x + 4 + value * (w - 8);
        if (knob - x > r) d.hgradient(x + 1, y + 1, knob - x - 1, h - 2, Math.min(r - 1, h / 2f - 1), Draw.alpha(Theme.accentDark(), (on ? 0.62f : 0.25f) * alpha), Draw.alpha(Theme.accent(), (on ? 0.72f : 0.3f) * alpha));
        if (on) d.glow(knob, y + h / 2f, h * (0.6f + 0.2f * a), Draw.alpha(Theme.accentLight(), (0.3f + 0.25f * a) * alpha));
        d.rgradient(knob - 3, y - 0.5f, 6, h + 1, 3, Draw.alpha(on ? 0xFFFFF6E8 : 0xFF8C837A, alpha), Draw.alpha(on ? Theme.accentLight() : 0xFF6B635C, alpha));
    }

    /** A tick box and what is written beside it, in up to three lines; false = the game draws it (letters we do not have). */
    public static boolean tick(Gfx g, Object widget, String text, float x, float y, float w, float size, boolean ticked, boolean on, boolean hot, float alpha) {
        Draw d = new Draw(g);
        if (!Font.MEDIUM.covers(text)) return false;
        float a = ease(widget, hot && on);
        d.rrect(x, y, size, size, 5, Draw.alpha(0xFF140E0A, 0.7f * alpha));
        Glass.hollow(d, x, y, size, size, 5, 0.25f + 0.75f * a);
        if (!text.isEmpty()) {
            java.util.List<String> lines = d.wrap(text, Math.max(20, w - size - 5), 8, Font.MEDIUM, 3);
            float ly = y + (size - lines.size() * 9.5f) / 2f;
            for (String line : lines) {
                d.text(line, x + size + 5, ly, 8, Draw.alpha(on ? Theme.TEXT : Theme.DIM, alpha), Font.MEDIUM);
                ly += 9.5f;
            }
        }
        if (!ticked) return true;
        d.rgradient(x + 2, y + 2, size - 4, size - 4, 3.5f, Draw.alpha(Theme.accentLight(), alpha), Draw.alpha(Theme.accentDark(), alpha));
        d.check(x + size * 0.22f, y + size * 0.22f, size * 0.56f, Draw.alpha(Theme.INK, alpha));
        return true;
    }

    public static void field(Gfx g, Object widget, float x, float y, float w, float h, boolean on, boolean focused) {
        Draw d = new Draw(g);
        float a = ease(widget, focused);
        d.rrect(x, y, w, h, round(h), on ? 0xC8100A07 : 0x80100A07);
        Glass.hollow(d, x, y, w, h, round(h), a);
    }

    /** One of the tabs over a screen („Świat”, „Gra”, „Więcej”). */
    public static void tab(Gfx g, Object widget, float x, float y, float w, float h, boolean chosen, boolean hot, float alpha) {
        Draw d = new Draw(g);
        float a = ease(widget, hot || chosen), r = round(h);
        d.rrect(x + 1, y + 2, w - 2, h - 3, r, Draw.alpha(0xFF140E0A, 0.6f * alpha));
        Glass.tile(d, x + 1, y + 2, w - 2, h - 3, r, a, chosen ? 0.9f : 0, alpha);
        if (chosen) d.rrect(x + w * 0.28f, y + h - 2, w * 0.44f, 1.25f, 0.6f, Draw.alpha(Theme.accentLight(), alpha));
    }

    /** What stands behind the game's menus outside a world: the living Hammer scene in place of the game's panorama. */
    public static void backdrop(Gfx g, float mouseX, float mouseY) {
        Ui ui = new Ui(g, SCENE, NO_INPUT, mouseX, mouseY);
        try {
            Scene.draw(ui, Scene.Place.WORLDS);
            ui.d.fill(0, 0, ui.w, ui.h, 0x6A080503);
            ui.end();
        } catch (RuntimeException e) {
            ui.d.unwind();
            throw e;
        }
    }
}
