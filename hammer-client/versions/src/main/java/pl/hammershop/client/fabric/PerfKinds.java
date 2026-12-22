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

    /** „Mój nick pod F5” may show now: third person, no screen open (the inventory draws the player too), the HUD not hidden. */
    public static boolean thirdPersonPlain() {
        Minecraft mc = Minecraft.getInstance();
        return FabricPlatform.screen() == null && !pl.hammershop.client.Hammer.platform().hudHidden() && !mc.options.getCameraType().isFirstPerson();
    }

    public static int of(BlockEntity be) {
        if (be instanceof ChestBlockEntity || be instanceof EnderChestBlockEntity || be instanceof ShulkerBoxBlockEntity) return Perf.CHEST;
        if (be instanceof SignBlockEntity) return Perf.SIGN;
        if (be instanceof BeaconBlockEntity || be instanceof TheEndPortalBlockEntity || be instanceof StructureBlockEntity || be instanceof PistonMovingBlockEntity) return Perf.NONE;
        return Perf.OTHER;
    }
}
