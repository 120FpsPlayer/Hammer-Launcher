package pl.hammershop.client.screens;

import pl.hammershop.client.ui.Draw;

import java.util.SplittableRandom;

/**
 * „Krople na ekranie”: raindrops land on the screen while it rains on you, sit there a moment, some run down leaving a
 * thin wet trail, and fade; snowflakes stick and melt. Moved by the time that passed (the same at 30 and 300 FPS),
 * positions as shares of the screen. A fixed pool: nothing is allocated once it is made.
 */
public final class RainDrops {
    private static final int MAX = 140;
    private static final float MAX_STEP = 0.1f;
    private final float[] x = new float[MAX], y = new float[MAX], r = new float[MAX], age = new float[MAX], life = new float[MAX];
    /** When it starts to run down (seconds of its life, or past its life: it never does) and how fast it runs then. */
    private final float[] slideAt = new float[MAX], speed = new float[MAX], trail = new float[MAX];
    private final boolean[] flake = new boolean[MAX], used = new boolean[MAX];
    private final SplittableRandom random = new SplittableRandom(20251212L);
    private float owed;
    private long last;
    private int alive;

    /**
     * One frame. rain / snow: how hard it rains or snows on you (0 … 1); look: 0.25 looking down … 2 looking up;
     * amount: the module's slider. w, h: the screen in UI units.
     */
    public void render(Draw d, float w, float h, float rain, float snow, float look, float amount) {
        long now = System.nanoTime();
        float dt = last == 0 ? 0 : Math.min(MAX_STEP, (now - last) / 1e9f);
        last = now;
        if (alive == 0 && rain <= 0 && snow <= 0) {
            owed = 0;
            return;
        }
        // new drops: up to ~22 a second in a downpour looking up
        float wantRain = rain * amount * look * 14f, wantSnow = snow * amount * look * 7f;
        owed += (wantRain + wantSnow) * dt;
        while (owed >= 1f) {
            owed -= 1f;
            boolean isFlake = random.nextDouble() * (wantRain + wantSnow) < wantSnow;
            spawn(isFlake);
        }
        float unit = Math.min(w, h) / 240f; // a drop's size follows the screen, not the GUI scale
        alive = 0;
        for (int i = 0; i < MAX; i++) {
            if (!used[i]) continue;
            age[i] += dt;
            if (age[i] >= life[i]) {
                used[i] = false;
                continue;
            }
            alive++;
            if (!flake[i] && age[i] > slideAt[i]) {
                float run = (age[i] - slideAt[i]);
                float dy = speed[i] * (0.4f + run * 1.6f) * dt;
                y[i] += dy;
                trail[i] = Math.min(0.18f, trail[i] + dy);
                if (y[i] > 1.08f) used[i] = false;
            }
            draw(d, i, w, h, unit);
        }
    }

    private void spawn(boolean isFlake) {
        for (int i = 0; i < MAX; i++) {
            if (used[i]) continue;
            used[i] = true;
            flake[i] = isFlake;
            x[i] = (float) random.nextDouble();
            y[i] = (float) (random.nextDouble() * 0.95);
            r[i] = (float) (isFlake ? 0.8 + random.nextDouble() * 1.4 : 1.2 + Math.pow(random.nextDouble(), 2) * 3.2);
            age[i] = 0;
            life[i] = (float) (isFlake ? 1.6 + random.nextDouble() * 2.2 : 1.4 + random.nextDouble() * 2.6);
            // the bigger drops are the ones that run down
            boolean slides = !isFlake && r[i] > 2.0f && random.nextDouble() < 0.55;
            slideAt[i] = slides ? (float) (0.25 + random.nextDouble() * 0.9) : 99f;
            speed[i] = (float) (0.1 + random.nextDouble() * 0.22);
            trail[i] = 0;
            return;
        }
    }

    private void draw(Draw d, int i, float w, float h, float unit) {
        float t = age[i] / life[i];
        // pops in fast, fades over the last third
        float a = Math.min(1f, age[i] / 0.08f) * Math.min(1f, (1f - t) / 0.35f);
        float cx = x[i] * w, cy = y[i] * h;
        if (flake[i]) {
            // a snowflake melting: it shrinks and turns into a little wet spot
            float rr = r[i] * unit * (1f - 0.55f * t);
            d.glow(cx, cy, rr * 2.6f, Draw.alpha(0xFFFFFFFF, 0.22f * a));
            d.circle(cx, cy, rr, Draw.alpha(0xFFF6FAFF, 0.85f * a * (1f - t * 0.6f)));
            d.circle(cx, cy, rr * 1.5f, Draw.alpha(0xFFD8E6F2, 0.16f * a * t));
            return;
        }
        float rr = r[i] * unit;
        if (trail[i] > 0) {
            // the wet line a running drop leaves behind
            float len = trail[i] * h, tw = Math.max(0.6f, rr * 0.45f);
            d.gradient(cx - tw / 2, cy - len, tw, len, Draw.alpha(0xFFC8D6E2, 0f), Draw.alpha(0xFFC8D6E2, 0.22f * a));
        }
        // the drop: a dark rim (the lens turns the light around it), a pale body, a bright spot where the light hits
        d.circle(cx, cy + rr * 0.12f, rr * 1.08f, Draw.alpha(0xFF0E141C, 0.28f * a));
        d.circle(cx, cy, rr, Draw.alpha(0xFFB9CAD8, 0.30f * a));
        d.circle(cx, cy + rr * 0.25f, rr * 0.7f, Draw.alpha(0xFFE6F0F8, 0.22f * a));
        d.circle(cx - rr * 0.35f, cy - rr * 0.38f, rr * 0.28f, Draw.alpha(0xFFFFFFFF, 0.85f * a));
    }

    /** Drops still on the screen (for the tests). */
    public int alive() {
        return alive;
    }

    /** Wipes the screen (leaving a world, diving into water). */
    public void clear() {
        for (int i = 0; i < MAX; i++) used[i] = false;
        alive = 0;
        owed = 0;
    }
}
