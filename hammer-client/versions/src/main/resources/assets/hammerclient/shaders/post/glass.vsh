#version 150

// Hammer Client, the glass (Minecraft 1.21.6 - 1.21.8 only): one quad over the whole target, whatever its size.
in vec4 Position;

out vec2 texCoord;

void main() {
    gl_Position = vec4(Position.xy * 2.0 - 1.0, 0.2, 1.0);
    texCoord = Position.xy;
}
