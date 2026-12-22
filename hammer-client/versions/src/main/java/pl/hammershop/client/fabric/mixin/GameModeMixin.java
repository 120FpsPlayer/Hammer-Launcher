package pl.hammershop.client.fabric.mixin;

import net.minecraft.client.multiplayer.MultiPlayerGameMode;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.entity.player.Player;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;
import pl.hammershop.client.Hammer;

/** Notes every hit of the player (combo counter, reach display, kill counter, hit and kill effects). */
@Mixin(MultiPlayerGameMode.class)
public abstract class GameModeMixin {
    @Inject(method = "attack", at = @At("HEAD"))
    private void hammer$attack(Player player, Entity target, CallbackInfo ci) {
        if (player == null || target == null) return;
        //#if MC >= 1.19.4
        Hammer.attacked(Math.sqrt(target.getBoundingBox().distanceToSqr(player.getEyePosition())), target.getId());
        //#else
        Hammer.attacked(Math.sqrt(pl.hammershop.client.fabric.OldWorld.distanceToSqr(target.getBoundingBox(), pl.hammershop.client.fabric.OldWorld.eyes(player))), target.getId());
        //#endif
        // „Efekty trafienia” / „Efekty zabójstwa”: where the hit lands, on the player's own screen
        pl.hammershop.client.fabric.FabricPlatform.fxHit(player, target);
    }
}
