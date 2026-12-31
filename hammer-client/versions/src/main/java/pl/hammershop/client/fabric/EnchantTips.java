package pl.hammershop.client.fabric;

import net.fabricmc.fabric.api.client.item.v1.ItemTooltipCallback;
import net.minecraft.ChatFormatting;
import net.minecraft.client.player.LocalPlayer;
import net.minecraft.network.chat.Component;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.enchantment.Enchantment;
import net.minecraft.world.item.enchantment.EnchantmentHelper;
import net.minecraft.world.inventory.AnvilMenu;
import pl.hammershop.client.Hammer;
import pl.hammershop.client.api.Platform.Enchanted;
import pl.hammershop.client.core.Log;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
//#if MC >= 1.20.5
import net.minecraft.core.Holder;
import net.minecraft.core.component.DataComponents;
//#endif

/** „Pomocnik kowadła” on the game's side: the enchanted things the player has, what may go on what, and the lines under enchantments in tooltips. */
final class EnchantTips {
    private EnchantTips() {
    }

    static void register() {
        //#if MC >= 1.20.5
        ItemTooltipCallback.EVENT.register((stack, context, flag, lines) -> tips(stack, lines));
        //#else
        ItemTooltipCallback.EVENT.register((stack, flag, lines) -> tips(stack, lines));
        //#endif
    }

    /** One enchantment of a thing as this version of the game has it. */
    private record One(Object kind, String id, int level, Component full) {
    }

    private static List<One> of(ItemStack stack) {
        List<One> out = new ArrayList<>();
        //#if MC >= 1.20.5
        for (var e : EnchantmentHelper.getEnchantmentsForCrafting(stack).entrySet()) {
            Holder<Enchantment> h = e.getKey();
            //#if MC >= 1.21
            Component full = Enchantment.getFullname(h, e.getIntValue());
            //#else
            Component full = h.value().getFullname(e.getIntValue());
            //#endif
            out.add(new One(h, h.unwrapKey().map(EnchantTips::path).orElse(""), e.getIntValue(), full));
        }
        //#else
        for (Map.Entry<Enchantment, Integer> e : EnchantmentHelper.getEnchantments(stack).entrySet()) {
            var id = net.minecraft.core.registries.BuiltInRegistries.ENCHANTMENT.getKey(e.getKey());
            if (id != null) out.add(new One(e.getKey(), id.toString(), e.getValue(), e.getKey().getFullname(e.getValue())));
        }
        //#endif
        return out;
    }

    //#if MC >= 1.20.5
    private static String path(net.minecraft.resources.ResourceKey<Enchantment> key) {
        //#if MC >= 1.21.11
        return key.identifier().toString();
        //#else
        return key.location().toString();
        //#endif
    }
    //#endif

    /** The kinds met in this inventory, for {@link #fits}. */
    private static final java.util.Map<String, Object> KINDS = new java.util.HashMap<>();

    static List<Enchanted> items(LocalPlayer me) {
        List<Enchanted> out = new ArrayList<>();
        if (me == null) return out;
        if (me.containerMenu instanceof AnvilMenu menu) for (int i = 0; i < 2 && i < menu.slots.size(); i++) add(out, menu.slots.get(i).getItem());
        //#if MC >= 1.21.5
        for (int i = 0; i < 36; i++) add(out, me.getInventory().getItem(i));
        //#else
        for (int i = 0; i < 36; i++) add(out, me.inventoryMenu.getSlot(i < 9 ? 36 + i : i).getItem());
        //#endif
        return out;
    }

    private static void add(List<Enchanted> out, ItemStack s) {
        if (s == null || s.isEmpty() || out.size() > 60) return;
        List<One> all = of(s);
        String item = net.minecraft.core.registries.BuiltInRegistries.ITEM.getKey(s.getItem()).toString();
        boolean book = item.equals("minecraft:enchanted_book");
        if (all.isEmpty() && (book || !s.isDamageableItem())) return; // (a plain book, a stick: nothing for the anvil)
        List<String> ids = new ArrayList<>(), shown = new ArrayList<>();
        int[] levels = new int[all.size()];
        for (int i = 0; i < levels.length; i++) {
            One o = all.get(i);
            KINDS.put(o.id, o.kind);
            ids.add(o.id);
            shown.add(o.full.getString());
            levels[i] = o.level;
        }
        //#if MC >= 1.20.5
        int work = s.getOrDefault(DataComponents.REPAIR_COST, 0);
        //#else
        int work = s.getBaseRepairCost();
        //#endif
        out.add(new Enchanted(s, s.getHoverName().getString(), book, ids, levels, shown, work, s.getCount()));
    }

    @SuppressWarnings("unchecked")
    static boolean fits(Object stack, String id) {
        Object kind = KINDS.get(id);
        if (kind == null || !(stack instanceof ItemStack s)) return false;
        //#if MC >= 1.21
        return ((Holder<Enchantment>) kind).value().canEnchant(s);
        //#elif MC >= 1.20.5
        return ((Holder<Enchantment>) kind).value().canEnchant(s);
        //#else
        return ((Enchantment) kind).canEnchant(s);
        //#endif
    }

    private static boolean failed;

    /** Under every enchantment of the tooltip a grey line that says what it does. */
    private static void tips(ItemStack stack, List<Component> lines) {
        if (failed || !FabricPlatform.running() || lines.size() < 2 || Hammer.enchantTip("minecraft:mending", true, true) == null) return;
        try {
            List<One> all = of(stack);
            if (all.isEmpty()) return;
            boolean book = net.minecraft.core.registries.BuiltInRegistries.ITEM.getKey(stack.getItem()).getPath().equals("enchanted_book");
            boolean shift = FabricPlatform.shiftHeld();
            for (One o : all) {
                String tip = Hammer.enchantTip(o.id, book, shift);
                if (tip == null) continue;
                String full = o.full.getString();
                for (int i = 1; i < lines.size(); i++) {
                    if (!lines.get(i).getString().trim().equals(full)) continue;
                    lines.add(i + 1, Component.literal("  " + tip).withStyle(ChatFormatting.DARK_GRAY));
                    break;
                }
            }
        } catch (RuntimeException | LinkageError e) {
            failed = true; // the tooltip stays the game's own
            Log.warn("Opisy zaklęć wyłączone do końca gry", e);
        }
    }
}
