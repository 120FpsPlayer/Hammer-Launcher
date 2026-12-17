package pl.hammershop.client.fabric;

import com.mojang.blaze3d.vertex.PoseStack;
import com.mojang.blaze3d.vertex.VertexConsumer;
import net.minecraft.client.Camera;
import net.minecraft.client.Minecraft;
import net.minecraft.client.multiplayer.ClientLevel;
import net.minecraft.core.BlockPos;
import net.minecraft.core.Direction;
import net.minecraft.world.level.Level;
import net.minecraft.world.level.biome.Biome;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraft.world.level.levelgen.Heightmap;
import net.minecraft.world.phys.Vec3;
import pl.hammershop.client.Hammer;
import pl.hammershop.client.core.Log;
import pl.hammershop.client.core.Wet;
import pl.hammershop.client.module.feature.World;
//#if MC >= 1.21.11
import net.minecraft.client.renderer.rendertype.RenderTypes;
//#else
import net.minecraft.client.renderer.RenderType;
//#endif
//#if MC >= 1.21.9
import net.minecraft.client.renderer.SubmitNodeCollector;
//#else
import net.minecraft.client.renderer.MultiBufferSource;
//#endif

/**
 * „Mokry świat” ({@link World.WetWorld}, {@link Wet}) in the world: the ground round the camera that the rain falls on
 * is found once a second (or after a step to another block), and every frame its wet quads – the darker ground with
 * the sky's sheen, the puddles, the rings – are drawn a hair above it, coloured quads that test the depth and never
 * write it (like the sky and the footprints). The rain is the game's own or „Własna pogoda”'s (both are the level's
 * rain level). Only in the Overworld, in the air; never takes the game down – off for the session on a fault.
 */
final class WetRenderer {
    private static final Wet.Frame FRAME = new Wet.Frame();
    private static final Wet.Ground GROUND = new Wet.Ground();
    private static final BlockPos.MutableBlockPos POS = new BlockPos.MutableBlockPos();
    private static final long START = System.nanoTime();
    private static float wet;
    private static long last = START;
    private static int scannedX = Integer.MIN_VALUE, scannedZ, scannedR = -1;
    private static long scannedAt;
    private static ClientLevel scannedLevel;
    private static boolean failed;

    private WetRenderer() {
    }

    //#if MC >= 1.21.9
    static void draw(PoseStack pose, SubmitNodeCollector out) {
    //#else
    static void draw(PoseStack pose, MultiBufferSource out) {
    //#endif
        long now = System.nanoTime();
        float dt = (now - last) / 1e9f;
        last = now;
        if (failed || pose == null || out == null) return;
        World.WetWorld m = Hammer.wetWorld();
        Minecraft mc = Minecraft.getInstance();
        ClientLevel level = mc.level;
        if (m == null || level == null || mc.player == null || level.dimension() != Level.OVERWORLD) {
            wet = 0f; // switched off or another world: dry at once
            return;
        }
        try {
            float rain = level.getRainLevel(1f);
            wet = Wet.step(wet, rain, dt);
            if (wet <= 0.01f) return;
            Camera camera = FabricPlatform.camera();
            if (camera == null || !SkyRenderer.inAir(camera)) return;
            Vec3 c = FabricPlatform.cameraPosition();
            int q = Math.max(Wet.LOW, Math.min(Wet.HIGH, m.quality()));
            int r = Wet.RADIUS[q];
            int bx = (int) Math.floor(c.x), bz = (int) Math.floor(c.z);
            if (bx != scannedX || bz != scannedZ || r != scannedR || level != scannedLevel || now - scannedAt > 1_000_000_000L) {
                scan(level, bx, bz, r);
                scannedX = bx;
                scannedZ = bz;
                scannedR = r;
                scannedLevel = level;
                scannedAt = now;
            }
            int horizon = SkyRenderer.lastFog();
            int top = SkyRenderer.zenith();
            // the game's own sky: overhead a deeper shade of its horizon
            if (top < 0) top = deeper(horizon);
            int v = Wet.build(FRAME, GROUND, c.x, c.y, c.z, wet, rain, (now - START) / 1e9, m.wetness(), m.puddles(), m.ripples(), q, top, horizon);
            if (v == 0) return;
            //#if MC >= 1.21.11
            out.submitCustomGeometry(pose, RenderTypes.debugQuads(), WetRenderer::write);
            //#elif MC >= 1.21.9
            out.submitCustomGeometry(pose, RenderType.debugStructureQuads(), WetRenderer::write);
            //#else
            write(pose.last(), out.getBuffer(RenderType.debugStructureQuads()));
            //#endif
        } catch (RuntimeException e) {
            failed = true;
            Log.warn("Mokry świat nie narysował się – do końca gry jest wyłączony", e);
        }
    }

    private static void write(PoseStack.Pose pose, VertexConsumer vc) {
        float[] xyz = FRAME.xyz;
        int[] argb = FRAME.argb;
        for (int i = 0, n = FRAME.vertices; i < n; i++) {
            int o = i * 3;
            //#if MC >= 1.21
            vc.addVertex(pose, xyz[o], xyz[o + 1], xyz[o + 2]).setColor(argb[i]);
            //#else
            Vtx.pc(vc, pose, xyz[o], xyz[o + 1], xyz[o + 2], argb[i]);
            //#endif
        }
    }

    /** The ground in a circle of `r` round (bx, bz): the top of every block the rain falls on, and whether it is level. */
    private static void scan(ClientLevel level, int bx, int bz, int r) {
        Wet.Ground g = GROUND;
        g.n = 0;
        for (int dz = -r; dz <= r; dz++) {
            for (int dx = -r; dx <= r; dx++) {
                if (dx * dx + dz * dz > r * r + r) continue;
                int x = bx + dx, z = bz + dz;
                int top = level.getHeight(Heightmap.Types.MOTION_BLOCKING, x, z);
                POS.set(x, top - 1, z);
                BlockState s = level.getBlockState(POS);
                if (s.isAir() || !s.getFluidState().isEmpty() || s.is(net.minecraft.tags.BlockTags.LEAVES) || !s.isFaceSturdy(level, POS, Direction.UP)) continue;
                if (!rainsAt(level, POS.set(x, top, z))) continue;
                boolean flat = level.getHeight(Heightmap.Types.MOTION_BLOCKING, x + 1, z) == top && level.getHeight(Heightmap.Types.MOTION_BLOCKING, x - 1, z) == top
                        && level.getHeight(Heightmap.Types.MOTION_BLOCKING, x, z + 1) == top && level.getHeight(Heightmap.Types.MOTION_BLOCKING, x, z - 1) == top;
                if (!g.add(x, top, z, flat)) return;
            }
        }
    }

    /** It rains there (not snow, not a dry biome). */
    private static boolean rainsAt(ClientLevel level, BlockPos pos) {
        //#if MC >= 1.21.2
        return level.getBiome(pos).value().getPrecipitationAt(pos, level.getSeaLevel()) == Biome.Precipitation.RAIN;
        //#elif MC >= 1.19.4
        return level.getBiome(pos).value().getPrecipitationAt(pos) == Biome.Precipitation.RAIN;
        //#else
        return OldWorld.precipitationAt(level.getBiome(pos).value(), pos) == Biome.Precipitation.RAIN;
        //#endif
    }

    private static int deeper(int rgb) {
        int r = rgb >> 16 & 255, g = rgb >> 8 & 255, b = rgb & 255;
        return Math.round(r * 0.62f) << 16 | Math.round(g * 0.72f) << 8 | Math.min(255, Math.round(b * 0.95f + 18));
    }
}
