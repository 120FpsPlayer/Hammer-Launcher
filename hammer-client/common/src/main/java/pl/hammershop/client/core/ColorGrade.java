package pl.hammershop.client.core;

import java.util.Locale;

/**
 * „Filtr kolorów”: the whole picture of the world through a colour look – black and white, sepia, vivid, cold, warm,
 * dreamy, neon … – at a strength of 25, 50, 75 or 100 %. Each look is a 3×3 colour matrix, a lift (added to every
 * pixel), a contrast and a vignette; the game versions that can run it (the same post effect pipeline as photo mode's
 * filters, from 1.21.8) have one small effect file per look and strength (assets/hammerclient/post_effect/
 * grade_&lt;name&gt;_&lt;step&gt;.json, written from {@link #json} by ./gradlew :common:gradeEffects – a test keeps them equal).
 */
public final class ColorGrade {
    public static final String[] FILTERS = {"grade_vivid", "grade_warm", "grade_cold", "grade_mono", "grade_noir", "grade_sepia", "grade_dream", "grade_neon", "grade_film",
            "grade_ember", "grade_deep", "grade_violet"};
    /** Strengths: step 1 = 25 % … step 4 = 100 %. */
    public static final int STEPS = 4;
    private static final float[] GRAY = {0.3f, 0.59f, 0.11f};

    private ColorGrade() {
    }

    public static int index(String id) {
        for (int i = 0; i < FILTERS.length; i++) if (FILTERS[i].equals(id)) return i;
        return -1;
    }

    /** Rows of the matrix (9), the lift (3), the contrast and the vignette of a look at full strength. */
    static float[] full(int filter) {
        return switch (FILTERS[Math.max(0, Math.min(FILTERS.length - 1, filter))]) {
            case "grade_vivid" -> look(1.45f, 1f, 1f, 1f, 0f, 0f, 0f, 1.08f, 0f);
            case "grade_warm" -> look(1.1f, 1.12f, 1.02f, 0.82f, 0.02f, 0.01f, 0f, 1.03f, 0.1f);
            case "grade_cold" -> look(1.05f, 0.86f, 1f, 1.16f, 0f, 0.005f, 0.02f, 1.03f, 0.1f);
            case "grade_mono" -> look(0f, 1f, 1f, 1f, 0f, 0f, 0f, 1.06f, 0f);
            case "grade_noir" -> look(0f, 1.05f, 1.05f, 1.05f, -0.03f, -0.03f, -0.03f, 1.38f, 0.6f);
            case "grade_sepia" -> sepia();
            case "grade_dream" -> look(0.82f, 1.05f, 0.98f, 1.08f, 0.07f, 0.05f, 0.09f, 0.9f, 0.2f);
            case "grade_neon" -> look(1.7f, 1.06f, 0.96f, 1.14f, -0.03f, -0.04f, -0.01f, 1.2f, 0.3f);
            case "grade_film" -> look(0.7f, 1.05f, 1f, 0.9f, 0.05f, 0.04f, 0.02f, 0.92f, 0.42f);
            case "grade_ember" -> look(1.15f, 1.2f, 0.92f, 0.7f, 0.02f, 0f, -0.02f, 1.1f, 0.32f);
            case "grade_deep" -> look(0.95f, 0.72f, 1f, 1.18f, 0f, 0.01f, 0.04f, 1.04f, 0.36f);
            default -> look(1.1f, 1.02f, 0.86f, 1.2f, 0.02f, 0f, 0.05f, 1.05f, 0.3f); // grade_violet
        };
    }

    /** Saturation `s` (0 grey, 1 as it is), then each colour times (r, g, b); lift, contrast, vignette. */
    private static float[] look(float s, float r, float g, float b, float lr, float lg, float lb, float contrast, float vignette) {
        float[] k = {r, g, b};
        float[] out = new float[14];
        for (int row = 0; row < 3; row++) {
            for (int c = 0; c < 3; c++) out[row * 3 + c] = k[row] * ((row == c ? s : 0f) + (1f - s) * GRAY[c]);
        }
        out[9] = lr;
        out[10] = lg;
        out[11] = lb;
        out[12] = contrast;
        out[13] = vignette;
        return out;
    }

    private static float[] sepia() {
        float[] s = {0.393f, 0.769f, 0.189f, 0.349f, 0.686f, 0.168f, 0.272f, 0.534f, 0.131f};
        float[] out = new float[14];
        for (int i = 0; i < 9; i++) out[i] = 0.86f * s[i] + (i % 4 == 0 ? 0.10f : 0f);
        out[12] = 1.02f;
        out[13] = 0.28f;
        return out;
    }

    /** A look at strength `step` (1 … {@link #STEPS}): the picture as it is mixed with the full look. */
    public static float[] at(int filter, int step) {
        float k = Math.max(1, Math.min(STEPS, step)) / (float) STEPS;
        float[] f = full(filter), out = new float[14];
        for (int i = 0; i < 9; i++) out[i] = (i % 4 == 0 ? 1f - k : 0f) + f[i] * k;
        for (int i = 9; i < 12; i++) out[i] = f[i] * k;
        out[12] = 1f + (f[12] - 1f) * k;
        out[13] = f[13] * k;
        return out;
    }

    /** What the shader does to a colour in the middle of the screen (the vignette darkens the corners only). */
    public static float[] through(int filter, int step, float[] rgb) {
        float[] m = at(filter, step), out = new float[3];
        for (int r = 0; r < 3; r++) {
            float v = m[r * 3] * rgb[0] + m[r * 3 + 1] * rgb[1] + m[r * 3 + 2] * rgb[2] + m[9 + r];
            v = (v - 0.5f) * m[12] + 0.5f;
            out[r] = Math.max(0f, Math.min(1f, v));
        }
        return out;
    }

    /** The step 1 … {@link #STEPS} for a strength in percent. */
    public static int step(float percent) {
        return Math.max(1, Math.min(STEPS, Math.round(percent / (100f / STEPS))));
    }

    /** The effect's name ("grade_noir_4"). */
    public static String effect(int filter, int step) {
        return FILTERS[Math.max(0, Math.min(FILTERS.length - 1, filter))] + "_" + Math.max(1, Math.min(STEPS, step));
    }

    // ───────────── „Nasycenie kolorów” ─────────────

    /** The saturation goes from 0 (grey) over 100 (as the game draws it) to 200 % in steps of ten. */
    public static final int SAT_MAX = 200, SAT_STEP = 10;

    /** The nearest percent there is an effect for. */
    public static int percent(float saturation) {
        return Math.max(0, Math.min(SAT_MAX, Math.round(saturation / SAT_STEP) * SAT_STEP));
    }

    /** The fourteen numbers of a saturation: no lift, no contrast, no vignette – only the colours. */
    public static float[] saturation(int percent) {
        return look(percent / 100f, 1f, 1f, 1f, 0f, 0f, 0f, 1f, 0f);
    }

    /** The effect's name ("saturation_140"). */
    public static String satEffect(int percent) {
        return "saturation_" + percent;
    }

    /** The saturation to show now in percent, 100 = nothing to do. */
    public static int saturation() {
        pl.hammershop.client.module.feature.Visuals.Saturation m = pl.hammershop.client.module.Modules.saturation;
        return m == null || !m.enabled() ? 100 : m.percent();
    }

    // ───────────── the filter of this moment ─────────────

    private static volatile String active;

    /** The numbers of an effect by its name ("grade_noir_4") – for the game versions where we draw it ourselves. */
    public static float[] byName(String effect) {
        int cut = effect.lastIndexOf('_');
        return at(index(effect.substring(0, cut)), Integer.parseInt(effect.substring(cut + 1)));
    }

    /** Photo mode's filter as the same fourteen numbers. */
    public static float[] of(float[][] rows) {
        float[] out = new float[14];
        for (int i = 0; i < 9; i++) out[i] = rows[i / 3][i % 3];
        out[12] = 1f;
        return out;
    }

    /** The effect to run now ("grade_noir_4"), or null – set by the module every tick. */
    public static String active() {
        return active;
    }

    public static void active(String effect) {
        active = effect;
    }

    // ───────────── the effect file ─────────────

    private static String vec(String name, String type, float... v) {
        StringBuilder b = new StringBuilder("          {\n            \"name\": \"" + name + "\",\n            \"type\": \"" + type + "\",\n            \"value\": [\n");
        for (int i = 0; i < v.length; i++) b.append("              ").append(String.format(Locale.ROOT, "%.5f", v[i]).replaceAll("0+$", "").replaceAll("\\.$", ".0")).append(i + 1 < v.length ? ",\n" : "\n");
        return b.append("            ]\n          }").toString();
    }

    /** The post effect file of a look at a strength (the placeholders are filled in by the build, like photo mode's). */
    public static String json(int filter, int step) {
        return json(at(filter, step));
    }

    /** The effect file of fourteen numbers. */
    public static String json(float[] m) {
        return "{\n  \"targets\": {\n    \"swap\": {}\n  },\n  \"passes\": [\n    {\n      \"vertex_shader\": \"${vertex}\",\n      \"fragment_shader\": \"hammerclient:post/grade\",\n"
                + "      \"inputs\": [\n        {\n          \"sampler_name\": \"In\",\n          \"target\": \"minecraft:main\"\n        }\n      ],\n      \"output\": \"swap\",\n"
                + "      \"uniforms\": {\n        \"GradeConfig\": [\n"
                + vec("Red", "vec3", m[0], m[1], m[2]) + ",\n" + vec("Green", "vec3", m[3], m[4], m[5]) + ",\n" + vec("Blue", "vec3", m[6], m[7], m[8]) + ",\n"
                + vec("Lift", "vec3", m[9], m[10], m[11]) + ",\n" + vec("Shape", "vec4", m[12], m[13], 0f, 0f) + "\n"
                + "        ]\n      }\n    },\n    {\n      \"vertex_shader\": \"${vertex}\",\n      \"fragment_shader\": \"minecraft:post/blit\",\n"
                + "      \"inputs\": [\n        {\n          \"sampler_name\": \"In\",\n          \"target\": \"swap\"\n        }\n      ],\n"
                + "      \"uniforms\": {\n        \"BlitConfig\": [\n" + vec("ColorModulate", "vec4", 1f, 1f, 1f, 1f) + "\n        ]\n      },\n"
                + "      \"output\": \"minecraft:main\"\n    }\n  ]\n}\n";
    }
}
