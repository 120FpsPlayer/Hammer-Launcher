package pl.hammershop.client.fabric;

import com.mojang.blaze3d.vertex.PoseStack;
import com.mojang.blaze3d.vertex.VertexConsumer;

/**
 * Vertices written the way this game version wants them. 1.21 on: addVertex(…).setColor(…)…; before 1.21:
 * vertex(…).color(…)….endVertex(). The newer code calls the game directly; the older branches come through here.
 */
final class Vtx {
    private Vtx() {
    }

    /** Position + colour. */
    static void pc(VertexConsumer vc, PoseStack.Pose p, float x, float y, float z, int argb) {
        //#if MC >= 1.21
        vc.addVertex(p, x, y, z).setColor(argb);
        //#else
        vc.vertex(p.pose(), x, y, z).color((argb >> 16) & 255, (argb >> 8) & 255, argb & 255, argb >>> 24).endVertex();
        //#endif
    }

    /** Position + colour + normal (lines). */
    static void line(VertexConsumer vc, PoseStack.Pose p, float x, float y, float z, int argb, float nx, float ny, float nz) {
        //#if MC >= 1.21
        vc.addVertex(p, x, y, z).setColor(argb).setNormal(p, nx, ny, nz);
        //#elif MC >= 1.20.5
        vc.vertex(p.pose(), x, y, z).color((argb >> 16) & 255, (argb >> 8) & 255, argb & 255, argb >>> 24).normal(p, nx, ny, nz).endVertex();
        //#else
        vc.vertex(p.pose(), x, y, z).color((argb >> 16) & 255, (argb >> 8) & 255, argb & 255, argb >>> 24).normal(p.normal(), nx, ny, nz).endVertex();
        //#endif
    }

    /** Every part an entity vertex has: position, colour, texture, overlay, light and normal. */
    static void full(VertexConsumer vc, PoseStack.Pose p, float x, float y, float z, int argb, float u, float v, int overlay, int light,
                     float nx, float ny, float nz) {
        //#if MC >= 1.21
        vc.addVertex(p, x, y, z).setColor(argb).setUv(u, v).setOverlay(overlay).setLight(light).setNormal(p, nx, ny, nz);
        //#elif MC >= 1.20.5
        vc.vertex(p.pose(), x, y, z).color((argb >> 16) & 255, (argb >> 8) & 255, argb & 255, argb >>> 24).uv(u, v)
                .overlayCoords(overlay).uv2(light).normal(p, nx, ny, nz).endVertex();
        //#else
        vc.vertex(p.pose(), x, y, z).color((argb >> 16) & 255, (argb >> 8) & 255, argb & 255, argb >>> 24).uv(u, v)
                .overlayCoords(overlay).uv2(light).normal(p.normal(), nx, ny, nz).endVertex();
        //#endif
    }
}
