package pl.hammershop.client.fabric;

import com.mojang.blaze3d.vertex.PoseStack;
import com.mojang.blaze3d.vertex.VertexConsumer;
import net.minecraft.client.Camera;
import net.minecraft.client.Minecraft;
import net.minecraft.client.player.LocalPlayer;
import net.minecraft.world.phys.Vec3;
import pl.hammershop.client.core.Fx;
import pl.hammershop.client.core.Log;
import pl.hammershop.client.core.Show;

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
 * Draws „Wejście z efektem” and the spray can's mist in the world ({@link Show}): coloured quads that test the depth
 * and never write it, like the „Efekty” modules ({@link FxRenderer}) – a block always hides them. Only hands over the
 * camera and the player's place and draws what comes back; off for the session on a fault.
 */
public final class ShowRenderer {
    private static boolean failed;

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
        if (failed || pose == null || out == null || !Show.busy()) return;
        Minecraft mc = Minecraft.getInstance();
        LocalPlayer p = mc.player;
        Camera camera = FabricPlatform.camera();
        if (mc.level == null || p == null || camera == null) return;
        try {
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
            double px = p.xo + (p.getX() - p.xo) * partial, py = p.yo + (p.getY() - p.yo) * partial, pz = p.zo + (p.getZ() - p.zo) * partial;
            int n = Show.frame(System.currentTimeMillis(), c.x, c.y, c.z, yaw, pitch, mc.options.getCameraType().isFirstPerson(), px, py, pz, p.yBodyRotO + (p.yBodyRot - p.yBodyRotO) * partial);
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
            failed = true;
            Log.warn("Wejście z efektem nie narysowało się – do końca gry jest wyłączone", e);
        }
    }

    private static void write(PoseStack.Pose pose, VertexConsumer vc, float[] xyz, int[] argb, int n) {
        //#if MC >= 1.21
        for (int i = 0; i < n; i++) vc.addVertex(pose, xyz[i * 3], xyz[i * 3 + 1], xyz[i * 3 + 2]).setColor(argb[i]);
        //#else
        for (int i = 0; i < n; i++) Vtx.pc(vc, pose, xyz[i * 3], xyz[i * 3 + 1], xyz[i * 3 + 2], argb[i]);
        //#endif
    }
}
