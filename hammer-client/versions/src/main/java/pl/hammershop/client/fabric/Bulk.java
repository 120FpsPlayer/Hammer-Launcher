package pl.hammershop.client.fabric;

//#if MC >= 1.21.5
import com.mojang.blaze3d.vertex.BufferBuilder;
import com.mojang.blaze3d.vertex.DefaultVertexFormat;
import com.mojang.blaze3d.vertex.VertexConsumer;
//#if MC >= 26.4
import com.mojang.blaze3d.vertex.VertexFormat;
//#elif MC >= 26.3
import com.mojang.renderpearl.api.vertex.VertexFormat;
//#else
import com.mojang.blaze3d.vertex.VertexFormat;
//#endif
import org.lwjgl.system.MemoryUtil;
import pl.hammershop.client.api.KeptMesh;
import pl.hammershop.client.fabric.mixin.BufferBuilderAccessor;

import java.nio.ByteOrder;

/**
 * A finished mesh written into the game's vertex buffer as plain memory – the same bytes its own addVertex / setUv / setColor
 * would leave there, at a tenth of their time. Where the buffer is not the game's own or its vertices are made in another way, the
 * usual calls are made.
 */
final class Bulk {
    private static final boolean LITTLE = ByteOrder.nativeOrder() == ByteOrder.LITTLE_ENDIAN;

    private Bulk() {
    }

    /** The corners of one mesh as the bytes the game's buffer wants: made once, then only copied, frame after frame. */
    static final class Bytes {
        private long at;
        private int room, version = -1, corners, size;
        private float z;
    }

    /** A mesh that lies in the screen's own space, at the height z. */
    static void write(VertexConsumer to, KeptMesh m, Bytes kept, float z) {
        boolean textured = m.texture != null;
        int size = textured ? 24 : 16, n = m.corners;
        if (!(LITTLE && to instanceof BufferBuilder && to instanceof BufferBuilderAccessor w && w.getHammerVertices() >= 0 && w.getHammerElementsToFill() == 0
                && w.getHammerVertexSize() == size && w.getHammerFormat() == (textured ? DefaultVertexFormat.POSITION_TEX_COLOR : DefaultVertexFormat.POSITION_COLOR))) {
            write(to, m, 1, 0, 0, 1, 0, 0, z);
            return;
        }
        if (kept.version != m.version || kept.corners != n || kept.size != size || kept.z != z) {
            if (kept.room < n * size) {
                if (kept.at != 0) MemoryUtil.nmemFree(kept.at);
                kept.room = n * size * 3 / 2;
                kept.at = MemoryUtil.nmemAllocChecked(kept.room);
            }
            fill(kept.at, size, m, 1, 0, 0, 1, 0, 0, z);
            kept.version = m.version;
            kept.corners = n;
            kept.size = size;
            kept.z = z;
        }
        long p = w.getHammerBuffer().reserve(n * size);
        MemoryUtil.memCopy(kept.at, p, (long) n * size);
        done(w, p + (long) n * size - size, n);
    }

    // ── corners of what players wear ──

    /** One corner of an entity: its place, colour, place in the texture, overlay, light, normal – the same since 1.15. */
    static final int ENTITY = 36;
    private static long desk;
    private static int deskRoom;

    /** Does this buffer take entity corners as plain memory? (A shader pack has corners of its own kind, a glowing player's go to two places.) */
    static boolean takesEntities(VertexConsumer to) {
        //#if MC >= 26.1
        return LITTLE && to instanceof BufferBuilder && to instanceof BufferBuilderAccessor w && w.getHammerVertexSize() == ENTITY && w.getHammerFormat() == DefaultVertexFormat.ENTITY && w.getHammerVertices() >= 0 && w.getHammerElementsToFill() == 0;
        //#else
        return LITTLE && to instanceof BufferBuilder && to instanceof BufferBuilderAccessor w && w.getHammerVertexSize() == ENTITY && w.getHammerFormat() == DefaultVertexFormat.NEW_ENTITY && w.getHammerVertices() >= 0 && w.getHammerElementsToFill() == 0;
        //#endif
    }

    /** Memory to write up to n corners into, before it is known how many there will be. */
    static long desk(int n) {
        if (deskRoom < n * ENTITY) {
            if (desk != 0) MemoryUtil.nmemFree(desk);
            deskRoom = n * ENTITY * 3 / 2;
            desk = MemoryUtil.nmemAllocChecked(deskRoom);
        }
        return desk;
    }

    /** The first n corners from the {@link #desk} go into the buffer. */
    static void entities(VertexConsumer to, int n) {
        if (n == 0) return;
        BufferBuilderAccessor w = (BufferBuilderAccessor) to;
        long p = w.getHammerBuffer().reserve(n * ENTITY);
        MemoryUtil.memCopy(desk, p, (long) n * ENTITY);
        done(w, p + (long) n * ENTITY - ENTITY, n);
    }

    private static void done(BufferBuilderAccessor w, long last, int n) {
        w.setHammerVertexPointer(last);
        w.setHammerVertices(w.getHammerVertices() + n);
        w.setHammerElementsToFill(0);
    }

    private static void fill(long p, int size, KeptMesh m, float a, float b, float c, float d, float e, float f, float z) {
        float[] xy = m.xy, uv = m.uv;
        int[] argb = m.argb;
        boolean textured = size == 24;
        for (int i = 0, n = m.corners; i < n; i++, p += size) {
            float x = xy[i * 2], y = xy[i * 2 + 1];
            MemoryUtil.memPutFloat(p, a * x + c * y + e);
            MemoryUtil.memPutFloat(p + 4, b * x + d * y + f);
            MemoryUtil.memPutFloat(p + 8, z);
            int k = argb[i], abgr = k & 0xFF00FF00 | k >> 16 & 0xFF | (k & 0xFF) << 16;
            if (textured) {
                MemoryUtil.memPutFloat(p + 12, uv[i * 2]);
                MemoryUtil.memPutFloat(p + 16, uv[i * 2 + 1]);
                MemoryUtil.memPutInt(p + 20, abgr);
            } else MemoryUtil.memPutInt(p + 12, abgr);
        }
    }

    /** Corners at the height z; (m00 … m21) turns their place into the one on the screen. */
    static void write(VertexConsumer to, KeptMesh m, float a, float b, float c, float d, float e, float f, float z) {
        boolean textured = m.texture != null;
        int n = m.corners;
        float[] xy = m.xy, uv = m.uv;
        int[] argb = m.argb;
        if (LITTLE && to instanceof BufferBuilder && to instanceof BufferBuilderAccessor w && w.getHammerVertices() >= 0) {
            VertexFormat format = w.getHammerFormat();
            int size = w.getHammerVertexSize();
            // (nothing may be open: a vertex somebody began and did not finish)
            if (w.getHammerElementsToFill() == 0 && (textured ? format == DefaultVertexFormat.POSITION_TEX_COLOR && size == 24 : format == DefaultVertexFormat.POSITION_COLOR && size == 16)) {
                long p = w.getHammerBuffer().reserve(n * size);
                fill(p, size, m, a, b, c, d, e, f, z);
                done(w, p + (long) n * size - size, n);
                return;
            }
        }
        for (int i = 0; i < n; i++) {
            float x = xy[i * 2], y = xy[i * 2 + 1];
            VertexConsumer v = to.addVertex(a * x + c * y + e, b * x + d * y + f, z);
            if (textured) v.setUv(uv[i * 2], uv[i * 2 + 1]);
            v.setColor(argb[i]);
        }
    }
}
//#endif
