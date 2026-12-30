package pl.hammershop.client.core;

/**
 * The joints of the player model under an emote: where each of the six parts (head, body, arms, legs) hangs and how
 * it is turned – the numbers the game's model parts hold (model pixels, radians, y grows downwards, -z is the front).
 * {@link #apply} lays an emote's pose ({@link Emotes#pose}) over them, the same way everywhere: on the real model in
 * every game version, on the little figure of the emote wheel and in the preview pictures.
 *
 * <p>What a pose can say besides turning single parts: the upper body bends forward and leans sideways at the hips
 * (the head and the arms go with it), the hips sway to a side while the feet stay where they are, the whole figure
 * rolls over (a somersault, a cartwheel, a screw – round its hips), turns round where it stands (a duo emote also
 * towards the partner, and steps that way) and hops off the ground. Parts are composed exactly (as rotations, not by
 * adding angles), so an arm held out sideways stays level when the figure turns.
 */
public final class EmoteRig {
    public static final int HEAD = 0;
    public static final int BODY = 6;
    public static final int RIGHT_ARM = 12;
    public static final int LEFT_ARM = 18;
    public static final int RIGHT_LEG = 24;
    public static final int LEFT_LEG = 30;
    /** Per part: x, y, z of its joint, then its x, y, z rotation. */
    public static final int SIZE = 36;
    /** The hips: the upper body bends and leans round this height (model pixels below the neck). */
    private static final float HIP = 12;

    private EmoteRig() {
    }

    /** A player standing still, the arms hanging a little off the body as in the game. */
    public static void stand(float[] rig) {
        java.util.Arrays.fill(rig, 0, SIZE, 0);
        rig[RIGHT_ARM] = -5;
        rig[RIGHT_ARM + 1] = 2;
        rig[RIGHT_ARM + 5] = 0.07f;
        rig[LEFT_ARM] = 5;
        rig[LEFT_ARM + 1] = 2;
        rig[LEFT_ARM + 5] = -0.07f;
        rig[RIGHT_LEG] = -1.9f;
        rig[RIGHT_LEG + 1] = 12;
        rig[LEFT_LEG] = 1.9f;
        rig[LEFT_LEG + 1] = 12;
    }

    /** Lays an emote's pose over the joints as the game posed them: eased in by the pose's weight. Nothing is allocated. */
    public static void apply(float[] pose, float[] rig) {
        float w = pose[Emotes.WEIGHT];
        if (!(w > 0)) return;
        if (w > 1) w = 1;
        own(rig, HEAD, pose, Emotes.HEAD, w);
        own(rig, BODY, pose, Emotes.BODY, w);
        own(rig, RIGHT_ARM, pose, Emotes.RIGHT_ARM, w);
        own(rig, LEFT_ARM, pose, Emotes.LEFT_ARM, w);
        own(rig, RIGHT_LEG, pose, Emotes.RIGHT_LEG, w);
        own(rig, LEFT_LEG, pose, Emotes.LEFT_LEG, w);

        // the shoulders go round with the body, as when the game swings an arm
        float yaw = pose[Emotes.BODY + 1];
        if (!Float.isNaN(yaw) && yaw != 0) {
            float b = rig[BODY + 4];
            float c = (float) Math.cos(b);
            float s = (float) Math.sin(b);
            rig[RIGHT_ARM] = -c * 5;
            rig[RIGHT_ARM + 2] = s * 5;
            rig[LEFT_ARM] = c * 5;
            rig[LEFT_ARM + 2] = -s * 5;
            turn(rig, RIGHT_ARM, c, 0, s, 0, 1, 0, -s, 0, c);
            turn(rig, LEFT_ARM, c, 0, s, 0, 1, 0, -s, 0, c);
        }

        // the upper body bends forward and leans sideways round the hips: R = Rz(lean) · Rx(bend)
        float bend = pose[Emotes.BEND] * w;
        float lean = pose[Emotes.LEAN] * w;
        if (bend != 0 || lean != 0) {
            float cx = (float) Math.cos(bend);
            float sx = (float) Math.sin(bend);
            float cz = (float) Math.cos(lean);
            float sz = (float) Math.sin(lean);
            for (int at = HEAD; at <= LEFT_ARM; at += 6) {
                float x = rig[at];
                float y = rig[at + 1] - HIP;
                float z = rig[at + 2];
                float y1 = cx * y - sx * z;
                rig[at + 2] = sx * y + cx * z;
                rig[at] = cz * x - sz * y1;
                rig[at + 1] = HIP + sz * x + cz * y1;
                turn(rig, at, cz, -sz * cx, sz * sx, sz, cz * cx, -cz * sx, 0, sx, cx);
            }
        }

        // the hips go to a side: everything above the knees with them, the legs lean back so the feet stay put
        float sway = pose[Emotes.SWAY] * w;
        if (sway != 0) {
            for (int at = HEAD; at <= LEFT_LEG; at += 6) rig[at] += sway;
            float a = (float) Math.asin(Math.max(-0.9f, Math.min(0.9f, sway / 12f)));
            rig[RIGHT_LEG + 5] += a;
            rig[LEFT_LEG + 5] += a;
        }

        // the whole figure rolls over, round the middle of its hips: R = Rx(flip) · Rz(roll) · Ry(twist)
        float twist = pose[Emotes.TWIST] * w;
        float roll = pose[Emotes.ROLL] * w;
        float flip = pose[Emotes.FLIP] * w;
        if (twist != 0 || roll != 0 || flip != 0) {
            float cy = (float) Math.cos(twist);
            float sy = (float) Math.sin(twist);
            float cz = (float) Math.cos(roll);
            float sz = (float) Math.sin(roll);
            float cx = (float) Math.cos(flip);
            float sx = (float) Math.sin(flip);
            float m00 = cz * cy, m01 = -sz, m02 = cz * sy;
            float m10 = cx * sz * cy + sx * sy, m11 = cx * cz, m12 = cx * sz * sy - sx * cy;
            float m20 = sx * sz * cy - cx * sy, m21 = sx * cz, m22 = sx * sz * sy + cx * cy;
            for (int at = HEAD; at <= LEFT_LEG; at += 6) {
                float x = rig[at];
                float y = rig[at + 1] - HIP;
                float z = rig[at + 2];
                rig[at] = m00 * x + m01 * y + m02 * z;
                rig[at + 1] = HIP + m10 * x + m11 * y + m12 * z;
                rig[at + 2] = m20 * x + m21 * y + m22 * z;
                turn(rig, at, m00, m01, m02, m10, m11, m12, m20, m21, m22);
            }
        }

        // the whole figure turns round where it stands (a duo emote's figure also towards the partner)
        float face = Float.isNaN(pose[Emotes.FACE]) ? 0 : pose[Emotes.FACE] * w;
        float spin = pose[Emotes.TURN] * w + face;
        if (spin != 0) {
            float c = (float) Math.cos(spin);
            float s = (float) Math.sin(spin);
            for (int at = HEAD; at <= LEFT_LEG; at += 6) {
                float x = rig[at];
                float z = rig[at + 2];
                rig[at] = c * x + s * z;
                rig[at + 2] = -s * x + c * z;
                turn(rig, at, c, 0, s, 0, 1, 0, -s, 0, c);
            }
        }

        // … steps towards the partner (model pixels – Emotes.STEP as the drawing worked it out), the front being -z …
        float step = Float.isNaN(pose[Emotes.STEP]) ? 0 : pose[Emotes.STEP] * w;
        if (step != 0) {
            float dx = -(float) Math.sin(face) * step;
            float dz = -(float) Math.cos(face) * step;
            for (int at = HEAD; at <= LEFT_LEG; at += 6) {
                rig[at] += dx;
                rig[at + 2] += dz;
            }
        }

        // … glides beside its place …
        float gx = pose[Emotes.GLIDE_X] * w;
        float gz = pose[Emotes.GLIDE_Z] * w;
        if (gx != 0 || gz != 0) {
            for (int at = HEAD; at <= LEFT_LEG; at += 6) {
                rig[at] += gx;
                rig[at + 2] += gz;
            }
        }

        // … and hops off the ground (or sinks a little: negative)
        float hop = pose[Emotes.HOP] * w;
        if (hop != 0) {
            for (int at = HEAD; at <= LEFT_LEG; at += 6) rig[at + 1] -= hop;
        }
    }

    /** The boxes of the player model round their joints: x, y, z from, then to. */
    private static final float[] BOXES = {-4, -8, -4, 4, 0, 4, -4, 0, -2, 4, 12, 2, -3, -2, -2, 1, 10, 2, -1, -2, -2, 3, 10, 2, -2, 0, -2, 2, 12, 2, -2, 0, -2, 2, 12, 2};
    /** Where the ground is under a standing player (model pixels below the neck). */
    public static final float GROUND = 24;

    /**
     * The lowest point of the whole figure (model pixels, y grows downwards; {@link #GROUND} for one that stands): what a
     * figure that lies, rolls or stands on its hands touches the ground with.
     */
    public static float lowest(float[] rig) {
        float low = -Float.MAX_VALUE;
        for (int at = HEAD; at <= LEFT_LEG; at += 6) {
            float cx = (float) Math.cos(rig[at + 3]), sx = (float) Math.sin(rig[at + 3]);
            float cy = (float) Math.cos(rig[at + 4]), sy = (float) Math.sin(rig[at + 4]);
            float cz = (float) Math.cos(rig[at + 5]), sz = (float) Math.sin(rig[at + 5]);
            float a = sz * cy, b = sz * sy * sx + cz * cx, c = sz * sy * cx - cz * sx;
            low = Math.max(low, rig[at + 1] + Math.max(a * BOXES[at], a * BOXES[at + 3]) + Math.max(b * BOXES[at + 1], b * BOXES[at + 4]) + Math.max(c * BOXES[at + 2], c * BOXES[at + 5]));
        }
        return low;
    }

    /** A part's own rotations go towards the pose's by the weight; NaN leaves what the game has. */
    private static void own(float[] rig, int at, float[] pose, int from, float w) {
        for (int k = 0; k < 3; k++) {
            float v = pose[from + k];
            if (!Float.isNaN(v)) rig[at + 3 + k] += (v - rig[at + 3 + k]) * w;
        }
    }

    /**
     * Turns the part at `at` by the rotation matrix M (row by row) on top of its own: its angles become those of
     * M · Rz · Ry · Rx, read back in the same z-y-x order the game's model parts use.
     */
    private static void turn(float[] rig, int at, float m00, float m01, float m02, float m10, float m11, float m12, float m20, float m21, float m22) {
        double cx = Math.cos(rig[at + 3]);
        double sx = Math.sin(rig[at + 3]);
        double cy = Math.cos(rig[at + 4]);
        double sy = Math.sin(rig[at + 4]);
        double cz = Math.cos(rig[at + 5]);
        double sz = Math.sin(rig[at + 5]);
        // the part's own rotation Rz · Ry · Rx
        double r00 = cz * cy;
        double r01 = cz * sy * sx - sz * cx;
        double r02 = cz * sy * cx + sz * sx;
        double r10 = sz * cy;
        double r11 = sz * sy * sx + cz * cx;
        double r12 = sz * sy * cx - cz * sx;
        double r20 = -sy;
        double r21 = cy * sx;
        double r22 = cy * cx;
        // only these of M · R are needed to read the angles back
        double n00 = m00 * r00 + m01 * r10 + m02 * r20;
        double n10 = m10 * r00 + m11 * r10 + m12 * r20;
        double n20 = m20 * r00 + m21 * r10 + m22 * r20;
        double n21 = m20 * r01 + m21 * r11 + m22 * r21;
        double n22 = m20 * r02 + m21 * r12 + m22 * r22;
        if (Math.abs(n20) > 0.99999) {
            // looking straight along the y axis: x and z turn round the same line – all of it goes to z
            double n01 = m00 * r01 + m01 * r11 + m02 * r21;
            double n11 = m10 * r01 + m11 * r11 + m12 * r21;
            rig[at + 3] = 0;
            rig[at + 4] = (float) (n20 > 0 ? -Math.PI / 2 : Math.PI / 2);
            rig[at + 5] = (float) Math.atan2(-n01, n11);
            return;
        }
        rig[at + 3] = (float) Math.atan2(n21, n22);
        rig[at + 4] = (float) -Math.asin(n20);
        rig[at + 5] = (float) Math.atan2(n10, n00);
    }
}
