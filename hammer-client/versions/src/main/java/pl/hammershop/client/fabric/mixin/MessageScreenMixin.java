package pl.hammershop.client.fabric.mixin;

//#if MC >= 1.20.5

import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.screens.GenericMessageScreen;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.network.chat.Component;
import org.spongepowered.asm.mixin.Mixin;
import pl.hammershop.client.fabric.LoadingPainter;

/** „Saving world” and the like: since 1.20.5 this screen has no drawing of its own to hook – it gets one that ends with ours. */
@Mixin(GenericMessageScreen.class)
public abstract class MessageScreenMixin extends Screen {
    protected MessageScreenMixin(Component title) {
        super(title);
    }

    //#if MC >= 26.4
    @Override
    public void extractRenderState(GuiGraphicsExtractor graphics) {
        super.extractRenderState(graphics);
        LoadingPainter.paint(graphics, this);
    }
    //#elif MC >= 26.1
    @Override
    public void extractRenderState(GuiGraphicsExtractor graphics, int mouseX, int mouseY, float partialTick) {
        super.extractRenderState(graphics, mouseX, mouseY, partialTick);
        LoadingPainter.paint(graphics, this);
    }
    //#else
    @Override
    public void render(GuiGraphicsExtractor graphics, int mouseX, int mouseY, float partialTick) {
        super.render(graphics, mouseX, mouseY, partialTick);
        LoadingPainter.paint(graphics, this);
    }
    //#endif
}
//#endif
