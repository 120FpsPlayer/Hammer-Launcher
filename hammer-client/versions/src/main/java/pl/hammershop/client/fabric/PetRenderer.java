package pl.hammershop.client.fabric;

import com.mojang.blaze3d.vertex.PoseStack;
import net.minecraft.client.Minecraft;
import net.minecraft.client.multiplayer.ClientLevel;
import net.minecraft.core.BlockPos;
import net.minecraft.resources.Identifier;
import net.minecraft.world.phys.Vec3;
//#if MC >= 1.20.5
import org.joml.Matrix4f;
//#endif
import pl.hammershop.client.core.Cosmetics;
import pl.hammershop.client.core.FarLook;
import pl.hammershop.client.core.Log;
import pl.hammershop.client.core.PetNames;
import pl.hammershop.client.core.Pets;

import java.util.HashMap;
import java.util.Map;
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
 * Draws the Hammer+ pets where {@link Pets} has walked or flown them: in the world itself, together with the
 * entities, so a pet is seen from every side – also your own in first person, when you look round at it. The boxes come
 * ready from {@link Cosmetics}; each frame only moves them (one matrix per part) and writes their vertices, lit by the
 * light at the pet's place.
 */
public final class PetRenderer {
    private static final int FULL_BRIGHT = 0xF000F0;
    /** Pets further from the camera than this (blocks) are not drawn. */
    private static final double RANGE = 96;
    /** Only touched on the render thread. */
    private static final Pets.View VIEW = new Pets.View();
    private static final float[] PART = new float[16];
    private static final float[] SCRATCH = new float[Cosmetics.MOVE];
    //#if MC >= 1.20.5
    private static final Matrix4f TURN = new Matrix4f();
    //#endif
    private static final BlockPos.MutableBlockPos AT = new BlockPos.MutableBlockPos();
    /** Per pet, the ways its parts are drawn ({@link Cosmetics.Part#draw}) – each made once, when first needed. */
    private static final Map<String, RenderType[]> TYPES = new HashMap<>();
    private static boolean failed;

    private PetRenderer() {
    }

    /**
     * Hooks the drawing into the game's world drawing (each version names that moment differently). Fabric API for
     * Minecraft 1.21.9 has no world drawing events at all (they came back with 1.21.10, and this jar serves both): there
     * the pets are simply not drawn, and the game starts as always.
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
            Log.warn("Ta wersja Fabric API nie pozwala rysować zwierzaków Hammer+ – gra działa bez nich", e);
        }
    }

    //#if MC >= 1.21.9
    private static void draw(PoseStack pose, SubmitNodeCollector out) {
    //#else
    private static void draw(PoseStack pose, MultiBufferSource out) {
    //#endif
        if (failed || pose == null || out == null || Pets.all().isEmpty() || ReplayFigures.on()) return; // (they stand where they are now)
        ClientLevel level = Minecraft.getInstance().level;
        if (level == null) return;
        try {
            Vec3 camera = FabricPlatform.cameraPosition();
            float partial = Pets.partial();
            for (Pets.Pet pet : Pets.all()) {
                if (pet.hidden()) continue;
                Cosmetics.Item item = pet.item();
                Pets.View v = pet.view(partial, VIEW);
                double dx = v.x - camera.x;
                double dy = v.y - camera.y;
                double dz = v.z - camera.z;
                double away = dx * dx + dy * dy + dz * dz;
                if (away > RANGE * RANGE) continue;
                int look = FarLook.at(Math.sqrt(away), false);
                if (FarLook.outline(look)) continue;
                int light = item.glow ? FULL_BRIGHT : light(level, v.x, v.y + (item.walks ? 0.3 : 0), v.z);
                RenderType[] types = TYPES.computeIfAbsent(item.file, file -> new RenderType[Cosmetics.DRAWS * item.frames]);
                int frame = FarLook.plain(look) ? 0 : item.frameAt(System.currentTimeMillis());
                // reforged („Przekuwanie”): in its player's colour, glowing
                pl.hammershop.client.core.Forge.Mark mark = FabricPlatform.petMark(pet.owner);
                ForgeTextures.Made made = mark != null && mark.colored() ? ForgeTextures.cosmetic(item, mark.color()) : null, glow = mark != null && mark.glows() && !FarLook.plain(look) ? ForgeTextures.glow(item) : null;
                if (mark != null && mark.glows()) light = FULL_BRIGHT;
                int shine = light;
                pose.pushPose();
                // like the game's own mobs: turned to where it looks, the model upside down and mirrored (y grows downwards)
                pose.translate(dx, dy, dz);
                //#if MC >= 1.20.5
                pose.mulPose(TURN.rotationY((float) Math.toRadians(180 - v.yaw)));
                //#else
                Poses.rotateY(pose, (float) Math.toRadians(180 - v.yaw));
                //#endif
                pose.scale(-1, -1, 1);
                Cosmetics.begin(item, v);
                for (int i = 0; i < item.parts.size(); i++) {
                    // (eyelids are only there while the pet blinks)
                    Cosmetics.Part part = item.parts.get(i);
                    if (FarLook.gone(part, look)) continue;
                    float[] quads = FarLook.quads(part, look);
                    boolean[] shut = FarLook.shut(part, look);
                    if (quads.length == 0) continue;
                    if (!Cosmetics.petMatrix(item, i, v, PART, SCRATCH)) continue;
                    pose.pushPose();
                    //#if MC >= 1.20.5
                    pose.mulPose(TURN.set(PART));
                    //#else
                    Poses.mul(pose, PART);
                    //#endif
                    boolean lit = part.draw() == Cosmetics.LIT;
                    // a part that glows by itself on a pet that does not (a robot's eyes, a flame): full brightness, and
                    // as solid as its animation says at this moment
                    int l = part.glow ? FULL_BRIGHT : shine;
                    int color = part.glow && !item.glow || part.clear ? (Math.round(Math.min(1, SCRATCH[7]) * 255) << 24) | 0xFFFFFF : -1;
                    int draw = part.drawn(part.draw(), color);
                    int way = frame * Cosmetics.DRAWS + draw;
                    RenderType type = made != null ? ForgeTextures.type(made, Math.min(frame, made.frames.length - 1), draw) : types[way] != null ? types[way] : (types[way] = CosmeticsLayer.renderType(item, draw, frame));
                    //#if MC >= 1.21.9
                    out.submitCustomGeometry(pose, type, (p, vc) -> CosmeticsLayer.vertices(p, vc, quads, shut, l, color, lit));
                    //#else
                    CosmeticsLayer.vertices(pose.last(), out.getBuffer(type), quads, shut, l, color, lit);
                    //#endif
                    if (glow != null && !part.clear) CosmeticsLayer.shells(pose, out, part, look, glow, mark, Math.min(1, SCRATCH[7]) * Math.max(0.3f, Math.min(1, 24f / item.parts.size())));
                    pose.popPose();
                }
                Cosmetics.end();
                pose.popPose();
                if (away < PetNames.RANGE * PetNames.RANGE && mark != null && mark.name() != null) name(pose, out, mark, pet.owner, item, dx, dy, dz, Math.sqrt(away));
            }
        } catch (RuntimeException e) {
            // a pet must never take the game down: they are switched off for this session instead
            failed = true;
            Log.warn("Nie udało się narysować zwierzaków – wyłączam je do końca gry", e);
        }
    }

    /** The name its player gave it, over the pet, turned to the camera. */
    //#if MC >= 1.21.9
    private static void name(PoseStack pose, SubmitNodeCollector out, pl.hammershop.client.core.Forge.Mark mark, String owner, Cosmetics.Item item, double x, double y, double z, double away) {
    //#else
    private static void name(PoseStack pose, MultiBufferSource out, pl.hammershop.client.core.Forge.Mark mark, String owner, Cosmetics.Item item, double x, double y, double z, double away) {
    //#endif
        String words = PerfKinds.hudHidden() ? null : PetNames.of(mark, FabricPlatform.ownAccount(owner));
        float solid = PetNames.solid(away);
        if (words == null || solid < 0.04f) return;
        PetNames.Tag tag = PetNames.tag(words, mark.font());
        RenderType letters = CosmeticsLayer.lettersType(tag.texture(), Cosmetics.CLEAR);
        int rim = Math.round(solid * 215) << 24 | PetNames.rim(mark.tint()), ink = Math.round(solid * 255) << 24 | PetNames.ink(mark.tint());
        PetNames.face(x, y + PetNames.over(item), z, FabricPlatform.INSTANCE.cameraYaw(), FabricPlatform.INSTANCE.cameraPitch(), PART);
        pose.pushPose();
        //#if MC >= 1.20.5
        pose.mulPose(TURN.set(PART));
        //#else
        Poses.mul(pose, PART);
        //#endif
        //#if MC >= 1.21.9
        out.submitCustomGeometry(pose, letters, (p, vc) -> {
            CosmeticsLayer.vertices(p, vc, tag.edge(), FULL_BRIGHT, rim, true, 1);
            CosmeticsLayer.vertices(p, vc, tag.letters(), FULL_BRIGHT, ink, true, 1);
        });
        //#else
        CosmeticsLayer.vertices(pose.last(), out.getBuffer(letters), tag.edge(), FULL_BRIGHT, rim, true, 1);
        CosmeticsLayer.vertices(pose.last(), out.getBuffer(letters), tag.letters(), FULL_BRIGHT, ink, true, 1);
        //#endif
        pose.popPose();
    }

    /** The block and sky light at a point, packed the way the game's shaders read it. */
    static int light(ClientLevel level, double x, double y, double z) {
        AT.set(net.minecraft.util.Mth.floor(x), net.minecraft.util.Mth.floor(y), net.minecraft.util.Mth.floor(z));
        //#if MC >= 26.2
        return net.minecraft.util.LightCoordsUtil.getLightCoords(level, AT);
        //#elif MC >= 26.1
        return net.minecraft.client.renderer.LevelRenderer.getLightCoords(level, AT);
        //#else
        return net.minecraft.client.renderer.LevelRenderer.getLightColor(level, AT);
        //#endif
    }
}
