package pl.hammershop.client.fabric.mixin;

import net.minecraft.client.renderer.culling.Frustum;
import net.minecraft.client.renderer.entity.EntityRenderDispatcher;
import net.minecraft.world.entity.Entity;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;
import pl.hammershop.client.Hammer;
import pl.hammershop.client.fabric.PerfKinds;

/**
 * „Limit bytów”: the game's own question „is this entity drawn?” answers no for far items, XP orbs, stands, frames
 * and mobs. Asked before any culling mod's own checks; never required, so another mod that rewrites the method only
 * switches the limit off.
 */
@Mixin(EntityRenderDispatcher.class)
public abstract class EntityLimitMixin {
    @Inject(method = "shouldRender", at = @At("HEAD"), cancellable = true, require = 0)
    //#if MC >= 26.3
    private void hammer$limit(Entity entity, Frustum frustum, double x, double y, double z, float partial, CallbackInfoReturnable<Boolean> cir) {
    //#else
    private void hammer$limit(Entity entity, Frustum frustum, double x, double y, double z, CallbackInfoReturnable<Boolean> cir) {
    //#endif
        if (!Hammer.limitsEntities()) return;
        int kind = PerfKinds.of(entity);
        if (kind < 0) return;
        double dx = entity.getX() - x;
        double dy = entity.getY() - y;
        double dz = entity.getZ() - z;
        if (Hammer.hideEntity(kind, dx * dx + dy * dy + dz * dz, entity.getId())) cir.setReturnValue(false);
    }
}
