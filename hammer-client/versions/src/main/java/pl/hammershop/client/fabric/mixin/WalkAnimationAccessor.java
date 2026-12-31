package pl.hammershop.client.fabric.mixin;

//#if MC >= 1.19.4
import net.minecraft.world.entity.WalkAnimationState;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.gen.Accessor;

/** The steps of a walking creature, to be read and put back („Powtórki”). */
@Mixin(WalkAnimationState.class)
public interface WalkAnimationAccessor {
    @Accessor("position")
    float getHammerPosition();

    @Accessor("position")
    void setHammerPosition(float v);

    @Accessor("speed")
    float getHammerSpeed();

    @Accessor("speed")
    void setHammerSpeed(float v);

    @Accessor("speedOld")
    void setHammerSpeedOld(float v);
}
//#endif
