package pl.hammershop.client.fabric;

//#if MC >= 1.17 && MC < 1.21.5
import com.mojang.blaze3d.systems.RenderSystem;
import com.mojang.blaze3d.vertex.BufferBuilder;
//#if MC >= 1.21
import com.mojang.blaze3d.vertex.ByteBufferBuilder;
import com.mojang.blaze3d.vertex.MeshData;
//#endif
import com.mojang.blaze3d.vertex.DefaultVertexFormat;
import com.mojang.blaze3d.vertex.VertexBuffer;
import com.mojang.blaze3d.vertex.VertexFormat;
import org.joml.Matrix4f;
import pl.hammershop.client.api.KeptMesh;

/**
 * A mesh of our HUD in the graphics card's own memory (1.17 – 1.21.4, where a flat screen is drawn piece by piece): sent once
 * when it changes, then drawn with one call a frame. The pieces of a HUD live as long as the game.
 */
final class KeptBuffer {
    private static final int PLAIN = 0, TINTED = 1, COLORED = 2;
    //#if MC >= 1.21
    private static ByteBufferBuilder room;
    //#else
    private static BufferBuilder room;
    //#endif

    private final VertexBuffer buffer;
    private int version = -1;

    private KeptBuffer() {
        //#if MC >= 1.21.2
        buffer = new VertexBuffer(com.mojang.blaze3d.buffers.BufferUsage.DYNAMIC_WRITE);
        //#elif MC >= 1.20
        buffer = new VertexBuffer(VertexBuffer.Usage.DYNAMIC);
        //#else
        buffer = new VertexBuffer();
        //#endif
    }

    /** What is kept of this mesh on the card, brought up to date. */
    static KeptBuffer of(KeptMesh m) {
        KeptBuffer b = m.own instanceof KeptBuffer k ? k : null;
        if (b == null) m.own = b = new KeptBuffer();
        if (b.version != m.version) {
            b.version = m.version;
            b.send(m);
        }
        return b;
    }

    private void send(KeptMesh m) {
        int kind = m.texture == null ? PLAIN : m.tinted ? TINTED : COLORED;
        VertexFormat format = kind == PLAIN ? DefaultVertexFormat.POSITION_COLOR : kind == TINTED ? DefaultVertexFormat.POSITION_TEX : DefaultVertexFormat.POSITION_TEX_COLOR;
        float[] xy = m.xy, uv = m.uv;
        int[] argb = m.argb;
        //#if MC >= 1.21
        if (room == null) room = new ByteBufferBuilder(1 << 18);
        BufferBuilder to = new BufferBuilder(room, VertexFormat.Mode.QUADS, format);
        for (int i = 0; i < m.corners; i++) {
            to.addVertex(xy[i * 2], xy[i * 2 + 1], 0f);
            if (kind != PLAIN) to.setUv(uv[i * 2], uv[i * 2 + 1]);
            if (kind != TINTED) to.setColor(argb[i]);
        }
        MeshData mesh = to.build();
        if (mesh == null) return;
        buffer.bind();
        buffer.upload(mesh);
        VertexBuffer.unbind();
        //#else
        if (room == null) room = new BufferBuilder(1 << 18);
        BufferBuilder to = room;
        to.begin(VertexFormat.Mode.QUADS, format);
        for (int i = 0; i < m.corners; i++) {
            to.vertex(xy[i * 2], xy[i * 2 + 1], 0f);
            if (kind != PLAIN) to.uv(uv[i * 2], uv[i * 2 + 1]);
            int c = argb[i];
            if (kind != TINTED) to.color((c >> 16) & 255, (c >> 8) & 255, c & 255, c >>> 24);
            to.endVertex();
        }
        //#if MC >= 1.19
        BufferBuilder.RenderedBuffer mesh = to.end();
        buffer.bind();
        buffer.upload(mesh);
        VertexBuffer.unbind();
        //#else
        to.end();
        buffer.upload(to);
        //#endif
        //#endif
    }

    /** With the shader, the picture and the blending that are set right now. */
    void draw(Matrix4f pose) {
        //#if MC >= 1.19.3
        Matrix4f view = new Matrix4f(RenderSystem.getModelViewMatrix()).mul(pose);
        //#else
        Matrix4f view = RenderSystem.getModelViewMatrix().copy();
        view.multiply(pose);
        //#endif
        //#if MC >= 1.19
        buffer.bind();
        buffer.drawWithShader(view, RenderSystem.getProjectionMatrix(), RenderSystem.getShader());
        VertexBuffer.unbind();
        //#else
        buffer.drawWithShader(view, RenderSystem.getProjectionMatrix(), RenderSystem.getShader());
        //#endif
    }
}
//#endif
