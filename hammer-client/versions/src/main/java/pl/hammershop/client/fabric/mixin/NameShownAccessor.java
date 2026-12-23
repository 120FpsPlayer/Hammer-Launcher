package pl.hammershop.client.fabric.mixin;

import net.minecraft.client.renderer.entity.LivingEntityRenderer;
import net.minecraft.world.entity.LivingEntity;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.gen.Invoker;

/** The game's own answer whether it shows a name tag now – the titles over the nickname are drawn by it and nowhere else. */
@Mixin(LivingEntityRenderer.class)
public interface NameShownAccessor {
    //#if MC >= 1.21.3
    @Invoker("shouldShowName")
    boolean hammer$showsName(LivingEntity entity, double distSq);
    //#else
    @Invoker("shouldShowName")
    boolean hammer$showsName(LivingEntity entity);
    //#endif
}
