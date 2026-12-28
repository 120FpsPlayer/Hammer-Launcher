package pl.hammershop.client.fabric.mixin;

//#if MC >= 1.19.4 && MC < 1.20.5

import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.gui.screens.worldselection.CreateWorldScreen;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;
import pl.hammershop.client.fabric.GameDress;

/** „Stwórz nowy świat” had a (lighter) dirt of its own in these versions: our scene there too (BackdropDressMixin). */
@Mixin(CreateWorldScreen.class)
public abstract class NewWorldDressMixin {
    @Inject(method = "renderDirtBackground", at = @At("HEAD"), cancellable = true)
    private void hammer$scene(GuiGraphicsExtractor graphics, CallbackInfo ci) {
        if (GameDress.backdrop(graphics, (Screen) (Object) this)) ci.cancel();
    }
}
//#endif
