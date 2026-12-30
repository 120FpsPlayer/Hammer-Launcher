package pl.hammershop.client.legacy;

import java.nio.ByteBuffer;
import java.nio.FloatBuffer;
import net.minecraft.client.MinecraftClient;
import org.lwjgl.BufferUtils;
import org.lwjgl.opengl.GL11;
import org.lwjgl.opengl.GL13;
import org.lwjgl.opengl.GL20;
import org.lwjgl.opengl.GLContext;
import pl.hammershop.client.core.ColorGrade;
import pl.hammershop.client.core.Log;

/**
 * „Nasycenie kolorów” on 1.8.9: once the world and the hand are drawn, the picture is copied and drawn over itself through the numbers
 * of {@link ColorGrade}. Everything touched is put back as it was – the game keeps its own notes about OpenGL.
 */
public final class LegacyColors {
    private static final String FRAGMENT = """
            #version 110
            uniform sampler2D Picture;
            uniform vec3 Rows[3];
            void main() {
                vec3 c = texture2D(Picture, gl_TexCoord[0].xy).rgb;
                gl_FragColor = vec4(clamp(vec3(dot(c, Rows[0]), dot(c, Rows[1]), dot(c, Rows[2])), 0.0, 1.0), 1.0);
            }
            """;
    private static final int TEXTURE_0 = GL13.GL_TEXTURE0;

    private static boolean failed;
    private static int program, uRows, copy, copyW, copyH;
    private static final FloatBuffer ROWS = BufferUtils.createFloatBuffer(9);

    private LegacyColors() {
    }

    /** The world of this frame is drawn, the HUD not yet. */
    public static void world() {
        int percent = ColorGrade.saturation();
        if (failed || percent == 100) return;
        MinecraftClient mc = MinecraftClient.getInstance();
        if (mc.world == null) return;
        if (!GLContext.getCapabilities().OpenGL20) {
            failed = true;
            return;
        }
        int unit = GL11.glGetInteger(GL13.GL_ACTIVE_TEXTURE), used = GL11.glGetInteger(GL20.GL_CURRENT_PROGRAM), matrices = GL11.glGetInteger(GL11.GL_MATRIX_MODE);
        GL13.glActiveTexture(TEXTURE_0);
        int bound = GL11.glGetInteger(GL11.GL_TEXTURE_BINDING_2D);
        GL11.glPushAttrib(GL11.GL_ENABLE_BIT | GL11.GL_COLOR_BUFFER_BIT | GL11.GL_DEPTH_BUFFER_BIT | GL11.GL_CURRENT_BIT | GL11.GL_POLYGON_BIT);
        GL11.glMatrixMode(GL11.GL_PROJECTION);
        GL11.glPushMatrix();
        GL11.glLoadIdentity();
        GL11.glMatrixMode(GL11.GL_MODELVIEW);
        GL11.glPushMatrix();
        GL11.glLoadIdentity();
        try {
            if (program == 0) prepare();
            int w = mc.width, h = mc.height;
            GL11.glBindTexture(GL11.GL_TEXTURE_2D, copy);
            if (copyW != w || copyH != h) {
                GL11.glTexParameteri(GL11.GL_TEXTURE_2D, GL11.GL_TEXTURE_MIN_FILTER, GL11.GL_NEAREST);
                GL11.glTexParameteri(GL11.GL_TEXTURE_2D, GL11.GL_TEXTURE_MAG_FILTER, GL11.GL_NEAREST);
                GL11.glTexImage2D(GL11.GL_TEXTURE_2D, 0, GL11.GL_RGBA8, w, h, 0, GL11.GL_RGBA, GL11.GL_UNSIGNED_BYTE, (ByteBuffer) null);
                copyW = w;
                copyH = h;
            }
            GL11.glCopyTexSubImage2D(GL11.GL_TEXTURE_2D, 0, 0, 0, 0, 0, w, h);
            for (int off : new int[] {GL11.GL_BLEND, GL11.GL_DEPTH_TEST, GL11.GL_CULL_FACE, GL11.GL_ALPHA_TEST, GL11.GL_FOG, GL11.GL_LIGHTING, GL11.GL_SCISSOR_TEST}) GL11.glDisable(off);
            GL11.glEnable(GL11.GL_TEXTURE_2D);
            GL11.glDepthMask(false);
            GL11.glColorMask(true, true, true, false);
            GL20.glUseProgram(program);
            float[] m = ColorGrade.saturation(percent);
            ROWS.clear();
            ROWS.put(m, 0, 9).flip();
            GL20.glUniform3(uRows, ROWS);
            GL11.glBegin(GL11.GL_QUADS);
            corner(0, 0);
            corner(1, 0);
            corner(1, 1);
            corner(0, 1);
            GL11.glEnd();
        } catch (RuntimeException | LinkageError e) {
            failed = true;
            Log.warn("Kolory gry zostają bez zmian – nie udało się ich przerysować", e);
        } finally {
            GL20.glUseProgram(used);
            GL11.glMatrixMode(GL11.GL_PROJECTION);
            GL11.glPopMatrix();
            GL11.glMatrixMode(GL11.GL_MODELVIEW);
            GL11.glPopMatrix();
            GL11.glMatrixMode(matrices);
            GL11.glPopAttrib();
            GL11.glBindTexture(GL11.GL_TEXTURE_2D, bound);
            GL13.glActiveTexture(unit);
        }
    }

    private static void corner(float x, float y) {
        GL11.glTexCoord2f(x, y);
        GL11.glVertex2f(x * 2 - 1, y * 2 - 1);
    }

    private static void prepare() {
        int f = GL20.glCreateShader(GL20.GL_FRAGMENT_SHADER);
        GL20.glShaderSource(f, FRAGMENT);
        GL20.glCompileShader(f);
        if (GL20.glGetShaderi(f, GL20.GL_COMPILE_STATUS) == 0) throw new IllegalStateException(GL20.glGetShaderInfoLog(f, 2000));
        int p = GL20.glCreateProgram();
        GL20.glAttachShader(p, f);
        GL20.glLinkProgram(p);
        GL20.glDeleteShader(f);
        if (GL20.glGetProgrami(p, GL20.GL_LINK_STATUS) == 0) throw new IllegalStateException(GL20.glGetProgramInfoLog(p, 2000));
        GL20.glUseProgram(p);
        GL20.glUniform1i(GL20.glGetUniformLocation(p, "Picture"), 0);
        uRows = GL20.glGetUniformLocation(p, "Rows");
        copy = GL11.glGenTextures();
        program = p;
    }
}
