package pl.hammershop.client.fabric.mixin;

import net.minecraft.core.BlockPos;
import net.minecraft.world.level.biome.Biome;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;
import pl.hammershop.client.fabric.FabricPlatform;

/** Pogoda: snow everywhere in the snow mode, rain also over dry biomes – only for what this screen draws. */
@Mixin(Biome.class)
public abstract class PrecipitationMixin {
    //#if MC >= 1.21.2
    @Inject(method = "getPrecipitationAt", at = @At("RETURN"), cancellable = true)
    private void hammer$precipitation(BlockPos pos, int seaLevel, CallbackInfoReturnable<Biome.Precipitation> cir) {
        hammer$own(cir);
    }
    //#elif MC >= 1.19.4
    @Inject(method = "getPrecipitationAt", at = @At("RETURN"), cancellable = true)
    private void hammer$precipitation(BlockPos pos, CallbackInfoReturnable<Biome.Precipitation> cir) {
        hammer$own(cir);
    }
    //#else
    // Before 1.19.4 the biome told whether anything falls, and the temperature at the place whether it is rain or snow.
    @Inject(method = "getPrecipitation", at = @At("RETURN"), cancellable = true)
    private void hammer$precipitation(CallbackInfoReturnable<Biome.Precipitation> cir) {
        hammer$own(cir);
    }

    //#if MC >= 1.18
    @Inject(method = "warmEnoughToRain", at = @At("RETURN"), cancellable = true)
    private void hammer$warm(BlockPos pos, CallbackInfoReturnable<Boolean> cir) {
        if (FabricPlatform.fakePrecipitation() == 2) cir.setReturnValue(false);
    }
    //#else
    // Before 1.18 the weather renderer compared the temperature itself (rain from 0.15 up).
    @Inject(method = "getTemperature", at = @At("RETURN"), cancellable = true)
    private void hammer$cold(BlockPos pos, CallbackInfoReturnable<Float> cir) {
        if (FabricPlatform.fakePrecipitation() == 2) cir.setReturnValue(0f);
    }
    //#endif
    //#endif

    private static void hammer$own(CallbackInfoReturnable<Biome.Precipitation> cir) {
        int own = FabricPlatform.fakePrecipitation();
        if (own == 2) cir.setReturnValue(Biome.Precipitation.SNOW);
        else if (own == 1 && cir.getReturnValue() == Biome.Precipitation.NONE) cir.setReturnValue(Biome.Precipitation.RAIN);
    }
}
