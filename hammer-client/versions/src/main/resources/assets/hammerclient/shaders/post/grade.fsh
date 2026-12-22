${head}

// Hammer Client „Filtr kolorów”: the picture through a colour matrix (one row per output colour), a lift, a contrast
// round middle grey and a vignette that darkens the corners.
uniform sampler2D InSampler;

layout(std140) uniform GradeConfig {
    vec3 Red;
    vec3 Green;
    vec3 Blue;
    vec3 Lift;
    vec4 Shape;
};

${loc}in vec2 texCoord;

${loc}out vec4 fragColor;

void main() {
    vec3 color = texture(InSampler, texCoord).rgb;
    color = vec3(dot(color, Red), dot(color, Green), dot(color, Blue)) + Lift;
    color = (color - 0.5) * Shape.x + 0.5;
    vec2 d = texCoord - 0.5;
    color *= 1.0 - Shape.y * smoothstep(0.18, 0.75, dot(d, d) * 2.0);
    fragColor = vec4(clamp(color, 0.0, 1.0), 1.0);
}
