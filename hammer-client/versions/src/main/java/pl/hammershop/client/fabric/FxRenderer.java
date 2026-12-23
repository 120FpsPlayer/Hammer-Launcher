package pl.hammershop.client.fabric;

import com.mojang.blaze3d.vertex.PoseStack;
import com.mojang.blaze3d.vertex.VertexConsumer;
import net.minecraft.client.Camera;
import net.minecraft.client.Minecraft;
import net.minecraft.client.player.LocalPlayer;
import net.minecraft.world.InteractionHand;
import net.minecraft.world.entity.HumanoidArm;
import net.minecraft.world.item.Item;
import net.minecraft.world.phys.Vec3;
import pl.hammershop.client.core.Fx;
import pl.hammershop.client.core.FxHub;
import pl.hammershop.client.core.Log;
import pl.hammershop.client.core.SwordTrail;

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
 * Draws the „Efekty” modules in the world ({@link FxHub}, {@link Fx}): the particles and bursts of kill and hit
 * effects, the sword trail, the jump ring, the dissolve, the aura, the mood's specks and the neon grid – coloured
 * quads that test the depth and never write it (like the footprints and the wet ground), so a block always hides
 * them. This class only hands over the camera and the player's swing and draws what comes back; it never takes the
 * game down – off for the session on a fault. While the game draws clouds the quads wait until those are done
 * ({@link ShowRenderer#waits}), or every cloud behind an effect would be painted over it.
 */
public final class FxRenderer {
    private static boolean failed;
    private static Item heldItem;
    private static boolean heldWeapon;

    private FxRenderer() {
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
            Log.warn("Ta wersja Fabric API nie pozwala rysować efektów – gra działa bez nich", e);
        }
    }

    //#if MC >= 1.21.9
    private static float[] keptXyz = new float[4096 * 3];
    private static int[] keptArgb = new int[4096];
    //#endif

    //#if MC >= 1.21.9
    private static void draw(PoseStack pose, SubmitNodeCollector out) {
    //#else
    private static void draw(PoseStack pose, MultiBufferSource out) {
    //#endif
        ShowRenderer.effects = false;
        if (failed || pose == null || out == null || !FabricPlatform.fxReady() || !FxHub.busy()) return;
        if (ShowRenderer.waits()) {
            ShowRenderer.effects = true;
            return;
        }
        int v = frame();
        if (v == 0) return;
        try {
            Fx.Pen pen = FxHub.PEN;
            //#if MC >= 1.21.9
            // drawn later in this frame, when the game flushes what it collected: the quads wait in buffers of their own
            // (kept between frames, so nothing is allocated while playing)
            if (keptXyz.length < v * 3) {
                keptXyz = new float[Math.max(v * 3, keptXyz.length * 2)];
                keptArgb = new int[keptXyz.length / 3];
            }
            System.arraycopy(pen.xyz, 0, keptXyz, 0, v * 3);
            System.arraycopy(pen.argb, 0, keptArgb, 0, v);
            float[] xyz = keptXyz;
            int[] argb = keptArgb;
            //#if MC >= 1.21.11
            out.submitCustomGeometry(pose, RenderTypes.debugQuads(), (at, vc) -> write(at, vc, xyz, argb, v));
            //#else
            out.submitCustomGeometry(pose, RenderType.debugStructureQuads(), (at, vc) -> write(at, vc, xyz, argb, v));
            //#endif
            //#else
            write(pose.last(), out.getBuffer(RenderType.debugStructureQuads()), pen.xyz, pen.argb, v);
            //#endif
        } catch (RuntimeException e) {
            fail(e);
        }
    }

    /** This frame's quads, seen from the camera, into {@link FxHub#PEN}; how many vertices. Once a frame, never throws. */
    static int frame() {
        if (failed) return 0;
        Minecraft mc = Minecraft.getInstance();
        LocalPlayer p = mc.player;
        Camera camera = FabricPlatform.camera();
        if (mc.level == null || p == null || camera == null) return 0;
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
            //#if MC >= 26.3
            float swing = p.getSwingAnimation(partial);
            var swinging = p.getCurrentSwing();
            boolean offHand = swinging != null && swinging.hand() == InteractionHand.OFF_HAND;
            //#else
            float swing = p.getAttackAnim(partial);
            boolean offHand = p.swingingArm == InteractionHand.OFF_HAND;
            //#endif
            boolean left = offHand != (p.getMainArm() == HumanoidArm.LEFT);
            boolean firstPerson = mc.options.getCameraType().isFirstPerson();
            double px = p.xo + (p.getX() - p.xo) * partial, py = p.yo + (p.getY() - p.yo) * partial, pz = p.zo + (p.getZ() - p.zo) * partial;
            float body = p.yBodyRotO + (p.yBodyRot - p.yBodyRotO) * partial;
            Item item = p.getMainHandItem().getItem();
            if (item != heldItem) {
                heldItem = item;
                heldWeapon = SwordTrail.weapon(net.minecraft.core.registries.BuiltInRegistries.ITEM.getKey(item).getPath());
            }
            return FxHub.frame(System.currentTimeMillis(), c.x, c.y, c.z, yaw, pitch, p.isSpectator() || p.isInvisible() ? 0f : swing, left, firstPerson, px, py, pz, body, heldWeapon);
        } catch (RuntimeException e) {
            fail(e);
            return 0;
        }
    }

    private static void fail(RuntimeException e) {
        failed = true;
        Log.warn("Efekty nie narysowały się – do końca gry są wyłączone", e);
    }

    private static void write(PoseStack.Pose pose, VertexConsumer vc, float[] xyz, int[] argb, int n) {
        //#if MC >= 1.21
        for (int i = 0; i < n; i++) vc.addVertex(pose, xyz[i * 3], xyz[i * 3 + 1], xyz[i * 3 + 2]).setColor(argb[i]);
        //#else
        for (int i = 0; i < n; i++) Vtx.pc(vc, pose, xyz[i * 3], xyz[i * 3 + 1], xyz[i * 3 + 2], argb[i]);
        //#endif
    }
}
