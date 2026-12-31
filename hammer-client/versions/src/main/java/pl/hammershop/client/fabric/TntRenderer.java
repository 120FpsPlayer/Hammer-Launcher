package pl.hammershop.client.fabric;

import com.mojang.blaze3d.vertex.PoseStack;
import com.mojang.blaze3d.vertex.VertexConsumer;
import net.minecraft.client.Minecraft;
import net.minecraft.client.multiplayer.ClientLevel;
import net.minecraft.resources.Identifier;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.entity.item.PrimedTnt;
import net.minecraft.world.level.ClipContext;
import net.minecraft.world.phys.HitResult;
import net.minecraft.world.phys.Vec3;
//#if MC >= 1.20.5
import org.joml.Matrix4f;
//#endif
import pl.hammershop.client.Hammer;
import pl.hammershop.client.core.Cosmetics;
import pl.hammershop.client.core.Log;
import pl.hammershop.client.core.TntClock;
import pl.hammershop.client.core.TntLabel;
import pl.hammershop.client.module.feature.TntTimer;
//#if MC >= 1.21.11
import net.minecraft.client.renderer.rendertype.RenderType;
import net.minecraft.world.entity.vehicle.minecart.MinecartTNT;
//#else
import net.minecraft.client.renderer.RenderType;
import net.minecraft.world.entity.vehicle.MinecartTNT;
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
 * Draws „Licznik TNT” over the lit TNT of the world ({@link TntClock} counts, {@link TntLabel} says how it looks), at the same moment
 * as the pets and with the same kind of drawing: a block in front hides it. Off for the session on a fault.
 */
public final class TntRenderer {
    private static final int FULL_BRIGHT = 0xF000F0;
    private static final float[] PART = new float[16];
    //#if MC >= 1.20.5
    private static final Matrix4f TURN = new Matrix4f();
    //#endif
    /** One for each label: what the game collected is drawn only later in the picture (1.21.9 and newer). */
    private static final TntLabel.Look[] LOOKS = new TntLabel.Look[TntClock.MOST];
    private static RenderType type;
    private static boolean failed;

    private TntRenderer() {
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
            Log.warn("Ta wersja Fabric API nie pozwala rysować licznika TNT – gra działa bez niego", e);
        }
    }

    //#if MC >= 1.21.9
    private static void draw(PoseStack pose, SubmitNodeCollector out) {
    //#else
    private static void draw(PoseStack pose, MultiBufferSource out) {
    //#endif
        TntTimer m = Hammer.tntTimer();
        if (failed || m == null || pose == null || out == null || ReplayFigures.on()) return;
        Minecraft mc = Minecraft.getInstance();
        ClientLevel level = mc.level;
        if (level == null || mc.player == null) return;
        try {
            //#if MC >= 1.21.2
            float partial = mc.getDeltaTracker().getGameTimeDeltaPartialTick(false);
            //#elif MC >= 1.21
            float partial = mc.getTimer().getGameTimeDeltaPartialTick(false);
            //#else
            float partial = mc.getFrameTime();
            //#endif
            Vec3 camera = FabricPlatform.cameraPosition();
            TntClock.begin(level, FabricPlatform.INSTANCE.server(), System.currentTimeMillis(), true);
            for (Entity e : level.entitiesForRendering()) {
                boolean cart = e instanceof MinecartTNT;
                if (!cart && !(e instanceof PrimedTnt) || e.isInvisible()) continue;
                int fuse;
                if (cart) {
                    if (!m.carts() || !((MinecartTNT) e).isPrimed()) continue;
                    fuse = ((MinecartTNT) e).getFuse();
                } else {
                    //#if MC >= 1.17
                    fuse = ((PrimedTnt) e).getFuse();
                    //#else
                    fuse = ((PrimedTnt) e).getLife(); // (there `fuse` is only what the server said first)
                    //#endif
                }
                Vec3 at = e.getPosition(partial);
                TntClock.add(e.getId(), fuse, at.x, at.y + (cart ? 0.95 : e.getBbHeight()), at.z, cart);
            }
            int n = TntClock.end(partial, camera.x, camera.y, camera.z, m.range(), (x, y, z) -> sees(level, mc.player, camera, x, y, z));
            if (n == 0 || PerfKinds.hudHidden()) return;
            if (type == null) type = CosmeticsLayer.renderType(Identifier.fromNamespaceAndPath("hammerclient", "textures/" + TntLabel.TEXTURE + ".png"), Cosmetics.CLEAR);
            for (int i = 0; i < n; i++) {
                TntClock.Label l = TntClock.label(i);
                TntLabel.Look look = LOOKS[i] != null ? LOOKS[i] : (LOOKS[i] = new TntLabel.Look());
                if (!TntLabel.build(l, m, look)) continue;
                TntLabel.matrix(l, m, camera.x, camera.y, camera.z, FabricPlatform.INSTANCE.cameraYaw(), FabricPlatform.INSTANCE.cameraPitch(), Hammer.config().animations, PART);
                pose.pushPose();
                //#if MC >= 1.20.5
                pose.mulPose(TURN.set(PART));
                //#else
                Poses.mul(pose, PART);
                //#endif
                //#if MC >= 1.21.9
                out.submitCustomGeometry(pose, type, (p, vc) -> write(p, vc, look));
                //#else
                write(pose.last(), out.getBuffer(type), look);
                //#endif
                pose.popPose();
            }
        } catch (RuntimeException e) {
            // a label must never take the game down: they are switched off for this session instead
            failed = true;
            Log.warn("Nie udało się narysować licznika TNT – wyłączam go do końca gry", e);
        }
    }

    private static void write(PoseStack.Pose pose, VertexConsumer vc, TntLabel.Look look) {
        for (int i = 0; i < look.n; i++) CosmeticsLayer.vertices(pose, vc, look.pieces[i].quads, FULL_BRIGHT, look.pieces[i].color, true, 1);
    }

    /** No block stands between the camera and the TNT – its top or its middle (y: the top). Glass and leaves with holes let one see. */
    private static boolean sees(ClientLevel level, Entity viewer, Vec3 camera, double x, double y, double z) {
        return clear(level, viewer, camera, x, y - 0.03, z) || clear(level, viewer, camera, x, y - 0.5, z);
    }

    private static boolean clear(ClientLevel level, Entity viewer, Vec3 camera, double x, double y, double z) {
        return level.clip(new ClipContext(camera, new Vec3(x, y, z), ClipContext.Block.VISUAL, ClipContext.Fluid.NONE, viewer)).getType() == HitResult.Type.MISS;
    }
}
