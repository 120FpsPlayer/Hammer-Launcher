package pl.hammershop.client.fabric.mixin;

import net.minecraft.client.gui.components.Button;
import net.minecraft.client.gui.screens.DisconnectedScreen;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.network.chat.Component;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;
import pl.hammershop.client.Hammer;
import pl.hammershop.client.fabric.GameDress;

/** „Połącz ponownie” on „Utracono połączenie” – a real button of the game's screen, only while that screen is drawn by us. */
@Mixin(DisconnectedScreen.class)
public abstract class ReconnectMixin extends Screen {
    protected ReconnectMixin(Component title) {
        super(title);
    }

    @Inject(method = "init", at = @At("TAIL"))
    private void hammer$again(CallbackInfo ci) {
        if (!GameDress.canReconnect()) return;
        Component label = Component.literal(Hammer.t("dialog.reconnect"));
        //#if MC >= 1.19.3
        addRenderableWidget(Button.builder(label, b -> GameDress.reconnect()).bounds(0, 0, 100, 20).build());
        //#elif MC >= 1.17
        addRenderableWidget(new Button(0, 0, 100, 20, label, b -> GameDress.reconnect()));
        //#else
        addButton(new Button(0, 0, 100, 20, label, b -> GameDress.reconnect()));
        //#endif
    }
}
