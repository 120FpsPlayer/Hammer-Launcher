package pl.hammershop.client.fabric.mixin;

//#if MC >= 1.17
import net.minecraft.client.renderer.entity.EntityRendererProvider;
//#endif
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;
import pl.hammershop.client.fabric.FabricPlatform;
//#if MC >= 1.21.9
import net.minecraft.client.renderer.entity.player.AvatarRenderer;
//#else
import net.minecraft.client.renderer.entity.player.PlayerRenderer;
//#endif

/** Dodatki (Hammer+): the player renderer gets one more layer – wings, halo and hat – next to the cape. */
//#if MC >= 1.21.9
@Mixin(AvatarRenderer.class)
//#else
@Mixin(PlayerRenderer.class)
//#endif
public abstract class PlayerLayersMixin {
    //#if MC >= 1.17
    @Inject(method = "<init>", at = @At("TAIL"))
    //#else
    @Inject(method = "<init>(Lnet/minecraft/client/renderer/entity/EntityRenderDispatcher;Z)V", at = @At("TAIL"))
    //#endif
    //#if MC >= 1.17
    private void hammer$cosmetics(EntityRendererProvider.Context context, boolean slim, CallbackInfo ci) {
    //#else
    private void hammer$cosmetics(net.minecraft.client.renderer.entity.EntityRenderDispatcher dispatcher, boolean slim, CallbackInfo ci) {
    //#endif
        FabricPlatform.addCosmeticsLayer(this, slim);
    }
}
