package pl.hammershop.client.fabric;

import com.mojang.blaze3d.vertex.PoseStack;
import com.mojang.blaze3d.vertex.VertexConsumer;
import net.minecraft.client.Minecraft;
import net.minecraft.client.multiplayer.ClientLevel;
import net.minecraft.client.renderer.texture.OverlayTexture;
import net.minecraft.client.renderer.texture.TextureAtlas;
import net.minecraft.client.renderer.texture.TextureAtlasSprite;
import net.minecraft.core.BlockPos;
import net.minecraft.resources.Identifier;
import net.minecraft.world.level.EmptyBlockGetter;
import net.minecraft.world.level.block.Block;
import net.minecraft.world.level.block.Mirror;
import net.minecraft.world.level.block.Rotation;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraft.world.level.block.state.properties.Property;
import net.minecraft.world.phys.AABB;
import net.minecraft.world.phys.Vec3;
import pl.hammershop.client.Hammer;
import pl.hammershop.client.core.Log;
import pl.hammershop.client.core.Measure;
import pl.hammershop.client.core.Plans;
import pl.hammershop.client.module.Modules;

import java.util.List;
import java.util.Optional;
//#if MC >= 1.21.11
import net.minecraft.client.renderer.rendertype.RenderType;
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
 * Draws „Hologram budowli” ({@link Plans}: ghosts of blocks with their own pictures, red frames round wrong ones) and the box of
 * „Miarka” ({@link Measure}) in the world, with the entities and with depth: what is covered by a block stays covered.
 */
public final class PlanRenderer {
    private static final int FULL_BRIGHT = 0xF000F0;
    /** Corners in one frame, for a strong and for a light graphics preset. */
    private static final int MOST = 48_000, FEW = 20_000;
    private static final int WRONG_MOST = 256;
    private static RenderType type;
    private static boolean failed;

    private PlanRenderer() {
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
            Plans.world = new Blocks();
        } catch (LinkageError e) {
            failed = true;
            Log.warn("Ta wersja Fabric API nie pozwala rysować w świecie – hologram i ramka miarki są wyłączone", e);
        }
    }

    private static RenderType type() {
        if (type == null) {
            //#if MC >= 1.21.11
            type = RenderTypes.entityTranslucent(TextureAtlas.LOCATION_BLOCKS);
            //#else
            type = RenderType.entityTranslucent(TextureAtlas.LOCATION_BLOCKS);
            //#endif
        }
        return type;
    }

    //#if MC >= 1.21.9
    private static void draw(PoseStack pose, SubmitNodeCollector out) {
    //#else
    private static void draw(PoseStack pose, MultiBufferSource out) {
    //#endif
        if (failed || pose == null || out == null || Minecraft.getInstance().level == null) return;
        try {
            Vec3 camera = FabricPlatform.cameraPosition();
            plan(pose, out, camera);
            int[][] tape = Measure.box();
            if (tape != null && Modules.measure != null) {
                int[] a = tape[0], b = tape[1];
                int color = Modules.measure.color() | 0xFF000000;
                box(pose, out, camera, Math.min(a[0], b[0]) - 0.003, Math.min(a[1], b[1]) - 0.003, Math.min(a[2], b[2]) - 0.003,
                    Math.max(a[0], b[0]) + 1.003, Math.max(a[1], b[1]) + 1.003, Math.max(a[2], b[2]) + 1.003, color, Modules.measure.fill() ? 0x2E000000 | color & 0xFFFFFF : 0, 2f);
                // the two corners themselves
                box(pose, out, camera, a[0] - 0.006, a[1] - 0.006, a[2] - 0.006, a[0] + 1.006, a[1] + 1.006, a[2] + 1.006, 0xFFFFFFFF, 0, 1.6f);
                box(pose, out, camera, b[0] - 0.006, b[1] - 0.006, b[2] - 0.006, b[0] + 1.006, b[1] + 1.006, b[2] + 1.006, 0xFFFFFFFF, 0, 1.6f);
            }
        } catch (RuntimeException e) {
            // a hologram must never take the game down: off for this session instead
            failed = true;
            Log.warn("Hologram nie narysował się – wyłączam go do końca gry", e);
        }
    }

    //#if MC >= 1.21.9
    private static void plan(PoseStack pose, SubmitNodeCollector out, Vec3 camera) {
    //#else
    private static void plan(PoseStack pose, MultiBufferSource out, Vec3 camera) {
    //#endif
        int[] whole = Plans.box();
        if (whole == null) return;
        String preset = Hammer.config().graphics;
        List<Plans.Section> sections = Plans.frame(camera.x, camera.y, camera.z, FabricPlatform.INSTANCE.cameraYaw(), FabricPlatform.INSTANCE.cameraPitch(), "low".equals(preset) || "fps".equals(preset) ? FEW : MOST);
        int alpha = Plans.strength(System.currentTimeMillis()) << 24;
        int wrong = 0;
        for (Plans.Section s : sections) {
            float dx = (float) (s.x - camera.x), dy = (float) (s.y - camera.y), dz = (float) (s.z - camera.z);
            float[] corners = s.corners;
            int[] colors = s.colors;
            int n = s.vertices;
            if (n > 0) {
                //#if MC >= 1.21.9
                out.submitCustomGeometry(pose, type(), (p, vc) -> ghosts(p, vc, corners, colors, n, dx, dy, dz, alpha));
                //#else
                ghosts(pose.last(), out.getBuffer(type()), corners, colors, n, dx, dy, dz, alpha);
                //#endif
            }
            if (Modules.plans.wrong()) for (int i = 0; i < s.wrongs && wrong < WRONG_MOST; i++, wrong++) {
                double x = s.x + s.wrong[i * 3] - 0.004, y = s.y + s.wrong[i * 3 + 1] - 0.004, z = s.z + s.wrong[i * 3 + 2] - 0.004;
                box(pose, out, camera, x, y, z, x + 1.008, y + 1.008, z + 1.008, 0xFFFF4A3D, 0x38FF4A3D, 1.6f);
            }
        }
        if (Modules.plans.frame()) box(pose, out, camera, whole[0] - 0.01, whole[1] - 0.01, whole[2] - 0.01, whole[3] + 0.01, whole[4] + 0.01, whole[5] + 0.01, 0xC0000000 | pl.hammershop.client.ui.Theme.accent() & 0xFFFFFF, 0, 1.4f);
    }

    private static void ghosts(PoseStack.Pose pose, VertexConsumer vc, float[] v, int[] colors, int n, float dx, float dy, float dz, int alpha) {
        for (int i = 0; i < n; i++) {
            int o = i * 5;
            int c = colors[i] & 0xFFFFFF | alpha;
            // (the normal points up on every side: the light of the game's models would darken the walls once more)
            //#if MC >= 1.21
            vc.addVertex(pose, v[o] + dx, v[o + 1] + dy, v[o + 2] + dz).setColor(c).setUv(v[o + 3], v[o + 4]).setOverlay(OverlayTexture.NO_OVERLAY).setLight(FULL_BRIGHT).setNormal(pose, 0, 1, 0);
            //#else
            Vtx.full(vc, pose, v[o] + dx, v[o + 1] + dy, v[o + 2] + dz, c, v[o + 3], v[o + 4], OverlayTexture.NO_OVERLAY, FULL_BRIGHT, 0, 1, 0);
            //#endif
        }
    }

    private static final int[][] EDGES = {{0, 1}, {1, 3}, {3, 2}, {2, 0}, {4, 5}, {5, 7}, {7, 6}, {6, 4}, {0, 4}, {1, 5}, {2, 6}, {3, 7}};
    private static final int[][] SIDES = {{0, 1, 3, 2}, {4, 6, 7, 5}, {0, 4, 5, 1}, {2, 3, 7, 6}, {0, 2, 6, 4}, {1, 5, 7, 3}};

    /** A box: twelve lines, and – with a colour for it – its six sides. */
    //#if MC >= 1.21.9
    private static void box(PoseStack pose, SubmitNodeCollector out, Vec3 c, double x0, double y0, double z0, double x1, double y1, double z1, int line, int fill, float thick) {
    //#else
    private static void box(PoseStack pose, MultiBufferSource out, Vec3 c, double x0, double y0, double z0, double x1, double y1, double z1, int line, int fill, float thick) {
    //#endif
        float[] p = new float[24];
        for (int i = 0; i < 8; i++) {
            p[i * 3] = (float) (((i & 1) == 0 ? x0 : x1) - c.x);
            p[i * 3 + 1] = (float) (((i & 4) == 0 ? y0 : y1) - c.y);
            p[i * 3 + 2] = (float) (((i & 2) == 0 ? z0 : z1) - c.z);
        }
        if (fill != 0) {
            float[] xyz = new float[72];
            int[] argb = new int[24];
            int n = 0;
            for (int[] side : SIDES) for (int k : side) {
                System.arraycopy(p, k * 3, xyz, n * 3, 3);
                argb[n++] = fill;
            }
            HitboxRenderer.plain(pose, out, xyz, argb, n);
        }
        float[] l = new float[72];
        int[] colors = new int[12];
        for (int i = 0; i < 12; i++) {
            System.arraycopy(p, EDGES[i][0] * 3, l, i * 6, 3);
            System.arraycopy(p, EDGES[i][1] * 3, l, i * 6 + 3, 3);
            colors[i] = line;
        }
        HitboxRenderer.lines(pose, out, l, colors, 12, thick);
    }

    // ───────────── what the plan asks about blocks ─────────────

    private static final class Blocks implements Plans.World {
        private static final Rotation[] TURNS = {Rotation.NONE, Rotation.CLOCKWISE_90, Rotation.CLOCKWISE_180, Rotation.COUNTERCLOCKWISE_90};
        /** What makes it another block for the builder; connections, water in it, an open door are not. */
        private static final String[] COUNT = {"facing", "axis", "half", "type", "rotation", "face", "layers", "part"};
        private final BlockPos.MutableBlockPos at = new BlockPos.MutableBlockPos();

        @Override
        public Object parse(String said) {
            int bracket = said.indexOf('[');
            String id = bracket < 0 ? said : said.substring(0, bracket);
            Block block = find(id);
            if (block == null) block = find(Plans.other(id));
            if (block == null) return null;
            BlockState state = block.defaultBlockState();
            if (bracket < 0 || !said.endsWith("]")) return state;
            for (String part : said.substring(bracket + 1, said.length() - 1).split(",")) {
                int eq = part.indexOf('=');
                Property<?> p = eq < 0 ? null : block.getStateDefinition().getProperty(part.substring(0, eq).trim());
                if (p != null) state = with(state, p, part.substring(eq + 1).trim());
            }
            return state;
        }

        private static Block find(String id) {
            Identifier key = id == null ? null : Identifier.tryParse(id);
            if (key == null) return null;
            Optional<Block> b = net.minecraft.core.registries.BuiltInRegistries.BLOCK.getOptional(key);
            return b.orElse(null);
        }

        private static <T extends Comparable<T>> BlockState with(BlockState s, Property<T> p, String value) {
            Optional<T> v = p.getValue(value);
            return v.isPresent() ? s.setValue(p, v.get()) : s;
        }

        @Override
        public String describe(Object o) {
            BlockState s = (BlockState) o;
            StringBuilder out = new StringBuilder(net.minecraft.core.registries.BuiltInRegistries.BLOCK.getKey(s.getBlock()).toString());
            boolean first = true;
            for (Property<?> p : s.getBlock().getStateDefinition().getProperties()) {
                out.append(first ? '[' : ',').append(p.getName()).append('=').append(value(s, p));
                first = false;
            }
            return first ? out.toString() : out.append(']').toString();
        }

        private static <T extends Comparable<T>> String value(BlockState s, Property<T> p) {
            return p.getName(s.getValue(p));
        }

        @Override
        public Object turn(Object o, int quarters, boolean mirrored) {
            BlockState s = (BlockState) o;
            if (mirrored) s = s.mirror(Mirror.FRONT_BACK); // (east ↔ west)
            return s.rotate(TURNS[quarters & 3]);
        }

        @Override
        public Object at(int x, int y, int z) {
            ClientLevel level = Minecraft.getInstance().level;
            return level == null || !level.hasChunk(x >> 4, z >> 4) ? null : level.getBlockState(at.set(x, y, z));
        }

        @Override
        public boolean open(Object there) {
            BlockState s = (BlockState) there;
            //#if MC >= 1.20
            return s.isAir() || s.canBeReplaced();
            //#else
            return s.isAir() || s.getMaterial().isReplaceable();
            //#endif
        }

        @Override
        public boolean same(Object plan, Object there) {
            if (plan == there) return true;
            BlockState a = (BlockState) plan, b = (BlockState) there;
            if (a.getBlock() != b.getBlock()) return false;
            for (String name : COUNT) {
                Property<?> p = a.getBlock().getStateDefinition().getProperty(name);
                if (p != null && !a.getValue(p).equals(b.getValue(p))) return false;
            }
            return true;
        }

        @Override
        public float[] boxes(Object o) {
            BlockState s = (BlockState) o;
            if (!s.getFluidState().isEmpty() && s.getShape(EmptyBlockGetter.INSTANCE, BlockPos.ZERO).isEmpty()) return new float[] {0, 0, 0, 1, 0.875f, 1};
            List<AABB> all = s.getShape(EmptyBlockGetter.INSTANCE, BlockPos.ZERO).toAabbs();
            float[] out = new float[Math.min(24, all.size()) * 6];
            for (int i = 0; i * 6 < out.length; i++) {
                AABB b = all.get(i);
                out[i * 6] = (float) b.minX;
                out[i * 6 + 1] = (float) b.minY;
                out[i * 6 + 2] = (float) b.minZ;
                out[i * 6 + 3] = (float) b.maxX;
                out[i * 6 + 4] = (float) b.maxY;
                out[i * 6 + 5] = (float) b.maxZ;
            }
            return out;
        }

        @Override
        public float[] sprite(Object o) {
            //#if MC >= 26.1
            TextureAtlasSprite s = Minecraft.getInstance().getModelManager().getBlockStateModelSet().getParticleMaterial((BlockState) o).sprite();
            //#else
            TextureAtlasSprite s = Minecraft.getInstance().getBlockRenderer().getBlockModelShaper().getParticleIcon((BlockState) o);
            //#endif
            return new float[] {s.getU0(), s.getV0(), s.getU1(), s.getV1()};
        }

        @Override
        public int tint(Object o) {
            return Plans.tint(net.minecraft.core.registries.BuiltInRegistries.BLOCK.getKey(((BlockState) o).getBlock()).getPath());
        }

        @Override
        public String name(Object o) {
            return ((BlockState) o).getBlock().getName().getString();
        }

        @Override
        public boolean mayCopy() {
            Minecraft mc = Minecraft.getInstance();
            return mc.player != null && (mc.hasSingleplayerServer() || mc.player.isCreative());
        }

        @Override
        public int dataVersion() {
            //#if MC >= 1.21.6
            return net.minecraft.SharedConstants.getCurrentVersion().dataVersion().version();
            //#elif MC >= 1.18
            return net.minecraft.SharedConstants.getCurrentVersion().getDataVersion().getVersion();
            //#else
            return net.minecraft.SharedConstants.getCurrentVersion().getWorldVersion();
            //#endif
        }
    }
}
