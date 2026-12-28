package pl.hammershop.client.fabric.mixin;

//#if MC >= 1.21.2 && MC < 1.21.6
import net.minecraft.client.renderer.texture.AbstractTexture;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Shadow;
//#if MC >= 1.21.4
import net.minecraft.client.renderer.texture.ReloadableTexture;
import net.minecraft.util.TriState;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.ModifyVariable;
//#else
import net.minecraft.client.renderer.texture.SimpleTexture;
import net.minecraft.resources.ResourceLocation;
import org.spongepowered.asm.mixin.Final;
//#endif

/**
 * These versions draw every picture of a flat screen with hard pixels, whatever its .mcmeta asks for: our letters, icons and
 * light spots were jagged there. Ours keep what their file says; nobody else's picture is touched.
 */
//#if MC >= 1.21.4
@Mixin(AbstractTexture.class)
public abstract class SmoothTextureMixin {
    @Shadow
    protected boolean defaultBlur;

    @ModifyVariable(method = "setFilter(Lnet/minecraft/util/TriState;Z)V", at = @At("HEAD"), argsOnly = true, require = 0)
    private TriState hammer$smooth(TriState blur) {
        if (blur != TriState.FALSE || !defaultBlur || !((Object) this instanceof ReloadableTexture own)) return blur;
        return own.resourceId().getNamespace().equals("hammerclient") ? TriState.DEFAULT : blur;
    }
}
//#else
@Mixin(SimpleTexture.class)
public abstract class SmoothTextureMixin extends AbstractTexture {
    @Shadow
    @Final
    protected ResourceLocation location;

    // (1.21.2 and 1.21.3: a picture from a file does not have this method itself, so it gets one)
    @Override
    public void setFilter(boolean blur, boolean mipmap) {
        super.setFilter(blur || (defaultBlur && location.getNamespace().equals("hammerclient")), mipmap);
    }
}
//#endif
//#endif
