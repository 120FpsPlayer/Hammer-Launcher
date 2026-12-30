package pl.hammershop.client.fabric;

//#if MC < 1.21.6

import org.lwjgl.opengl.GL;
import org.lwjgl.opengl.GL11;
import org.lwjgl.opengl.GL13;
import org.lwjgl.opengl.GL15;
import org.lwjgl.opengl.GL20;
import org.lwjgl.opengl.GL30;
import org.lwjgl.opengl.GL33;

/**
 * Before 1.21.6 our own passes over the picture ({@link GlassBlur}, {@link ColorPass}) are plain OpenGL. The game keeps its own notes
 * about what is bound and switched on, so everything touched is read first and put back at the end.
 */
final class GlState implements AutoCloseable {
    private static final int[] SWITCHES = {GL11.GL_BLEND, GL11.GL_DEPTH_TEST, GL11.GL_CULL_FACE, GL11.GL_SCISSOR_TEST, GL11.GL_STENCIL_TEST};

    private final int fbDraw = GL11.glGetInteger(GL30.GL_DRAW_FRAMEBUFFER_BINDING), fbRead = GL11.glGetInteger(GL30.GL_READ_FRAMEBUFFER_BINDING);
    private final int program = GL11.glGetInteger(GL20.GL_CURRENT_PROGRAM), array = GL11.glGetInteger(GL30.GL_VERTEX_ARRAY_BINDING), buffer = GL11.glGetInteger(GL15.GL_ARRAY_BUFFER_BINDING);
    private final int unit = GL11.glGetInteger(GL13.GL_ACTIVE_TEXTURE), bound, sampler;
    private final int[] view = new int[4], mask = new int[4];
    private final boolean[] on = new boolean[SWITCHES.length];

    /** False where the card has no OpenGL 3.0: nothing of this may be called there. */
    static boolean possible() {
        return GL.getCapabilities().OpenGL30;
    }

    /** From now on texture unit 0 is ours, nothing is blended, tested or cut, and every colour is written. */
    GlState() {
        GL13.glActiveTexture(GL13.GL_TEXTURE0);
        bound = GL11.glGetInteger(GL11.GL_TEXTURE_BINDING_2D);
        sampler = GL.getCapabilities().OpenGL33 ? GL11.glGetInteger(GL33.GL_SAMPLER_BINDING) : 0;
        GL11.glGetIntegerv(GL11.GL_VIEWPORT, view);
        GL11.glGetIntegerv(GL11.GL_COLOR_WRITEMASK, mask);
        for (int i = 0; i < on.length; i++) {
            on[i] = GL11.glIsEnabled(SWITCHES[i]);
            if (on[i]) GL11.glDisable(SWITCHES[i]);
        }
        if (sampler != 0) GL33.glBindSampler(0, 0);
        GL11.glColorMask(true, true, true, true);
    }

    @Override
    public void close() {
        for (int i = 0; i < on.length; i++) if (on[i]) GL11.glEnable(SWITCHES[i]);
        GL11.glColorMask(mask[0] != 0, mask[1] != 0, mask[2] != 0, mask[3] != 0);
        GL11.glViewport(view[0], view[1], view[2], view[3]);
        GL11.glBindTexture(GL11.GL_TEXTURE_2D, bound);
        if (sampler != 0) GL33.glBindSampler(0, sampler);
        GL13.glActiveTexture(unit);
        GL30.glBindVertexArray(array);
        GL15.glBindBuffer(GL15.GL_ARRAY_BUFFER, buffer);
        GL20.glUseProgram(program);
        GL30.glBindFramebuffer(GL30.GL_READ_FRAMEBUFFER, fbRead);
        GL30.glBindFramebuffer(GL30.GL_DRAW_FRAMEBUFFER, fbDraw);
    }

    /** A program of a vertex and a fragment shader; the corners of a triangle go in as "Corner", "color" comes out. */
    static int program(String vertex, String fragment) {
        String version = "#version " + (GL.getCapabilities().OpenGL32 ? "150" : "130");
        int v = shader(GL20.GL_VERTEX_SHADER, version + vertex), f = shader(GL20.GL_FRAGMENT_SHADER, version + fragment);
        int p = GL20.glCreateProgram();
        GL20.glAttachShader(p, v);
        GL20.glAttachShader(p, f);
        GL20.glBindAttribLocation(p, 0, "Corner");
        GL30.glBindFragDataLocation(p, 0, "color");
        GL20.glLinkProgram(p);
        GL20.glDeleteShader(v);
        GL20.glDeleteShader(f);
        if (GL20.glGetProgrami(p, GL20.GL_LINK_STATUS) == 0) throw new IllegalStateException(GL20.glGetProgramInfoLog(p, 2000));
        return p;
    }

    private static int shader(int kind, String source) {
        int id = GL20.glCreateShader(kind);
        GL20.glShaderSource(id, source);
        GL20.glCompileShader(id);
        if (GL20.glGetShaderi(id, GL20.GL_COMPILE_STATUS) == 0) throw new IllegalStateException(GL20.glGetShaderInfoLog(id, 2000));
        return id;
    }

    private static int vertexArray;

    /** One triangle over the whole picture. */
    static void triangle() {
        if (vertexArray == 0) {
            vertexArray = GL30.glGenVertexArrays();
            GL30.glBindVertexArray(vertexArray);
            GL15.glBindBuffer(GL15.GL_ARRAY_BUFFER, GL15.glGenBuffers());
            GL15.glBufferData(GL15.GL_ARRAY_BUFFER, new float[] {-1, -1, 3, -1, -1, 3}, GL15.GL_STATIC_DRAW);
            GL20.glEnableVertexAttribArray(0);
            GL20.glVertexAttribPointer(0, 2, GL11.GL_FLOAT, false, 0, 0L);
        }
        GL30.glBindVertexArray(vertexArray);
        GL11.glDrawArrays(GL11.GL_TRIANGLES, 0, 3);
    }

    /** The texture the game's own picture is in. */
    static int frame(com.mojang.blaze3d.pipeline.RenderTarget main) {
        //#if MC >= 1.21.5
        return ((com.mojang.blaze3d.opengl.GlTexture) main.getColorTexture()).glId();
        //#else
        return main.getColorTextureId();
        //#endif
    }
}
//#endif
