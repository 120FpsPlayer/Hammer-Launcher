package pl.hammershop.client.fabric.mixin;

import net.minecraft.client.gui.components.AbstractSliderButton;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.gen.Accessor;

/** Where a slider of the game stands (0 … 1). */
@Mixin(AbstractSliderButton.class)
public interface SliderAccessor {
    @Accessor("value")
    double getHammerValue();
}
