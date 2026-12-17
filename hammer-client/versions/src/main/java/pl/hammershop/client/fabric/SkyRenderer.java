package pl.hammershop.client.fabric;

import com.mojang.blaze3d.vertex.PoseStack;
import com.mojang.blaze3d.vertex.VertexConsumer;
import net.minecraft.client.Camera;
import net.minecraft.client.Minecraft;
import net.minecraft.client.multiplayer.ClientLevel;
import net.minecraft.world.effect.MobEffects;
import net.minecraft.world.level.Level;
//#if MC >= 1.17
import net.minecraft.world.level.material.FogType;
//#endif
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
    /** „Drobinki w powietrzu”: specks in the air round the camera (blocks from the camera). */
    private static final Skies.Frame MOTES = new Skies.Frame();
    private static final long START = System.nanoTime();
    /** The sky's own clock: seconds that run as fast as „Prędkość ruchu” says (0 = a still sky). */
    private static double skyClock;
    private static long clockAt = START;
    /** The dome's distance of this frame (blocks). */
    private static float radius;
    /** „Barwa świata” above 1: a veil of the sky's colour over the world (ARGB, 0 = none) this frame. */
    private static int veil;
    private static boolean failed;
    /** A frame of this sky was drawn – the fog may follow it. */
    private static boolean drawn;
    private static long drawnAt;

    private SkyRenderer() {
    }

    static void register() {
        try {
            //#if MC >= 26.1
            LevelRenderEvents.COLLECT_SUBMITS.register(context -> {
                draw(context.poseStack(), context.submitNodeCollector());
                WetRenderer.draw(context.poseStack(), context.submitNodeCollector());
            });
            //#elif MC >= 1.21.9
            WorldRenderEvents.BEFORE_ENTITIES.register(context -> {
                draw(context.matrices(), context.commandQueue());
                WetRenderer.draw(context.matrices(), context.commandQueue());
            });
            //#else
            WorldRenderEvents.AFTER_ENTITIES.register(context -> {
                draw(context.matrixStack(), context.consumers());
                WetRenderer.draw(context.matrixStack(), context.consumers());
            });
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
            long now = System.nanoTime();
            double seconds = (now - START) / 1e9;
            float time = Skies.timeOfDay(dayTime(level));
            float rain = level.getRainLevel(1f);
            Skies.Look look = m != null ? m.look() : null;
            // the sky's clock runs at the player's speed; a pause (a menu, a lag spike) never makes it jump
            skyClock += Math.min(0.1, Math.max(0, (now - clockAt) / 1e9)) * (m != null ? m.speed() : 1f);
            clockAt = now;
            boolean sky = m != null && Skies.frame(m.sky(), skyClock, time, rain, m.darkenAtNight(), look, FRAME);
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
            radius = radius(mc);
            // coloured quads that test the depth (the terrain stays in front) but never write it: the sky's own layers
            // lie almost at one distance and would cut each other into stripes – 1.21.11's debug quads write no depth,
            // before it the structure block's quads are the ones that do not
            //#if MC >= 1.21.11
            out.submitCustomGeometry(pose, RenderTypes.debugQuads(), SkyRenderer::writeSky);
            //#elif MC >= 1.21.9
            out.submitCustomGeometry(pose, RenderType.debugStructureQuads(), SkyRenderer::writeSky);
            //#else
            writeSky(pose.last(), out.getBuffer(RenderType.debugStructureQuads()));
            //#endif
            // the specks in the air and the veil of „Barwa świata”: in the world round the camera, after the sky
            boolean motes = sky && m.motes() > 0.004f && Skies.motes(MOTES, m.sky(), look, skyClock, camX(), camY(), camZ(), m.motes(), night(m.sky(), time), rain);
            veil = sky ? veilColor(m, camera) : 0;
            if (motes || veil != 0) {
                //#if MC >= 1.21.11
                out.submitCustomGeometry(pose, RenderTypes.debugQuads(), SkyRenderer::writeNear);
                //#elif MC >= 1.21.9
                out.submitCustomGeometry(pose, RenderType.debugStructureQuads(), SkyRenderer::writeNear);
                //#else
                writeNear(pose.last(), out.getBuffer(RenderType.debugStructureQuads()));
                //#endif
            }
            // the fog follows only a sky of our own, not the effects over the game's
            drawn = sky;
            drawnAt = System.nanoTime();
        } catch (RuntimeException e) {
            // the sky must never take the game down: the game's own sky for the rest of this session instead
            failed = true;
            Log.warn("Nie udało się narysować nieba – do końca gry zostaje zwykłe niebo", e);
        }
    }

    private static void writeSky(PoseStack.Pose pose, VertexConsumer vc) {
        write(pose, vc, FRAME, radius);
    }

    private static void writeNear(PoseStack.Pose pose, VertexConsumer vc) {
        if (MOTES.vertices > 0) write(pose, vc, MOTES, 1f);
        int c = veil;
        if (c == 0) return;
        // a small box round the eye, both sides of each face: every block, the sky and the motes seen through it
        float e = 0.25f;
        for (int face = 0; face < 6; face++) {
            int axis = face >> 1;
            float side = (face & 1) == 0 ? -e : e;
            for (int turn = 0; turn < 2; turn++) {
                for (int k = 0; k < 4; k++) {
                    int kk = turn == 0 ? k : 3 - k;
                    float a = (kk == 1 || kk == 2) ? e : -e, b = kk >= 2 ? e : -e;
                    float x = axis == 0 ? side : a, y = axis == 1 ? side : axis == 0 ? a : b, z = axis == 2 ? side : b;
                    //#if MC >= 1.21
                    vc.addVertex(pose, x, y, z).setColor(c);
                    //#else
                    Vtx.pc(vc, pose, x, y, z, c);
                    //#endif
                }
            }
        }
    }

    private static void write(PoseStack.Pose pose, VertexConsumer vc, Skies.Frame f, float r) {
        float[] xyz = f.xyz;
        int[] argb = f.argb;
        for (int i = 0, n = f.vertices; i < n; i++) {
            int o = i * 3;
            //#if MC >= 1.21
            vc.addVertex(pose, xyz[o] * r, xyz[o + 1] * r, xyz[o + 2] * r).setColor(argb[i]);
            //#else
            Vtx.pc(vc, pose, xyz[o] * r, xyz[o + 1] * r, xyz[o + 2] * r, argb[i]);
            //#endif
        }
    }

    private static double camX() {
        return FabricPlatform.cameraPosition().x;
    }

    private static double camY() {
        return FabricPlatform.cameraPosition().y;
    }

    private static double camZ() {
        return FabricPlatform.cameraPosition().z;
    }

    /** 0 by day … 1 at night (the night and space skies are always night): the motes glow brighter in the dark. */
    private static float night(String sky, float time) {
        if (!Skies.cloudy(sky)) return 1f;
        return (float) Math.max(0, Math.min(1, 0.5 - Math.cos(time * 2 * Math.PI) * 1.2));
    }

    /** The veil of „Barwa świata” above 100 %: the fog's colour where the camera looks, up to a sixth over the world. */
    private static int veilColor(SkyModule m, Camera camera) {
        float t = m.tint() - 1f;
        if (t <= 0.004f) return 0;
        //#if MC >= 1.21.11
        org.joml.Vector3fc look = camera.forwardVector();
        //#else
        Vector3f look = camera.getLookVector();
        //#endif
        int rgb = Skies.fog(FRAME, look.x(), look.z());
        return Math.round(Math.min(1f, t) * 0.17f * 255f) << 24 | (rgb & 0xFFFFFF);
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
        //#if MC >= 1.18
        return mc.options.getEffectiveRenderDistance() * 16f * 3.2f;
        //#else
        return mc.options.renderDistance * 16f * 3.2f;
        //#endif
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
        if (FabricPlatform.dimmed(mc.player)) return false;
        return !shaderPack();
    }

    /** The camera is in the air – not under water, in lava or in powder snow. */
    static boolean inAir(Camera camera) {
        //#if MC >= 26.4
        FogType fog = camera.getFogType();
        //#elif MC >= 1.17
        FogType fog = camera.getFluidInCamera();
        //#endif
        //#if MC >= 1.17
        return fog == FogType.NONE || "ATMOSPHERIC".equals(fog.name());
        //#else
        return camera.getFluidInCamera().isEmpty();
        //#endif
    }

    /**
     * The colour (RGB) the fog and the far terrain fade to this frame, or -1 for the game's own (`game`): the dome's
     * horizon in the direction the camera looks, as much of it as „Barwa świata” says. Asked by the fog mixin, early in
     * the frame – it follows the last frame drawn.
     */
    public static int fog(Camera camera, int game) {
        lastFog = game & 0xFFFFFF;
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
        int sky = Skies.fog(FRAME, look.x(), look.z());
        float t = Math.min(1f, m.tint());
        lastFog = t >= 0.996f ? sky : mix(game & 0xFFFFFF, sky, t);
        return lastFog;
    }

    /** The fog colour of the last frame (the game's or the sky's): the horizon a puddle mirrors. */
    private static int lastFog = 0x9DB8E8;

    static int lastFog() {
        return lastFog;
    }

    /** The colour overhead of our sky in the last frame, or -1 when the game's own sky is drawn. */
    static int zenith() {
        if (!drawn || failed || System.nanoTime() - drawnAt > 500_000_000L) return -1;
        return Skies.zenith(FRAME);
    }

    /** „Barwa świata” above 100 %: the fog comes nearer (down to 70 % of its distance at 200 %); 1 otherwise. */
    public static float fogScale(Camera camera) {
        SkyModule m = Hammer.sky();
        if (m == null || !drawn || failed || camera == null || System.nanoTime() - drawnAt > 500_000_000L) return 1f;
        float t = m.tint() - 1f;
        return t > 0.004f && inAir(camera) ? 1f - Math.min(1f, t) * 0.3f : 1f;
    }

    private static int mix(int a, int b, float t) {
        int r = Math.round((a >> 16 & 255) + ((b >> 16 & 255) - (a >> 16 & 255)) * t);
        int g = Math.round((a >> 8 & 255) + ((b >> 8 & 255) - (a >> 8 & 255)) * t);
        int bl = Math.round((a & 255) + ((b & 255) - (a & 255)) * t);
        return r << 16 | g << 8 | bl;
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
