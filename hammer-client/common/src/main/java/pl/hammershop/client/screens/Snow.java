package pl.hammershop.client.screens;

import pl.hammershop.client.ui.Draw;

import java.util.SplittableRandom;

/**
 * Gently falling snow: a fixed set of flakes – the same picture at every start, made from a seed – each moved by the
 * time that passed, not by frames, so it falls just as fast at 30 and at 300 FPS. Positions are shares of the screen
 * (0–1), so a resized window keeps its snow. Nothing is allocated once it is made.
 */
public final class Snow {
    /** The longest step taken at once: after a pause (a hidden window, a slow frame) the flakes carry on, never jump. */
    static final float MAX_STEP = 0.25f;
    private static final int COLOUR = 0xFFF4F8FF;

    private final float[] x;      // share of the width, before the sway
    private final float[] y;      // share of the height (0 = just above the screen, 1 = just below it)
    private final float[] speed;  // heights per second
    private final float[] radius; // UI units
    private final float[] sway;   // share of the width
    private final float[] wave;   // how fast it sways (radians per second)
    private final float[] phase;
    private final float[] alpha;
    private float time;

    public Snow(int count, long seed) {
        x = new float[count];
        y = new float[count];
        speed = new float[count];
        radius = new float[count];
        sway = new float[count];
        wave = new float[count];
        phase = new float[count];
        alpha = new float[count];
        SplittableRandom r = new SplittableRandom(seed);
        for (int i = 0; i < count; i++) {
            float near = (float) r.nextDouble(); // 0 = far away (small, faint, slow), 1 = close by
            x[i] = (float) r.nextDouble();
            y[i] = (float) r.nextDouble();
            radius[i] = 0.7f + 1.6f * near * near;
            speed[i] = 0.035f + 0.065f * near + 0.012f * (float) r.nextDouble();
            sway[i] = 0.003f + 0.009f * (float) r.nextDouble();
            wave[i] = 0.45f + 0.6f * (float) r.nextDouble();
            phase[i] = (float) (r.nextDouble() * Math.PI * 2);
            alpha[i] = 0.32f + 0.55f * near;
        }
    }

    public int count() {
        return x.length;
    }

    /** Moves every flake by `dt` seconds of falling. */
    public void step(float dt) {
        if (!(dt > 0)) return; // nothing passed (or not a number)
        dt = Math.min(dt, MAX_STEP);
        time += dt;
        for (int i = 0; i < y.length; i++) {
            y[i] += speed[i] * dt;
            if (y[i] >= 1f) y[i] -= (float) Math.floor(y[i]); // out at the bottom, in again at the top
        }
    }

    /** Where flake i is across the screen now, with its sway: 0–1 of the width. */
    public float x(int i) {
        float v = x[i] + sway[i] * (float) Math.sin(phase[i] + time * wave[i]);
        return v - (float) Math.floor(v);
    }

    /** Where flake i is down the screen now: 0–1 of the height. */
    public float y(int i) {
        return y[i];
    }

    /** Draws the flakes over a w × h area (a flake leaves it completely before it comes back on the other side). */
    public void draw(Draw d, float w, float h, float strength) {
        if (strength <= 0.01f) return;
        for (int i = 0; i < x.length; i++) {
            float r = radius[i];
            float px = x(i) * (w + 4 * r) - 2 * r;
            float py = y[i] * (h + 4 * r) - 2 * r;
            if (r > 1.7f) d.glow(px, py, r * 3.2f, Draw.alpha(COLOUR, 0.12f * strength));
            d.circle(px, py, r, Draw.alpha(COLOUR, alpha[i] * strength));
        }
    }
}
