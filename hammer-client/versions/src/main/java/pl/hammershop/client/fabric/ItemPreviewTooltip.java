package pl.hammershop.client.fabric;

import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.Font;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.screens.inventory.tooltip.ClientTooltipComponent;
import net.minecraft.core.NonNullList;
//#if MC >= 1.20.5
import net.minecraft.core.component.DataComponents;
import net.minecraft.world.item.component.ItemContainerContents;
//#else
import net.minecraft.nbt.CompoundTag;
import net.minecraft.world.ContainerHelper;
//#endif
import net.minecraft.world.inventory.tooltip.TooltipComponent;
import net.minecraft.world.item.BlockItem;
import net.minecraft.world.item.DyeColor;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.MapItem;
import net.minecraft.world.level.block.ShulkerBoxBlock;
import net.minecraft.world.level.saveddata.maps.MapId;
import net.minecraft.world.level.saveddata.maps.MapItemSavedData;
import pl.hammershop.client.Hammer;
import pl.hammershop.client.module.feature.ItemPreview;
//#if MC >= 1.21.2
import net.minecraft.resources.Identifier;
//#endif
//#if MC >= 26.4
import net.minecraft.client.gui.GuiPipeline;
//#elif MC >= 1.21.6
import net.minecraft.client.renderer.RenderPipelines;
//#elif MC >= 1.21.2
import net.minecraft.client.renderer.RenderType;
//#else
import com.mojang.blaze3d.vertex.PoseStack;
//#endif

/**
 * The picture in an item's tooltip (module "Podgląd przedmiotów"): the slots of a shulker box with its items, or the
 * picture of a filled map. It is both the tooltip's data and the part of the tooltip that draws it.
 */
public final class ItemPreviewTooltip implements TooltipComponent, ClientTooltipComponent {
    private static final int SLOT = 18;
    private static final int COLUMNS = 9;
    /** The size of a map texture. */
    private static final int MAP = 128;
    /** Enough slots for the biggest container an item can hold (a double chest). */
    private static final int MAX_SLOTS = 54;

    /** The box's slots, or null for a map. */
    private final NonNullList<ItemStack> items;
    private final int rows;
    private final int color;
    private final MapId map;
    private final MapItemSavedData data;
    private final int mapSize;

    private ItemPreviewTooltip(NonNullList<ItemStack> items, int rows, int color, MapId map, MapItemSavedData data, int mapSize) {
        this.items = items;
        this.rows = rows;
        this.color = color;
        this.map = map;
        this.data = data;
        this.mapSize = mapSize;
    }

    /** The preview for this item, or null when it has none (not a box with items or a map we know, or turned off). */
    public static ItemPreviewTooltip of(ItemStack stack) {
        if (stack == null || stack.isEmpty()) return null;
        if (stack.getItem() instanceof BlockItem block && block.getBlock() instanceof ShulkerBoxBlock box) {
            return Hammer.shulkerPreview() ? shulker(stack, box) : null;
        }
        if (stack.getItem() instanceof MapItem && Hammer.mapPreview()) return map(stack);
        return null;
    }

    /** The game's text list of the box's items is left out: the slots show them. */
    public static boolean replacesText(ItemStack stack) {
        ItemPreviewTooltip t = of(stack);
        return t != null && t.items != null;
    }

    private static ItemPreviewTooltip shulker(ItemStack stack, ShulkerBoxBlock box) {
        NonNullList<ItemStack> items = NonNullList.withSize(MAX_SLOTS, ItemStack.EMPTY);
        //#if MC >= 1.20.5
        ItemContainerContents contents = stack.get(DataComponents.CONTAINER);
        if (contents == null) return null;
        contents.copyInto(items);
        //#else
        //#if MC >= 1.18
        CompoundTag tag = BlockItem.getBlockEntityData(stack);
        //#else
        CompoundTag tag = stack.getTagElement("BlockEntityTag");
        //#endif
        if (tag == null || !tag.contains("Items", 9)) return null;
        ContainerHelper.loadAllItems(tag, items);
        //#endif
        int last = -1;
        for (int i = 0; i < items.size(); i++) if (!items.get(i).isEmpty()) last = i;
        if (last < 0) return null;
        DyeColor dye = box.getColor();
        return new ItemPreviewTooltip(items, ItemPreview.rows(last), Hammer.shulkerColor(dye == null ? -1 : dye.getId()), null, null, 0);
    }

    private static ItemPreviewTooltip map(ItemStack stack) {
        Minecraft mc = Minecraft.getInstance();
        //#if MC >= 1.20.5
        MapId id = stack.get(DataComponents.MAP_ID);
        //#else
        MapId id = MapItem.getMapId(stack);
        //#endif
        if (id == null || mc.level == null) return null;
        MapItemSavedData data = MapItem.getSavedData(id, mc.level);
        if (data == null) return null; // the server has not sent the picture yet
        // smaller on a small screen, so the tooltip still fits
        int size = Math.max(64, Math.min(MAP, mc.getWindow().getGuiScaledHeight() / 2));
        return new ItemPreviewTooltip(null, 0, 0, id, data, size);
    }

    private int height() {
        return (items != null ? rows * SLOT : mapSize) + 4;
    }

    //#if MC >= 1.21.2
    @Override
    public int getHeight(Font font) {
        return height();
    }
    //#else
    @Override
    public int getHeight() {
        return height();
    }
    //#endif

    @Override
    public int getWidth(Font font) {
        return items != null ? COLUMNS * SLOT : mapSize;
    }

    //#if MC >= 26.1
    @Override
    public void extractImage(Font font, int x, int y, int w, int h, GuiGraphicsExtractor g) {
        draw(font, x, y + 1, g);
    }
    //#elif MC >= 1.21.2
    @Override
    public void renderImage(Font font, int x, int y, int w, int h, GuiGraphicsExtractor g) {
        draw(font, x, y + 1, g);
    }
    //#elif MC >= 1.20
    @Override
    public void renderImage(Font font, int x, int y, GuiGraphicsExtractor g) {
        draw(font, x, y + 1, g);
    }
    //#else
    private final OldGui old = new OldGui();

    //#if MC >= 1.19.4
    @Override
    public void renderImage(Font font, int x, int y, PoseStack pose, net.minecraft.client.renderer.entity.ItemRenderer itemRenderer) {
        draw(font, x, y + 1, old.aim(pose));
    }
    //#elif MC >= 1.18
    @Override
    public void renderImage(Font font, int x, int y, PoseStack pose, net.minecraft.client.renderer.entity.ItemRenderer itemRenderer, int z) {
        draw(font, x, y + 1, old.aim(pose));
    }
    //#else
    @Override
    public void renderImage(Font font, int x, int y, PoseStack pose, net.minecraft.client.renderer.entity.ItemRenderer itemRenderer, int z, net.minecraft.client.renderer.texture.TextureManager textures) {
        draw(font, x, y + 1, old.aim(pose));
    }
    //#endif
    //#endif

    //#if MC >= 1.20
    private void draw(Font font, int x, int y, GuiGraphicsExtractor g) {
    //#else
    private void draw(Font font, int x, int y, OldGui g) {
    //#endif
        if (items != null) slots(font, x, y, g);
        else picture(x, y, g);
    }

    //#if MC >= 1.20
    private void slots(Font font, int x, int y, GuiGraphicsExtractor g) {
    //#else
    private void slots(Font font, int x, int y, OldGui g) {
    //#endif
        g.fill(x, y, x + COLUMNS * SLOT, y + rows * SLOT, 0x55000000 | color);
        for (int i = 0; i < rows * COLUMNS; i++) {
            int sx = x + i % COLUMNS * SLOT;
            int sy = y + i / COLUMNS * SLOT;
            g.fill(sx + 1, sy + 1, sx + SLOT - 1, sy + SLOT - 1, 0x66000000);
            ItemStack s = items.get(i);
            if (s.isEmpty()) continue;
            //#if MC >= 26.1
            g.item(s, sx + 1, sy + 1);
            g.itemDecorations(font, s, sx + 1, sy + 1);
            //#else
            g.renderItem(s, sx + 1, sy + 1);
            g.renderItemDecorations(font, s, sx + 1, sy + 1);
            //#endif
        }
    }

    //#if MC >= 1.20
    private void picture(int x, int y, GuiGraphicsExtractor g) {
    //#else
    private void picture(int x, int y, OldGui g) {
    //#endif
        Minecraft mc = Minecraft.getInstance();
        int s = mapSize;
        //#if MC >= 1.21.2
        Identifier texture = mc.getMapTextureManager().prepareMapTexture(map, data);
        //#if MC >= 26.4
        g.blit(GuiPipeline.TEXTURED, texture, x, y, 0, 0, s, s, MAP, MAP, MAP, MAP, -1);
        //#elif MC >= 1.21.6
        g.blit(RenderPipelines.GUI_TEXTURED, texture, x, y, 0, 0, s, s, MAP, MAP, MAP, MAP, -1);
        //#else
        g.blit(RenderType::guiTextured, texture, x, y, 0, 0, s, s, MAP, MAP, MAP, MAP, -1);
        //#endif
        //#else
        // as the cartography table draws it
        PoseStack pose = g.pose();
        pose.pushPose();
        pose.translate(x, y, 1f);
        pose.scale(s / (float) MAP, s / (float) MAP, 1f);
        mc.gameRenderer.getMapRenderer().render(pose, g.bufferSource(), map, data, true, 0xF000F0);
        g.flush();
        pose.popPose();
        //#endif
    }
}
