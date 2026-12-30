package pl.hammershop.client.core;

import java.util.Arrays;
import java.util.List;

/**
 * How the pets do their tricks ({@link PetTricks}) and dance along with their player: every one of them in its own way –
 * a cat chases its tail, a turtle spins on its shell, a penguin on its belly, a bee flies a loop, an owl turns its head
 * right round, a bat dances hanging upside down. Everything is a function of the trick, how far into it the pet is and
 * the beat – no randomness, no memory – so every Hammer Client draws the same moment the same way.
 *
 * <p>{@link #fill} works out one moment as a few numbers (where the whole pet leans, hops and turns, what its head, tail,
 * legs, wings and ears add to their usual animation); {@link #whole} and {@link #part} put them on the pet's matrices
 * ({@link Cosmetics#petMatrix}). Every trick starts and ends in the pet's usual pose. Nothing here allocates.
 */
public final class PetMoves {
    /** The ones without bones that stretch and flatten, and the heavy ones that turn slowly. */
    private static final List<String> SOFT = List.of("ghost", "jellyfish", "octopus"), HEAVY = List.of("capybara", "panda", "golem");
    public static final int NONE = 0;
    /** „Siad”: until its player calls it off. */
    public static final int SIT = 1;
    /** „Obrót”. */
    public static final int SPIN = 2;
    /** „Salto”. */
    public static final int FLIP = 3;
    /** „Taniec”. */
    public static final int DANCE = 4;
    /** „Buziak”. */
    public static final int LOVE = 5;
    /** Dancing along with its player's own emote. */
    public static final int ALONG = 6;

    /** Seconds a pet has for getting to its place before the show begins (a trick's clock starts with the word). */
    public static final float GO = 0.7f;

    // ── the numbers of a moment (Pets.View.move) ──
    /** The whole pet: blocks to its left (as its own x grows), up and ahead of where it stands. */
    static final int SIDE = 0;
    static final int UP = 1;
    static final int AHEAD = 2;
    /** Round its middle (radians): nose down, turned round, tipped over. */
    static final int PITCH = 3;
    static final int YAW = 4;
    static final int ROLL = 5;
    /** Squash and stretch round its feet (1 = as it is). */
    static final int WIDE = 6;
    static final int TALL = 7;
    /** Up on its hind legs (radians, round the hind feet). */
    static final int REAR = 8;
    /** The head: nodding (down), turned, tilted. */
    static final int NOD = 9;
    static final int LOOK = 10;
    static final int TILT = 11;
    /** The tail: to the side, up. */
    static final int WAG = 12;
    static final int LIFT = 13;
    /** The legs, swung back (positive) or forward. */
    static final int LEG_FL = 14;
    static final int LEG_FR = 15;
    static final int LEG_BL = 16;
    static final int LEG_BR = 17;
    /** Both wings (or flippers) up; the left one up and the right one down. */
    static final int FLAP = 18;
    static final int WAVE = 19;
    static final int EARS = 20;
    /** Over 0.5: the eyes are closed (a happy pet). */
    static final int SHUT = 21;
    static final int SIZE = 22;

    private static final float PI = (float) Math.PI;
    private static final float TAU = PI * 2;

    private PetMoves() {
    }

    /** What the drawing needs to know about a pet's build, worked out once. */
    static final class Build {
        /** The height of its middle, of its feet (y grows downwards), and how far back its hind feet are. */
        final float mid;
        final float foot;
        final float hind;
        final boolean head;

        Build(Cosmetics.Item item) {
            boolean h = false;
            float back = 0;
            for (Cosmetics.Part p : item.parts) {
                if (p.anim == Cosmetics.Anim.HEAD) h = true;
                if (p.anim == Cosmetics.Anim.LEG_BL) back = p.pz;
            }
            head = h;
            hind = back;
            foot = item.walks ? 0 : item.bottom;
            mid = item.walks ? item.top * 0.46f : 0;
        }
    }

    // ───────────── curves ─────────────

    private static float sin(double v) {
        return (float) Math.sin(v);
    }

    private static float cos(double v) {
        return (float) Math.cos(v);
    }

    private static float clamp(float t) {
        return t < 0 ? 0 : Math.min(1, t);
    }

    /** 0 before a, 1 after b, smooth between. */
    private static float ramp(float t, float a, float b) {
        float u = clamp((t - a) / (b - a));
        return u * u * (3 - 2 * u);
    }

    /** Like {@link #ramp}, quick at once and slowing down into its place. */
    private static float out(float t, float a, float b) {
        float u = 1 - clamp((t - a) / (b - a));
        return 1 - u * u * u;
    }

    /** 0 at a, 1 at `top`, 0 again at b. */
    private static float bump(float t, float a, float top, float b) {
        return t < top ? ramp(t, a, top) : 1 - ramp(t, top, b);
    }

    /** A jump's height from a to b: a parabola, 1 at the top. */
    private static float arc(float t, float a, float b) {
        float u = (t - a) / (b - a);
        return u <= 0 || u >= 1 ? 0 : 4 * u * (1 - u);
    }

    /** A wobble that starts at a and dies away over `last` seconds. */
    private static float wobble(float t, float a, float last, float rate) {
        float u = (t - a) / last;
        return u <= 0 || u >= 1 ? 0 : (1 - u) * (1 - u) * sin((t - a) * TAU * rate);
    }

    /** From side to side (-1 … 1, there and back in two beats), staying a little at each end. */
    private static float sway(float beat) {
        float s = sin(beat * PI);
        return s * (1.5f - 0.5f * s * s);
    }

    /** One hop a beat (0 … 1), landing on the beat. */
    private static float hop(float beat) {
        return (float) Math.pow(Math.abs(sin(beat * PI)), 0.8);
    }

    /** The kick of the beat: 1 on it, gone before the next one. */
    private static float kick(float beat) {
        float f = beat - (float) Math.floor(beat);
        return f < 0.1f ? ramp(f, 0, 0.1f) : (float) Math.exp(-5 * (f - 0.1f));
    }

    /** A machine's time: each beat a quick move, then it holds still. */
    private static float stepped(float beat) {
        float whole = (float) Math.floor(beat);
        return whole + ramp(beat - whole, 0, 0.35f);
    }

    // ───────────── one moment ─────────────

    /**
     * Works out the moment `t` (seconds since the word was given) of what a pet does into `f` ({@link #SIZE} numbers).
     * `beat`: the dance's beats so far; `with`: the emote it dances along with (null: its own dance).
     */
    static void fill(Cosmetics.Item item, Build build, int act, float t, float beat, String with, float[] f) {
        Arrays.fill(f, 0);
        f[WIDE] = f[TALL] = 1;
        float u = t - GO;
        switch (act) {
            case SIT -> sit(item, t, f);
            case SPIN -> {
                if (u > 0) spin(item, u, f);
            }
            case FLIP -> {
                if (u > 0) flip(item, u, f);
            }
            case DANCE -> {
                float len = PetTricks.length("dance") / 1000f - GO;
                if (u > 0) dance(item, beat, null, Math.min(ramp(u, 0, 0.25f), 1 - ramp(u, len - 0.35f, len - 0.02f)), f);
            }
            case ALONG -> {
                float len = Emotes.length(with) / 1000f;
                dance(item, beat, with, Math.min(ramp(t, 0.05f, 0.4f), 1 - ramp(t, len - 0.35f, len)), f);
            }
            case LOVE -> {
                if (u > 0) love(item, u, f);
            }
            default -> {
            }
        }
        if (!build.head) {
            // one that is all head (a ghost, a bee, the little hammer) nods and looks round with its whole self
            f[PITCH] += f[NOD] * 0.7f;
            f[YAW] += f[LOOK] * 0.8f;
            f[ROLL] += f[TILT] * 0.8f;
        }
    }

    private static void squash(float[] f, float tall) {
        f[TALL] *= tall;
        f[WIDE] /= (float) Math.sqrt(Math.max(0.3f, tall));
    }

    private static void legs(float[] f, float front, float back) {
        f[LEG_FL] += front;
        f[LEG_FR] += front;
        f[LEG_BL] += back;
        f[LEG_BR] += back;
    }

    /** The diagonal legs together, like a trot. */
    private static void trot(float[] f, float s) {
        f[LEG_FL] += s;
        f[LEG_BR] += s;
        f[LEG_FR] -= s;
        f[LEG_BL] -= s;
    }

    /** Shut eyes, a tail that goes: a pet that is pleased with itself. */
    private static void proud(float[] f, float t, float how) {
        if (how > 0.4f) f[SHUT] = 1;
        f[WAG] += 0.5f * how * sin(t * TAU * 3.2);
        f[NOD] -= 0.28f * how;
        f[EARS] += 0.25f * how;
    }

    // ───────────── „Siad” ─────────────

    private static void sit(Cosmetics.Item item, float t, float[] f) {
        float e = ramp(t, 0.1f, 0.6f);
        float breath = sin(t * TAU / 2.6);
        // settling down: a little too deep first
        float settle = wobble(t, 0.35f, 0.9f, 1.8f);
        f[WAG] = 0.22f * sin(t * TAU / 1.7) * e;
        switch (item.id) {
            case "slime" -> squash(f, 1 - e * (0.3f + 0.02f * breath) + 0.12f * settle);
            case "snowman" -> squash(f, 1 - e * 0.16f + 0.08f * settle + 0.008f * breath);
            case "frog" -> squash(f, 1 - e * 0.17f + 0.1f * settle + 0.02f * breath);
            case "bunny" -> {
                // up on its haunches, the paws in front
                squash(f, 1 + e * 0.07f + 0.08f * settle + 0.012f * breath);
                f[PITCH] = -0.16f * e;
                f[EARS] = 0.12f * sin(t * TAU / 2.1) * e;
            }
            case "penguin" -> {
                // down on its bottom, the feet out in front
                f[UP] = -0.045f * e;
                f[PITCH] = -0.12f * e;
                legs(f, -1.25f * e, 0);
                f[FLAP] = 0.28f * e + 0.25f * Math.abs(settle);
                f[TILT] = 0.1f * sin(t * TAU / 3.1) * e;
            }
            case "duck" -> {
                // a duck sits on its feet, all fluffed up
                f[UP] = -0.075f * e;
                legs(f, -1.4f * e, 0);
                squash(f, 1 - 0.05f * e + 0.07f * settle + 0.015f * breath);
                f[TILT] = 0.12f * sin(t * TAU / 3.7) * e;
            }
            case "turtle" -> f[TILT] = 0.12f * sin(t * TAU / 4.1) * e;
            case "babydragon" -> {
                // like a little dog: the hind end down, the front legs straight
                f[PITCH] = -0.42f * e;
                legs(f, 0.4f * e, -1.05f * e);
                f[NOD] = 0.3f * e;
                f[LIFT] = 0.35f * e;
                squash(f, 1 + 0.06f * settle);
            }
            case "ghost" -> {
                squash(f, 1 - 0.1f * e + 0.08f * settle + 0.02f * breath);
                f[ROLL] = 0.05f * sin(t * TAU / 3.3) * e;
            }
            case "bee" -> {
                f[PITCH] = -0.12f * e;
                squash(f, 1 + 0.07f * settle + 0.02f * breath);
            }
            case "minihammer" -> {
                // stood on the ground, leaning back a little and rocking
                f[PITCH] = -0.12f * e;
                f[ROLL] = (0.05f * sin(t * TAU / 3.9) + 0.2f * settle) * e;
            }
            case "owl", "parrot", "bluephoenix" -> {
                legs(f, -0.1f * e, 0);
                squash(f, 1 + 0.03f * e + 0.08f * settle + 0.015f * breath);
                f[TILT] = 0.24f * (sway(t / 1.9f) * 0.5f) * e;
            }
            case "robot" -> {
                f[PITCH] = -0.05f * e;
                legs(f, -1.3f * e, 0);
                f[UP] = -0.05f * e;
                f[TILT] = 0.16f * (stepped(t / 1.6f) % 2 > 1 ? 1 : 0) * e;
            }
            case "bat" -> {
                // the wings folded round itself
                f[PITCH] = -0.05f * e;
                squash(f, 1 + 0.06f * settle + 0.02f * breath);
            }
            case "ufo" -> f[ROLL] = 0.1f * settle;
            case "jellyfish", "octopus" -> squash(f, 1 - 0.22f * e + 0.12f * settle + 0.03f * breath);
            default -> {
                // the four-legged ones sit by themselves (Cosmetics.animatePet): the head on one side now and then
                f[TILT] = 0.2f * bump(t % 4.4f, 1.2f, 1.7f, 2.9f) * e;
                f[LIFT] = 0.05f * e;
            }
        }
    }

    // ───────────── „Obrót” ─────────────

    private static void spin(Cosmetics.Item item, float u, float[] f) {
        switch (item.id) {
            case "cat", "dog", "redpanda" -> {
                // round after its own tail, faster and faster – and a little dizzy after it
                float a = TAU * 4 * (0.35f * ramp(u, 0.05f, 1.95f) + 0.65f * (float) Math.pow(clamp(u / 1.9f), 1.6));
                float on = Math.min(ramp(u, 0, 0.25f), 1 - ramp(u, 1.7f, 1.95f));
                float r = 0.2f * on;
                f[YAW] = a;
                f[SIDE] = r * cos(a);
                f[AHEAD] = r * sin(a);
                f[LOOK] = 0.75f * on;
                f[NOD] = 0.12f * on;
                f[WAG] = -0.7f * on;
                f[ROLL] = 0.16f * on;
                f[UP] = 0.035f * on * Math.abs(sin(u * TAU * 3.4));
                trot(f, 0.8f * on * sin(u * TAU * 3.4));
                dizzy(f, u, 1.95f);
            }
            case "turtle" -> {
                // over onto its shell, round and round on it with the legs in the air, and back on its feet
                float over = ramp(u, 0.1f, 0.45f) - ramp(u, 2.0f, 2.35f);
                f[ROLL] = PI * over;
                f[UP] = 0.24f * arc(u, 0.1f, 0.47f) + 0.24f * arc(u, 1.98f, 2.37f) + 0.02f * over;
                f[YAW] = TAU * 5 * out(u, 0.4f, 2.0f);
                legs(f, 0.35f * over * sin(u * 21), 0.35f * over * sin(u * 21 + 1.4));
                f[NOD] = -0.2f * over;
                if (u > 2.33f) squash(f, 1 - 0.14f * bump(u, 2.33f, 2.4f, 2.56f));
            }
            case "penguin" -> {
                // down on the belly, round like a curling stone, the flippers out
                float on = Math.min(out(u, 0.08f, 0.38f), 1 - ramp(u, 1.95f, 2.3f));
                f[PITCH] = 1.42f * on;
                f[UP] = -0.13f * on + 0.16f * arc(u, 0.05f, 0.36f) + 0.12f * arc(u, 1.95f, 2.3f);
                f[YAW] = TAU * 4 * out(u, 0.3f, 2.05f);
                f[NOD] = -1.05f * on;
                f[FLAP] = 1.0f * on;
                legs(f, 0.6f * on, 0);
            }
            case "hedgehog" -> {
                // curled up into a ball, rolling round in a little circle
                float on = Math.min(ramp(u, 0.02f, 0.28f), 1 - ramp(u, 1.95f, 2.25f));
                float a = TAU * 2 * ramp(u, 0.2f, 2.05f);
                float r = 0.3f * on;
                f[YAW] = a;
                f[SIDE] = r * cos(a);
                f[AHEAD] = r * sin(a);
                f[PITCH] = TAU * 6 * ramp(u, 0.18f, 2.1f);
                f[NOD] = 0.9f * on;
                legs(f, -1.2f * on, 1.2f * on);
                f[UP] = 0.05f * on + 0.05f * on * Math.abs(sin(u * TAU * 2.2));
                squash(f, 1 - 0.1f * bump(u, 2.2f, 2.3f, 2.48f));
            }
            case "unicorn" -> {
                // a pirouette on the hind legs
                float on = Math.min(ramp(u, 0.05f, 0.42f), 1 - ramp(u, 1.95f, 2.3f));
                f[REAR] = 0.85f * on;
                f[YAW] = TAU * 3 * ramp(u, 0.3f, 2.15f);
                f[LEG_FL] = -0.9f * on + 0.3f * on * sin(u * 13);
                f[LEG_FR] = -0.9f * on - 0.3f * on * sin(u * 13);
                f[NOD] = 0.45f * on;
                f[LIFT] = 0.3f * on;
                f[UP] = 0.05f * on * Math.abs(sin(u * TAU * 1.6));
            }
            case "slime" -> {
                // wound up like a spring and let go
                float wind = bump(u, 0, 0.3f, 0.44f);
                f[YAW] = -1.1f * wind + TAU * 4 * out(u, 0.34f, 1.9f);
                f[UP] = 0.42f * arc(u, 0.36f, 0.95f) + 0.12f * arc(u, 0.95f, 1.28f);
                squash(f, 1 - 0.36f * wind + 0.34f * bump(u, 0.36f, 0.5f, 0.9f) - 0.3f * bump(u, 0.9f, 0.97f, 1.12f) + 0.1f * wobble(u, 1.25f, 1.2f, 2.4f));
            }
            case "snowman" -> {
                // the head one way, the rest the other
                float a = TAU * 3 * ramp(u, 0.2f, 2.0f);
                f[YAW] = a;
                f[LOOK] = -a * 2;
                f[UP] = 0.05f * Math.abs(sin(u * TAU * 1.7)) * (1 - ramp(u, 1.8f, 2.05f));
                f[FLAP] = 0.55f * Math.min(ramp(u, 0.1f, 0.3f), 1 - ramp(u, 2.0f, 2.3f));
                squash(f, 1 - 0.16f * bump(u, 0, 0.14f, 0.3f) - 0.1f * bump(u, 2.0f, 2.1f, 2.3f));
            }
            case "bee" -> {
                // buzzing round in quick circles, climbing
                float a = TAU * 4 * ramp(u, 0.05f, 2.2f);
                float on = Math.min(ramp(u, 0, 0.3f), 1 - ramp(u, 1.95f, 2.3f));
                f[YAW] = a;
                f[SIDE] = 0.26f * on * cos(a);
                f[AHEAD] = 0.26f * on * sin(a);
                f[UP] = 0.3f * bump(u, 0.1f, 1.4f, 2.3f);
                f[ROLL] = 0.5f * on;
            }
            case "ufo" -> {
                // the saucer: tipped and spinning like a plate, the light under it going round
                float on = Math.min(ramp(u, 0, 0.35f), 1 - ramp(u, 1.8f, 2.3f));
                f[YAW] = TAU * 6 * ramp(u, 0, 2.3f);
                f[ROLL] = 0.42f * on;
                f[UP] = 0.22f * on + 0.06f * on * sin(u * 9);
                float b = u * TAU * 0.9f;
                f[SIDE] = 0.1f * on * sin(b);
                f[AHEAD] = 0.1f * on * (cos(b) - 1);
            }
            case "robot" -> {
                // the head goes round first, the body after it – with a click at every quarter
                float q = stepped(clamp(u / 1.1f) * 8) / 4;
                float r = stepped(clamp((u - 0.9f) / 1.2f) * 8) / 4;
                f[YAW] = TAU * r;
                f[LOOK] = TAU * (q - r);
                f[UP] = 0.12f * bump(u, 0.05f, 1.1f, 2.3f);
                f[TILT] = 0.12f * sin(u * 17) * (1 - ramp(u, 1.9f, 2.2f));
            }
            case "minihammer" -> {
                // flat out like a thrown hammer, spinning
                float on = Math.min(ramp(u, 0.05f, 0.35f), 1 - ramp(u, 1.85f, 2.2f));
                f[PITCH] = 1.5f * on;
                f[YAW] = TAU * 5 * ramp(u, 0.1f, 2.15f);
                f[UP] = 0.2f * on;
            }
            case "bat" -> {
                // wrapped in its wings, like a top
                float on = Math.min(ramp(u, 0.05f, 0.3f), 1 - ramp(u, 1.75f, 2.0f));
                f[YAW] = TAU * 6 * ramp(u, 0.1f, 1.95f);
                f[FLAP] = -0.9f * on + 0.8f * bump(u, 1.75f, 1.95f, 2.4f);
                squash(f, 1 + 0.12f * on);
                f[UP] = 0.18f * on;
            }
            case "babydragon", "owl", "parrot", "bluephoenix", "ghost", "jellyfish", "octopus" -> {
                // a twirl up and slowly down again, the wings wide open
                float a = TAU * ("owl".equals(item.id) ? 3 : 4) * ramp(u, 0.12f, 2.05f);
                float on = Math.min(ramp(u, 0.05f, 0.35f), 1 - ramp(u, 1.8f, 2.15f));
                f[YAW] = -0.4f * bump(u, 0, 0.15f, 0.32f) + a;
                f[UP] = -0.08f * bump(u, 0, 0.15f, 0.35f) + 0.36f * bump(u, 0.2f, 1.0f, 2.2f);
                f[FLAP] = 0.35f * on;
                f[ROLL] = 0.14f * on;
                f[LIFT] = 0.2f * on;
                if (SOFT.contains(item.id)) squash(f, 1 + 0.16f * on - 0.14f * bump(u, 1.95f, 2.1f, 2.4f));
                if ("owl".equals(item.id)) f[LOOK] = -a * 0.5f * (1 - ramp(u, 1.7f, 2.05f));
                dizzy(f, u, 2.05f);
            }
            default -> {
                // up on its toes with a hop, round and round, and a shake of the head after it
                float wind = bump(u, 0, 0.17f, 0.3f);
                float turns = HEAVY.contains(item.id) ? 2 : 4;
                f[YAW] = -0.5f * wind + TAU * turns * out(u, 0.22f, 1.85f);
                f[UP] = 0.3f * arc(u, 0.24f, 0.74f) + 0.1f * arc(u, 0.74f, 1.04f);
                squash(f, 1 - 0.2f * wind + 0.12f * bump(u, 0.24f, 0.4f, 0.72f) - 0.18f * bump(u, 0.7f, 0.77f, 0.95f));
                float air = arc(u, 0.24f, 0.74f);
                legs(f, -0.7f * air, 0.7f * air);
                float on = Math.min(ramp(u, 0.2f, 0.4f), 1 - ramp(u, 1.3f, 1.8f));
                f[WAG] = -0.6f * on;
                f[LIFT] = 0.35f * on;
                f[EARS] = 0.6f * on;
                f[FLAP] = 0.9f * on;
                f[LOOK] = 0.3f * on;
                trot(f, 0.45f * sin(u * TAU * 3.1) * ramp(u, 0.76f, 0.9f) * (1 - ramp(u, 1.5f, 1.8f)));
                dizzy(f, u, 1.85f);
            }
        }
    }

    /** After a good spin the world goes round for a moment longer; it shakes that off. */
    private static void dizzy(float[] f, float u, float from) {
        f[ROLL] += 0.16f * wobble(u, from, 0.6f, 2.6f);
        f[LOOK] += 0.5f * wobble(u, from + 0.1f, 0.6f, 4.2f);
        f[EARS] += 0.5f * wobble(u, from + 0.12f, 0.6f, 4.2f);
        if (u > from && u < from + 0.3f) f[SHUT] = 1;
    }

    // ───────────── „Salto” ─────────────

    private static void flip(Cosmetics.Item item, float u, float[] f) {
        switch (item.id) {
            case "panda" -> {
                // a roly-poly forwards, a roly-poly back, and it sits there very pleased
                float a = ramp(u, 0.15f, 0.95f) - ramp(u, 1.15f, 1.95f);
                f[PITCH] = TAU * a;
                f[AHEAD] = 0.5f * a;
                f[UP] = 0.04f * (bump(u, 0.15f, 0.55f, 0.95f) + bump(u, 1.15f, 1.55f, 1.95f));
                float ball = bump(u, 0.05f, 0.5f, 1.0f) + bump(u, 1.1f, 1.55f, 2.0f);
                legs(f, -0.9f * ball, -1.0f * ball);
                f[NOD] = 0.6f * ball;
                squash(f, 1 - 0.1f * bump(u, 1.92f, 2.02f, 2.2f));
                proud(f, u, bump(u, 2.0f, 2.3f, 2.85f));
            }
            case "turtle" -> {
                // over onto its back … the legs kick, it rocks once, twice – and it is up again
                float over = ramp(u, 0.18f, 0.55f) + ramp(u, 1.72f, 2.12f);
                float back = Math.min(ramp(u, 0.45f, 0.6f), 1 - ramp(u, 1.65f, 1.8f));
                f[ROLL] = PI * over + 0.38f * back * sin((u - 0.55f) * TAU * 1.6) * ramp(u, 0.6f, 1.6f);
                f[UP] = 0.3f * arc(u, 0.16f, 0.56f) + 0.34f * arc(u, 1.7f, 2.14f) + 0.02f * back;
                legs(f, 0.7f * back * sin(u * 19), 0.7f * back * sin(u * 19 + 2));
                f[NOD] = -0.35f * back;
                f[LOOK] = 0.4f * back * sin(u * 7);
                squash(f, 1 - 0.14f * bump(u, 0.02f, 0.12f, 0.24f) - 0.16f * bump(u, 2.12f, 2.2f, 2.4f));
                proud(f, u, bump(u, 2.2f, 2.45f, 2.85f));
            }
            case "babydragon", "parrot", "owl", "bluephoenix", "bat", "bee" -> {
                // a loop the loop, and a tighter one right after it
                loop(f, u, 0.1f, 1.15f, "bee".equals(item.id) ? 0.3f : 0.42f);
                loop(f, u, 1.2f, 2.0f, "bee".equals(item.id) ? 0.22f : 0.32f);
                f[FLAP] = 0.5f * bump(u, 1.95f, 2.15f, 2.7f);
                proud(f, u, bump(u, 2.1f, 2.35f, 2.85f));
            }
            case "ghost", "jellyfish", "octopus" -> {
                // slowly head over heels, as light as a feather
                f[PITCH] = -TAU * ramp(u, 0.2f, 1.35f) - TAU * ramp(u, 1.3f, 2.3f);
                f[UP] = 0.34f * bump(u, 0.1f, 1.2f, 2.5f);
                squash(f, 1 - 0.18f * bump(u, 0, 0.15f, 0.35f) + 0.12f * bump(u, 0.2f, 0.7f, 1.3f) - 0.12f * bump(u, 2.2f, 2.4f, 2.7f));
                if (u > 2.3f && u < 2.75f) f[SHUT] = 1;
            }
            case "ufo" -> {
                // barrel rolls, there and back
                float a = ramp(u, 0.1f, 1.05f) * 2 - ramp(u, 1.25f, 2.25f) * 2;
                f[ROLL] = TAU * a;
                f[SIDE] = 0.32f * sin(a * PI / 2);
                f[UP] = 0.24f * bump(u, 0.1f, 1.15f, 2.3f);
            }
            case "robot" -> {
                // a flip in quarters: click, click, click, click
                f[PITCH] = -TAU * stepped(clamp((u - 0.2f) / 1.4f) * 4) / 4;
                f[UP] = 0.3f * bump(u, 0.05f, 0.9f, 1.8f) + 0.1f * arc(u, 1.85f, 2.2f);
                f[TILT] = 0.22f * wobble(u, 1.6f, 0.9f, 2.5f);
                f[YAW] = TAU * stepped(clamp((u - 1.75f) / 0.6f) * 2) / 2;
                proud(f, u, 0.6f * bump(u, 2.3f, 2.5f, 2.85f));
            }
            case "minihammer" -> {
                // it winds up, whirls over twice – and strikes
                f[PITCH] = -0.7f * bump(u, 0.05f, 0.4f, 0.6f) + TAU * 2 * ramp(u, 0.45f, 1.35f) + 1.15f * bump(u, 1.2f, 1.42f, 2.0f);
                f[UP] = 0.38f * bump(u, 0.3f, 0.95f, 1.38f) - 0.18f * bump(u, 1.28f, 1.43f, 1.9f) + 0.06f * Math.abs(wobble(u, 1.45f, 0.7f, 3));
                f[AHEAD] = 0.16f * bump(u, 1.0f, 1.42f, 2.1f);
                proud(f, u, bump(u, 2.05f, 2.3f, 2.8f));
            }
            default -> {
                boolean lazy = "capybara".equals(item.id);
                boolean side = "cat".equals(item.id) || "bunny".equals(item.id);
                // forwards: a dog, a penguin, a hedgehog; backwards: the others
                float way = switch (item.id) {
                    case "dog", "penguin", "hedgehog", "duck" -> 1;
                    default -> -1;
                };
                float high = switch (item.id) {
                    case "frog", "bunny", "slime" -> 1.3f;
                    case "capybara", "axolotl", "duck" -> 0.8f;
                    default -> 1;
                };
                // down … a flip … and a higher one, twice round (the capybara: one, and that will do)
                float c1 = bump(u, 0, 0.15f, 0.27f);
                float a1 = arc(u, 0.24f, 0.8f);
                float l1 = bump(u, 0.78f, 0.86f, 1.02f);
                float c2 = lazy ? 0 : bump(u, 1.0f, 1.16f, 1.28f);
                float a2 = lazy ? 0 : arc(u, 1.25f, 2.0f);
                float l2 = lazy ? 0 : bump(u, 1.98f, 2.07f, 2.32f);
                float turn = TAU * (ramp(u, 0.26f, 0.77f) + (lazy ? 0 : 2 * ramp(u, 1.27f, 1.96f)));
                f[UP] = high * (0.55f * a1 + 0.85f * a2);
                f[side ? ROLL : PITCH] = way * turn;
                squash(f, 1 - 0.26f * c1 - 0.2f * l1 - 0.32f * c2 - 0.26f * l2 + 0.1f * (bump(u, 0.22f, 0.3f, 0.45f) + bump(u, 1.23f, 1.32f, 1.5f)));
                float air = Math.max(a1, a2);
                legs(f, -0.85f * air, 0.85f * air);
                f[NOD] = 0.3f * air;
                f[FLAP] = 1.0f * air;
                f[EARS] = 0.5f * (l1 + l2);
                f[LIFT] = 0.4f * air;
                proud(f, u, lazy ? bump(u, 1.1f, 1.4f, 2.3f) : bump(u, 2.1f, 2.35f, 2.85f));
                if (!lazy && ("dog".equals(item.id) || "fox".equals(item.id) || "unicorn".equals(item.id))) {
                    f[REAR] = 0.4f * bump(u, 2.12f, 2.38f, 2.8f);
                    f[LEG_FL] -= 0.7f * bump(u, 2.12f, 2.38f, 2.8f);
                    f[LEG_FR] -= 0.7f * bump(u, 2.12f, 2.38f, 2.8f);
                }
            }
        }
    }

    /** One loop the loop between a and b (seconds): up, over and down on a circle of radius r, the belly outwards. */
    private static void loop(float[] f, float u, float a, float b, float r) {
        float s = ramp(u, a, b);
        if (s <= 0 || s >= 1) return;
        float turn = TAU * s;
        // starting at the bottom of the circle, going ahead, up, back
        f[AHEAD] += r * sin(turn);
        f[UP] += r * (1 - cos(turn));
        f[PITCH] -= turn;
        f[LIFT] += 0.25f * sin(PI * s);
    }

    // ───────────── „Taniec” ─────────────

    /**
     * A dance: `b` beats into it, `e` how much of it (it grows in and dies away). `with`: the player's emote – the beat
     * is the emote's own and the moves take after it: a robot's halting steps, the big jumps of the jumping jacks, a head
     * banging to the guitar, flapping to the chicken.
     */
    private static void dance(Cosmetics.Item item, float b, String with, float e, float[] f) {
        boolean robot = "robot".equals(with) || "robot".equals(item.id);
        // (the quick little moves go on at their own pace, whatever the big ones do)
        float quick = b;
        if (robot) b = stepped(b);
        float s = sway(b);
        float h = robot ? 0.25f * hop(b * 2) : hop(b);
        float k = kick(b);
        // which bar (4 beats): the second one is danced a little differently, and it ends with a turn
        float bar = b % 8;
        float second = ramp(bar, 3.9f, 4.2f) - ramp(bar, 7.7f, 8);
        // the numbers of an ordinary dancer: hop, sway, twist, roll, nod, step, wag, flap, squash
        float up = 0.09f;
        float side = 0.07f;
        float twist = 0.3f;
        float roll = 0.1f;
        float nod = 0.22f;
        float step = 0.42f;
        float wag = 0.55f;
        float flap = 0.55f;
        float squash = 0.07f;
        float turn = with == null ? TAU * ramp(bar, 6.1f, 7.7f) : 0;
        switch (item.id) {
            case "fox" -> {
                // from paw to paw, the big tail swishing
                side = 0.13f;
                twist = 0.42f;
                wag = 0.9f;
            }
            case "cat" -> {
                // slinky: hardly a hop, all in the hips; up on the hind legs in the second bar
                up = 0.04f;
                side = 0.12f;
                roll = 0.17f;
                nod = 0.12f;
                f[REAR] = 0.5f * second * e;
                f[LEG_FL] -= 0.8f * second * e * (0.6f + 0.4f * s);
                f[LEG_FR] -= 0.8f * second * e * (0.6f - 0.4f * s);
            }
            case "dog" -> {
                // down with the front, up with the front: come on, dance!
                float bow = (0.5f + 0.5f * cos(b * PI)) * (1 - second);
                f[PITCH] += 0.3f * bow * e;
                f[LEG_FL] -= 0.7f * bow * e;
                f[LEG_FR] -= 0.7f * bow * e;
                up = 0.13f;
                wag = 1.0f;
            }
            case "panda" -> {
                // heavy and round: rocking from one side to the other
                up = 0.035f;
                side = 0.08f;
                roll = 0.24f;
                squash = 0.05f;
                f[REAR] = 0.55f * second * e;
                f[LEG_FL] -= 0.9f * second * e;
                f[LEG_FR] -= 0.9f * second * e;
            }
            case "penguin" -> {
                // happy feet: quick little steps, the flippers up in turn
                up = 0.05f;
                roll = 0.2f;
                step = 0.8f;
                side = 0.05f;
                f[WAVE] += 0.7f * s * e;
                f[LEG_FL] += 0.5f * sin(quick * TAU * 2) * second * e;
                f[LEG_FR] -= 0.5f * sin(quick * TAU * 2) * second * e;
            }
            case "duck" -> {
                up = 0.05f;
                roll = 0.17f;
                step = 0.6f;
                twist = 0.5f;
                wag = 1.0f;
                f[PITCH] += 0.3f * second * e; // the tail up, shaking
                f[YAW] += 0.2f * sin(quick * TAU * 2) * second * e;
            }
            case "axolotl" -> {
                // a wave through the whole body
                up = 0.03f;
                twist = 0.55f;
                wag = 1.1f;
                roll = 0.13f;
                f[LOOK] -= 0.5f * sin(b * PI - 0.6) * e;
            }
            case "slime" -> {
                up = 0.2f;
                side = 0.1f;
                squash = 0.3f;
                roll = 0.14f;
            }
            case "turtle" -> {
                // the head out and in to the beat, up on one side, up on the other; a turn on the spot
                up = 0.015f;
                roll = 0.2f;
                nod = 0.45f;
                side = 0.05f;
                twist = 0.18f;
                squash = 0.04f;
            }
            case "bunny" -> {
                // high hops with a twist in the air
                up = 0.24f;
                twist = 0.6f;
                squash = 0.13f;
                f[EARS] += 0.5f * h * e;
            }
            case "frog" -> {
                up = 0.27f;
                side = 0.16f;
                squash = 0.2f;
                twist = 0.35f;
            }
            case "hedgehog" -> {
                up = 0.04f;
                step = 0.7f;
                twist = 0.5f;
                side = 0.1f;
                f[LEG_FL] += 0.4f * sin(quick * TAU * 2) * e;
                f[LEG_FR] -= 0.4f * sin(quick * TAU * 2) * e;
            }
            case "unicorn" -> {
                // prancing: a proud neck, the knees high, up on the hind legs with the second bar's beats
                up = 0.07f;
                nod = 0.3f;
                step = 0.7f;
                float rear = second * (0.5f + 0.5f * cos(quick * TAU));
                f[REAR] = 0.55f * rear * e;
                f[LEG_FL] -= 0.9f * rear * e;
                f[LEG_FR] -= 0.9f * rear * e;
            }
            case "snowman" -> {
                up = 0.1f;
                roll = 0.13f;
                twist = 0.5f;
                squash = 0.1f;
                f[LOOK] -= 0.7f * s * e;
                f[FLAP] += 0.35f * e;
                f[WAVE] += 0.45f * s * e;
            }
            case "capybara" -> {
                // cool as ever: a nod, a sway, the eyes half shut
                up = 0.012f;
                side = 0.05f;
                twist = 0.12f;
                roll = 0.07f;
                nod = 0.26f;
                step = 0.12f;
                squash = 0.03f;
                turn = 0;
                if (second > 0.5f) f[SHUT] = 1;
            }
            // ── the flyers ──
            case "babydragon" -> {
                up = 0.12f;
                side = 0.2f;
                roll = 0.28f;
                step = 0.5f;
            }
            case "ghost" -> {
                // swaying like a wave, a twirl now and then
                up = 0.09f;
                side = 0.26f;
                roll = 0.3f;
                squash = 0.1f;
            }
            case "bee" -> {
                // the bees' own dance: a figure of eight, waggling on the straight
                float a = b * PI / 2;
                f[SIDE] += 0.32f * sin(a) * e;
                f[AHEAD] += 0.17f * sin(a * 2) * e;
                f[YAW] += -0.7f * cos(a) * e + 0.35f * sin(quick * TAU * 3) * Math.abs(cos(a)) * e;
                f[ROLL] += 0.3f * cos(a) * e;
                side = 0;
                twist = 0;
                roll = 0;
                turn = 0;
                up = 0.06f;
            }
            case "minihammer" -> {
                // it beats the time: up … and down on every beat
                float beat = b - (float) Math.floor(b);
                float strike = beat < 0.16f ? 1 - ramp(beat, 0, 0.16f) * 0.25f : 0.75f * (1 - ramp(beat, 0.16f, 0.7f));
                f[PITCH] += (1.05f * Math.max(strike, ramp(beat, 0.86f, 1)) - 0.45f * bump(beat, 0.3f, 0.74f, 0.95f)) * e;
                f[UP] += (-0.1f * k + 0.13f * bump(beat, 0.2f, 0.7f, 0.97f)) * e;
                up = 0;
                side = 0.12f;
                nod = 0;
                roll = 0.06f;
                twist = 0.45f;
            }
            case "owl" -> {
                // the head right round to one side, right round to the other; the body only bobs
                up = 0.07f;
                side = 0.06f;
                twist = 0.12f;
                turn = 0;
                f[LOOK] += (2.4f * sway(b / 2) + TAU * ramp(bar, 6.1f, 7.7f) * (with == null ? 1 : 0)) * e;
                f[FLAP] += 0.5f * second * h * e;
            }
            case "parrot", "bluephoenix" -> {
                // the head goes round and round, the whole bird after it
                float a = quick * TAU * 0.75f;
                f[SIDE] += 0.1f * sin(a) * e;
                f[AHEAD] += 0.08f * cos(a) * e;
                f[NOD] += 0.5f * cos(a - 0.4) * e;
                f[TILT] += 0.6f * sin(a - 0.4) * e;
                f[ROLL] += 0.2f * sin(a) * e;
                nod = 0;
                side = 0;
                up = 0.05f;
                roll = 0;
                turn = 0;
            }
            case "bat" -> {
                // the middle of the dance hanging upside down
                f[ROLL] += PI * second * e;
                f[UP] += 0.1f * second * e;
                up = 0.08f;
                side = 0.22f;
                roll = 0.3f;
                turn = 0;
            }
            case "robot" -> {
                up = 0.05f;
                side = 0.12f;
                twist = 0.8f;
                roll = 0.16f;
                step = 0.7f;
                f[LOOK] -= 1.2f * s * e;
                f[TILT] += 0.35f * sway(b + 0.5f) * e;
            }
            case "ufo" -> {
                // tipping round and round like a plate that is slowing down
                float a = b * PI;
                f[ROLL] += 0.34f * sin(a) * e;
                f[PITCH] += 0.34f * cos(a) * e;
                f[SIDE] += 0.16f * sin(a) * e;
                // (two whole turns in its own dance, so it stops facing the way it began)
                f[YAW] += (float) Math.IEEEremainder(b * 1.32f, TAU) * e;
                up = 0.05f;
                roll = 0;
                side = 0;
                twist = 0;
                turn = 0;
            }
            case "jellyfish", "octopus" -> {
                up = 0.16f;
                squash = 0.26f;
                side = 0.12f;
                roll = 0.16f;
            }
            default -> {
            }
        }
        // what the player's emote makes of it
        if (with != null) {
            switch (with) {
                case "jacks" -> {
                    // big jumps, the legs and wings out at the top
                    up = up * 1.6f + 0.16f;
                    side *= 0.2f;
                    twist *= 0.2f;
                    roll *= 0.3f;
                    squash += 0.08f;
                    flap = 1.3f;
                    f[LEG_FL] -= 0.7f * h * e;
                    f[LEG_FR] -= 0.7f * h * e;
                    f[LEG_BL] += 0.7f * h * e;
                    f[LEG_BR] += 0.7f * h * e;
                    step = 0;
                }
                case "guitar" -> {
                    // the head goes with every strum
                    nod = nod * 1.4f + 0.45f;
                    side *= 0.5f;
                    roll *= 0.5f;
                }
                case "chicken" -> {
                    flap = 1.4f;
                    f[NOD] += 0.4f * k * e;
                    step = Math.max(step, 0.6f);
                    wag *= 1.4f;
                }
                case "floss" -> {
                    side = side * 1.4f + 0.05f;
                    twist *= 1.4f;
                    up *= 0.6f;
                }
                case "cheer" -> {
                    up = up + 0.12f;
                    flap = 1.2f;
                    if (h > 0.35f) f[SHUT] = 1;
                }
                case "robot" -> {
                    up *= 0.3f;
                    nod *= 0.6f;
                }
                default -> {
                }
            }
        }
        f[UP] += up * h * e;
        f[SIDE] += side * s * e;
        f[YAW] += (twist * sway(b + 0.25f) + turn) * e;
        f[ROLL] += roll * s * e;
        f[NOD] += nod * (k * 1.25f - 0.25f) * e;
        f[TILT] -= roll * 0.8f * s * e;
        trot(f, step * s * e);
        f[WAG] += wag * sin(quick * TAU) * e;
        f[LIFT] += 0.15f * h * e;
        f[FLAP] += flap * h * 0.6f * e;
        f[EARS] += (0.32f * h - 0.18f * k) * e;
        squash(f, 1 + squash * (h * 1.3f - 0.65f - 0.5f * k) * e);
        // eyes closed for the turn: it feels the music
        if (turn > 0.8f && turn < 5.4f && e > 0.5f) f[SHUT] = 1;
    }

    // ───────────── „Buziak” ─────────────

    /** The moments (seconds after {@link #GO}) of the hearts: with each hop, and the big one at the end. */
    static final float[] HEARTS = {0.45f, 0.85f, 1.25f, 2.55f};

    private static void love(Cosmetics.Item item, float u, float[] f) {
        // three little hops of joy, a long nuzzle with the eyes closed, and one more hop
        float j = arc(u, 0.3f, 0.6f) + arc(u, 0.7f, 1.0f) + arc(u, 1.1f, 1.4f) + 1.4f * arc(u, 2.35f, 2.8f);
        float land = bump(u, 0.58f, 0.64f, 0.72f) + bump(u, 0.98f, 1.04f, 1.12f) + bump(u, 1.38f, 1.44f, 1.56f) + bump(u, 2.78f, 2.86f, 3.0f);
        float near = bump(u, 1.45f, 1.8f, 2.35f);
        float rub = near * sin((u - 1.45f) * TAU * 1.25);
        float on = Math.min(ramp(u, 0.05f, 0.3f), 1 - ramp(u, 3.0f, 3.4f));
        f[WAG] = 0.75f * on * sin(u * TAU * 3.4);
        f[EARS] = -0.25f * near + 0.3f * j;
        if (near > 0.3f || j > 0.55f) f[SHUT] = 1;
        f[AHEAD] = 0.16f * near;
        f[TILT] = 0.34f * rub;
        f[ROLL] = 0.13f * rub;
        f[SIDE] = 0.05f * rub;
        f[FLAP] = 0.5f * j;
        float up = 0.17f;
        switch (item.id) {
            case "dog", "unicorn", "panda", "redpanda", "griffin" -> {
                // up on the hind legs to say it
                f[REAR] = 0.6f * near;
                f[LEG_FL] = -0.8f * near;
                f[LEG_FR] = -0.8f * near;
            }
            case "cat" -> {
                // rubbing its whole side against the player
                f[SIDE] = 0.13f * rub;
                f[YAW] = 0.5f * near;
                f[ROLL] = 0.2f * near + 0.08f * rub;
                f[LIFT] = 0.5f * near;
                up = 0.1f;
            }
            case "turtle", "capybara", "hedgehog", "golem" -> {
                up = 0.05f;
                f[NOD] = -0.3f * near;
                f[AHEAD] = 0.1f * near;
            }
            case "slime", "frog", "bunny" -> up = 0.26f;
            case "minihammer" -> {
                // a very gentle tap
                f[PITCH] = 0.4f * near * (0.6f + 0.4f * sin(u * TAU * 1.25));
                f[TILT] = 0.2f * rub;
            }
            case "ufo", "robot" -> {
                f[LOOK] = 0.4f * rub;
                f[ROLL] = 0.25f * rub;
            }
            default -> {
            }
        }
        f[UP] += up * j;
        legs(f, -0.5f * Math.min(1, j), 0.5f * Math.min(1, j));
        squash(f, 1 - 0.16f * land + 0.08f * Math.min(1, j));
    }

    // ───────────── onto the matrices ─────────────

    /** The whole pet's own move, on the identity matrix its body starts from. */
    static void whole(Build build, Pets.View v, float[] m) {
        float[] f = v.move;
        float w = v.show;
        Cosmetics.translate(m, f[SIDE] * w, -f[UP] * w, -f[AHEAD] * w);
        float tall = 1 + (f[TALL] - 1) * w;
        float wide = 1 + (f[WIDE] - 1) * w;
        if (tall != 1 || wide != 1) {
            Cosmetics.translate(m, 0, build.foot, 0);
            Cosmetics.scale(m, wide, tall, wide);
            Cosmetics.translate(m, 0, -build.foot, 0);
        }
        if (f[PITCH] != 0 || f[YAW] != 0 || f[ROLL] != 0) {
            Cosmetics.translate(m, 0, build.mid, 0);
            // (tipped over as seen from outside, turned round its own axis, and nose down in its own frame)
            Cosmetics.rotate(m, f[PITCH] * w, f[YAW] * w, f[ROLL] * w);
            Cosmetics.translate(m, 0, -build.mid, 0);
        }
        if (f[REAR] != 0) {
            Cosmetics.translate(m, 0, build.foot, build.hind);
            Cosmetics.rotate(m, -f[REAR] * w, 0, 0);
            Cosmetics.translate(m, 0, -build.foot, -build.hind);
        }
    }

    /** What the trick adds to one part's usual animation (out: like {@link Cosmetics#animatePet}). */
    static void part(Cosmetics.Item item, Cosmetics.Part p, Pets.View v, float[] out) {
        float[] f = v.move;
        float w = v.show;
        boolean root = p.parent <= 0;
        // a flyer that has sat down: the wings folded, no more swaying in the air
        float down = item.walks ? 0 : v.sit;
        switch (p.anim) {
            case BODY -> {
                if (down > 0) {
                    out[1] *= 1 - down;
                    out[4] *= 1 - down;
                    out[5] *= 1 - down;
                }
            }
            case HEAD -> {
                if (v.act == SIT && "crawl".equals(item.gait)) out[2] -= 0.085f * v.sit * w; // out of the shell: it is listening
                out[3] += (f[NOD] - v.gaze) * w;
                out[4] += f[LOOK] * w;
                out[5] += f[TILT] * w;
            }
            case TAIL -> {
                out[4] += f[WAG] * w * (root ? 0.6f : 0.75f);
                out[3] += f[LIFT] * w * (root ? 1 : 0.4f);
            }
            case LEG_FL -> leg(f[LEG_FL], f, v, w, down, false, out);
            case LEG_FR -> leg(f[LEG_FR], f, v, w, down, false, out);
            case LEG_BL -> leg(f[LEG_BL], f, v, w, down, true, out);
            case LEG_BR -> leg(f[LEG_BR], f, v, w, down, true, out);
            case BEAT_LEFT, BEAT_RIGHT -> {
                float sign = p.anim == Cosmetics.Anim.BEAT_LEFT ? 1 : -1;
                if (down > 0) {
                    // folded: along the back of the little dragon, hanging at the sides of the ones that sit upright
                    boolean back = "babydragon".equals(item.id);
                    out[4] += ((root ? (back ? -1.25f : -0.12f) * sign : -0.1f * sign) - out[4]) * down;
                    out[5] += ((root ? (back ? 0.42f : 1.3f) * sign : 0.12f * sign) - out[5]) * down;
                }
                out[5] -= (f[FLAP] + f[WAVE] * sign) * sign * w * (root ? 1 : 0.35f);
            }
            case BUZZ_LEFT, BUZZ_RIGHT -> {
                float sign = p.anim == Cosmetics.Anim.BUZZ_LEFT ? 1 : -1;
                if (down > 0) out[5] += (-0.3f * sign - out[5]) * down * 0.9f;
            }
            case EAR -> out[5] += f[EARS] * w * (p.phase % 2 == 0 ? 1 : -1);
            case BLINK -> {
                if (f[SHUT] > 0.5f && w > 0.5f) out[7] = 1;
            }
            default -> {
            }
        }
    }

    private static void leg(float swing, float[] f, Pets.View v, float w, float down, boolean hind, float[] out) {
        out[3] = out[3] * (1 - down) + swing * w;
        // standing on the hind legs: they stay upright under the lifted body
        if (hind) out[3] += f[REAR] * w;
    }
}
