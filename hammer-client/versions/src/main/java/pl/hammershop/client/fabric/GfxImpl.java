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

    void begin(GuiGraphicsExtractor graphics) {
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
    }

    private static Identifier id(String texture) {
        return TEXTURES.computeIfAbsent(texture, t -> Identifier.fromNamespaceAndPath("hammerclient", "textures/" + t + ".png"));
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

    @Override
    public void fill(int x1, int y1, int x2, int y2, int argb) {
        flush();
        next(DrawOrder.FILL);
        g.fill(x1, y1, x2, y2, argb);
    }

    @Override
    public void gradient(int x1, int y1, int x2, int y2, int argbTop, int argbBottom) {
        flush();
        next(DrawOrder.FILL);
        g.fillGradient(x1, y1, x2, y2, argbTop, argbBottom);
    }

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
        int c = batchColor;
        //#if MC >= 1.17
        RenderSystem.setShaderTexture(0, batchTexture);
        RenderSystem.setShader(GameRenderer::getPositionTexShader);
        RenderSystem.setShaderColor(((c >> 16) & 255) / 255f, ((c >> 8) & 255) / 255f, (c & 255) / 255f, (c >>> 24) / 255f);
        //#else
        // (1.16 and older draw with the fixed-function pipeline; its alpha test would cut soft edges the same way)
        Minecraft.getInstance().getTextureManager().bind(batchTexture);
        RenderSystem.enableTexture();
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
        //#else
        RenderSystem.color4f(1f, 1f, 1f, 1f);
        RenderSystem.defaultAlphaFunc();
        //#endif
    }

    @Override
    public void image(String texture, int x, int y, int w, int h, float u, float v, int uw, int vh, int texW, int texH, int argb) {
        Identifier id = id(texture);
        if (batch == null || argb != batchColor || !id.equals(batchTexture)) {
            flush();
            batchTexture = id;
            batchColor = argb;
            //#if MC >= 1.21
            batch = Tesselator.getInstance().begin(VertexFormat.Mode.QUADS, DefaultVertexFormat.POSITION_TEX);
            //#else
            // our own builder: the game's shared one may be needed by a screen drawn while ours is still open
            batch = OWN;
            //#if MC >= 1.17
            batch.begin(VertexFormat.Mode.QUADS, DefaultVertexFormat.POSITION_TEX);
            //#else
            batch.begin(org.lwjgl.opengl.GL11.GL_QUADS, DefaultVertexFormat.POSITION_TEX);
            //#endif
            //#endif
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
        // Our rectangle is already in screen space; newer versions would transform it once more.
        //#if MC >= 1.21.6
        g.pose().pushMatrix();
        g.pose().identity();
        g.enableScissor(x1, y1, x2, y2);
        g.pose().popMatrix();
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
    }
}
