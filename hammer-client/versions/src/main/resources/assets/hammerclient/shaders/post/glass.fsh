${head}

// Hammer Client, the picture behind the glass (GlassBlur; the steps come from tools/gen_glass.py):
//   Mode 0 gathers the whole frame into a small picture, 1 halves it, 2 doubles it, 3 doubles it and sets the colours –
//   a little stronger, and the glare of snow and sky taken down so pale words read on them.
uniform sampler2D InSampler;

layout(std140) uniform SamplerInfo {
    vec2 OutSize;
    vec2 InSize;
};

layout(std140) uniform GlassConfig {
    float Mode;
    float Reach;
};

${loc}in vec2 texCoord;

${loc}out vec4 fragColor;

void main() {
    vec3 sum = vec3(0.0);
    if (Mode < 0.5) {
        vec2 cell = 1.0 / OutSize;
        for (int y = 0; y < 4; y++) {
            for (int x = 0; x < 4; x++) {
                sum += texture(InSampler, texCoord + (vec2(float(x), float(y)) - 1.5) * 0.25 * cell).rgb;
            }
        }
        sum /= 16.0;
    } else if (Mode < 1.5) {
        vec2 r = Reach / InSize;
        sum = texture(InSampler, texCoord).rgb * 4.0;
        sum += texture(InSampler, texCoord - r).rgb + texture(InSampler, texCoord + r).rgb;
        sum += texture(InSampler, texCoord + vec2(r.x, -r.y)).rgb + texture(InSampler, texCoord + vec2(-r.x, r.y)).rgb;
        sum /= 8.0;
    } else {
        vec2 r = 0.5 * Reach / InSize;
        sum = texture(InSampler, texCoord + vec2(-2.0 * r.x, 0.0)).rgb + texture(InSampler, texCoord + vec2(2.0 * r.x, 0.0)).rgb;
        sum += texture(InSampler, texCoord + vec2(0.0, -2.0 * r.y)).rgb + texture(InSampler, texCoord + vec2(0.0, 2.0 * r.y)).rgb;
        sum += 2.0 * (texture(InSampler, texCoord + r).rgb + texture(InSampler, texCoord - r).rgb);
        sum += 2.0 * (texture(InSampler, texCoord + vec2(r.x, -r.y)).rgb + texture(InSampler, texCoord + vec2(-r.x, r.y)).rgb);
        sum /= 12.0;
        if (Mode > 2.5) {
            float light = dot(sum, vec3(0.2126, 0.7152, 0.0722));
            float tone = light <= 0.42 ? 1.0 : (0.42 + (light - 0.42) * 0.52) / light;
            sum = clamp((vec3(light) + (sum - vec3(light)) * 1.42) * tone, 0.0, 1.0);
        }
    }
    fragColor = vec4(sum, 1.0);
}
