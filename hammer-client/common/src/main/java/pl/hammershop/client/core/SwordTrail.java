package pl.hammershop.client.core;

/**
 * „Ślad miecza”: a glowing arc that follows the player's own swing – in first person a cut across the view, in F5 an
 * arc round the body. Only numbers: the game says how far the swing is (its own arm animation, 0 … 1), this class
 * turns it into the ribbon of this frame. Nothing is sent anywhere and nothing but the player's own swing draws it.
 */
public final class SwordTrail {
    public static final String[] STYLES = {"trail_solid", "trail_gradient", "trail_rainbow", "trail_fire", "trail_ice", "trail_storm"};
    public static final int SOLID = 0, GRADIENT = 1, RAINBOW = 2, FIRE = 3, ICE = 4, STORM = 5;
    /** How long the arc stays after the swing has ended (milliseconds). */
    public static final long FADE_MS = 220;
    private static final int SEGMENTS = 16;

    private SwordTrail() {
    }

    private static float head;
    private static long endedAt = Long.MIN_VALUE;
    private static boolean swinging;
    private static long lastSpark;

    /** Forgets the swing (the player left the world). */
    public static void clear() {
        head = 0f;
        swinging = false;
        endedAt = Long.MIN_VALUE;
    }

    /** Whether there is anything to draw at `now`. */
    public static boolean active(long now) {
        return swinging || now - endedAt < FADE_MS && endedAt != Long.MIN_VALUE;
    }

    /** How far along the arc the blade is for the game's swing progress 0 … 1 (fast first, then slowing). */
    public static float headOf(float swing) {
        float t = Math.max(0f, Math.min(1f, swing * 1.35f));
        return 1f - (1f - t) * (1f - t);
    }

    /** How visible the arc is: fully while swinging, fading out after. */
    public static float alphaAt(long now) {
        if (swinging) return 1f;
        if (endedAt == Long.MIN_VALUE) return 0f;
        float a = 1f - (now - endedAt) / (float) FADE_MS;
        return a <= 0f ? 0f : a;
    }

    /** Takes the game's swing progress of this frame (0 = not swinging). */
    public static void update(long now, float swing) {
        if (swing > 0.001f) {
            float h = headOf(swing);
            // a new swing right after the last one starts again from the beginning
            if (!swinging || h < head - 0.3f) head = 0f;
            head = Math.max(head, h);
            swinging = true;
        } else if (swinging) {
            swinging = false;
            endedAt = now;
        }
    }

    /** The colour (RGB) at `u` 0 … 1 along the arc. */
    public static int colorAt(int style, float u, double seconds, int c0, int c1) {
        return switch (style) {
            case GRADIENT -> Fx.mix(c1, c0, u);
            case RAINBOW -> Fx.hue(u * 0.7f + (float) (seconds * 0.6 % 1.0));
            case FIRE -> Fx.mix(0xFF2A12, 0xFFE46A, u * u);
            case ICE -> Fx.mix(0x3A8CFF, 0xE8FBFF, u);
            case STORM -> Fx.mix(0x6A5CFF, 0xDCF2FF, u);
            default -> c0;
        };
    }

    /**
     * Writes the arc of this frame. firstPerson: across the view (the pen's camera), else round the body standing at
     * (px, py, pz) (feet) and facing `bodyYaw` (the game's degrees). left: the swing is the left arm's. length 0.3 … 1
     * of the arc stays lit behind the blade, width 0.5 … 2. Returns whether anything was drawn.
     */
    public static boolean draw(Fx.Pen p, long now, boolean firstPerson, boolean left, double px, double py, double pz, float bodyYaw,
                               int style, int c0, int c1, float length, float width, boolean glow, boolean sparks) {
        float alpha = alphaAt(now);
        if (alpha <= 0.01f || head <= 0.02f) return false;
        double seconds = now / 1000.0;
        float len = Math.max(0.15f, Math.min(1f, length));
        float lo = Math.max(0f, head - len * (swinging ? 1f : alpha));
        if (head - lo < 0.02f) return false;
        float side = left ? -1f : 1f;
        float w = Math.max(0.3f, Math.min(2.5f, width));
        double yaw = Math.toRadians(bodyYaw);
        float fwx = (float) -Math.sin(yaw), fwz = (float) Math.cos(yaw), rtx = (float) -Math.cos(yaw) * side, rtz = (float) -Math.sin(yaw) * side;
        float bx = p.relX(px), by = p.relY(py) + 1.15f, bz = p.relZ(pz);
        float ix = 0, iy = 0, iz = 0, ox = 0, oy = 0, oz = 0;
        int pc = 0;
        float pa = 0;
        boolean has = false;
        float tipX = 0, tipY = 0, tipZ = 0;
        for (int layer = glow ? 0 : 1; layer < 3; layer++) {
            p.layer(layer);
            has = false;
            for (int k = 0; k <= SEGMENTS; k++) {
                float u = lo + (head - lo) * k / SEGMENTS;
                float along = (u - lo) / (head - lo);
                float taper = (float) Math.pow(Math.sin(Math.PI * Math.min(1f, 0.08f + u * 0.92f)), 0.6);
                float jag = style == STORM && k > 0 && k < SEGMENTS ? ((((k * 7919 + (int) (seconds * 24)) * 0x9E3779B1) >>> 24) / 255f - 0.5f) * 0.09f : 0f;
                float nix, niy, niz, nox, noy, noz;
                if (firstPerson) {
                    // across the view: from the upper side of the swinging arm down to the other side, bulging forward
                    float r = (0.78f - 1.42f * u) * side, up = 0.4f - 0.92f * u + 0.2f * (float) Math.sin(Math.PI * u), fw = 0.9f + 0.42f * (float) Math.sin(Math.PI * u);
                    // the ribbon's width lies across the path (the path runs down and to the other side)
                    float nxr = 0.545f * side, nxu = 0.84f;
                    float half = 0.17f * w * taper * (layer == 0 ? 1.9f : layer == 2 ? 0.22f : 1f);
                    float cr = r + nxr * jag, cu = up + nxu * jag;
                    float or = cr + nxr * 0.02f, ou = cu + nxu * 0.02f, ir = cr - nxr * half * 1.6f, iu = cu - nxu * half * 1.6f;
                    if (layer == 2) {
                        ir = cr - nxr * half;
                        iu = cu - nxu * half;
                        or = cr + nxr * half;
                        ou = cu + nxu * half;
                    }
                    nox = p.rx * or + p.ux * ou + p.fx * fw;
                    noy = p.ry * or + p.uy * ou + p.fy * fw;
                    noz = p.rz * or + p.uz * ou + p.fz * fw;
                    nix = p.rx * ir + p.ux * iu + p.fx * fw;
                    niy = p.ry * ir + p.uy * iu + p.fy * fw;
                    niz = p.rz * ir + p.uz * iu + p.fz * fw;
                } else {
                    // round the body: from the swinging arm's side across the front to the other side, coming down
                    double a = Math.toRadians(-80 + 155 * u);
                    float dx = (float) (fwx * Math.cos(a) - rtx * Math.sin(a)), dz = (float) (fwz * Math.cos(a) - rtz * Math.sin(a));
                    float h = 0.55f - 1.0f * u + 0.18f * (float) Math.sin(Math.PI * u);
                    float rOut = 1.72f + jag * 2f, rIn = rOut - 0.62f * w * taper * (layer == 0 ? 1.6f : 1f);
                    if (layer == 2) rIn = rOut - 0.09f * w * taper;
                    nox = bx + dx * rOut;
                    noy = by + h;
                    noz = bz + dz * rOut;
                    nix = bx + dx * rIn;
                    niy = by + h * 0.82f;
                    niz = bz + dz * rIn;
                }
                int rgb = colorAt(style, along, seconds, c0, c1);
                float a = alpha * (float) Math.pow(along, 1.25) * taper * (layer == 0 ? 0.22f : layer == 2 ? 0.95f : 0.8f);
                int c = Fx.argb(layer == 2 ? Fx.mix(rgb, 0xFFFFFF, 0.75f) : rgb, a);
                if (has) {
                    // bright at the blade's edge, clear at the inner one
                    int inner0 = layer == 2 ? pc : pc & 0xFFFFFF | ((pc >>> 24) / 7) << 24, inner1 = layer == 2 ? c : c & 0xFFFFFF | ((c >>> 24) / 7) << 24;
                    p.quad(ix, iy, iz, ox, oy, oz, nox, noy, noz, nix, niy, niz, inner0, pc, c, inner1);
                }
                ix = nix;
                iy = niy;
                iz = niz;
                ox = nox;
                oy = noy;
                oz = noz;
                pc = c;
                pa = a;
                has = true;
                if (k == SEGMENTS) {
                    tipX = nox;
                    tipY = noy;
                    tipZ = noz;
                }
            }
        }
        p.layer(0);
        if (swinging && glow) p.glow(tipX, tipY, tipZ, 0.28f * w, colorAt(style, 1f, seconds, c0, c1), 0.5f * alpha);
        // a few sparks fly off the blade while it moves
        if (sparks && swinging && head < 0.97f && now - lastSpark >= 22) {
            lastSpark = now;
            java.util.Random r = Fx.random();
            int rgb = colorAt(style, 1f, seconds, c0, c1);
            int s = Fx.spawn(style == STORM ? Fx.ZAP : Fx.STREAK, p.cx + tipX, p.cy + tipY, p.cz + tipZ, (r.nextDouble() - 0.5) * 2.4, r.nextDouble() * 1.6, (r.nextDouble() - 0.5) * 2.4,
                    style == STORM ? 0.3f : 0.05f, 0.25f + r.nextFloat() * 0.2f, Fx.mix(rgb, 0xFFFFFF, 0.6f), rgb);
            Fx.tune(s, style == STORM ? 0f : 6f, 1.5f, 0f, 0f);
        }
        return pa >= 0f;
    }

    /** A weapon by the game's item id: a sword, an axe, a trident or a mace. */
    public static boolean weapon(String item) {
        return item != null && (item.endsWith("_sword") || item.endsWith("_axe") || item.equals("trident") || item.equals("mace"));
    }
}
