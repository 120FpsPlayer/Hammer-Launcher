package pl.hammershop.client.fabric.mixin;

import net.minecraft.client.player.AbstractClientPlayer;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;
import pl.hammershop.client.fabric.FabricPlatform;
//#if MC >= 1.21.9
import net.minecraft.world.entity.player.PlayerSkin;
//#elif MC >= 1.20.2
import net.minecraft.client.resources.PlayerSkin;
//#endif

/** Hammer capes: a player with one is drawn with it instead of their own cape. */
@Mixin(AbstractClientPlayer.class)
public abstract class CapeMixin {
    //#if MC >= 1.20.2
    @Inject(method = "getSkin", at = @At("RETURN"), cancellable = true)
    private void hammer$cape(CallbackInfoReturnable<PlayerSkin> cir) {
        PlayerSkin skin = FabricPlatform.cape((AbstractClientPlayer) (Object) this, cir.getReturnValue());
        if (skin != null) cir.setReturnValue(skin);
    }
    //#else
    // Before 1.20.2 the cape was a texture of its own (the elytra takes it too when there is no elytra texture).
    @Inject(method = "getCloakTextureLocation", at = @At("RETURN"), cancellable = true)
    private void hammer$cape(CallbackInfoReturnable<net.minecraft.resources.Identifier> cir) {
        net.minecraft.resources.Identifier cape = FabricPlatform.capeTexture((AbstractClientPlayer) (Object) this);
        if (cape != null) cir.setReturnValue(cape);
    }

    // … and the elytra two questions: is there a picture of the player's own, and which. A look of the elytra answers both.
    @Inject(method = "isElytraLoaded", at = @At("RETURN"), cancellable = true)
    private void hammer$ownElytra(CallbackInfoReturnable<Boolean> cir) {
        if (!cir.getReturnValueZ() && FabricPlatform.elytraTexture((AbstractClientPlayer) (Object) this) != null) cir.setReturnValue(true);
    }

    @Inject(method = "getElytraTextureLocation", at = @At("RETURN"), cancellable = true)
    private void hammer$elytra(CallbackInfoReturnable<net.minecraft.resources.Identifier> cir) {
        net.minecraft.resources.Identifier elytra = FabricPlatform.elytraTexture((AbstractClientPlayer) (Object) this);
        if (elytra != null) cir.setReturnValue(elytra);
    }
    //#endif
}
