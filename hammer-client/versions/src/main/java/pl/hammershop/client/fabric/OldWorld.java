package pl.hammershop.client.fabric;

//#if MC < 1.19.4
import net.minecraft.core.BlockPos;
import net.minecraft.util.Mth;
import net.minecraft.world.level.biome.Biome;
import net.minecraft.world.phys.AABB;
import net.minecraft.world.phys.Vec3;

/**
 * World helpers that Minecraft gained in 1.19.4 (versions/renames.txt points here for BlockPos.containing).
 */
public final class OldWorld {
    private OldWorld() {
    }

    /** BlockPos.containing: the block a point lies in. */
    public static BlockPos containing(double x, double y, double z) {
        return new BlockPos(Mth.floor(x), Mth.floor(y), Mth.floor(z));
    }

    public static BlockPos containing(Vec3 point) {
        return containing(point.x, point.y, point.z);
    }

    /** Biome.getPrecipitationAt: what falls at a place – the biome's rain turns to snow where it is cold enough. */
    public static Biome.Precipitation precipitationAt(net.minecraft.world.level.Level level, BlockPos pos) {
        Biome biome = biome(level, pos);
        Biome.Precipitation kind = biome.getPrecipitation();
        if (kind == Biome.Precipitation.NONE) return kind;
        //#if MC >= 1.18
        return biome.coldEnoughToSnow(pos) ? Biome.Precipitation.SNOW : Biome.Precipitation.RAIN;
        //#elif MC >= 1.17
        return biome.isColdEnoughToSnow(pos) ? Biome.Precipitation.SNOW : Biome.Precipitation.RAIN;
        //#else
        return biome.getTemperature(pos) < 0.15f ? Biome.Precipitation.SNOW : Biome.Precipitation.RAIN;
        //#endif
    }

    /** Entity.getEyePosition() (before 1.17 only the one with a partial tick). */
    public static Vec3 eyes(net.minecraft.world.entity.Entity entity) {
        //#if MC >= 1.17
        return entity.getEyePosition();
        //#else
        return entity.getEyePosition(1f);
        //#endif
    }

    /** The biome at a place (a Holder of it since 1.18.2). */
    public static Biome biome(net.minecraft.world.level.Level level, BlockPos pos) {
        //#if MC >= 1.18.2
        return level.getBiome(pos).value();
        //#else
        return level.getBiome(pos);
        //#endif
    }

    /** AABB.distanceToSqr: the squared distance from a point to the nearest point of a box (0 inside it). */
    public static double distanceToSqr(AABB box, Vec3 point) {
        double dx = Math.max(Math.max(box.minX - point.x, point.x - box.maxX), 0);
        double dy = Math.max(Math.max(box.minY - point.y, point.y - box.maxY), 0);
        double dz = Math.max(Math.max(box.minZ - point.z, point.z - box.maxZ), 0);
        return dx * dx + dy * dy + dz * dz;
    }
}
//#endif
