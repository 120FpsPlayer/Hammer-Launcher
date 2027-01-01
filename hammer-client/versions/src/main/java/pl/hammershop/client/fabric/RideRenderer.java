package pl.hammershop.client.fabric;

import com.mojang.blaze3d.vertex.PoseStack;
import net.minecraft.client.Minecraft;
import net.minecraft.client.multiplayer.ClientLevel;
import net.minecraft.client.player.AbstractClientPlayer;
import net.minecraft.util.Mth;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.phys.Vec3;
//#if MC >= 1.21.11
import net.minecraft.world.entity.animal.equine.AbstractHorse;
import net.minecraft.world.entity.vehicle.boat.AbstractBoat;
//#elif MC >= 1.21.2
import net.minecraft.world.entity.animal.horse.AbstractHorse;
import net.minecraft.world.entity.vehicle.AbstractBoat;
//#else
import net.minecraft.world.entity.animal.horse.AbstractHorse;
import net.minecraft.world.entity.vehicle.Boat;
//#endif
//#if MC >= 1.20.5
import org.joml.Matrix4f;
//#endif
import pl.hammershop.client.Hammer;
import pl.hammershop.client.core.Cosmetics;
import pl.hammershop.client.core.FarLook;
import pl.hammershop.client.core.Log;
import pl.hammershop.client.core.Rides;

import java.util.HashMap;
import java.util.Map;
import java.util.WeakHashMap;
//#if MC >= 1.21.11
import net.minecraft.client.renderer.rendertype.RenderType;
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
 * Draws what players put round their boats and on their horses ({@link Rides}): in the world itself, together with the
 * entities, like the pets ({@link PetRenderer}) – no renderer of the game is touched. Only the one who steers counts (the first
 * passenger); the game's own boat and horse are drawn by the game as ever. Your own is there in first person too – with what
 * stands up in front of your eyes drawn lower ({@link Cosmetics#HIDE_EYES}).
 */
public final class RideRenderer {
    private static final int FULL_BRIGHT = 0xF000F0;
    private static final float[] FRAME = new float[16];
    private static final float[] PART = new float[16];
    private static final float[] SCRATCH = new float[Cosmetics.MOVE];
    //#if MC >= 1.20.5
    private static final Matrix4f TURN = new Matrix4f();
    //#endif
    private static final Map<String, RenderType[]> TYPES = new HashMap<>();
    /** How each vehicle moves, as what hangs on it feels it. */
    private static final Map<Entity, Cosmetics.Motion> MOTIONS = new WeakHashMap<>();
    private static boolean failed;

    private RideRenderer() {
    }

    /** Where the pets hook in ({@link PetRenderer#register}) – on Minecraft 1.21.9, which has no world drawing events, nothing is drawn. */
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
            Log.warn("Ta wersja Fabric API nie pozwala rysować dodatków do łódki i konia – gra działa bez nich", e);
        }
    }

    //#if MC >= 1.21.9
    private static void draw(PoseStack pose, SubmitNodeCollector out) {
    //#else
    private static void draw(PoseStack pose, MultiBufferSource out) {
    //#endif
        ClientLevel level = Minecraft.getInstance().level;
        if (failed || pose == null || out == null || level == null || !FabricPlatform.fxReady() || ReplayFigures.on()) return;
        try {
            float partial = partial();
            for (AbstractClientPlayer player : level.players()) {
                Entity ride = player.getVehicle();
                if (ride == null || player.isInvisible() || player.isSpectator() || ride.isInvisible() || ride.getPassengers().isEmpty() || ride.getPassengers().get(0) != player) continue;
                //#if MC >= 1.21.2
                boolean boat = ride instanceof AbstractBoat;
                //#else
                boolean boat = ride instanceof Boat;
                //#endif
                if (!boat && !(ride instanceof AbstractHorse)) continue;
                boolean self = ReplayFigures.me(player);
                Cosmetics.Look look = Hammer.look(FabricPlatform.lookAccount(player), self);
                String slot = boat ? Cosmetics.BOAT : Cosmetics.HORSE;
                Cosmetics.Item item = look == null ? null : Cosmetics.item(slot, look.worn(slot));
                if (item != null) one(pose, out, level, ride, item, partial, self && Minecraft.getInstance().options.getCameraType().isFirstPerson());
            }
        } catch (RuntimeException e) {
            // it must never take the game down: switched off for this session instead
            failed = true;
            Log.warn("Nie udało się narysować dodatków do łódki albo konia – wyłączam je do końca gry", e);
        }
    }

    //#if MC >= 1.21.9
    private static void one(PoseStack pose, SubmitNodeCollector out, ClientLevel level, Entity ride, Cosmetics.Item item, float partial, boolean first) {
    //#else
    private static void one(PoseStack pose, MultiBufferSource out, ClientLevel level, Entity ride, Cosmetics.Item item, float partial, boolean first) {
    //#endif
        Vec3 camera = FabricPlatform.cameraPosition();
        double x = Mth.lerp(partial, ride.xOld, ride.getX()), y = Mth.lerp(partial, ride.yOld, ride.getY()), z = Mth.lerp(partial, ride.zOld, ride.getZ());
        double dx = x - camera.x, dy = y - camera.y, dz = z - camera.z, away = dx * dx + dy * dy + dz * dz;
        if (away > Rides.RANGE * Rides.RANGE) return;
        int look = FarLook.at(Math.sqrt(away), first);
        float yaw;
        if (ride instanceof AbstractHorse horse) {
            float size = horse.isBaby() || horse.deathTime > 0 ? 0 : Rides.size(FabricPlatform.entityType(horse));
            //#if MC >= 1.20.5
            size *= horse.getScale();
            //#endif
            if (size <= 0) return;
            yaw = Mth.rotLerp(partial, horse.yBodyRotO, horse.yBodyRot);
            Rides.horse(yaw, size, horse.getStandAnim(partial), FRAME);
        } else {
            //#if MC >= 1.21.2
            AbstractBoat boat = (AbstractBoat) ride;
            //#else
            Boat boat = (Boat) ride;
            //#endif
            yaw = Mth.rotLerp(partial, boat.yRotO, boat.getViewYRot(1f));
            Rides.boat(yaw, boat.getHurtTime() - partial, boat.getDamage() - partial, boat.getHurtDir(), boat.getBubbleAngle(partial), FRAME);
        }
        Cosmetics.Motion motion = MOTIONS.computeIfAbsent(ride, k -> new Cosmetics.Motion());
        double sx = ride.getX() - ride.xOld, sz = ride.getZ() - ride.zOld;
        motion.advance(ride.tickCount + partial, ride instanceof AbstractHorse && !FabricPlatform.grounded(ride) && !ride.isInWater(), false, Math.sqrt(sx * sx + sz * sz), yaw, y);
        int light = item.glow ? FULL_BRIGHT : PetRenderer.light(level, x, y + (ride instanceof AbstractHorse ? 1.4 : 0.55), z);
        RenderType[] types = TYPES.computeIfAbsent(item.file, file -> new RenderType[Cosmetics.DRAWS * item.frames]);
        int frame = FarLook.plain(look) ? 0 : item.frameAt(System.currentTimeMillis());
        pose.pushPose();
        pose.translate(dx, dy, dz);
        mul(pose, FRAME);
        Cosmetics.begin(item, motion);
        for (int i = 0; i < item.parts.size(); i++) {
            Cosmetics.Part part = item.parts.get(i);
            if (FarLook.gone(part, look)) continue;
            float[] quads = FarLook.quads(part, look);
            boolean[] shut = FarLook.shut(part, look);
            if (quads.length == 0 || !Cosmetics.wornMatrix(item, i, motion, 0, PART, SCRATCH)) continue;
            pose.pushPose();
            // what stands up in front of the driver's own eyes
            if (first && (part.hide & Cosmetics.HIDE_EYES) != 0) pose.translate(0.0, item.low, 0.0);
            mul(pose, PART);
            boolean lit = part.draw() == Cosmetics.LIT;
            int l = part.glow ? FULL_BRIGHT : light, color = part.glow || part.clear ? Math.round(Math.min(1, SCRATCH[7]) * 255) << 24 | 0xFFFFFF : -1;
            int draw = part.drawn(part.draw(), color), way = frame * Cosmetics.DRAWS + draw;
            RenderType type = types[way] != null ? types[way] : (types[way] = CosmeticsLayer.renderType(item, draw, frame));
            //#if MC >= 1.21.9
            out.submitCustomGeometry(pose, type, (p, vc) -> CosmeticsLayer.vertices(p, vc, quads, shut, l, color, lit));
            //#else
            CosmeticsLayer.vertices(pose.last(), out.getBuffer(type), quads, shut, l, color, lit);
            //#endif
            pose.popPose();
        }
        Cosmetics.end();
        pose.popPose();
    }

    /** The game's own moment between two ticks: these things hang on a boat the game draws – with any other clock they would tremble on it. */
    private static float partial() {
        //#if MC >= 1.21.2
        return Minecraft.getInstance().getDeltaTracker().getGameTimeDeltaPartialTick(false);
        //#elif MC >= 1.21
        return Minecraft.getInstance().getTimer().getGameTimeDeltaPartialTick(false);
        //#else
        return Minecraft.getInstance().getFrameTime();
        //#endif
    }

    private static void mul(PoseStack pose, float[] columns) {
        //#if MC >= 1.20.5
        pose.mulPose(TURN.set(columns));
        //#else
        Poses.mul(pose, columns);
        //#endif
    }
}
