${head}

// Hammer Client motion blur: this frame mixed with the frames before it (kept in a persistent target).
uniform sampler2D InSampler;
uniform sampler2D PreviousSampler;

layout(std140) uniform MotionBlurConfig {
    float Strength;
};

${loc}in vec2 texCoord;

${loc}out vec4 fragColor;

void main() {
    vec4 current = texture(InSampler, texCoord);
    vec4 previous = texture(PreviousSampler, texCoord);
    // a fresh persistent target is cleared to transparent: the first frame is not mixed with black
    float amount = Strength * previous.a;
    fragColor = vec4(mix(current.rgb, previous.rgb, amount), 1.0);
}
