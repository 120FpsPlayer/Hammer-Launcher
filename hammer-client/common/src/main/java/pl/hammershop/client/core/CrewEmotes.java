package pl.hammershop.client.core;

import static pl.hammershop.client.core.Emotes.*;

/**
 * The poses of „Emotki dla ekipy” ({@link Emotes#CREW}): everybody faces the middle of the group and plays the same emote from the same
 * moment; `role` is the place in the crew (0 = who called it), `count` how many there are. Only the drawing steps in or aside.
 */
final class CrewEmotes {
    /** „Ręce na środek”: the hands go down together on these, and up into the air on that. */
    static final float[] PUMPS = {1.4f, 1.8f, 2.2f};
    static final float THROW = 2.74f;
    /** „Fala”: the first one is up at this moment, the wave needs so long to come round, so many times. */
    static final float WAVE_FROM = 0.8f, WAVE_ROUND = 1.35f;
    static final int WAVE_ROUNDS = 3;
    /** „Taniec ekipy”: sixteen beats, quicker and quicker, and then the shout. */
    static final float DANCE_FROM = 0.9f, DANCE_TO = 6.45f, DANCE_END = 6.72f;
    static final int DANCE_BEATS = 16;

    private CrewEmotes() {
    }

    /** The beat of the dance at this moment, 0 … {@link #DANCE_BEATS}. */
    static float beat(float t) {
        float s = clamp((t - DANCE_FROM) / (DANCE_TO - DANCE_FROM));
        return DANCE_BEATS * (0.6f * s + 0.4f * s * s);
    }

    /** When somebody of the crew is up in the wave's round `round` (seconds). */
    static float up(int role, int count, int round) {
        return WAVE_FROM + WAVE_ROUND * (round + role / (float) Math.max(1, count));
    }

    static void pose(String id, float t, float len, int role, int count, float[] pose) {
        blank(pose);
        float squat = 0;
        switch (id) {
            case "teamhands" -> {
                // two steps in, one hand after another onto the pile, down together three times – and all of them up into the air
                float walk = stride(t, 0.08f, 0.78f) - stride(t, 3.6f, 4.25f);
                float down = 0, load = bump(t, THROW - 0.42f, THROW - 0.2f, THROW - 0.02f);
                for (float at : PUMPS) down += bump(t, at - 0.2f, at, at + 0.2f);
                float reach = snap(t, 0.5f + role * 0.09f, 0.95f + role * 0.09f) * (1 - ramp(t, THROW - 0.18f, THROW - 0.04f));
                float up = snap(t, THROW - 0.16f, THROW + 0.1f) * (1 - ramp(t, 3.4f, 3.95f));
                float shake = sin((t - THROW) * TAU * 3.2f) * bump(t, THROW + 0.1f, THROW + 0.3f, 3.5f);
                pose[STEP] = ramp(t, 0.08f, 0.82f) - ramp(t, 3.6f, 4.3f);
                arm(pose, RIGHT_ARM, -1.24f * reach + (0.34f * down + 0.3f * load) * reach - (2.85f + 0.12f * shake) * up - 0.3f * walk * (1 - reach) * (1 - up), -0.3f * reach, 0.07f + 0.22f * up + 0.1f * shake);
                arm(pose, LEFT_ARM, 0.28f * reach - (2.7f - 0.12f * shake) * up + 0.3f * walk * (1 - up), 0, -0.07f - 0.1f * reach - 0.24f * up + 0.1f * shake);
                pose[HEAD] = 0.24f * reach + 0.16f * down - 0.42f * up;
                pose[HEAD + 1] = 0;
                pose[HEAD + 2] = 0.06f * shake;
                pose[BODY + 1] = -0.3f * reach;
                pose[BEND] = 0.13f * reach + 0.12f * down + 0.16f * load - 0.08f * up;
                pose[RIGHT_LEG] = -0.42f * walk;
                pose[LEFT_LEG] = 0.42f * walk;
                pose[HOP] = 0.35f * Math.abs(walk) + 5.2f * arc(t, THROW - 0.06f, THROW + 0.46f) + 2.4f * arc(t, THROW + 0.5f, THROW + 0.8f);
                squat = 0.6f * down + 1.3f * load + 0.6f * bump(t, THROW + 0.44f, THROW + 0.5f, THROW + 0.62f);
            }
            case "teamwave" -> {
                // the wave of a stadium: it comes round the circle, everybody goes down before it and up with it
                float low = 0, high = 0, jump = 0, land = 0;
                for (int r = 0; r < WAVE_ROUNDS; r++) {
                    float at = up(role, count, r);
                    low += bump(t, at - 0.52f, at - 0.24f, at - 0.04f);
                    high += ramp(t, at - 0.27f, at + 0.05f) * (1 - ramp(t, at + 0.24f, at + 0.66f));
                    jump += arc(t, at - 0.06f, at + 0.36f);
                    land += bump(t, at + 0.32f, at + 0.4f, at + 0.58f);
                }
                float e = Math.min(ramp(t, 0, 0.3f), ramp(len - t, 0, 0.35f));
                float rock = sin(t * TAU * 0.74f) * (1 - Math.min(1, low + high)) * e; // waiting for it
                arm(pose, RIGHT_ARM, 0.5f * low - 2.9f * high - 0.5f * e * (1 - high) * (1 - low), 0, 0.07f + 0.2f * high + 0.12f * low);
                arm(pose, LEFT_ARM, 0.5f * low - 2.9f * high - 0.5f * e * (1 - high) * (1 - low), 0, -0.07f - 0.2f * high - 0.12f * low);
                pose[HEAD] = 0.2f * low - 0.4f * high;
                // the eyes go with it round the circle: to the one it is at now
                float place = (t - WAVE_FROM) / WAVE_ROUND * count - role;
                pose[HEAD + 1] = 0.45f * sin(place / count * TAU) * (1 - high) * e;
                pose[HEAD + 2] = 0.04f * rock;
                pose[BODY + 1] = 0.05f * rock;
                pose[BEND] = 0.34f * low - 0.07f * high;
                pose[SWAY] = 0.8f * rock;
                pose[HOP] = 4.4f * jump;
                squat = 1.5f * low + 0.7f * land;
            }
            case "teamdance" -> {
                // arms on each other's shoulders: two steps one way, two kicks, two steps back, two kicks – quicker and quicker, then up
                float hold = ramp(t, 0.35f, 0.85f) * (1 - ramp(t, DANCE_TO, DANCE_TO + 0.16f));
                float b = beat(t), on = b > 0 && b < DANCE_BEATS ? 1 : 0;
                float eight = b % 8, four = b % 4;
                boolean back = eight >= 4;
                float along = four < 2 ? smooth(four / 2) : 1; // where between the two places
                float side = (back ? 1 - along : along) - 0.5f; // -0.5 … 0.5
                float step = four < 2 ? sin(four * Math.PI) * on : 0; // the feet cross, and cross back
                float right = four >= 2 && four < 3 ? sin((four - 2) * Math.PI) * on : 0, left = four >= 3 ? sin((four - 3) * Math.PI) * on : 0;
                float bounce = Math.abs(sin(b * Math.PI)) * on;
                float shout = ramp(t, DANCE_END - 0.26f, DANCE_END + 0.06f) * (1 - ramp(t, 7.05f, 7.45f));
                float load = bump(t, DANCE_TO, DANCE_END - 0.16f, DANCE_END);
                float settle = ramp(t, DANCE_FROM - 0.3f, DANCE_FROM) * (1 - ramp(t, DANCE_TO, DANCE_END));
                float walk = stride(t, 0.05f, 0.7f) - stride(t, 6.95f, 7.5f);
                pose[STEP] = ramp(t, 0.05f, 0.75f) - ramp(t, 6.95f, 7.55f);
                arm(pose, RIGHT_ARM, -0.16f * hold - 2.85f * shout - 0.2f * walk, 0, 0.07f + 1.4f * hold + 0.2f * shout);
                arm(pose, LEFT_ARM, -0.16f * hold - 2.85f * shout + 0.2f * walk, 0, -0.07f - 1.4f * hold - 0.2f * shout);
                pose[HEAD] = 0.1f * bounce - 0.05f * hold - 0.35f * shout - 0.1f * (right + left);
                pose[HEAD + 1] = 0.3f * (back ? -1 : 1) * (four < 2 ? 1 : 0.3f) * settle;
                pose[HEAD + 2] = 0.05f * side * settle;
                pose[BEND] = 0.04f * bounce - 0.11f * (right + left) + 0.16f * load;
                pose[LEAN] = 0.05f * step * (back ? -1 : 1);
                pose[GLIDE_X] = 9f * side * settle;
                pose[RIGHT_LEG] = -1.05f * right - 0.4f * step * (back ? 1 : -1) - 0.42f * walk;
                pose[LEFT_LEG] = -1.05f * left + 0.4f * step * (back ? 1 : -1) + 0.42f * walk;
                pose[RIGHT_LEG + 2] = 0.16f * step * (back ? -1 : 1);
                pose[LEFT_LEG + 2] = 0.16f * step * (back ? -1 : 1);
                pose[HOP] = 0.9f * bounce + 0.3f * Math.abs(walk) + 5f * arc(t, DANCE_END - 0.06f, DANCE_END + 0.44f);
                squat = 0.35f * (1 - bounce) * on + 1.3f * load + 0.7f * bump(t, DANCE_END + 0.42f, DANCE_END + 0.5f, DANCE_END + 0.64f);
            }
            default -> pose[WEIGHT] = 0;
        }
        squat(pose, squat);
    }
}
