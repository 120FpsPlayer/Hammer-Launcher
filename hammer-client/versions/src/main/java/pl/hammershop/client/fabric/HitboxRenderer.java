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
import pl.hammershop.client.core.BlockFx;
import pl.hammershop.client.core.Footprints;
import pl.hammershop.client.module.feature.Effects;
import pl.hammershop.client.core.Log;
import pl.hammershop.client.module.feature.Visuals;
import pl.hammershop.client.module.feature.World;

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
 * the server asks for reduced debug info, and your own box only when the camera is outside you. The Chunk borders
 * module ({@link Visuals.ChunkBorders}) draws its lines through the same hook.
 */
public final class HitboxRenderer {
    /** Lines of one box (corners: 24) plus the eye-height ring (4) and the look line (1). */
    private static final int BOX_LINES = 29;
    /** Only touched on the render thread. */
    private static final float[] BOX = new float[24 * 6];
    private static float[] lines = new float[BOX_LINES * 6 * 32];
    private static int[] colors = new int[BOX_LINES * 32];
    private static int count;
    private static float[] chunkLines = new float[0];
    private static int[] chunkColors = new int[0];
    private static boolean failed;

    private HitboxRenderer() {
    }

    /**
     * Hooked into the game's world drawing the same way as the pets (PetRenderer); 1.21.9's Fabric API has no hook – no
     * lines there. The Chunk borders module's lines are drawn here too.
     */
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
        Visuals.ChunkBorders chunks = Hammer.chunkBorders();
        Effects.BlockAnimations anims = Hammer.blockAnimations();
        World.Footprints steps = Hammer.footprints();
        long now = System.currentTimeMillis();
        if (anims != null && !BlockFx.active(now, anims.speed())) anims = null;
        if (steps != null && !Footprints.active(now, steps.seconds())) steps = null;
        if (m == null && chunks == null && anims == null && steps == null) return;
        Minecraft mc = Minecraft.getInstance();
        ClientLevel level = mc.level;
        if (level == null || mc.player == null) return;
        try {
            if (steps != null) footprints(pose, out, steps, now);
            count = 0;
            if (m != null && !FabricPlatform.reducedInfoByGame()) collect(m, mc, level);
            int boxes = count;
            if (chunks != null) chunks(chunks, mc, level);
            int chunkEnd = count;
            if (anims != null) blockFx(pose, out, anims, now);
            if (count == 0) return;
            //#if MC >= 1.21.11
            float vanilla = mc.getWindow().getAppropriateLineWidth();
            //#else
            float vanilla = 1f; // older versions draw every line as thick as the game says
            //#endif
            if (boxes > 0) submit(pose, out, 0, boxes, m.width(vanilla));
            if (chunkEnd > boxes) submit(pose, out, boxes, chunkEnd, chunks.width(vanilla));
            if (count > chunkEnd) submit(pose, out, chunkEnd, count, vanilla * 1.5f);
        } catch (RuntimeException e) {
            // lines must never take the game down: off for this session instead
            failed = true;
            Log.warn("Nie udało się narysować linii w świecie (hitboxy, granice chunków) – wyłączam je do końca gry", e);
        }
    }

    /** Lines [from, to) of this frame with one width. */
    //#if MC >= 1.21.9
    private static void submit(PoseStack pose, SubmitNodeCollector out, int from, int to, float width) {
        float[] l = Arrays.copyOfRange(lines, from * 6, to * 6); // drawn later in the frame: the numbers are kept as they are now
        int[] c = Arrays.copyOfRange(colors, from, to);
        int n = to - from;
        //#if MC >= 1.21.11
        out.submitCustomGeometry(pose, RenderTypes.lines(), (p, vc) -> write(p, vc, l, c, 0, n, width));
        //#else
        out.submitCustomGeometry(pose, RenderType.lines(), (p, vc) -> write(p, vc, l, c, 0, n, width));
        //#endif
    }
    //#else
    private static void submit(PoseStack pose, MultiBufferSource out, int from, int to, float width) {
        write(pose.last(), out.getBuffer(RenderType.lines()), lines, colors, from, to, width);
    }
    //#endif

    /** `n` lines relative to the camera, six numbers and one colour each – the plans and the tape measure draw theirs here. The arrays are kept as they are until the frame is drawn. */
    //#if MC >= 1.21.9
    static void lines(PoseStack pose, SubmitNodeCollector out, float[] l, int[] c, int n, float thick) {
    //#else
    static void lines(PoseStack pose, MultiBufferSource out, float[] l, int[] c, int n, float thick) {
    //#endif
        if (n == 0) return;
        //#if MC >= 1.21.11
        float width = Minecraft.getInstance().getWindow().getAppropriateLineWidth() * thick;
        out.submitCustomGeometry(pose, RenderTypes.lines(), (p, vc) -> write(p, vc, l, c, 0, n, width));
        //#elif MC >= 1.21.9
        out.submitCustomGeometry(pose, RenderType.lines(), (p, vc) -> write(p, vc, l, c, 0, n, 1));
        //#else
        write(pose.last(), out.getBuffer(RenderType.lines()), l, c, 0, n, 1);
        //#endif
    }

    /** `n` corners of plain coloured quads (four each); they test the depth and never write it. */
    //#if MC >= 1.21.9
    static void plain(PoseStack pose, SubmitNodeCollector out, float[] xyz, int[] argb, int n) {
    //#else
    static void plain(PoseStack pose, MultiBufferSource out, float[] xyz, int[] argb, int n) {
    //#endif
        if (n == 0) return;
        //#if MC >= 1.21.11
        out.submitCustomGeometry(pose, RenderTypes.debugQuads(), (p, vc) -> quads(p, vc, xyz, argb, n));
        //#elif MC >= 1.21.9
        out.submitCustomGeometry(pose, RenderType.debugStructureQuads(), (p, vc) -> quads(p, vc, xyz, argb, n));
        //#else
        quads(pose.last(), out.getBuffer(RenderType.debugStructureQuads()), xyz, argb, n);
        //#endif
    }

    private static final int FX_MAX = 24;
    private static final float[] FX_LINES = new float[FX_MAX * 12 * 6];
    private static final int[] FX_COLORS = new int[FX_MAX * 12];
    private static final float[] FX_XYZ = new float[FX_MAX * 24 * 3];
    private static final int[] FX_ARGB = new int[FX_MAX * 24];

    /**
     * The block animations ({@link BlockFx}): their filled ghosts are drawn here at once, their outlines join this
     * frame's lines. Like the sky, the ghosts test the depth but never write it.
     */
    //#if MC >= 1.21.9
    private static void blockFx(PoseStack pose, SubmitNodeCollector out, Effects.BlockAnimations anims, long now) {
    //#else
    private static void blockFx(PoseStack pose, MultiBufferSource out, Effects.BlockAnimations anims, long now) {
    //#endif
        Vec3 camera = FabricPlatform.cameraPosition();
        int v = BlockFx.quads(now, anims.speed(), camera.x, camera.y, camera.z, FX_XYZ, FX_ARGB);
        if (v > 0) {
            //#if MC >= 1.21.9
            float[] xyz = Arrays.copyOf(FX_XYZ, v * 3);
            int[] argb = Arrays.copyOf(FX_ARGB, v);
            //#if MC >= 1.21.11
            out.submitCustomGeometry(pose, RenderTypes.debugQuads(), (p, vc) -> quads(p, vc, xyz, argb, v));
            //#else
            out.submitCustomGeometry(pose, RenderType.debugStructureQuads(), (p, vc) -> quads(p, vc, xyz, argb, v));
            //#endif
            //#else
            quads(pose.last(), out.getBuffer(RenderType.debugStructureQuads()), FX_XYZ, FX_ARGB, v);
            //#endif
        }
        int n = BlockFx.lines(now, anims.speed(), camera.x, camera.y, camera.z, FX_LINES, FX_COLORS);
        while ((count + n) * 6 > lines.length || count + n > colors.length) {
            lines = Arrays.copyOf(lines, lines.length * 2);
            colors = Arrays.copyOf(colors, colors.length * 2);
        }
        System.arraycopy(FX_LINES, 0, lines, count * 6, n * 6);
        System.arraycopy(FX_COLORS, 0, colors, count, n);
        count += n;
    }

    private static final float[] STEP_XYZ = new float[480 * 8 * 3];
    private static final int[] STEP_ARGB = new int[480 * 8];

    /** „Ślady stóp” ({@link Footprints}): flat quads a hair above the ground; like the ghosts, they never write depth. */
    //#if MC >= 1.21.9
    private static void footprints(PoseStack pose, SubmitNodeCollector out, World.Footprints steps, long now) {
    //#else
    private static void footprints(PoseStack pose, MultiBufferSource out, World.Footprints steps, long now) {
    //#endif
        Vec3 camera = FabricPlatform.cameraPosition();
        int v = Footprints.quads(now, steps.seconds(), camera.x, camera.y, camera.z, 48, STEP_XYZ, STEP_ARGB);
        if (v == 0) return;
        //#if MC >= 1.21.9
        float[] xyz = Arrays.copyOf(STEP_XYZ, v * 3);
        int[] argb = Arrays.copyOf(STEP_ARGB, v);
        //#if MC >= 1.21.11
        out.submitCustomGeometry(pose, RenderTypes.debugQuads(), (p, vc) -> quads(p, vc, xyz, argb, v));
        //#else
        out.submitCustomGeometry(pose, RenderType.debugStructureQuads(), (p, vc) -> quads(p, vc, xyz, argb, v));
        //#endif
        //#else
        quads(pose.last(), out.getBuffer(RenderType.debugStructureQuads()), STEP_XYZ, STEP_ARGB, v);
        //#endif
    }

    private static void quads(PoseStack.Pose pose, VertexConsumer vc, float[] xyz, int[] argb, int n) {
        //#if MC >= 1.21
        for (int i = 0; i < n; i++) vc.addVertex(pose, xyz[i * 3], xyz[i * 3 + 1], xyz[i * 3 + 2]).setColor(argb[i]);
        //#else
        for (int i = 0; i < n; i++) Vtx.pc(vc, pose, xyz[i * 3], xyz[i * 3 + 1], xyz[i * 3 + 2], argb[i]);
        //#endif
    }

    /** The Chunk borders module's lines around the chunk you stand in. */
    private static void chunks(Visuals.ChunkBorders m, Minecraft mc, ClientLevel level) {
        Vec3 camera = FabricPlatform.cameraPosition();
        //#if MC >= 1.21.2
        float partial = mc.getDeltaTracker().getGameTimeDeltaPartialTick(false);
        int minY = level.getMinY();
        int maxY = level.getMaxY();
        //#elif MC >= 1.21
        float partial = mc.getTimer().getGameTimeDeltaPartialTick(false);
        int minY = level.getMinBuildHeight();
        int maxY = level.getMaxBuildHeight();
        //#elif MC >= 1.17
        float partial = mc.getFrameTime();
        int minY = level.getMinBuildHeight();
        int maxY = level.getMaxBuildHeight();
        //#else
        float partial = mc.getFrameTime();
        int minY = 0; // (the world started at 0 before 1.17)
        int maxY = level.getMaxBuildHeight();
        //#endif
        Vec3 at = mc.player.getPosition(partial);
        int room = Visuals.ChunkBorders.maxLines(minY, maxY);
        while ((count + room) * 6 > lines.length || count + room > colors.length) {
            lines = Arrays.copyOf(lines, lines.length * 2);
            colors = Arrays.copyOf(colors, colors.length * 2);
        }
        if (chunkColors.length < room) {
            chunkLines = new float[room * 6];
            chunkColors = new int[room];
        }
        int n = m.lines(camera.x, camera.y, camera.z, at.x, at.y, at.z, minY, maxY, chunkLines, chunkColors);
        System.arraycopy(chunkLines, 0, lines, count * 6, n * 6);
        System.arraycopy(chunkColors, 0, colors, count, n);
        count += n;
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
        //#elif MC >= 1.21
        float partial = mc.getTimer().getGameTimeDeltaPartialTick(false);
        //#else
        float partial = mc.getFrameTime();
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

    /** The lines as the game's line vertices: two per line, the direction as the normal. */
    private static void write(PoseStack.Pose pose, VertexConsumer vc, float[] l, int[] c, int from, int to, float width) {
        for (int i = from; i < to; i++) {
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
            //#elif MC >= 1.21
            vc.addVertex(pose, l[o], l[o + 1], l[o + 2]).setColor(c[i]).setNormal(pose, nx, ny, nz);
            vc.addVertex(pose, l[o + 3], l[o + 4], l[o + 5]).setColor(c[i]).setNormal(pose, nx, ny, nz);
            //#else
            Vtx.line(vc, pose, l[o], l[o + 1], l[o + 2], c[i], nx, ny, nz);
            Vtx.line(vc, pose, l[o + 3], l[o + 4], l[o + 5], c[i], nx, ny, nz);
            //#endif
        }
    }
}
