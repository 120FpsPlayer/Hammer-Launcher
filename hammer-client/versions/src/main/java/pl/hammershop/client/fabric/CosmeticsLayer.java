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
import org.joml.Matrix4f;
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
 * own way through the world: {@link PetRenderer}), and the prop of an emote that plays (a guitar, boxing gloves on the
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
    private static final Matrix4f TURN = new Matrix4f();
    /** For what is drawn without a player's own motion (an emote's prop). */
    private static final Cosmetics.Motion REST = new Cosmetics.Motion();
    private static boolean failed;
    private final Map<String, RenderType> types = new HashMap<>();

    //#if MC >= 1.21.9
    public CosmeticsLayer(RenderLayerParent<AvatarRenderState, PlayerModel> parent) {
    //#elif MC >= 1.21.2
    public CosmeticsLayer(RenderLayerParent<PlayerRenderState, PlayerModel> parent) {
    //#else
    public CosmeticsLayer(RenderLayerParent<AbstractClientPlayer, PlayerModel<AbstractClientPlayer>> parent) {
    //#endif
        super(parent);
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
                if (look.wings() != null && !player.getItemBySlot(EquipmentSlot.CHEST).is(Items.ELYTRA)) item(pose, out, light, model, Cosmetics.item(look.wings()), worn.motion(), 0);
                Cosmetics.Item hat = look.hat() != null && player.getItemBySlot(EquipmentSlot.HEAD).isEmpty() ? Cosmetics.item(look.hat()) : null;
                if (hat != null) item(pose, out, light, model, hat, worn.motion(), 0);
                // the halo floats above the hat
                Cosmetics.Item halo = Cosmetics.item(look.halo());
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
        RenderType type = types.computeIfAbsent(item.id, id -> renderType(item, item.glow));
        // parts that glow on an item that does not (a gem's glint, embers on a wing) – or the other way round
        RenderType other = item.mixed ? types.computeIfAbsent(item.id + (item.glow ? "/solid" : "/glow"), id -> renderType(item, !item.glow)) : type;
        for (int i = 0; i < item.parts.size(); i++) {
            Cosmetics.Part part = item.parts.get(i);
            if (!Cosmetics.wornMatrix(item, i, motion, lift, PART, MOVE)) continue;
            pose.pushPose();
            switch (part.bone) {
                case HEAD -> model.head.translateAndRotate(pose);
                case BODY -> model.body.translateAndRotate(pose);
                case RIGHT_ARM -> model.rightArm.translateAndRotate(pose);
                case LEFT_ARM -> model.leftArm.translateAndRotate(pose);
                default -> {
                }
            }
            pose.mulPose(TURN.set(PART));
            float[] quads = part.quads;
            int l = part.glow ? FULL_BRIGHT : light;
            int color = part.glow ? (Math.round(Math.min(1, MOVE[7]) * 255) << 24) | 0xFFFFFF : -1;
            RenderType t = part.glow == item.glow ? type : other;
            //#if MC >= 1.21.9
            out.submitCustomGeometry(pose, t, (p, vc) -> vertices(p, vc, quads, l, color));
            //#else
            vertices(pose.last(), out.getBuffer(t), quads, l, color);
            //#endif
            pose.popPose();
        }
    }

    static void vertices(PoseStack.Pose pose, VertexConsumer vc, float[] q, int light, int color) {
        for (int i = 0; i < q.length; i += Cosmetics.STRIDE) {
            vc.addVertex(pose, q[i], q[i + 1], q[i + 2]).setColor(color).setUv(q[i + 3], q[i + 4]).setOverlay(OverlayTexture.NO_OVERLAY).setLight(light).setNormal(pose, q[i + 5], q[i + 6], q[i + 7]);
        }
    }

    /** Cut-out and drawn from both sides (flat wings, the inside of a hat); the halo glows and may be see-through. */
    static RenderType renderType(Cosmetics.Item item, boolean glow) {
        Identifier texture = Identifier.fromNamespaceAndPath("hammerclient", item.texture());
        //#if MC >= 26.1
        return glow ? RenderTypes.entityTranslucentEmissive(texture) : RenderTypes.entityCutout(texture);
        //#elif MC >= 1.21.11
        return glow ? RenderTypes.entityTranslucentEmissive(texture) : RenderTypes.entityCutoutNoCull(texture);
        //#else
        return glow ? RenderType.entityTranslucentEmissive(texture) : RenderType.entityCutoutNoCull(texture);
        //#endif
    }
}
