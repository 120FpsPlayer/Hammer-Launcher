package pl.hammershop.client.fabric;

import net.minecraft.client.Minecraft;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.entity.ExperienceOrb;
import net.minecraft.world.entity.Mob;
import net.minecraft.world.entity.boss.enderdragon.EnderDragon;
import net.minecraft.world.entity.boss.wither.WitherBoss;
import net.minecraft.world.entity.decoration.ArmorStand;
import net.minecraft.world.entity.decoration.HangingEntity;
import net.minecraft.world.entity.item.ItemEntity;
import net.minecraft.world.entity.player.Player;
import net.minecraft.world.level.block.entity.BeaconBlockEntity;
import net.minecraft.world.level.block.entity.BlockEntity;
import net.minecraft.world.level.block.entity.ChestBlockEntity;
import net.minecraft.world.level.block.entity.EnderChestBlockEntity;
import net.minecraft.world.level.block.entity.ShulkerBoxBlockEntity;
import net.minecraft.world.level.block.entity.SignBlockEntity;
import net.minecraft.world.level.block.entity.StructureBlockEntity;
import net.minecraft.world.level.block.entity.TheEndPortalBlockEntity;
import net.minecraft.world.level.block.piston.PistonMovingBlockEntity;
import pl.hammershop.client.module.feature.Perf;

/** Which kind of thing the „Wydajność” limits see in an entity or a block entity; {@link Perf#NONE} is never hidden. */
public final class PerfKinds {
    private PerfKinds() {
    }

    public static int of(Entity e) {
        // what the game itself lights up through walls, what the player rides and what carries a text stays
        //#if MC >= 1.17
        if (e.isCurrentlyGlowing()) return Perf.NONE;
        //#else
        if (e.isGlowing()) return Perf.NONE;
        //#endif
        if (e instanceof ItemEntity) return Perf.ITEM;
        if (e instanceof ExperienceOrb) return Perf.XP;
        if (e instanceof ArmorStand) return e.isCustomNameVisible() ? Perf.NONE : Perf.STAND; // a hologram is a stand with a name
        if (e instanceof HangingEntity) return Perf.FRAME;
        if (e instanceof Player || e instanceof EnderDragon || e instanceof WitherBoss) return Perf.NONE;
        if (e instanceof Mob) {
            Player me = Minecraft.getInstance().player;
            return me != null && e.hasPassenger(me) ? Perf.NONE : Perf.MOB;
        }
        return Perf.NONE;
    }

    /**
     * The own name tag may show now: third person, no screen that draws the player too (the inventory; the chat does not), the
     * HUD not hidden – but for the flight of an entrance, which hides the HUD to show the player.
     */
    public static boolean thirdPersonPlain() {
        Minecraft mc = Minecraft.getInstance();
        net.minecraft.client.gui.screens.Screen screen = FabricPlatform.screen();
        return (screen == null || screen instanceof net.minecraft.client.gui.screens.ChatScreen) && !hudHidden() && !mc.options.getCameraType().isFirstPerson();
    }

    /** The HUD is hidden by the player (F1) or by photo mode, not by the flight of an entrance. */
    static boolean hudHidden() {
        return pl.hammershop.client.Hammer.platform().hudHidden() && !pl.hammershop.client.core.Arrival.outside();
    }

    public static int of(BlockEntity be) {
        if (be instanceof ChestBlockEntity || be instanceof EnderChestBlockEntity || be instanceof ShulkerBoxBlockEntity) return Perf.CHEST;
        if (be instanceof SignBlockEntity) return Perf.SIGN;
        if (be instanceof BeaconBlockEntity || be instanceof TheEndPortalBlockEntity || be instanceof StructureBlockEntity || be instanceof PistonMovingBlockEntity) return Perf.NONE;
        return Perf.OTHER;
    }
}
