package pl.hammershop.client.fabric;

import com.mojang.blaze3d.pipeline.RenderTarget;
import net.minecraft.client.Minecraft;
import pl.hammershop.client.Hammer;
import pl.hammershop.client.core.Log;
import pl.hammershop.client.fabric.mixin.RenderTargetAccessor;
//#if MC < 1.21.6
import org.lwjgl.opengl.GL11;
import org.lwjgl.opengl.GL20;
import org.lwjgl.opengl.GL30;
//#endif

/**
 * „Rozdzielczość świata”: the world and the hand are drawn into a picture of another size, which is then brought to the window's with
 * its edges sharp; the HUD and every menu are drawn over it in full. Filling pixels is what a graphics card inside the processor is
 * slow at, whatever the field of view – three quarters of the width and of the height are little more than half of the pixels. (The
 * other way round, for a strong card: one and a half times as large and brought down again, no edge is jagged.)
 *
 * The game and every mod ask for the game's own picture by its object. While the world is drawn that object holds the other one's
 * textures and size, so nobody has to know; it gets its own back before anything else is drawn. As long as the world is as large as
 * the window nothing is made and nothing is drawn.
 */
public final class WorldScale {
    /** These do the same in their own way. */
    private static final boolean OTHER = has("renderscale") || has("resolutioncontrol") || has("resolutioncontrol-plus") || has("resolutioncontrol-plus-plus") || has("superresolution");

    private static RenderTarget other;
    private static boolean drawing, failed;
    /** When the other picture was used last: one that nobody needs goes after a while (a full screen of it is up to 60 MB). */
    private static long used;

    private WorldScale() {
    }

    private static boolean has(String mod) {
        return net.fabricmc.loader.api.FabricLoader.getInstance().isModLoaded(mod);
    }

    /** Nobody else does it here. */
    static boolean possible() {
        return !OTHER;
    }

    /** Can the world be drawn in another size (a shader pack has pictures of its own)? */
    static boolean works() {
        return !OTHER && !failed && !SkyRenderer.shaderPack();
    }

    private static RenderTarget main() {
        //#if MC >= 26.2
        return Minecraft.getInstance().gameRenderer.mainRenderTarget();
        //#else
        return Minecraft.getInstance().getMainRenderTarget();
        //#endif
    }

    /** The world is about to be drawn. */
    public static void begin() {
        if (drawing) give(main()); // (a frame that was never finished)
        if (OTHER || failed || !FabricPlatform.ready()) return;
        RenderTarget main = main();
        float scale = works() ? Hammer.worldScale() : 1f;
        boolean same = Math.abs(scale - 1f) < 0.004f || main.width < 64 || main.height < 64;
        int w = same ? main.width : Math.max(32, Math.round(main.width * scale)), h = same ? main.height : Math.max(32, Math.round(main.height * scale));
        try {
            if (!same) {
                if (other == null) other = made(w, h);
                else if (other.width != w || other.height != h) sized(w, h);
                used = System.nanoTime();
            } else if (other != null && System.nanoTime() - used > 20_000_000_000L) {
                other.destroyBuffers();
                other = null;
            }
            if (same) {
                fit(w, h);
                return;
            }
            exchange(main, other);
            drawing = true;
            fit(w, h); // (after the exchange: the game's layers measure themselves against its own picture)
            //#if MC < 1.21.5
            main.bindWrite(true);
            //#endif
        } catch (RuntimeException | LinkageError e) {
            fail(e);
        }
    }

    /** The world and the hand are drawn: into the game's own picture with them, in its size. */
    public static void end() {
        if (!drawing) return;
        RenderTarget main = main();
        give(main);
        try {
            draw(other, main);
        } catch (RuntimeException | LinkageError e) {
            fail(e);
        }
        //#if MC < 1.21.5
        main.bindWrite(true);
        //#endif
    }

    private static void give(RenderTarget main) {
        drawing = false;
        exchange(main, other);
    }

    private static void fail(Throwable e) {
        failed = true;
        if (drawing) give(main());
        Log.warn("Świat zostaje w rozdzielczości okna – nie udało się go narysować w innej", e);
    }

    /** What the two pictures hold goes from one object to the other. */
    private static void exchange(RenderTarget a, RenderTarget b) {
        RenderTargetAccessor x = (RenderTargetAccessor) a, y = (RenderTargetAccessor) b;
        int w = a.width, h = a.height;
        a.width = b.width;
        a.height = b.height;
        b.width = w;
        b.height = h;
        //#if MC < 1.21.9
        w = a.viewWidth;
        h = a.viewHeight;
        a.viewWidth = b.viewWidth;
        a.viewHeight = b.viewHeight;
        b.viewWidth = w;
        b.viewHeight = h;
        //#endif
        //#if MC < 1.21.5
        int buffer = a.frameBufferId;
        a.frameBufferId = b.frameBufferId;
        b.frameBufferId = buffer;
        //#endif
        var color = x.hammer$color();
        x.hammer$setColor(y.hammer$color());
        y.hammer$setColor(color);
        var depth = x.hammer$depth();
        x.hammer$setDepth(y.hammer$depth());
        y.hammer$setDepth(depth);
        //#if MC >= 1.21.6
        var colorView = x.hammer$colorView();
        x.hammer$setColorView(y.hammer$colorView());
        y.hammer$setColorView(colorView);
        var depthView = x.hammer$depthView();
        x.hammer$setDepthView(y.hammer$depthView());
        y.hammer$setDepthView(depthView);
        //#endif
    }

    private static RenderTarget made(int w, int h) {
        //#if MC >= 1.17
        RenderTarget t = new com.mojang.blaze3d.pipeline.MainTarget(w, h);
        //#else
        RenderTarget t = new RenderTarget(w, h, true, Minecraft.ON_OSX);
        //#endif
        smooth(t);
        return t;
    }

    private static void sized(int w, int h) {
        //#if MC >= 1.21.2
        other.resize(w, h);
        //#else
        other.resize(w, h, Minecraft.ON_OSX);
        //#endif
        smooth(other);
    }

    private static void smooth(RenderTarget t) {
        //#if MC >= 1.21.6 && MC < 1.21.11
        t.setFilterMode(com.mojang.blaze3d.textures.FilterMode.LINEAR);
        //#endif
    }

    /** What else has to be as large as the world: the outlines of glowing things, the layers of „Bajeczna” graphics, the hand's depth. */
    private static void fit(int w, int h) {
        //#if MC >= 26.3
        RenderTarget hand = ((pl.hammershop.client.fabric.mixin.GameRendererAccessor) Minecraft.getInstance().gameRenderer).hammer$hud3DTarget();
        if (hand != null && (hand.width != w || hand.height != h)) hand.resize(w, h);
        //#elif MC < 1.21.5
        net.minecraft.client.renderer.LevelRenderer level = Minecraft.getInstance().levelRenderer;
        //#if MC >= 1.21.2
        RenderTarget one = ((pl.hammershop.client.fabric.mixin.OutlineTargetAccessor) level).hammer$outlineTarget();
        //#else
        RenderTarget one = level.entityTarget() != null ? level.entityTarget() : level.getTranslucentTarget();
        //#endif
        if (one != null && (one.width != w || one.height != h)) level.resize(w, h);
        //#endif
    }

    /** How sharp, in steps of a quarter. */
    private static int sharpness() {
        return Math.max(0, Math.min(4, Math.round(Hammer.worldSharpness() * 4)));
    }

    //#if MC >= 1.21.6
    //#if MC >= 26.3 && MC < 26.4
    private static final com.mojang.renderpearl.api.pipeline.RenderPipeline[] PIPELINES = new com.mojang.renderpearl.api.pipeline.RenderPipeline[5];
    //#else
    private static final com.mojang.blaze3d.pipeline.RenderPipeline[] PIPELINES = new com.mojang.blaze3d.pipeline.RenderPipeline[5];
    //#endif

    private static void draw(RenderTarget from, RenderTarget to) {
        int sharp = sharpness();
        var pipeline = PIPELINES[sharp] != null ? PIPELINES[sharp] : (PIPELINES[sharp] = pipeline(sharp));
        var encoder = com.mojang.blaze3d.systems.RenderSystem.getDevice().createCommandEncoder();
        //#if MC >= 26.4
        try (var pass = encoder.createRenderPass(() -> "Hammer: world", net.minecraft.client.renderer.RenderPassLayouts.COLOR_ONLY, to.getColorTextureView(), java.util.Optional.empty())) {
            pass.setPipeline(com.mojang.blaze3d.systems.RenderSystem.getCompiledPipeline(pipeline, pass.activeSubpass()));
            pass.setUniform("InSampler", from.getColorTextureView(), com.mojang.blaze3d.systems.RenderSystem.getSamplerCache().getClampToEdge(com.mojang.renderpearl.api.textures.FilterMode.LINEAR));
            pass.draw(3, 1, 0, 0);
        }
        //#elif MC >= 26.3
        try (var pass = encoder.createRenderPass(() -> "Hammer: world", to.getColorTextureView(), java.util.Optional.empty())) {
            pass.setPipeline(com.mojang.blaze3d.systems.RenderSystem.getCompiledPipeline(pipeline));
            pass.setUniform("InSampler", from.getColorTextureView(), com.mojang.blaze3d.systems.RenderSystem.getSamplerCache().getClampToEdge(com.mojang.renderpearl.api.textures.FilterMode.LINEAR));
            pass.draw(3, 1, 0, 0);
        }
        //#elif MC >= 26.2
        try (var pass = encoder.createRenderPass(() -> "Hammer: world", to.getColorTextureView(), java.util.Optional.empty())) {
            pass.setPipeline(pipeline);
            pass.bindTexture("InSampler", from.getColorTextureView(), com.mojang.blaze3d.systems.RenderSystem.getSamplerCache().getClampToEdge(com.mojang.blaze3d.textures.FilterMode.LINEAR));
            pass.draw(3, 1, 0, 0);
        }
        //#elif MC >= 1.21.11
        try (var pass = encoder.createRenderPass(() -> "Hammer: world", to.getColorTextureView(), java.util.OptionalInt.empty())) {
            pass.setPipeline(pipeline);
            pass.bindTexture("InSampler", from.getColorTextureView(), com.mojang.blaze3d.systems.RenderSystem.getSamplerCache().getClampToEdge(com.mojang.blaze3d.textures.FilterMode.LINEAR));
            pass.draw(0, 3);
        }
        //#elif MC >= 1.21.9
        try (var pass = encoder.createRenderPass(() -> "Hammer: world", to.getColorTextureView(), java.util.OptionalInt.empty())) {
            pass.setPipeline(pipeline);
            pass.bindSampler("InSampler", from.getColorTextureView());
            pass.draw(0, 3);
        }
        //#else
        var order = com.mojang.blaze3d.systems.RenderSystem.getSequentialBuffer(com.mojang.blaze3d.vertex.VertexFormat.Mode.QUADS);
        var six = order.getBuffer(6);
        try (var pass = encoder.createRenderPass(() -> "Hammer: world", to.getColorTextureView(), java.util.OptionalInt.empty())) {
            pass.setPipeline(pipeline);
            pass.setVertexBuffer(0, com.mojang.blaze3d.systems.RenderSystem.getQuadVertexBuffer());
            pass.setIndexBuffer(six, order.type());
            pass.bindSampler("InSampler", from.getColorTextureView());
            pass.drawIndexed(0, 0, 6, 1);
        }
        //#endif
    }

    //#if MC >= 26.4
    private static com.mojang.blaze3d.pipeline.RenderPipeline pipeline(int sharp) {
        return com.mojang.blaze3d.pipeline.RenderPipeline.builder()
                .withBindGroupLayout(net.minecraft.client.renderer.BindGroupLayouts.IN_SAMPLER)
                .withPrimitiveTopology(com.mojang.renderpearl.api.pipeline.PrimitiveTopology.TRIANGLES)
                .withColorTargetState(com.mojang.renderpearl.api.pipeline.ColorTargetState.DEFAULT)
    //#elif MC >= 26.3
    private static com.mojang.renderpearl.api.pipeline.RenderPipeline pipeline(int sharp) {
        return com.mojang.renderpearl.api.pipeline.RenderPipeline.builder()
                .withBindGroupLayout(net.minecraft.client.renderer.BindGroupLayouts.IN_SAMPLER)
                .withPrimitiveTopology(com.mojang.renderpearl.api.pipeline.PrimitiveTopology.TRIANGLES)
                .withColorTargetState(com.mojang.renderpearl.api.pipeline.ColorTargetState.DEFAULT)
    //#elif MC >= 26.2
    private static com.mojang.blaze3d.pipeline.RenderPipeline pipeline(int sharp) {
        return com.mojang.blaze3d.pipeline.RenderPipeline.builder()
                .withBindGroupLayout(net.minecraft.client.renderer.BindGroupLayouts.IN_SAMPLER)
                .withPrimitiveTopology(com.mojang.blaze3d.PrimitiveTopology.TRIANGLES)
    //#else
    private static com.mojang.blaze3d.pipeline.RenderPipeline pipeline(int sharp) {
        return com.mojang.blaze3d.pipeline.RenderPipeline.builder()
                .withSampler("InSampler")
        //#if MC < 26.1
                .withDepthWrite(false)
                .withDepthTestFunction(com.mojang.blaze3d.platform.DepthTestFunction.NO_DEPTH_TEST)
        //#endif
        //#if MC >= 1.21.9
                .withVertexFormat(com.mojang.blaze3d.vertex.DefaultVertexFormat.EMPTY, com.mojang.blaze3d.vertex.VertexFormat.Mode.TRIANGLES)
        //#else
                .withVertexFormat(com.mojang.blaze3d.vertex.DefaultVertexFormat.POSITION, com.mojang.blaze3d.vertex.VertexFormat.Mode.QUADS)
        //#endif
    //#endif
        //#if MC >= 26.4
                .withVertexShader("core/screentriangle")
        //#elif MC >= 1.21.9
                .withVertexShader("core/screenquad")
        //#else
                .withVertexShader("core/blit_screen")
        //#endif
                .withFragmentShader(net.minecraft.resources.Identifier.fromNamespaceAndPath("hammerclient", "post/world"))
                .withShaderDefine("SHARP", sharp / 4f)
                .withLocation(net.minecraft.resources.Identifier.fromNamespaceAndPath("hammerclient", "pipeline/world_" + sharp))
                .build();
    }
    //#else
    private static final String VERTEX = """

            in vec2 Corner;
            out vec2 at;

            void main() {
                at = Corner * 0.5 + 0.5;
                gl_Position = vec4(Corner, 0.0, 1.0);
            }
            """;

    private static int program, uSharp, buffer;

    private static void draw(RenderTarget from, RenderTarget to) {
        if (!GlState.possible()) throw new IllegalStateException("za stare OpenGL");
        try (GlState state = new GlState()) {
            if (program == 0) {
                int p = GlState.program(VERTEX, WorldShader.FRAGMENT);
                GL20.glUseProgram(p);
                GL20.glUniform1i(GL20.glGetUniformLocation(p, "Picture"), 0);
                uSharp = GL20.glGetUniformLocation(p, "Sharp");
                buffer = GL30.glGenFramebuffers();
                program = p;
            }
            GL30.glBindFramebuffer(GL30.GL_FRAMEBUFFER, buffer);
            GL30.glFramebufferTexture2D(GL30.GL_FRAMEBUFFER, GL30.GL_COLOR_ATTACHMENT0, GL11.GL_TEXTURE_2D, GlState.frame(to), 0);
            int ok = GL30.glCheckFramebufferStatus(GL30.GL_FRAMEBUFFER);
            if (ok != GL30.GL_FRAMEBUFFER_COMPLETE) throw new IllegalStateException("bufor: " + ok);
            GL11.glBindTexture(GL11.GL_TEXTURE_2D, GlState.frame(from));
            GL11.glTexParameteri(GL11.GL_TEXTURE_2D, GL11.GL_TEXTURE_MIN_FILTER, GL11.GL_LINEAR);
            GL11.glTexParameteri(GL11.GL_TEXTURE_2D, GL11.GL_TEXTURE_MAG_FILTER, GL11.GL_LINEAR);
            GL11.glViewport(0, 0, to.width, to.height);
            GL20.glUseProgram(program);
            GL20.glUniform1f(uSharp, sharpness() / 4f);
            GlState.triangle();
        }
    }
    //#endif

    /** Between the two the world is drawn from the camera ({@link CosmeticsLayer#inWorld}) – unless a shader pack has its own ideas of from where. */
    public static void looksFromHere(boolean on) {
        CosmeticsLayer.inWorld = on && !SkyRenderer.shaderPack();
    }
}
