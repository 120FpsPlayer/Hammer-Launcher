package pl.hammershop.client.fabric.mixin;

import net.minecraft.client.gui.screens.DeathScreen;
import net.minecraft.network.chat.Component;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.gen.Accessor;

/** How the player died and their score. */
@Mixin(DeathScreen.class)
public interface DeathAccessor {
    @Accessor("causeOfDeath")
    Component getHammerCause();

    @Accessor("deathScore")
    Component getHammerScore();
}
