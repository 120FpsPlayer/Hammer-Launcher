package pl.hammershop.client.legacy;

import com.mojang.blaze3d.platform.GlStateManager;
import net.minecraft.client.MinecraftClient;
import net.minecraft.client.render.BufferBuilder;
import net.minecraft.client.render.DiffuseLighting;
import net.minecraft.client.render.Tessellator;
import net.minecraft.client.render.VertexFormats;
import net.minecraft.client.util.Window;
import net.minecraft.item.ItemStack;
import net.minecraft.item.Items;
import net.minecraft.util.Identifier;
import org.lwjgl.opengl.GL11;
import org.lwjgl.opengl.GL15;
import pl.hammershop.client.api.Gfx;
import pl.hammershop.client.api.KeptMesh;

import java.util.ArrayDeque;
import java.util.Deque;
import java.util.HashMap;
import java.util.Map;

/**
 * {@link Gfx} on the fixed-function OpenGL of the Legacy Fabric games (1.8.9): the game's GL state manager, its
 * matrix stack and its tessellator. One instance, re-aimed every frame.
 */
final class LegacyGfx implements Gfx {
    private static final Map<String, Identifier> TEXTURES = new HashMap<>();
    private MinecraftClient mc;
    private Window window;
    private int depth;
    /** Clip rectangles in GUI pixels, the innermost on top (each one already cut to the one below it). */
    private final Deque<int[]> clips = new ArrayDeque<>();

    // Images that share a texture and a tint go to the GPU in one draw.
    private boolean batching;
    private Identifier batchTexture;
    private int batchColor;

    void begin() {
        mc = MinecraftClient.getInstance();
        window = new Window(mc);
        depth = 0;
        GlStateManager.pushMatrix();
        GlStateManager.enableBlend();
        GlStateManager.blendFuncSeparate(GL11.GL_SRC_ALPHA, GL11.GL_ONE_MINUS_SRC_ALPHA, GL11.GL_ONE, GL11.GL_ZERO);
        GlStateManager.disableLighting();
        GlStateManager.disableFog();
        GlStateManager.enableAlphaTest();
        // soft shadows and glows must not be cut where they fade out
        GlStateManager.alphaFunc(GL11.GL_GREATER, 0f);
        GlStateManager.color(1f, 1f, 1f, 1f);
    }

    /** Must be called when the frame's drawing is done: everything as the game expects it again. */
    void end() {
        flush();
        while (depth > 0) pop();
        if (!clips.isEmpty()) {
            clips.clear();
            GL11.glDisable(GL11.GL_SCISSOR_TEST);
        }
        GlStateManager.popMatrix();
        GlStateManager.alphaFunc(GL11.GL_GREATER, 0.1f);
        GlStateManager.color(1f, 1f, 1f, 1f);
        GlStateManager.enableTexture();
        GlStateManager.shadeModel(GL11.GL_FLAT);
        GlStateManager.disableBlend();
    }

    static Identifier id(String texture) {
        // (a picture of the game's own is named in full: "minecraft:skins/…" – a player's face)
        return TEXTURES.computeIfAbsent(texture, t -> t.indexOf(':') > 0 ? new Identifier(t) : new Identifier("hammerclient", "textures/" + t + ".png"));
    }

    @Override
    public int width() {
        return window.getWidth();
    }

    @Override
    public int height() {
        return window.getHeight();
    }

    @Override
    public double guiScale() {
        return window.getScaleFactor();
    }

    private static void color(int argb) {
        GlStateManager.color((argb >> 16 & 255) / 255f, (argb >> 8 & 255) / 255f, (argb & 255) / 255f, (argb >>> 24) / 255f);
    }

    @Override
    public void fill(int x1, int y1, int x2, int y2, int argb) {
        gradient(x1, y1, x2, y2, argb, argb);
    }

    @Override
    public void gradient(int x1, int y1, int x2, int y2, int argbTop, int argbBottom) {
        flush();
        if (x1 > x2) {
            int t = x1;
            x1 = x2;
            x2 = t;
        }
        if (y1 > y2) {
            int t = y1;
            y1 = y2;
            y2 = t;
        }
        GlStateManager.disableTexture();
        GlStateManager.enableBlend();
        GlStateManager.shadeModel(GL11.GL_SMOOTH);
        GlStateManager.color(1f, 1f, 1f, 1f);
        Tessellator t = Tessellator.getInstance();
        BufferBuilder b = t.getBuffer();
        b.begin(GL11.GL_QUADS, VertexFormats.POSITION_COLOR);
        b.vertex(x2, y1, 0).color(argbTop >> 16 & 255, argbTop >> 8 & 255, argbTop & 255, argbTop >>> 24).next();
        b.vertex(x1, y1, 0).color(argbTop >> 16 & 255, argbTop >> 8 & 255, argbTop & 255, argbTop >>> 24).next();
        b.vertex(x1, y2, 0).color(argbBottom >> 16 & 255, argbBottom >> 8 & 255, argbBottom & 255, argbBottom >>> 24).next();
        b.vertex(x2, y2, 0).color(argbBottom >> 16 & 255, argbBottom >> 8 & 255, argbBottom & 255, argbBottom >>> 24).next();
        t.draw();
        GlStateManager.shadeModel(GL11.GL_FLAT);
        GlStateManager.enableTexture();
    }

    @Override
    public void mesh(String texture, float[] xy, float[] uv, int[] argb, int corners) {
        if (corners <= 0) return;
        flush();
        if (texture == null) GlStateManager.disableTexture();
        else {
            mc.getTextureManager().bindTexture(id(texture));
            GlStateManager.enableTexture();
        }
        GlStateManager.enableBlend();
        GlStateManager.shadeModel(GL11.GL_SMOOTH);
        GlStateManager.color(1f, 1f, 1f, 1f);
        Tessellator t = Tessellator.getInstance();
        BufferBuilder b = t.getBuffer();
        b.begin(GL11.GL_QUADS, texture == null ? VertexFormats.POSITION_COLOR : VertexFormats.POSITION_TEXTURE_COLOR);
        for (int i = 0; i < corners; i++) {
            int c = argb[i];
            b.vertex(xy[i * 2], xy[i * 2 + 1], 0);
            if (texture != null) b.texture(uv[i * 2], uv[i * 2 + 1]);
            b.color(c >> 16 & 255, c >> 8 & 255, c & 255, c >>> 24).next();
        }
        t.draw();
        GlStateManager.shadeModel(GL11.GL_FLAT);
        GlStateManager.enableTexture();
    }

    /** A mesh of the HUD in the graphics card's own memory: sent once when it changes, then drawn with one call a frame. */
    private static final class Buffer {
        private static final int STRIDE = 20; // x, y, u, v, colour
        private static java.nio.ByteBuffer room;
        private final int id = GL15.glGenBuffers();
        private int version = -1;

        void send(KeptMesh m) {
            version = m.version;
            int bytes = m.corners * STRIDE;
            if (room == null || room.capacity() < bytes) room = org.lwjgl.BufferUtils.createByteBuffer(Math.max(1 << 16, bytes * 3 / 2));
            room.clear();
            for (int i = 0; i < m.corners; i++) {
                int c = m.argb[i];
                room.putFloat(m.xy[i * 2]).putFloat(m.xy[i * 2 + 1]);
                room.putFloat(m.uv[i * 2]).putFloat(m.uv[i * 2 + 1]);
                room.put((byte) (c >> 16)).put((byte) (c >> 8)).put((byte) c).put((byte) (c >>> 24));
            }
            room.flip();
            GL15.glBufferData(GL15.GL_ARRAY_BUFFER, room, GL15.GL_DYNAMIC_DRAW);
        }
    }

    @Override
    public void kept(KeptMesh m) {
        if (m.corners == 0) return;
        flush();
        if (m.clip != null) clip(m.clip[0], m.clip[1], m.clip[2], m.clip[3]);
        if (m.texture == null) GlStateManager.disableTexture();
        else {
            mc.getTextureManager().bindTexture(id(m.texture));
            GlStateManager.enableTexture();
        }
        GlStateManager.enableBlend();
        GlStateManager.shadeModel(GL11.GL_SMOOTH);
        GlStateManager.color(1f, 1f, 1f, 1f);
        Buffer b = m.own instanceof Buffer k ? k : null;
        if (b == null) m.own = b = new Buffer();
        GL15.glBindBuffer(GL15.GL_ARRAY_BUFFER, b.id);
        if (b.version != m.version) b.send(m);
        GL11.glVertexPointer(2, GL11.GL_FLOAT, Buffer.STRIDE, 0L);
        GL11.glEnableClientState(GL11.GL_VERTEX_ARRAY);
        GL11.glColorPointer(4, GL11.GL_UNSIGNED_BYTE, Buffer.STRIDE, 16L);
        GL11.glEnableClientState(GL11.GL_COLOR_ARRAY);
        if (m.texture != null) {
            GL11.glTexCoordPointer(2, GL11.GL_FLOAT, Buffer.STRIDE, 8L);
            GL11.glEnableClientState(GL11.GL_TEXTURE_COORD_ARRAY);
        }
        GL11.glDrawArrays(GL11.GL_QUADS, 0, m.corners);
        GL11.glDisableClientState(GL11.GL_VERTEX_ARRAY);
        GL11.glDisableClientState(GL11.GL_COLOR_ARRAY);
        if (m.texture != null) GL11.glDisableClientState(GL11.GL_TEXTURE_COORD_ARRAY);
        GL15.glBindBuffer(GL15.GL_ARRAY_BUFFER, 0);
        GlStateManager.clearColor(); // (the card's own colour is the last corner's now – the game must not think it knows it)
        GlStateManager.shadeModel(GL11.GL_FLAT);
        GlStateManager.enableTexture();
        if (m.clip != null) unclip();
    }

    private void flush() {
        if (!batching) return;
        batching = false;
        mc.getTextureManager().bindTexture(batchTexture);
        GlStateManager.enableTexture();
        GlStateManager.enableBlend();
        color(batchColor);
        Tessellator.getInstance().draw();
        GlStateManager.color(1f, 1f, 1f, 1f);
    }

    @Override
    public void image(String texture, int x, int y, int w, int h, float u, float v, int uw, int vh, int texW, int texH, int argb) {
        Identifier id = id(texture);
        BufferBuilder b = Tessellator.getInstance().getBuffer();
        if (!batching || argb != batchColor || !id.equals(batchTexture)) {
            flush();
            batchTexture = id;
            batchColor = argb;
            batching = true;
            b.begin(GL11.GL_QUADS, VertexFormats.POSITION_TEXTURE);
        }
        double u0 = u / texW, u1 = (u + uw) / texW, v0 = v / texH, v1 = (v + vh) / texH;
        b.vertex(x, y, 0).texture(u0, v0).next();
        b.vertex(x, y + h, 0).texture(u0, v1).next();
        b.vertex(x + w, y + h, 0).texture(u1, v1).next();
        b.vertex(x + w, y, 0).texture(u1, v0).next();
    }

    @Override
    public int mcTextWidth(String text) {
        return mc.textRenderer.getStringWidth(text);
    }

    @Override
    public void mcText(String text, int x, int y, int argb, boolean shadow) {
        flush();
        // the game draws a colour with almost no alpha as fully opaque – such text is meant to be invisible
        if ((argb >>> 24) < 4) return;
        GlStateManager.enableBlend();
        mc.textRenderer.draw(text, x, y, argb, shadow);
        GlStateManager.color(1f, 1f, 1f, 1f);
    }

    private static final java.util.Map<String, ItemStack> SAMPLES = new java.util.HashMap<>();

    /** What stands in the HUD editor for armour and items one does not have („sample:helmet”; this version has no totem). */
    private static ItemStack sample(String name) {
        return SAMPLES.computeIfAbsent(name, n -> new ItemStack("sample:helmet".equals(n) ? Items.DIAMOND_HELMET
            : "sample:chestplate".equals(n) ? Items.DIAMOND_CHESTPLATE : "sample:arrow".equals(n) ? Items.ARROW : Items.GOLDEN_APPLE));
    }

    @Override
    public void item(Object stack, int x, int y) {
        if (stack instanceof String) stack = sample((String) stack);
        if (!(stack instanceof ItemStack)) return;
        flush();
        GlStateManager.pushMatrix();
        GlStateManager.enableRescaleNormal();
        GlStateManager.enableDepthTest();
        DiffuseLighting.enable();
        mc.getItemRenderer().renderInGuiWithOverrides((ItemStack) stack, x, y);
        DiffuseLighting.disable();
        GlStateManager.disableRescaleNormal();
        GlStateManager.disableDepthTest();
        GlStateManager.enableBlend();
        GlStateManager.blendFuncSeparate(GL11.GL_SRC_ALPHA, GL11.GL_ONE_MINUS_SRC_ALPHA, GL11.GL_ONE, GL11.GL_ZERO);
        GlStateManager.enableAlphaTest();
        GlStateManager.alphaFunc(GL11.GL_GREATER, 0f);
        GlStateManager.popMatrix();
        GlStateManager.color(1f, 1f, 1f, 1f);
    }

    @Override
    public void push() {
        flush();
        GlStateManager.pushMatrix();
        depth++;
    }

    @Override
    public void pop() {
        flush();
        if (depth <= 0) return;
        GlStateManager.popMatrix();
        depth--;
    }

    @Override
    public void translate(float x, float y) {
        flush();
        GlStateManager.translate(x, y, 0f);
    }

    @Override
    public void scale(float sx, float sy) {
        flush();
        GlStateManager.scale(sx, sy, 1f);
    }

    @Override
    public void rotate(float radians) {
        flush();
        GlStateManager.rotate((float) Math.toDegrees(radians), 0f, 0f, 1f);
    }

    @Override
    public void clip(int x1, int y1, int x2, int y2) {
        flush();
        int[] r = {x1, y1, x2, y2};
        int[] outer = clips.peek();
        if (outer != null) r = new int[]{Math.max(r[0], outer[0]), Math.max(r[1], outer[1]), Math.min(r[2], outer[2]), Math.min(r[3], outer[3])};
        clips.push(r);
        scissor(r);
    }

    @Override
    public void unclip() {
        flush();
        if (clips.isEmpty()) return;
        clips.pop();
        int[] outer = clips.peek();
        if (outer == null) GL11.glDisable(GL11.GL_SCISSOR_TEST);
        else scissor(outer);
    }

    private void scissor(int[] r) {
        int s = window.getScaleFactor();
        int w = Math.max(0, r[2] - r[0]), h = Math.max(0, r[3] - r[1]);
        GL11.glEnable(GL11.GL_SCISSOR_TEST);
        GL11.glScissor(r[0] * s, mc.height - r[3] * s, w * s, h * s);
    }
}
