package pl.hammershop.client.fabric;

import com.mojang.blaze3d.vertex.PoseStack;
import com.mojang.blaze3d.vertex.VertexConsumer;
import net.minecraft.client.Minecraft;
import net.minecraft.client.multiplayer.ClientLevel;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.entity.LivingEntity;
import net.minecraft.world.entity.decoration.ArmorStand;
import net.minecraft.world.entity.item.ItemEntity;
import net.minecraft.world.entity.monster.Enemy;
import net.minecraft.world.entity.player.Player;
import net.minecraft.world.phys.AABB;
import net.minecraft.world.phys.Vec3;
import pl.hammershop.client.Hammer;
import pl.hammershop.client.core.Log;
import pl.hammershop.client.module.feature.Visuals;

import java.util.Arrays;
//#if MC >= 1.21.11
import net.minecraft.client.renderer.rendertype.RenderTypes;
//#else
import net.minecraft.client.renderer.RenderType;
//#endif
//#if MC >= 26.1
import net.fabricmc.fabric.api.client.rendering.v1.level.LevelRenderEvents;
import net.minecraft.client.renderer.SubmitNodeCollector;
//#elif MC >= 1.21.9
import net.fabricmc.fabric.api.client.rendering.v1.world.WorldRenderEvents;
import net.minecraft.client.renderer.SubmitNodeCollector;
//#else
import net.fabricmc.fabric.api.client.rendering.v1.WorldRenderEvents;
import net.minecraft.client.renderer.MultiBufferSource;
//#endif

/**
 * Draws the Hitboxes module's boxes ({@link Visuals.Hitboxes}) in the world, with the entities: the game's own line
 * drawing, so they hide behind blocks exactly like F3+B. Like the game, nothing for invisible entities, none at all where
 * the server asks for reduced debug info, and your own box only when the camera is outside you.
 */
public final class HitboxRenderer {
    /** Lines of one box (corners: 24) plus the eye-height ring (4) and the look line (1). */
    private static final int BOX_LINES = 29;
    /** Only touched on the render thread. */
    private static final float[] BOX = new float[24 * 6];
    private static float[] lines = new float[BOX_LINES * 6 * 32];
    private static int[] colors = new int[BOX_LINES * 32];
    private static int count;
    private static boolean failed;

    private HitboxRenderer() {
    }

    /** Hooked into the game's world drawing the same way as the pets (PetRenderer); 1.21.9's Fabric API has no hook – no boxes there. */
    static void register() {
        try {
            //#if MC >= 26.1
            LevelRenderEvents.COLLECT_SUBMITS.register(context -> draw(context.poseStack(), context.submitNodeCollector()));
            //#elif MC >= 1.21.9
            WorldRenderEvents.BEFORE_ENTITIES.register(context -> draw(context.matrices(), context.commandQueue()));
            //#else
            WorldRenderEvents.AFTER_ENTITIES.register(context -> draw(context.matrixStack(), context.consumers()));
            //#endif
        } catch (LinkageError e) {
            failed = true;
            Log.warn("Ta wersja Fabric API nie pozwala rysować hitboxów – gra działa bez nich", e);
        }
    }

    //#if MC >= 1.21.9
    private static void draw(PoseStack pose, SubmitNodeCollector out) {
    //#else
    private static void draw(PoseStack pose, MultiBufferSource out) {
    //#endif
        if (failed || pose == null || out == null) return;
        Visuals.Hitboxes m = Hammer.hitboxes();
        if (m == null) return;
        Minecraft mc = Minecraft.getInstance();
        ClientLevel level = mc.level;
        if (level == null || mc.player == null || mc.showOnlyReducedInfo()) return;
        try {
            collect(m, mc, level);
            if (count == 0) return;
            float width = lineWidth(m, mc);
            //#if MC >= 1.21.9
            float[] l = Arrays.copyOf(lines, count * 6); // drawn later in the frame: the numbers are kept as they are now
            int[] c = Arrays.copyOf(colors, count);
            int n = count;
            //#if MC >= 1.21.11
            out.submitCustomGeometry(pose, RenderTypes.lines(), (p, vc) -> write(p, vc, l, c, n, width));
            //#else
            out.submitCustomGeometry(pose, RenderType.lines(), (p, vc) -> write(p, vc, l, c, n, width));
            //#endif
            //#else
            write(pose.last(), out.getBuffer(RenderType.lines()), lines, colors, count, width);
            //#endif
        } catch (RuntimeException e) {
            // boxes must never take the game down: off for this session instead
            failed = true;
            Log.warn("Nie udało się narysować hitboxów – wyłączam je do końca gry", e);
        }
    }

    /** Every line to draw this frame, relative to the camera, into `lines` / `colors`. */
    private static void collect(Visuals.Hitboxes m, Minecraft mc, ClientLevel level) {
        count = 0;
        Vec3 camera = FabricPlatform.cameraPosition();
        //#if MC >= 1.21.11
        Entity viewer = FabricPlatform.camera().entity();
        //#else
        Entity viewer = FabricPlatform.camera().getEntity();
        //#endif
        boolean detached = FabricPlatform.camera().isDetached();
        //#if MC >= 1.21.2
        float partial = mc.getDeltaTracker().getGameTimeDeltaPartialTick(false);
        //#else
        float partial = mc.getTimer().getGameTimeDeltaPartialTick(false);
        //#endif
        Entity aimed = mc.crosshairPickEntity;
        double range = m.range();
        boolean corners = m.corners();
        for (Entity e : level.entitiesForRendering()) {
            if (e == viewer && (!detached || !m.self())) continue;
            if (e.isInvisible()) continue;
            int color = m.color(kind(e), e == aimed);
            if ((color >>> 24) == 0) continue;
            Vec3 at = e.getPosition(partial);
            double dx = at.x - camera.x;
            double dy = at.y - camera.y;
            double dz = at.z - camera.z;
            if (dx * dx + dy * dy + dz * dz > range * range) continue;
            // the box of this tick, moved to where the entity is drawn in this frame
            AABB box = e.getBoundingBox();
            double ox = at.x - e.getX() - camera.x;
            double oy = at.y - e.getY() - camera.y;
            double oz = at.z - e.getZ() - camera.z;
            float x0 = (float) (box.minX + ox), y0 = (float) (box.minY + oy), z0 = (float) (box.minZ + oz);
            float x1 = (float) (box.maxX + ox), y1 = (float) (box.maxY + oy), z1 = (float) (box.maxZ + oz);
            room();
            int n = Visuals.Hitboxes.lines(x0, y0, z0, x1, y1, z1, corners, BOX);
            for (int i = 0; i < n; i++) add(BOX, i * 6, color);
            boolean living = e instanceof LivingEntity;
            if (living && m.eyes()) {
                float ey = (float) (dy + e.getEyeHeight());
                int soft = (color & 0xFFFFFF) | (Math.max(0x30, (color >>> 24) / 2) << 24);
                add(x0, ey, z0, x1, ey, z0, soft);
                add(x1, ey, z0, x1, ey, z1, soft);
                add(x1, ey, z1, x0, ey, z1, soft);
                add(x0, ey, z1, x0, ey, z0, soft);
            }
            if (living && m.look()) {
                Vec3 look = e.getViewVector(partial);
                float ex = (float) dx, ey = (float) (dy + e.getEyeHeight()), ez = (float) dz;
                add(ex, ey, ez, ex + (float) look.x * 2f, ey + (float) look.y * 2f, ez + (float) look.z * 2f, color);
            }
        }
    }

    private static Visuals.Hitboxes.Kind kind(Entity e) {
        if (e instanceof Player) return Visuals.Hitboxes.Kind.PLAYER;
        if (e instanceof Enemy) return Visuals.Hitboxes.Kind.MONSTER;
        if (e instanceof ArmorStand) return Visuals.Hitboxes.Kind.OTHER;
        if (e instanceof LivingEntity) return Visuals.Hitboxes.Kind.ANIMAL;
        if (e instanceof ItemEntity) return Visuals.Hitboxes.Kind.ITEM;
        return Visuals.Hitboxes.Kind.OTHER;
    }

    /** Room for one more entity's lines. */
    private static void room() {
        if ((count + BOX_LINES) * 6 <= lines.length) return;
        lines = Arrays.copyOf(lines, lines.length * 2);
        colors = Arrays.copyOf(colors, colors.length * 2);
    }

    private static void add(float[] from, int at, int color) {
        System.arraycopy(from, at, lines, count * 6, 6);
        colors[count++] = color;
    }

    private static void add(float ax, float ay, float az, float bx, float by, float bz, int color) {
        int i = count * 6;
        lines[i] = ax;
        lines[i + 1] = ay;
        lines[i + 2] = az;
        lines[i + 3] = bx;
        lines[i + 4] = by;
        lines[i + 5] = bz;
        colors[count++] = color;
    }

    private static float lineWidth(Visuals.Hitboxes m, Minecraft mc) {
        //#if MC >= 1.21.11
        return m.width(mc.getWindow().getAppropriateLineWidth());
        //#else
        return 1f; // older versions draw every line as thick as the game says
        //#endif
    }

    /** The lines as the game's line vertices: two per line, the direction as the normal. */
    private static void write(PoseStack.Pose pose, VertexConsumer vc, float[] l, int[] c, int n, float width) {
        for (int i = 0; i < n; i++) {
            int o = i * 6;
            float nx = l[o + 3] - l[o], ny = l[o + 4] - l[o + 1], nz = l[o + 5] - l[o + 2];
            float len = (float) Math.sqrt(nx * nx + ny * ny + nz * nz);
            if (len < 1e-6f) continue;
            nx /= len;
            ny /= len;
            nz /= len;
            //#if MC >= 1.21.11
            vc.addVertex(pose, l[o], l[o + 1], l[o + 2]).setColor(c[i]).setNormal(pose, nx, ny, nz).setLineWidth(width);
            vc.addVertex(pose, l[o + 3], l[o + 4], l[o + 5]).setColor(c[i]).setNormal(pose, nx, ny, nz).setLineWidth(width);
            //#else
            vc.addVertex(pose, l[o], l[o + 1], l[o + 2]).setColor(c[i]).setNormal(pose, nx, ny, nz);
            vc.addVertex(pose, l[o + 3], l[o + 4], l[o + 5]).setColor(c[i]).setNormal(pose, nx, ny, nz);
            //#endif
        }
    }
}
