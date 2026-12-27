package pl.hammershop.client.fabric;

import com.mojang.blaze3d.vertex.PoseStack;
import com.mojang.blaze3d.vertex.VertexConsumer;
import net.minecraft.client.Minecraft;
import net.minecraft.client.model.HumanoidModel;
import net.minecraft.client.player.AbstractClientPlayer;
import net.minecraft.client.renderer.entity.RenderLayerParent;
import net.minecraft.client.renderer.entity.layers.RenderLayer;
import net.minecraft.client.renderer.texture.OverlayTexture;
import net.minecraft.resources.Identifier;
import net.minecraft.world.entity.EquipmentSlot;
import net.minecraft.world.item.Items;
//#if MC >= 1.20.5
import org.joml.Matrix4f;
//#endif
import pl.hammershop.client.core.Cosmetics;
import pl.hammershop.client.core.EmoteEffects;
import pl.hammershop.client.core.Emotes;
import pl.hammershop.client.core.Log;

import java.util.HashMap;
import java.util.Map;
//#if MC >= 1.21.11
import net.minecraft.client.model.player.PlayerModel;
import net.minecraft.client.renderer.rendertype.RenderType;
import net.minecraft.client.renderer.rendertype.RenderTypes;
//#else
import net.minecraft.client.model.PlayerModel;
import net.minecraft.client.renderer.RenderType;
//#endif
//#if MC >= 1.21.9
import net.minecraft.client.renderer.SubmitNodeCollector;
import net.minecraft.client.renderer.entity.state.AvatarRenderState;
//#elif MC >= 1.21.2
import net.minecraft.client.renderer.MultiBufferSource;
import net.minecraft.client.renderer.entity.state.PlayerRenderState;
//#else
import net.minecraft.client.renderer.MultiBufferSource;
//#endif

/**
 * Dodatki (Hammer+) on the player model: wings on the back, a halo above the head and a hat on it (the pet goes its
 * own way through the world: {@link PetRenderer}), the wardrobe – clothes over the skin on the body, the arms and the
 * legs (a thin layer between the skin's own second layer and armour), things on the back and the face, an aura – and the prop of an emote that plays (a guitar, boxing gloves on the
 * hands: {@link EmoteEffects}). A layer of the player renderer like the cape, so everything follows
 * the bones – sneaking, looking up and down, the inventory preview. Not drawn for invisible players (and the game draws no player layers in first person or for spectators);
 * the hat stays off while a helmet is worn, the wings while an elytra is. The boxes come ready from {@link Cosmetics};
 * each frame only moves them (one matrix per part, {@link Cosmetics#wornMatrix}: a wing's pieces hang on one another,
 * a pom-pom on its hat) and writes their vertices – no textures or buffers are made here.
 */
//#if MC >= 1.21.9
public final class CosmeticsLayer extends RenderLayer<AvatarRenderState, PlayerModel> {
//#elif MC >= 1.21.2
public final class CosmeticsLayer extends RenderLayer<PlayerRenderState, PlayerModel> {
//#else
public final class CosmeticsLayer extends RenderLayer<AbstractClientPlayer, PlayerModel<AbstractClientPlayer>> {
//#endif
    private static final int FULL_BRIGHT = 0xF000F0;
    /** Only touched on the render thread: one animation and one matrix reused for every part. */
    private static final float[] MOVE = new float[Cosmetics.MOVE];
    private static final float[] PART = new float[16];
    //#if MC >= 1.20.5
    private static final Matrix4f TURN = new Matrix4f();
    //#endif
    /** For what is drawn without a player's own motion (an emote's prop). */
    private static final Cosmetics.Motion REST = new Cosmetics.Motion();
    private static boolean failed;
    /** Per item, the ways its parts are drawn ({@link Cosmetics.Part#draw}), for every picture of a moving texture – each made once, when first needed. */
    private final Map<String, RenderType[]> types = new HashMap<>();
    /** This renderer's model has the slim arms (3 pixels, „Alex”): sleeves made for them are drawn instead of the wide ones. */
    private final boolean slim;
    /** Where the player drawn now wears armour ({@link Cosmetics#HIDE_CHEST} … as bits): parts that would poke through it stay off. */
    private int covered;

    //#if MC >= 1.21.9
    public CosmeticsLayer(RenderLayerParent<AvatarRenderState, PlayerModel> parent, boolean slim) {
    //#elif MC >= 1.21.2
    public CosmeticsLayer(RenderLayerParent<PlayerRenderState, PlayerModel> parent, boolean slim) {
    //#else
    public CosmeticsLayer(RenderLayerParent<AbstractClientPlayer, PlayerModel<AbstractClientPlayer>> parent, boolean slim) {
    //#endif
        super(parent);
        this.slim = slim;
    }

    //#if MC >= 1.21.9
    @Override
    public void submit(PoseStack pose, SubmitNodeCollector out, int light, AvatarRenderState state, float yRot, float xRot) {
        if (!state.isInvisible) draw(pose, out, light, player(state.id), state.ageInTicks);
    }
    //#elif MC >= 1.21.2
    @Override
    public void render(PoseStack pose, MultiBufferSource out, int light, PlayerRenderState state, float yRot, float xRot) {
        if (!state.isInvisible) draw(pose, out, light, player(state.id), state.ageInTicks);
    }
    //#else
    @Override
    public void render(PoseStack pose, MultiBufferSource out, int light, AbstractClientPlayer player, float limbSwing, float limbSwingAmount, float partialTick, float ageInTicks, float headYaw, float headPitch) {
        if (!player.isInvisible()) draw(pose, out, light, player, ageInTicks);
    }
    //#endif

    /** The player a render state was made from (other entities drawn like players – mannequins – get nothing). */
    private static AbstractClientPlayer player(int id) {
        var level = Minecraft.getInstance().level;
        return level != null && level.getEntity(id) instanceof AbstractClientPlayer p ? p : null;
    }

    //#if MC >= 1.21.9
    private void draw(PoseStack pose, SubmitNodeCollector out, int light, AbstractClientPlayer player, float ticks) {
    //#else
    private void draw(PoseStack pose, MultiBufferSource out, int light, AbstractClientPlayer player, float ticks) {
    //#endif
        if (player == null || failed) return;
        try {
            HumanoidModel<?> model = getParentModel();
            FabricPlatform.Worn worn = FabricPlatform.worn(player, ticks);
            if (worn != null) {
                Cosmetics.Look look = worn.look();
                // the wardrobe first – it lies on the skin, under everything else: clothes always (armour goes over
                // them), what is on the face not under a helmet, what is on the back not under an elytra
                covered = (player.getItemBySlot(EquipmentSlot.HEAD).isEmpty() ? 0 : Cosmetics.HIDE_HEAD) | (player.getItemBySlot(EquipmentSlot.CHEST).isEmpty() ? 0 : Cosmetics.HIDE_CHEST)
                        | (player.getItemBySlot(EquipmentSlot.LEGS).isEmpty() ? 0 : Cosmetics.HIDE_LEGS) | (player.getItemBySlot(EquipmentSlot.FEET).isEmpty() ? 0 : Cosmetics.HIDE_FEET);
                // an aura stands on the ground round a player who is upright: not while gliding, swimming or asleep
                boolean upright = !player.isFallFlying() && !player.isVisuallySwimming() && !player.isSleeping();
                for (String slot : Cosmetics.WORN_SLOTS) {
                    String id = look.worn(slot);
                    if (id == null) continue;
                    if (Cosmetics.FACE.equals(slot) && (covered & Cosmetics.HIDE_HEAD) != 0) continue;
                    if (Cosmetics.BACK.equals(slot) && player.getItemBySlot(EquipmentSlot.CHEST).getItem() == Items.ELYTRA) continue;
                    if (Cosmetics.AURA.equals(slot) && !upright) continue;
                    item(pose, out, light, model, Cosmetics.item(slot, id), worn.motion(), 0);
                }
                covered = 0;
                if (look.wings() != null && player.getItemBySlot(EquipmentSlot.CHEST).getItem() != Items.ELYTRA) item(pose, out, light, model, Cosmetics.item(Cosmetics.WINGS, look.wings()), worn.motion(), 0);
                Cosmetics.Item hat = look.hat() != null && player.getItemBySlot(EquipmentSlot.HEAD).isEmpty() ? Cosmetics.item(Cosmetics.HAT, look.hat()) : null;
                if (hat != null) item(pose, out, light, model, hat, worn.motion(), 0);
                // the halo floats above the hat
                Cosmetics.Item halo = Cosmetics.item(Cosmetics.HALO, look.halo());
                if (halo != null) item(pose, out, light, model, halo, worn.motion(), Cosmetics.haloLift(halo, hat));
            }
            // the prop of an emote (a guitar, boxing gloves) – for everybody who plays it, Hammer+ cosmetics or not
            Emotes.Playing emote = FabricPlatform.emoteOf(player);
            if (emote != null && EmoteEffects.holding(emote.id(), emote.seconds(System.currentTimeMillis()))) {
                item(pose, out, light, model, Cosmetics.item(EmoteEffects.prop(emote.id())), REST, 0);
            }
        } catch (RuntimeException e) {
            // a cosmetic must never take the game down: they are switched off for this session instead
            failed = true;
            Log.warn("Nie udało się narysować dodatków – wyłączam je do końca gry", e);
        }
    }

    //#if MC >= 1.21.9
    private void item(PoseStack pose, SubmitNodeCollector out, int light, HumanoidModel<?> model, Cosmetics.Item item, Cosmetics.Motion motion, float lift) {
    //#else
    private void item(PoseStack pose, MultiBufferSource out, int light, HumanoidModel<?> model, Cosmetics.Item item, Cosmetics.Motion motion, float lift) {
    //#endif
        if (item == null) return;
        RenderType[] types = this.types.computeIfAbsent(item.file, file -> new RenderType[Cosmetics.DRAWS * item.frames]);
        int frame = item.frameAt(System.currentTimeMillis());
        for (int i = 0; i < item.parts.size(); i++) {
            Cosmetics.Part part = item.parts.get(i);
            if (!part.fits(slim) || (part.hide & covered) != 0) continue;
            if (!Cosmetics.wornMatrix(item, i, motion, lift, PART, MOVE)) continue;
            pose.pushPose();
            switch (part.bone) {
                case HEAD -> model.head.translateAndRotate(pose);
                case BODY -> model.body.translateAndRotate(pose);
                case RIGHT_ARM -> model.rightArm.translateAndRotate(pose);
                case LEFT_ARM -> model.leftArm.translateAndRotate(pose);
                case RIGHT_LEG -> model.rightLeg.translateAndRotate(pose);
                case LEFT_LEG -> model.leftLeg.translateAndRotate(pose);
                default -> {
                    // ROOT: the model's own frame (an aura on the ground under the feet, things that go round the player)
                }
            }
            //#if MC >= 1.20.5
            pose.mulPose(TURN.set(PART));
            //#else
            Poses.mul(pose, PART);
            //#endif
            float[] quads = part.quads;
            int l = part.glow ? FULL_BRIGHT : light;
            int color = part.glow || part.clear ? (Math.round(Math.min(1, MOVE[7]) * 255) << 24) | 0xFFFFFF : -1;
            int draw = part.draw();
            int way = frame * Cosmetics.DRAWS + draw;
            RenderType t = types[way] != null ? types[way] : (types[way] = renderType(item, draw, frame));
            boolean lit = draw == Cosmetics.LIT;
            //#if MC >= 1.21.9
            out.submitCustomGeometry(pose, t, (p, vc) -> vertices(p, vc, quads, l, color, lit));
            //#else
            vertices(pose.last(), out.getBuffer(t), quads, l, color, lit);
            //#endif
            pose.popPose();
        }
    }

    /**
     * lit: every face gets the normal that points up from the part, so the game's shading leaves the whole part at
     * full brightness, whichever way a face looks (a halo glows evenly, in the world and on the inventory's figure).
     */
    static void vertices(PoseStack.Pose pose, VertexConsumer vc, float[] q, int light, int color, boolean lit) {
        for (int i = 0; i < q.length; i += Cosmetics.STRIDE) {
            //#if MC >= 1.21
            vc.addVertex(pose, q[i], q[i + 1], q[i + 2]).setColor(color).setUv(q[i + 3], q[i + 4]).setOverlay(OverlayTexture.NO_OVERLAY).setLight(light)
                    .setNormal(pose, lit ? 0 : q[i + 5], lit ? -1 : q[i + 6], lit ? 0 : q[i + 7]);
            //#else
            Vtx.full(vc, pose, q[i], q[i + 1], q[i + 2], color, q[i + 3], q[i + 4], OverlayTexture.NO_OVERLAY, light,
                    lit ? 0 : q[i + 5], lit ? -1 : q[i + 6], lit ? 0 : q[i + 7]);
            //#endif
        }
    }

    /**
     * Cut-out and drawn from both sides (flat wings, the inside of a hat); what glows is see-through. A glowing part
     * that has a body (a halo's ring, its flames, a ghost) is written into the depth like the player – otherwise
     * whatever the game draws behind it afterwards (a sky of the Niebo module) would cover it; pure light (the breath
     * under a halo, a glint) is only laid over the picture. {@link Cosmetics#CLEAR}: see-through like glass or jelly, but lit by
     * the world like its player.
     */
    static RenderType renderType(Cosmetics.Item item, int draw, int frame) {
        Identifier texture = Identifier.fromNamespaceAndPath("hammerclient", item.texture(frame));
        //#if MC >= 26.1
        return draw == Cosmetics.SOFT ? RenderTypes.entityTranslucentEmissive(texture) : draw == Cosmetics.LIT || draw == Cosmetics.CLEAR ? RenderTypes.entityTranslucent(texture) : RenderTypes.entityCutout(texture);
        //#elif MC >= 1.21.11
        return draw == Cosmetics.SOFT ? RenderTypes.entityTranslucentEmissive(texture) : draw == Cosmetics.LIT || draw == Cosmetics.CLEAR ? RenderTypes.entityTranslucent(texture) : RenderTypes.entityCutoutNoCull(texture);
        //#elif MC >= 1.19
        return draw == Cosmetics.SOFT ? RenderType.entityTranslucentEmissive(texture) : draw == Cosmetics.LIT || draw == Cosmetics.CLEAR ? RenderType.entityTranslucent(texture) : RenderType.entityCutoutNoCull(texture);
        //#else
        // (no emissive translucent type before 1.19: the soft glow is plain translucent, lit by the light it is given)
        return draw == Cosmetics.SOFT || draw == Cosmetics.LIT || draw == Cosmetics.CLEAR ? RenderType.entityTranslucent(texture) : RenderType.entityCutoutNoCull(texture);
        //#endif
    }
}
