package pl.hammershop.client.fabric;

//#if MC < 1.21.6

import net.minecraft.client.Minecraft;
import org.lwjgl.opengl.GL11;
import org.lwjgl.opengl.GL20;
import org.lwjgl.opengl.GL30;
import pl.hammershop.client.core.Log;

/**
 * The picture of the world through the fourteen numbers of {@link pl.hammershop.client.core.ColorGrade} – „Filtr kolorów”, „Nasycenie
 * kolorów” and photo mode's filters on the game versions before 1.21.6; newer ones run the same shader as a post effect of the
 * game's own kind (assets/hammerclient/shaders/post/grade.fsh). When it fails – once – the colours stay the game's until it is closed.
 */
final class ColorPass {
    private static final String VERTEX = """

            in vec2 Corner;
            out vec2 at;

            void main() {
                at = Corner * 0.5 + 0.5;
                gl_Position = vec4(Corner, 0.0, 1.0);
            }
            """;
    private static final String FRAGMENT = """

            uniform sampler2D Picture;
            uniform vec3 Rows[4]; // red, green, blue, the lift
            uniform vec2 Shape; // contrast, vignette
            in vec2 at;
            out vec4 color;

            void main() {
                vec3 c = texture(Picture, at).rgb;
                c = vec3(dot(c, Rows[0]), dot(c, Rows[1]), dot(c, Rows[2])) + Rows[3];
                c = (c - 0.5) * Shape.x + 0.5;
                vec2 d = at - 0.5;
                c *= 1.0 - Shape.y * smoothstep(0.18, 0.75, dot(d, d) * 2.0);
                color = vec4(clamp(c, 0.0, 1.0), 1.0);
            }
            """;

    private static boolean failed;
    private static int program, uRows, uShape;
    /** A copy of the picture to read while it is drawn over, and a buffer that writes into the game's own. */
    private static int copy, copyW, copyH, buffer;

    private ColorPass() {
    }

    static boolean works() {
        return !failed;
    }

    static void draw(float[] m) {
        if (failed) return;
        if (!GlState.possible()) {
            failed = true;
            return;
        }
        com.mojang.blaze3d.pipeline.RenderTarget main = Minecraft.getInstance().getMainRenderTarget();
        int w = main.width, h = main.height;
        try (GlState state = new GlState()) {
            if (program == 0) {
                int p = GlState.program(VERTEX, FRAGMENT);
                GL20.glUseProgram(p);
                GL20.glUniform1i(GL20.glGetUniformLocation(p, "Picture"), 0);
                uRows = GL20.glGetUniformLocation(p, "Rows");
                uShape = GL20.glGetUniformLocation(p, "Shape");
                buffer = GL30.glGenFramebuffers();
                copy = GL11.glGenTextures();
                program = p;
            }
            GL11.glBindTexture(GL11.GL_TEXTURE_2D, copy);
            if (copyW != w || copyH != h) {
                GL11.glTexParameteri(GL11.GL_TEXTURE_2D, GL11.GL_TEXTURE_MIN_FILTER, GL11.GL_NEAREST);
                GL11.glTexParameteri(GL11.GL_TEXTURE_2D, GL11.GL_TEXTURE_MAG_FILTER, GL11.GL_NEAREST);
                GL11.glTexParameteri(GL11.GL_TEXTURE_2D, 33085, 0); // GL_TEXTURE_MAX_LEVEL: no mip-maps
                GL11.glTexImage2D(GL11.GL_TEXTURE_2D, 0, GL11.GL_RGBA8, w, h, 0, GL11.GL_RGBA, GL11.GL_UNSIGNED_BYTE, (java.nio.ByteBuffer) null);
                copyW = w;
                copyH = h;
            }
            // (the game makes a new picture when the window changes its size: it is hung in every time)
            GL30.glBindFramebuffer(GL30.GL_FRAMEBUFFER, buffer);
            GL30.glFramebufferTexture2D(GL30.GL_FRAMEBUFFER, GL30.GL_COLOR_ATTACHMENT0, GL11.GL_TEXTURE_2D, GlState.frame(main), 0);
            int ok = GL30.glCheckFramebufferStatus(GL30.GL_FRAMEBUFFER);
            if (ok != GL30.GL_FRAMEBUFFER_COMPLETE) throw new IllegalStateException("bufor: " + ok);
            GL11.glCopyTexSubImage2D(GL11.GL_TEXTURE_2D, 0, 0, 0, 0, 0, w, h);
            GL11.glViewport(0, 0, w, h);
            GL20.glUseProgram(program);
            GL20.glUniform3fv(uRows, java.util.Arrays.copyOf(m, 12));
            GL20.glUniform2f(uShape, m[12], m[13]);
            GlState.triangle();
        } catch (RuntimeException | LinkageError e) {
            failed = true;
            Log.warn("Kolory gry zostają bez zmian – nie udało się ich przerysować", e);
        }
    }
}
//#endif
