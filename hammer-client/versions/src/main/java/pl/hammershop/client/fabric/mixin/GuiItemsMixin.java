package pl.hammershop.client.fabric.mixin;

//#if MC >= 1.21.6
import net.minecraft.client.gui.render.GuiRenderer;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Shadow;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;
import pl.hammershop.client.fabric.GameTextures;

/**
 * „Kuźnia stylów” – since 1.21.6 the game draws every item of the hotbar and the inventory once and keeps that picture: when
 * an item's own picture was painted over, the kept ones are thrown away (as the game does when the interface changes its size).
 */
@Mixin(GuiRenderer.class)
public abstract class GuiItemsMixin {
    @Shadow
    private void invalidateItemAtlas() {
    }

    @Inject(method = "getGuiScaleInvalidatingItemAtlasIfChanged", at = @At("HEAD"), require = 0)
    private void hammer$painted(CallbackInfoReturnable<Integer> cir) {
        if (GameTextures.repainted()) invalidateItemAtlas();
    }
}
//#endif
