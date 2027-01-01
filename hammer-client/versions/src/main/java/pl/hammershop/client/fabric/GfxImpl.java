package pl.hammershop.client.fabric;

import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.resources.Identifier;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.Items;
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

    //#if MC >= 1.21.6
    @Override
    public void fill(int x1, int y1, int x2, int y2, int argb) {
        gradient(x1, y1, x2, y2, argb, argb);
    }

    @Override
    public void gradient(int x1, int y1, int x2, int y2, int argbTop, int argbBottom) {
        quad(null, Math.min(x1, x2), Math.min(y1, y2), Math.max(x1, x2), Math.max(y1, y2), 0f, 0f, 0f, 0f, argbTop, argbBottom);
    }
    //#elif MC >= 1.21.2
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
    // The game keeps every shape of the frame and compares each new one with all before it (which lie over each other?), so a
    // thousand letters handed over one by one took milliseconds of every frame. Ours are joined first: shapes that follow each
    // other with the same picture and the same clip, and lie close together – a line of text, the nine parts of a shadow, a
    // plate with its edge – go to the game as one. What they look like and what lies on what stays the same.
    private static final int ROOM = 1 << 14;
    private float[] shapeXy = new float[1024];
    private float[] shapeUv = new float[1024];
    private int[] shapeColors = new int[512];
    private int shapeCorners;
    private String shapeTexture;
    private float left, top, right, bottom;
    /** The area of every shape joined so far: a far one would make the whole much larger than its parts. */
    private float covered;

    /** Room for shapes of this picture that cover this part of the screen; false = none of it can be seen. */
    private boolean join(String texture, float x0, float y0, float x1, float y1, int more) {
        net.minecraft.client.gui.navigation.ScreenRectangle clip = clips.peek();
        if (clip != null && (x1 <= clip.left() || x0 >= clip.right() || y1 <= clip.top() || y0 >= clip.bottom())) return false; // scrolled out of sight
        float area = (x1 - x0) * (y1 - y0);
        if (shapeCorners > 0) {
            float l = Math.min(left, x0), t = Math.min(top, y0), r = Math.max(right, x1), b = Math.max(bottom, y1);
            if (java.util.Objects.equals(shapeTexture, texture) && shapeCorners + more <= ROOM && (r - l) * (b - t) <= 1.5f * (covered + area) + 256f) {
                left = l;
                top = t;
                right = r;
                bottom = b;
                covered += area;
            } else {
                flush();
            }
        }
        if (shapeCorners == 0) {
            shapeTexture = texture;
            left = x0;
            top = y0;
            right = x1;
            bottom = y1;
            covered = area;
        }
        room(shapeCorners + more);
        return true;
    }

    private void room(int need) {
        if (need <= shapeColors.length) return;
        int size = Math.max(need, shapeColors.length * 2);
        shapeXy = java.util.Arrays.copyOf(shapeXy, size * 2);
        shapeUv = java.util.Arrays.copyOf(shapeUv, size * 2);
        shapeColors = java.util.Arrays.copyOf(shapeColors, size);
    }

    /** An upright rectangle of the current space. */
    private void quad(String texture, float x0, float y0, float x1, float y1, float u0, float v0, float u1, float v1, int argbTop, int argbBottom) {
        org.joml.Matrix3x2fStack m = g.pose();
        float ax = m.m00() * x0 + m.m10() * y0 + m.m20(), ay = m.m01() * x0 + m.m11() * y0 + m.m21();
        float bx = m.m00() * x0 + m.m10() * y1 + m.m20(), by = m.m01() * x0 + m.m11() * y1 + m.m21();
        float cx = m.m00() * x1 + m.m10() * y1 + m.m20(), cy = m.m01() * x1 + m.m11() * y1 + m.m21();
        float dx = m.m00() * x1 + m.m10() * y0 + m.m20(), dy = m.m01() * x1 + m.m11() * y0 + m.m21();
        if (!join(texture, Math.min(Math.min(ax, bx), Math.min(cx, dx)), Math.min(Math.min(ay, by), Math.min(cy, dy)),
                Math.max(Math.max(ax, bx), Math.max(cx, dx)), Math.max(Math.max(ay, by), Math.max(cy, dy)), 4)) return;
        corner(ax, ay, u0, v0, argbTop);
        corner(bx, by, u0, v1, argbBottom);
        corner(cx, cy, u1, v1, argbBottom);
        corner(dx, dy, u1, v0, argbTop);
    }

    private void corner(float x, float y, float u, float v, int c) {
        int i = shapeCorners++;
        shapeXy[i * 2] = x;
        shapeXy[i * 2 + 1] = y;
        shapeUv[i * 2] = u;
        shapeUv[i * 2 + 1] = v;
        shapeColors[i] = c;
    }

    @Override
    public void mesh(String texture, float[] xy, float[] uv, int[] argb, int corners) {
        if (corners <= 0) return;
        org.joml.Matrix3x2fStack m = g.pose();
        float a = m.m00(), b = m.m01(), c = m.m10(), d = m.m11(), e = m.m20(), f = m.m21();
        // written behind what is joined already, in one go; whether it may stay there shows when its size is known
        room(shapeCorners + corners);
        float[] to = shapeXy;
        int from = shapeCorners * 2;
        float x0 = Float.MAX_VALUE, y0 = Float.MAX_VALUE, x1 = -Float.MAX_VALUE, y1 = -Float.MAX_VALUE;
        for (int i = 0; i < corners * 2; i += 2) {
            float x = a * xy[i] + c * xy[i + 1] + e, y = b * xy[i] + d * xy[i + 1] + f;
            to[from + i] = x;
            to[from + i + 1] = y;
            if (x < x0) x0 = x;
            if (x > x1) x1 = x;
            if (y < y0) y0 = y;
            if (y > y1) y1 = y;
        }
        if (!join(texture, x0, y0, x1, y1, corners)) return;
        if (shapeCorners * 2 != from) System.arraycopy(shapeXy, from, shapeXy, 0, corners * 2); // (it begins a shape of its own)
        if (texture != null) System.arraycopy(uv, 0, shapeUv, shapeCorners * 2, corners * 2);
        System.arraycopy(argb, 0, shapeColors, shapeCorners, corners);
        shapeCorners += corners;
    }

    @Override
    public void image(String texture, int x, int y, int w, int h, float u, float v, int uw, int vh, int texW, int texH, int argb) {
        quad(texture, x, y, x + w, y + h, u / texW, v / texH, (u + uw) / texW, (v + vh) / texH, argb, argb);
    }

    private net.minecraft.client.gui.render.TextureSetup setup(String texture) {
        if (texture == null) return net.minecraft.client.gui.render.TextureSetup.noTexture();
        if (texture.equals(GlassBlur.TEXTURE)) return GlassBlur.setup();
        //#if MC >= 26.4
        net.minecraft.client.renderer.texture.TextureHandle t = mc.getTextureManager().getTexture(id(texture));
        return net.minecraft.client.gui.render.TextureSetup.singleTexture(t.textureView(), t.sampler());
        //#elif MC >= 1.21.11
        net.minecraft.client.renderer.texture.AbstractTexture t = mc.getTextureManager().getTexture(id(texture));
        return net.minecraft.client.gui.render.TextureSetup.singleTexture(t.getTextureView(), t.getSampler());
        //#else
        return net.minecraft.client.gui.render.TextureSetup.singleTexture(mc.getTextureManager().getTexture(id(texture)).getTextureView());
        //#endif
    }

    /** What was joined goes to the game, which draws the whole frame later. */
    private void flush() {
        int corners = shapeCorners;
        if (corners == 0) return;
        shapeCorners = 0;
        String texture = shapeTexture;
        net.minecraft.client.gui.render.TextureSetup setup = setup(texture);
        if (setup == null) return;
        int l = (int) Math.floor(left), t0 = (int) Math.floor(top);
        net.minecraft.client.gui.navigation.ScreenRectangle bounds = new net.minecraft.client.gui.navigation.ScreenRectangle(l, t0, (int) Math.ceil(right) - l, (int) Math.ceil(bottom) - t0);
        net.minecraft.client.gui.navigation.ScreenRectangle clip = clips.peek();
        if (clip != null) {
            bounds = clip.intersection(bounds);
            if (bounds == null) return;
        }
        Shape shape = new Shape(setup, java.util.Arrays.copyOf(shapeXy, corners * 2), texture == null ? null : java.util.Arrays.copyOf(shapeUv, corners * 2),
                java.util.Arrays.copyOf(shapeColors, corners), clip, bounds);
        //#if MC >= 26.1
        ((pl.hammershop.client.fabric.mixin.GuiGraphicsAccessor) g).getHammerState().addGuiElement(shape);
        //#else
        ((pl.hammershop.client.fabric.mixin.GuiGraphicsAccessor) g).getHammerState().submitGuiElement(shape);
        //#endif
    }

    /** A mesh that stays for many frames is handed over as it is; the game asks it for its corners when it draws. */
    @Override
    public void kept(pl.hammershop.client.api.KeptMesh m) {
        flush();
        net.minecraft.client.gui.render.TextureSetup setup = setup(m.texture);
        if (setup == null || m.corners == 0) return;
        KeptShape shape = m.own instanceof KeptShape s ? s : null;
        if (shape == null) m.own = shape = new KeptShape(m);
        shape.setup = setup;
        int l = Math.max(0, (int) Math.floor(m.left)), t = Math.max(0, (int) Math.floor(m.top));
        int r = Math.min(g.guiWidth(), (int) Math.ceil(m.right)), b = Math.min(g.guiHeight(), (int) Math.ceil(m.bottom));
        shape.clip = m.clip == null ? null : rectangle(m.clip[0], m.clip[1], m.clip[2], m.clip[3]);
        if (m.clip != null) {
            l = Math.max(l, m.clip[0]);
            t = Math.max(t, m.clip[1]);
            r = Math.min(r, m.clip[2]);
            b = Math.min(b, m.clip[3]);
        }
        if (r <= l || b <= t) return;
        if (shape.bounds == null || shape.bounds.left() != l || shape.bounds.top() != t || shape.bounds.right() != r || shape.bounds.bottom() != b) shape.bounds = rectangle(l, t, r, b);
        //#if MC >= 26.1
        ((pl.hammershop.client.fabric.mixin.GuiGraphicsAccessor) g).getHammerState().addGuiElement(shape);
        //#else
        ((pl.hammershop.client.fabric.mixin.GuiGraphicsAccessor) g).getHammerState().submitGuiElement(shape);
        //#endif
    }

    private net.minecraft.client.gui.navigation.ScreenRectangle rectangle(int x1, int y1, int x2, int y2) {
        x1 = Math.max(0, Math.min(x1, g.guiWidth()));
        y1 = Math.max(0, Math.min(y1, g.guiHeight()));
        return new net.minecraft.client.gui.navigation.ScreenRectangle(x1, y1, Math.max(0, Math.min(x2, g.guiWidth()) - x1), Math.max(0, Math.min(y2, g.guiHeight()) - y1));
    }

    private static final class KeptShape implements net.minecraft.client.renderer.state.gui.GuiElementRenderState {
        private final pl.hammershop.client.api.KeptMesh mesh;
        private final Bulk.Bytes bytes = new Bulk.Bytes();
        private net.minecraft.client.gui.render.TextureSetup setup;
        private net.minecraft.client.gui.navigation.ScreenRectangle clip, bounds;

        KeptShape(pl.hammershop.client.api.KeptMesh mesh) {
            this.mesh = mesh;
        }

        @Override
        //#if MC >= 26.4
        public GuiPipeline pipeline() {
            return mesh.texture == null ? GuiPipeline.DEFAULT : GuiPipeline.TEXTURED;
        }
        //#elif MC >= 26.3
        public com.mojang.renderpearl.api.pipeline.RenderPipeline pipeline() {
            return mesh.texture == null ? RenderPipelines.GUI : RenderPipelines.GUI_TEXTURED;
        }
        //#else
        public com.mojang.blaze3d.pipeline.RenderPipeline pipeline() {
            return mesh.texture == null ? RenderPipelines.GUI : RenderPipelines.GUI_TEXTURED;
        }
        //#endif

        @Override
        public net.minecraft.client.gui.render.TextureSetup textureSetup() {
            return setup;
        }

        @Override
        public net.minecraft.client.gui.navigation.ScreenRectangle scissorArea() {
            return clip;
        }

        @Override
        public net.minecraft.client.gui.navigation.ScreenRectangle bounds() {
            return bounds;
        }

        @Override
        //#if MC >= 1.21.9
        public void buildVertices(com.mojang.blaze3d.vertex.VertexConsumer to) {
            Bulk.write(to, mesh, bytes, 0f);
        }
        //#else
        public void buildVertices(com.mojang.blaze3d.vertex.VertexConsumer to, float z) {
            Bulk.write(to, mesh, bytes, z);
        }
        //#endif
    }

    private final java.util.ArrayDeque<net.minecraft.client.gui.navigation.ScreenRectangle> clips = new java.util.ArrayDeque<>();

    /** One mesh as the game's GUI keeps it until the frame is drawn. */
    private record Shape(net.minecraft.client.gui.render.TextureSetup textureSetup, float[] xy, float[] uv, int[] argb,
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
            float[] xy = this.xy, uv = this.uv;
            int[] argb = this.argb;
            for (int i = 0; i < argb.length; i++) {
                // (they lie in the screen's space already)
                //#if MC >= 1.21.9
                com.mojang.blaze3d.vertex.VertexConsumer v = to.addVertex(xy[i * 2], xy[i * 2 + 1], 0f);
                //#else
                com.mojang.blaze3d.vertex.VertexConsumer v = to.addVertex(xy[i * 2], xy[i * 2 + 1], z);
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

    //#if MC >= 1.21.5
    @Override
    public void kept(pl.hammershop.client.api.KeptMesh m) {
        if (m.corners == 0) return;
        if (m.clip != null) clip(m.clip[0], m.clip[1], m.clip[2], m.clip[3]);
        next(m.texture == null ? DrawOrder.FILL : m.texture);
        com.mojang.blaze3d.vertex.VertexConsumer to = ((pl.hammershop.client.fabric.mixin.GuiGraphicsAccessor) g).getHammerSource()
                .getBuffer(m.texture == null ? RenderType.gui() : RenderType.guiTextured(id(m.texture)));
        org.joml.Matrix4f p = g.pose().last().pose();
        Bulk.write(to, m, p.m00(), p.m01(), p.m10(), p.m11(), p.m30(), p.m31(), p.m32());
        if (m.clip != null) unclip();
    }
    //#else
    /** A mesh that stays for many frames lies in the graphics card's own memory; only a changed one is sent again. */
    @Override
    public void kept(pl.hammershop.client.api.KeptMesh m) {
        if (m.corners == 0) return;
        flush();
        paint();
        if (m.clip != null) clip(m.clip[0], m.clip[1], m.clip[2], m.clip[3]);
        RenderType type = m.texture == null ? RenderType.gui() : RenderType.guiTextured(id(m.texture));
        type.setupRenderState();
        KeptBuffer.of(m).draw(g.pose().last().pose());
        type.clearRenderState();
        if (m.clip != null) unclip();
    }
    //#endif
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

    //#if MC >= 1.21.2 && MC < 1.21.6
    private void flush() {
        // the game batches for us
    }

    @Override
    public void image(String texture, int x, int y, int w, int h, float u, float v, int uw, int vh, int texW, int texH, int argb) {
        next(texture);
        g.blit(RenderType::guiTextured, id(texture), x, y, u, v, w, h, uw, vh, texW, texH, argb);
    }
    //#elif MC < 1.21.2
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
        ready(batchKind, batchTexture, batchKind == TINTED ? batchColor : -1);
        //#if MC >= 1.19
        BufferUploader.drawWithShader(mesh);
        //#else
        BufferUploader.end(mesh);
        //#endif
        done(batchKind);
    }

    /** The shader, the picture, the tint and the blending for a batch of this kind. */
    private static void ready(int kind, Identifier texture, int c) {
        //#if MC >= 1.17
        if (kind != PLAIN) RenderSystem.setShaderTexture(0, texture);
        if (kind == TINTED) RenderSystem.setShader(GameRenderer::getPositionTexShader);
        else if (kind == PLAIN) RenderSystem.setShader(GameRenderer::getPositionColorShader);
        else RenderSystem.setShader(GameRenderer::getPositionTexColorShader);
        //#if MC < 1.19.4
        if (kind == PLAIN) RenderSystem.disableTexture();
        //#endif
        RenderSystem.setShaderColor(((c >> 16) & 255) / 255f, ((c >> 8) & 255) / 255f, (c & 255) / 255f, (c >>> 24) / 255f);
        //#else
        // (1.16 and older draw with the fixed-function pipeline; its alpha test would cut soft edges the same way)
        if (kind == PLAIN) RenderSystem.disableTexture();
        else {
            Minecraft.getInstance().getTextureManager().bind(texture);
            RenderSystem.enableTexture();
        }
        RenderSystem.shadeModel(org.lwjgl.opengl.GL11.GL_SMOOTH);
        RenderSystem.alphaFunc(org.lwjgl.opengl.GL11.GL_GREATER, 0f);
        RenderSystem.color4f(((c >> 16) & 255) / 255f, ((c >> 8) & 255) / 255f, (c & 255) / 255f, (c >>> 24) / 255f);
        //#endif
        RenderSystem.enableBlend();
        RenderSystem.defaultBlendFunc();
    }

    /** … and the game's own state again. */
    private static void done(int kind) {
        //#if MC >= 1.17
        RenderSystem.setShaderColor(1f, 1f, 1f, 1f);
        //#if MC < 1.19.4
        if (kind == PLAIN) RenderSystem.enableTexture();
        //#endif
        //#else
        RenderSystem.color4f(1f, 1f, 1f, 1f);
        RenderSystem.shadeModel(org.lwjgl.opengl.GL11.GL_FLAT);
        RenderSystem.enableTexture();
        RenderSystem.defaultAlphaFunc();
        //#endif
    }

    @Override
    public boolean tintsApart() {
        return true; // (see above: one tint for a whole picture, or a colour per corner)
    }

    @Override
    public void kept(pl.hammershop.client.api.KeptMesh m) {
        if (m.corners == 0) return;
        flush();
        if (m.clip != null) clip(m.clip[0], m.clip[1], m.clip[2], m.clip[3]);
        int kind = m.texture == null ? PLAIN : m.tinted ? TINTED : COLORED;
        //#if MC >= 1.17
        // (in the graphics card's own memory; only a changed one is sent again)
        KeptBuffer buffer = KeptBuffer.of(m);
        ready(kind, m.texture == null ? null : id(m.texture), kind == TINTED ? m.tint : -1);
        buffer.draw(g.pose().last().pose());
        done(kind);
        //#else
        if (kind == TINTED) {
            batchTexture = id(m.texture);
            batchColor = m.tint;
            open(TINTED);
            Matrix4f p = g.pose().last().pose();
            for (int i = 0; i < m.corners; i++) batch.vertex(p, m.xy[i * 2], m.xy[i * 2 + 1], 0).uv(m.uv[i * 2], m.uv[i * 2 + 1]).endVertex();
        } else mesh(m.texture, m.xy, m.uv, m.argb, m.corners);
        flush();
        //#endif
        if (m.clip != null) unclip();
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

    private static final java.util.Map<String, ItemStack> SAMPLES = new java.util.HashMap<>();

    /** What stands in the HUD editor for armour and items one does not have („sample:helmet”). */
    private static ItemStack sample(String name) {
        try {
            return SAMPLES.computeIfAbsent(name, n -> switch (n) {
                case "sample:helmet" -> new ItemStack(Items.DIAMOND_HELMET);
                case "sample:chestplate" -> new ItemStack(Items.DIAMOND_CHESTPLATE);
                case "sample:totem" -> new ItemStack(Items.TOTEM_OF_UNDYING);
                case "sample:arrow" -> new ItemStack(Items.ARROW);
                default -> ItemStack.EMPTY;
            });
        } catch (RuntimeException early) { // (the newest versions know what an item is like only once a world has been opened)
            return ItemStack.EMPTY;
        }
    }

    @Override
    public void item(Object stack, int x, int y) {
        if (stack instanceof String name) stack = sample(name);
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
    public void above() {
        //#if MC < 1.21.6
        flush();
        paint();
        g.pose().translate(0f, 0f, 400f); // (items with their numbers reach 350)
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
