package pl.hammershop.client.core;

import pl.hammershop.client.api.Game;
import pl.hammershop.client.api.Platform;
import pl.hammershop.client.module.Modules;

/**
 * „Tryb foto”: the camera leaves your eyes and circles your character – the angle with the mouse, the distance with
 * the wheel – while the HUD is hidden, so you can frame a picture of yourself (also in the middle of an emote). It is
 * the game's own third-person camera: it stays within a few blocks of you and never goes through a block, so it shows
 * nothing a player could not see by pressing F5.
 */
public final class PhotoMode {
    /** The colour filters, in the order of the module's choice ("option.&lt;id&gt;"); the first one is no filter. */
    public static final String[] FILTERS = {"photo_none", "photo_vivid", "photo_warm", "photo_cool", "photo_sepia", "photo_mono"};
    public static final float MIN_DISTANCE = 1.5f, MAX_DISTANCE = 8f;
    public static final float MAX_ROLL = 45f;
    /** Frames drawn without our panel before the picture is taken (the game draws a frame behind). */
    static final int CLEAN_FRAMES = 3;

    private boolean active;
    private float yaw;
    private float pitch;
    private float roll;
    private int cameraBefore;
    private boolean hudBefore;
    private int filterShown;
    private boolean shotWanted;
    private int cleanFrames;
    private long shotAt;
    private String shotMessage;

    public boolean active() {
        return active;
    }

    /** Into photo mode: third person, the HUD away, the camera in front of the player looking back at them. */
    public void open(Platform p, Game g) {
        if (active) return;
        Arrival.cancel(p);
        if (Modules.freelook != null) Modules.freelook.onDisable(); // it would put the camera back in the middle of ours
        cameraBefore = p.cameraMode();
        hudBefore = p.hudHidden();
        yaw = g.yaw() + 155f;
        pitch = 12f;
        roll = 0f;
        filterShown = 0;
        shotWanted = false;
        shotMessage = null;
        shotAt = 0;
        active = true;
        p.setCameraMode(1);
        p.setHudHidden(true);
    }

    /** Out again: the camera, the HUD and the colours as they were. */
    public void close(Platform p) {
        if (!active) return;
        active = false;
        shotWanted = false;
        if (filterShown != 0) p.photoFilter(0);
        filterShown = 0;
        p.setHudHidden(hudBefore);
        p.setCameraMode(cameraBefore);
    }

    /** 20 times per second: keeps the camera ours, shows the picked filter and takes the picture once the panel is gone. */
    public void tick(Platform p, int filter) {
        if (!active) return;
        if (!p.game().inWorld()) {
            close(p);
            return;
        }
        if (p.cameraMode() != 1) p.setCameraMode(1);
        if (filter != filterShown) {
            p.photoFilter(filter);
            filterShown = filter;
        }
        if (shotWanted && cleanFrames >= CLEAN_FRAMES) {
            shotWanted = false;
            shotAt = System.currentTimeMillis();
            p.screenshot(message -> shotMessage = message);
        }
    }

    /** The mouse was dragged by this much (UI units). */
    public void turn(float dx, float dy) {
        yaw += dx * 0.4f;
        pitch = Math.max(-89f, Math.min(89f, pitch + dy * 0.3f));
    }

    public float yaw() {
        return yaw;
    }

    public float pitch() {
        return pitch;
    }

    /** The camera's tilt to the side, degrees. */
    public float roll() {
        return roll;
    }

    public void setRoll(float degrees) {
        roll = Math.max(-MAX_ROLL, Math.min(MAX_ROLL, degrees));
    }

    /** Take the picture as soon as a few frames were drawn without the panel. */
    public void shoot() {
        if (!active || shotWanted) return;
        shotWanted = true;
        cleanFrames = 0;
        shotMessage = null;
    }

    /** The panel must not be drawn this frame: a picture is about to be taken. */
    public boolean hidingPanel() {
        return shotWanted;
    }

    /** A frame was drawn without the panel. */
    public void cleanFrame() {
        if (shotWanted) cleanFrames++;
    }

    /** Milliseconds since the last picture was taken, or -1. */
    public long sinceShot() {
        return shotAt == 0 ? -1 : System.currentTimeMillis() - shotAt;
    }

    /** What the game said about the last picture ("Zapisano zrzut ekranu jako …"), or null. */
    public String shotMessage() {
        return shotMessage;
    }

    // ───────────── the filters' colours ─────────────

    private static final float[] GRAY = {0.3f, 0.59f, 0.11f}; // how bright each colour looks to the eye

    private static float[][] saturation(float s) {
        float[][] m = new float[3][3];
        for (int r = 0; r < 3; r++) for (int c = 0; c < 3; c++) m[r][c] = (r == c ? s : 0f) + (1f - s) * GRAY[c];
        return m;
    }

    private static float[][] times(float[][] a, float[][] b) {
        float[][] m = new float[3][3];
        for (int r = 0; r < 3; r++) for (int c = 0; c < 3; c++) for (int k = 0; k < 3; k++) m[r][c] += a[r][k] * b[k][c];
        return m;
    }

    private static float[][] tint(float r, float g, float b, float saturation) {
        return times(new float[][] {{r, 0, 0}, {0, g, 0}, {0, 0, b}}, saturation(saturation));
    }

    /**
     * What filter `index` does to a colour: the rows give the new red, green and blue from the old ones. The effect
     * files (post_effect/photo_*.json, written by tools/gen_photo_filters.py) hold exactly these numbers – a test
     * keeps the two equal.
     */
    public static float[][] look(int index) {
        return switch (FILTERS[index]) {
            case "photo_vivid" -> saturation(1.4f);
            case "photo_warm" -> tint(1.10f, 1.01f, 0.84f, 1.12f);
            case "photo_cool" -> tint(0.86f, 1.0f, 1.14f, 1.06f);
            case "photo_sepia" -> {
                float[][] sepia = {{0.393f, 0.769f, 0.189f}, {0.349f, 0.686f, 0.168f}, {0.272f, 0.534f, 0.131f}};
                float[][] m = new float[3][3];
                for (int r = 0; r < 3; r++) for (int c = 0; c < 3; c++) m[r][c] = 0.86f * sepia[r][c] + (r == c ? 0.10f : 0f);
                yield m;
            }
            case "photo_mono" -> saturation(0f);
            default -> saturation(1f);
        };
    }

    /** A colour (0–1 each) through filter `index`, as the shader of the effect files does it (kept within 0–1). */
    public static float[] through(int index, float[] rgb) {
        float[][] rows = look(index);
        float[] o = new float[3];
        for (int r = 0; r < 3; r++) o[r] = Math.max(0f, Math.min(1f, rows[r][0] * rgb[0] + rows[r][1] * rgb[1] + rows[r][2] * rgb[2]));
        return o;
    }
}
