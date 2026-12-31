package pl.hammershop.client.fabric;

import net.minecraft.client.Minecraft;
import net.minecraft.client.player.AbstractClientPlayer;
//#if MC >= 1.20.5
import net.minecraft.core.component.DataComponents;
//#endif
import net.minecraft.resources.Identifier;
//#if MC >= 1.19.4
import net.minecraft.tags.ItemTags;
//#endif
import net.minecraft.world.entity.LivingEntity;
import net.minecraft.world.item.ItemDisplayContext;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.Items;
import pl.hammershop.client.core.ItemSkins;

import java.util.HashMap;
import java.util.Map;

/**
 * Item skins in the game (see {@link ItemSkins}): the sword, pickaxe, bow, axe, shield, trident or fishing rod in a player's hand is
 * drawn with the skin's model instead of its own – in first person, in third person and on other players, in either hand. The game
 * draws the very same item (its enchantment glint, the bow's pull, the hand's movement); only the model is another.
 * The icon in the inventory and on the hotbar stays the real item, so nobody mistakes what they hold. An item a
 * server's resource pack gave a look of its own (custom model data, an own item model) is left alone, and so is a
 * shield with a banner's pattern or colour on it – that is the player's own design.
 *
 * <p>The shield and the trident are 3D models of the game's own code; their skins are plain box models of the same size
 * in the same place (tools/gen_itemskins3d.py), with the blocking and the throwing pose as a second model. A trident that
 * has left the hand is an entity and keeps the game's look.
 */
public final class ItemSkinRenderer {
    /** Skin id → the name of its model ("hammerclient:sword_fire"); item models of 1.21.4+ are asked for by it. */
    private static final Map<String, Identifier> MODELS = new HashMap<>();

    private ItemSkinRenderer() {
    }

    /**
     * Minecraft up to 1.21.3 loads only the models of items that exist, so the skins' models are asked for by name
     * (Fabric's model loading); 1.21.4+ finds them in the mod's assets by itself (assets/hammerclient/items).
     */
    public static void register() {
        //#if MC < 1.21.4 && MC >= 1.19.4
        net.fabricmc.fabric.api.client.model.loading.v1.ModelLoadingPlugin.register(context -> {
            for (String id : ItemSkins.all()) context.addModels(Identifier.fromNamespaceAndPath(ItemSkins.NAMESPACE, "item/" + id));
        });
        //#elif MC < 1.19.4
        // Fabric's older model loading (before ModelLoadingPlugin)
        net.fabricmc.fabric.api.client.model.ModelLoadingRegistry.INSTANCE.registerModelProvider((manager, out) -> {
            for (String id : ItemSkins.all()) out.accept(Identifier.fromNamespaceAndPath(ItemSkins.NAMESPACE, "item/" + id));
        });
        //#endif
    }

    /** The kind of item a skin dresses, whatever the material; null for everything else. A new kind is a line here. */
    private static String slot(ItemStack stack) {
        //#if MC >= 1.19.4
        if (stack.is(ItemTags.SWORDS)) return ItemSkins.SWORD;
        if (stack.is(ItemTags.PICKAXES)) return ItemSkins.PICKAXE;
        if (stack.is(ItemTags.AXES)) return ItemSkins.AXE;
        //#else
        // the tags of the tools came in 1.19.4
        if (stack.getItem() instanceof net.minecraft.world.item.SwordItem) return ItemSkins.SWORD;
        if (stack.getItem() instanceof net.minecraft.world.item.PickaxeItem) return ItemSkins.PICKAXE;
        if (stack.getItem() instanceof net.minecraft.world.item.AxeItem) return ItemSkins.AXE;
        //#endif
        if (stack.getItem() == Items.BOW) return ItemSkins.BOW;
        if (stack.getItem() == Items.SHIELD) return designed(stack) ? null : ItemSkins.SHIELD;
        if (stack.getItem() == Items.TRIDENT) return ItemSkins.TRIDENT;
        if (stack.getItem() == Items.FISHING_ROD) return ItemSkins.ROD;
        return null;
    }

    /** A shield somebody put a banner on: its colour or its patterns are the player's own design. */
    private static boolean designed(ItemStack shield) {
        //#if MC >= 1.20.5
        net.minecraft.world.level.block.entity.BannerPatternLayers patterns = shield.get(DataComponents.BANNER_PATTERNS);
        return shield.has(DataComponents.BASE_COLOR) || patterns != null && !patterns.layers().isEmpty();
        //#else
        return shield.getTag() != null && shield.getTag().contains("BlockEntityTag");
        //#endif
    }

    /** A server (its resource pack) gave this very item a look of its own – that one wins. */
    private static boolean custom(ItemStack stack) {
        //#if MC >= 1.20.5
        if (stack.has(DataComponents.CUSTOM_MODEL_DATA)) return true;
        //#else
        if (stack.getTag() != null && stack.getTag().contains("CustomModelData")) return true;
        //#endif
        //#if MC >= 1.21.2
        return !java.util.Objects.equals(stack.get(DataComponents.ITEM_MODEL), stack.getPrototype().get(DataComponents.ITEM_MODEL));
        //#else
        return false;
        //#endif
    }

    private static boolean inHand(ItemDisplayContext context) {
        return context == ItemDisplayContext.FIRST_PERSON_RIGHT_HAND || context == ItemDisplayContext.FIRST_PERSON_LEFT_HAND
                || context == ItemDisplayContext.THIRD_PERSON_RIGHT_HAND || context == ItemDisplayContext.THIRD_PERSON_LEFT_HAND;
    }

    /**
     * The model an item in a player's hand is drawn with, or null to leave it as the game draws it. Called for every
     * drawn item, so everything else is turned away first; it never waits and never throws.
     */
    public static Identifier model(ItemStack stack, ItemDisplayContext context, LivingEntity holder) {
        try {
            if (stack == null || context == null || !inHand(context) || !(holder instanceof AbstractClientPlayer player)) return null;
            String slot = slot(stack);
            if (slot == null || custom(stack)) return null;
            String account = FabricPlatform.lookAccount(player);
            if (account == null) return null;
            String id = ItemSkins.of(account, ReplayFigures.me(player), slot);
            return id == null ? null : MODELS.computeIfAbsent(id, k -> Identifier.fromNamespaceAndPath(ItemSkins.NAMESPACE, k));
        } catch (RuntimeException e) {
            return null; // a skin must never stop an item from being drawn
        }
    }

    /** The slot („sword”, „bow” …) of a player's item that is drawn with a skin of theirs, or null – for what a reforged skin adds. */
    static String skinned(ItemStack stack, AbstractClientPlayer player) {
        try {
            String slot = stack == null || stack.isEmpty() ? null : slot(stack);
            if (slot == null || custom(stack)) return null;
            String account = FabricPlatform.lookAccount(player);
            return account != null && ItemSkins.of(account, ReplayFigures.me(player), slot) != null ? slot : null;
        } catch (RuntimeException e) {
            return null;
        }
    }

    //#if MC < 1.21.4
    /** A model loaded by its name (register) – Fabric's own getModel(Identifier); null when it is not there. */
    private static net.minecraft.client.resources.model.BakedModel loaded(net.minecraft.client.resources.model.ModelManager models, String name) {
        Identifier id = FILES.computeIfAbsent(name, k -> Identifier.fromNamespaceAndPath(ItemSkins.NAMESPACE, "item/" + k));
        //#if MC >= 1.19.4
        net.minecraft.client.resources.model.BakedModel model = models.getModel(id);
        //#else
        net.minecraft.client.resources.model.BakedModel model = net.fabricmc.fabric.api.client.model.BakedModelManagerHelper.getModel(models, id);
        //#endif
        return model == models.getMissingModel() ? null : model;
    }

    /**
     * Is this the model of a trident's skin (held or about to be thrown)? The old item renderer draws whatever trident is
     * in a hand with the game's own 3D model and never looks at the baked one – ItemSkinMixin asks here to let ours through.
     */
    public static boolean tridentSkin(net.minecraft.client.resources.model.BakedModel model) {
        if (model == null || model.isCustomRenderer()) return false;
        net.minecraft.client.resources.model.ModelManager models = Minecraft.getInstance().getModelManager();
        for (String id : ItemSkins.ids(ItemSkins.TRIDENT)) {
            net.minecraft.client.resources.model.BakedModel held = loaded(models, id);
            if (held != null && (model == held || THROWN.get(id) == model)) return true;
        }
        return false;
    }

    /** Skin id → the name its model was loaded under. */
    private static final Map<String, Identifier> FILES = new HashMap<>();
    /** Trident skin id → the model of its throwing pose, as the last draw resolved it. */
    private static final Map<String, net.minecraft.client.resources.model.BakedModel> THROWN = new HashMap<>();

    /**
     * Minecraft up to 1.21.3 draws a baked model: the skin's own, with the bow's pulling steps resolved the way the
     * game resolves its bow's (the model's "overrides"). null – also when the model is not there – leaves the item alone.
     */
    public static net.minecraft.client.resources.model.BakedModel baked(ItemStack stack, ItemDisplayContext context, LivingEntity holder,
            net.minecraft.world.level.Level level, int seed) {
        Identifier id = model(stack, context, holder);
        if (id == null) return null;
        try {
            net.minecraft.client.resources.model.ModelManager models = Minecraft.getInstance().getModelManager();
            net.minecraft.client.multiplayer.ClientLevel world = level instanceof net.minecraft.client.multiplayer.ClientLevel c ? c : null;
            net.minecraft.client.resources.model.BakedModel model = loaded(models, id.getPath());
            if (model == null) return null;
            //#if MC >= 1.21.2
            net.minecraft.client.resources.model.BakedModel step = model.overrides().findOverride(stack, world, holder, seed);
            //#elif MC >= 1.17
            net.minecraft.client.resources.model.BakedModel step = model.getOverrides().resolve(model, stack, world, holder, seed);
            //#else
            net.minecraft.client.resources.model.BakedModel step = model.getOverrides().resolve(model, stack, world, holder);
            //#endif
            if (step != null && step != model && stack.getItem() == Items.TRIDENT) THROWN.put(id.getPath(), step);
            return step == null ? model : step;
        } catch (RuntimeException e) {
            return null;
        }
    }
    //#endif
}
