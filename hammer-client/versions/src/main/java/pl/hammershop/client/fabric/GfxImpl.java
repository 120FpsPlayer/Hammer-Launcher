package pl.hammershop.client.fabric;

import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.resources.Identifier;
import net.minecraft.world.item.ItemStack;
import pl.hammershop.client.api.Gfx;
import pl.hammershop.client.ui.DrawOrder;

import java.util.HashMap;
import java.util.Map;
//#if MC >= 26.4
import net.minecraft.client.gui.GuiPipeline;
//#elif MC >= 1.21.6
import net.minecraft.client.renderer.RenderPipelines;
//#elif MC >= 1.21.2
import net.minecraft.client.renderer.RenderType;
//#else
import com.mojang.blaze3d.systems.RenderSystem;
import com.mojang.blaze3d.vertex.BufferBuilder;
import com.mojang.blaze3d.vertex.BufferUploader;
import com.mojang.blaze3d.vertex.DefaultVertexFormat;
//#if MC >= 1.21
import com.mojang.blaze3d.vertex.MeshData;
//#endif
import com.mojang.blaze3d.vertex.Tesselator;
import com.mojang.blaze3d.vertex.VertexFormat;
import net.minecraft.client.renderer.GameRenderer;
import org.joml.Matrix4f;
//#endif

/** {@link Gfx} on the game's own GUI drawing of this Minecraft version. One instance, re-aimed every frame. */
final class GfxImpl implements Gfx {
    private static final Map<String, Identifier> TEXTURES = new HashMap<>();
    //#if MC >= 1.20
    private GuiGraphicsExtractor g;
    //#else
    private OldGui g;
    private final OldGui old = new OldGui();
    //#endif
    private Minecraft mc;

    private GuiGraphicsExtractor raw;

    void begin(GuiGraphicsExtractor graphics) {
        raw = graphics;
        //#if MC >= 1.20
        g = graphics;
        //#else
        g = old.aim(graphics);
        //#endif
        mc = Minecraft.getInstance();
        paint();
    }

    /** Must be called when the frame's drawing is done. */
    void end() {
        flush();
        paint();
        g = null;
        raw = null;
    }

    private static Identifier id(String texture) {
        return TEXTURES.computeIfAbsent(texture, t -> {
            // a picture of the game's own, named in full ("minecraft:skins/…" – a player's face)
            int colon = t.indexOf(':');
            return colon > 0 ? Identifier.fromNamespaceAndPath(t.substring(0, colon), t.substring(colon + 1)) : Identifier.fromNamespaceAndPath("hammerclient", "textures/" + t + ".png");
        });
    }

    @Override
    public int width() {
        return g.guiWidth();
    }

    @Override
    public int height() {
        return g.guiHeight();
    }

    @Override
    public double guiScale() {
        return (double) mc.getWindow().getGuiScale();
    }

    //#if MC >= 1.21.2
    @Override
    public void fill(int x1, int y1, int x2, int y2, int argb) {
        next(DrawOrder.FILL);
        g.fill(x1, y1, x2, y2, argb);
    }

    @Override
    public void gradient(int x1, int y1, int x2, int y2, int argbTop, int argbBottom) {
        next(DrawOrder.FILL);
        g.fillGradient(x1, y1, x2, y2, argbTop, argbBottom);
    }
    //#else
    // (plain areas go with the meshes: one draw for a whole panel, in the order they were asked for)
    @Override
    public void fill(int x1, int y1, int x2, int y2, int argb) {
        gradient(x1, y1, x2, y2, argb, argb);
    }

    @Override
    public void gradient(int x1, int y1, int x2, int y2, int argbTop, int argbBottom) {
        float left = Math.min(x1, x2), right = Math.max(x1, x2), top = Math.min(y1, y2), bottom = Math.max(y1, y2);
        colors();
        Matrix4f m = g.pose().last().pose();
        plain(m, left, top, argbTop);
        plain(m, left, bottom, argbBottom);
        plain(m, right, bottom, argbBottom);
        plain(m, right, top, argbTop);
    }
    //#endif

    // ───────────── the picture behind our glass ─────────────

    @Override
    public String glass() {
        return GlassBlur.texture();
    }

    @Override
    public boolean glassFlipped() {
        return true; // a target of the game: its first line is the lowest one
    }

    @Override
    public void glassBehind() {
        flush();
        paint();
        GlassBlur.behind(raw);
    }

    //#if MC >= 1.21.6
    @Override
    public void mesh(String texture, float[] xy, float[] uv, int[] argb, int corners) {
        if (corners <= 0) return;
        net.minecraft.client.gui.render.TextureSetup setup;
        if (texture == null) setup = net.minecraft.client.gui.render.TextureSetup.noTexture();
        else if (texture.equals(GlassBlur.TEXTURE)) setup = GlassBlur.setup();
        else {
            //#if MC >= 26.4
            net.minecraft.client.renderer.texture.TextureHandle t = mc.getTextureManager().getTexture(id(texture));
            setup = net.minecraft.client.gui.render.TextureSetup.singleTexture(t.textureView(), t.sampler());
            //#elif MC >= 1.21.11
            net.minecraft.client.renderer.texture.AbstractTexture t = mc.getTextureManager().getTexture(id(texture));
            setup = net.minecraft.client.gui.render.TextureSetup.singleTexture(t.getTextureView(), t.getSampler());
            //#else
            setup = net.minecraft.client.gui.render.TextureSetup.singleTexture(mc.getTextureManager().getTexture(id(texture)).getTextureView());
            //#endif
        }
        if (setup == null) return;
        // the game draws the whole frame later: the shape is kept until then
        org.joml.Matrix3x2f pose = new org.joml.Matrix3x2f(g.pose());
        float x0 = Float.MAX_VALUE, y0 = Float.MAX_VALUE, x1 = -Float.MAX_VALUE, y1 = -Float.MAX_VALUE;
        for (int i = 0; i < corners; i++) {
            float x = xy[i * 2], y = xy[i * 2 + 1];
            float sx = pose.m00() * x + pose.m10() * y + pose.m20(), sy = pose.m01() * x + pose.m11() * y + pose.m21();
            x0 = Math.min(x0, sx);
            y0 = Math.min(y0, sy);
            x1 = Math.max(x1, sx);
            y1 = Math.max(y1, sy);
        }
        int left = (int) Math.floor(x0), top = (int) Math.floor(y0);
        net.minecraft.client.gui.navigation.ScreenRectangle bounds = new net.minecraft.client.gui.navigation.ScreenRectangle(left, top, (int) Math.ceil(x1) - left, (int) Math.ceil(y1) - top);
        net.minecraft.client.gui.navigation.ScreenRectangle clip = clips.peek();
        if (clip != null) {
            bounds = clip.intersection(bounds);
            if (bounds == null) return; // scrolled out of sight
        }
        Shape shape = new Shape(setup, pose, java.util.Arrays.copyOf(xy, corners * 2), texture == null ? null : java.util.Arrays.copyOf(uv, corners * 2),
                java.util.Arrays.copyOf(argb, corners), clip, bounds);
        //#if MC >= 26.1
        ((pl.hammershop.client.fabric.mixin.GuiGraphicsAccessor) g).getHammerState().addGuiElement(shape);
        //#else
        ((pl.hammershop.client.fabric.mixin.GuiGraphicsAccessor) g).getHammerState().submitGuiElement(shape);
        //#endif
    }

    private final java.util.ArrayDeque<net.minecraft.client.gui.navigation.ScreenRectangle> clips = new java.util.ArrayDeque<>();

    /** One mesh as the game's GUI keeps it until the frame is drawn. */
    private record Shape(net.minecraft.client.gui.render.TextureSetup textureSetup, org.joml.Matrix3x2f pose, float[] xy, float[] uv, int[] argb,
                         net.minecraft.client.gui.navigation.ScreenRectangle scissorArea, net.minecraft.client.gui.navigation.ScreenRectangle bounds)
            implements net.minecraft.client.renderer.state.gui.GuiElementRenderState {
        @Override
        //#if MC >= 26.4
        public GuiPipeline pipeline() {
            return uv == null ? GuiPipeline.DEFAULT : GuiPipeline.TEXTURED;
        }
        //#elif MC >= 26.3
        public com.mojang.renderpearl.api.pipeline.RenderPipeline pipeline() {
            return uv == null ? RenderPipelines.GUI : RenderPipelines.GUI_TEXTURED;
        }
        //#else
        public com.mojang.blaze3d.pipeline.RenderPipeline pipeline() {
            return uv == null ? RenderPipelines.GUI : RenderPipelines.GUI_TEXTURED;
        }
        //#endif

        @Override
        //#if MC >= 1.21.9
        public void buildVertices(com.mojang.blaze3d.vertex.VertexConsumer to) {
        //#else
        public void buildVertices(com.mojang.blaze3d.vertex.VertexConsumer to, float z) {
        //#endif
            for (int i = 0; i < argb.length; i++) {
                //#if MC >= 1.21.9
                com.mojang.blaze3d.vertex.VertexConsumer v = to.addVertexWith2DPose(pose, xy[i * 2], xy[i * 2 + 1]);
                //#else
                com.mojang.blaze3d.vertex.VertexConsumer v = to.addVertexWith2DPose(pose, xy[i * 2], xy[i * 2 + 1], z);
                //#endif
                if (uv != null) v.setUv(uv[i * 2], uv[i * 2 + 1]);
                v.setColor(argb[i]);
            }
        }
    }
    //#elif MC >= 1.21.2
    @Override
    public void mesh(String texture, float[] xy, float[] uv, int[] argb, int corners) {
        if (corners <= 0) return;
        next(texture == null ? DrawOrder.FILL : texture);
        com.mojang.blaze3d.vertex.VertexConsumer to = ((pl.hammershop.client.fabric.mixin.GuiGraphicsAccessor) g).getHammerSource()
                .getBuffer(texture == null ? RenderType.gui() : RenderType.guiTextured(id(texture)));
        org.joml.Matrix4f m = g.pose().last().pose();
        for (int i = 0; i < corners; i++) {
            com.mojang.blaze3d.vertex.VertexConsumer v = to.addVertex(m, xy[i * 2], xy[i * 2 + 1], 0f);
            if (texture != null) v.setUv(uv[i * 2], uv[i * 2 + 1]);
            v.setColor(argb[i]);
        }
    }
    //#else
    @Override
    public void mesh(String texture, float[] xy, float[] uv, int[] argb, int corners) {
        if (corners <= 0) return;
        if (texture == null) colors();
        else colored(id(texture));
        Matrix4f m = g.pose().last().pose();
        if (texture == null) {
            for (int i = 0; i < corners; i++) plain(m, xy[i * 2], xy[i * 2 + 1], argb[i]);
            return;
        }
        for (int i = 0; i < corners; i++) {
            //#if MC >= 1.21
            batch.addVertex(m, xy[i * 2], xy[i * 2 + 1], 0).setUv(uv[i * 2], uv[i * 2 + 1]).setColor(argb[i]);
            //#elif MC >= 1.17
            batch.vertex(m, xy[i * 2], xy[i * 2 + 1], 0).uv(uv[i * 2], uv[i * 2 + 1]).color((argb[i] >> 16) & 255, (argb[i] >> 8) & 255, argb[i] & 255, argb[i] >>> 24).endVertex();
            //#else
            batch.vertex(m, xy[i * 2], xy[i * 2 + 1], 0).color((argb[i] >> 16) & 255, (argb[i] >> 8) & 255, argb[i] & 255, argb[i] >>> 24).uv(uv[i * 2], uv[i * 2 + 1]).endVertex();
            //#endif
        }
    }
    //#endif

    // 1.21.2 – 1.21.5 collect the drawing by kind, and a mod like ImmediatelyFast keeps the kinds apart for the whole HUD:
    // there what is drawn later must wait until what lies under it is painted (see DrawOrder). Older versions paint our
    // pictures at once, newer ones put things that overlap into layers by themselves.
    //#if MC >= 1.21.2 && MC < 1.21.6
    private final DrawOrder order = new DrawOrder();

    private void next(String kind) {
        if (order.mustPaint(kind)) g.flush();
    }

    private void paint() {
        g.flush();
        order.painted();
    }
    //#else
    private void next(String kind) {
    }

    private void paint() {
    }
    //#endif

    //#if MC >= 1.21.2
    private void flush() {
        // the game batches for us
    }

    @Override
    public void image(String texture, int x, int y, int w, int h, float u, float v, int uw, int vh, int texW, int texH, int argb) {
        //#if MC >= 26.4
        g.blit(GuiPipeline.TEXTURED, id(texture), x, y, u, v, w, h, uw, vh, texW, texH, argb);
        //#elif MC >= 1.21.6
        g.blit(RenderPipelines.GUI_TEXTURED, id(texture), x, y, u, v, w, h, uw, vh, texW, texH, argb);
        //#else
        next(texture);
        g.blit(RenderType::guiTextured, id(texture), x, y, u, v, w, h, uw, vh, texW, texH, argb);
        //#endif
    }
    //#else
    // 1.21 / 1.21.1 draws every image on its own; we collect the ones that share a texture and a tint into one
    // draw call. The tint goes in as the shader colour: the per-vertex-colour shader of these versions throws away
    // everything below 10% opacity, which would cut holes into soft shadows and glows.
    private BufferBuilder batch;
    //#if MC < 1.21
    private static final BufferBuilder OWN = new BufferBuilder(1 << 16);
    //#endif
    private Identifier batchTexture;
    private int batchColor;
    /** What the open batch holds: pictures in one tint, plain colours, or pictures with a colour per corner. */
    private static final int TINTED = 0, PLAIN = 1, COLORED = 2;
    private int batchKind;

    private void open(int kind) {
        batchKind = kind;
        //#if MC >= 1.17
        VertexFormat format = kind == TINTED ? DefaultVertexFormat.POSITION_TEX : kind == PLAIN ? DefaultVertexFormat.POSITION_COLOR : DefaultVertexFormat.POSITION_TEX_COLOR;
        //#else
        VertexFormat format = kind == TINTED ? DefaultVertexFormat.POSITION_TEX : kind == PLAIN ? DefaultVertexFormat.POSITION_COLOR : DefaultVertexFormat.POSITION_COLOR_TEX;
        //#endif
        //#if MC >= 1.21
        batch = Tesselator.getInstance().begin(VertexFormat.Mode.QUADS, format);
        //#else
        // our own builder: the game's shared one may be needed by a screen drawn while ours is still open
        batch = OWN;
        //#if MC >= 1.17
        batch.begin(VertexFormat.Mode.QUADS, format);
        //#else
        batch.begin(org.lwjgl.opengl.GL11.GL_QUADS, format);
        //#endif
        //#endif
    }

    /** A batch of plain colours is open. */
    private void colors() {
        if (batch != null && batchKind == PLAIN) return;
        flush();
        open(PLAIN);
    }

    /** A batch of this picture with a colour per corner is open. */
    private void colored(Identifier id) {
        if (batch != null && batchKind == COLORED && id.equals(batchTexture)) return;
        flush();
        batchTexture = id;
        open(COLORED);
    }

    private void plain(Matrix4f m, float x, float y, int c) {
        //#if MC >= 1.21
        batch.addVertex(m, x, y, 0).setColor(c);
        //#else
        batch.vertex(m, x, y, 0).color((c >> 16) & 255, (c >> 8) & 255, c & 255, c >>> 24).endVertex();
        //#endif
    }

    private void flush() {
        if (batch == null) return;
        //#if MC >= 1.21
        MeshData mesh = batch.build();
        //#elif MC >= 1.19
        BufferBuilder.RenderedBuffer mesh = batch.endOrDiscardIfEmpty();
        //#else
        BufferBuilder mesh = batch; // (holds at least one quad: a batch starts with the image that needs it)
        mesh.end();
        //#endif
        batch = null;
        if (mesh == null) return;
        int c = batchKind == TINTED ? batchColor : -1;
        //#if MC >= 1.17
        if (batchKind != PLAIN) RenderSystem.setShaderTexture(0, batchTexture);
        if (batchKind == TINTED) RenderSystem.setShader(GameRenderer::getPositionTexShader);
        else if (batchKind == PLAIN) RenderSystem.setShader(GameRenderer::getPositionColorShader);
        else RenderSystem.setShader(GameRenderer::getPositionTexColorShader);
        //#if MC < 1.19.4
        if (batchKind == PLAIN) RenderSystem.disableTexture();
        //#endif
        RenderSystem.setShaderColor(((c >> 16) & 255) / 255f, ((c >> 8) & 255) / 255f, (c & 255) / 255f, (c >>> 24) / 255f);
        //#else
        // (1.16 and older draw with the fixed-function pipeline; its alpha test would cut soft edges the same way)
        if (batchKind == PLAIN) RenderSystem.disableTexture();
        else {
            Minecraft.getInstance().getTextureManager().bind(batchTexture);
            RenderSystem.enableTexture();
        }
        RenderSystem.shadeModel(org.lwjgl.opengl.GL11.GL_SMOOTH);
        RenderSystem.alphaFunc(org.lwjgl.opengl.GL11.GL_GREATER, 0f);
        RenderSystem.color4f(((c >> 16) & 255) / 255f, ((c >> 8) & 255) / 255f, (c & 255) / 255f, (c >>> 24) / 255f);
        //#endif
        RenderSystem.enableBlend();
        RenderSystem.defaultBlendFunc();
        //#if MC >= 1.19
        BufferUploader.drawWithShader(mesh);
        //#else
        BufferUploader.end(mesh);
        //#endif
        //#if MC >= 1.17
        RenderSystem.setShaderColor(1f, 1f, 1f, 1f);
        //#if MC < 1.19.4
        if (batchKind == PLAIN) RenderSystem.enableTexture();
        //#endif
        //#else
        RenderSystem.color4f(1f, 1f, 1f, 1f);
        RenderSystem.shadeModel(org.lwjgl.opengl.GL11.GL_FLAT);
        RenderSystem.enableTexture();
        RenderSystem.defaultAlphaFunc();
        //#endif
    }

    @Override
    public void image(String texture, int x, int y, int w, int h, float u, float v, int uw, int vh, int texW, int texH, int argb) {
        Identifier id = id(texture);
        if (batch == null || batchKind != TINTED || argb != batchColor || !id.equals(batchTexture)) {
            flush();
            batchTexture = id;
            batchColor = argb;
            open(TINTED);
        }
        Matrix4f m = g.pose().last().pose();
        float u0 = u / texW;
        float u1 = (u + uw) / texW;
        float v0 = v / texH;
        float v1 = (v + vh) / texH;
        //#if MC >= 1.21
        batch.addVertex(m, x, y, 0).setUv(u0, v0);
        batch.addVertex(m, x, y + h, 0).setUv(u0, v1);
        batch.addVertex(m, x + w, y + h, 0).setUv(u1, v1);
        batch.addVertex(m, x + w, y, 0).setUv(u1, v0);
        //#else
        batch.vertex(m, x, y, 0).uv(u0, v0).endVertex();
        batch.vertex(m, x, y + h, 0).uv(u0, v1).endVertex();
        batch.vertex(m, x + w, y + h, 0).uv(u1, v1).endVertex();
        batch.vertex(m, x + w, y, 0).uv(u1, v0).endVertex();
        //#endif
    }
    //#endif

    @Override
    public int mcTextWidth(String text) {
        return mc.font.width(text);
    }

    @Override
    public void mcText(String text, int x, int y, int argb, boolean shadow) {
        flush();
        next(DrawOrder.TEXT);
        //#if MC >= 26.1
        g.text(mc.font, text, x, y, argb, shadow);
        //#else
        g.drawString(mc.font, text, x, y, argb, shadow);
        //#endif
    }

    @Override
    public void item(Object stack, int x, int y) {
        if (!(stack instanceof ItemStack item)) return;
        flush();
        next(DrawOrder.ITEM);
        //#if MC >= 26.1
        g.item(item, x, y);
        //#else
        g.renderItem(item, x, y);
        //#endif
    }

    @Override
    public void push() {
        //#if MC >= 1.21.6
        g.pose().pushMatrix();
        //#else
        g.pose().pushPose();
        //#endif
    }

    @Override
    public void pop() {
        //#if MC >= 1.21.6
        g.pose().popMatrix();
        //#else
        g.pose().popPose();
        //#endif
    }

    @Override
    public void translate(float x, float y) {
        //#if MC >= 1.21.6
        g.pose().translate(x, y);
        //#else
        g.pose().translate(x, y, 0f);
        //#endif
    }

    @Override
    public void scale(float sx, float sy) {
        //#if MC >= 1.21.6
        g.pose().scale(sx, sy);
        //#else
        g.pose().scale(sx, sy, 1f);
        //#endif
    }

    @Override
    public void rotate(float radians) {
        //#if MC >= 1.21.6
        g.pose().rotate(radians);
        //#else
        Poses.rotateZ(g.pose(), radians);
        //#endif
    }

    @Override
    public void clip(int x1, int y1, int x2, int y2) {
        flush();
        paint();
        // Never outside the window: a screen that slides in starts a few pixels off its edge, and 26.4 closes the game over a
        // clip that begins there („Scissor at -8, 92 … is out of bounds for render area”).
        x1 = Math.max(0, Math.min(x1, g.guiWidth()));
        y1 = Math.max(0, Math.min(y1, g.guiHeight()));
        x2 = Math.max(x1, Math.min(x2, g.guiWidth()));
        y2 = Math.max(y1, Math.min(y2, g.guiHeight()));
        // Our rectangle is already in screen space; newer versions would transform it once more.
        //#if MC >= 1.21.6
        g.pose().pushMatrix();
        g.pose().identity();
        g.enableScissor(x1, y1, x2, y2);
        g.pose().popMatrix();
        clips.push(new net.minecraft.client.gui.navigation.ScreenRectangle(x1, y1, x2 - x1, y2 - y1)); // (already cut to the one around it, see Draw.clip)
        //#elif MC >= 1.21.2
        g.pose().pushPose();
        g.pose().setIdentity();
        g.enableScissor(x1, y1, x2, y2);
        g.pose().popPose();
        //#else
        g.enableScissor(x1, y1, x2, y2);
        //#endif
    }

    @Override
    public void unclip() {
        flush();
        paint();
        g.disableScissor();
        //#if MC >= 1.21.6
        if (!clips.isEmpty()) clips.pop();
        //#endif
    }
}
