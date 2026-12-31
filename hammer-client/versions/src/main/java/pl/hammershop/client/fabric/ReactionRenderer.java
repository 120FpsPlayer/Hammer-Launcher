package pl.hammershop.client.fabric;

import com.mojang.blaze3d.vertex.PoseStack;
import com.mojang.blaze3d.vertex.VertexConsumer;
import net.minecraft.client.Minecraft;
import net.minecraft.client.multiplayer.ClientLevel;
import net.minecraft.client.player.AbstractClientPlayer;
import net.minecraft.client.renderer.texture.OverlayTexture;
import net.minecraft.resources.Identifier;
import net.minecraft.world.phys.Vec3;
import pl.hammershop.client.core.Log;
import pl.hammershop.client.core.Pets;
import pl.hammershop.client.core.Reactions;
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
import net.minecraft.client.renderer.MultiBufferSource;
//#endif

/**
 * Draws Reakcje over the heads ({@link Reactions}): a picture of the atlas turned to the camera, like a name tag – in
 * the world with the entities, so a wall in between hides it; never for an invisible player or a spectator, nor over
 * your own head in first person (that is the small echo on the screen). It pops up, bounces, floats a little higher
 * and fades ({@link Reactions#scale} and the rest), the same on every version.
 */
public final class ReactionRenderer {
    private static final int FULL_BRIGHT = 0xF000F0;
    /** Reactions further from the camera than this (blocks) are not drawn. */
    private static final double RANGE = 64;
    /** Above the feet: just over the name tag's place. */
    private static final double ABOVE = 2.55;
    /** The picture's size at scale 1 (blocks). */
    private static final float SIZE = 0.62f;
    private static RenderType type;
    private static boolean failed;

    private ReactionRenderer() {
    }

    /** Hooks the drawing into the game's world drawing, like the pets (no drawing on 1.21.9, which has no such event). */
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
            Log.warn("Ta wersja Fabric API nie pozwala rysować reakcji nad głowami – gra działa bez nich", e);
        }
    }

    //#if MC >= 1.21.9
    private static void draw(PoseStack pose, SubmitNodeCollector out) {
    //#else
    private static void draw(PoseStack pose, MultiBufferSource out) {
    //#endif
        if (failed || pose == null || out == null || !Reactions.on() || ReplayFigures.on()) return;
        Minecraft mc = Minecraft.getInstance();
        ClientLevel level = mc.level;
        if (level == null) return;
        try {
            long now = System.currentTimeMillis();
            Vec3 camera = FabricPlatform.cameraPosition();
            float partial = Pets.partial();
            boolean firstPerson = FabricPlatform.INSTANCE.cameraMode() == 0;
            double yaw = Math.toRadians(FabricPlatform.INSTANCE.cameraYaw());
            double pitch = Math.toRadians(FabricPlatform.INSTANCE.cameraPitch());
            // the camera's right and up, in the world: the picture lies in their plane, facing the camera
            double fx = -Math.sin(yaw) * Math.cos(pitch), fy = -Math.sin(pitch), fz = Math.cos(yaw) * Math.cos(pitch);
            double rx = -Math.cos(yaw), rz = -Math.sin(yaw);
            double ux = -fy * rz, uy = rz * fx - rx * fz, uz = rx * fy;
            for (AbstractClientPlayer player : level.players()) {
                boolean self = player == mc.player;
                if (self && firstPerson) continue;
                if (player.isInvisible() || player.isSpectator() || !player.isAlive()) continue;
                Reactions.Shown s = Reactions.of(self ? null : FabricPlatform.accountOf(player), self);
                if (s == null) continue;
                float t = s.seconds(now);
                float scale = Reactions.scale(t);
                float alpha = Reactions.alpha(t);
                if (scale <= 0.01f || alpha <= 0.01f) continue;
                double x = player.xo + (player.getX() - player.xo) * partial;
                double y = player.yo + (player.getY() - player.yo) * partial
                        + Math.max(ABOVE - (player.isCrouching() ? 0.3 : 0) + TitleRenderer.lift(player), TitleRenderer.top(player.getId()) + SIZE / 2) + Reactions.rise(t);
                double z = player.zo + (player.getZ() - player.zo) * partial;
                double dx = x - camera.x, dy = y - camera.y, dz = z - camera.z;
                if (dx * dx + dy * dy + dz * dz > RANGE * RANGE) continue;
                float h = SIZE * scale / 2f;
                double tilt = Reactions.tilt(t);
                double c = Math.cos(tilt), sn = Math.sin(tilt);
                // turned a little round the line of sight as it bounces
                float ax = (float) ((rx * c + ux * sn) * h), ay = (float) ((uy * sn) * h), az = (float) ((rz * c + uz * sn) * h);
                float bx = (float) ((ux * c - rx * sn) * h), by = (float) ((uy * c) * h), bz = (float) ((uz * c - rz * sn) * h);
                int i = Reactions.index(s.id());
                float u0 = i * Reactions.CELL / (float) Reactions.ATLAS_W, u1 = (i + 1) * Reactions.CELL / (float) Reactions.ATLAS_W;
                int color = ((Math.round(alpha * 255) & 0xFF) << 24) | 0xFFFFFF;
                if (type == null) type = type();
                pose.pushPose();
                pose.translate(dx, dy, dz);
                //#if MC >= 1.21.9
                out.submitCustomGeometry(pose, type, (p, vc) -> quad(p, vc, ax, ay, az, bx, by, bz, u0, u1, color));
                //#else
                quad(pose.last(), out.getBuffer(type), ax, ay, az, bx, by, bz, u0, u1, color);
                //#endif
                pose.popPose();
            }
        } catch (RuntimeException e) {
            // a reaction must never take the game down: they are switched off for this session instead
            failed = true;
            Log.warn("Nie udało się narysować reakcji – wyłączam je do końca gry", e);
        }
    }

    /** The picture: `a` to its right edge, `b` to its top (from the middle), the cell u0…u1 of the atlas. */
    private static void quad(PoseStack.Pose p, VertexConsumer vc, float ax, float ay, float az, float bx, float by, float bz, float u0, float u1, int color) {
        corner(p, vc, -ax - bx, -ay - by, -az - bz, u0, 1, color);
        corner(p, vc, ax - bx, ay - by, az - bz, u1, 1, color);
        corner(p, vc, ax + bx, ay + by, az + bz, u1, 0, color);
        corner(p, vc, -ax + bx, -ay + by, -az + bz, u0, 0, color);
    }

    private static void corner(PoseStack.Pose p, VertexConsumer vc, float x, float y, float z, float u, float v, int color) {
        // lit from straight above: the picture keeps its own colours, day or night
        //#if MC >= 1.21
        vc.addVertex(p, x, y, z).setColor(color).setUv(u, v).setOverlay(OverlayTexture.NO_OVERLAY).setLight(FULL_BRIGHT).setNormal(p, 0, 1, 0);
        //#else
        Vtx.full(vc, p, x, y, z, color, u, v, OverlayTexture.NO_OVERLAY, FULL_BRIGHT, 0, 1, 0);
        //#endif
    }

    private static RenderType type() {
        Identifier texture = Identifier.fromNamespaceAndPath("hammerclient", "textures/reactions.png");
        //#if MC >= 1.21.11
        return RenderTypes.entityTranslucent(texture);
        //#else
        return RenderType.entityTranslucent(texture);
        //#endif
    }
}
