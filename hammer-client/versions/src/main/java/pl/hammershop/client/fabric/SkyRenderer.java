package pl.hammershop.client.fabric;

import com.mojang.blaze3d.vertex.PoseStack;
import com.mojang.blaze3d.vertex.VertexConsumer;
import net.minecraft.client.Camera;
import net.minecraft.client.Minecraft;
import net.minecraft.client.multiplayer.ClientLevel;
import net.minecraft.world.effect.MobEffects;
import net.minecraft.world.level.Level;
import net.minecraft.world.level.material.FogType;
import org.joml.Vector3f;
import pl.hammershop.client.Hammer;
import pl.hammershop.client.core.Log;
import pl.hammershop.client.core.Skies;
import pl.hammershop.client.module.feature.SkyModule;
import pl.hammershop.client.module.feature.World;

import java.lang.reflect.Method;
//#if MC >= 1.21.11
import net.minecraft.client.renderer.rendertype.RenderTypes;
//#else
import net.minecraft.client.renderer.RenderType;
//#endif
//#if MC >= 26.1
import net.fabricmc.fabric.api.client.rendering.v1.level.LevelRenderEvents;
import net.minecraft.client.renderer.SubmitNodeCollector;
//#elif MC >= 1.21.9
import net.fabricmc.fabric.api.client.rendering.v1.world.WorldRenderEvents;
import net.minecraft.client.renderer.SubmitNodeCollector;
//#else
import net.fabricmc.fabric.api.client.rendering.v1.WorldRenderEvents;
import net.minecraft.client.renderer.MultiBufferSource;
//#endif

/**
 * Draws the Niebo module's sky ({@link SkyModule}, {@link Skies}) in the world: a dome of coloured quads around the
 * camera, behind the terrain (farther than the farthest chunk, nearer than the far plane), so the game's own sky, sun,
 * moon and stars stay hidden behind it and the terrain, clouds, rain and water stay in front. The fog and the far
 * terrain fade to the dome's horizon (the fog mixin asks {@link #fog}). Only in the Overworld, in the air (not under
 * water, in lava or in powder snow), without blindness or darkness, and not with an Iris shader pack (it has its own sky).
 */
public final class SkyRenderer {
    private static final Skies.Frame FRAME = new Skies.Frame();
    private static final long START = System.nanoTime();
    private static boolean failed;
    /** A frame of this sky was drawn – the fog may follow it. */
    private static boolean drawn;
    private static long drawnAt;

    private SkyRenderer() {
    }

    static void register() {
        try {
            //#if MC >= 26.1
            LevelRenderEvents.COLLECT_SUBMITS.register(context -> draw(context.poseStack(), context.submitNodeCollector()));
            //#elif MC >= 1.21.9
            WorldRenderEvents.BEFORE_ENTITIES.register(context -> draw(context.matrices(), context.commandQueue()));
            //#else
            WorldRenderEvents.AFTER_ENTITIES.register(context -> draw(context.matrixStack(), context.consumers()));
            //#endif
        } catch (LinkageError e) {
            failed = true;
            Log.warn("Ta wersja Fabric API nie pozwala rysować nieba – gra działa bez niego", e);
        }
    }

    //#if MC >= 1.21.9
    private static void draw(PoseStack pose, SubmitNodeCollector out) {
    //#else
    private static void draw(PoseStack pose, MultiBufferSource out) {
    //#endif
        drawn = false;
        if (failed || pose == null || out == null) return;
        SkyModule m = Hammer.sky();
        World.SkyEffects fx = Hammer.skyEffects();
        if (m == null && fx == null) return;
        Minecraft mc = Minecraft.getInstance();
        ClientLevel level = mc.level;
        Camera camera = FabricPlatform.camera();
        if (level == null || mc.player == null || camera == null || !shows(mc, level, camera)) return;
        try {
            double seconds = (System.nanoTime() - START) / 1e9;
            float time = Skies.timeOfDay(dayTime(level));
            float rain = level.getRainLevel(1f);
            boolean sky = m != null && Skies.frame(m.sky(), seconds, time, rain, m.darkenAtNight(), FRAME);
            boolean effects = false;
            // „Efekty na niebie” over the game's own sky or a day sky (the night and space skies have their own)
            if (fx != null && (!sky || Skies.cloudy(m.sky()))) {
                float rainbow = fx.rainbow() ? rainbow(rain, seconds) : 0f;
                float aurora = switch (fx.aurora()) {
                    case World.SkyEffects.AURORA_ALWAYS -> 1f;
                    case World.SkyEffects.AURORA_COLD -> FabricPlatform.snowsAt(level, net.minecraft.core.BlockPos.containing(FabricPlatform.cameraPosition())) ? 1f : 0f;
                    default -> 0f;
                };
                effects = Skies.effects(FRAME, !sky, seconds, time, rain, fx.meteors(), rainbow, aurora);
            }
            if (!sky && !effects) return;
            float r = radius(mc);
            // coloured quads that test the depth (the terrain stays in front) but never write it: the sky's own layers
            // lie almost at one distance and would cut each other into stripes – 1.21.11's debug quads write no depth,
            // before it the structure block's quads are the ones that do not
            //#if MC >= 1.21.11
            out.submitCustomGeometry(pose, RenderTypes.debugQuads(), (p, vc) -> write(p, vc, r));
            //#elif MC >= 1.21.9
            out.submitCustomGeometry(pose, RenderType.debugStructureQuads(), (p, vc) -> write(p, vc, r));
            //#else
            write(pose.last(), out.getBuffer(RenderType.debugStructureQuads()), r);
            //#endif
            // the fog follows only a sky of our own, not the effects over the game's
            drawn = sky;
            drawnAt = System.nanoTime();
        } catch (RuntimeException e) {
            // the sky must never take the game down: the game's own sky for the rest of this session instead
            failed = true;
            Log.warn("Nie udało się narysować nieba – do końca gry zostaje zwykłe niebo", e);
        }
    }

    private static void write(PoseStack.Pose pose, VertexConsumer vc, float r) {
        float[] xyz = FRAME.xyz;
        int[] argb = FRAME.argb;
        for (int i = 0, n = FRAME.vertices; i < n; i++) {
            int o = i * 3;
            vc.addVertex(pose, xyz[o] * r, xyz[o + 1] * r, xyz[o + 2] * r).setColor(argb[i]);
        }
    }

    private static boolean rained;
    private static double rainbowAt = -1e9;

    /** A rainbow for two and a half minutes after a rain stops (0 … 1: fading in and out). */
    private static float rainbow(float rain, double seconds) {
        if (rain > 0.35f) rained = true;
        else if (rained && rain < 0.08f) {
            rained = false;
            rainbowAt = seconds;
        }
        double age = seconds - rainbowAt;
        if (age < 0 || age > 150) return 0f;
        return (float) Math.min(1, Math.min(age / 8, (150 - age) / 30));
    }

    /** Behind the farthest chunk (render distance × 16 × √2 at a corner) and before the far plane (× 4). */
    private static float radius(Minecraft mc) {
        return mc.options.getEffectiveRenderDistance() * 16f * 3.2f;
    }

    /** The game's day time with the time changer's time (the sky shows the time you picked). */
    static long dayTime(ClientLevel level) {
        //#if MC >= 26.1
        return level.getDefaultClockTime();
        //#else
        return level.getDayTime();
        //#endif
    }

    /** Where the sky can be seen at all: the Overworld, in the air, eyes open, no shader pack. */
    private static boolean shows(Minecraft mc, ClientLevel level, Camera camera) {
        if (level.dimension() != Level.OVERWORLD) return false;
        if (!inAir(camera)) return false;
        if (mc.player.hasEffect(MobEffects.BLINDNESS) || mc.player.hasEffect(MobEffects.DARKNESS)) return false;
        return !shaderPack();
    }

    /** The camera is in the air – not under water, in lava or in powder snow. */
    static boolean inAir(Camera camera) {
        //#if MC >= 26.4
        FogType fog = camera.getFogType();
        //#else
        FogType fog = camera.getFluidInCamera();
        //#endif
        return fog == FogType.NONE || "ATMOSPHERIC".equals(fog.name());
    }

    /**
     * The colour (RGB) the fog and the far terrain fade to this frame, or -1 for the game's own: the dome's horizon in
     * the direction the camera looks. Asked by the fog mixin, early in the frame – it follows the last frame drawn.
     */
    public static int fog(Camera camera) {
        SkyModule m = Hammer.sky();
        if (m == null || !m.fog() || !drawn || failed || camera == null) return -1;
        if (System.nanoTime() - drawnAt > 500_000_000L) return -1; // the sky is not being drawn (a menu, a loading screen)
        Minecraft mc = Minecraft.getInstance();
        if (mc.level == null || mc.player == null || !shows(mc, mc.level, camera)) return -1;
        //#if MC >= 1.21.11
        org.joml.Vector3fc look = camera.forwardVector();
        //#else
        Vector3f look = camera.getLookVector();
        //#endif
        return Skies.fog(FRAME, look.x(), look.z());
    }

    /** The game's clouds are hidden over a night or space sky (and over every sky when the player says so). */
    public static boolean hidesClouds() {
        SkyModule m = Hammer.sky();
        if (m == null || m.gameClouds()) return false;
        Minecraft mc = Minecraft.getInstance();
        return mc.level != null && mc.level.dimension() == Level.OVERWORLD;
    }

    private static Method irisInUse;
    private static Object iris;
    private static boolean irisChecked;
    private static boolean shaders;
    private static long shadersCheckedAt;

    /** An Iris shader pack is on (checked at most once a second). */
    private static boolean shaderPack() {
        long now = System.nanoTime();
        if (irisChecked && now - shadersCheckedAt < 1_000_000_000L) return shaders;
        shadersCheckedAt = now;
        try {
            if (!irisChecked) {
                irisChecked = true;
                if (net.fabricmc.loader.api.FabricLoader.getInstance().isModLoaded("iris")) {
                    Class<?> api = Class.forName("net.irisshaders.iris.api.v0.IrisApi");
                    iris = api.getMethod("getInstance").invoke(null);
                    irisInUse = api.getMethod("isShaderPackInUse");
                }
            }
            shaders = irisInUse != null && Boolean.TRUE.equals(irisInUse.invoke(iris));
        } catch (Throwable e) {
            irisInUse = null;
            shaders = false;
        }
        return shaders;
    }
}
