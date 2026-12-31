package pl.hammershop.client.fabric;

import com.mojang.authlib.GameProfile;
import com.mojang.blaze3d.systems.RenderSystem;
import net.minecraft.client.Minecraft;
import net.minecraft.client.multiplayer.ClientLevel;
import net.minecraft.client.player.AbstractClientPlayer;
import net.minecraft.client.player.LocalPlayer;
import net.minecraft.client.player.RemotePlayer;
import net.minecraft.network.syncher.SynchedEntityData;
import net.minecraft.world.InteractionHand;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.entity.EntityType;
import net.minecraft.world.entity.EquipmentSlot;
import net.minecraft.world.entity.LivingEntity;
import net.minecraft.world.entity.player.Player;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.level.ClipContext;
import net.minecraft.world.phys.HitResult;
import net.minecraft.world.phys.Vec3;
import pl.hammershop.client.core.Replay;
import pl.hammershop.client.fabric.mixin.SynchedDataAccessor;
//#if MC >= 1.19.4
import pl.hammershop.client.fabric.mixin.WalkAnimationAccessor;
//#endif

import java.util.ArrayList;
import java.util.HashMap;
import java.util.IdentityHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * „Powtórki” on the game's side: every tick the numbers of whoever is around, and in a replay figures that stand where they stood. The figures are
 * entities the world never gets – they are only handed to whoever draws it ({@link #drawn}), so nothing ticks them, bumps into them, hits them or
 * tells the server of them.
 */
public final class ReplayFigures implements Replay.Stage {
    static final ReplayFigures INSTANCE = new ReplayFigures();
    /** Stay as they are now: they hang or are only shown – or cannot be made again (the block that falls, whose hook it is). */
    private static final Set<String> LEFT_ALONE = Set.of("item_frame", "glow_item_frame", "painting", "leash_knot", "text_display", "item_display", "block_display", "interaction", "marker", "lightning_bolt",
        "ender_dragon");
    private static final Set<String> NOT_SHOWN = Set.of("fishing_bobber", "falling_block", "experience_orb");

    private static volatile List<Entity> figures; // null: no replay
    private final Map<Integer, Seen> seen = new HashMap<>();
    private static final Map<EntityType<?>, Integer> KINDS = new IdentityHashMap<>();
    private Object seenIn;
    private int sweep;

    private ReplayFigures() {
    }

    /** What was written down of this one last: while nothing changed the same objects go on. */
    private static final class Seen {
        ItemStack[] worn;
        Object hand;
        Object[] gear;
        Object[] raw;
        List<?> data;
        int tick;
        String name;
    }

    /** 0: written down, 1: left as it is, 2: not shown in a replay. */
    private static int kind(Entity e) {
        Integer k = KINDS.get(e.getType());
        if (k == null) {
            String id = FabricPlatform.entityType(e).replaceFirst("^minecraft:", "");
            KINDS.put(e.getType(), k = LEFT_ALONE.contains(id) ? 1 : NOT_SHOWN.contains(id) ? 2 : 0);
        }
        return k;
    }

    // ───────────── writing down ─────────────

    @Override
    public Object world() {
        ClientLevel level = Minecraft.getInstance().level;
        return level == null ? "" : level;
    }

    @Override
    public void look(Replay.Pen pen) {
        Minecraft mc = Minecraft.getInstance();
        LocalPlayer me = mc.player;
        ClientLevel level = mc.level;
        if (me == null || level == null || me.isSpectator()) return;
        if (seenIn != level) {
            seen.clear();
            seenIn = level;
        }
        sweep++;
        write(pen, me, true);
        double far = Replay.RANGE * Replay.RANGE;
        for (AbstractClientPlayer p : level.players()) if (p != me && !p.isSpectator() && p.distanceToSqr(me) < far) write(pen, p, false);
        // whoever is close first: in the middle of a farm the fight still has its zombie
        double near = Replay.NEAR * Replay.NEAR;
        int n = 0;
        for (int round = 0; round < 2 && n < Replay.MOST; round++) {
            for (Entity e : ((LevelEntities) level).hammer$real()) {
                if (e instanceof Player || kind(e) != 0) continue;
                double away = e.distanceToSqr(me);
                if (round == 0 ? away >= near : away < near || away >= far) continue;
                write(pen, e, false);
                if (++n >= Replay.MOST) break;
            }
        }
        if (sweep % 100 == 0) seen.values().removeIf(s -> sweep - s.tick > 40);
    }

    private void write(Replay.Pen pen, Entity e, boolean self) {
        double[] v = new double[Replay.NUMBERS];
        v[Replay.X] = e.getX();
        v[Replay.Y] = e.getY();
        v[Replay.Z] = e.getZ();
        //#if MC >= 1.17
        v[Replay.YAW] = e.getYRot();
        v[Replay.PITCH] = e.getXRot();
        //#else
        v[Replay.YAW] = e.yRot;
        v[Replay.PITCH] = e.xRot;
        //#endif
        v[Replay.AGE] = e.tickCount;
        v[Replay.EYES] = e.getEyeHeight();
        Seen s = seen.computeIfAbsent(e.getId(), k -> new Seen());
        s.tick = sweep;
        if (e instanceof LivingEntity l) {
            v[Replay.BODY] = l.yBodyRot;
            v[Replay.HEAD] = l.yHeadRot;
            //#if MC >= 1.19.4
            v[Replay.WALK] = ((WalkAnimationAccessor) l.walkAnimation).getHammerPosition();
            v[Replay.PACE] = ((WalkAnimationAccessor) l.walkAnimation).getHammerSpeed();
            //#else
            v[Replay.WALK] = l.animationPosition;
            v[Replay.PACE] = l.animationSpeed;
            //#endif
            //#if MC >= 26.3
            v[Replay.SWING] = l.getSwingAnimation(1f);
            Object hand = l.getCurrentSwing();
            //#else
            v[Replay.SWING] = l.attackAnim;
            Object hand = l.swingingArm;
            //#endif
            v[Replay.HURT] = l.hurtTime;
            v[Replay.DEATH] = l.deathTime;
            v[Replay.SWIM] = l.getSwimAmount(1f);
            v[Replay.USE] = l.isUsingItem() ? l.getUseItemRemainingTicks() : 0;
            EquipmentSlot[] slots = EquipmentSlot.values();
            boolean same = s.worn != null && s.hand == hand;
            if (s.worn == null) s.worn = new ItemStack[slots.length];
            for (int i = 0; i < slots.length; i++) {
                ItemStack now = l.getItemBySlot(slots[i]);
                if (s.worn[i] == now) continue;
                s.worn[i] = now;
                same = false;
            }
            if (!same) {
                s.hand = hand;
                s.gear = new Object[slots.length + 1];
                for (int i = 0; i < slots.length; i++) s.gear[i] = s.worn[i].copy();
                s.gear[slots.length] = hand;
            }
        }
        data(s, e.getEntityData());
        Object kind = e instanceof AbstractClientPlayer p ? p.getGameProfile() : e.getType();
        if (s.name == null) s.name = e instanceof Player ? e.getName().getString() : e.getDisplayName().getString();
        pen.write(e.getId(), kind, s.name, self, e instanceof Player, v, s.data, s.gear);
    }

    /** The entity's state as the server words it (sneaking, burning, how it holds a bow, a sheep's colour …) – copied only when something in it changed. */
    private static void data(Seen s, SynchedEntityData d) {
        //#if MC >= 1.20.5
        SynchedEntityData.DataItem<?>[] items = ((SynchedDataAccessor) d).getHammerItems();
        int n = items.length;
        //#elif MC >= 1.17
        var items = ((SynchedDataAccessor) d).getHammerItems().values().toArray(new SynchedEntityData.DataItem<?>[0]);
        int n = items.length;
        //#else
        SynchedEntityData.DataItem<?>[] items = ((SynchedDataAccessor) d).getHammerItems().values().toArray(new SynchedEntityData.DataItem<?>[0]);
        int n = items.length;
        //#endif
        boolean same = s.raw != null && s.raw.length == n;
        if (!same) s.raw = new Object[n];
        for (int i = 0; i < n; i++) {
            Object v = items[i] == null ? null : items[i].getValue();
            if (same && (s.raw[i] == v || v != null && v.equals(s.raw[i]))) continue;
            s.raw[i] = v;
            same = false;
        }
        if (same) return;
        //#if MC >= 1.19.3
        List<SynchedEntityData.DataValue<?>> all = new ArrayList<>(n);
        for (SynchedEntityData.DataItem<?> i : items) if (i != null) all.add(i.value());
        s.data = all;
        //#else
        List<SynchedEntityData.DataItem<?>> all = new ArrayList<>(n);
        for (SynchedEntityData.DataItem<?> i : items) if (i != null) all.add(i.copy());
        s.data = all;
        //#endif
    }

    // ───────────── the figures ─────────────

    /** What a figure stands like now, for {@link #refresh}. */
    private static final class Stand {
        double[] v = new double[Replay.NUMBERS];
        Object data, gear;
    }

    private int number = -1_000_000;
    private final Map<Entity, Stand> stands = new IdentityHashMap<>();

    @Override
    public Object figure(Replay.Body b) {
        ClientLevel level = Minecraft.getInstance().level;
        if (level == null) return null;
        try {
            Entity e;
            if (b.kind instanceof GameProfile who) e = new Figure(level, who, b.self);
            //#if MC >= 1.21.2
            else e = ((EntityType<?>) b.kind).create(level, net.minecraft.world.entity.EntitySpawnReason.LOAD);
            //#else
            else e = ((EntityType<?>) b.kind).create(level);
            //#endif
            if (e != null) {
                e.setId(--number); // (never one of the server's)
                stands.put(e, new Stand());
            }
            return e;
        } catch (RuntimeException | LinkageError x) {
            return null; // (a mod's creature that wants more than that: the replay goes on without it)
        }
    }

    @Override
    @SuppressWarnings("unchecked")
    public void pose(Object figure, double[] v, Object data, Object gear) {
        Entity e = (Entity) figure;
        Stand s = stands.computeIfAbsent(e, k -> new Stand());
        System.arraycopy(v, 0, s.v, 0, Replay.NUMBERS);
        if (gear != null && s.gear != gear && e instanceof LivingEntity l) {
            s.gear = gear;
            Object[] g = (Object[]) gear;
            EquipmentSlot[] slots = EquipmentSlot.values();
            for (int i = 0; i < slots.length && i < g.length - 1; i++) if (g[i] instanceof ItemStack stack) wear(l, slots[i], stack);
            //#if MC >= 26.3
            if (l instanceof Figure f) f.swing = (LivingEntity.SwingDescription) g[g.length - 1];
            //#else
            if (g[g.length - 1] instanceof InteractionHand hand) l.swingingArm = hand;
            //#endif
        }
        if (data != null && s.data != data) {
            s.data = data;
            e.getEntityData().assignValues((List) data);
        }
        double x = v[Replay.X], y = v[Replay.Y], z = v[Replay.Z];
        e.setPos(x, y, z);
        e.xo = e.xOld = x;
        e.yo = e.yOld = y;
        e.zo = e.zOld = z;
        float yaw = (float) v[Replay.YAW], pitch = (float) v[Replay.PITCH];
        //#if MC >= 1.17
        e.setYRot(yaw);
        e.setXRot(pitch);
        //#else
        e.yRot = yaw;
        e.xRot = pitch;
        //#endif
        e.yRotO = yaw;
        e.xRotO = pitch;
        e.tickCount = (int) v[Replay.AGE];
        if (e instanceof LivingEntity l) {
            l.yBodyRot = l.yBodyRotO = (float) v[Replay.BODY];
            l.yHeadRot = l.yHeadRotO = (float) v[Replay.HEAD];
            //#if MC < 26.3
            l.attackAnim = l.oAttackAnim = (float) v[Replay.SWING];
            l.swinging = v[Replay.SWING] > 0;
            //#endif
            l.hurtTime = (int) v[Replay.HURT];
            l.hurtDuration = 10;
        }
        if (e instanceof Figure f) f.stand(v);
    }

    /** (A mob may refuse a thing its kind does not wear – the figure then goes without.) */
    private static void wear(LivingEntity l, EquipmentSlot slot, ItemStack stack) {
        try {
            l.setItemSlot(slot, stack.copy());
        } catch (RuntimeException e) {
            // stays as it is
        }
    }

    /**
     * Two of the game's numbers run on between two ticks by themselves (the steps, falling over): counted back by that much here, so a slow
     * replay does not shiver.
     */
    private void refresh(float partial) {
        List<Entity> now = figures;
        if (now == null) return;
        for (Entity e : now) {
            Stand s = stands.get(e);
            if (s == null || !(e instanceof LivingEntity l)) continue;
            double pace = s.v[Replay.PACE], walk = s.v[Replay.WALK] + pace * (1 - partial);
            //#if MC >= 1.19.4
            WalkAnimationAccessor w = (WalkAnimationAccessor) l.walkAnimation;
            w.setHammerSpeed((float) pace);
            w.setHammerSpeedOld((float) pace);
            w.setHammerPosition((float) walk);
            //#else
            l.animationSpeed = l.animationSpeedOld = (float) pace;
            l.animationPosition = (float) walk;
            //#endif
            double death = s.v[Replay.DEATH];
            l.deathTime = death <= 0 ? 0 : Math.max(1, (int) Math.round(death - partial));
        }
    }

    @Override
    public void show(List<Object> all) {
        if (all == null) {
            figures = null;
            stands.clear();
            return;
        }
        List<Entity> now = new ArrayList<>(all.size());
        for (Object o : all) now.add((Entity) o);
        figures = List.copyOf(now);
    }

    @Override
    public boolean clear(double x, double y, double z, double tx, double ty, double tz) {
        Minecraft mc = Minecraft.getInstance();
        if (mc.level == null || mc.player == null) return false;
        return mc.level.clip(new ClipContext(new Vec3(x, y, z), new Vec3(tx, ty, tz), ClipContext.Block.VISUAL, ClipContext.Fluid.NONE, mc.player)).getType() == HitResult.Type.MISS;
    }

    // ───────────── what is drawn ─────────────

    public static boolean on() {
        return figures != null;
    }

    /** Instead of the entities of the world: the figures, and what only hangs there. Asked from other threads too (mods that work out what is hidden). */
    public static Iterable<Entity> drawn(Iterable<Entity> real) {
        List<Entity> now = figures;
        if (now == null) return real;
        if (RenderSystem.isOnRenderThread()) INSTANCE.refresh(partial());
        List<Entity> all = new ArrayList<>(now.size() + 32);
        for (Entity e : real) if (!(e instanceof Player) && kind(e) == 1) all.add(e);
        all.addAll(now);
        return all;
    }

    private static float partial() {
        Minecraft mc = Minecraft.getInstance();
        //#if MC >= 1.21.2
        return mc.getDeltaTracker().getGameTimeDeltaPartialTick(false);
        //#elif MC >= 1.21
        return mc.getTimer().getGameTimeDeltaPartialTick(false);
        //#else
        return mc.getFrameTime();
        //#endif
    }

    /** The players whose names, titles and wings are drawn now: the figures in a replay, else the world's. */
    static List<? extends AbstractClientPlayer> players(ClientLevel level) {
        List<Entity> now = figures;
        if (now == null) return level.players();
        List<AbstractClientPlayer> out = new ArrayList<>();
        for (Entity e : now) if (e instanceof AbstractClientPlayer p) out.add(p);
        return out;
    }

    /** The entity with this number – a figure's, while a replay shows them. */
    static Entity byId(ClientLevel level, int id) {
        List<Entity> now = figures;
        if (now != null && id < 0) for (Entity e : now) if (e.getId() == id) return e;
        return level.getEntity(id);
    }

    /** This is the player – or the player's own figure in a replay. */
    static boolean me(Entity e) {
        return e == Minecraft.getInstance().player || e instanceof Figure f && f.self;
    }

    static boolean figure(Entity e) {
        return e instanceof Figure;
    }

    /** The world's entities as they are, whatever a replay shows. */
    public interface LevelEntities {
        Iterable<Entity> hammer$real();
    }

    /** A player of a replay: their own profile (so their own skin and everything worn), and the few numbers the game would work out by ticking. */
    static final class Figure extends RemotePlayer {
        final boolean self;
        private float swims, swings;
        private boolean uses;
        //#if MC >= 26.3
        LivingEntity.SwingDescription swing;
        //#endif

        Figure(ClientLevel level, GameProfile who, boolean self) {
            //#if MC >= 1.19.1 && MC < 1.19.3
            super(level, who, null);
            //#else
            super(level, who);
            //#endif
            this.self = self;
        }

        void stand(double[] v) {
            swims = (float) v[Replay.SWIM];
            swings = (float) v[Replay.SWING];
            uses = v[Replay.USE] > 0;
            if (uses) useItemRemaining = (int) v[Replay.USE];
            //#if MC >= 1.21.9
            avatarState().tick(position(), Vec3.ZERO);
            //#else
            xCloak = xCloakO = getX();
            yCloak = yCloakO = getY();
            zCloak = zCloakO = getZ();
            //#endif
            //#if MC >= 1.21.2
            elytraAnimationState.tick();
            //#endif
        }

        @Override
        public float getSwimAmount(float partial) {
            return swims;
        }

        //#if MC >= 26.3
        @Override
        public float getSwingAnimation(float partial) {
            return swings;
        }

        @Override
        public LivingEntity.SwingDescription getCurrentSwing() {
            return swings > 0 ? swing : null;
        }

        //#else
        @Override
        public float getAttackAnim(float partial) {
            return swings;
        }

        //#endif
        @Override
        public boolean isSpectator() {
            return false;
        }

        @Override
        public void tick() {
            // (nobody ticks it: it is not in the world)
        }
    }
}
