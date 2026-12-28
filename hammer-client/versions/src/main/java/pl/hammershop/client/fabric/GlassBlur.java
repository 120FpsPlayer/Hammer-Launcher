package pl.hammershop.client.fabric;

import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.resources.Identifier;
import pl.hammershop.client.core.Log;
import pl.hammershop.client.ui.Glass;
//#if MC < 1.21.6
import org.lwjgl.opengl.GL;
import org.lwjgl.opengl.GL11;
import org.lwjgl.opengl.GL13;
import org.lwjgl.opengl.GL14;
import org.lwjgl.opengl.GL15;
import org.lwjgl.opengl.GL20;
import org.lwjgl.opengl.GL30;
import org.lwjgl.opengl.GL33;
//#endif

/**
 * The blurred picture behind our glass ({@link Glass}): one small copy of the frame, blurred once and shared by every plate.
 * It is taken when the world is drawn and the HUD is not yet ({@link #world}); a screen of ours takes it once more when
 * its own background is there ({@link #behind}), so the picture of a menu and the HUD lie behind the glass too.
 *
 * The copy is {@link #W} × {@link #H}, whatever the window: the first pass gathers every pixel of the frame, then the picture is
 * halved and doubled again a few times (tools/gen_glass.py holds the steps), and the last pass makes the colours a little
 * stronger and takes the glare out of snow and sky, so pale words read on them.
 *
 * From 1.21.6 on this is a post effect of the game's own kind; before that a few draws of our own with OpenGL, everything
 * put back as it was found. When anything about it fails – once – the glass is only tinted until the game is closed.
 */
public final class GlassBlur {
    static final String TEXTURE = "glass_behind";
    static final int W = 480, H = 270;
    /** Per strength 1 … 10: how many times the picture is halved, and how far the samples reach. The same as in tools/gen_glass.py. */
    private static final float[][] STEPS = {
            {1, 0.65f}, {1, 1.1f}, {1, 1.55f}, {2, 0.9f}, {2, 1.1f}, {2, 1.3f}, {2, 1.5f}, {3, 0.92f}, {3, 1.16f}, {3, 1.5f},
    };

    private static boolean failed;
    /** Frames since glass was last drawn: nobody looks, nothing is made. */
    private static int idle = 100;
    /** The picture is there and of this frame (or the one before). */
    private static boolean made;

    private GlassBlur() {
    }

    /** While the game loads there is no picture of what is behind (or only an old one): the glass is tinted. */
    static boolean loading;

    /** Glass is drawn now: the name of its picture, or null while there is none. */
    static String texture() {
        if (loading) return null; // (and none is made for it)
        idle = 0;
        return made && !failed ? TEXTURE : null;
    }

    /** The world (and the hand) of this frame is drawn, nothing of the HUD yet. */
    public static void world() {
        if (failed || !FabricPlatform.ready()) return;
        if (Minecraft.getInstance().level == null || Glass.blurStep() == 0 || ++idle > 3 && !(FabricPlatform.screen() instanceof BridgeScreen)) {
            made = false;
            return;
        }
        // The HUD's glass gets a new picture up to 70 times a second, not with every frame: at 200 or 300 FPS the blur took more
        // of the graphics card than the whole HUD, and nobody sees a blurred picture that is a hundredth of a second old.
        long now = System.nanoTime();
        if (made && now - taken < 14_000_000L && !(FabricPlatform.screen() instanceof BridgeScreen)) return;
        taken = now;
        make();
    }

    /** When the HUD's picture was last made. */
    private static long taken;

    private static void fail(String why, Throwable e) {
        failed = true;
        made = false;
        Log.warn("Szkło bez rozmycia tła – " + why, e);
    }

    //#if MC >= 1.21.6
    /** Our picture is wanted at the place where the game would blur the whole screen behind a menu. */
    private static boolean pending;
    private static net.minecraft.client.renderer.PostChain chain;

    /** What is drawn so far lies behind the glass from now on. */
    static void behind(GuiGraphicsExtractor g) {
        if (failed || Glass.blurStep() == 0) return;
        if (pending) return;
        try {
            g.blurBeforeThisStratum();
            pending = true;
        } catch (IllegalStateException e) {
            // the game (or another mod) blurs the screen itself in this frame: the glass shows the world alone
        }
    }

    /** The game is about to blur what was drawn so far – for us: true = done, it must not blur the screen. */
    public static boolean takeBehind() {
        if (!pending) return false;
        pending = false;
        if (!failed && Glass.blurStep() > 0) make();
        return true;
    }

    private static void make() {
        Minecraft mc = Minecraft.getInstance();
        try {
            net.minecraft.client.renderer.PostChain now = mc.getShaderManager().getPostChain(
                    Identifier.fromNamespaceAndPath("hammerclient", "glass_" + Glass.blurStep()), net.minecraft.client.renderer.LevelTargetBundle.MAIN_TARGETS);
            if (now == null) {
                fail("gra nie wczytała efektu", null); // the game logged why
                return;
            }
            //#if MC >= 26.2
            com.mojang.blaze3d.pipeline.RenderTarget main = mc.gameRenderer.mainRenderTarget();
            //#else
            com.mojang.blaze3d.pipeline.RenderTarget main = mc.getMainRenderTarget();
            //#endif
            now.process(main, ((pl.hammershop.client.fabric.mixin.GameRendererAccessor) mc.gameRenderer).hammer$resourcePool());
            chain = now;
            com.mojang.blaze3d.pipeline.RenderTarget target = target();
            made = target != null;
            //#if MC < 1.21.11
            if (target != null) target.setFilterMode(com.mojang.blaze3d.textures.FilterMode.LINEAR);
            //#endif
        } catch (RuntimeException | LinkageError e) {
            fail("efekt się nie udał", e);
        }
    }

    private static com.mojang.blaze3d.pipeline.RenderTarget target() {
        return chain == null ? null : ((pl.hammershop.client.fabric.mixin.PostChainAccessor) chain).hammer$persistentTargets().get(Identifier.fromNamespaceAndPath("hammerclient", "glass"));
    }

    /** The picture for the GUI's own drawing; null when it is gone (the game loads its resources again). */
    static net.minecraft.client.gui.render.TextureSetup setup() {
        com.mojang.blaze3d.pipeline.RenderTarget target = target();
        if (target == null || target.getColorTextureView() == null) {
            made = false;
            return null;
        }
        //#if MC >= 26.3
        return net.minecraft.client.gui.render.TextureSetup.singleTexture(target.getColorTextureView(),
                com.mojang.blaze3d.systems.RenderSystem.getSamplerCache().getClampToEdge(com.mojang.renderpearl.api.textures.FilterMode.LINEAR));
        //#elif MC >= 1.21.11
        return net.minecraft.client.gui.render.TextureSetup.singleTexture(target.getColorTextureView(),
                com.mojang.blaze3d.systems.RenderSystem.getSamplerCache().getClampToEdge(com.mojang.blaze3d.textures.FilterMode.LINEAR));
        //#else
        return net.minecraft.client.gui.render.TextureSetup.singleTexture(target.getColorTextureView());
        //#endif
    }
    //#else

    static void behind(GuiGraphicsExtractor g) {
        if (failed || Glass.blurStep() == 0) return;
        make();
    }

    public static boolean takeBehind() {
        return false;
    }

    // ───────────── with OpenGL ─────────────

    private static final int LEVELS = 4;
    private static int program;
    private static int uSize, uReach, uMode;
    private static int vertexArray, corners;
    /** The levels: [0] W × H (and the finished picture in [LEVELS]), then half of it, and again. */
    private static final int[] textures = new int[LEVELS + 1];
    private static final int[] buffers = new int[LEVELS + 1];

    private static final String HEAD = "#version ";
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
            uniform vec4 Size; // the picture read (width, height) and the one drawn
            uniform float Reach;
            uniform int Mode;
            in vec2 at;
            out vec4 color;

            void main() {
                vec3 sum = vec3(0.0);
                if (Mode == 0) {
                    // every pixel of the frame under this one: sixteen smooth samples
                    vec2 cell = 1.0 / Size.zw;
                    for (int y = 0; y < 4; y++) for (int x = 0; x < 4; x++) sum += texture(Picture, at + (vec2(float(x), float(y)) - 1.5) * 0.25 * cell).rgb;
                    sum /= 16.0;
                } else if (Mode == 1) {
                    vec2 r = Reach / Size.xy;
                    sum = texture(Picture, at).rgb * 4.0;
                    sum += texture(Picture, at - r).rgb + texture(Picture, at + r).rgb;
                    sum += texture(Picture, at + vec2(r.x, -r.y)).rgb + texture(Picture, at + vec2(-r.x, r.y)).rgb;
                    sum /= 8.0;
                } else {
                    vec2 r = 0.5 * Reach / Size.xy;
                    sum = texture(Picture, at + vec2(-2.0 * r.x, 0.0)).rgb + texture(Picture, at + vec2(2.0 * r.x, 0.0)).rgb;
                    sum += texture(Picture, at + vec2(0.0, -2.0 * r.y)).rgb + texture(Picture, at + vec2(0.0, 2.0 * r.y)).rgb;
                    sum += 2.0 * (texture(Picture, at + r).rgb + texture(Picture, at - r).rgb + texture(Picture, at + vec2(r.x, -r.y)).rgb + texture(Picture, at + vec2(-r.x, r.y)).rgb);
                    sum /= 12.0;
                    if (Mode == 3) {
                        float light = dot(sum, vec3(0.2126, 0.7152, 0.0722));
                        float tone = light <= 0.42 ? 1.0 : (0.42 + (light - 0.42) * 0.26) / light;
                        sum = clamp((light + (sum - light) * 1.42) * tone, 0.0, 1.0);
                    }
                }
                color = vec4(sum, 1.0);
            }
            """;

    /** Our picture as one of the game's textures (always smooth – the GUI would ask for hard pixels). */
    private static final class Picture extends net.minecraft.client.renderer.texture.AbstractTexture {
        //#if MC >= 1.21.5
        Picture() {
            texture = com.mojang.blaze3d.systems.RenderSystem.getDevice().createTexture("Hammer glass", com.mojang.blaze3d.textures.TextureFormat.RGBA8, W, H, 1);
        }

        int gl() {
            return ((com.mojang.blaze3d.opengl.GlTexture) texture).glId();
        }

        @Override
        public void setFilter(boolean blur, boolean mipmap) {
            super.setFilter(true, false);
        }
        //#else
        int gl() {
            return getId();
        }

        @Override
        public void setFilter(boolean blur, boolean mipmap) {
            super.setFilter(true, false);
        }
        //#endif

        //#if MC < 1.21.4
        @Override
        public void load(net.minecraft.server.packs.resources.ResourceManager manager) {
            // drawn, not loaded
        }
        //#endif
    }

    private static int shader(int kind, String source) {
        int id = GL20.glCreateShader(kind);
        GL20.glShaderSource(id, source);
        GL20.glCompileShader(id);
        if (GL20.glGetShaderi(id, GL20.GL_COMPILE_STATUS) == 0) throw new IllegalStateException(GL20.glGetShaderInfoLog(id, 2000));
        return id;
    }

    /** Everything that is made once. Called with the game's state already put aside. */
    private static void prepare() {
        String version = GL.getCapabilities().OpenGL32 ? "150" : "130";
        int v = shader(GL20.GL_VERTEX_SHADER, HEAD + version + VERTEX), f = shader(GL20.GL_FRAGMENT_SHADER, HEAD + version + FRAGMENT);
        int p = GL20.glCreateProgram();
        GL20.glAttachShader(p, v);
        GL20.glAttachShader(p, f);
        GL20.glBindAttribLocation(p, 0, "Corner");
        GL30.glBindFragDataLocation(p, 0, "color");
        GL20.glLinkProgram(p);
        GL20.glDeleteShader(v);
        GL20.glDeleteShader(f);
        if (GL20.glGetProgrami(p, GL20.GL_LINK_STATUS) == 0) throw new IllegalStateException(GL20.glGetProgramInfoLog(p, 2000));
        GL20.glUseProgram(p);
        GL20.glUniform1i(GL20.glGetUniformLocation(p, "Picture"), 0);
        uSize = GL20.glGetUniformLocation(p, "Size");
        uReach = GL20.glGetUniformLocation(p, "Reach");
        uMode = GL20.glGetUniformLocation(p, "Mode");

        vertexArray = GL30.glGenVertexArrays();
        corners = GL15.glGenBuffers();
        GL30.glBindVertexArray(vertexArray);
        GL15.glBindBuffer(GL15.GL_ARRAY_BUFFER, corners);
        GL15.glBufferData(GL15.GL_ARRAY_BUFFER, new float[] {-1, -1, 3, -1, -1, 3}, GL15.GL_STATIC_DRAW); // one triangle over everything
        GL20.glEnableVertexAttribArray(0);
        GL20.glVertexAttribPointer(0, 2, GL11.GL_FLOAT, false, 0, 0L);

        Picture picture = new Picture();
        for (int i = 0; i <= LEVELS; i++) {
            int t = i == LEVELS ? picture.gl() : GL11.glGenTextures();
            textures[i] = t;
            GL11.glBindTexture(GL11.GL_TEXTURE_2D, t);
            GL11.glTexParameteri(GL11.GL_TEXTURE_2D, GL11.GL_TEXTURE_MIN_FILTER, GL11.GL_LINEAR);
            GL11.glTexParameteri(GL11.GL_TEXTURE_2D, GL11.GL_TEXTURE_MAG_FILTER, GL11.GL_LINEAR);
            GL11.glTexParameteri(GL11.GL_TEXTURE_2D, GL11.GL_TEXTURE_WRAP_S, GL12_CLAMP);
            GL11.glTexParameteri(GL11.GL_TEXTURE_2D, GL11.GL_TEXTURE_WRAP_T, GL12_CLAMP);
            GL11.glTexParameteri(GL11.GL_TEXTURE_2D, 33085, 0); // GL_TEXTURE_MAX_LEVEL: no mip-maps
            //#if MC >= 1.21.5
            if (i < LEVELS)
            //#endif
            GL11.glTexImage2D(GL11.GL_TEXTURE_2D, 0, GL11.GL_RGBA8, width(i), height(i), 0, GL11.GL_RGBA, GL11.GL_UNSIGNED_BYTE, (java.nio.ByteBuffer) null);
            int b = GL30.glGenFramebuffers();
            buffers[i] = b;
            GL30.glBindFramebuffer(GL30.GL_FRAMEBUFFER, b);
            GL30.glFramebufferTexture2D(GL30.GL_FRAMEBUFFER, GL30.GL_COLOR_ATTACHMENT0, GL11.GL_TEXTURE_2D, t, 0);
            int state = GL30.glCheckFramebufferStatus(GL30.GL_FRAMEBUFFER);
            if (state != GL30.GL_FRAMEBUFFER_COMPLETE) throw new IllegalStateException("bufor " + i + ": " + state);
        }
        Minecraft.getInstance().getTextureManager().register(Identifier.fromNamespaceAndPath("hammerclient", "textures/" + TEXTURE + ".png"), picture);
        program = p;
    }

    private static final int GL12_CLAMP = 33071; // GL_CLAMP_TO_EDGE

    private static int width(int level) {
        return level == LEVELS ? W : W >> level;
    }

    private static int height(int level) {
        return level == LEVELS ? H : H >> level;
    }

    private static void pass(int from, int fromW, int fromH, int to, int mode, float reach) {
        GL30.glBindFramebuffer(GL30.GL_FRAMEBUFFER, buffers[to]);
        GL11.glViewport(0, 0, width(to), height(to));
        GL11.glBindTexture(GL11.GL_TEXTURE_2D, from);
        GL20.glUniform4f(uSize, fromW, fromH, width(to), height(to));
        GL20.glUniform1f(uReach, reach);
        GL20.glUniform1i(uMode, mode);
        GL11.glDrawArrays(GL11.GL_TRIANGLES, 0, 3);
    }

    private static final int[] SWITCHES = {GL11.GL_BLEND, GL11.GL_DEPTH_TEST, GL11.GL_CULL_FACE, GL11.GL_SCISSOR_TEST, GL11.GL_STENCIL_TEST};

    private static void make() {
        com.mojang.blaze3d.pipeline.RenderTarget main = Minecraft.getInstance().getMainRenderTarget();
        if (!GL.getCapabilities().OpenGL30) {
            fail("karta graficzna ma za stare OpenGL", null);
            return;
        }
        // everything touched below is read first and put back: the game keeps its own notes about what is bound
        int fbDraw = GL11.glGetInteger(GL30.GL_DRAW_FRAMEBUFFER_BINDING), fbRead = GL11.glGetInteger(GL30.GL_READ_FRAMEBUFFER_BINDING);
        int usedProgram = GL11.glGetInteger(GL20.GL_CURRENT_PROGRAM), array = GL11.glGetInteger(GL30.GL_VERTEX_ARRAY_BINDING), buffer = GL11.glGetInteger(GL15.GL_ARRAY_BUFFER_BINDING);
        int unit = GL11.glGetInteger(GL13.GL_ACTIVE_TEXTURE);
        GL13.glActiveTexture(GL13.GL_TEXTURE0);
        int bound = GL11.glGetInteger(GL11.GL_TEXTURE_BINDING_2D);
        int sampler = GL.getCapabilities().OpenGL33 ? GL11.glGetInteger(GL33.GL_SAMPLER_BINDING) : 0;
        int[] view = new int[4], mask = new int[4];
        GL11.glGetIntegerv(GL11.GL_VIEWPORT, view);
        GL11.glGetIntegerv(GL11.GL_COLOR_WRITEMASK, mask);
        boolean[] on = new boolean[SWITCHES.length];
        for (int i = 0; i < on.length; i++) {
            on[i] = GL11.glIsEnabled(SWITCHES[i]);
            if (on[i]) GL11.glDisable(SWITCHES[i]);
        }
        try {
            if (sampler != 0) GL33.glBindSampler(0, 0);
            GL11.glColorMask(true, true, true, true);
            if (program == 0) prepare();
            GL20.glUseProgram(program);
            GL30.glBindVertexArray(vertexArray);
            float[] step = STEPS[Glass.blurStep() - 1];
            int levels = (int) step[0];
            //#if MC >= 1.21.5
            int frame = ((com.mojang.blaze3d.opengl.GlTexture) main.getColorTexture()).glId();
            //#else
            int frame = main.getColorTextureId();
            //#endif
            pass(frame, main.width, main.height, 0, 0, 0f);
            for (int i = 0; i < levels; i++) pass(textures[i], width(i), height(i), i + 1, 1, step[1]);
            for (int i = levels; i > 1; i--) pass(textures[i], width(i), height(i), i - 1, 2, step[1]);
            pass(textures[1], width(1), height(1), LEVELS, 3, step[1]);
            made = true;
        } catch (RuntimeException | LinkageError e) {
            fail("nie udało się go narysować", e);
        } finally {
            for (int i = 0; i < on.length; i++) if (on[i]) GL11.glEnable(SWITCHES[i]);
            GL11.glColorMask(mask[0] != 0, mask[1] != 0, mask[2] != 0, mask[3] != 0);
            GL11.glViewport(view[0], view[1], view[2], view[3]);
            GL11.glBindTexture(GL11.GL_TEXTURE_2D, bound);
            if (sampler != 0) GL33.glBindSampler(0, sampler);
            GL13.glActiveTexture(unit);
            GL30.glBindVertexArray(array);
            GL15.glBindBuffer(GL15.GL_ARRAY_BUFFER, buffer);
            GL20.glUseProgram(usedProgram);
            GL30.glBindFramebuffer(GL30.GL_READ_FRAMEBUFFER, fbRead);
            GL30.glBindFramebuffer(GL30.GL_DRAW_FRAMEBUFFER, fbDraw);
        }
    }
    //#endif
}
