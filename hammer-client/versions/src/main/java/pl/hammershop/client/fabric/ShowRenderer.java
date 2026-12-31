package pl.hammershop.client.fabric;

import com.mojang.blaze3d.vertex.PoseStack;
import com.mojang.blaze3d.vertex.VertexConsumer;
import net.minecraft.client.Camera;
import net.minecraft.client.CloudStatus;
import net.minecraft.client.Minecraft;
import net.minecraft.client.player.LocalPlayer;
import net.minecraft.world.phys.Vec3;
import pl.hammershop.client.core.Fx;
import pl.hammershop.client.core.FxHub;
import pl.hammershop.client.core.Log;
import pl.hammershop.client.core.Show;

//#if MC >= 1.21.11
import net.minecraft.client.renderer.rendertype.RenderType;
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
//#endif
//#if MC < 26.2
import net.minecraft.client.renderer.MultiBufferSource;
//#endif
//#if MC >= 26.2
import com.mojang.blaze3d.vertex.VertexSorting;
import net.minecraft.client.renderer.StagedVertexBuffer;
//#endif
//#if MC >= 26.3
import com.mojang.renderpearl.api.commands.RenderPass;
import net.minecraft.client.renderer.rendertype.PreparedRenderType;
//#endif

/**
 * Draws „Wejście z efektem” and the spray can's mist in the world ({@link Show}): coloured quads that test the depth
 * and never write it, like the „Efekty” modules ({@link FxRenderer}) – a block always hides them. Only hands over the
 * camera and the player's place and draws what comes back; off for the session on a fault.
 *
 * <p>While the game draws clouds the quads wait until those are done ({@code late}): something that does not write
 * depth would be painted over by every cloud behind it, and an entrance reaches high into the sky. Without clouds (off,
 * under water, no sky, a shader pack, 26.3's „improved transparency”, which sorts by itself) they go with the entities,
 * so water and stained glass in front of them still tint them. The „Efekty” modules wait for the same place
 * ({@link #waits}, {@link #effects}) and are drawn here with them.
 */
public final class ShowRenderer {
    /** Nothing moved: the quads are already seen from the camera, whose turn is in the game's own matrix. */
    private static final PoseStack PLAIN = new PoseStack();
    private static boolean failed;
    /** The place after the clouds was reached on a frame before this one – only then may the drawing wait for it. */
    private static boolean lateSeen;
    /** This frame's quads wait for it. */
    private static boolean waiting;
    /** And so do this frame's quads of {@link FxRenderer}. */
    static boolean effects;
    //#if MC >= 26.2
    private static StagedVertexBuffer staged;
    private static boolean stagedUsed;
    //#endif
    //#if MC >= 26.3
    private static boolean passSeen;
    private static StagedVertexBuffer.ExecuteInfo ready;
    private static PreparedRenderType prepared;
    //#endif

    private ShowRenderer() {
    }

    static void register() {
        try {
            //#if MC >= 26.1
            LevelRenderEvents.COLLECT_SUBMITS.register(context -> draw(context.poseStack(), context.submitNodeCollector()));
            //#elif MC >= 1.21.9
            WorldRenderEvents.BEFORE_ENTITIES.register(context -> draw(context.matrices(), context.commandQueue()));
            //#else
            WorldRenderEvents.AFTER_ENTITIES.register(context -> draw(context.matrixStack(), context.consumers()));
            //#endif
            //#if MC >= 26.3
            LevelRenderEvents.BEFORE_RENDER_PASS.register(context -> beforePass());
            //#elif MC < 1.21.2
            WorldRenderEvents.LAST.register(context -> late(context.matrixStack()));
            //#endif
        } catch (LinkageError e) {
            failed = true;
            Log.warn("Ta wersja Fabric API nie pozwala rysować wejść z efektem – gra działa bez nich", e);
        }
    }

    //#if MC >= 1.21.9
    private static void draw(PoseStack pose, SubmitNodeCollector out) {
    //#else
    private static void draw(PoseStack pose, MultiBufferSource out) {
    //#endif
        waiting = false; // (not `effects`: FxRenderer had its turn in this frame before)
        if (failed || pose == null || out == null || !Show.busy()) return;
        if (waits()) {
            waiting = true;
            return;
        }
        try {
            int n = frame();
            if (n == 0) return;
            Fx.Pen pen = Show.PEN;
            // Show's pen is written once a frame, so the quads may wait in it until the game draws what it collected
            //#if MC >= 1.21.11
            out.submitCustomGeometry(pose, RenderTypes.debugQuads(), (at, vc) -> write(at, vc, pen.xyz, pen.argb, n));
            //#elif MC >= 1.21.9
            out.submitCustomGeometry(pose, RenderType.debugStructureQuads(), (at, vc) -> write(at, vc, pen.xyz, pen.argb, n));
            //#else
            write(pose.last(), out.getBuffer(RenderType.debugStructureQuads()), pen.xyz, pen.argb, n);
            //#endif
        } catch (RuntimeException e) {
            fail(e);
        }
    }

    /** This frame's quads, seen from the camera, into {@link Show#PEN}; how many vertices. */
    private static int frame() {
        Minecraft mc = Minecraft.getInstance();
        LocalPlayer p = mc.player;
        Camera camera = FabricPlatform.camera();
        if (mc.level == null || p == null || camera == null) return 0;
        //#if MC >= 1.21.2
        float partial = mc.getDeltaTracker().getGameTimeDeltaPartialTick(false);
        //#elif MC >= 1.21
        float partial = mc.getTimer().getGameTimeDeltaPartialTick(false);
        //#else
        float partial = mc.getFrameTime();
        //#endif
        Vec3 c = FabricPlatform.cameraPosition();
        //#if MC >= 1.21.11
        float yaw = camera.yRot(), pitch = camera.xRot();
        //#else
        float yaw = camera.getYRot(), pitch = camera.getXRot();
        //#endif
        FabricPlatform.emoteShows(mc.level, c, partial);
        double px = p.xo + (p.getX() - p.xo) * partial, py = p.yo + (p.getY() - p.yo) * partial, pz = p.zo + (p.getZ() - p.zo) * partial;
        return Show.frame(System.currentTimeMillis(), c.x, c.y, c.z, yaw, pitch, mc.options.getCameraType().isFirstPerson(), px, py, pz, p.yBodyRotO + (p.yBodyRot - p.yBodyRotO) * partial);
    }

    /** What does not write depth waits for the place after the clouds this frame. */
    static boolean waits() {
        return !failed && lateSeen && clouds();
    }

    /** The game draws clouds this frame, after the entities and over whatever has left no depth. */
    private static boolean clouds() {
        Minecraft mc = Minecraft.getInstance();
        if (mc.level == null || mc.player == null || !mc.level.dimensionType().hasSkyLight() || mc.player.isUnderWater()) return false;
        //#if MC >= 26.3
        if (mc.gameRenderer.useImprovedTransparency()) return false;
        //#endif
        //#if MC >= 26.1
        if (mc.options.getCloudStatus() == CloudStatus.OFF) return false;
        //#else
        if (mc.options.getCloudsType() == CloudStatus.OFF) return false;
        //#endif
        return !SkyRenderer.shaderPack();
    }

    //#if MC >= 26.3
    /** Right before the game opens the world's render pass: whatever writes to the graphics card must be outside one. */
    private static void beforePass() {
        passSeen = true;
        ready = null;
        if (!(waiting || effects) || failed) return;
        try {
            ready = stage();
            if (ready != null) prepared = RenderTypes.debugQuads().prepare();
        } catch (RuntimeException e) {
            fail(e);
        }
        waiting = effects = false;
    }

    /** After the clouds, inside the world's render pass ({@code LevelLateMixin}). */
    public static void late(RenderPass pass) {
        lateSeen = passSeen;
        StagedVertexBuffer.ExecuteInfo quads = ready;
        ready = null;
        if (quads == null || failed) return;
        try {
            prepared.drawFromBuffer(quads, pass);
        } catch (RuntimeException e) {
            fail(e);
        }
    }
    //#elif MC >= 1.21.2
    /** After every pass of the world, clouds included, with the camera's matrix still set ({@code LevelLateMixin}). */
    public static void late() {
        lateSeen = true;
        if (!(waiting || effects) || failed) return;
        try {
            //#if MC >= 26.2
            StagedVertexBuffer.ExecuteInfo quads = stage();
            if (quads != null) RenderTypes.debugQuads().prepare().drawFromBuffer(quads);
            //#else
            //#if MC < 1.21.5
            Minecraft.getInstance().getMainRenderTarget().bindWrite(false);
            //#endif
            now(PLAIN);
            //#endif
        } catch (RuntimeException e) {
            fail(e);
        }
        waiting = effects = false;
    }
    //#else
    /** Fabric's last event of the world – after the clouds and the weather. */
    private static void late(PoseStack pose) {
        lateSeen = true;
        if (!(waiting || effects) || failed) return;
        try {
            // from 1.19.4 to 1.20.4 the game has already put the camera's matrix away here, else it is still set
            //#if MC >= 1.19.4 && MC < 1.20.5
            now(pose);
            //#else
            now(PLAIN);
            //#endif
        } catch (RuntimeException e) {
            fail(e);
        }
        waiting = effects = false;
    }
    //#endif

    //#if MC >= 26.2
    /** This frame's quads in a buffer of their own on the graphics card; null when there is nothing to draw. */
    private static StagedVertexBuffer.ExecuteInfo stage() {
        if (staged == null) staged = new StagedVertexBuffer(() -> "Hammer Client entrances", 4096 * 16);
        // the frame before is over: its buffers may be used again
        if (stagedUsed) staged.endFrame();
        stagedUsed = false;
        int n = waiting ? frame() : 0, m = effects ? FxRenderer.frame() : 0;
        if (n + m == 0) return null;
        stagedUsed = true;
        RenderType type = RenderTypes.debugQuads();
        // sorted from the farthest, as the game itself does with this type
        StagedVertexBuffer.Draw quads = staged.appendDraw(type.format(), type.primitiveTopology(), type.sortOnUpload() ? VertexSorting.DISTANCE_TO_ORIGIN : null);
        VertexConsumer vc = staged.getVertexBuilder(quads);
        write(PLAIN.last(), vc, FxHub.PEN.xyz, FxHub.PEN.argb, m);
        write(PLAIN.last(), vc, Show.PEN.xyz, Show.PEN.argb, n);
        staged.upload();
        return staged.getExecuteInfo(quads);
    }
    //#else
    /** Straight to the screen, not with what the game collects. */
    private static void now(PoseStack pose) {
        int n = waiting ? frame() : 0, m = effects ? FxRenderer.frame() : 0;
        if (n + m == 0) return;
        MultiBufferSource.BufferSource out = Minecraft.getInstance().renderBuffers().bufferSource();
        RenderType type =
                //#if MC >= 1.21.11
                RenderTypes.debugQuads();
                //#else
                RenderType.debugStructureQuads();
                //#endif
        VertexConsumer vc = out.getBuffer(type);
        write(pose.last(), vc, FxHub.PEN.xyz, FxHub.PEN.argb, m);
        write(pose.last(), vc, Show.PEN.xyz, Show.PEN.argb, n);
        out.endBatch(type);
    }
    //#endif

    private static void fail(RuntimeException e) {
        failed = true;
        waiting = effects = false;
        Log.warn("Wejście z efektem nie narysowało się – do końca gry jest wyłączone", e);
    }

    private static void write(PoseStack.Pose pose, VertexConsumer vc, float[] xyz, int[] argb, int n) {
        //#if MC >= 1.21
        for (int i = 0; i < n; i++) vc.addVertex(pose, xyz[i * 3], xyz[i * 3 + 1], xyz[i * 3 + 2]).setColor(argb[i]);
        //#else
        for (int i = 0; i < n; i++) Vtx.pc(vc, pose, xyz[i * 3], xyz[i * 3 + 1], xyz[i * 3 + 2], argb[i]);
        //#endif
    }
}
