package pl.hammershop.client.fabric;

import com.mojang.blaze3d.vertex.PoseStack;
import com.mojang.blaze3d.vertex.VertexConsumer;
import net.minecraft.client.Minecraft;
import net.minecraft.client.multiplayer.ClientLevel;
import net.minecraft.client.player.AbstractClientPlayer;
import net.minecraft.client.renderer.texture.OverlayTexture;
import net.minecraft.resources.Identifier;
import net.minecraft.world.phys.Vec3;
import pl.hammershop.client.Hammer;
import pl.hammershop.client.core.Capes;
import pl.hammershop.client.core.Cosmetics;
import pl.hammershop.client.core.Log;
import pl.hammershop.client.core.Pets;
import pl.hammershop.client.core.Titles;
import pl.hammershop.client.fabric.mixin.NameShownAccessor;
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
 * Draws Tytuły nad nickiem ({@link Titles}): a picture turned to the camera right above the name tag – above everything the
 * game writes there (with a score under the name the name itself moves up, and the title with it). Whether it shows is the
 * game's own answer to „is the name tag drawn?”: not for an invisible player, not where a team or a setting hides the name,
 * not further than the tag, half faded for a sneaking player and gone where their name is behind a block. In the world with the entities, so a wall in between hides it.
 */
public final class TitleRenderer {
    private static final int FULL_BRIGHT = 0xF000F0;
    /** The name tag's middle hangs this far over the player's head; a line of its text and of the score's under it. */
    private static final double TAG = 0.5, LINE = 0.025, SCORE = 9 * 1.15 * 0.025;
    /** The neck stands this far under the place the game hangs names on; the player's model is drawn a little smaller than its blocks; the air over a hat. */
    private static final double NECK = 0.394, MODEL = 0.9375, AIR = 0.3;
    /** How many titles a frame draws at most (the nearest players come in the game's own order; a lobby has no more in sight). */
    private static final int MOST = 96;
    /** Two frames' shapes: the game may take the corners a little after we hand them over. Made when first needed, then kept. */
    private static final Titles.Shape[][] SHAPES = new Titles.Shape[2][MOST];
    /** The players whose title was drawn in this frame, and how high over their feet it ends – the reactions pop above it. */
    private static final int[] DRAWN = new int[MOST];
    private static final float[] TOP = new float[MOST];
    private static int drawn;
    private static int frame;
    private static RenderType polish, english;
    private static boolean failed;

    private TitleRenderer() {
    }

    /** Hooks the drawing into the game's world drawing, like the reactions (nothing on 1.21.9, which has no such event). */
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
            Log.warn("Ta wersja Fabric API nie pozwala rysować tytułów nad nickiem – gra działa bez nich", e);
        }
    }

    /** How high over a player's feet their title ends in this frame (blocks), 0 without one. */
    static double top(int entity) {
        for (int i = 0; i < drawn; i++) if (DRAWN[i] == entity) return TOP[i];
        return 0;
    }

    //#if MC >= 1.21.9
    private static void draw(PoseStack pose, SubmitNodeCollector out) {
    //#else
    private static void draw(PoseStack pose, MultiBufferSource out) {
    //#endif
        drawn = 0;
        if (failed || pose == null || out == null || !Titles.on()) return;
        Minecraft mc = Minecraft.getInstance();
        ClientLevel level = mc.level;
        Titles.Sheet sheet = Titles.sheet();
        if (level == null || sheet == null) return;
        try {
            Titles.Shape[] shapes = SHAPES[frame ^= 1];
            Vec3 camera = FabricPlatform.cameraPosition();
            float partial = Pets.partial();
            boolean firstPerson = FabricPlatform.INSTANCE.cameraMode() == 0;
            boolean ownTag = Hammer.ownNameTag() && PerfKinds.thirdPersonPlain();
            boolean moving = Titles.moving();
            double seconds = (System.currentTimeMillis() % 86_400_000L) / 1000.0;
            float screen = mc.getWindow().getHeight();
            double yaw = Math.toRadians(FabricPlatform.INSTANCE.cameraYaw());
            double pitch = Math.toRadians(FabricPlatform.INSTANCE.cameraPitch());
            // the camera's right and up, in the world: the picture lies in their plane, facing the camera
            double fx = -Math.sin(yaw) * Math.cos(pitch), fy = -Math.sin(pitch), fz = Math.cos(yaw) * Math.cos(pitch);
            float rx = (float) -Math.cos(yaw), rz = (float) -Math.sin(yaw);
            float ux = (float) (-fy * rz), uy = (float) (rz * fx - rx * fz), uz = (float) (rx * fy);
            boolean scores = FabricPlatform.scoresUnderNames(level);
            for (AbstractClientPlayer player : ReplayFigures.players(level)) {
                if (drawn >= MOST) break;
                boolean self = ReplayFigures.me(player);
                if (self && firstPerson || !player.isAlive()) continue;
                String id = Titles.of(self ? null : FabricPlatform.accountOf(player), self);
                if (id == null) continue;
                double px = player.xo + (player.getX() - player.xo) * partial;
                double py = player.yo + (player.getY() - player.yo) * partial;
                double pz = player.zo + (player.getZ() - player.zo) * partial;
                double dx = px - camera.x, dz = pz - camera.z;
                double distSq = distSq(player, camera);
                boolean tag;
                if (self) {
                    if (player.isInvisible() || player.isSpectator() || PerfKinds.hudHidden()) continue;
                    tag = ownTag;
                } else {
                    if (!named(mc, player, distSq)) continue;
                    // a sneaking player's name is hidden by what stands in front of it – their title does not look over the wall
                    if (player.isDiscrete() && covered(level, mc.player, camera, px, py + head(player, partial) + TAG - 4 * LINE, pz)) continue;
                    tag = true;
                }
                double over = head(player, partial) + (tag ? lift(player) + TAG + 4 * LINE + (scores && distSq < 100 ? SCORE : 0) : TAG - 0.2);
                // over a hat and a halo, not in them (the owner, 29 December: his title stood in the crown of a cowboy hat)
                over = Math.max(over, head(player, partial) - NECK + peak(player, self) * MODEL + AIR);
                double dy = py + over - camera.y;
                float distance = (float) Math.sqrt(dx * dx + dy * dy + dz * dz);
                Titles.Shape shape = shapes[drawn] != null ? shapes[drawn] : (shapes[drawn] = new Titles.Shape());
                float alpha = player.isDiscrete() ? 0.55f : 1;
                if (!Titles.build(shape, sheet, id, seconds, player.getId() * 37, alpha, distance, Titles.pixels(distance, screen, Hammer.lastFov()), moving)) continue;
                TOP[drawn] = (float) over + Titles.HEIGHT * Titles.SCALE;
                DRAWN[drawn++] = player.getId();
                float x = (float) dx, y = (float) dy, z = (float) dz;
                //#if MC >= 1.21.9
                out.submitCustomGeometry(pose, type(sheet), (p, vc) -> corners(p, vc, shape, x, y, z, rx, rz, ux, uy, uz));
                //#else
                corners(pose.last(), out.getBuffer(type(sheet)), shape, x, y, z, rx, rz, ux, uy, uz);
                //#endif
            }
        } catch (RuntimeException e) {
            // a title must never take the game down: they are switched off for this session instead
            failed = true;
            Log.warn("Nie udało się narysować tytułów nad nickiem – wyłączam je do końca gry", e);
        }
    }

    /** The game shows this player's name tag now (its distance, teams, invisibility, F1, „Nazwy graczy z daleka”…). */
    private static boolean named(Minecraft mc, AbstractClientPlayer player, double distSq) {
        double most = player.isDiscrete() ? 32 : 64;
        if (distSq >= most * most) return false;
        if (!(mc.getEntityRenderDispatcher().getRenderer(player) instanceof NameShownAccessor names)) return false;
        //#if MC >= 1.21.3
        return names.hammer$showsName(player, distSq);
        //#else
        return names.hammer$showsName(player);
        //#endif
    }

    /** A block stands between the camera and this place. */
    private static boolean covered(ClientLevel level, net.minecraft.world.entity.Entity viewer, Vec3 camera, double x, double y, double z) {
        return level.clip(new net.minecraft.world.level.ClipContext(camera, new Vec3(x, y, z), net.minecraft.world.level.ClipContext.Block.VISUAL, net.minecraft.world.level.ClipContext.Fluid.NONE, viewer))
            .getType() != net.minecraft.world.phys.HitResult.Type.MISS;
    }

    private static double distSq(AbstractClientPlayer player, Vec3 camera) {
        double x = player.getX() - camera.x, y = player.getY() - camera.y, z = player.getZ() - camera.z;
        return x * x + y * y + z * z;
    }

    /** Where the game hangs a player's name tag, over the feet (before its half a block). */
    private static double head(AbstractClientPlayer player, float partial) {
        //#if MC >= 1.20.5
        Vec3 at = player.getAttachments().getNullable(net.minecraft.world.entity.EntityAttachment.NAME_TAG, 0, player.getViewYRot(partial));
        return at == null ? player.getBbHeight() : at.y;
        //#else
        return player.getBbHeight();
        //#endif
    }

    /**
     * How far this player's name tag goes up to hang over their hat and halo (NameLiftMixin). Only for somebody who stands or
     * walks: a sneaking player's name stays where the game has it, hidden behind the same wall as ever.
     */
    public static double lift(AbstractClientPlayer player) {
        if (player.isDiscrete() || player.getPose() != net.minecraft.world.entity.Pose.STANDING) return 0;
        return Cosmetics.nameLift((float) peak(player, player == Minecraft.getInstance().player));
    }

    /** How high the hat, the mask and the halo this player wears reach over the neck (none under a helmet) – or what their emote holds up. */
    private static double peak(AbstractClientPlayer player, boolean self) {
        return Math.max(worn(player, self), pl.hammershop.client.core.Emotes.overhead(FabricPlatform.emoteOf(player), System.currentTimeMillis()));
    }

    private static double worn(AbstractClientPlayer player, boolean self) {
        Cosmetics.Look look = Capes.look(self ? player.getStringUUID() : FabricPlatform.accountOf(player), self);
        String face = look == null ? null : look.worn(Cosmetics.FACE);
        if (look == null || look.hat() == null && look.halo() == null && face == null) return 0;
        boolean bare = player.getItemBySlot(net.minecraft.world.entity.EquipmentSlot.HEAD).isEmpty();
        Cosmetics.Item over = !bare ? null : Cosmetics.higher(look.hat() == null ? null : Cosmetics.item(Cosmetics.HAT, look.hat()), face == null ? null : Cosmetics.item(Cosmetics.FACE, face));
        return Cosmetics.peak(over, look.halo() == null ? null : Cosmetics.item(Cosmetics.HALO, look.halo()));
    }

    /** The four corners of every quad, from the plane of the picture into the world (relative to the camera). */
    private static void corners(PoseStack.Pose p, VertexConsumer vc, Titles.Shape s, float dx, float dy, float dz, float rx, float rz, float ux, float uy, float uz) {
        for (int i = 0, at = 0; i < s.quads * 4; i++, at += Titles.Shape.FLOATS) {
            float a = s.corners[at], b = s.corners[at + 1], near = s.corners[at + 2];
            float x = (dx + rx * a + ux * b) * near, y = (dy + uy * b) * near, z = (dz + rz * a + uz * b) * near;
            // lit from straight above: the picture keeps its own colours, day or night
            //#if MC >= 1.21
            vc.addVertex(p, x, y, z).setColor(s.colors[i]).setUv(s.corners[at + 3], s.corners[at + 4]).setOverlay(OverlayTexture.NO_OVERLAY).setLight(FULL_BRIGHT).setNormal(p, 0, 1, 0);
            //#else
            Vtx.full(vc, p, x, y, z, s.colors[i], s.corners[at + 3], s.corners[at + 4], OverlayTexture.NO_OVERLAY, FULL_BRIGHT, 0, 1, 0);
            //#endif
        }
    }

    private static RenderType type(Titles.Sheet sheet) {
        boolean inPolish = sheet.texture.endsWith("pl");
        RenderType known = inPolish ? polish : english;
        if (known != null) return known;
        Identifier texture = Identifier.fromNamespaceAndPath("hammerclient", "textures/" + sheet.texture + ".png");
        //#if MC >= 1.21.11
        RenderType type = RenderTypes.entityTranslucent(texture);
        //#else
        RenderType type = RenderType.entityTranslucent(texture);
        //#endif
        if (inPolish) polish = type;
        else english = type;
        return type;
    }
}
