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
    public static Biome.Precipitation precipitationAt(Biome biome, BlockPos pos) {
        Biome.Precipitation kind = biome.getPrecipitation();
        if (kind == Biome.Precipitation.NONE) return kind;
        return biome.coldEnoughToSnow(pos) ? Biome.Precipitation.SNOW : Biome.Precipitation.RAIN;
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
