package pl.hammershop.client.fabric.mixin;

import net.minecraft.client.Minecraft;
import net.minecraft.world.entity.player.Player;
import net.minecraft.world.item.ItemStack;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Shadow;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;
import pl.hammershop.client.fabric.FabricPlatform;

/**
 * 1.7 animations (the module's switches): the hand does not dip after a hit (the attack cooldown) and a new item is
 * in the hand at once. Done after the game's own tick of the first-person hands, by setting what it just worked out.
 */
//#if MC >= 26.3
@Mixin(net.minecraft.client.player.FirstPersonHandsAndItems.class)
//#else
@Mixin(net.minecraft.client.renderer.ItemInHandRenderer.class)
//#endif
public abstract class OldHandsMixin {
    @Shadow
    private ItemStack mainHandItem;
    @Shadow
    private ItemStack offHandItem;
    @Shadow
    private float mainHandHeight;
    @Shadow
    private float oMainHandHeight;
    @Shadow
    private float offHandHeight;
    @Shadow
    private float oOffHandHeight;

    //#if MC >= 26.3
    @Inject(method = "tick", at = @At("TAIL"))
    private void hammer$old(net.minecraft.client.player.LocalPlayer player, CallbackInfo ci) {
    //#else
    @Inject(method = "tick", at = @At("TAIL"))
    private void hammer$old(CallbackInfo ci) {
        Player player = Minecraft.getInstance().player;
    //#endif
        int mode = FabricPlatform.oldHands();
        if (mode == 0 || player == null) return;
        ItemStack main = player.getMainHandItem();
        ItemStack off = player.getOffhandItem();
        if ((mode & FabricPlatform.OLD_SWITCH) != 0) {
            mainHandItem = main;
            offHandItem = off;
        }
        if ((mode & FabricPlatform.OLD_NO_DIP) != 0) {
            if (ItemStack.matches(mainHandItem, main)) mainHandHeight = oMainHandHeight = 1f;
            if (ItemStack.matches(offHandItem, off)) offHandHeight = oOffHandHeight = 1f;
        }
    }
}
