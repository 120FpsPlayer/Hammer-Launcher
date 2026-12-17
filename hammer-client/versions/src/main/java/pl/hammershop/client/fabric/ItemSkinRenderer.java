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
 * Item skins in the game (see {@link ItemSkins}): the sword, pickaxe or bow in a player's hand is drawn with the
 * skin's model instead of its own – in first person, in third person and on other players, in either hand. The game
 * draws the very same item (its enchantment glint, the bow's pull, the hand's movement); only the model is another.
 * The icon in the inventory and on the hotbar stays the real item, so nobody mistakes what they hold. An item a
 * server's resource pack gave a look of its own (custom model data, an own item model) is left alone.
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
        //#else
        // the sword and pickaxe tags came in 1.19.4
        if (stack.getItem() instanceof net.minecraft.world.item.SwordItem) return ItemSkins.SWORD;
        if (stack.getItem() instanceof net.minecraft.world.item.PickaxeItem) return ItemSkins.PICKAXE;
        //#endif
        if (stack.getItem() == Items.BOW) return ItemSkins.BOW;
        return null;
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
            String id = ItemSkins.of(account, player == Minecraft.getInstance().player, slot);
            return id == null ? null : MODELS.computeIfAbsent(id, k -> Identifier.fromNamespaceAndPath(ItemSkins.NAMESPACE, k));
        } catch (RuntimeException e) {
            return null; // a skin must never stop an item from being drawn
        }
    }

    //#if MC < 1.21.4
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
            // a model loaded by name (register) – Fabric's own getModel(Identifier)
            //#if MC >= 1.19.4
            net.minecraft.client.resources.model.BakedModel model = models.getModel(id.withPrefix("item/"));
            //#else
            net.minecraft.client.resources.model.BakedModel model = net.fabricmc.fabric.api.client.model.BakedModelManagerHelper.getModel(models,
                    Identifier.fromNamespaceAndPath(id.getNamespace(), "item/" + id.getPath()));
            //#endif
            if (model == null || model == models.getMissingModel()) return null;
            //#if MC >= 1.21.2
            net.minecraft.client.resources.model.BakedModel step = model.overrides().findOverride(stack, world, holder, seed);
            //#elif MC >= 1.17
            net.minecraft.client.resources.model.BakedModel step = model.getOverrides().resolve(model, stack, world, holder, seed);
            //#else
            net.minecraft.client.resources.model.BakedModel step = model.getOverrides().resolve(model, stack, world, holder);
            //#endif
            return step == null ? model : step;
        } catch (RuntimeException e) {
            return null;
        }
    }
    //#endif
}
