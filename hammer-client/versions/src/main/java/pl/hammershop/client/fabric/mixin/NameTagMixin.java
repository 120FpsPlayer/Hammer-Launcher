package pl.hammershop.client.fabric.mixin;

import net.minecraft.client.Minecraft;
import net.minecraft.client.renderer.entity.LivingEntityRenderer;
import net.minecraft.world.entity.LivingEntity;
import net.minecraft.world.entity.player.Player;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;
import pl.hammershop.client.Hammer;

/**
 * Name tags: „Nazwy graczy z daleka” answers no for a far player (or mob), „Mój nick pod F5” answers yes for the
 * player's own tag in third person with no screen open. Everything else is the game's own answer – who is hidden
 * (sneaking behind a wall, invisible, a team's rule) stays hidden. Never required.
 */
@Mixin(LivingEntityRenderer.class)
public abstract class NameTagMixin {
    //#if MC >= 1.21.3
    @Inject(method = "shouldShowName(Lnet/minecraft/world/entity/LivingEntity;D)Z", at = @At("HEAD"), cancellable = true, require = 0)
    private void hammer$names(LivingEntity entity, double distSq, CallbackInfoReturnable<Boolean> cir) {
        Minecraft mc = Minecraft.getInstance();
    //#else
    @Inject(method = "shouldShowName(Lnet/minecraft/world/entity/LivingEntity;)Z", at = @At("HEAD"), cancellable = true, require = 0)
    private void hammer$names(LivingEntity entity, CallbackInfoReturnable<Boolean> cir) {
        Minecraft mc = Minecraft.getInstance();
        double distSq = mc.gameRenderer.getMainCamera().getPosition().distanceToSqr(entity.getX(), entity.getY(), entity.getZ());
    //#endif
        if (entity == mc.player) {
            if (Hammer.ownNameTag() && pl.hammershop.client.fabric.PerfKinds.thirdPersonPlain()) cir.setReturnValue(true);
            return;
        }
        if (Hammer.hideName(entity instanceof Player, distSq)) cir.setReturnValue(false);
    }
}
