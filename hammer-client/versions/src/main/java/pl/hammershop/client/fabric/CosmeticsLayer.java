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
//#if MC >= 1.21.5
import org.lwjgl.system.MemoryUtil;
//#endif
import org.joml.Matrix4f;
//#endif
import pl.hammershop.client.core.Cosmetics;
import pl.hammershop.client.core.EmoteEffects;
import pl.hammershop.client.core.Emotes;
import pl.hammershop.client.core.FarLook;
import pl.hammershop.client.core.Forge;
import pl.hammershop.client.core.ItemMesh;
import pl.hammershop.client.core.WingWords;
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
    /** How far what stands on the ground beside a figure is turned (radians) while an emote is played together. */
    private static float groundTurn;
    //#if MC >= 1.20.5
    private static final Matrix4f TURN = new Matrix4f();
    //#endif
    /** For what is drawn without a player's own motion (an emote's prop). */
    private static final Cosmetics.Motion REST = new Cosmetics.Motion();
    private static boolean failed;
    /** How much of the player being drawn is worth it ({@link FarLook}) – as `covered`, set before their things are drawn. */
    private static int look;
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
        return level != null && ReplayFigures.byId(level, id) instanceof AbstractClientPlayer p ? p : null;
    }

    //#if MC >= 1.21.9
    private void draw(PoseStack pose, SubmitNodeCollector out, int light, AbstractClientPlayer player, float ticks) {
    //#else
    private void draw(PoseStack pose, MultiBufferSource out, int light, AbstractClientPlayer player, float ticks) {
    //#endif
        if (player == null || failed || !pl.hammershop.client.core.BenchPlan.flag("worn")) return;
        if (player == Minecraft.getInstance().player && pl.hammershop.client.core.Arrival.within()) return;
        try {
            HumanoidModel<?> model = getParentModel();
            FabricPlatform.Worn worn = FabricPlatform.worn(player, ticks);
            // from further away only what one could see of it is drawn (yourself always whole)
            look = FarLook.at(FabricPlatform.farAway(player), player == Minecraft.getInstance().player);
            boolean outline = FarLook.outline(look);
            if (worn != null) {
                Cosmetics.Look look = worn.look();
                // the wardrobe first – it lies on the skin, under everything else: clothes always (armour goes over
                // them), what is on the face not under a helmet, what is on the back not under an elytra
                covered = (player.getItemBySlot(EquipmentSlot.HEAD).isEmpty() ? 0 : Cosmetics.HIDE_HEAD) | (player.getItemBySlot(EquipmentSlot.CHEST).isEmpty() ? 0 : Cosmetics.HIDE_CHEST)
                        | (player.getItemBySlot(EquipmentSlot.LEGS).isEmpty() ? 0 : Cosmetics.HIDE_LEGS) | (player.getItemBySlot(EquipmentSlot.FEET).isEmpty() ? 0 : Cosmetics.HIDE_FEET);
                // an aura stands on the ground round a player who is upright: not while gliding, swimming or asleep
                boolean upright = !player.isFallFlying() && !player.isVisuallySwimming() && !player.isSleeping();
                if (!outline) for (String slot : Cosmetics.WORN_SLOTS) {
                    String id = look.worn(slot);
                    if (id == null) continue;
                    if (Cosmetics.FACE.equals(slot) && (covered & Cosmetics.HIDE_HEAD) != 0) continue;
                    if (Cosmetics.BACK.equals(slot) && player.getItemBySlot(EquipmentSlot.CHEST).getItem() == Items.ELYTRA) continue;
                    if (Cosmetics.AURA.equals(slot) && !upright) continue;
                    item(pose, out, light, model, Cosmetics.item(slot, id), worn.motion(), 0, worn.forged(slot));
                }
                covered = 0;
                if (look.wings() != null && player.getItemBySlot(EquipmentSlot.CHEST).getItem() != Items.ELYTRA) item(pose, out, light, model, Cosmetics.item(Cosmetics.WINGS, look.wings()), worn.motion(), 0, worn.forged(Cosmetics.WINGS));
                Cosmetics.Item hat = look.hat() != null && player.getItemBySlot(EquipmentSlot.HEAD).isEmpty() ? Cosmetics.item(Cosmetics.HAT, look.hat()) : null;
                if (hat != null) item(pose, out, light, model, hat, worn.motion(), 0, worn.forged(Cosmetics.HAT));
                // the halo floats above the hat, or the ears of a mask
                String face = player.getItemBySlot(EquipmentSlot.HEAD).isEmpty() ? look.worn(Cosmetics.FACE) : null;
                Cosmetics.Item halo = Cosmetics.item(Cosmetics.HALO, look.halo());
                if (halo != null && !outline) item(pose, out, light, model, halo, worn.motion(), Cosmetics.haloLift(halo, Cosmetics.higher(hat, face == null ? null : Cosmetics.item(Cosmetics.FACE, face))), worn.forged(Cosmetics.HALO));
            }
            // the prop of an emote (a guitar, boxing gloves) – for everybody who plays it, Hammer+ cosmetics or not
            Emotes.Playing emote = FarLook.plain(look) ? null : FabricPlatform.emoteOf(player);
            if (emote != null && EmoteEffects.holding(emote.id(), emote.seconds(System.currentTimeMillis()))) {
                Cosmetics.Item prop = EmoteEffects.propItem(emote.id(), emote.role(), worn == null ? null : worn.look());
                if (prop != null) {
                    // what stands on the ground (a drum kit, the amplifiers) turns with the figure to the others who play
                    groundTurn = emote.duo() ? FabricPlatform.groupTurn(player, emote) : 0;
                    item(pose, out, light, model, prop, REST, 0, null);
                    groundTurn = 0;
                }
            }
        } catch (RuntimeException e) {
            // a cosmetic must never take the game down: they are switched off for this session instead
            failed = true;
            Log.warn("Nie udało się narysować dodatków – wyłączam je do końca gry", e);
        }
    }

    //#if MC >= 1.21.9
    private void item(PoseStack pose, SubmitNodeCollector out, int light, HumanoidModel<?> model, Cosmetics.Item item, Cosmetics.Motion motion, float lift, Forge.Mark mark) {
    //#else
    private void item(PoseStack pose, MultiBufferSource out, int light, HumanoidModel<?> model, Cosmetics.Item item, Cosmetics.Motion motion, float lift, Forge.Mark mark) {
    //#endif
        if (item == null) return;
        float nearer = item.nearer; // (two things worn together never fight for one place)
        RenderType[] types = this.types.computeIfAbsent(item.file, file -> new RenderType[Cosmetics.DRAWS * item.frames]);
        int look = CosmeticsLayer.look, frame = FarLook.plain(look) ? 0 : item.frameAt(System.currentTimeMillis());
        // reforged: the same picture in the player's colour, bright in the dark and with a soft light round it
        ForgeTextures.Made made = mark != null && mark.colored() ? ForgeTextures.cosmetic(item, mark.color()) : null, glow = mark != null && mark.glows() && !FarLook.plain(look) ? ForgeTextures.glow(item) : null;
        if (mark != null && mark.glows()) light = FULL_BRIGHT;
        // (a thing of many parts: the lights round each lie over one another – fainter then, or all one sees is a fog of the colour)
        boolean big = item.pieces > 12;
        float soft = big ? Math.max(0.3f, 12f / item.pieces) : 1;
        // a word on the wings: cut into the pieces it moves with
        java.util.List<Forge.Word> said = mark == null || FarLook.plain(look) ? java.util.List.of() : mark.words();
        ItemMesh.Letters[][] words = said.isEmpty() ? null : new ItemMesh.Letters[said.size()][];
        for (int i = 0; i < said.size(); i++) words[i] = WingWords.of(item, said.get(i), mark.font());
        Cosmetics.begin(item, motion);
        for (int i = 0; i < item.parts.size(); i++) {
            Cosmetics.Part part = item.parts.get(i);
            boolean letters = false;
            if (words != null) for (ItemMesh.Letters[] word : words) letters |= word != null && word[i] != null;
            if (!part.fits(slim) || (part.hide & covered) != 0 || !letters && FarLook.gone(part, look)) continue;
            float[] quads = FarLook.quads(part, look);
            boolean[] shut = FarLook.shut(part, look);
            if (quads.length == 0 && !letters) continue;
            if (!Cosmetics.wornMatrix(item, i, motion, lift, PART, MOVE)) continue;
            if (groundTurn != 0 && part.bone == Cosmetics.Bone.ROOT) Cosmetics.turned(PART, groundTurn);
            pose.pushPose();
            Poses.nearer(pose, nearer);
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
            int l = part.glow ? FULL_BRIGHT : light;
            int color = part.glow || part.clear ? (Math.round(Math.min(1, MOVE[7]) * 255) << 24) | 0xFFFFFF : -1;
            boolean lit = part.draw() == Cosmetics.LIT;
            int draw = part.drawn(part.draw(), color);
            int way = frame * Cosmetics.DRAWS + draw;
            RenderType t = made != null ? ForgeTextures.type(made, Math.min(frame, made.frames.length - 1), draw) : types[way] != null ? types[way] : (types[way] = renderType(item, draw, frame));
            //#if MC >= 1.21.9
            if (quads.length > 0) out.submitCustomGeometry(pose, t, (p, vc) -> vertices(p, vc, quads, shut, l, color, lit));
            //#else
            if (quads.length > 0) vertices(pose.last(), out.getBuffer(t), quads, shut, l, color, lit);
            //#endif
            if (letters) for (ItemMesh.Letters[] word : words) if (word != null && word[i] != null) write(pose, out, word[i], mark, light);
            if (glow != null && !part.clear && quads.length > 0 && !(big && part.glow)) shells(pose, out, part, look, glow, mark, Math.min(1, MOVE[7]) * soft);
            pose.popPose();
        }
        Cosmetics.end();
    }

    private static final Map<String, RenderType[]> LETTERS = new HashMap<>();

    /** How letters of this atlas ({@link ItemMesh.Letters#texture}) are drawn – looked up once each: asked for with every word of every frame. */
    static RenderType lettersType(String atlas, int draw) {
        RenderType[] made = LETTERS.computeIfAbsent(atlas, k -> new RenderType[Cosmetics.DRAWS]);
        return made[draw] != null ? made[draw] : (made[draw] = renderType(Identifier.fromNamespaceAndPath("hammerclient", "textures/" + atlas + ".png"), draw));
    }

    /** Letters laid on a piece of the wings, in the colours the engraving on an item has (HeldLook). */
    //#if MC >= 1.21.9
    private static void write(PoseStack pose, SubmitNodeCollector out, ItemMesh.Letters letters, Forge.Mark mark, int light) {
    //#else
    private static void write(PoseStack pose, MultiBufferSource out, ItemMesh.Letters letters, Forge.Mark mark, int light) {
    //#endif
        long now = System.currentTimeMillis();
        int dark = 0xD9000000 | mark.rim(now), pale = 0xFF000000 | mark.letters(now);
        RenderType under = lettersType(letters.texture(), Cosmetics.CLEAR), over = lettersType(letters.texture(), Cosmetics.LIT);
        // (only the word on our side: where a letter reaches past the wing's edge, the back of the other one's looked out like a shadow)
        int side = Poses.side(pose);
        //#if MC >= 1.21.9
        out.submitCustomGeometry(pose, under, (p, vc) -> vertices(p, vc, letters.edge(), light, dark, true, -1, side));
        out.submitCustomGeometry(pose, over, (p, vc) -> vertices(p, vc, letters.quads(), FULL_BRIGHT, pale, true, -1, side));
        //#else
        vertices(pose.last(), out.getBuffer(under), letters.edge(), light, dark, true, -1, side);
        vertices(pose.last(), out.getBuffer(over), letters.quads(), FULL_BRIGHT, pale, true, -1, side);
        //#endif
    }

    /** How far out each layer of the soft light round a reforged thing is (blocks) and how strong. */
    private static final float[] SHELL = {0.6f / 16, 1.5f / 16, 2.7f / 16}, SHELL_ALPHA = {0.34f, 0.20f, 0.11f};
    private static final Map<Cosmetics.Part, float[][]> SHELLS = new java.util.IdentityHashMap<>();

    /** The light round one part of a glowing reforged thing: its own faces, a little further out each time, drawn faintly. */
    //#if MC >= 1.21.9
    static void shells(PoseStack pose, SubmitNodeCollector out, Cosmetics.Part part, int look, ForgeTextures.Made glow, Forge.Mark mark, float solid) {
    //#else
    static void shells(PoseStack pose, MultiBufferSource out, Cosmetics.Part part, int look, ForgeTextures.Made glow, Forge.Mark mark, float solid) {
    //#endif
        float[][] shells = SHELLS.computeIfAbsent(part, p -> new float[][] {ItemMesh.shell(p.quads, SHELL[0]), ItemMesh.shell(p.quads, SHELL[1]), ItemMesh.shell(p.quads, SHELL[2])});
        long now = System.currentTimeMillis();
        float breath = mark.strength(now) * (0.88f + 0.12f * (float) Math.sin(now % 100_000 / 1000.0 * 2.4));
        RenderType t = ForgeTextures.type(glow, 0, Cosmetics.SOFT);
        // (a little paler than the picked colour: laid over a bright sky the full colour would look like a shadow)
        int light = pl.hammershop.client.core.Fx.mix(mark.light(now), 0xFFFFFF, 0.22f);
        boolean away = FarLook.away(look); // one layer, as strong as the three together
        for (int i = away ? 1 : 0; i < (away ? 2 : shells.length); i++) {
            float[] quads = shells[i];
            int color = Math.round(255 * (away ? 0.42f : SHELL_ALPHA[i]) * breath * solid) << 24 | light;
            //#if MC >= 1.21.9
            out.submitCustomGeometry(pose, t, (p, vc) -> vertices(p, vc, quads, FULL_BRIGHT, color, true));
            //#else
            vertices(pose.last(), out.getBuffer(t), quads, FULL_BRIGHT, color, true);
            //#endif
        }
    }

    /**
     * lit: every face gets the normal that points up from the part, so the game's shading leaves the whole part at
     * full brightness, whichever way a face looks (a halo glows evenly, in the world and on the inventory's figure).
     */
    static void vertices(PoseStack.Pose pose, VertexConsumer vc, float[] q, int light, int color, boolean lit) {
        vertices(pose, vc, q, light, color, lit, -1);
    }

    /** shut: which of the faces belong to closed boxes ({@link Cosmetics.Part#shut}) – the ones that look away from the camera are left out then. */
    static void vertices(PoseStack.Pose pose, VertexConsumer vc, float[] q, boolean[] shut, int light, int color, boolean lit) {
        vertices(pose, vc, q, color >>> 24 == 255 ? shut : null, light, color, lit, -1, 0);
    }

    /**
     * up: which way „up” is for a lit part – -1 in a body's space (it hangs upside down, y grows downwards), 1 in an item's: the
     * letters engraved on a sword were lit from below there, and grey.
     */
    static void vertices(PoseStack.Pose pose, VertexConsumer vc, float[] q, int light, int color, boolean lit, int up) {
        vertices(pose, vc, q, null, light, color, lit, up, 0);
    }

    /** side: only the faces that look towards z (1) or away from it (-1); 0: all of them. */
    static void vertices(PoseStack.Pose pose, VertexConsumer vc, float[] q, int light, int color, boolean lit, int up, int side) {
        vertices(pose, vc, q, null, light, color, lit, up, side);
    }

    /**
     * The world is being drawn, from a camera that stands in the middle of its space – there, and only there, it is known which way a face looks.
     * (A figure in a window is drawn without an eye, a shader pack draws everything once more as the sun sees it.)
     */
    static boolean inWorld;
    /** Walking rocks the picture by up to a tenth of a block, and the eye with it. */
    private static final float ROCKS = 0.25f;

    private static void vertices(PoseStack.Pose pose, VertexConsumer vc, float[] q, boolean[] shut, int light, int color, boolean lit, int up, int side) {
        //#if MC >= 1.19.3
        // the game's own way for its models: the four corners turned by hand (no object is made for any of them), the normal
        // once a face, and every vertex handed over whole
        org.joml.Matrix4f m = pose.pose();
        org.joml.Matrix3f n = pose.normal();
        float m00 = m.m00(), m01 = m.m01(), m02 = m.m02(), m10 = m.m10(), m11 = m.m11(), m12 = m.m12(), m20 = m.m20(), m21 = m.m21(), m22 = m.m22(), m30 = m.m30(), m31 = m.m31(), m32 = m.m32();
        float n00 = n.m00(), n01 = n.m01(), n02 = n.m02(), n10 = n.m10(), n11 = n.m11(), n12 = n.m12(), n20 = n.m20(), n21 = n.m21(), n22 = n.m22();
        //#if MC < 1.21
        float alpha = (color >>> 24) / 255f, red = (color >> 16 & 255) / 255f, green = (color >> 8 & 255) / 255f, blue = (color & 255) / 255f;
        //#endif
        // where the camera is among the faces: what becomes the middle of the world's space
        boolean eye = shut != null && inWorld;
        float ex = 0, ey = 0, ez = 0, margin = 0;
        if (eye) {
            float a = m11 * m22 - m21 * m12, b = m20 * m12 - m10 * m22, c = m10 * m21 - m20 * m11, det = m00 * a + m01 * b + m02 * c;
            if (Math.abs(det) < 1e-9f) eye = false;
            else {
                ex = -(a * m30 + b * m31 + c * m32) / det;
                ey = -((m21 * m02 - m01 * m22) * m30 + (m00 * m22 - m20 * m02) * m31 + (m20 * m01 - m00 * m21) * m32) / det;
                ez = -((m01 * m12 - m11 * m02) * m30 + (m10 * m02 - m00 * m12) * m31 + (m00 * m11 - m10 * m01) * m32) / det;
                margin = ROCKS / (float) Math.cbrt(Math.abs(det));
            }
        }
        //#if MC >= 1.21.5
        if (Bulk.takesEntities(vc)) {
            // straight into memory: what is the same for the whole part is worked out once, a corner is seven stores
            long from = Bulk.desk(q.length / Cosmetics.STRIDE), p = from, rest = (long) light << 32 | OverlayTexture.NO_OVERLAY & 0xFFFFFFFFL;
            int abgr = color & 0xFF00FF00 | color >> 16 & 0xFF | (color & 0xFF) << 16, normal = 0;
            float la = Float.NaN, lb = 0, lc = 0;
            for (int f = 0; f + 4 * Cosmetics.STRIDE <= q.length; f += 4 * Cosmetics.STRIDE) {
                if (side * q[f + 7] < 0 || eye && shut[f / (4 * Cosmetics.STRIDE)] && Cosmetics.away(q, f, ex, ey, ez, margin)) continue;
                float a = lit ? 0 : q[f + 5], b = lit ? up : q[f + 6], c = lit ? 0 : q[f + 7];
                if (a != la || b != lb || c != lc) {
                    la = a;
                    lb = b;
                    lc = c;
                    float nx = n00 * a + n10 * b + n20 * c, ny = n01 * a + n11 * b + n21 * c, nz = n02 * a + n12 * b + n22 * c, length = (float) Math.sqrt(nx * nx + ny * ny + nz * nz);
                    float k = lit && up > 0 || length <= 1e-6f ? 0 : 127 / length;
                    normal = lit && up > 0 ? 127 << 8 : (int) (nx * k) & 255 | ((int) (ny * k) & 255) << 8 | ((int) (nz * k) & 255) << 16;
                }
                for (int i = f; i < f + 4 * Cosmetics.STRIDE; i += Cosmetics.STRIDE, p += Bulk.ENTITY) {
                    float x = q[i], y = q[i + 1], z = q[i + 2];
                    MemoryUtil.memPutFloat(p, m00 * x + m10 * y + m20 * z + m30);
                    MemoryUtil.memPutFloat(p + 4, m01 * x + m11 * y + m21 * z + m31);
                    MemoryUtil.memPutFloat(p + 8, m02 * x + m12 * y + m22 * z + m32);
                    MemoryUtil.memPutInt(p + 12, abgr);
                    MemoryUtil.memPutFloat(p + 16, q[i + 3]);
                    MemoryUtil.memPutFloat(p + 20, q[i + 4]);
                    MemoryUtil.memPutLong(p + 24, rest);
                    MemoryUtil.memPutInt(p + 32, normal);
                }
            }
            Bulk.entities(vc, (int) ((p - from) / Bulk.ENTITY));
            return;
        }
        //#endif
        for (int f = 0; f + 4 * Cosmetics.STRIDE <= q.length; f += 4 * Cosmetics.STRIDE) {
            if (side * q[f + 7] < 0 || eye && shut[f / (4 * Cosmetics.STRIDE)] && Cosmetics.away(q, f, ex, ey, ez, margin)) continue;
            float a = lit ? 0 : q[f + 5], b = lit ? up : q[f + 6], c = lit ? 0 : q[f + 7];
            float nx = n00 * a + n10 * b + n20 * c, ny = n01 * a + n11 * b + n21 * c, nz = n02 * a + n12 * b + n22 * c;
            float length = (float) Math.sqrt(nx * nx + ny * ny + nz * nz);
            if (length > 1e-6f) {
                nx /= length;
                ny /= length;
                nz /= length;
            }
            //#if MC >= 1.20.5
            // (an item is turned any way in the hand; what is drawn stands upright in the world by now, so its „up” is simply up)
            if (lit && up > 0) {
                nx = nz = 0;
                ny = 1;
            }
            //#endif
            for (int i = f; i < f + 4 * Cosmetics.STRIDE; i += Cosmetics.STRIDE) {
                float x = q[i], y = q[i + 1], z = q[i + 2];
                float px = m00 * x + m10 * y + m20 * z + m30, py = m01 * x + m11 * y + m21 * z + m31, pz = m02 * x + m12 * y + m22 * z + m32;
                //#if MC >= 1.21
                vc.addVertex(px, py, pz, color, q[i + 3], q[i + 4], OverlayTexture.NO_OVERLAY, light, nx, ny, nz);
                //#else
                vc.vertex(px, py, pz, red, green, blue, alpha, q[i + 3], q[i + 4], OverlayTexture.NO_OVERLAY, light, nx, ny, nz);
                //#endif
            }
        }
        //#else
        for (int i = 0; i < q.length; i += Cosmetics.STRIDE) {
            if (side * q[i + 7] < 0) continue;
            Vtx.full(vc, pose, q[i], q[i + 1], q[i + 2], color, q[i + 3], q[i + 4], OverlayTexture.NO_OVERLAY, light,
                    lit ? 0 : q[i + 5], lit ? up : q[i + 6], lit ? 0 : q[i + 7]);
        }
        //#endif
    }

    /**
     * Cut-out and drawn from both sides (flat wings, the inside of a hat); what glows is see-through. A glowing part
     * that has a body (a halo's ring, its flames, a ghost) is written into the depth like the player – otherwise
     * whatever the game draws behind it afterwards (a sky of the Niebo module) would cover it; pure light (the breath
     * under a halo, a glint) is only laid over the picture. {@link Cosmetics#CLEAR}: see-through like glass or jelly, but lit by
     * the world like its player.
     */
    static RenderType renderType(Cosmetics.Item item, int draw, int frame) {
        return renderType(Identifier.fromNamespaceAndPath("hammerclient", item.texture(frame)), draw);
    }

    static RenderType renderType(Identifier texture, int draw) {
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
