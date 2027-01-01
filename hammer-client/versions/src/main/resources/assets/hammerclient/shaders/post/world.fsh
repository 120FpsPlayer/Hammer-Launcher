${head}

// Hammer Client „Rozdzielczość świata” (WorldScale): the world's picture brought to the size of the window.
// Smaller than the window: a smooth sample and four around it, half a pixel of the small picture away – the edges get back what
// stretching took from them, as strongly as the contrast there allows (no rims of light round a dark leaf before the sky).
// Larger than the window: the mean of all the pixels that fall into one.
uniform sampler2D InSampler;

${loc}in vec2 texCoord;

${loc}out vec4 fragColor;

void main() {
    vec2 size = vec2(textureSize(InSampler, 0));
    vec2 across = vec2(length(vec2(dFdx(texCoord.x), dFdy(texCoord.x))), length(vec2(dFdx(texCoord.y), dFdy(texCoord.y))));
    if (across.x * size.x > 1.001) {
        vec3 sum = vec3(0.0);
        for (int y = 0; y < 2; y++) {
            for (int x = 0; x < 2; x++) {
                sum += texture(InSampler, texCoord + (vec2(float(x), float(y)) - 0.5) * 0.5 * across).rgb;
            }
        }
        fragColor = vec4(sum * 0.25, 1.0);
        return;
    }
    vec2 one = 0.5 / size;
    vec3 m = texture(InSampler, texCoord).rgb;
    vec3 a = texture(InSampler, texCoord - vec2(0.0, one.y)).rgb;
    vec3 b = texture(InSampler, texCoord + vec2(0.0, one.y)).rgb;
    vec3 c = texture(InSampler, texCoord - vec2(one.x, 0.0)).rgb;
    vec3 d = texture(InSampler, texCoord + vec2(one.x, 0.0)).rgb;
    vec3 low = min(m, min(min(a, b), min(c, d)));
    vec3 high = max(m, max(max(a, b), max(c, d)));
    vec3 room = sqrt(clamp(min(low, 1.0 - high) / max(high, 1e-4), 0.0, 1.0));
    // (0.18: at three quarters of the size the edges come out as sharp as in a picture drawn in full – measured on a village of 26.4.1)
    vec3 k = -room * SHARP * 0.18;
    fragColor = vec4(clamp((m + k * (a + b + c + d)) / (1.0 + 4.0 * k), 0.0, 1.0), 1.0);
}
