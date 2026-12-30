package pl.hammershop.client.fabric.mixin;

//#if MC >= 1.21.11

import net.minecraft.client.GraphicsPreset;
import net.minecraft.client.Minecraft;
import net.minecraft.client.OptionInstance;
import net.minecraft.client.Options;
import net.minecraft.client.gui.screens.options.OptionsSubScreen;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.ModifyVariable;
import pl.hammershop.client.Hammer;
import pl.hammershop.client.core.PresetGuard;

/**
 * What a graphics preset of the game may change ({@link PresetGuard}) – on every screen that offers the presets: ours, the
 * game's, another mod's, and when the game puts the preset on by itself at its start. Never required.
 */
@Mixin(GraphicsPreset.class)
public abstract class GraphicsPresetMixin {
    @ModifyVariable(method = "set", at = @At("HEAD"), argsOnly = true, ordinal = 0, require = 0)
    private static Object hammer$guard(Object next, OptionsSubScreen screen, OptionInstance<?> option) {
        Minecraft mc = Minecraft.getInstance();
        Options o = mc == null ? null : mc.options;
        if (o == null) return next;
        String id = option == o.renderDistance() ? PresetGuard.VIEW : option == o.simulationDistance() ? PresetGuard.SIMULATION
                : option == o.improvedTransparency() ? PresetGuard.TRANSPARENCY
                : option == o.mipmapLevels() || option == o.textureFiltering() || option == o.maxAnisotropyBit() ? PresetGuard.TEXTURES : null;
        return id == null ? next : PresetGuard.GAME.keep(id, Hammer.cardInside(), option.get(), next);
    }
}
//#endif
