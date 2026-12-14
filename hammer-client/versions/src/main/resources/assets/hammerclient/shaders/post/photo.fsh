${head}

// Hammer Client photo mode: the picture through a colour matrix (one row per output colour) – the filters.
uniform sampler2D InSampler;

layout(std140) uniform PhotoConfig {
    vec3 Red;
    vec3 Green;
    vec3 Blue;
};

${loc}in vec2 texCoord;

${loc}out vec4 fragColor;

void main() {
    vec3 color = texture(InSampler, texCoord).rgb;
    fragColor = vec4(clamp(vec3(dot(color, Red), dot(color, Green), dot(color, Blue)), 0.0, 1.0), 1.0);
}
