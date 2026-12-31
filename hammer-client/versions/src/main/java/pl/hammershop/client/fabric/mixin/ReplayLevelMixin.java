package pl.hammershop.client.fabric.mixin;

import net.minecraft.client.multiplayer.ClientLevel;
import net.minecraft.world.entity.Entity;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Shadow;
import org.spongepowered.asm.mixin.Unique;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;
import pl.hammershop.client.fabric.ReplayFigures;

/** „Powtórki”: whoever draws the world gets the figures of the replay instead of the entities – the world itself keeps its own. */
@Mixin(ClientLevel.class)
public abstract class ReplayLevelMixin implements ReplayFigures.LevelEntities {
    @Unique
    private boolean hammer$asIs;

    @Shadow
    public abstract Iterable<Entity> entitiesForRendering();

    @Inject(method = "entitiesForRendering", at = @At("RETURN"), cancellable = true)
    private void hammer$replay(CallbackInfoReturnable<Iterable<Entity>> cir) {
        if (!hammer$asIs && ReplayFigures.on()) cir.setReturnValue(ReplayFigures.drawn(cir.getReturnValue()));
    }

    @Override
    public Iterable<Entity> hammer$real() {
        hammer$asIs = true;
        try {
            return entitiesForRendering();
        } finally {
            hammer$asIs = false;
        }
    }
}
