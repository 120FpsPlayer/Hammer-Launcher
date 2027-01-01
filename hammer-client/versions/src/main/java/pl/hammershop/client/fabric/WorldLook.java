package pl.hammershop.client.fabric;

import net.minecraft.client.Camera;
import net.minecraft.client.CloudStatus;
import net.minecraft.client.Minecraft;
import net.minecraft.world.effect.MobEffects;
//#if MC >= 1.17
import net.minecraft.world.level.material.FogType;
//#endif
import pl.hammershop.client.Hammer;
import pl.hammershop.client.module.feature.World;

/**
 * What the „Chmury” and „Mgła” modules ask of the game's own drawing (CloudsMixin, CloudLookMixin, FogDistanceMixin,
 * SkyFogMixin): the clouds' kind, colour and height, the fog's distances and colour. Only this screen changes.
 */
public final class WorldLook {
    private WorldLook() {
    }

    /** The clouds' kind the player picked, or null for the game's own options. */
    public static CloudStatus clouds() {
        World.Clouds m = Hammer.clouds();
        if (m == null) return null;
        return switch (m.mode()) {
            case World.Clouds.OFF -> CloudStatus.OFF;
            case World.Clouds.FLAT -> CloudStatus.FAST;
            case World.Clouds.FULL -> CloudStatus.FANCY;
            default -> null;
        };
    }

    /** The game's cloud colour (ARGB) in the player's colour – night and rain still darken it. */
    public static int cloudColor(int argb) {
        World.Clouds m = Hammer.clouds();
        if (m == null) return argb;
        int tint = m.tint();
        if (tint == 0xFFFFFF) return argb;
        int r = (argb >> 16 & 255) * (tint >> 16 & 255) / 255, g = (argb >> 8 & 255) * (tint >> 8 & 255) / 255, b = (argb & 255) * (tint & 255) / 255;
        return argb & 0xFF000000 | r << 16 | g << 8 | b;
    }

    /** The same for a colour as three numbers 0–1 (1.21.1). */
    public static float[] cloudColor(float r, float g, float b) {
        World.Clouds m = Hammer.clouds();
        if (m == null || m.tint() == 0xFFFFFF) return null;
        return World.Clouds.tinted(r, g, b, m.tint());
    }

    /** The clouds' height with the player's lift (no clouds – NaN – stays so). */
    public static float cloudHeight(float height) {
        World.Clouds m = Hammer.clouds();
        if (m == null || Float.isNaN(height)) return height;
        return height + m.lift();
    }

    /**
     * How much farther (above 1) or nearer (below 1) the fog should be right now, 1 for the game's own: in the air
     * – under water and in lava only when the player wants and never thicker – and never with blindness or darkness.
     */
    public static float fogScale(Camera camera) {
        float k = playersFog(camera);
        Minecraft mc = Minecraft.getInstance();
        if (camera == null || mc.player == null || FabricPlatform.dimmed(mc.player) || !SkyRenderer.inAir(camera)) return k;
        // „Strażnik FPS”: what lies behind the fog is not drawn
        float guard = Hammer.guardFog(Opts.view(mc.options) * 16f);
        return guard < 1f ? Math.min(1f, k) * guard : k;
    }

    private static float playersFog(Camera camera) {
        World.Fog m = Hammer.fog();
        // Niebo's „Barwa świata” above 100 % brings the fog nearer too
        if (m == null || camera == null) return SkyRenderer.fogScale(camera);
        Minecraft mc = Minecraft.getInstance();
        if (mc.player == null || FabricPlatform.dimmed(mc.player)) return 1f;
        if (!SkyRenderer.inAir(camera)) {
            //#if MC >= 26.4
            FogType fog = camera.getFogType();
            //#elif MC >= 1.17
            FogType fog = camera.getFluidInCamera();
            //#endif
            //#if MC >= 1.17
            if (fog == FogType.POWDER_SNOW || !m.liquids()) return 1f;
            //#else
            if (!m.liquids()) return 1f; // (no powder snow before 1.17)
            //#endif
        }
        return m.scale() * SkyRenderer.fogScale(camera);
    }

    /** The fog colour (RGB) instead of the game's `rgb`, or -1 to keep it. */
    public static int fogColor(Camera camera, int rgb) {
        World.Fog m = Hammer.fog();
        if (m == null || camera == null || !SkyRenderer.inAir(camera)) return -1;
        Minecraft mc = Minecraft.getInstance();
        if (mc.player == null || FabricPlatform.dimmed(mc.player)) return -1;
        return m.color(rgb);
    }

    /** The camera of this frame (the fog mixins of versions that are not handed one). */
    public static Camera camera() {
        return FabricPlatform.camera();
    }
}
