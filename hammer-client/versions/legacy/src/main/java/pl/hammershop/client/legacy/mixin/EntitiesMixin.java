package pl.hammershop.client.legacy.mixin;

import net.minecraft.client.render.CameraView;
import net.minecraft.client.render.WorldRenderer;
import net.minecraft.entity.Entity;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;
import pl.hammershop.client.legacy.LegacyTnt;

/** Right after the game has drawn its entities: „Licznik TNT”. */
@Mixin(WorldRenderer.class)
public abstract class EntitiesMixin {
    @Inject(method = "renderEntities", at = @At("TAIL"), require = 0)
    private void hammer$overEntities(Entity entity, CameraView view, float tickDelta, CallbackInfo ci) {
        LegacyTnt.draw(tickDelta);
    }
}
