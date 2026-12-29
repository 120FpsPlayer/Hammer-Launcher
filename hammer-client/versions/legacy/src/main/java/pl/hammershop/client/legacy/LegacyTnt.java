package pl.hammershop.client.legacy;

import com.mojang.blaze3d.platform.GlStateManager;
import net.minecraft.client.MinecraftClient;
import net.minecraft.client.render.BufferBuilder;
import net.minecraft.client.render.Tessellator;
import net.minecraft.client.render.VertexFormats;
import net.minecraft.client.render.entity.EntityRenderDispatcher;
import net.minecraft.entity.Entity;
import net.minecraft.entity.TntEntity;
import net.minecraft.entity.vehicle.TntMinecartEntity;
import net.minecraft.util.hit.BlockHitResult;
import net.minecraft.util.math.Vec3d;
import net.minecraft.world.World;
import org.lwjgl.opengl.GL11;
import pl.hammershop.client.Hammer;
import pl.hammershop.client.core.Cosmetics;
import pl.hammershop.client.core.Log;
import pl.hammershop.client.core.TntClock;
import pl.hammershop.client.core.TntLabel;
import pl.hammershop.client.module.feature.TntTimer;

/**
 * „Licznik TNT” on 1.8.9: the same clock and the same look as everywhere ({@link TntClock}, {@link TntLabel}), drawn right after the
 * game's entities ({@code EntitiesMixin}). This game counts four seconds for every TNT whatever the server does – see TntClock for
 * how the label finds out. Off for the session on a fault.
 */
public final class LegacyTnt {
    private static final float[] PART = new float[16];
    private static final TntLabel.Look LOOK = new TntLabel.Look();
    private static boolean failed;

    private LegacyTnt() {
    }

    public static void draw(float partial) {
        TntTimer m = Hammer.tntTimer();
        MinecraftClient mc = MinecraftClient.getInstance();
        Entity viewer = mc.getCameraEntity();
        if (failed || m == null || mc.world == null || viewer == null) return;
        try {
            // the world is drawn from the feet of whoever one looks through; the eyes are above them
            EntityRenderDispatcher from = mc.getEntityRenderManager();
            double cx = from.cameraX, cy = from.cameraY, cz = from.cameraZ;
            Vec3d eyes = new Vec3d(cx, cy + viewer.getEyeHeight(), cz);
            TntClock.begin(mc.world, LegacyPlatform.INSTANCE.server(), System.currentTimeMillis(), false);
            for (Entity e : mc.world.loadedEntities) {
                boolean cart = e instanceof TntMinecartEntity;
                if (!cart && !(e instanceof TntEntity) || e.removed || e.isInvisible()) continue;
                if (cart && (!m.carts() || !((TntMinecartEntity) e).isPrimed())) continue;
                int fuse = cart ? ((TntMinecartEntity) e).getFuseTicks() : ((TntEntity) e).fuseTimer;
                double x = e.prevTickX + (e.x - e.prevTickX) * partial, y = e.prevTickY + (e.y - e.prevTickY) * partial, z = e.prevTickZ + (e.z - e.prevTickZ) * partial;
                TntClock.add(e.getEntityId(), fuse, x, y + (cart ? 0.95 : e.height), z, cart);
            }
            int n = TntClock.end(partial, eyes.x, eyes.y, eyes.z, m.range(), (x, y, z) -> clear(mc.world, eyes, x, y - 0.03, z) || clear(mc.world, eyes, x, y - 0.5, z));
            if (n == 0 || mc.options.hudHidden) return;
            boolean front = mc.options.perspective == 2;
            GlStateManager.pushMatrix();
            GlStateManager.disableLighting();
            GlStateManager.enableBlend();
            GlStateManager.blendFuncSeparate(GL11.GL_SRC_ALPHA, GL11.GL_ONE_MINUS_SRC_ALPHA, GL11.GL_ONE, GL11.GL_ZERO);
            GlStateManager.color(1f, 1f, 1f, 1f);
            mc.getTextureManager().bindTexture(LegacyGfx.id(TntLabel.TEXTURE));
            Tessellator t = Tessellator.getInstance();
            BufferBuilder b = t.getBuffer();
            b.begin(GL11.GL_QUADS, VertexFormats.POSITION_TEXTURE_COLOR);
            // (nobody sorts the see-through sides here: the furthest label first)
            for (int i = n - 1; i >= 0; i--) {
                TntClock.Label l = next(i);
                if (!TntLabel.build(l, m, LOOK)) continue;
                TntLabel.matrix(l, m, cx, cy, cz, from.yaw, front ? -from.pitch : from.pitch, Hammer.config().animations, PART);
                for (int k = 0; k < LOOK.n; k++) write(b, LOOK.pieces[k].quads, LOOK.pieces[k].color);
            }
            t.draw();
            GlStateManager.disableBlend();
            GlStateManager.enableLighting();
            GlStateManager.popMatrix();
        } catch (RuntimeException e) {
            failed = true;
            Log.warn("Nie udało się narysować licznika TNT – wyłączam go do końca gry", e);
        }
    }

    /** The labels from the nearest (0) to the furthest: the i-th of them. */
    private static TntClock.Label next(int i) {
        // puts the furthest of the first i + 1 at place i – called from the last one down, that is the whole sorting
        int far = 0;
        for (int k = 1; k <= i; k++) if (TntClock.label(k).away > TntClock.label(far).away) far = k;
        TntClock.swap(far, i);
        return TntClock.label(i);
    }

    private static void write(BufferBuilder b, float[] q, int argb) {
        int a = argb >>> 24, red = argb >> 16 & 255, green = argb >> 8 & 255, blue = argb & 255;
        for (int i = 0; i < q.length; i += Cosmetics.STRIDE) {
            float x = q[i], y = q[i + 1], z = q[i + 2];
            b.vertex(PART[0] * x + PART[4] * y + PART[8] * z + PART[12], PART[1] * x + PART[5] * y + PART[9] * z + PART[13], PART[2] * x + PART[6] * y + PART[10] * z + PART[14])
                    .texture(q[i + 3], q[i + 4]).color(red, green, blue, a).next();
        }
    }

    /** No block one cannot look through stands on the way (this game's own ray stops at glass and leaves too – here it goes on behind them). */
    private static boolean clear(World world, Vec3d from, double x, double y, double z) {
        Vec3d to = new Vec3d(x, y, z);
        for (int i = 0; i < 40; i++) {
            BlockHitResult hit = world.rayTrace(from, to, false, true, false);
            if (hit == null || hit.type != BlockHitResult.Type.BLOCK) return true;
            if (world.getBlockState(hit.getBlockPos()).getBlock().getMaterial().isOpaque()) return false;
            double dx = x - hit.pos.x, dy = y - hit.pos.y, dz = z - hit.pos.z, far = Math.sqrt(dx * dx + dy * dy + dz * dz);
            if (far < 0.06) return true;
            from = new Vec3d(hit.pos.x + dx / far * 0.05, hit.pos.y + dy / far * 0.05, hit.pos.z + dz / far * 0.05);
        }
        return true;
    }
}
