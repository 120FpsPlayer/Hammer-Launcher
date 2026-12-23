package pl.hammershop.client.fabric;

import com.mojang.blaze3d.vertex.PoseStack;
import com.mojang.blaze3d.vertex.VertexConsumer;
import net.minecraft.client.Minecraft;
import net.minecraft.client.multiplayer.ClientLevel;
import net.minecraft.client.renderer.texture.OverlayTexture;
import net.minecraft.core.BlockPos;
import net.minecraft.core.Direction;
import net.minecraft.resources.Identifier;
import net.minecraft.sounds.SoundEvent;
import net.minecraft.sounds.SoundSource;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraft.world.phys.BlockHitResult;
import net.minecraft.world.phys.HitResult;
import net.minecraft.world.phys.Vec3;
import pl.hammershop.client.core.Log;
import pl.hammershop.client.core.Sprays;

import java.util.HashMap;
import java.util.Map;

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
 * Draws Graffiti on the walls ({@link Sprays} says which, where and how much of it) and tells it what the game knows of
 * the blocks: a see-through picture with the light of the place it is in, a hair in front of the block – it tests the
 * depth like everything else in the world, so it never shows through a wall. Nothing about the block or the server
 * changes. Off for the session on a fault, never takes the game down.
 */
public final class SprayRenderer {
    private static final BlockPos.MutableBlockPos AT = new BlockPos.MutableBlockPos();
    private static final Map<String, RenderType> TYPES = new HashMap<>();
    private static boolean failed;

    private SprayRenderer() {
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
            Sprays.world = new Walls();
        } catch (LinkageError e) {
            failed = true;
            Log.warn("Ta wersja Fabric API nie pozwala rysować graffiti – gra działa bez nich", e);
        }
    }

    //#if MC >= 1.21.9
    private static void draw(PoseStack pose, SubmitNodeCollector out) {
    //#else
    private static void draw(PoseStack pose, MultiBufferSource out) {
    //#endif
        if (failed || pose == null || out == null) return;
        Sprays.Mark[] marks = Sprays.drawn();
        if (marks.length == 0 || Minecraft.getInstance().level == null) return;
        try {
            long now = System.currentTimeMillis();
            Vec3 camera = FabricPlatform.cameraPosition();
            for (Sprays.Mark m : marks) {
                if (m.parts() == 0 || !Sprays.shows(m)) continue;
                double dx = m.x - camera.x, dy = m.y - camera.y, dz = m.z - camera.z;
                if (!Sprays.faces(m, -dx, -dy, -dz)) continue;
                double distance = Math.sqrt(dx * dx + dy * dy + dz * dz);
                if (distance > Sprays.RANGE) continue;
                if (!(m.painter instanceof Painter)) m.painter = new Painter(m);
                Painter painter = (Painter) m.painter;
                painter.distance = distance;
                painter.now = now;
                pose.pushPose();
                pose.translate(dx, dy, dz);
                //#if MC >= 1.21.9
                // a newer one over an older one is drawn after it
                (m.over > 0 ? out.order(m.over) : out).submitCustomGeometry(pose, painter.type, painter);
                //#else
                painter.render(pose.last(), out.getBuffer(painter.type));
                //#endif
                pose.popPose();
            }
        } catch (RuntimeException e) {
            failed = true;
            Log.warn("Nie udało się narysować graffiti – wyłączam je do końca gry", e);
        }
    }

    private static RenderType type(String spray) {
        return TYPES.computeIfAbsent(spray, id -> {
            Identifier texture = Identifier.fromNamespaceAndPath("hammerclient", "textures/sprays/" + id + ".png");
            //#if MC >= 1.21.11
            return RenderTypes.entityTranslucent(texture);
            //#else
            return RenderType.entityTranslucent(texture);
            //#endif
        });
    }

    /** Writes one graffiti's corners into the game's buffer; kept with it, so nothing is made anew every frame. */
    private static final class Painter implements Sprays.Sink
            //#if MC >= 1.21.9
            , SubmitNodeCollector.CustomGeometryRenderer
            //#endif
    {
        private final Sprays.Mark mark;
        final RenderType type;
        double distance;
        long now;
        private PoseStack.Pose pose;
        private VertexConsumer vc;

        Painter(Sprays.Mark mark) {
            this.mark = mark;
            this.type = type(mark.spray);
        }

        //#if MC >= 1.21.9
        @Override
        //#endif
        public void render(PoseStack.Pose pose, VertexConsumer vc) {
            this.pose = pose;
            this.vc = vc;
            Sprays.paint(mark, distance, now, this);
            this.pose = null;
            this.vc = null;
        }

        @Override
        public void vertex(float x, float y, float z, float u, float v, int argb, int light) {
            // the normal points up on every face: the game's light for models would darken walls by the time of day
            //#if MC >= 1.21
            vc.addVertex(pose, x, y, z).setColor(argb).setUv(u, v).setOverlay(OverlayTexture.NO_OVERLAY).setLight(light).setNormal(pose, 0, 1, 0);
            //#else
            Vtx.full(vc, pose, x, y, z, argb, u, v, OverlayTexture.NO_OVERLAY, light, 0, 1, 0);
            //#endif
        }
    }

    /** What graffiti asks about the world the player is in. */
    private static final class Walls implements Sprays.World {
        private SoundEvent hiss;

        @Override
        public boolean look(double[] out) {
            Minecraft mc = Minecraft.getInstance();
            if (mc.player == null || !(mc.hitResult instanceof BlockHitResult hit) || hit.getType() != HitResult.Type.BLOCK) return false;
            Vec3 at = hit.getLocation();
            if (at.distanceToSqr(mc.player.getX(), mc.player.getEyeY(), mc.player.getZ()) > Sprays.REACH * Sprays.REACH) return false;
            out[0] = at.x;
            out[1] = at.y;
            out[2] = at.z;
            out[3] = hit.getDirection().get3DDataValue();
            return true;
        }

        @Override
        public boolean wall(int x, int y, int z, int face) {
            ClientLevel level = Minecraft.getInstance().level;
            if (level == null) return false;
            Direction side = Direction.from3DDataValue(face);
            BlockState behind = level.getBlockState(AT.set(x, y, z));
            if (behind.isAir() || !behind.isFaceSturdy(level, AT, side)) return false;
            BlockState front = level.getBlockState(AT.move(side));
            return front.isAir() || !front.isFaceSturdy(level, AT, side.getOpposite());
        }

        @Override
        public boolean loaded(int x, int z) {
            ClientLevel level = Minecraft.getInstance().level;
            return level != null && level.hasChunk(x >> 4, z >> 4);
        }

        @Override
        public int light(int x, int y, int z) {
            ClientLevel level = Minecraft.getInstance().level;
            if (level == null) return 0;
            AT.set(x, y, z);
            //#if MC >= 26.2
            return net.minecraft.util.LightCoordsUtil.getLightCoords(level, AT);
            //#elif MC >= 26.1
            return net.minecraft.client.renderer.LevelRenderer.getLightCoords(level, AT);
            //#else
            return net.minecraft.client.renderer.LevelRenderer.getLightColor(level, AT);
            //#endif
        }

        @Override
        public long home() {
            ClientLevel level = Minecraft.getInstance().level;
            if (level == null) return 0;
            //#if MC >= 1.21.9
            return level.getLevelData().getRespawnData().pos().asLong();
            //#elif MC >= 1.20.5
            return level.getLevelData().getSpawnPos().asLong();
            //#else
            return new net.minecraft.core.BlockPos(level.getLevelData().getXSpawn(), level.getLevelData().getYSpawn(), level.getLevelData().getZSpawn()).asLong();
            //#endif
        }

        @Override
        public Object level() {
            return Minecraft.getInstance().level;
        }

        @Override
        public Object connection() {
            return Minecraft.getInstance().getConnection();
        }

        @Override
        public boolean spectator() {
            Minecraft mc = Minecraft.getInstance();
            return mc.player != null && mc.player.isSpectator();
        }

        @Override
        public void hiss(double x, double y, double z, float volume, float pitch) {
            ClientLevel level = Minecraft.getInstance().level;
            if (level == null) return;
            if (hiss == null) {
                Identifier id = Identifier.fromNamespaceAndPath("hammerclient", "spray");
                //#if MC >= 1.19.3
                hiss = SoundEvent.createVariableRangeEvent(id);
                //#else
                hiss = new SoundEvent(id);
                //#endif
            }
            level.playLocalSound(x, y, z, hiss, SoundSource.PLAYERS, volume, pitch, false);
        }
    }
}
