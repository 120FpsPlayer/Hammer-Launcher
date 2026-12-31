package pl.hammershop.client.fabric;

import com.mojang.blaze3d.vertex.PoseStack;
import net.minecraft.client.Minecraft;
import net.minecraft.client.player.AbstractClientPlayer;
//#if MC >= 1.21.9
import net.minecraft.client.renderer.SubmitNodeCollector;
//#else
import net.minecraft.client.renderer.MultiBufferSource;
//#endif
//#if MC >= 1.21.11
import net.minecraft.client.renderer.rendertype.RenderType;
import net.minecraft.client.renderer.rendertype.RenderTypes;
//#else
import net.minecraft.client.renderer.RenderType;
//#endif
import net.minecraft.resources.Identifier;
import net.minecraft.world.entity.HumanoidArm;
import net.minecraft.world.entity.LivingEntity;
import net.minecraft.world.item.ItemDisplayContext;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.Items;
//#if MC >= 1.20.5
import org.joml.Matrix4f;
//#endif
import pl.hammershop.client.Hammer;
import pl.hammershop.client.api.Platform;
import pl.hammershop.client.core.Cosmetics;
import pl.hammershop.client.core.Forge;
import pl.hammershop.client.core.ItemMesh;
import pl.hammershop.client.core.ItemSkins;
import pl.hammershop.client.core.Log;
import pl.hammershop.client.core.Styles208;
import pl.hammershop.client.core.Styles208Live;

import java.util.HashMap;
import java.util.IdentityHashMap;
import java.util.Map;
import java.util.function.IntConsumer;

/**
 * The item in a player's hand with what „Kuźnia stylów” and „Przekuwanie” add to it: bigger or smaller, bright in the dark
 * and with a soft light round it; a reforged item skin in its own colour with letters engraved on it. The mixins stand
 * round the game's own drawing of a held item (HeldItemMixin, HeldLayerMixin) and hand it over here; mostly it is simply
 * called on. Only a reforged skin is drawn by us instead ({@link ItemMesh} – the game's own drawing knows one picture for
 * everybody), in the very place the game would, with the enchantment glint over it.
 *
 * <p>Nothing but the picture changes: not the item, not the arm, not how far anybody reaches.
 */
public final class HeldLook {
    private static final int FULL_BRIGHT = 0xF000F0;
    private static final float[] HOLD = new float[16];
    //#if MC >= 1.20.5
    private static final Matrix4f TURN = new Matrix4f();
    //#endif
    private static boolean failed;

    private HeldLook() {
    }

    /**
     * Draws the item: `game` draws it as the game does, at the light it is given. stack: what is held; first: seen in first
     * person; left: in the left hand; holder: whose hand (anything but a player is simply drawn).
     */
    //#if MC >= 1.21.9
    public static void draw(PoseStack pose, SubmitNodeCollector out, int light, ItemStack stack, boolean first, boolean left, LivingEntity holder, IntConsumer game) {
    //#else
    public static void draw(PoseStack pose, MultiBufferSource out, int light, ItemStack stack, boolean first, boolean left, LivingEntity holder, IntConsumer game) {
    //#endif
        if (failed || stack == null || stack.isEmpty() || !(holder instanceof AbstractClientPlayer player) || Hammer.config() == null) {
            game.accept(light);
            return;
        }
        String slot = null, thing = null;
        Styles208.Spec style = null;
        Forge.Mark mark = null;
        Identifier skin = null;
        try {
            skin = ItemSkinRenderer.model(stack, context(first, left), player);
            // (a skin of the Szafa has a style of its own in the forge – the one of the game's plain item is not laid over it)
            thing = skin == null ? thing(stack) : skin.getPath();
            style = Hammer.style(thing);
            if (skin != null) {
                String account = FabricPlatform.lookAccount(player);
                slot = ItemSkinRenderer.skinned(stack, player);
                mark = slot == null ? null : Forge.of(account, ReplayFigures.me(player), slot);
            }
        } catch (RuntimeException e) {
            fail(e);
        }
        if (style == null && mark == null) {
            game.accept(light);
            return;
        }
        pose.pushPose();
        boolean drawn = false;
        try {
            if (style != null && style.size() != 100) pose.scale(style.size() / 100f, style.size() / 100f, style.size() / 100f);
            // what the player set here for their own eyes comes before what the skin was reforged into in the launcher
            boolean own = style != null && style.glow() > 0, painted = style != null && style.paints();
            int glow = own ? style.glow() : mark != null && mark.glows() ? 100 : 0;
            int lit = bright(light, glow);
            if (mark != null || skin != null && own) {
                drawn = skin(pose, out, lit, stack, slot, skin.getPath(), first, left, player, mark, painted || mark == null ? () -> game.accept(lit) : null, own ? style : null);
            }
            if (!drawn) {
                drawn = true;
                game.accept(lit);
                if (own && skin == null) halo(pose, out, stack, thing, first, left, player, style);
            }
        } catch (RuntimeException e) {
            fail(e);
        }
        pose.popPose();
        if (!drawn) game.accept(light);
    }

    private static void fail(RuntimeException e) {
        failed = true;
        Log.warn("Wygląd rzeczy w ręce wyłączony do końca gry – coś poszło nie tak", e);
    }

    static ItemDisplayContext context(boolean first, boolean left) {
        return first ? left ? ItemDisplayContext.FIRST_PERSON_LEFT_HAND : ItemDisplayContext.FIRST_PERSON_RIGHT_HAND : left ? ItemDisplayContext.THIRD_PERSON_LEFT_HAND : ItemDisplayContext.THIRD_PERSON_RIGHT_HAND;
    }

    public static boolean first(ItemDisplayContext c) {
        return c == ItemDisplayContext.FIRST_PERSON_RIGHT_HAND || c == ItemDisplayContext.FIRST_PERSON_LEFT_HAND;
    }

    public static boolean left(ItemDisplayContext c) {
        return c == ItemDisplayContext.THIRD_PERSON_LEFT_HAND || c == ItemDisplayContext.FIRST_PERSON_LEFT_HAND;
    }

    public static boolean inHand(ItemDisplayContext c) {
        return first(c) || c == ItemDisplayContext.THIRD_PERSON_LEFT_HAND || c == ItemDisplayContext.THIRD_PERSON_RIGHT_HAND;
    }

    private static final Map<net.minecraft.world.item.Item, String> NAMES = new IdentityHashMap<>(), THINGS = new IdentityHashMap<>();

    static String name(ItemStack stack) {
        return NAMES.computeIfAbsent(stack.getItem(), i -> net.minecraft.core.registries.BuiltInRegistries.ITEM.getKey(i).getPath());
    }

    private static String thing(ItemStack stack) {
        String t = THINGS.computeIfAbsent(stack.getItem(), i -> String.valueOf(Styles208Live.held(name(stack))));
        return t.equals("null") ? null : t;
    }

    /** The light an item is drawn with when it glows by itself this much (0 … 100): never darker than where it is. */
    public static int bright(int light, int glow) {
        if (glow <= 0) return light;
        int block = Math.max(light >> 4 & 15, Math.min(15, (glow * 15 + 60) / 100));
        return glow >= 95 ? FULL_BRIGHT : light & ~0xF0 | block << 4;
    }

    // ───────────── which model ─────────────

    /** The model of the item right now ("" = as it lies there): a bow being drawn, a shield held up, a trident about to be thrown, a rod with its line out. */
    private static String state(ItemStack stack, LivingEntity holder, boolean skin) {
        if (stack.getItem() == Items.FISHING_ROD) return cast(stack, holder) ? "_cast" : "";
        if (!holder.isUsingItem() || holder.getUseItem() != stack) return "";
        if (stack.getItem() == Items.BOW) {
            float pull = holder.getTicksUsingItem() / 20f;
            return pull >= 0.9f ? "_pulling_2" : pull >= 0.65f ? "_pulling_1" : "_pulling_0";
        }
        if (stack.getItem() == Items.SHIELD) return "_blocking";
        if (stack.getItem() == Items.TRIDENT) return "_throwing";
        return "";
    }

    /** Its line is out – asked as the game does for its own rod: with one in each hand it is the main hand's. */
    private static boolean cast(ItemStack rod, LivingEntity holder) {
        if (!(holder instanceof net.minecraft.world.entity.player.Player p) || p.fishing == null) return false;
        return p.getMainHandItem() == rod || p.getOffhandItem() == rod && p.getMainHandItem().getItem() != Items.FISHING_ROD;
    }

    private static final Map<String, ItemMesh> MESHES = new HashMap<>();
    private static int generation = -1;

    private static ItemMesh mesh(String model) {
        Platform.Textures t = FabricPlatform.INSTANCE.textures();
        int g = t.generation();
        if (g != generation) {
            generation = g;
            MESHES.clear();
        }
        if (MESHES.containsKey(model)) return MESHES.get(model);
        ItemMesh m = ItemMesh.load(t, model);
        MESHES.put(model, m);
        return m;
    }

    private static void hold(PoseStack pose, ItemMesh mesh, boolean first, boolean left) {
        mesh.hold(first ? "firstperson" : "thirdperson", left, HOLD);
        //#if MC >= 1.20.5
        pose.mulPose(TURN.set(HOLD));
        //#else
        Poses.mul(pose, HOLD);
        //#endif
    }

    // ───────────── a reforged skin ─────────────

    /**
     * A skin with what makes it its owner's: mark – how it was reforged in the launcher, or null; game – draws the skin as the
     * game does, given when a style of „Kuźnia stylów” is painted over its picture (that one is on the game's own sheet) or
     * nothing was reforged, else null; style – the player's own glow from there, or null. False: nothing was drawn (its pictures are on their way).
     */

    //#if MC >= 1.21.9
    private static boolean skin(PoseStack pose, SubmitNodeCollector out, int light, ItemStack stack, String slot, String id, boolean first, boolean left, LivingEntity holder, Forge.Mark mark, Runnable game, Styles208.Spec style) {
    //#else
    private static boolean skin(PoseStack pose, MultiBufferSource out, int light, ItemStack stack, String slot, String id, boolean first, boolean left, LivingEntity holder, Forge.Mark mark, Runnable game, Styles208.Spec style) {
    //#endif
        String state = state(stack, holder, true);
        ItemMesh mesh = mesh("hammerclient:item/" + id + state);
        if (mesh == null && !state.isEmpty()) mesh = mesh("hammerclient:item/" + id);
        if (mesh == null) return false;
        long now = System.currentTimeMillis();
        // (game given: the skin itself is drawn by the game, only the light and the letters are ours)
        ForgeTextures.Made[] made = new ForgeTextures.Made[game != null ? 0 : mesh.layers.size()];
        for (int i = 0; i < made.length; i++) {
            made[i] = ForgeTextures.item(mesh.layers.get(i).texture(), mark.color());
            if (made[i] == null) return false; // on its way: as it was made for this moment
        }
        if (game != null) game.run();
        hold(pose, mesh, first, left);
        for (int i = 0; i < made.length; i++) {
            ItemMesh.Layer layer = mesh.layers.get(i);
            int frame = made[i].frameAt(now);
            //#if MC >= 26.3
            // (from 26.3 on the glint of an enchantment is drawn together with the item)
            RenderType type = stack.hasFoil() ? made[i].glint(frame) : ForgeTextures.type(made[i], frame, Cosmetics.SOLID);
            //#else
            RenderType type = ForgeTextures.type(made[i], frame, Cosmetics.SOLID);
            //#endif
            quads(pose, out, type, layer.quads(), layer.glow() ? FULL_BRIGHT : light, -1, layer.glow());
        }
        //#if MC < 26.3
        if (stack.hasFoil() && game == null) {
            //#if MC >= 1.21.11
            RenderType glint = RenderTypes.entityGlint();
            //#else
            RenderType glint = RenderType.entityGlint();
            //#endif
            for (ItemMesh.Layer layer : mesh.layers) quads(pose, out, glint, layer.quads(), light, -1, false);
        }
        //#endif
        if (style != null || mark.glows()) {
            Shine s = mesh.flat ? shine("skin/" + id + state, mesh.layers.get(0).texture()) : outline(slot);
            shine(pose, out, s, style != null ? style.light() : mark.light(now), style != null ? style.glow() / 100f : mark.strength(now));
        }
        if (mark != null) for (Forge.Word word : mark.words()) {
            ItemMesh.Letters letters = ItemMesh.letters(slot, word, mark.font());
            if (letters == null) continue;
            quads(pose, out, CosmeticsLayer.lettersType(letters.texture(), Cosmetics.CLEAR), letters.edge(), mark.glows() ? FULL_BRIGHT : light, 0xD9000000 | mark.rim(now), true);
            quads(pose, out, CosmeticsLayer.lettersType(letters.texture(), Cosmetics.LIT), letters.quads(), FULL_BRIGHT, 0xFF000000 | mark.letters(now), true);
        }
        return true;
    }

    private static int mix(int a, int b, float t) {
        int r = Math.round((a >> 16 & 255) * (1 - t) + (b >> 16 & 255) * t), g = Math.round((a >> 8 & 255) * (1 - t) + (b >> 8 & 255) * t), l = Math.round((a & 255) * (1 - t) + (b & 255) * t);
        return r << 16 | g << 8 | l;
    }

    //#if MC >= 1.21.9
    private static void quads(PoseStack pose, SubmitNodeCollector out, RenderType type, float[] quads, int light, int color, boolean lit) {
        out.submitCustomGeometry(pose, type, (p, vc) -> CosmeticsLayer.vertices(p, vc, quads, light, color, lit, 1));
    }
    //#else
    private static void quads(PoseStack pose, MultiBufferSource out, RenderType type, float[] quads, int light, int color, boolean lit) {
        CosmeticsLayer.vertices(pose.last(), out.getBuffer(type), quads, light, color, lit, 1);
    }
    //#endif

    // ───────────── the light round it ─────────────

    /** A light round something: its picture and where it lies. */
    private record Shine(ForgeTextures.Made picture, float[] quads) {
    }

    private static final int HALO = 256;

    /** The light round a flat item with this picture ("namespace:item/name"); null while it is not ready. */
    private static Shine shine(String key, String texture) {
        ForgeTextures.Made m = ForgeTextures.light(key + '/' + FabricPlatform.INSTANCE.textures().generation(), HALO, () -> {
            int c = texture.indexOf(':');
            Platform.Raw r = FabricPlatform.INSTANCE.textures().file(texture.substring(0, c) + ":textures/" + texture.substring(c + 1) + ".png");
            return r == null ? null : ItemMesh.halo(r.argb(), r.w(), Math.min(r.w(), r.h()), HALO);
        });
        return m == null ? null : new Shine(m, ItemMesh.HALO_QUAD);
    }

    private static final Map<String, float[]> OUTLINES = new HashMap<>();

    /** … round a shield or a trident. */
    private static Shine outline(String slot) {
        float[] quads = OUTLINES.computeIfAbsent(slot, s -> {
            ItemMesh.Light l = ItemMesh.outline(s, 8);
            return l == null ? new float[0] : l.quads();
        });
        if (quads.length == 0) return null;
        ForgeTextures.Made m = ForgeTextures.light("outline/" + slot, HALO, () -> ItemMesh.outline(slot, HALO).argb());
        return m == null ? null : new Shine(m, quads);
    }

    //#if MC >= 1.21.9
    private static void shine(PoseStack pose, SubmitNodeCollector out, Shine s, int rgb, float strong) {
    //#else
    private static void shine(PoseStack pose, MultiBufferSource out, Shine s, int rgb, float strong) {
    //#endif
        if (s == null || strong <= 0) return;
        float breath = 0.86f + 0.14f * (float) Math.sin(System.currentTimeMillis() % 100_000 / 1000.0 * 2.4);
        quads(pose, out, ForgeTextures.type(s.picture, 0, Cosmetics.SOFT), s.quads, FULL_BRIGHT, Math.round(255 * Math.min(1, strong) * breath) << 24 | mix(rgb, 0xFFFFFF, 0.22f), true);
    }

    /** The light round one of the game's own items in a style: laid out after the item's own model. */
    //#if MC >= 1.21.9
    private static void halo(PoseStack pose, SubmitNodeCollector out, ItemStack stack, String thing, boolean first, boolean left, LivingEntity holder, Styles208.Spec style) {
    //#else
    private static void halo(PoseStack pose, MultiBufferSource out, ItemStack stack, String thing, boolean first, boolean left, LivingEntity holder, Styles208.Spec style) {
    //#endif
        String name = name(stack), state = state(stack, holder, false);
        boolean shield = stack.getItem() == Items.SHIELD, trident = stack.getItem() == Items.TRIDENT;
        String model = "minecraft:item/" + (shield ? "shield" + state : trident ? state.isEmpty() ? "trident_in_hand" : "trident_throwing" : name.equals("crossbow") ? "crossbow" : name.endsWith("_spear") ? name + "_in_hand" : name + state);
        ItemMesh mesh = mesh(model);
        if (mesh == null && (shield || trident)) mesh = ItemMesh.held(FabricPlatform.INSTANCE.textures(), model);
        if (mesh == null || !mesh.flat && !shield && !trident) return; // (a pack that made a real model of it: only its brightness)
        Shine s = shield || trident ? outline(shield ? ItemSkins.SHIELD : ItemSkins.TRIDENT) : shine("item/" + name + state, mesh.layers.get(0).texture());
        if (s == null) return;
        hold(pose, mesh, first, left);
        shine(pose, out, s, style.light(), style.glow() / 100f);
    }

    // ───────────── a reforged cape ─────────────

    /** The light a player's cape is drawn with: bright when it was reforged to glow. */
    public static int capeLight(AbstractClientPlayer player, int light) {
        return FabricPlatform.capeGlow(player) >= 0 ? FULL_BRIGHT : light;
    }

    /**
     * The soft light round a glowing cape, drawn where the cape hangs now. rgb: its colour, over it how strong it is (FabricPlatform.capeGlow). body: the bones the cape hangs on (from 1.21.2 on,
     * the cape is the body's child), or null when the pose is the cape's already.
     */
    //#if MC >= 1.21.9
    public static void capeShine(PoseStack pose, SubmitNodeCollector out, int rgb, net.minecraft.client.model.geom.ModelPart body) {
    //#else
    public static void capeShine(PoseStack pose, MultiBufferSource out, int rgb, net.minecraft.client.model.geom.ModelPart body) {
    //#endif
        if (failed) return;
        try {
            Shine s = outline(Forge.CAPE);
            if (s == null) return;
            pose.pushPose();
            //#if MC >= 1.21.2
            if (body != null) {
                body.translateAndRotate(pose);
                body.getChild("cape").translateAndRotate(pose);
            }
            //#endif
            shine(pose, out, s, rgb & 0xFFFFFF, 0.95f * (rgb >>> 24) / 100f);
            pose.popPose();
        } catch (RuntimeException e) {
            fail(e);
        }
    }

    /** The hand of a player an item seen from outside is in: {the stack, whether it is the left one}. */
    public static ItemStack inArm(AbstractClientPlayer player, HumanoidArm arm) {
        return player == null ? ItemStack.EMPTY : arm == player.getMainArm() ? player.getMainHandItem() : player.getOffhandItem();
    }

    /** The player with this entity id, or null. */
    public static AbstractClientPlayer player(int id) {
        var level = Minecraft.getInstance().level;
        return level != null && ReplayFigures.byId(level, id) instanceof AbstractClientPlayer p ? p : null;
    }
}
