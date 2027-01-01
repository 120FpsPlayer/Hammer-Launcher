package pl.hammershop.client.fabric;

//#if MC < 1.21.6

/**
 * The world's picture brought to the size of the window ({@link WorldScale}) – the same sums as in
 * assets/hammerclient/shaders/post/world.fsh, which the game itself compiles from 1.21.6 on; the why of them stands there.
 */
final class WorldShader {
    static final String FRAGMENT = """

            uniform sampler2D Picture;
            uniform float Sharp;
            in vec2 at;
            out vec4 color;

            void main() {
                vec2 size = vec2(textureSize(Picture, 0));
                vec2 across = vec2(length(vec2(dFdx(at.x), dFdy(at.x))), length(vec2(dFdx(at.y), dFdy(at.y))));
                if (across.x * size.x > 1.001) {
                    vec3 sum = vec3(0.0);
                    for (int y = 0; y < 2; y++) for (int x = 0; x < 2; x++) sum += texture(Picture, at + (vec2(float(x), float(y)) - 0.5) * 0.5 * across).rgb;
                    color = vec4(sum * 0.25, 1.0);
                    return;
                }
                vec2 one = 0.5 / size;
                vec3 m = texture(Picture, at).rgb;
                vec3 a = texture(Picture, at - vec2(0.0, one.y)).rgb, b = texture(Picture, at + vec2(0.0, one.y)).rgb;
                vec3 c = texture(Picture, at - vec2(one.x, 0.0)).rgb, d = texture(Picture, at + vec2(one.x, 0.0)).rgb;
                vec3 low = min(m, min(min(a, b), min(c, d))), high = max(m, max(max(a, b), max(c, d)));
                vec3 room = sqrt(clamp(min(low, 1.0 - high) / max(high, 1e-4), 0.0, 1.0));
                vec3 k = -room * Sharp * 0.18;
                color = vec4(clamp((m + k * (a + b + c + d)) / (1.0 + 4.0 * k), 0.0, 1.0), 1.0);
            }
            """;

    private WorldShader() {
    }
}
//#endif
