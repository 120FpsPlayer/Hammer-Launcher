package pl.hammershop.client.fabric;

import pl.hammershop.client.fabric.mixin.ChatAccessor;

import com.mojang.blaze3d.platform.InputConstants;
import com.mojang.blaze3d.platform.Window;
import net.fabricmc.loader.api.FabricLoader;
import net.minecraft.client.CameraType;
import net.minecraft.client.KeyMapping;
import net.minecraft.client.Minecraft;
import net.minecraft.client.Options;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.screens.PauseScreen;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.gui.screens.TitleScreen;
import net.minecraft.client.gui.screens.multiplayer.JoinMultiplayerScreen;
import net.minecraft.client.gui.screens.options.OptionsScreen;
import net.minecraft.client.gui.screens.options.controls.KeyBindsScreen;
import net.minecraft.client.gui.screens.worldselection.SelectWorldScreen;
import net.minecraft.client.multiplayer.ClientLevel;
import net.minecraft.client.multiplayer.PlayerInfo;
import net.minecraft.client.player.LocalPlayer;
import net.minecraft.client.resources.sounds.SimpleSoundInstance;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.network.chat.Component;
import net.minecraft.resources.Identifier;
import net.minecraft.sounds.SoundEvents;
//#if MC < 26.3
import net.minecraft.util.Util;
//#endif
import net.minecraft.world.effect.MobEffect;
import net.minecraft.world.effect.MobEffectInstance;
import net.minecraft.world.entity.EquipmentSlot;
import net.minecraft.world.entity.LivingEntity;
import net.minecraft.world.entity.player.Player;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.level.LightLayer;
import net.minecraft.world.phys.BlockHitResult;
import net.minecraft.world.phys.HitResult;
import pl.hammershop.client.Hammer;
import pl.hammershop.client.api.Game;
import pl.hammershop.client.api.Keys;
import pl.hammershop.client.api.Platform;
import pl.hammershop.client.core.ChatWaypoints;
import pl.hammershop.client.module.feature.Tweaks;
import pl.hammershop.client.core.Log;
//#if MC >= 1.19
import pl.hammershop.client.fabric.mixin.OptionAccessor;
//#endif
import pl.hammershop.client.screens.HudEditorScreen;
import pl.hammershop.client.screens.MainMenuScreen;
import pl.hammershop.client.ui.UiScreen;

import java.nio.file.Path;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
//#if MC >= 26.1
import net.fabricmc.fabric.api.client.keymapping.v1.KeyMappingHelper;
//#else
import net.fabricmc.fabric.api.client.keybinding.v1.KeyBindingHelper;
//#endif

/** Hammer Client's link to the game: the {@link Platform} and {@link Game} of this Minecraft version, and the hooks the mixins call. */
public final class FabricPlatform implements Platform, Game {
    public static final FabricPlatform INSTANCE = new FabricPlatform();
    static final Map<String, KeyMapping> KEYS = new LinkedHashMap<>();
    static final GfxImpl GFX = new GfxImpl();
    private static boolean readingRealTime;
    private static boolean ready;

    /** Hammer Client runs (it started and did not fail). */
    static boolean ready() {
        return ready;
    }
    private static boolean failed;
    private static long pauseDrawn;
    private static boolean menuBroken;
    private static int ticks;

    private FabricPlatform() {
    }

    private static Minecraft mc() {
        return Minecraft.getInstance();
    }

    // ───────────── start ─────────────

    /** Called while the game starts (before its options are read), so the keys show up in Controls. */
    static void registerKeys() {
        //#if MC >= 1.21.9
        KeyMapping.Category category = KeyMapping.Category.register(Identifier.fromNamespaceAndPath("hammerclient", "main"));
        //#else
        String category = "category.hammerclient";
        //#endif
        for (Keys k : Keys.values()) {
            KeyMapping mapping = new KeyMapping("key.hammerclient." + k.id, InputConstants.Type.KEYSYM, defaultKey(k), category);
            //#if MC >= 26.1
            KeyMappingHelper.registerKeyMapping(mapping);
            //#else
            KeyBindingHelper.registerKeyBinding(mapping);
            //#endif
            KEYS.put(k.id, mapping);
        }
    }

    /** Key codes differ between game versions (26.3 moved from GLFW to SDL numbering), so the game's own constants are used. */
    private static int defaultKey(Keys k) {
        return switch (k) {
            case MENU -> InputConstants.KEY_RSHIFT;
            case ZOOM -> InputConstants.KEY_C;
            case FREELOOK -> InputConstants.KEY_LALT;
            case WAYPOINTS -> InputConstants.KEY_B;
            case EMOTES -> InputConstants.KEY_H;
            case AUTOWALK -> InputConstants.KEY_Y;
            case MAP -> InputConstants.KEY_M;
            case PHOTO -> InputConstants.KEY_F6;
            case SESSION -> InputConstants.KEY_J;
            case TODO -> InputConstants.KEY_K;
            case DUO -> InputConstants.KEY_U;
            case REACTIONS -> InputConstants.KEY_Z;
            case SPRAY -> InputConstants.KEY_V;
            case CHAT -> InputConstants.KEY_N;
            case PING -> InputConstants.KEY_X;
            case CLIP -> InputConstants.KEY_F8;
            case MEASURE -> InputConstants.KEY_I;
            case REPLAY -> InputConstants.KEY_F9;
            case PLAN_UP -> InputConstants.KEY_PAGEUP;
            case PLAN_DOWN -> InputConstants.KEY_PAGEDOWN;
            case MUSIC_PLAY -> InputConstants.KEY_PERIOD;
            case MUSIC_NEXT -> InputConstants.KEY_RIGHT;
            case MUSIC_PREVIOUS -> InputConstants.KEY_LEFT;
            case MUSIC_LOUDER -> InputConstants.KEY_UP;
            case MUSIC_QUIETER -> InputConstants.KEY_DOWN;
            default -> InputConstants.UNKNOWN.getValue();
        };
    }

    /** Hammer Client starts on first use, once the game has its options. If that fails the game simply runs without it. */
    static boolean ok() {
        if (ready) return true;
        if (failed) return false;
        Minecraft mc = mc();
        if (mc == null || mc.options == null) return false;
        loadHookedClasses();
        try {
            Hammer.init(INSTANCE);
            Runtime.getRuntime().addShutdownHook(new Thread(Hammer::shutdown, "Hammer Client"));
            ready = true;
        } catch (Throwable t) {
            failed = true;
            Log.warn("Nie udało się uruchomić Hammer Client – gra działa dalej bez niego", t);
        }
        return ready;
    }

    /**
     * Some of our hooks sit in classes the game only loads when you join a world. Touching those classes at start
     * makes a hook that does not fit this game version fail right away – where the automatic tests of every
     * supported version see it – instead of in the middle of joining a server.
     */
    static void loadHookedClasses() {
        Class<?>[] hooked = {
            PauseScreen.class, net.minecraft.client.multiplayer.MultiPlayerGameMode.class, net.minecraft.client.multiplayer.ClientPacketListener.class,
            ClientLevel.class, net.minecraft.world.level.Level.class, LocalPlayer.class, net.minecraft.client.Camera.class,
            net.minecraft.client.player.AbstractClientPlayer.class, net.minecraft.client.gui.components.PlayerTabOverlay.class,
            net.minecraft.client.gui.components.ChatComponent.class, net.minecraft.client.renderer.ScreenEffectRenderer.class,
            //#if MC >= 26.3
            net.minecraft.client.ClientClockManager.ClientClockInstance.class,
            //#elif MC >= 26.1
            net.minecraft.client.ClientClockManager.class,
            //#else
            ClientLevel.ClientLevelData.class,
            //#endif
        };
        if (hooked.length == 0) throw new IllegalStateException();
    }

    // ───────────── hooks (called by the mixins) ─────────────

    // ───────────── 1.7 animations, item physics, sound volumes ─────────────

    public static final int OLD_NO_DIP = 1, OLD_SWITCH = 2, OLD_SNEAK = 4;
    //#if MC >= 1.20.5
    private static final org.joml.Matrix4f PHYSICS = new org.joml.Matrix4f();
    //#endif

    /** Which 1.7 animations are on (bits {@link #OLD_NO_DIP}, {@link #OLD_SWITCH}, {@link #OLD_SNEAK}); 0 = none. */
    public static int oldHands() {
        return ready ? Hammer.oldAnimations() : 0;
    }

    /**
     * Item physics: places a dropped item before the game draws it – still (no bobbing, no turning; `seed` picks its
     * own direction) and, when `flat` (an item drawn as a flat picture), lying on the ground.
     */
    public static void itemPhysics(com.mojang.blaze3d.vertex.PoseStack pose, boolean flat, float seed) {
        if (!ready) return;
        int mode = Hammer.itemPhysics();
        if (mode == 0) return;
        boolean lie = flat && (mode & 2) != 0;
        if ((mode & 1) == 0 && !lie) return;
        pose.popPose(); // back to where the game started this item, before its bobbing and turning
        pose.pushPose();
        //#if MC >= 1.20.5
        pose.mulPose(PHYSICS.identity().rotationY(seed));
        //#else
        Poses.rotateY(pose, seed);
        //#endif
        if (lie) {
            pose.translate(0f, 0.02f, 0f);
            //#if MC >= 1.20.5
            pose.mulPose(PHYSICS.identity().rotationX((float) (-Math.PI / 2)));
            //#else
            Poses.rotateX(pose, (float) (-Math.PI / 2));
            //#endif
        } else {
            pose.translate(0f, flat ? 0.125f : -0.0625f, 0f); // its lowest point on the ground
        }
    }

    //#if MC >= 1.21.8
    private static net.minecraft.client.renderer.PostChain blurChain;
    private static boolean blurFailed;
    //#endif

    /**
     * Motion blur, called right after the game drew the world and the hand (before the HUD): our post effect mixes this
     * frame with the earlier ones it keeps in a persistent target. One effect file per strength step.
     */
    public static void motionBlur() {
        //#if MC >= 1.21.8
        Minecraft mc = Minecraft.getInstance();
        int level = ready && mc.level != null ? Hammer.motionBlur() : -1;
        if (level < 0 || blurFailed) {
            if (blurChain != null) forgetFrames(blurChain); // so turning it on again starts clean
            blurChain = null;
            return;
        }
        net.minecraft.client.renderer.PostChain chain = mc.getShaderManager().getPostChain(
                Identifier.fromNamespaceAndPath("hammerclient", "motion_blur_" + (level + 1)), net.minecraft.client.renderer.LevelTargetBundle.MAIN_TARGETS);
        if (chain == null) {
            blurFailed = true; // the game logged why; the effect stays off until the next start
            return;
        }
        if (chain != blurChain && blurChain != null) forgetFrames(blurChain);
        blurChain = chain;
        //#if MC >= 26.2
        com.mojang.blaze3d.pipeline.RenderTarget main = mc.gameRenderer.mainRenderTarget();
        //#else
        com.mojang.blaze3d.pipeline.RenderTarget main = mc.getMainRenderTarget();
        //#endif
        try {
            chain.process(main, ((pl.hammershop.client.fabric.mixin.GameRendererAccessor) mc.gameRenderer).hammer$resourcePool());
        } catch (RuntimeException e) {
            blurFailed = true;
            pl.hammershop.client.core.Log.info("Motion blur turned off: " + e);
        }
        //#endif
    }

    private static int photoFilter;
    //#if MC >= 1.21.8
    private static boolean photoFailed;
    //#endif

    /**
     * Photo mode's colour filter, called at the same place as motion blur (world and hand drawn, HUD and screens not
     * yet): one small post effect per filter that runs the picture through a colour matrix (PhotoMode.look).
     */
    public static void photoFilterPass() {
        //#if MC >= 1.21.8
        Minecraft mc = Minecraft.getInstance();
        colorGradePass(mc);
        if (!ready || photoFilter <= 0 || photoFailed || mc.level == null) return;
        net.minecraft.client.renderer.PostChain chain = mc.getShaderManager().getPostChain(
                Identifier.fromNamespaceAndPath("hammerclient", pl.hammershop.client.core.PhotoMode.FILTERS[photoFilter]),
                net.minecraft.client.renderer.LevelTargetBundle.MAIN_TARGETS);
        if (chain == null) {
            photoFailed = true; // the game logged why; photo mode goes on without filters
            return;
        }
        //#if MC >= 26.2
        com.mojang.blaze3d.pipeline.RenderTarget main = mc.gameRenderer.mainRenderTarget();
        //#else
        com.mojang.blaze3d.pipeline.RenderTarget main = mc.getMainRenderTarget();
        //#endif
        try {
            chain.process(main, ((pl.hammershop.client.fabric.mixin.GameRendererAccessor) mc.gameRenderer).hammer$resourcePool());
        } catch (RuntimeException e) {
            photoFailed = true;
            pl.hammershop.client.core.Log.info("Photo filters turned off: " + e);
        }
        //#else
        // the same colours with a pass of our own (ColorPass)
        if (!ready || Minecraft.getInstance().level == null) return;
        String effect = pl.hammershop.client.core.ColorGrade.active();
        if (effect != null) ColorPass.draw(pl.hammershop.client.core.ColorGrade.byName(effect));
        int saturation = pl.hammershop.client.core.ColorGrade.saturation();
        if (saturation != 100) ColorPass.draw(pl.hammershop.client.core.ColorGrade.saturation(saturation));
        if (photoFilter > 0) ColorPass.draw(pl.hammershop.client.core.ColorGrade.of(pl.hammershop.client.core.PhotoMode.look(photoFilter)));
        //#endif
    }

    //#if MC >= 1.21.8
    private static boolean gradeFailed;

    /**
     * „Filtr kolorów” (and the filter of a mood): the world's picture through a colour look, before photo mode's own
     * filter – one small post effect per look and strength (ColorGrade).
     */
    private static void colorGradePass(Minecraft mc) {
        gradeEffect(mc, pl.hammershop.client.core.ColorGrade.active());
        int saturation = pl.hammershop.client.core.ColorGrade.saturation(); // „Nasycenie kolorów”, over the filter
        if (saturation != 100) gradeEffect(mc, pl.hammershop.client.core.ColorGrade.satEffect(saturation));
    }

    private static void gradeEffect(Minecraft mc, String effect) {
        if (!ready || effect == null || gradeFailed || mc.level == null) return;
        net.minecraft.client.renderer.PostChain chain = mc.getShaderManager().getPostChain(
                Identifier.fromNamespaceAndPath("hammerclient", effect), net.minecraft.client.renderer.LevelTargetBundle.MAIN_TARGETS);
        if (chain == null) {
            gradeFailed = true; // the game logged why; the filter stays off until the next start
            return;
        }
        //#if MC >= 26.2
        com.mojang.blaze3d.pipeline.RenderTarget main = mc.gameRenderer.mainRenderTarget();
        //#else
        com.mojang.blaze3d.pipeline.RenderTarget main = mc.getMainRenderTarget();
        //#endif
        try {
            chain.process(main, ((pl.hammershop.client.fabric.mixin.GameRendererAccessor) mc.gameRenderer).hammer$resourcePool());
        } catch (RuntimeException e) {
            gradeFailed = true;
            pl.hammershop.client.core.Log.info("Colour filter turned off: " + e);
        }
    }

    /** Drops the frames a post effect kept, so it starts again from the next frame. */
    private static void forgetFrames(net.minecraft.client.renderer.PostChain chain) {
        //#if MC >= 26.3
        chain.closePersistentTargets();
        //#else
        var kept = ((pl.hammershop.client.fabric.mixin.PostChainAccessor) chain).hammer$persistentTargets();
        kept.values().forEach(com.mojang.blaze3d.pipeline.RenderTarget::destroyBuffers);
        kept.clear();
        //#endif
    }
    //#endif

    /** How loud this sound is played compared with the game (the Sounds module), 1 = as the game says. */
    public static float soundVolume(net.minecraft.client.resources.sounds.SoundInstance sound) {
        if (!ready || sound == null) return 1f;
        try {
            //#if MC >= 1.21.11
            String path = sound.getIdentifier().getPath();
            //#else
            String path = sound.getLocation().getPath();
            //#endif
            return Hammer.soundVolume(path, sound.getSource().getName());
        } catch (RuntimeException e) {
            return 1f;
        }
    }

    /** Streamer mode hides coordinates: F3 then shows as little as with the server's reduced debug info. */
    public static boolean streamerHidesCoords() {
        return ready && Hammer.streamerCoords();
    }

    /** Reduced debug info as the server or the game's option asks – without streamer mode (hitboxes follow only this). */
    public static boolean reducedInfoByGame() {
        Minecraft mc = mc();
        return mc.player != null && mc.player.isReducedDebugInfo() || Opts.reducedDebugInfo(mc.options);
    }

    /** Standing on the ground (a method of its own name only from 1.20). */
    /** The players the tab list shows (before 1.19.3: everybody online). */
    private static java.util.Collection<PlayerInfo> listed(net.minecraft.client.multiplayer.ClientPacketListener connection) {
        //#if MC >= 1.19.3
        return connection.getListedOnlinePlayers();
        //#else
        return connection.getOnlinePlayers();
        //#endif
    }

    /** An effect without an end (1.19.4+; older versions had none). */
    private static boolean infinite(net.minecraft.world.effect.MobEffectInstance e) {
        //#if MC >= 1.19.4
        return e.isInfiniteDuration();
        //#else
        return false;
        //#endif
    }

    /** The signed-in account's id (User had no getProfileId before 1.19). */
    private static java.util.UUID userId() {
        //#if MC >= 1.19
        return mc().getUser().getProfileId();
        //#else
        return mc().getUser().getGameProfile().getId();
        //#endif
    }

    /** Blindness, or (from 1.19) darkness: the sky, the fog and the world look stay the game's own. */
    public static boolean dimmed(net.minecraft.world.entity.LivingEntity e) {
        //#if MC >= 1.19
        return e.hasEffect(net.minecraft.world.effect.MobEffects.BLINDNESS) || e.hasEffect(net.minecraft.world.effect.MobEffects.DARKNESS);
        //#else
        return e.hasEffect(net.minecraft.world.effect.MobEffects.BLINDNESS);
        //#endif
    }

    static boolean grounded(net.minecraft.world.entity.Entity e) {
        //#if MC >= 1.20
        return e.onGround();
        //#else
        return e.isOnGround();
        //#endif
    }

    public static void tick() {
        Runnable open = pendingOpen;
        if (open != null) {
            pendingOpen = null;
            open.run();
        }
        OwnScreens.tick();
        firstFrame();
        if (++looks % 5 == 0) settle();
        windowNote();
        if (!ok()) return;
        ticks++;
        ClassWarmup.tick(mc().level != null);
        String join = pendingJoin;
        if (join != null) {
            pendingJoin = null;
            connect(join);
        }
        pollKeys(true);
        Hammer.tick();
        HitTint.refresh();
        GlintTint.refresh();
        ForgeTextures.tick();
        pl.hammershop.client.core.FarLook.height = mc().getWindow().getHeight();
        pets();
        trails();
        worldEffects();
        fxTick();
        // the chat was closed with a tab chosen: everything again
        if (Hammer.chatFiltered() && !(screen() instanceof net.minecraft.client.gui.screens.ChatScreen)) {
            Hammer.chatTabReset();
            refilterChat();
        }
    }

    // Our keys are read from the keyboard itself. The game hands a key press to only one binding, so a key that is
    // also bound to something else (C is "save hotbar" in creative mode) might never reach ours otherwise.
    private static final Map<String, int[]> KEY_STATE = new HashMap<>(); // id → {down (0/1), ticks a press still waits to be used}
    /** A press nobody asked about is forgotten after this many ticks – it must not fire minutes later (freelook switched to "toggle"). */
    private static final int PRESS_TICKS = 2;
    private static final int KEY_F3 = InputConstants.KEY_F3; // (the game's own number: 292 up to 26.2, another one from 26.3)

    /**
     * Looks at our keys. Called every tick and every frame (a tap between two ticks is still seen), but only a tick
     * counts the waiting press down: at 144 fps the frames alone used up the window before the tick could read the
     * press, so right Shift sometimes did nothing.
     */
    private static void pollKeys(boolean tick) {
        // With F3 held the next key is one of the game's own shortcuts (F3+B hitboxes, F3+C coordinates, F3+G chunk
        // borders…) – not ours.
        boolean free = screen() == null && !physicalDown(KEY_F3);
        for (Map.Entry<String, KeyMapping> e : KEYS.entrySet()) {
            KeyMapping m = e.getValue();
            boolean down = rawKeyDown(e.getKey());
            int[] state = KEY_STATE.computeIfAbsent(e.getKey(), k -> new int[2]);
            if (tick && state[1] > 0) state[1]--;
            // Both ways count as one press: the keyboard itself (a key shared with another binding reaches only one of
            // them through the game) and the game's own click (a tap shorter than a tick is never seen held down).
            boolean clicked = false;
            while (m.consumeClick()) clicked = true;
            boolean typed = onKeyboard(m) && down && state[0] == 0;
            if ((clicked || typed) && free) state[1] = PRESS_TICKS;
            state[0] = down ? 1 : 0;
        }
    }

    private static boolean onKeyboard(KeyMapping mapping) {
        return !mapping.isUnbound() && InputConstants.getKey(mapping.saveString()).getType() == InputConstants.Type.KEYSYM;
    }

    /** The time the game should show: the time changer's pick, or the real one (always the real one for our own HUD). */
    public static long shownTime(long real) {
        return readingRealTime ? real : Hammer.dayTime(real);
    }

    /** The vanilla title screen becomes our main menu (unless the player turned that off). */
    public static Screen swap(Screen screen) {
        if (screen != null && ok()) {
            // the game's multiplayer and options screens become ours (only the game's very own classes)
            try {
                Screen own = OwnScreens.swap(screen);
                if (own != null) return own;
            } catch (Throwable e) {
                Log.warn("Ekran Hammer nie zastąpił ekranu gry", e);
            }
        }
        if (!(screen instanceof TitleScreen) && !(screen == null && mc().level == null)) return screen;
        if (menuBroken || !ok()) return screen;
        UiScreen menu = Hammer.mainMenu();
        return menu == null ? screen : new BridgeScreen(menu);
    }

    private static long polled;

    /** Once for every turn of the game's loop, that is once for every frame – before anything of it is drawn. */
    public static void frame() {
        if (!ready) return;
        long now = System.nanoTime();
        if (now - polled >= 4_000_000) { // (no finger is quicker)
            polled = now;
            pollKeys(false);
        }
        Hammer.frame();
    }

    public static void hud(GuiGraphicsExtractor g) {
        if (!ok() || !hudShown()) return;
        GFX.begin(g);
        try {
            Hammer.renderHud(GFX);
        } finally {
            GFX.end();
        }
    }

    /** Not hidden with F1, not under the debug screen. */
    private static boolean hudShown() {
        Minecraft mc = mc();
        //#if MC >= 26.2
        if (mc.gui.hud.isHidden()) return false;
        //#else
        if (mc.options.hideGui) return false;
        //#endif
        // (not showDebugScreen since 1.21.9: there that is true for anything of F3 that is on – F3+B alone took the whole HUD away)
        //#if MC >= 1.21.11
        if (mc.debugEntries.isOverlayVisible()) return false;
        //#elif MC >= 1.21.9
        if (mc.debugEntries.isF3Visible()) return false;
        //#elif MC >= 1.20.2
        if (mc.getDebugOverlay().showDebugScreen()) return false;
        //#else
        if (mc.options.renderDebug) return false;
        //#endif
        return !(screen() instanceof BridgeScreen b && b.ui instanceof HudEditorScreen); // the editor draws the HUD itself
    }

    /** Gnetum keeps the HUD as a picture of its own and brings it up to date every few frames. */
    private static final boolean HUD_IN_PASSES = net.fabricmc.loader.api.FabricLoader.getInstance().isModLoaded("gnetum");

    //#if MC >= 1.21
    /** Just before the game's HUD, with every frame: what stands at a place in the world, where the HUD itself is drawn less often. */
    public static void marks(GuiGraphicsExtractor g) {
        if (!HUD_IN_PASSES || !ready || !hudShown()) return;
        GFX.begin(g);
        try {
            Hammer.renderMarks(GFX);
        } finally {
            GFX.end();
            //#if MC < 1.21.6
            g.flush(); // (what waits in the game's buffers would be drawn into that mod's picture)
            //#endif
        }
    }
    //#endif

    /** The player list draws a ping: true = we drew the number, the vanilla bars are skipped. */
    public static boolean tabPing(GuiGraphicsExtractor g, int width, int x, int y, int latency) {
        if (!ready || !Hammer.tabPing()) return false;
        GFX.begin(g);
        try {
            return Hammer.renderTabPing(GFX, x, y, width, latency);
        } finally {
            GFX.end();
        }
    }

    private static java.util.UUID profileId(PlayerInfo info) {
        //#if MC >= 1.21.9
        return info.getProfile().id();
        //#else
        return info.getProfile().getId();
        //#endif
    }

    // Account ids as 32 hex digits – asked for every name on the list every frame, so they are kept.
    private static final Map<java.util.UUID, String> HEX = new HashMap<>();

    private static String hex(java.util.UUID id) {
        String s = HEX.get(id);
        if (s == null) {
            if (HEX.size() > 4000) HEX.clear();
            s = id.toString().replace("-", "");
            HEX.put(id, s);
        }
        return s;
    }

    /**
     * The account a player's cape, cosmetics, emotes and Tab badge are kept under: their own id – or, on a server
     * without Microsoft sign-in, which makes the id up from the nickname, the Hammer Launcher account that nickname
     * belongs to (asked in the background, see Accounts).
     */
    private static String account(java.util.UUID id, String name) {
        return id.version() == 4 ? hex(id) : pl.hammershop.client.core.Accounts.of(hex(id), name);
    }

    private static String nameOf(com.mojang.authlib.GameProfile profile) {
        //#if MC >= 1.21.9
        return profile.name();
        //#else
        return profile.getName();
        //#endif
    }

    /** Is this id the player's own – the account's, or the one the server made up for it? */
    private static boolean own(java.util.UUID id) {
        LocalPlayer me = player();
        return id.equals(userId()) || me != null && id.equals(me.getUUID());
    }

    private static final Component[] BADGES = new Component[3];

    /** The hammer (1) or the hammer with a + (2) of the player list: a glyph of our own font, followed by a small gap. */
    private static Component badge(int kind) {
        if (BADGES[kind] == null) {
            Identifier font = Identifier.fromNamespaceAndPath("hammerclient", "badge");
            //#if MC >= 1.21.9
            net.minecraft.network.chat.Style style = net.minecraft.network.chat.Style.EMPTY.withFont(new net.minecraft.network.chat.FontDescription.Resource(font));
            //#else
            net.minecraft.network.chat.Style style = net.minecraft.network.chat.Style.EMPTY.withFont(font);
            //#endif
            //#if MC >= 1.19
            BADGES[kind] = Component.literal(kind == 2 ? "\uE001 " : "\uE000 ").withStyle(style.withColor(net.minecraft.ChatFormatting.WHITE));
            //#else
            // No „space” font provider before 1.19 (build.gradle leaves it out): the gap is a space of the game's font.
            BADGES[kind] = Component.empty().append(Component.literal(kind == 2 ? "\uE001" : "\uE000").withStyle(style.withColor(net.minecraft.ChatFormatting.WHITE))).append(Component.literal(" "));
            //#endif
        }
        return BADGES[kind];
    }

    /**
     * A name on the player list (Tab): players on Hammer Client get the logo's hammer in front of it, players with Hammer+ the hammer with a +.
     * Null = leave the name as it is. The game measures and draws the name it gets here, so the column widths fit.
     */
    public static Component tabName(PlayerInfo info, Component name) {
        if (!ready || info == null || name == null) return null;
        try {
            java.util.UUID id = profileId(info);
            if (id == null) return null;
            boolean self = own(id);
            Component shown = name;
            var streamer = Hammer.streamer();
            if (streamer != null && streamer.hideNick()) shown = hideNick(name, streamer.alias());
            String who = self ? hex(id) : account(id, nameOf(info.getProfile()));
            int kind = Hammer.tabBadge(who, self);
            if (!self) {
                Component friend = friendName(shown, who, nameOf(info.getProfile()), false);
                if (friend != null) shown = friend;
            }
            if (kind != 1 && kind != 2) return shown == name ? null : shown;
            // An empty parent, so the name keeps its own colours and the badge its own font.
            return Component.empty().append(badge(kind)).append(shown);
        } catch (RuntimeException e) {
            return null;
        }
    }

    /** „Znajomi na kolorowo”: the name of a friend in the player's colour, a heart before it; null for everybody else. The rest of it (a rank, a team) stays as it is. */
    static Component friendName(Component name, String account, String nick, boolean overHead) {
        if (name == null) return null;
        int rgb = Hammer.friendColor(account, overHead);
        if (rgb < 0) return null;
        int[] at = pl.hammershop.client.module.feature.FriendColor.nick(name.getString(), nick);
        net.minecraft.network.chat.TextColor color = net.minecraft.network.chat.TextColor.fromRgb(rgb);
        Component shown = at == null ? name : restyle(name, at, k -> st -> st.withColor(color));
        if (!pl.hammershop.client.module.Modules.friendColor.heart()) return shown;
        return Component.empty().append(Component.literal("\u2764 ").withStyle(net.minecraft.network.chat.Style.EMPTY.withColor(color))).append(shown);
    }

    /** The name the game is about to write over this player's head – a friend's in colour, else null (NameLiftMixin). */
    public static Component overHead(net.minecraft.client.player.AbstractClientPlayer player, Component name) {
        if (!ready || name == null || player == null || ReplayFigures.me(player)) return null;
        try {
            return friendName(name, accountOf(player), nameOf(player.getGameProfile()), true);
        } catch (RuntimeException e) {
            return null;
        }
    }

    /** The last chat message (as text, before our additions), how many times in a row it came, and its entry in the chat. */
    private static String chatLast;
    private static int chatCount;
    private static Object chatEntry;

    /**
     * A chat message is about to be added: the same message again replaces the one before with "(x2)", "(x3)"…, your
     * nick written by somebody else is lit up (with a short sound), and the time goes in front (clicking it copies the
     * message).
     */
    public static Component chat(Component message, ChatAccessor chat) {
        if (!ready || message == null) return message;
        try {
            return chatLine(message, chat);
        } finally {
            java.util.List<Object> lines = chat == null ? java.util.List.of() : chat.hammerLines();
            chatUnder = lines.isEmpty() ? null : lines.get(0);
        }
    }

    /** The line of the chat right under the newest message (null: none) and how many lines that message took (-1: not known). */
    private static Object chatUnder;
    private static int chatLines = -1;

    /**
     * Takes the newest message's own lines off the chat. Laying all messages out again instead took longer and longer
     * with the long history (16384 lines) on servers that say the same thing over and over. False when they cannot be told.
     */
    private static boolean dropLines(ChatAccessor chat) {
        java.util.List<Object> lines = chat.hammerLines();
        int n = chatLines;
        if (n < 0 || n > lines.size() || (n < lines.size() ? lines.get(n) : null) != chatUnder) return false;
        lines.subList(0, n).clear();
        ((net.minecraft.client.gui.components.ChatComponent) (Object) chat).scrollChat(-n); // (somebody reading further up stays where they are)
        return true;
    }

    private static Component chatLine(Component message, ChatAccessor chat) {
        try {
            String plain = message.getString();
            int count = 1;
            if (Hammer.chatStack() && chat != null && !plain.isBlank() && plain.equals(chatLast)) {
                java.util.List<Object> all = chat.hammerAllMessages();
                if (!all.isEmpty() && all.get(0) == chatEntry) {
                    all.remove(0);
                    if (!dropLines(chat)) chat.hammerRefreshTrimmed();
                    count = chatCount + 1;
                }
            }
            chatLast = plain;
            chatCount = count;
            //#if MC >= 1.19
            if ("screenshot.success".equals(translationKey(message)) && message.getContents() instanceof net.minecraft.network.chat.contents.TranslatableContents tc
                    && tc.getArgs().length > 0 && tc.getArgs()[0] instanceof Component name) shotTaken = name.getString();
            //#else
            if (message instanceof net.minecraft.network.chat.TranslatableComponent tc && "screenshot.success".equals(tc.getKey())
                    && tc.getArgs().length > 0 && tc.getArgs()[0] instanceof Component name) shotTaken = name.getString();
            //#endif
            Component shown = message;
            var streamer = Hammer.streamer();
            boolean hidden = streamer != null && streamer.hideMessages() && pl.hammershop.client.module.feature.StreamerMode.privateMessage(plain, translationKey(message));
            if (hidden) shown = Component.literal("✉ " + Hammer.t("streamer.private")).withStyle(net.minecraft.ChatFormatting.DARK_GRAY, net.minecraft.ChatFormatting.ITALIC);
            int[] at = hidden ? new int[0] : Hammer.chatMentions(plain, mc().getUser().getName());
            if (at.length > 0) {
                int lit = Hammer.chatMentionColor();
                shown = restyle(shown, at, k -> s -> s.withColor(net.minecraft.network.chat.TextColor.fromRgb(lit)).withBold(true));
                if (count == 1 && Hammer.chatMentionSound()) mentionSound();
            }
            if (Hammer.chatWaypoints() && !hidden) {
                java.util.List<ChatWaypoints.Found> found = ChatWaypoints.find(plain);
                if (!found.isEmpty()) {
                    int[] spans = new int[found.size() * 2];
                    for (int k = 0; k < found.size(); k++) {
                        spans[2 * k] = found.get(k).start();
                        spans[2 * k + 1] = found.get(k).end();
                    }
                    shown = restyle(shown, spans, k -> s -> waypointLink(s, found.get(k)));
                }
            }
            if (streamer != null && streamer.hideNick()) shown = hideNick(shown, streamer.alias());
            if (count > 1) shown = Component.empty().append(shown).append(Component.literal(" (x" + count + ")").withStyle(net.minecraft.ChatFormatting.GRAY));
            String prefix = Hammer.chatPrefix();
            if (prefix == null) return shown;
            net.minecraft.network.chat.Style style = net.minecraft.network.chat.Style.EMPTY.withColor(net.minecraft.ChatFormatting.GRAY);
            if (Hammer.chatCopy()) {
                Component hint = Component.literal(Hammer.t("chat.copy_hint"));
                //#if MC >= 1.21.5
                style = style.withClickEvent(new net.minecraft.network.chat.ClickEvent.CopyToClipboard(plain)).withHoverEvent(new net.minecraft.network.chat.HoverEvent.ShowText(hint));
                //#else
                style = style.withClickEvent(new net.minecraft.network.chat.ClickEvent(net.minecraft.network.chat.ClickEvent.Action.COPY_TO_CLIPBOARD, plain))
                        .withHoverEvent(new net.minecraft.network.chat.HoverEvent(net.minecraft.network.chat.HoverEvent.Action.SHOW_TEXT, hint));
                //#endif
            }
            // An empty parent, so the message keeps its own colours and is not clickable itself.
            return Component.empty().append(Component.literal(prefix).withStyle(style)).append(shown);
        } catch (RuntimeException e) {
            return message;
        }
    }

    /** A screenshot was just saved as this file (the game's "Saved screenshot as …" line); null = none. */
    private static String shotTaken;

    /** The message was added: its entry, so the same message next time can take its place. */
    public static void chatAdded(ChatAccessor chat) {
        try {
            java.util.List<Object> all = chat.hammerAllMessages();
            chatEntry = all.isEmpty() ? null : all.get(0);
            java.util.List<Object> lines = chat.hammerLines();
            chatLines = -1;
            if (chatUnder == null) chatLines = lines.size();
            else for (int i = 0; i < lines.size() && i < 200 && chatLines < 0; i++) if (lines.get(i) == chatUnder) chatLines = i;
        } catch (RuntimeException e) {
            chatEntry = null;
        }
        String shot = shotTaken;
        shotTaken = null;
        if (shot != null && ready) pl.hammershop.client.core.ScreenshotShare.taken(Hammer.platform(), shot); // its actions right under it
    }

    /** Coordinates in chat: underlined, and a click adds them as a waypoint (the client runs the command itself). */
    private static net.minecraft.network.chat.Style waypointLink(net.minecraft.network.chat.Style style, ChatWaypoints.Found f) {
        String where = f.x() + " " + f.y() + " " + f.z();
        Component hint = Component.literal(Hammer.t("waypoints.chat_hint") + "\n" + (f.name() == null ? where : f.name() + " – " + where));
        String command = "/" + f.command();
        style = style.withColor(net.minecraft.ChatFormatting.AQUA).withUnderlined(true);
        //#if MC >= 1.21.5
        return style.withClickEvent(new net.minecraft.network.chat.ClickEvent.RunCommand(command)).withHoverEvent(new net.minecraft.network.chat.HoverEvent.ShowText(hint));
        //#else
        return style.withClickEvent(new net.minecraft.network.chat.ClickEvent(net.minecraft.network.chat.ClickEvent.Action.RUN_COMMAND, command))
                .withHoverEvent(new net.minecraft.network.chat.HoverEvent(net.minecraft.network.chat.HoverEvent.Action.SHOW_TEXT, hint));
        //#endif
    }

    /** The translation key of a chat line ("commands.message.display.incoming" for a whisper), or null. */
    private static String translationKey(Component message) {
        //#if MC >= 1.19
        if (message.getContents() instanceof net.minecraft.network.chat.contents.TranslatableContents t) return t.getKey();
        //#else
        if (message instanceof net.minecraft.network.chat.TranslatableComponent t) return t.getKey();
        //#endif
        return null;
    }

    /** The text again with your nick (whole word, any case) replaced by `alias` in every piece, styles kept. */
    static Component hideNick(Component message, String alias) {
        String nick = mc().getUser().getName();
        String plain = message.getString();
        if (pl.hammershop.client.module.feature.StreamerMode.replaceNick(plain, nick, alias).equals(plain)) return message;
        net.minecraft.network.chat.MutableComponent out = Component.empty();
        //#if MC >= 26.4
        message.<Object>visitUnbounded((st, text) -> {
        //#else
        message.<Object>visit((st, text) -> {
        //#endif
            out.append(Component.literal(pl.hammershop.client.module.feature.StreamerMode.replaceNick(text, nick, alias)).withStyle(st));
            return java.util.Optional.empty();
        }, net.minecraft.network.chat.Style.EMPTY);
        return out;
    }

    /** The message again, piece by piece in its own styles; the k-th part at {start, end} gets `look.apply(k)`. */
    private static Component restyle(Component message, int[] at, java.util.function.IntFunction<java.util.function.UnaryOperator<net.minecraft.network.chat.Style>> look) {
        net.minecraft.network.chat.MutableComponent out = Component.empty();
        int[] pos = {0};
        //#if MC >= 26.4
        message.<Object>visitUnbounded((st, text) -> {
        //#else
        message.<Object>visit((st, text) -> {
        //#endif
            int s0 = pos[0];
            int e0 = s0 + text.length();
            int cur = 0;
            for (int k = 0; k + 1 < at.length; k += 2) {
                int a = Math.max(at[k], s0);
                int b = Math.min(at[k + 1], e0);
                if (a >= b) continue;
                if (a - s0 > cur) out.append(Component.literal(text.substring(cur, a - s0)).withStyle(st));
                out.append(Component.literal(text.substring(a - s0, b - s0)).withStyle(look.apply(k / 2).apply(st)));
                cur = b - s0;
            }
            if (cur < text.length()) out.append(Component.literal(text.substring(cur)).withStyle(st));
            pos[0] = e0;
            return java.util.Optional.empty();
        }, net.minecraft.network.chat.Style.EMPTY);
        return out;
    }

    private static void mentionSound() {
        //#if MC >= 26.4
        mc().getSoundManager().play(SimpleSoundInstance.forUI(SoundEvents.NOTE_BLOCK_PLING, 1.6F, 0.6F));
        //#else
        mc().getSoundManager().play(SimpleSoundInstance.forUI(SoundEvents.NOTE_BLOCK_PLING, 1.6F));
        //#endif
    }

    // ───────────── capes ─────────────

    private static final class CapeEntry {
        /** The account the look is asked under (see account) – on a server that made the id up, it changes once that is known. */
        String uuid;
        /** The id the server gave and the nickname – kept for a made-up id, which is looked up again (null for a real one). */
        final java.util.UUID made;
        final String name;
        /** Whose entry this is: the game numbers its entities anew on every server, and two with one number are „the same” to it. */
        final java.util.UUID id;
        Object skin;
        String cape;
        /** The skin with the cape – one per frame for a moving cape. */
        Object[] results;
        /** Cosmetics: how the player moves, as the wings and what hangs on a hat feel it. */
        final pl.hammershop.client.core.Cosmetics.Motion motion = new pl.hammershop.client.core.Cosmetics.Motion();

        CapeEntry(java.util.UUID id, String name) {
            this.id = id;
            this.uuid = hex(id);
            this.made = id.version() == 4 ? null : id;
            this.name = name;
        }
    }

    private static final Map<Object, CapeEntry> CAPES = new java.util.WeakHashMap<>();

    private static CapeEntry entry(net.minecraft.client.player.AbstractClientPlayer player) {
        CapeEntry e = CAPES.get(player);
        if (e == null || !e.id.equals(player.getUUID())) { // (a stranger with the number of somebody from the last server – not in their cape)
            CAPES.remove(player); // the key too: it is the old player
            e = new CapeEntry(player.getUUID(), nameOf(player.getGameProfile()));
            CAPES.put(player, e);
        }
        if (e.made != null) e.uuid = account(e.made, e.name);
        return e;
    }

    /** The account a player's look is kept under (see account) – for ItemSkinRenderer; null until Hammer Client runs. */
    static String lookAccount(net.minecraft.client.player.AbstractClientPlayer player) {
        return ready && player != null ? entry(player).uuid : null;
    }

    /**
     * The skin a player is drawn with: the same one with a Hammer cape, or null to leave it alone. Asked many times
     * per frame, so the answer is kept until the player's skin or cape changes. A moving cape is a different
     * texture every frame of its animation (prepared once, see movingCape).
     */
    //#if MC >= 1.20.2
    //#if MC >= 1.21.9
    public static net.minecraft.world.entity.player.PlayerSkin cape(net.minecraft.client.player.AbstractClientPlayer player, net.minecraft.world.entity.player.PlayerSkin skin) {
    //#else
    public static net.minecraft.client.resources.PlayerSkin cape(net.minecraft.client.player.AbstractClientPlayer player, net.minecraft.client.resources.PlayerSkin skin) {
    //#endif
        if (!ready || skin == null || player == null) return null;
        try {
            CapeEntry e = entry(player);
            String id = capeReady(Hammer.cape(e.uuid, ReplayFigures.me(player)));
            pl.hammershop.client.core.Cosmetics.Elytra elytra = elytraOf(e, ReplayFigures.me(player));
            if (id == null && elytra == null) return null;
            pl.hammershop.client.core.Cosmetics.MovingCape moving = pl.hammershop.client.core.Cosmetics.movingCape(id);
            int still = moving != null ? moving.frameAt(System.currentTimeMillis()) : 0, capes = moving != null ? moving.frames() : 1;
            ForgeTextures.Made forged = id == null ? null : forgedCape(e, ReplayFigures.me(player), id);
            String worn = (forged == null ? id : id + '#' + forged.frames[0]) + (elytra == null ? "" : '+' + elytra.id());
            if (e.skin != skin || !worn.equals(e.cape)) {
                e.skin = skin;
                e.cape = worn;
                e.results = new Object[capes * (elytra != null ? elytra.frames() : 1)];
            }
            // (a moving cape and a moving elytra each run at a pace of their own)
            int wings = elytra == null ? 0 : elytra.frameAt(System.currentTimeMillis()), frame = still + capes * wings;
            if (e.results[frame] == null) {
                // (no Hammer cape: the player's own one stays; a look of the elytra wins over the elytra part of any cape)
                String name = moving != null ? "capes/" + id + "/" + still : "capes/" + id;
                Identifier texture = id == null ? null : forged != null ? forged.frames[Math.min(still, forged.frames.length - 1)] : Identifier.fromNamespaceAndPath("hammerclient", "textures/" + name + ".png");
                //#if MC >= 1.21.9
                net.minecraft.core.ClientAsset.Texture asset = texture == null ? skin.cape() : new net.minecraft.core.ClientAsset.ResourceTexture(Identifier.fromNamespaceAndPath("hammerclient", name), texture);
                net.minecraft.core.ClientAsset.Texture folded = elytra == null ? skin.elytra() : new net.minecraft.core.ClientAsset.ResourceTexture(Identifier.fromNamespaceAndPath("hammerclient", "elytra/" + elytra.id() + "/" + wings), elytraFrame(elytra, wings));
                e.results[frame] = new net.minecraft.world.entity.player.PlayerSkin(skin.body(), asset, folded, skin.model(), skin.secure());
                //#else
                e.results[frame] = new net.minecraft.client.resources.PlayerSkin(skin.texture(), skin.textureUrl(), texture == null ? skin.capeTexture() : texture, elytra == null ? skin.elytraTexture() : elytraFrame(elytra, wings), skin.model(), skin.secure());
                //#endif
            }
            //#if MC >= 1.21.9
            return (net.minecraft.world.entity.player.PlayerSkin) e.results[frame];
            //#else
            return (net.minecraft.client.resources.PlayerSkin) e.results[frame];
            //#endif
        } catch (RuntimeException e) {
            return null;
        }
    }
    //#else
    /** Before 1.20.2 a player's cape was a texture of its own: the Hammer cape's texture, or null to leave it alone. */
    public static Identifier capeTexture(net.minecraft.client.player.AbstractClientPlayer player) {
        if (!ready || player == null) return null;
        try {
            CapeEntry e = entry(player);
            String id = capeReady(Hammer.cape(e.uuid, ReplayFigures.me(player)));
            if (id == null) return null;
            pl.hammershop.client.core.Cosmetics.MovingCape moving = pl.hammershop.client.core.Cosmetics.movingCape(id);
            int frame = moving != null ? moving.frameAt(System.currentTimeMillis()) : 0;
            ForgeTextures.Made forged = forgedCape(e, ReplayFigures.me(player), id);
            String worn = forged == null ? id : id + '#' + forged.frames[0];
            if (!worn.equals(e.cape)) {
                e.cape = worn;
                e.results = new Object[moving != null ? moving.frames() : 1];
            }
            if (e.results[frame] == null) {
                String name = moving != null ? "capes/" + id + "/" + frame : "capes/" + id;
                e.results[frame] = forged != null ? forged.frames[Math.min(frame, forged.frames.length - 1)] : Identifier.fromNamespaceAndPath("hammerclient", "textures/" + name + ".png");
            }
            return (Identifier) e.results[frame];
        } catch (RuntimeException e) {
            return null;
        }
    }

    /** … and so was the elytra: the look this player wears, or null to leave it alone. */
    public static Identifier elytraTexture(net.minecraft.client.player.AbstractClientPlayer player) {
        if (!ready || player == null) return null;
        try {
            pl.hammershop.client.core.Cosmetics.Elytra elytra = elytraOf(entry(player), ReplayFigures.me(player));
            return elytra == null ? null : elytraFrame(elytra, elytra.frameAt(System.currentTimeMillis()));
        } catch (RuntimeException e) {
            return null;
        }
    }
    //#endif

    /** This cape once its pictures are there; null while they are on their way (or not to be had) – then the player's own cape is drawn. */
    private static String capeReady(String id) {
        if (id == null) return null;
        pl.hammershop.client.core.Cosmetics.MovingCape moving = pl.hammershop.client.core.Cosmetics.movingCape(id);
        if (moving != null && !movingCape(moving)) return null;
        if (id.startsWith(pl.hammershop.client.core.CapeDesign.PREFIX) && !designCape(id)) return null;
        return id.startsWith(pl.hammershop.client.core.ItemCapes.PREFIX) && !itemCape(id) ? null : id;
    }

    // ───────────── the elytra („W drodze”) ─────────────

    /** The look of the elytra a player wears, once its pictures are textures – or null. */
    private static pl.hammershop.client.core.Cosmetics.Elytra elytraOf(CapeEntry e, boolean self) {
        pl.hammershop.client.core.Cosmetics.Look look = Hammer.look(e.uuid, self);
        pl.hammershop.client.core.Cosmetics.Elytra elytra = look == null ? null : pl.hammershop.client.core.Cosmetics.elytra(look.worn(pl.hammershop.client.core.Cosmetics.ELYTRA));
        return elytra != null && elytraMade(elytra) ? elytra : null;
    }

    private static Identifier elytraFrame(pl.hammershop.client.core.Cosmetics.Elytra elytra, int frame) {
        return ELYTRA_FRAMES.get(elytra.id())[frame];
    }

    /** The textures of the elytras seen so far, one a frame (empty: could not be made). */
    private static final Map<String, Identifier[]> ELYTRA_FRAMES = new HashMap<>();

    /**
     * Lays every frame of an elytra's strip (textures/elytra/&lt;id&gt;.png: only the piece the game reads) where the game looks for it
     * on a texture of 64 × 32 units: hammerclient:textures/elytra/&lt;id&gt;/&lt;frame&gt;.png – once, on the render thread.
     */
    private static boolean elytraMade(pl.hammershop.client.core.Cosmetics.Elytra elytra) {
        Identifier[] known = ELYTRA_FRAMES.get(elytra.id());
        if (known != null) return known.length > 0;
        Identifier[] frames = new Identifier[elytra.frames()];
        try (java.io.InputStream in = FabricPlatform.class.getResourceAsStream("/assets/hammerclient/textures/elytra/" + elytra.id() + ".png")) {
            if (in == null) throw new java.io.FileNotFoundException(elytra.id());
            com.mojang.blaze3d.platform.NativeImage strip = com.mojang.blaze3d.platform.NativeImage.read(in);
            try {
                int w = strip.getWidth(), h = strip.getHeight() / elytra.frames(), k = w / pl.hammershop.client.core.Cosmetics.Elytra.W;
                if (k < 1 || w != k * pl.hammershop.client.core.Cosmetics.Elytra.W || h != k * pl.hammershop.client.core.Cosmetics.Elytra.H || strip.getHeight() != h * elytra.frames()) throw new IllegalStateException("zły rozmiar " + w + "×" + strip.getHeight());
                int x = k * pl.hammershop.client.core.Cosmetics.Elytra.X, y = k * pl.hammershop.client.core.Cosmetics.Elytra.Y;
                for (int f = 0; f < frames.length; f++) {
                    com.mojang.blaze3d.platform.NativeImage frame = new com.mojang.blaze3d.platform.NativeImage(64 * k, 32 * k, true);
                    //#if MC >= 1.19.3
                    strip.copyRect(frame, 0, f * h, x, y, w, h, false, false);
                    //#else
                    for (int py = 0; py < h; py++) for (int px = 0; px < w; px++) frame.setPixelRGBA(x + px, y + py, strip.getPixelRGBA(px, f * h + py));
                    //#endif
                    String name = "elytra/" + elytra.id() + "/" + f;
                    frames[f] = Identifier.fromNamespaceAndPath("hammerclient", "textures/" + name + ".png");
                    texture(frames[f], "hammerclient " + name, frame);
                }
            } finally {
                strip.close();
            }
        } catch (Exception e) {
            Log.warn("Nie udało się przygotować wyglądu elytry " + elytra.id(), e);
            frames = new Identifier[0];
        }
        ELYTRA_FRAMES.put(elytra.id(), frames);
        return frames.length > 0;
    }

    /** A picture made here as the texture `id` (closed by the game, or once it is on the graphics card). */
    private static void texture(Identifier id, String label, com.mojang.blaze3d.platform.NativeImage image) {
        //#if MC >= 26.4
        ownTexture(id, label, image);
        //#elif MC >= 1.21.5
        mc().getTextureManager().register(id, new net.minecraft.client.renderer.texture.DynamicTexture(() -> label, image));
        //#else
        mc().getTextureManager().register(id, new net.minecraft.client.renderer.texture.DynamicTexture(image));
        //#endif
    }

    /** Designed capes (Kreator peleryny) whose texture is made already (true) or could not be made (false). */
    private static final Map<String, Boolean> DESIGNS = new HashMap<>();
    /** At most this many different designs get a texture (half a megabyte each) – a crowded server cannot fill the memory. */
    private static final int MAX_DESIGNS = 160;

    /**
     * Draws a designed cape ("design/&lt;code&gt;") into the texture hammerclient:textures/capes/design/&lt;code&gt;.png –
     * once per design; the pixels come from the code (CapeDesign, drawn beside the game), the same as in the launcher. False until it is there.
     */
    private static boolean designCape(String id) {
        Boolean known = DESIGNS.get(id);
        if (known != null) return known;
        if (DESIGNS.size() >= MAX_DESIGNS) return false;
        byte[] png = pl.hammershop.client.core.CapeDesign.drawn(id.substring(pl.hammershop.client.core.CapeDesign.PREFIX.length()));
        if (png == null) return false; // being drawn: asked again next frame
        boolean ok = false;
        try {
            ok = png.length > 0 && image("capes/" + id, new java.io.ByteArrayInputStream(png)) != null;
        } catch (Exception e) {
            Log.warn("Nie udało się narysować peleryny z kreatora", e);
        }
        DESIGNS.put(id, ok);
        return ok;
    }

    /** Item capes (Przedmioty na kod) whose texture is made already (true) or could not be made (false). */
    private static final Map<String, Boolean> ITEM_CAPES = new HashMap<>();

    /**
     * Makes an item cape ("item/&lt;key&gt;") the texture hammerclient:textures/capes/item/&lt;key&gt;.png once its picture
     * is downloaded (ItemCapes, in the background) – once per cape, on the render thread. Until then: false, no cape.
     */
    private static boolean itemCape(String id) {
        Boolean known = ITEM_CAPES.get(id);
        if (known != null) return known;
        if (ITEM_CAPES.size() >= pl.hammershop.client.core.ItemCapes.MAX) return false;
        byte[] png = pl.hammershop.client.core.ItemCapes.bytes(id);
        if (png == null) return false; // still on its way (or not to be had): asked again next frame
        boolean ok = false;
        try {
            int[] size = image("capes/" + id, new java.io.ByteArrayInputStream(png));
            ok = size != null && size[0] == size[1] * 2;
        } catch (Exception e) {
            Log.warn("Nie udało się wczytać peleryny na kod", e);
        }
        ITEM_CAPES.put(id, ok);
        return ok;
    }

    /** Moving capes whose frames are textures already (true) or could not be made (false). */
    private static final Map<String, Boolean> MOVING = new HashMap<>();

    /**
     * Cuts a moving cape's strip (assets/hammerclient/textures/capes/&lt;id&gt;.png: its frames one under the other) into
     * one texture per frame, hammerclient:textures/capes/&lt;id&gt;/&lt;frame&gt;.png – once, on the render thread.
     */
    private static boolean movingCape(pl.hammershop.client.core.Cosmetics.MovingCape cape) {
        Boolean known = MOVING.get(cape.id());
        if (known != null) return known;
        boolean ok = false;
        try (java.io.InputStream in = FabricPlatform.class.getResourceAsStream("/assets/hammerclient/textures/capes/" + cape.id() + ".png")) {
            if (in == null) throw new java.io.FileNotFoundException(cape.id());
            com.mojang.blaze3d.platform.NativeImage strip = com.mojang.blaze3d.platform.NativeImage.read(in);
            try {
                int w = strip.getWidth();
                int h = w / 2;
                if (h < 1 || strip.getHeight() != h * cape.frames()) throw new IllegalStateException("zły rozmiar " + w + "×" + strip.getHeight());
                for (int f = 0; f < cape.frames(); f++) {
                    com.mojang.blaze3d.platform.NativeImage frame = new com.mojang.blaze3d.platform.NativeImage(w, h, false);
                    //#if MC >= 1.19.3
                    strip.copyRect(frame, 0, f * h, 0, 0, w, h, false, false);
                    //#else
                    // before 1.19.3 copyRect only copied inside one picture
                    for (int py = 0; py < h; py++) for (int px = 0; px < w; px++) frame.setPixelRGBA(px, py, strip.getPixelRGBA(px, f * h + py));
                    //#endif
                    String name = "capes/" + cape.id() + "/" + f;
                    //#if MC >= 26.4
                    ownTexture(Identifier.fromNamespaceAndPath("hammerclient", "textures/" + name + ".png"), "hammerclient " + name, frame);
                    //#else
                    //#if MC >= 1.21.5
                    net.minecraft.client.renderer.texture.DynamicTexture texture = new net.minecraft.client.renderer.texture.DynamicTexture(() -> "hammerclient " + name, frame);
                    //#else
                    net.minecraft.client.renderer.texture.DynamicTexture texture = new net.minecraft.client.renderer.texture.DynamicTexture(frame);
                    //#endif
                    mc().getTextureManager().register(Identifier.fromNamespaceAndPath("hammerclient", "textures/" + name + ".png"), texture);
                    //#endif
                }
                ok = true;
            } finally {
                strip.close();
            }
        } catch (Exception e) {
            Log.warn("Nie udało się przygotować ruchomej peleryny " + cape.id(), e);
        }
        MOVING.put(cape.id(), ok);
        return ok;
    }

    //#if MC >= 26.4
    /** Our textures made at run time (26.4+): the game only borrows them, so they are closed here when replaced. */
    private static final Map<Identifier, net.minecraft.client.renderer.texture.TextureResources> OWN_TEXTURES = new HashMap<>();

    /**
     * An image as texture `id` (26.4 has no DynamicTexture any more: the pixels go to the GPU once, the image is
     * closed). A texture made earlier under the same id is let go – like TextureManager.register did before.
     */
    private static void ownTexture(Identifier id, String label, com.mojang.blaze3d.platform.NativeImage image) {
        net.minecraft.client.renderer.texture.TextureResources texture;
        try {
            texture = net.minecraft.client.renderer.texture.TextureResources.from2dImage(() -> label, image);
        } finally {
            image.close();
        }
        mc().getTextureManager().registerProvider(id, new net.minecraft.client.renderer.texture.ExternalTextureProvider(texture));
        net.minecraft.client.renderer.texture.TextureResources old = OWN_TEXTURES.put(id, texture);
        if (old != null) old.close();
    }
    //#endif

    // ───────────── cosmetics (Dodatki) ─────────────

    /** What a player wears on the model now, and how they move (for the wings' beat and what swings on a hat). */
    public record Worn(pl.hammershop.client.core.Cosmetics.Look look, pl.hammershop.client.core.Cosmetics.Motion motion, String account, boolean self) {
        /** How the thing in this slot was reforged („Przekuwanie”), or null for as it was made. */
        pl.hammershop.client.core.Forge.Mark forged(String slot) {
            return pl.hammershop.client.core.Forge.of(account, self, slot);
        }
    }

    /** How far a player is from the camera (blocks). */
    static double farAway(net.minecraft.client.player.AbstractClientPlayer player) {
        if (camera() == null) return 0;
        net.minecraft.world.phys.Vec3 eye = cameraPosition();
        double dx = player.getX() - eye.x, dy = player.getY() + 1 - eye.y, dz = player.getZ() - eye.z;
        return Math.sqrt(dx * dx + dy * dy + dz * dz);
    }

    /** Is this the account of the player at this computer? */
    static boolean ownAccount(String account) {
        LocalPlayer me = mc().player;
        return me != null && account != null && account.equals(entry(me).uuid);
    }

    /** How the pet of the player with this account was reforged, or null. */
    static pl.hammershop.client.core.Forge.Mark petMark(String account) {
        return pl.hammershop.client.core.Forge.of(account, ownAccount(account), pl.hammershop.client.core.Cosmetics.PET);
    }

    /** The pictures of a player's cape reforged into another colour – null while it is as it was made (or not ready yet). */
    private static ForgeTextures.Made forgedCape(CapeEntry e, boolean self, String id) {
        pl.hammershop.client.core.Forge.Mark mark = pl.hammershop.client.core.Forge.of(e.uuid, self, pl.hammershop.client.core.Forge.CAPE);
        return mark == null || !mark.colored() ? null : ForgeTextures.cape(id, mark.color());
    }

    /** The glow of a player's reforged cape at this moment (CapeGlowMixin): its colour, over it (<< 24) how strong it is, 0 … 100 – or -1 when it does not glow or none is worn. */
    public static int capeGlow(net.minecraft.client.player.AbstractClientPlayer player) {
        if (!ready || player == null) return -1;
        try {
            CapeEntry e = entry(player);
            boolean self = ReplayFigures.me(player);
            pl.hammershop.client.core.Forge.Mark mark = pl.hammershop.client.core.Forge.of(e.uuid, self, pl.hammershop.client.core.Forge.CAPE);
            return mark == null || !mark.glows() || Hammer.cape(e.uuid, self) == null ? -1 : Math.round(100 * mark.strength(System.currentTimeMillis())) << 24 | mark.light(System.currentTimeMillis());
        } catch (RuntimeException e) {
            return -1;
        }
    }

    /**
     * The cosmetics of a player for this frame, or null. ticks: the player's age with the partial tick. In the air
     * (flying with an elytra, falling, jumping, flying in creative) the wings open and beat fast, at a run they
     * stream back, sneaking folds them away; a pom-pom swings behind the head.
     */
    public static Worn worn(net.minecraft.client.player.AbstractClientPlayer player, float ticks) {
        if (!ready) return null;
        CapeEntry e = entry(player);
        pl.hammershop.client.core.Cosmetics.Look look = Hammer.look(e.uuid, ReplayFigures.me(player));
        if (look == null) return null;
        boolean air = player.isFallFlying() || (!grounded(player) && !player.isInWater() && !player.isPassenger());
        float partial = Math.max(0, Math.min(1, ticks - player.tickCount));
        double dx = player.getX() - player.xo;
        double dz = player.getZ() - player.zo;
        e.motion.advance(ticks, air, player.isCrouching(), Math.sqrt(dx * dx + dz * dz), player.getViewYRot(partial), player.yo + (player.getY() - player.yo) * partial);
        return new Worn(look, e.motion, e.uuid, ReplayFigures.me(player));
    }

    // ───────────── pets ─────────────

    private static boolean petsFailed;
    private static final net.minecraft.core.BlockPos.MutableBlockPos FLOOR_AT = new net.minecraft.core.BlockPos.MutableBlockPos();
    /** The ground for the pets: the first block with a collision shape (or a liquid) looking down a column. */
    private static final pl.hammershop.client.core.Pets.Floor FLOOR = (x, z, from, to, water) -> {
        water[0] = false;
        ClientLevel level = mc().level;
        if (level == null) return Double.NaN;
        int bx = net.minecraft.util.Mth.floor(x);
        int bz = net.minecraft.util.Mth.floor(z);
        int bottom = net.minecraft.util.Mth.floor(to);
        for (int by = net.minecraft.util.Mth.floor(from); by >= bottom; by--) {
            FLOOR_AT.set(bx, by, bz);
            net.minecraft.world.level.block.state.BlockState state = level.getBlockState(FLOOR_AT);
            net.minecraft.world.level.material.FluidState fluid = state.getFluidState();
            if (!fluid.isEmpty()) {
                water[0] = true;
                return by + fluid.getHeight(level, FLOOR_AT);
            }
            net.minecraft.world.phys.shapes.VoxelShape shape = state.getCollisionShape(level, FLOOR_AT);
            if (!shape.isEmpty()) {
                double top = by + shape.max(net.minecraft.core.Direction.Axis.Y);
                return top >= to ? top : Double.NaN;
            }
        }
        return Double.NaN;
    };

    /** Every tick: the pets of the players around walk or fly after them ({@link pl.hammershop.client.core.Pets}). */
    private static void pets() {
        ClientLevel level = mc().level;
        if (level == null || !ready || petsFailed) {
            pl.hammershop.client.core.Pets.clear();
            return;
        }
        try {
            pl.hammershop.client.core.Pets.begin();
            for (net.minecraft.client.player.AbstractClientPlayer player : level.players()) {
                boolean self = player == mc().player;
                String uuid = entry(player).uuid;
                pl.hammershop.client.core.Cosmetics.Look look = Hammer.look(uuid, self);
                if (look == null || look.pet() == null) continue;
                boolean shown = !player.isInvisible() && !player.isSpectator() && !player.isSleeping() && player.isAlive();
                pl.hammershop.client.core.Pets.winged(uuid, look.wings());
                pl.hammershop.client.core.PetTricks.follow(uuid, self, look.pet(), player.getX(), player.getY(), player.getZ(), player.yBodyRot, shown, FLOOR);
            }
            pl.hammershop.client.core.Pets.end();
        } catch (RuntimeException e) {
            // a pet must never take the game down: they are switched off for this session instead
            petsFailed = true;
            pl.hammershop.client.core.Pets.clear();
            Log.warn("Nie udało się poprowadzić zwierzaków – wyłączam je do końca gry", e);
        }
    }

    // ───────────── trails ─────────────

    private static boolean trailsFailed;
    private static boolean spawningTrail;
    private static final java.util.Random TRAIL_RANDOM = new java.util.Random();
    /** How far from the camera a trail is drawn (blocks, squared) – the game's own range for ordinary particles. */
    private static final double TRAIL_RANGE_SQ = 32 * 32;

    /** While a trail particle is being added: the "Cząsteczki" module leaves it alone (ParticlesMixin). */
    public static boolean spawningTrail() {
        return spawningTrail;
    }

    /** When the emotes' tunes were last looked at (ms). */
    private static long tunedAt;

    /** Every tick: the Hammer+ trails of the players around who are walking ({@link pl.hammershop.client.core.Trails}). */
    private static void trails() {
        Minecraft mc = mc();
        ClientLevel level = mc.level;
        if (level == null || !ready || trailsFailed) return;
        try {
            long time = level.getGameTime();
            long now = System.currentTimeMillis(), before = now - tunedAt > 500 ? now - 50 : tunedAt;
            tunedAt = now;
            int playing = 0;
            float loud = pl.hammershop.client.module.Modules.emotes == null ? 0 : pl.hammershop.client.module.Modules.emotes.music();
            net.minecraft.world.phys.Vec3 eye = camera() == null ? null : cameraPosition();
            for (net.minecraft.client.player.AbstractClientPlayer player : level.players()) {
                if (player.isInvisible() || player.isSpectator() || player.isSleeping() || !player.isAlive()) continue;
                if (eye != null && eye.distanceToSqr(player.getX(), player.getY(), player.getZ()) > TRAIL_RANGE_SQ) continue;
                pl.hammershop.client.core.Cosmetics.Look look = Hammer.look(entry(player).uuid, player == mc.player);
                if (look != null && look.trail() != null) {
                    pl.hammershop.client.core.Forge.Mark own = pl.hammershop.client.core.Forge.of(entry(player).uuid, player == mc.player, pl.hammershop.client.core.Cosmetics.TRAIL);
                    pl.hammershop.client.core.Trails.tick(pl.hammershop.client.core.Cosmetics.trail(look.trail()), time, player.getX(), player.getY(), player.getZ(), player.xo, player.zo, TRAIL_RANDOM,
                            own == null || !own.colored() ? SPAWN : pl.hammershop.client.core.ForgeSpecks.trail(own.color(), SPAWN));
                }
                if (!pl.hammershop.client.core.FarLook.plain(pl.hammershop.client.core.FarLook.at(farAway(player), player == mc.player))) forgeSpecks(player, look, time);
                // the particles of an emote (notes from a guitar, confetti over a cheer …) – for everybody who plays one
                pl.hammershop.client.core.Emotes.Playing emote = emoteOf(player);
                // its tune: one's own a little louder than the others', and never a whole crowd at once
                if (emote != null && loud > 0 && playing++ < 6) pl.hammershop.client.core.EmoteTunes.play(emote.id(), emote.seconds(before), emote.seconds(now), emote.role(), loud * (player == mc.player ? 0.75f : 0.55f), player.getX(), player.getY(), player.getZ());
                if (emote != null && emote.duo()) {
                    // a duo's: from the body turned to the partner, the shared ones half-way between the two
                    float yaw = player.yBodyRot;
                    double apart = 0;
                    if (othersOf(player, emote)) {
                        double dx = OTHERS_AT[0] - player.getX(), dz = OTHERS_AT[1] - player.getZ();
                        apart = Math.sqrt(dx * dx + dz * dz);
                        if (apart > 1e-3) yaw = (float) Math.toDegrees(Math.atan2(-dx, dz));
                        if (emote.crew() != null) apart *= 2; // (to the middle of the group, and as far again)
                    }
                    pl.hammershop.client.core.EmoteEffects.tick(emote.id(), emote.seconds(now), emote.role(), emote.count(), player.getX(), player.getY(), player.getZ(), yaw, apart, TRAIL_RANDOM, SPAWN);
                } else if (emote != null) {
                    pl.hammershop.client.core.EmoteEffects.tick(emote.id(), emote.seconds(now), player.getX(), player.getY(), player.getZ(), player.yBodyRot, TRAIL_RANDOM, SPAWN);
                }
            }
            // the sparks, notes and hearts of the pets' tricks
            if (eye != null) pl.hammershop.client.core.PetEffects.tick(eye.x, eye.y, eye.z, TRAIL_RANGE_SQ, TRAIL_RANDOM, SPAWN);
        } catch (RuntimeException e) {
            // a trail must never take the game down: they are switched off for this session instead
            trailsFailed = true;
            Log.warn("Nie udało się narysować smug – wyłączam je do końca gry", e);
        }
    }


    /**
     * Adds a trail's or an emote's particle. Straight to the particle engine: level.addParticle drops every particle
     * under the game's "Cząsteczki: Minimalne" (the launcher's „Maks. FPS” preset) and a third under "Zmniejszone",
     * and a trail was picked to be seen – it is only a few specks a tick.
     */
    /** „Przekuwanie”: what the reforged things of this player give off – round them on others, only the item in the hand in first person. */
    private static void forgeSpecks(net.minecraft.client.player.AbstractClientPlayer player, pl.hammershop.client.core.Cosmetics.Look look, long time) {
        boolean self = player == mc().player;
        String uuid = entry(player).uuid;
        if (!pl.hammershop.client.core.Forge.any(uuid, self)) return;
        boolean first = self && mc().options.getCameraType().isFirstPerson();
        double x = player.getX(), y = player.getY() - (player.isCrouching() ? 0.12 : 0), z = player.getZ();
        if (!first && look != null) {
            for (String slot : pl.hammershop.client.core.Cosmetics.WORN_SLOTS) {
                if (look.worn(slot) != null) pl.hammershop.client.core.ForgeSpecks.worn(pl.hammershop.client.core.Forge.of(uuid, self, slot), slot, x, y, z, player.yBodyRot, false, time);
            }
            if (look.wings() != null) speck(uuid, self, pl.hammershop.client.core.Cosmetics.WINGS, x, y, z, player.yBodyRot, time);
            if (look.halo() != null) speck(uuid, self, pl.hammershop.client.core.Cosmetics.HALO, x, y, z, player.yHeadRot, time);
            if (look.hat() != null) speck(uuid, self, pl.hammershop.client.core.Cosmetics.HAT, x, y, z, player.yHeadRot, time);
        }
        if (look != null && look.pet() != null) {
            for (pl.hammershop.client.core.Pets.Pet pet : pl.hammershop.client.core.Pets.all()) {
                if (!pet.owner.equals(uuid) || pet.hidden()) continue;
                pl.hammershop.client.core.Pets.View v = pet.view(1f, PET_VIEW);
                speck(uuid, self, pl.hammershop.client.core.Cosmetics.PET, v.x, v.y, v.z, v.yaw, time);
            }
        }
        if (!first && Hammer.cape(uuid, self) != null) speck(uuid, self, pl.hammershop.client.core.Forge.CAPE, x, y, z, player.yBodyRot, time);
        // the item skins in either hand
        for (int hand = 0; hand < 2; hand++) {
            ItemStack stack = hand == 0 ? player.getMainHandItem() : player.getOffhandItem();
            String slot = ItemSkinRenderer.skinned(stack, player);
            if (slot == null) continue;
            boolean left = hand == 0 == (player.getMainArm() == net.minecraft.world.entity.HumanoidArm.LEFT);
            pl.hammershop.client.core.Forge.Mark mark = pl.hammershop.client.core.Forge.of(uuid, self, slot);
            if (!first) pl.hammershop.client.core.ForgeSpecks.worn(mark, slot, x, y, z, player.yBodyRot, left, time);
            else if (camera() != null) {
                net.minecraft.world.phys.Vec3 eye = cameraPosition();
                pl.hammershop.client.core.ForgeSpecks.firstPerson(mark, eye.x, eye.y, eye.z, player.getViewYRot(1f), player.getViewXRot(1f), left, time);
            }
        }
    }

    private static final pl.hammershop.client.core.Pets.View PET_VIEW = new pl.hammershop.client.core.Pets.View();

    private static void speck(String uuid, boolean self, String slot, double x, double y, double z, float yaw, long time) {
        pl.hammershop.client.core.ForgeSpecks.worn(pl.hammershop.client.core.Forge.of(uuid, self, slot), slot, x, y, z, yaw, false, time);
    }

    private static final pl.hammershop.client.core.Trails.Spawner SPAWN = (type, x, y, z, color, size, vx, vy, vz) -> {
        net.minecraft.core.particles.ParticleOptions particle = trailParticle(type, color, size);
        if (particle == null) return;
        spawningTrail = true;
        try {
            mc().particleEngine.createParticle(particle, x, y, z, vx, vy, vz);
        } finally {
            spawningTrail = false;
        }
    };

    // ───────────── „Efekty”: kill and hit effects, sword trail, jump ring, dissolve, grid, moods (FxHub) ─────────────

    private static boolean fxFailed;
    private static boolean fxSounds;
    private static final net.minecraft.core.BlockPos.MutableBlockPos FX_POS = new net.minecraft.core.BlockPos.MutableBlockPos();
    private static int gridX = Integer.MIN_VALUE, gridY, gridZ, gridR, gridAge;

    /** The effects may run (the client is up and no fault has switched them off). */
    static boolean fxReady() {
        return ready && !fxFailed;
    }

    /** Every tick: what the effect modules need to know about the world as the game shows it. */
    private static void fxTick() {
        if (!ready || fxFailed) return;
        Minecraft mc = mc();
        ClientLevel level = mc.level;
        LocalPlayer p = mc.player;
        try {
            if (!fxSounds) {
                fxSounds = true;
                pl.hammershop.client.core.FxHub.sounds = FabricPlatform::fxSound;
            }
            pl.hammershop.client.core.FxHub.tick();
            if (level == null || p == null) {
                pl.hammershop.client.core.FxHub.leftWorld();
                return;
            }
            crystalLights(level);
            if (!pl.hammershop.client.core.FxHub.busy()) return;
            long now = System.currentTimeMillis();
            // the entities the player hit a moment ago: where the game shows them, and whether it shows them dying
            pl.hammershop.client.core.Kills kills = pl.hammershop.client.core.FxHub.KILLS;
            for (int i = 0; i < kills.count(); i++) {
                if (level.getEntity(kills.id(i)) instanceof LivingEntity e) kills.seen(i, e.getX(), e.getY(), e.getZ(), e.isDeadOrDying());
                else kills.gone(i);
            }
            pl.hammershop.client.core.FxHub.pollKills(now);
            net.minecraft.world.phys.Vec3 eye = camera() == null ? null : cameraPosition();
            if (eye != null && pl.hammershop.client.core.FxHub.dissolve() != null) {
                for (net.minecraft.world.entity.Entity e : level.entitiesForRendering()) {
                    if (!(e instanceof LivingEntity l) || l.deathTime <= 0 || l.deathTime > 20 || e.isInvisible()) continue;
                    if (eye.distanceToSqr(e.getX(), e.getY(), e.getZ()) > FX_RANGE_SQ) continue;
                    pl.hammershop.client.core.FxHub.dying(e.getId(), now, e.getX(), e.getY(), e.getZ(), e.getBbWidth(), e.getBbHeight(), entityType(e),
                            e instanceof net.minecraft.world.entity.player.Player, l.deathTime);
                }
            }
            boolean skip = abilities(p).flying || p.isFallFlying() || p.isInWater() || p.isInLava() || p.onClimbable() || p.isPassenger() || p.isSpectator();
            var wave = Hammer.landingWave();
            pl.hammershop.client.core.FxHub.player(now, p.getX(), p.getY(), p.getZ(), p.getDeltaMovement().y, grounded(p), skip, mc.options.keyJump.isDown(),
                    wave == null ? 0f : wave.minFall(), !mc.options.getCameraType().isFirstPerson(), p.isInvisible() || p.isSpectator());
            int r = pl.hammershop.client.core.FxHub.gridRadius();
            if (r > 0) gridGround(level, p, r);
            else gridX = Integer.MIN_VALUE;
            if (eye != null) pl.hammershop.client.core.FxHub.air(eye.x, eye.y, eye.z);
        } catch (RuntimeException e) {
            fxFailed = true;
            Log.warn("Efekty (trafienia, zabójstwa, siatka, klimaty) wyłączone do końca gry – coś poszło nie tak", e);
        }
    }

    /** „Kuźnia stylów”: the End Crystals near the camera, for the soft light round them. */
    private static void crystalLights(ClientLevel level) {
        pl.hammershop.client.core.Styles208Live.noLights();
        pl.hammershop.client.core.Styles208.Spec s = Hammer.style("crystal");
        if (s == null || s.glow() <= 0 || camera() == null) return;
        net.minecraft.world.phys.Vec3 eye = cameraPosition();
        for (net.minecraft.world.entity.Entity e : level.entitiesForRendering()) {
            if (e instanceof net.minecraft.world.entity.boss.enderdragon.EndCrystal && !e.isInvisible() && eye.distanceToSqr(e.getX(), e.getY(), e.getZ()) < 48 * 48) pl.hammershop.client.core.Styles208Live.light(e.getX(), e.getY() + 1, e.getZ());
        }
    }

    private static final Map<Object, String> STYLED = new HashMap<>();

    /** A particle the game has just made: hits, a totem and explosions in the colours and the size of their style (ParticleStyleMixin). */
    public static void styleParticle(net.minecraft.core.particles.ParticleOptions options, net.minecraft.client.particle.Particle p) {
        if (!ready) return;
        try {
            String kind = STYLED.computeIfAbsent(options.getType(), t -> String.valueOf(pl.hammershop.client.core.Styles208Live.particle(net.minecraft.core.registries.BuiltInRegistries.PARTICLE_TYPE.getKey(options.getType()).getPath())));
            if (kind.equals("null")) return;
            pl.hammershop.client.core.Styles208.Spec s = Hammer.style(kind);
            if (s == null) return;
            int c = pl.hammershop.client.core.Styles208Paint.speck(s, TRAIL_RANDOM.nextFloat());
            if (c >= 0) {
                //#if MC >= 1.21.9
                if (p instanceof net.minecraft.client.particle.SingleQuadParticle q) q.setColor((c >> 16 & 255) / 255f, (c >> 8 & 255) / 255f, (c & 255) / 255f);
                //#else
                p.setColor((c >> 16 & 255) / 255f, (c >> 8 & 255) / 255f, (c & 255) / 255f);
                //#endif
            }
            if (s.size() != 100) p.scale(s.size() / 100f);
        } catch (RuntimeException e) {
            // a particle in the game's own colour then
        }
    }

    /** Dissolving mobs only this near the camera (blocks, squared). */
    private static final double FX_RANGE_SQ = 32 * 32;

    static String entityType(net.minecraft.world.entity.Entity e) {
        return net.minecraft.core.registries.BuiltInRegistries.ENTITY_TYPE.getKey(e.getType()).getPath();
    }

    /**
     * „Siatka”: the ground round the player's feet – in every column the top of the first block one could stand on,
     * from two blocks above the feet to four below. Looked up again after a step to another block, else twice a second.
     */
    private static void gridGround(ClientLevel level, LocalPlayer p, int r) {
        int bx = (int) Math.floor(p.getX()), by = (int) Math.floor(p.getY() + 0.01), bz = (int) Math.floor(p.getZ());
        if (bx == gridX && by == gridY && bz == gridZ && r == gridR && ++gridAge < 10) return;
        gridX = bx;
        gridY = by;
        gridZ = bz;
        gridR = r;
        gridAge = 0;
        pl.hammershop.client.core.NeonGrid.Ground g = pl.hammershop.client.core.FxHub.GROUND;
        g.clear(bx, bz, r);
        for (int dz = -r; dz <= r; dz++) {
            for (int dx = -r; dx <= r; dx++) {
                if (dx * dx + dz * dz > r * r + r) continue;
                int x = bx + dx, z = bz + dz;
                boolean open = !solidTop(level, x, by + 3, z);
                for (int y = by + 2; y >= by - 4; y--) {
                    boolean solid = solidTop(level, x, y, z);
                    if (solid && open) {
                        g.set(x, z, y + 1);
                        break;
                    }
                    // water and lava are no ground, and nothing under them is lit
                    if (!solid && !level.getBlockState(FX_POS.set(x, y, z)).getFluidState().isEmpty()) break;
                    open = !solid;
                }
            }
        }
    }

    private static boolean solidTop(ClientLevel level, int x, int y, int z) {
        net.minecraft.world.level.block.state.BlockState s = level.getBlockState(FX_POS.set(x, y, z));
        return !s.isAir() && s.isFaceSturdy(level, FX_POS, net.minecraft.core.Direction.UP);
    }

    /**
     * The player's own attack (GameModeMixin): where the hit lands – the spot the crosshair touches the entity – and
     * whether it is a critical hit by the game's own rule (falling, not on the ground, the attack charged …).
     */
    public static void fxHit(net.minecraft.world.entity.player.Player player, net.minecraft.world.entity.Entity target) {
        if (!ready || fxFailed || !(target instanceof LivingEntity) || !pl.hammershop.client.core.FxHub.wantsHits()) return;
        try {
            net.minecraft.world.phys.Vec3 at = mc().hitResult instanceof net.minecraft.world.phys.EntityHitResult hit && hit.getEntity() == target
                    ? hit.getLocation() : target.getBoundingBox().getCenter();
            boolean crit = player.fallDistance > 0 && !grounded(player) && !player.onClimbable() && !player.isInWater() && !player.isPassenger() && !player.isSprinting()
                    && !player.hasEffect(net.minecraft.world.effect.MobEffects.BLINDNESS) && player.getAttackStrengthScale(0.5f) > 0.9f;
            pl.hammershop.client.core.FxHub.hit(target.getId(), System.currentTimeMillis(), at.x, at.y, at.z, target.getX(), target.getY(), target.getZ(),
                    target.getBbWidth(), target.getBbHeight(), entityType(target), target instanceof net.minecraft.world.entity.player.Player, crit,
                    player.getX(), player.getEyeY(), player.getZ());
        } catch (RuntimeException e) {
            fxFailed = true;
            Log.warn("Efekty trafienia wyłączone do końca gry – coś poszło nie tak", e);
        }
    }

    /** „Rozpad” → „Bez dymu gry”: this dying entity dissolved on the player's screen, so the game's smoke is left out. */
    public static boolean hidesDeathSmoke(LivingEntity e) {
        if (!ready || fxFailed || e == null || e.isInvisible() || camera() == null) return false;
        net.minecraft.world.phys.Vec3 eye = cameraPosition();
        return eye.distanceToSqr(e.getX(), e.getY(), e.getZ()) <= FX_RANGE_SQ && pl.hammershop.client.core.FxHub.hidesSmoke(e.getId());
    }

    /** The game's own sounds the effects may play, by their ids (the same from 1.16 to today), in FxHub.Sounds order. */
    private static final String[] FX_SOUND_IDS = {"entity.lightning_bolt.impact", "entity.firework_rocket.blast", "entity.experience_orb.pickup", "entity.item.pickup",
            "entity.arrow.hit_player", "block.glass.break", "block.anvil.land", "entity.player.attack.crit", "entity.enderman.teleport",
            "entity.firework_rocket.large_blast", "entity.player.levelup",
            "entity.illusioner.mirror_move", "entity.firework_rocket.launch", "entity.firework_rocket.twinkle", "entity.generic.explode",
            "item.firecharge.use", "block.fire.extinguish", "entity.player.attack.sweep", "block.beacon.activate",
            // the note blocks (FxHub.Sounds.NOTES, in the order of EmoteTunes)
            "block.note_block.harp", "block.note_block.bass", "block.note_block.snare", "block.note_block.hat", "block.note_block.basedrum", "block.note_block.bell", "block.note_block.flute", "block.note_block.chime",
            "block.note_block.guitar", "block.note_block.xylophone", "block.note_block.iron_xylophone", "block.note_block.cow_bell", "block.note_block.didgeridoo", "block.note_block.bit", "block.note_block.banjo", "block.note_block.pling"
    };
    private static final net.minecraft.sounds.SoundEvent[] FX_SOUNDS = new net.minecraft.sounds.SoundEvent[FX_SOUND_IDS.length];

    /** A built-in sound of the game for an effect, played only for the player at that place. */
    private static void fxSound(int sound, double x, double y, double z, float volume, float pitch) {
        ClientLevel level = mc().level;
        if (level == null || sound < 0 || sound >= FX_SOUNDS.length) return;
        net.minecraft.sounds.SoundEvent event = FX_SOUNDS[sound];
        if (event == null) {
            //#if MC >= 1.19.3
            event = net.minecraft.sounds.SoundEvent.createVariableRangeEvent(Ids.vanilla(FX_SOUND_IDS[sound]));
            //#else
            event = new net.minecraft.sounds.SoundEvent(Ids.vanilla(FX_SOUND_IDS[sound]));
            //#endif
            FX_SOUNDS[sound] = event;
        }
        level.playLocalSound(x, y, z, event, net.minecraft.sounds.SoundSource.PLAYERS, volume, pitch, false);
    }

    // ───────────── landing wave, ambient particles, block animations ─────────────

    private static final pl.hammershop.client.core.Landing LANDING = new pl.hammershop.client.core.Landing();
    private static boolean effectsFailed;
    /** The world the footprints were left in. */
    private static java.lang.ref.WeakReference<ClientLevel> stepsIn;

    /** Every tick: the landing wave and the ambient particles around your player. */
    private static void worldEffects() {
        Minecraft mc = mc();
        ClientLevel level = mc.level;
        LocalPlayer p = mc.player;
        if (level == null || p == null || !ready || effectsFailed) return;
        try {
            boolean skip = abilities(p).flying || p.isFallFlying() || p.isInWater() || p.isInLava() || p.onClimbable() || p.isPassenger() || p.isSpectator();
            double fall = LANDING.tick(grounded(p), skip, p.getY());
            var wave = Hammer.landingWave();
            if (wave != null && fall >= wave.minFall() && !p.isInvisible()) {
                pl.hammershop.client.core.Landing.wave(wave.style(), fall, p.getX(), p.getY(), p.getZ(), TRAIL_RANDOM, GROUND);
            }
            var ambience = Hammer.ambience();
            if (ambience != null) {
                long time = Math.floorMod(SkyRenderer.dayTime(level), 24000L);
                int kind = pl.hammershop.client.core.AmbientParticles.resolve(ambience.kind(), level.dimension() == net.minecraft.world.level.Level.OVERWORLD, time >= 12800 && time < 23200, level.isRaining());
                if (kind > 0) pl.hammershop.client.core.AmbientParticles.tick(kind, ambience.density(), p.getX(), p.getEyeY(), p.getZ(), TRAIL_RANDOM, AMBIENT);
            }
            var breath = Hammer.breath();
            var steps = Hammer.footprints();
            if (breath != null || steps != null) {
                long now = System.currentTimeMillis();
                net.minecraft.world.phys.Vec3 eye = camera() == null ? null : cameraPosition();
                if (stepsIn == null || stepsIn.get() != level) {
                    // another dimension, or another server behind the same address: the old steps are not in this snow
                    pl.hammershop.client.core.Footprints.clear();
                    stepsIn = new java.lang.ref.WeakReference<>(level);
                }
                for (net.minecraft.client.player.AbstractClientPlayer player : level.players()) {
                    if (player.isSpectator() || !player.isAlive() || player.isInvisible()) continue;
                    if (eye != null && eye.distanceToSqr(player.getX(), player.getY(), player.getZ()) > TRAIL_RANGE_SQ) continue;
                    boolean self = player == p;
                    if (steps != null && (self || steps.others())) footprint(level, player, steps.everywhere(), now);
                    if (breath != null && (self ? breath.own() : breath.others())) breathe(level, player, self);
                }
            }
        } catch (RuntimeException e) {
            effectsFailed = true;
            Log.warn("Nie udało się pokazać fali przy lądowaniu lub cząsteczek otoczenia – wyłączam je do końca gry", e);
        }
    }

    /**
     * „Ślady stóp”: a walker on the ground leaves a footprint every stride – on snow (also a thin layer of it), sand,
     * mud, gravel, dirt … or on every block when the player wants.
     */
    /** The player's abilities (a field before 1.17). */
    private static net.minecraft.world.entity.player.Abilities abilities(net.minecraft.world.entity.player.Player p) {
        //#if MC >= 1.17
        return p.getAbilities();
        //#else
        return p.abilities;
        //#endif
    }

    private static void footprint(ClientLevel level, net.minecraft.client.player.AbstractClientPlayer player, boolean everywhere, long now) {
        boolean flying = player == mc().player && abilities(player).flying;
        if (!grounded(player) || flying || player.isPassenger() || player.isInWater() || player.isSwimming() || player.isFallFlying()) {
            pl.hammershop.client.core.Footprints.lift(player.getId());
            return;
        }
        double y = player.getY();
        // a thin layer of snow at the feet (layer 1 has no collision: the player stands on the block under it)
        net.minecraft.core.BlockPos at = net.minecraft.core.BlockPos.containing(player.getX(), y + 0.05, player.getZ());
        net.minecraft.world.level.block.state.BlockState state = level.getBlockState(at);
        net.minecraft.core.BlockPos pos = at;
        if (state.getBlock() instanceof net.minecraft.world.level.block.SnowLayerBlock) {
            y = at.getY() + state.getValue(net.minecraft.world.level.block.SnowLayerBlock.LAYERS) * 0.125;
        } else {
            pos = net.minecraft.core.BlockPos.containing(player.getX(), y - 0.01, player.getZ());
            state = level.getBlockState(pos);
        }
        int rgb = -1;
        if (!state.isAir() && state.getFluidState().isEmpty()) {
            String id = net.minecraft.core.registries.BuiltInRegistries.BLOCK.getKey(state.getBlock()).getPath();
            if (everywhere || pl.hammershop.client.core.Footprints.soft(id)) {
                int c = state.getMapColor(level, pos).col;
                rgb = c == 0 ? 0x808080 : c;
            }
        }
        pl.hammershop.client.core.Footprints.walk(player.getId(), player.getX(), y, player.getZ(), player.yBodyRot, rgb, now);
    }

    /** „Oddech na mrozie”: every few seconds a little cloud of breath in front of the face, where it snows. */
    private static void breathe(ClientLevel level, net.minecraft.client.player.AbstractClientPlayer player, boolean self) {
        // a breath every 3.2 s, each player at its own moment: three puffs over a third of a second
        long phase = Math.floorMod(level.getGameTime() + player.getId() * 37L, 64L);
        if (phase > 6 || phase % 3 != 0 || player.isUnderWater() || player.isSleeping()) return;
        net.minecraft.core.BlockPos head = net.minecraft.core.BlockPos.containing(player.getX(), player.getEyeY(), player.getZ());
        if (!snowsAt(level, head)) return;
        net.minecraft.world.phys.Vec3 look = player.getViewVector(1f);
        // your own in first person: a puff low in the middle of the screen, past the near edge of the picture
        boolean firstPerson = self && mc().options.getCameraType().isFirstPerson();
        double ahead = firstPerson ? 0.6 : 0.3, below = firstPerson ? 0.32 : 0.1;
        double x = player.getX() + look.x * ahead, y = player.getEyeY() - below + look.y * ahead * 0.5, z = player.getZ() + look.z * ahead;
        for (int i = 0; i < 2; i++) {
            SPAWN.spawn("breath", x + (TRAIL_RANDOM.nextDouble() - 0.5) * 0.06, y, z + (TRAIL_RANDOM.nextDouble() - 0.5) * 0.06, 0, 0,
                    look.x * 0.035 + (TRAIL_RANDOM.nextDouble() - 0.5) * 0.01, 0.006, look.z * 0.035 + (TRAIL_RANDOM.nextDouble() - 0.5) * 0.01);
        }
    }

    /** Snow falls here (a cold place, high up, or your own snow weather) – where breath shows in the frost. */
    static boolean snowsAt(ClientLevel level, net.minecraft.core.BlockPos pos) {
        //#if MC >= 1.21.2
        return level.getBiome(pos).value().getPrecipitationAt(pos, level.getSeaLevel()) == net.minecraft.world.level.biome.Biome.Precipitation.SNOW;
        //#else
        //#if MC >= 1.19.4
        return level.getBiome(pos).value().getPrecipitationAt(pos) == net.minecraft.world.level.biome.Biome.Precipitation.SNOW;
        //#else
        return OldWorld.precipitationAt(level, pos) == net.minecraft.world.level.biome.Biome.Precipitation.SNOW;
        //#endif
        //#endif
    }

    /** The landing wave's particles: "ground" are bits of the block under that point, the rest as the trails'. */
    private static final pl.hammershop.client.core.Trails.Spawner GROUND = (type, x, y, z, color, size, vx, vy, vz) -> {
        if (!"ground".equals(type)) {
            SPAWN.spawn(type, x, y, z, color, size, vx, vy, vz);
            return;
        }
        ClientLevel level = mc().level;
        if (level == null) return;
        net.minecraft.world.level.block.state.BlockState below = level.getBlockState(net.minecraft.core.BlockPos.containing(x, y - 0.6, z));
        if (below.isAir() || !below.getFluidState().isEmpty()) return;
        spawningTrail = true;
        try {
            mc().particleEngine.createParticle(new net.minecraft.core.particles.BlockParticleOption(net.minecraft.core.particles.ParticleTypes.BLOCK, below), x, y, z, vx, vy, vz);
        } finally {
            spawningTrail = false;
        }
    };

    /** Ambient particles: only in the air, and the outdoor kinds (fireflies, leaves, snow …) only under the open sky. */
    private static final pl.hammershop.client.core.Trails.Spawner AMBIENT = (type, x, y, z, color, size, vx, vy, vz) -> {
        ClientLevel level = mc().level;
        if (level == null) return;
        net.minecraft.core.BlockPos pos = net.minecraft.core.BlockPos.containing(x, y, z);
        if (!level.getBlockState(pos).isAir()) return;
        if (pl.hammershop.client.core.AmbientParticles.outdoor(type)
                && pos.getY() < level.getHeight(net.minecraft.world.level.levelgen.Heightmap.Types.MOTION_BLOCKING, pos.getX(), pos.getZ())) return;
        SPAWN.spawn(type, x, y, z, color, size, vx, vy, vz);
    };

    private static net.minecraft.world.level.block.state.BlockState breaking;

    /** Before the game breaks a block for you (BlockFxMixin): what is there now. */
    public static void blockBreaking(net.minecraft.core.BlockPos pos) {
        ClientLevel level = mc().level;
        var m = Hammer.blockAnimations();
        breaking = level != null && m != null && m.onBreak() ? level.getBlockState(pos) : null;
    }

    /** The block was broken: it shrinks and fades in its colour. */
    public static void blockBroken(net.minecraft.core.BlockPos pos) {
        if (ready) Hammer.blockChanged(false);
        net.minecraft.world.level.block.state.BlockState state = breaking;
        breaking = null;
        ClientLevel level = mc().level;
        if (state == null || level == null || state.isAir()) return;
        pl.hammershop.client.core.BlockFx.broke(pos.getX(), pos.getY(), pos.getZ(), state.getMapColor(level, pos).col, System.currentTimeMillis());
    }

    /** You placed a block (BlockFxMixin): it flashes, an outline springs out and specks in its colour fly off. */
    public static void blockPlaced(net.minecraft.core.BlockPos pos) {
        if (ready) Hammer.blockChanged(true);
        ClientLevel level = mc().level;
        var m = Hammer.blockAnimations();
        if (level == null || m == null || !m.onPlace()) return;
        net.minecraft.world.level.block.state.BlockState state = level.getBlockState(pos);
        if (state.isAir()) return;
        int color = state.getMapColor(level, pos).col;
        pl.hammershop.client.core.BlockFx.placed(pos.getX(), pos.getY(), pos.getZ(), color, System.currentTimeMillis());
        if (!m.specks()) return;
        for (int i = 0; i < 10; i++) {
            // on the block's edges, a little outside it
            double a = TRAIL_RANDOM.nextDouble(), side = TRAIL_RANDOM.nextInt(4);
            double x = side == 0 ? a : side == 1 ? 1 : side == 2 ? 1 - a : 0, z = side == 0 ? 0 : side == 1 ? a : side == 2 ? 1 : 1 - a;
            x = pos.getX() + (x - 0.5) * 1.12 + 0.5;
            z = pos.getZ() + (z - 0.5) * 1.12 + 0.5;
            SPAWN.spawn("dust", x, pos.getY() + TRAIL_RANDOM.nextDouble(), z, color == 0 ? 0xE8E8E8 : color, 0.9f, 0, 0, 0);
        }
    }

    private static net.minecraft.core.particles.ParticleOptions trailParticle(String type, int color, float size) {
        return switch (type) {
            case "end_rod" -> net.minecraft.core.particles.ParticleTypes.END_ROD;
            case "flame" -> net.minecraft.core.particles.ParticleTypes.FLAME;
            //#if MC >= 1.17
            case "small_flame" -> net.minecraft.core.particles.ParticleTypes.SMALL_FLAME;
            case "snowflake" -> net.minecraft.core.particles.ParticleTypes.SNOWFLAKE;
            //#else
            // (before 1.17: no small flame and no snowflake – the flame and the snowball's crumbs)
            case "small_flame" -> net.minecraft.core.particles.ParticleTypes.FLAME;
            case "snowflake" -> net.minecraft.core.particles.ParticleTypes.ITEM_SNOWBALL;
            //#endif
            case "heart" -> net.minecraft.core.particles.ParticleTypes.HEART;
            // the emotes' own (EmoteEffects)
            case "note" -> net.minecraft.core.particles.ParticleTypes.NOTE;
            case "crit" -> net.minecraft.core.particles.ParticleTypes.CRIT;
            //#if MC >= 1.17
            case "electric_spark" -> net.minecraft.core.particles.ParticleTypes.ELECTRIC_SPARK;
            //#else
            case "electric_spark" -> net.minecraft.core.particles.ParticleTypes.FIREWORK;
            //#endif
            case "falling_water" -> net.minecraft.core.particles.ParticleTypes.FALLING_WATER;
            case "enchant" -> net.minecraft.core.particles.ParticleTypes.ENCHANT;
            case "firework" -> net.minecraft.core.particles.ParticleTypes.FIREWORK;
            case "white_ash" -> net.minecraft.core.particles.ParticleTypes.WHITE_ASH;
            // the seasons' emotes: drops of fire off the anvil, water and bubbles round a swimmer
            case "lava" -> net.minecraft.core.particles.ParticleTypes.LAVA;
            case "splash" -> net.minecraft.core.particles.ParticleTypes.SPLASH;
            case "bubble_pop" -> net.minecraft.core.particles.ParticleTypes.BUBBLE_POP;
            // the landing wave's and the ambient particles' own (Landing, AmbientParticles)
            case "poof" -> net.minecraft.core.particles.ParticleTypes.POOF;
            //#if MC >= 1.20
            case "cherry" -> net.minecraft.core.particles.ParticleTypes.CHERRY_LEAVES;
            //#elif MC >= 1.17
            case "cherry" -> net.minecraft.core.particles.ParticleTypes.FALLING_SPORE_BLOSSOM; // no cherry trees yet
            //#else
            // (no spore blossom before 1.17: pink dust drifting down)
            case "cherry" -> new net.minecraft.core.particles.BlockParticleOption(net.minecraft.core.particles.ParticleTypes.FALLING_DUST, net.minecraft.world.level.block.Blocks.PINK_WOOL.defaultBlockState());
            //#endif
            // ash, spores and souls in the air (AmbientParticles), breath in the frost (worldEffects)
            case "ash" -> net.minecraft.core.particles.ParticleTypes.ASH;
            //#if MC >= 1.17
            case "spore" -> net.minecraft.core.particles.ParticleTypes.SPORE_BLOSSOM_AIR;
            //#else
            case "spore" -> net.minecraft.core.particles.ParticleTypes.WARPED_SPORE;
            //#endif
            case "soul" -> net.minecraft.core.particles.ParticleTypes.SOUL;
            case "soul_flame" -> net.minecraft.core.particles.ParticleTypes.SOUL_FIRE_FLAME;
            //#if MC >= 1.20.3
            case "breath" -> net.minecraft.core.particles.ParticleTypes.WHITE_SMOKE;
            //#else
            case "breath" -> net.minecraft.core.particles.ParticleTypes.CLOUD;
            //#endif
            //#if MC >= 1.21.5
            case "firefly" -> net.minecraft.core.particles.ParticleTypes.FIREFLY;
            case "leaf" -> net.minecraft.core.particles.ColorParticleOption.create(net.minecraft.core.particles.ParticleTypes.TINTED_LEAVES, 0xFF000000 | color);
            //#else
            // (no fireflies in the game before 1.21.5: the glow squid's glow – it shines in the dark like one; before
            // 1.17 the end rod's spark)
            //#if MC >= 1.17
            case "firefly" -> net.minecraft.core.particles.ParticleTypes.GLOW;
            //#else
            case "firefly" -> net.minecraft.core.particles.ParticleTypes.END_ROD;
            //#endif
            case "leaf" -> new net.minecraft.core.particles.BlockParticleOption(net.minecraft.core.particles.ParticleTypes.FALLING_DUST, net.minecraft.world.level.block.Blocks.OAK_LEAVES.defaultBlockState());
            //#endif
            //#if MC >= 1.21.3
            case "dust" -> new net.minecraft.core.particles.DustParticleOptions(color, size);
            //#elif MC >= 1.17
            case "dust" -> new net.minecraft.core.particles.DustParticleOptions(new org.joml.Vector3f((color >> 16 & 255) / 255f, (color >> 8 & 255) / 255f, (color & 255) / 255f), size);
            //#else
            case "dust" -> new net.minecraft.core.particles.DustParticleOptions((color >> 16 & 255) / 255f, (color >> 8 & 255) / 255f, (color & 255) / 255f, size);
            //#endif
            default -> null;
        };
    }

    // ───────────── emotes ─────────────

    private static final float[] EMOTE = new float[pl.hammershop.client.core.Emotes.SIZE];
    private static boolean emoteFailed;

    /**
     * The emote a player plays as it is drawn, or null: another player who walks off shows none at once (they tell
     * the website too, a moment later) – the pose, the prop and the particles all go by this.
     */
    public static pl.hammershop.client.core.Emotes.Playing emoteOf(net.minecraft.client.player.AbstractClientPlayer player) {
        if (!ready || emoteFailed || player == null || ReplayFigures.figure(player)) return null; // (an emote of now has no place in a replay)
        boolean self = player == mc().player;
        if (!self && Math.abs(player.getX() - player.xo) + Math.abs(player.getZ() - player.zo) > 0.06) return null;
        return pl.hammershop.client.core.Emotes.of(self ? null : entry(player).uuid, self);
    }

    /**
     * After the player model was posed by the game (EmoteMixin): the way that player walks or stands ({@link #movePose}) and
     * the emote, if one plays, on top. limb, speed: the game's walking counter and how fast it runs; right, left: what the
     * game has the arms do.
     */
    public static void emotePose(net.minecraft.client.model.HumanoidModel<?> model, int entityId, float limb, float speed, net.minecraft.client.model.HumanoidModel.ArmPose right, net.minecraft.client.model.HumanoidModel.ArmPose left) {
        var level = mc().level;
        if (level != null && ReplayFigures.byId(level, entityId) instanceof net.minecraft.client.player.AbstractClientPlayer player) emotePose(model, player, limb, speed, right, left);
    }

    public static void emotePose(net.minecraft.client.model.HumanoidModel<?> model, net.minecraft.client.player.AbstractClientPlayer player, float limb, float speed, net.minecraft.client.model.HumanoidModel.ArmPose right, net.minecraft.client.model.HumanoidModel.ArmPose left) {
        //#if MC < 1.21.2
        // the game does not put these back each frame on this version, and the model is shared by every player
        model.head.x = 0;
        model.head.z = 0;
        model.head.zRot = 0;
        model.body.x = 0;
        model.body.z = 0;
        model.body.zRot = 0;
        model.rightLeg.x = -1.9F;
        model.leftLeg.x = 1.9F;
        //#endif
        if (ready && !emoteFailed) {
            try {
                pl.hammershop.client.core.Emotes.Playing emote = emoteOf(player);
                if (pl.hammershop.client.core.Movers.on()) movePose(model, player, limb, speed, right, left, emote != null);
                if (emote != null && pl.hammershop.client.core.Emotes.poseAt(emote, System.currentTimeMillis(), EMOTE)) {
                    if (emote.duo()) faceThePartner(player, emote);
                    applyEmote(model, EMOTE);
                }
            } catch (RuntimeException e) {
                emoteFailed = true;
                Log.warn("Nie udało się pokazać emotki – wyłączam je do końca gry", e);
            }
        }
        //#if MC < 1.21.2
        // here the second skin layer is a copy of the first one, made before us: copy it again
        model.hat.copyFrom(model.head);
        if (model instanceof net.minecraft.client.model.PlayerModel<?> pm) {
            pm.jacket.copyFrom(model.body);
            pm.leftSleeve.copyFrom(model.leftArm);
            pm.rightSleeve.copyFrom(model.rightArm);
            pm.leftPants.copyFrom(model.leftLeg);
            pm.rightPants.copyFrom(model.rightLeg);
        }
        //#endif
    }

    /**
     * A duo emote: the drawn body turns to the partner and steps towards them as far as the two stand apart (so hands
     * meet at 1–3 blocks); the partner out of sight – it plays where it stands. Only the drawing: the real player
     * never moves or turns.
     */
    private static void faceThePartner(net.minecraft.client.player.AbstractClientPlayer player, pl.hammershop.client.core.Emotes.Playing emote) {
        int step = pl.hammershop.client.core.Emotes.STEP;
        if (!othersOf(player, emote)) {
            EMOTE[pl.hammershop.client.core.Emotes.FACE] = 0;
            EMOTE[step] = 0;
            return;
        }
        double dx = OTHERS_AT[0] - player.getX(), dz = OTHERS_AT[1] - player.getZ();
        EMOTE[pl.hammershop.client.core.Emotes.FACE] = pl.hammershop.client.core.Duo.face(player.yBodyRot, player.getX(), player.getZ(), OTHERS_AT[0], OTHERS_AT[1]);
        float s = Float.isNaN(EMOTE[step]) ? 0 : EMOTE[step];
        EMOTE[step] = s * pl.hammershop.client.core.Duo.reach(emote.id(), Math.sqrt(dx * dx + dz * dz), emote.count());
    }

    /** How far the drawn body of somebody in an emote played together is turned to the others at this moment (radians). */
    static float groupTurn(net.minecraft.client.player.AbstractClientPlayer player, pl.hammershop.client.core.Emotes.Playing emote) {
        if (!othersOf(player, emote)) return 0;
        return pl.hammershop.client.core.Duo.face(player.yBodyRot, player.getX(), player.getZ(), OTHERS_AT[0], OTHERS_AT[1])
                * pl.hammershop.client.core.Emotes.weight(emote.id(), emote.seconds(System.currentTimeMillis()));
    }

    /** Everybody who plays an emote in this frame, for the light shows (ShowRenderer). `partial`: how far between two ticks this frame is. */
    static void emoteShows(ClientLevel level, net.minecraft.world.phys.Vec3 eye, float partial) {
        pl.hammershop.client.core.EmoteShow.begin();
        if (!ready || emoteFailed || !pl.hammershop.client.core.EmoteShow.on()) return;
        long now = System.currentTimeMillis();
        for (net.minecraft.client.player.AbstractClientPlayer player : level.players()) {
            if (player.isInvisible() || player.isSpectator() || player.isSleeping() || !player.isAlive()) continue;
            pl.hammershop.client.core.Emotes.Playing emote = emoteOf(player);
            if (emote == null) continue;
            double x = player.xo + (player.getX() - player.xo) * partial, y = player.yo + (player.getY() - player.yo) * partial, z = player.zo + (player.getZ() - player.zo) * partial;
            float yaw = player.yBodyRotO + (player.yBodyRot - player.yBodyRotO) * partial;
            double ahead = 0;
            if (emote.duo() && othersOf(player, emote)) {
                double dx = OTHERS_AT[0] - x, dz = OTHERS_AT[1] - z;
                ahead = Math.sqrt(dx * dx + dz * dz);
                if (ahead > 1e-3) yaw = (float) Math.toDegrees(Math.atan2(-dx, dz));
                if (emote.crew() == null) ahead /= 2; // (half-way to the partner)
            }
            double away = Math.sqrt(eye.distanceToSqr(x, y + 1, z));
            pl.hammershop.client.core.EmoteShow.add(emote.id(), emote.seconds(now), emote.role(), emote.count(), (float) Math.min(4, ahead), x, y, z, yaw, player.getId(), away);
        }
    }

    /** The light somebody who plays an emote is drawn in ({@link pl.hammershop.client.core.EmoteShow#lit}, EmoteLightMixin). */
    public static int stageLight(net.minecraft.world.entity.Entity entity, int packed) {
        if (!ready || emoteFailed || !(entity instanceof net.minecraft.client.player.AbstractClientPlayer player)) return packed;
        pl.hammershop.client.core.Emotes.Playing emote = emoteOf(player);
        return emote == null ? packed : pl.hammershop.client.core.EmoteShow.lit(packed, emote.id(), emote.seconds(System.currentTimeMillis()));
    }

    /** A score stands under the names now (the scoreboard's „below name” place): the name itself is a line higher then. */
    static boolean scoresUnderNames(net.minecraft.client.multiplayer.ClientLevel level) {
        //#if MC >= 1.20.2
        return level.getScoreboard().getDisplayObjective(net.minecraft.world.scores.DisplaySlot.BELOW_NAME) != null;
        //#else
        return level.getScoreboard().getDisplayObjective(2) != null;
        //#endif
    }

    /** The account a drawn player's looks, emotes and reactions are kept under (see account). */
    static String accountOf(net.minecraft.client.player.AbstractClientPlayer player) {
        return entry(player).uuid;
    }

    private static final double[] OTHERS_AT = new double[2];

    /** Where an emote played together looks (x, z in OTHERS_AT): the partner of a pair, the middle of a crew. false: nobody of them is here. */
    private static boolean othersOf(net.minecraft.client.player.AbstractClientPlayer player, pl.hammershop.client.core.Emotes.Playing emote) {
        if (emote == null) return false;
        if (emote.crew() == null) {
            net.minecraft.client.player.AbstractClientPlayer p = partnerOf(player, emote);
            if (p == null) return false;
            OTHERS_AT[0] = p.getX();
            OTHERS_AT[1] = p.getZ();
            return true;
        }
        var level = mc().level;
        if (level == null) return false;
        double x = 0, z = 0;
        int n = 0;
        for (net.minecraft.client.player.AbstractClientPlayer p : level.players()) {
            if (p.isSpectator() || !emote.crew().contains(p == mc().player ? INSTANCE.playerUuid() : entry(p).uuid)) continue;
            x += p.getX();
            z += p.getZ();
            n++;
        }
        if (n < 2) return false;
        OTHERS_AT[0] = x / n;
        OTHERS_AT[1] = z / n;
        double dx = OTHERS_AT[0] - player.getX(), dz = OTHERS_AT[1] - player.getZ();
        return dx * dx + dz * dz < 64; // (one of them left: the others do not reach across the map)
    }

    /** The player a duo emote is played with, when drawn now (yourself included – it may be you), or null. */
    private static net.minecraft.client.player.AbstractClientPlayer partnerOf(net.minecraft.client.player.AbstractClientPlayer player, pl.hammershop.client.core.Emotes.Playing emote) {
        var level = mc().level;
        if (level == null || emote == null || emote.with() == null) return null;
        for (net.minecraft.client.player.AbstractClientPlayer p : level.players()) {
            if (p == player || p.isSpectator()) continue;
            String id = p == mc().player ? INSTANCE.playerUuid() : entry(p).uuid;
            if (emote.with().equals(id)) return p;
        }
        return null;
    }

    private static final float[] RIG = new float[pl.hammershop.client.core.EmoteRig.SIZE];

    /**
     * Lays an emote's pose (Emotes.pose) over the game's: the model's joints go through EmoteRig – the same sums the
     * emote wheel's figure is drawn with – and come back moved (bent, leaning, swaying, hopping, turned).
     */
    static void applyEmote(net.minecraft.client.model.HumanoidModel<?> m, float[] o) {
        if (!(o[pl.hammershop.client.core.Emotes.WEIGHT] > 0)) return;
        rig(m, false);
        pl.hammershop.client.core.EmoteRig.apply(o, RIG);
        rig(m, true);
    }

    private static final pl.hammershop.client.core.Movers.Seen SEEN = new pl.hammershop.client.core.Movers.Seen();

    /**
     * „Chód” and „Poza” ({@link pl.hammershop.client.core.Movers}): what the game says about this player goes in, the joints
     * come back moved. The arm of a blow, a bow, a shield, a meal, a loaded crossbow or a spear is told apart by the game's own
     * words for it, so that arm stays the game's.
     */
    private static void movePose(net.minecraft.client.model.HumanoidModel<?> m, net.minecraft.client.player.AbstractClientPlayer p, float limb, float speed, net.minecraft.client.model.HumanoidModel.ArmPose right, net.minecraft.client.model.HumanoidModel.ArmPose left, boolean emote) {
        boolean self = ReplayFigures.me(p);
        String who = self ? INSTANCE.playerUuid() : entry(p).uuid;
        pl.hammershop.client.core.Movers.Seen s = SEEN;
        s.limb = limb;
        s.speed = Math.min(1, Math.abs(speed));
        s.bodyYaw = p.yBodyRot;
        s.sprinting = p.isSprinting();
        s.grounded = grounded(p);
        s.rise = (float) (p.getY() - p.yo);
        s.floats = p.isInWater() || abilities(p).flying;
        s.hurt = p.hurtTime > 0;
        s.upright = !emote && p.getPose() == net.minecraft.world.entity.Pose.STANDING && p.getSwimAmount(1) <= 0 && !p.isPassenger() && !p.onClimbable()
            && !p.isFallFlying() && !p.isAutoSpinAttack() && !p.isSpectator() && p.deathTime <= 0;
        boolean leftHanded = p.getMainArm() == net.minecraft.world.entity.HumanoidArm.LEFT;
        s.rightHolds = right != net.minecraft.client.model.HumanoidModel.ArmPose.EMPTY;
        s.leftHolds = left != net.minecraft.client.model.HumanoidModel.ArmPose.EMPTY;
        boolean both = right.isTwoHanded() || left.isTwoHanded();
        s.rightBusy = both || s.rightHolds && right != net.minecraft.client.model.HumanoidModel.ArmPose.ITEM;
        s.leftBusy = both || s.leftHolds && left != net.minecraft.client.model.HumanoidModel.ArmPose.ITEM;
        // a blow, a dig, a block placed; a meal has no arm pose of its own
        //#if MC >= 26.3
        boolean swings = p.isSwinging();
        var swing = p.getCurrentSwing();
        boolean offHand = swing != null && swing.hand() == net.minecraft.world.InteractionHand.OFF_HAND;
        //#else
        boolean swings = p.swinging || p.attackAnim > 0;
        boolean offHand = p.swingingArm == net.minecraft.world.InteractionHand.OFF_HAND;
        //#endif
        if (swings) {
            if (offHand == leftHanded) s.rightBusy = true;
            else s.leftBusy = true;
        }
        if (p.isUsingItem()) {
            if ((p.getUsedItemHand() == net.minecraft.world.InteractionHand.OFF_HAND) == leftHanded) s.rightBusy = true;
            else s.leftBusy = true;
        }
        rig(m, false);
        if (pl.hammershop.client.core.Movers.pose(who, self, s, System.currentTimeMillis(), RIG)) rig(m, true);
    }

    /** The whole model into the rig (store = false) or back out of it. */
    private static void rig(net.minecraft.client.model.HumanoidModel<?> m, boolean store) {
        joints(m.head, pl.hammershop.client.core.EmoteRig.HEAD, store);
        joints(m.body, pl.hammershop.client.core.EmoteRig.BODY, store);
        joints(m.rightArm, pl.hammershop.client.core.EmoteRig.RIGHT_ARM, store);
        joints(m.leftArm, pl.hammershop.client.core.EmoteRig.LEFT_ARM, store);
        joints(m.rightLeg, pl.hammershop.client.core.EmoteRig.RIGHT_LEG, store);
        joints(m.leftLeg, pl.hammershop.client.core.EmoteRig.LEFT_LEG, store);
    }

    /** A model part's place and rotation into the rig (store = false) or back out of it. */
    private static void joints(net.minecraft.client.model.geom.ModelPart part, int at, boolean store) {
        if (store) {
            part.x = RIG[at];
            part.y = RIG[at + 1];
            part.z = RIG[at + 2];
            part.xRot = RIG[at + 3];
            part.yRot = RIG[at + 4];
            part.zRot = RIG[at + 5];
        } else {
            RIG[at] = part.x;
            RIG[at + 1] = part.y;
            RIG[at + 2] = part.z;
            RIG[at + 3] = part.xRot;
            RIG[at + 4] = part.yRot;
            RIG[at + 5] = part.zRot;
        }
    }

    /** Called by the player renderer's constructor (PlayerLayersMixin): one more layer for the cosmetics. */
    @SuppressWarnings({"unchecked", "rawtypes"})
    public static void addCosmeticsLayer(Object renderer, boolean slim) {
        try {
            ((pl.hammershop.client.fabric.mixin.LivingRendererAccessor) renderer).hammer$addLayer(new CosmeticsLayer((net.minecraft.client.renderer.entity.RenderLayerParent) renderer, slim));
        } catch (RuntimeException | LinkageError e) {
            Log.warn("Nie udało się dodać warstwy dodatków", e);
        }
    }

    private static boolean badgesChecked;

    /**
     * Once, when the main menu is first drawn (the game's fonts are loaded by then): the two badges of the player
     * list must be glyphs of our own font. The automatic tests of every supported game version wait for this line.
     */
    private static void checkBadges() {
        try {
            int h = mc().font.width(badge(1));
            int plus = mc().font.width(badge(2));
            // A font that did not load draws the same "missing" box for both.
            boolean fine = h >= 9 && h <= 13 && plus >= h + 3;
            Log.info("Znaczki listy graczy: " + (fine ? "OK" : "BŁĄD") + " (Hammer " + h + " px, Hammer+ " + plus + " px)");
        } catch (RuntimeException e) {
            Log.warn("Znaczki listy graczy: BŁĄD", e);
        }
    }

    static void drawScreen(GuiGraphicsExtractor g, UiScreen ui) {
        if (!ok()) return;
        if (!badgesChecked && ui instanceof MainMenuScreen) {
            badgesChecked = true;
            checkBadges();
        }
        Minecraft mc = mc();
        boolean drawn;
        GFX.begin(g);
        try {
            drawn = Hammer.renderScreen(ui, GFX, mouseX(mc), mouseY(mc));
        } finally {
            GFX.end();
        }
        if (!drawn) {
            // Never let one of our screens take the game down: close it; a broken main menu gives way to the vanilla one.
            if (ui instanceof MainMenuScreen) menuBroken = true;
            // a server or options screen of ours that failed gives way to the game's own one
            setScreen(OwnScreens.fallback(ui));
        }
    }

    /** Our buttons on the vanilla pause menu. */
    public static void pauseOverlay(GuiGraphicsExtractor g) {
        if (!ok()) return;
        Minecraft mc = mc();
        GFX.begin(g);
        try {
            Hammer.renderPauseOverlay(GFX, mouseX(mc), mouseY(mc));
        } finally {
            GFX.end();
        }
        pauseDrawn = System.nanoTime();
    }

    private static long chatTabsDrawn;

    /** The open chat is drawn: our tabs over it. */
    public static void chatOverlay(GuiGraphicsExtractor g) {
        if (!ok() || !Hammer.chatTabs()) return;
        Minecraft mc = mc();
        GFX.begin(g);
        try {
            Hammer.renderChatTabs(GFX, mouseX(mc), mouseY(mc));
        } finally {
            GFX.end();
        }
        chatTabsDrawn = System.nanoTime();
    }

    /** Whether the chat shows this message under the chosen tab. */
    public static boolean chatShows(Component message) {
        if (!ready || message == null || !Hammer.chatFiltered()) return true;
        try {
            return Hammer.chatShows(message.getString(), mc().getUser().getName(), INSTANCE.onlinePlayerNames());
        } catch (RuntimeException e) {
            return true;
        }
    }

    /** The chat's lines again from all its messages (another tab was chosen). */
    private static void refilterChat() {
        Minecraft mc = mc();
        //#if MC >= 26.2
        Object chat = mc.gui.hud.getChat();
        //#else
        Object chat = mc.gui.getChat();
        //#endif
        ((ChatAccessor) chat).hammerRefreshTrimmed();
    }

    private static long anvilDrawn;

    /** The open anvil is drawn: our plate beside it (its window is 176 wide). */
    public static void anvilOverlay(GuiGraphicsExtractor g, int left) {
        if (!ok()) return;
        Minecraft mc = mc();
        GFX.begin(g);
        try {
            Hammer.renderAnvil(GFX, left, left + 176, mouseX(mc), mouseY(mc));
        } finally {
            GFX.end();
        }
        anvilDrawn = System.nanoTime();
    }

    @Override
    public pl.hammershop.client.core.Replay.Stage replayStage() {
        return ReplayFigures.INSTANCE;
    }

    @Override
    public Object screenNow() {
        return screen() instanceof BridgeScreen ? null : screen();
    }

    @Override
    public void showAgain(Object screen) {
        setScreen((Screen) screen);
    }

    @Override
    public java.util.List<Enchanted> enchantedItems() {
        return EnchantTips.items(player());
    }

    @Override
    public boolean enchantFits(Object stack, String id) {
        return EnchantTips.fits(stack, id);
    }

    static boolean running() {
        return ready;
    }

    static boolean shiftHeld() {
        return physicalDown(InputConstants.KEY_LSHIFT) || physicalDown(InputConstants.KEY_RSHIFT);
    }

    /** A left click while the pause menu (with our buttons) is showing; true = one of our buttons took it. */
    public static boolean pauseClick() {
        if (ready && screen() instanceof net.minecraft.client.gui.screens.DeathScreen death) {
            if (!Hammer.canReplay() || !pl.hammershop.client.screens.DialogScreen.replayClicked(mouseX(mc()), mouseY(mc()))) return false;
            INSTANCE.clickSound();
            Hammer.open(new pl.hammershop.client.screens.ReplayScreen(death));
            return true;
        }
        if (ready && screen() instanceof net.minecraft.client.gui.screens.inventory.AnvilScreen) {
            return System.nanoTime() - anvilDrawn < 500_000_000L && Hammer.anvilClick(mouseX(mc()), mouseY(mc()));
        }
        if (ready && screen() instanceof net.minecraft.client.gui.screens.ChatScreen) {
            if (System.nanoTime() - chatTabsDrawn > 500_000_000L) return false;
            Minecraft mc = mc();
            int r = Hammer.chatTabClick(mouseX(mc), mouseY(mc));
            if (r > 0) refilterChat();
            return r >= 0;
        }
        if (!ready || System.nanoTime() - pauseDrawn > 500_000_000L || !(screen() instanceof PauseScreen)) return false;
        Minecraft mc = mc();
        return Hammer.pauseClick(mouseX(mc), mouseY(mc));
    }

    static float mouseX(Minecraft mc) {
        Window w = mc.getWindow();
        //#if MC >= 26.4
        return (float) mc.mouseHandler.getScaledXPos(w);
        //#else
        return (float) (mc.mouseHandler.xpos() * w.getGuiScaledWidth() / Math.max(1, w.getScreenWidth()));
        //#endif
    }

    static float mouseY(Minecraft mc) {
        Window w = mc.getWindow();
        //#if MC >= 26.4
        return (float) mc.mouseHandler.getScaledYPos(w);
        //#else
        return (float) (mc.mouseHandler.ypos() * w.getGuiScaledHeight() / Math.max(1, w.getScreenHeight()));
        //#endif
    }

    //#if MC >= 26.4
    // 26.4 no longer tells which mouse buttons are held: MouseMixin passes the presses and releases the game took.
    private static boolean leftHeld;
    private static boolean rightHeld;

    public static void mouseButton(int button, boolean down) {
        if (button == InputConstants.MOUSE_BUTTON_LEFT) leftHeld = down;
        else if (button == InputConstants.MOUSE_BUTTON_RIGHT) rightHeld = down;
    }
    //#endif

    static Screen screen() {
        //#if MC >= 26.2
        return mc().gui.screen();
        //#else
        return mc().screen;
        //#endif
    }

    public static void setScreen(Screen screen) {
        //#if MC >= 26.2
        mc().gui.setScreen(screen);
        //#else
        mc().setScreen(screen);
        //#endif
    }

    /** Physical state of one of our keys – also while a screen is open (key bindings are released then). */
    static boolean rawKeyDown(String id) {
        KeyMapping mapping = KEYS.get(id);
        if (mapping == null || mapping.isUnbound()) return false;
        InputConstants.Key key = InputConstants.getKey(mapping.saveString());
        if (key.getType() != InputConstants.Type.KEYSYM || key.getValue() < 0) return false;
        return physicalDown(key.getValue());
    }

    /** Physical state of a keyboard key (its GLFW code). */
    private static boolean physicalDown(int code) {
        //#if MC >= 26.3
        return InputConstants.isKeyDown(code);
        //#elif MC >= 1.21.9
        return InputConstants.isKeyDown(mc().getWindow(), code);
        //#else
        return InputConstants.isKeyDown(mc().getWindow().getWindow(), code);
        //#endif
    }

    // ───────────── Platform ─────────────

    @Override
    public boolean supports(Feature feature) {
        // the game's options are objects our screen can read and set from 1.19 on; older games keep their own screen
        //#if MC < 1.19
        if (feature == Feature.OPTIONS_SCREEN) return false;
        //#endif
        // Realms in the Hammer look listens to the game's own Realms data, which has a place of its own from 1.20.2 on
        //#if MC >= 1.20.2
        if (feature == Feature.REALMS_SCREEN) return true;
        //#else
        if (feature == Feature.REALMS_SCREEN) return false;
        //#endif
        if (feature == Feature.WORLD_SCALE) return WorldScale.possible();
        // the block outline's thickness is a setting of the game's own drawing only from 1.21.11 on (OutlineMixin)
        // motion blur needs post effects whose targets live from frame to frame (1.21.6 on)
        //#if MC < 1.21.8
        if (feature == Feature.MOTION_BLUR) return false;
        if (feature == Feature.PHOTO_FILTERS || feature == Feature.SATURATION) return ColorPass.works();
        //#else
        if (feature == Feature.PHOTO_FILTERS) return !photoFailed;
        //#endif
        //#if MC >= 1.21.11
        return true;
        //#else
        return feature != Feature.OUTLINE_WIDTH;
        //#endif
    }

    // ───────────── „Pełny ekran bez ramki” ─────────────

    private static boolean windowSeen;

    @Override
    public Boolean ownBorderless() {
        //#if MC >= 26.3
        return !mc().options.exclusiveFullscreen().get(); // the game's full screen is one without a frame unless this is on
        //#else
        return null;
        //#endif
    }

    @Override
    public boolean fullscreen() {
        //#if MC >= 1.19
        return mc().getWindow() != null && mc().options != null && mc().options.fullscreen().get();
        //#else
        return mc().getWindow() != null && mc().getWindow().isFullscreen();
        //#endif
    }

    @Override
    public void borderless(boolean on, boolean byHand) {
        Minecraft mc = mc();
        if (mc.getWindow() == null || mc.options == null) return;
        frame(on, byHand);
        boolean fill = on && Hammer.config().borderless; // („Zawsze” fills the screen; going live never makes a full screen out of a window)
        //#if MC >= 1.19
        if (fill && !mc.options.fullscreen().get()) mc.options.fullscreen().set(true);
        //#else
        if (fill && !mc.getWindow().isFullscreen()) {
            mc.getWindow().toggleFullScreen();
            mc.options.fullscreen = mc.getWindow().isFullscreen();
        }
        //#endif
        mc.options.save();
    }

    private static void frame(boolean on, boolean byHand) {
        Minecraft mc = mc();
        //#if MC >= 26.3
        // not „Zawsze” any more in the launcher: the game's own option stays as the player has it – but what a live took goes back
        pl.hammershop.client.core.Config c = Hammer.config();
        boolean now = mc.options.exclusiveFullscreen().get();
        boolean exclusive = !on && (now || byHand || c.borderlessNever || c.borderlessLent);
        boolean lent = on && !c.borderless && (now || byHand || c.borderlessLent);
        if (lent != c.borderlessLent) {
            c.borderlessLent = lent;
            c.markDirty();
        }
        if (exclusive != now) mc.options.exclusiveFullscreen().set(exclusive);
        //#else
        BorderlessWindow window = (BorderlessWindow) (Object) mc.getWindow();
        if (window.hammer$bare() != BorderlessWindow.wanted()) window.hammer$again();
        //#endif
    }

    private static int looks;

    /** Four times a second: a window without a frame stands where it should ({@link BorderlessWindow#hammer$settle}; newer games see to it themselves). */
    private static void settle() {
        //#if MC < 26.3
        if (mc().getWindow() != null) ((BorderlessWindow) (Object) mc().getWindow()).hammer$settle();
        //#endif
    }

    private static String windowSaid = "";

    /** One line in the log whenever the game's window becomes another kind of one: whether a live chat can be seen over it at all. */
    private static void windowNote() {
        Minecraft mc = mc();
        if (mc.getWindow() == null || mc.options == null) return;
        //#if MC >= 1.19
        boolean full = mc.options.fullscreen().get();
        //#else
        boolean full = mc.getWindow().isFullscreen();
        //#endif
        //#if MC >= 26.3
        boolean bare = !mc.options.exclusiveFullscreen().get();
        //#else
        boolean bare = ((BorderlessWindow) (Object) mc.getWindow()).hammer$bare();
        //#endif
        String now = !full ? "okno" : bare ? "pełny ekran bez ramki (inne okna mogą być nad grą)" : "zwykły pełny ekran (zasłania inne okna)";
        if (now.equals(windowSaid)) return;
        windowSaid = now;
        Log.info("Okno gry: " + now + (Hammer.config() != null && Hammer.config().live() ? ", działa program do live’ów" : ""));
    }

    /** Once, when the game runs: a window made before our settings were read, and what the last game left behind. */
    private static void firstFrame() {
        if (windowSeen || Hammer.config() == null || mc().getWindow() == null) return;
        windowSeen = true;
        frame(pl.hammershop.client.core.WindowFrame.on(), false);
    }

    @Override
    public String minecraftVersion() {
        return FabricLoader.getInstance().getModContainer("minecraft").map(m -> m.getMetadata().getVersion().getFriendlyString()).orElse("?");
    }

    @Override
    public Path configDir() {
        return FabricLoader.getInstance().getConfigDir();
    }

    @Override
    public String language() {
        Options o = mc().options;
        return o == null || o.languageCode == null ? "en_us" : o.languageCode;
    }

    @Override
    public Game game() {
        return this;
    }

    @Override
    public void show(UiScreen screen) {
        // „Back” on a screen of ours that stands in for one of the game's goes where the game's would (the pause menu)
        Screen back = screen == null ? OwnScreens.backOf(screen()) : null;
        setScreen(screen == null ? back : new BridgeScreen(screen));
    }

    private static Servers serverBook;
    private static boolean serverBookFailed;

    @Override
    public Servers servers() {
        if (serverBookFailed) return null;
        if (serverBook == null) serverBook = OwnScreens.guarded(Servers.class, ServerBook.INSTANCE, () -> serverBookFailed = true);
        return serverBook;
    }

    private static Worlds worldBook;
    private static boolean worldBookFailed;

    @Override
    public Worlds worlds() {
        if (worldBookFailed) return null;
        if (worldBook == null) worldBook = OwnScreens.guarded(Worlds.class, WorldBook.INSTANCE, () -> worldBookFailed = true);
        return worldBook;
    }

    private static Platform.PauseBook pauseBook;
    private static boolean pauseBookFailed;

    @Override
    public Platform.PauseBook pauseBook() {
        if (pauseBookFailed) return null;
        if (pauseBook == null) pauseBook = OwnScreens.guarded(Platform.PauseBook.class, PauseMenuBook.INSTANCE, () -> pauseBookFailed = true);
        return pauseBook;
    }

    //#if MC >= 1.20.2
    private static RealmBook realmBook;
    private static boolean realmBookFailed;

    @Override
    public RealmBook realms() {
        if (realmBookFailed) return null;
        if (realmBook == null) realmBook = OwnScreens.guarded(RealmBook.class, RealmsBook.INSTANCE, () -> realmBookFailed = true);
        return realmBook;
    }
    //#endif

    //#if MC >= 1.19
    private static OptionBook optionBook;
    private static boolean optionBookFailed;

    @Override
    public OptionBook options() {
        if (optionBookFailed || !GameOpts.INSTANCE.usable()) return null;
        if (optionBook == null) optionBook = OwnScreens.guarded(OptionBook.class, GameOpts.INSTANCE, () -> optionBookFailed = true);
        return optionBook;
    }
    //#endif

    /** A vanilla screen {@link #showVanilla} opens on the next tick. */
    private static volatile Runnable pendingOpen;

    @Override
    public void showVanilla(Vanilla which, UiScreen back) {
        // Not now: our clicks are handled while the frame is drawn. With no world yet, the world list opens
        // „Create world” at once and that draws a nested frame (1.20.1: Fabric's screen events then crash on a
        // missing screen). The next tick opens it, outside the frame.
        pendingOpen = () -> openVanilla(which, back);
    }

    private static void openVanilla(Vanilla which, UiScreen back) {
        Minecraft mc = mc();
        // asked for from a screen of ours that stands in for one of the game's: „Back” leads where that one led
        Screen parent = back == null ? OwnScreens.backOf(screen()) : new BridgeScreen(back);
        switch (which) {
            // the game's own lists, asked for on purpose: these are never swapped for ours
            case SINGLEPLAYER -> setScreen(OwnScreens.classic(new SelectWorldScreen(parent)));
            case MULTIPLAYER -> setScreen(OwnScreens.classic(new JoinMultiplayerScreen(parent)));
            case CONTROLS -> setScreen(new KeyBindsScreen(parent, mc.options));
            case REALMS -> openRealms(parent);
            //#if MC >= 26.1 && MC < 26.3
            default -> setScreen(OwnScreens.classic(new OptionsScreen(parent, mc.options, mc.level != null)));
            //#else
            default -> setScreen(OwnScreens.classic(new OptionsScreen(parent, mc.options)));
            //#endif
        }
    }

    /** The game's own Realms screen, opened as the game's title screen opens it; „back” there leads to `parent`. */
    private static void openRealms(Screen parent) {
        if (!mc().allowsMultiplayer()) return; // the title screen's Realms button is greyed out then
        //#if MC < 1.17
        new net.minecraft.realms.RealmsBridge().switchToRealms(parent);
        //#else
        setScreen(OwnScreens.classic(new com.mojang.realmsclient.RealmsMainScreen(parent)));
        //#endif
    }

    @Override
    public String realmsBlocked() {
        // the same check as the title screen's; its short reason in the game's own words
        return mc().allowsMultiplayer() ? null : net.minecraft.client.resources.language.I18n.get("title.multiplayer.disabled");
    }

    @Override
    public void quit() {
        mc().stop();
    }

    @Override
    public void openUrl(String url) {
        if (url == null || !url.startsWith("https://")) return;
        try {
            //#if MC >= 26.3
            com.mojang.blaze3d.Blaze3D.openUri(java.net.URI.create(url));
            //#else
            Util.getPlatform().openUri(url);
            //#endif
        } catch (RuntimeException e) {
            Log.warn("Nie udało się otworzyć " + url, e);
        }
    }

    @Override
    public void clickSound() {
        //#if MC >= 26.4
        mc().getSoundManager().play(SimpleSoundInstance.forUI(SoundEvents.UI_BUTTON_CLICK)); // pitch 1, volume 0.25 – as before
        //#else
        mc().getSoundManager().play(SimpleSoundInstance.forUI(SoundEvents.UI_BUTTON_CLICK, 1.0F));
        //#endif
    }

    @Override
    public String clipboard() {
        String s = mc().keyboardHandler.getClipboard();
        return s == null ? "" : s;
    }

    @Override
    public void setClipboard(String text) {
        mc().keyboardHandler.setClipboard(text);
    }

    @Override
    public void sendChat(String text) {
        Minecraft mc = mc();
        if (mc.player == null || text == null || text.isBlank()) return;
        //#if MC >= 1.19.3
        mc.player.connection.sendChat(text);
        //#else
        //#elif MC >= 1.19
        mc.player.chatSigned(text, null);
        //#else
        mc.player.chat(text);
        //#endif
    }

    @Override
    public void localChat(String text) {
        Minecraft mc = mc();
        if (mc.player == null || text == null) return;
        Component line = Component.literal("Hammer » ").withStyle(net.minecraft.ChatFormatting.GOLD)
                .append(Component.literal(text).withStyle(net.minecraft.ChatFormatting.GRAY));
        addLocal(mc, line);
    }

    @Override
    public void localChatAction(String text, String action, String command, String hover) {
        localChatActions(text, java.util.List.<String[]>of(new String[]{action, command, hover}));
    }

    @Override
    public void localChatActions(String text, java.util.List<String[]> actions) {
        Minecraft mc = mc();
        if (mc.player == null || text == null) return;
        net.minecraft.network.chat.MutableComponent line = Component.literal("Hammer » ").withStyle(net.minecraft.ChatFormatting.GOLD)
                .append(Component.literal(text).withStyle(net.minecraft.ChatFormatting.GRAY));
        for (String[] a : actions) {
            net.minecraft.network.chat.Style style = net.minecraft.network.chat.Style.EMPTY.withColor(net.minecraft.ChatFormatting.AQUA).withUnderlined(true);
            Component hint = Component.literal(a[2] == null ? a[0] : a[2]);
            //#if MC >= 1.21.5
            style = style.withClickEvent(new net.minecraft.network.chat.ClickEvent.RunCommand("/" + a[1])).withHoverEvent(new net.minecraft.network.chat.HoverEvent.ShowText(hint));
            //#else
            style = style.withClickEvent(new net.minecraft.network.chat.ClickEvent(net.minecraft.network.chat.ClickEvent.Action.RUN_COMMAND, "/" + a[1]))
                    .withHoverEvent(new net.minecraft.network.chat.HoverEvent(net.minecraft.network.chat.HoverEvent.Action.SHOW_TEXT, hint));
            //#endif
            line.append(Component.literal(" "));
            line.append(Component.literal("[" + a[0] + "]").withStyle(style));
        }
        addLocal(mc, line);
    }

    private static void addLocal(Minecraft mc, Component line) {
        //#if MC >= 26.2
        mc.gui.hud.getChat().addClientSystemMessage(line);
        //#elif MC >= 26.1
        mc.gui.getChat().addClientSystemMessage(line);
        //#else
        mc.gui.getChat().addMessage(line);
        //#endif
    }

    @Override
    public void actionBar(String text) {
        if (!ready || mc().player == null) return;
        try {
            //#if MC >= 26.2
            mc().player.sendOverlayMessage(Component.literal(text));
            //#else
            mc().gui.setOverlayMessage(Component.literal(text), false);
            //#endif
        } catch (RuntimeException e) {
            localChat(text);
        }
    }

    @Override
    public void pingSound() {
        mentionSound();
    }

    @Override
    public int[] pictureSize() {
        var window = Minecraft.getInstance().getWindow();
        return new int[] {window.getWidth(), window.getHeight()};
    }

    @Override
    public void softSound(int kind) {
        // 0 = a warning: one low, quiet note; 1 = the timer: a clear bell; 2 = a ping: a short bright drop
        var sound = kind == 1 ? SoundEvents.NOTE_BLOCK_BELL : kind == 2 ? SoundEvents.NOTE_BLOCK_PLING : SoundEvents.NOTE_BLOCK_BASS;
        float pitch = kind == 1 ? 1.2F : kind == 2 ? 1.75F : 0.8F;
        //#if MC >= 26.4
        mc().getSoundManager().play(SimpleSoundInstance.forUI(sound, pitch, kind == 1 ? 0.7F : kind == 2 ? 0.6F : 0.45F));
        //#else
        mc().getSoundManager().play(SimpleSoundInstance.forUI(sound, pitch));
        //#endif
    }

    @Override
    public boolean aimBlock(double[] out, double reach) {
        LocalPlayer me = player();
        if (me == null || mc().level == null) return false;
        net.minecraft.world.phys.Vec3 eye = me.getEyePosition(1.0F), way = me.getViewVector(1.0F);
        // (what one can walk into: a ping is not caught by the grass and the flowers in front of it)
        BlockHitResult hit = mc().level.clip(new net.minecraft.world.level.ClipContext(eye, eye.add(way.x * reach, way.y * reach, way.z * reach),
            net.minecraft.world.level.ClipContext.Block.COLLIDER, net.minecraft.world.level.ClipContext.Fluid.NONE, me));
        if (hit.getType() != HitResult.Type.BLOCK) return false;
        out[0] = hit.getLocation().x;
        out[1] = hit.getLocation().y;
        out[2] = hit.getLocation().z;
        return true;
    }

    @Override
    public boolean aimedBlock(int[] out, double reach) {
        LocalPlayer me = player();
        if (me == null || mc().level == null) return false;
        net.minecraft.world.phys.Vec3 eye = me.getEyePosition(1.0F), way = me.getViewVector(1.0F);
        BlockHitResult hit = mc().level.clip(new net.minecraft.world.level.ClipContext(eye, eye.add(way.x * reach, way.y * reach, way.z * reach),
            net.minecraft.world.level.ClipContext.Block.OUTLINE, net.minecraft.world.level.ClipContext.Fluid.NONE, me));
        if (hit.getType() != HitResult.Type.BLOCK) return false;
        out[0] = hit.getBlockPos().getX();
        out[1] = hit.getBlockPos().getY();
        out[2] = hit.getBlockPos().getZ();
        out[3] = hit.getDirection().getStepX();
        out[4] = hit.getDirection().getStepY();
        out[5] = hit.getDirection().getStepZ();
        return true;
    }

    @Override
    public long worldHome() {
        pl.hammershop.client.core.Sprays.World w = pl.hammershop.client.core.Sprays.world;
        return w == null ? 0 : w.home();
    }

    @Override
    public UiScreen shown() {
        return screen() instanceof BridgeScreen b ? b.ui : null;
    }

    @Override
    public boolean hudHidden() {
        //#if MC >= 26.2
        return mc().gui.hud.isHidden();
        //#else
        return mc().options.hideGui;
        //#endif
    }

    @Override
    public void setHudHidden(boolean hidden) {
        //#if MC >= 26.2
        if (mc().gui.hud.isHidden() != hidden) mc().gui.hud.toggle();
        //#else
        mc().options.hideGui = hidden;
        //#endif
    }

    @Override
    public void photoFilter(int index) {
        photoFilter = Math.max(0, Math.min(pl.hammershop.client.core.PhotoMode.FILTERS.length - 1, index));
    }

    @Override
    public void screenshot(java.util.function.Consumer<String> done) {
        Minecraft mc = mc();
        //#if MC >= 26.2
        com.mojang.blaze3d.pipeline.RenderTarget main = mc.gameRenderer.mainRenderTarget();
        //#else
        com.mojang.blaze3d.pipeline.RenderTarget main = mc.getMainRenderTarget();
        //#endif
        try {
            // the game's own screenshot: its folder, its file name, its line in the chat (with our actions under it)
            //#if MC >= 1.17
            net.minecraft.client.Screenshot.grab(mc.gameDirectory, main, message -> mc.execute(() -> {
            //#else
            net.minecraft.client.Screenshot.grab(mc.gameDirectory, mc.getWindow().getWidth(), mc.getWindow().getHeight(), main, message -> mc.execute(() -> {
            //#endif
                addLocal(mc, message);
                done.accept(message.getString());
            }));
        } catch (RuntimeException e) {
            done.accept(e.toString());
        }
    }

    /** An item entity flew to a player (PacketMixin): when it was to us, the session counts what was picked up. */
    public static void itemTaken(net.minecraft.network.protocol.game.ClientboundTakeItemEntityPacket packet) {
        Minecraft mc = mc();
        if (!ready || mc == null || !mc.isSameThread() || mc.level == null || mc.player == null) return;
        //#if MC >= 26.4
        int who = packet.playerId(), item = packet.itemId(), amount = packet.amount();
        //#else
        int who = packet.getPlayerId(), item = packet.getItemId(), amount = packet.getAmount();
        //#endif
        if (who != mc.player.getId()) return;
        if (mc.level.getEntity(item) instanceof net.minecraft.world.entity.item.ItemEntity) Hammer.pickedUp(Math.max(1, amount));
    }

    @Override
    public String accessToken() {
        try {
            String token = mc().getUser().getAccessToken();
            return token == null ? "" : token;
        } catch (RuntimeException e) {
            return "";
        }
    }

    @Override
    public void joinServer(String address) {
        // Not now: a click in our screens is handled while the frame is being drawn, and leaving the world in the
        // middle of a frame crashes the game (the rest of the frame still draws the hand). The next tick does it.
        if (address != null && !address.isBlank()) pendingJoin = address.trim();
    }

    /** The server {@link #joinServer} will connect to on the next tick. */
    private static volatile String pendingJoin;

    private static void connect(String host) {
        Minecraft mc = mc();
        if (mc.level != null) {
            // leave the way the pause menu's "Disconnect" does (a singleplayer world is saved first)
            boolean local = mc.isLocalServer();
            //#if MC >= 1.21.6
            mc.level.disconnect(Component.translatable("multiplayer.status.quitting"));
            if (local) mc.disconnectWithSavingScreen();
            else mc.disconnectWithProgressScreen();
            //#elif MC >= 1.20.2
            mc.level.disconnect();
            if (local) mc.disconnect(new net.minecraft.client.gui.screens.GenericMessageScreen(Component.translatable("menu.savingLevel")));
            else mc.disconnect();
            //#else
            mc.level.disconnect();
            if (local) mc.clearLevel(new net.minecraft.client.gui.screens.GenericMessageScreen(Component.translatable("menu.savingLevel")));
            else mc.clearLevel();
            //#endif
        }
        //#if MC < 1.17
        mc.setScreen(new net.minecraft.client.gui.screens.ConnectScreen(new JoinMultiplayerScreen(new TitleScreen()), mc,
                new net.minecraft.client.multiplayer.ServerData(host, host, false)));
        //#else
        net.minecraft.client.gui.screens.ConnectScreen.startConnecting(new JoinMultiplayerScreen(new TitleScreen()), mc,
                net.minecraft.client.multiplayer.resolver.ServerAddress.parseString(host),
                //#if MC >= 1.20.5
                new net.minecraft.client.multiplayer.ServerData(host, host, net.minecraft.client.multiplayer.ServerData.Type.OTHER), false, null);
                //#elif MC >= 1.20.2
                new net.minecraft.client.multiplayer.ServerData(host, host, net.minecraft.client.multiplayer.ServerData.Type.OTHER), false);
                //#elif MC >= 1.20
                new net.minecraft.client.multiplayer.ServerData(host, host, false), false);
                //#else
                new net.minecraft.client.multiplayer.ServerData(host, host, false));
                //#endif
        //#endif
    }

    @Override
    public boolean keyHeld(String id) {
        KeyMapping m = KEYS.get(id);
        // (F3 held: the key belongs to the game's debug shortcuts – F3+C must not zoom)
        return m != null && (m.isDown() || (screen() == null && !physicalDown(KEY_F3) && rawKeyDown(id)));
    }

    @Override
    public boolean keyDownNow(String id) {
        KeyMapping m = KEYS.get(id);
        return m != null && (m.isDown() || rawKeyDown(id));
    }

    @Override
    public boolean keyPressed(String id) {
        // What pollKeys saw this tick or the one before (see there) – used once.
        int[] state = KEY_STATE.get(id);
        if (state == null || state[1] <= 0) return false;
        state[1] = 0;
        return true;
    }

    @Override
    public boolean keyBound(String id) {
        KeyMapping m = KEYS.get(id);
        return m != null && !m.isUnbound();
    }

    /** What is written on the key. (Old games say a letter as it is typed: „w”, newer ones and every keyboard „W”.) */
    private static String written(KeyMapping key) {
        String name = key.getTranslatedKeyMessage().getString();
        return name.length() == 1 ? name.toUpperCase(java.util.Locale.ROOT) : name;
    }

    @Override
    public String keyName(String id) {
        KeyMapping m = KEYS.get(id);
        return m == null ? "?" : written(m);
    }

    // ───────────── changing keys in our panel ─────────────

    /** The binding that waits for a key (its name, e.g. "key.jump"), or null. */
    private static String capturing;
    /** A key was just changed – the open screen must not take that same press for the panel key. */
    static boolean keysChanged;

    @Override
    public List<KeyBind> keyBinds() {
        KeyMapping[] all = mc().options.keyMappings.clone();
        java.util.Arrays.sort(all); // by category, as the game's own Controls list
        List<KeyBind> list = new ArrayList<>(all.length);
        for (KeyMapping m : all) {
            String conflict = null;
            if (!m.isUnbound()) {
                for (KeyMapping o : all) {
                    // As in the game's own Controls: keys that share their defaults are meant to (our C next to "save
                    // hotbar" – ours read the keyboard themselves), so only a changed key counts. The F3 shortcuts
                    // (F3+S, F3+V…) only work with F3 held, so a key shared with one of them is no conflict either.
                    boolean harmless = (m.isDefault() && o.isDefault()) || debug(m) || debug(o);
                    if (o != m && m.same(o) && !harmless) {
                        conflict = Component.translatable(o.getName()).getString();
                        break;
                    }
                }
            }
            list.add(new KeyBind(m.getName(), Component.translatable(m.getName()).getString(), categoryName(m), written(m),
                m.isUnbound(), m.isDefault(), conflict));
        }
        return list;
    }

    private static boolean debug(KeyMapping m) {
        return m.getName().startsWith("key.debug.");
    }

    private static String categoryName(KeyMapping m) {
        //#if MC >= 1.21.9
        return m.getCategory().label().getString();
        //#else
        return Component.translatable(m.getCategory()).getString();
        //#endif
    }

    private static KeyMapping binding(String name) {
        if (name == null) return null;
        for (KeyMapping m : mc().options.keyMappings) if (m.getName().equals(name)) return m;
        return null;
    }

    @Override
    public void captureKey(String id) {
        capturing = binding(id) == null ? null : id;
    }

    @Override
    public String capturingKey() {
        return capturing;
    }

    @Override
    public void resetKey(String id) {
        if (id == null) for (KeyMapping m : mc().options.keyMappings) m.setKey(m.getDefaultKey());
        else {
            KeyMapping m = binding(id);
            if (m == null) return;
            m.setKey(m.getDefaultKey());
        }
        saveKeys();
    }

    /** Keys the game leaves alone, the handiest first. */
    private static final int[] SPARE_KEYS = {
        InputConstants.KEY_N, InputConstants.KEY_R, InputConstants.KEY_G, InputConstants.KEY_X, InputConstants.KEY_I, InputConstants.KEY_O, InputConstants.KEY_COMMA, InputConstants.KEY_PERIOD,
        InputConstants.KEY_SEMICOLON, InputConstants.KEY_BACKSLASH, InputConstants.KEY_F7, InputConstants.KEY_F9, InputConstants.KEY_F10,
        // (with sixty mods the ones above ran out)
        InputConstants.KEY_LBRACKET, InputConstants.KEY_RBRACKET, InputConstants.KEY_APOSTROPHE, InputConstants.KEY_MINUS, InputConstants.KEY_EQUALS, InputConstants.KEY_HOME, InputConstants.KEY_END, InputConstants.KEY_INSERT,
    };

    @Override
    public String[] freeKey(String id, boolean modsOnly) {
        KeyMapping m = KEYS.get(id);
        if (m == null || m.isUnbound() || !m.isDefault()) return null;
        KeyMapping other = sharing(m, modsOnly);
        if (other == null) return null;
        String old = keyName(id);
        for (int code : SPARE_KEYS) {
            m.setKey(InputConstants.Type.KEYSYM.getOrCreate(code));
            if (sharing(m, false) != null) continue;
            KeyMapping.resetMapping();
            mc().options.save();
            return new String[] {Component.translatable(other.getName()).getString(), old, keyName(id), Component.translatable(m.getName()).getString()};
        }
        m.setKey(m.getDefaultKey());
        return null;
    }

    /** Another binding on the same key (the F3 shortcuts do not count: they need F3 held). */
    private static KeyMapping sharing(KeyMapping m, boolean modsOnly) {
        for (KeyMapping o : mc().options.keyMappings) if (o != m && m.same(o) && !debug(o) && !(modsOnly && (KEYS.containsValue(o) || games().contains(o)))) return o;
        return null;
    }

    /** The game's own bindings: they are fields of its options, whatever they are called in this version – a mod's are only in the list. */
    private static java.util.Set<KeyMapping> gameKeys;

    private static java.util.Set<KeyMapping> games() {
        if (gameKeys != null) return gameKeys;
        java.util.Set<KeyMapping> found = java.util.Collections.newSetFromMap(new java.util.IdentityHashMap<>());
        net.minecraft.client.Options options = mc().options;
        for (java.lang.reflect.Field f : net.minecraft.client.Options.class.getDeclaredFields()) {
            if (java.lang.reflect.Modifier.isStatic(f.getModifiers()) || f.getName().equals(allKeys(options))) continue;
            try {
                f.setAccessible(true);
                Object v = f.get(options);
                if (v instanceof KeyMapping k) found.add(k);
                else if (v instanceof KeyMapping[] many) found.addAll(java.util.Arrays.asList(many));
            } catch (ReflectiveOperationException | RuntimeException e) {
                // (a field that cannot be read: its key counts as another mod's)
            }
        }
        return gameKeys = found;
    }

    /** The name of the field that holds every binding, the mods' too. */
    private static String allKeys(net.minecraft.client.Options options) {
        for (java.lang.reflect.Field f : net.minecraft.client.Options.class.getDeclaredFields()) {
            if (f.getType() != KeyMapping[].class) continue;
            try {
                f.setAccessible(true);
                if (f.get(options) == options.keyMappings) return f.getName();
            } catch (ReflectiveOperationException | RuntimeException e) {
                return f.getName();
            }
        }
        return null;
    }

    private static void saveKeys() {
        KeyMapping.resetMapping();
        mc().options.save();
        keysChanged = true;
    }

    static boolean capturing() {
        return capturing != null;
    }

    /** A key was pressed while one is awaited: Esc cancels, Backspace or Delete leave the binding without a key. */
    static void captured(int gameKey, InputConstants.Key key) {
        KeyMapping m = binding(capturing);
        capturing = null;
        keysChanged = true;
        if (m == null || gameKey == InputConstants.KEY_ESCAPE) return;
        if (gameKey == InputConstants.KEY_BACKSPACE || gameKey == InputConstants.KEY_DELETE) key = InputConstants.UNKNOWN;
        m.setKey(key);
        saveKeys();
    }

    /** A mouse button was pressed while a key is awaited: left and right cancel (they are how you click), the others are bound. */
    static void capturedMouse(int button) {
        KeyMapping m = binding(capturing);
        capturing = null;
        keysChanged = true;
        if (m == null || button == InputConstants.MOUSE_BUTTON_LEFT || button == InputConstants.MOUSE_BUTTON_RIGHT) return;
        m.setKey(InputConstants.Type.MOUSE.getOrCreate(button));
        saveKeys();
    }

    private static KeyMapping move(Move key) {
        Options o = mc().options;
        return switch (key) {
            case FORWARD -> o.keyUp;
            case BACK -> o.keyDown;
            case LEFT -> o.keyLeft;
            case RIGHT -> o.keyRight;
            case JUMP -> o.keyJump;
            case SNEAK -> o.keyShift;
            case SPRINT -> o.keySprint;
            case ATTACK -> o.keyAttack;
            case USE -> o.keyUse;
        };
    }

    @Override
    public boolean moveKey(Move key) {
        return move(key).isDown();
    }

    @Override
    public void holdMoveKey(Move key, boolean down) {
        if (mc().options == null) return;
        KeyMapping k = move(key);
        if (k.isDown() == down) return;
        // With "Sprint: Toggle" the sprint key flips on every press (setDown(false) does nothing) – press it once.
        if (key == Move.SPRINT && Opts.toggleSprint(mc().options)) k.setDown(true);
        else k.setDown(down);
    }

    @Override
    public String moveKeyName(Move key) {
        return written(move(key));
    }

    @Override
    public boolean mouseHeld(int button) {
        //#if MC >= 26.4
        return button == 0 ? leftHeld : rightHeld;
        //#else
        return button == 0 ? mc().mouseHandler.isLeftPressed() : mc().mouseHandler.isRightPressed();
        //#endif
    }

    @Override
    public boolean toggleSprint() {
        return Opts.toggleSprint(mc().options);
    }

    @Override
    public void setToggleSprint(boolean on) {
        Opts.setToggleSprint(mc().options, on);
    }

    @Override
    public boolean toggleSneak() {
        return Opts.toggleCrouch(mc().options);
    }

    @Override
    public void setToggleSneak(boolean on) {
        Opts.setToggleCrouch(mc().options, on);
    }

    @Override
    public double damageTilt() {
        //#if MC >= 1.19.4
        return mc().options.damageTiltStrength().get();
        //#else
        return 1.0; // the game had no setting for it yet
        //#endif
    }

    @Override
    public void setDamageTilt(double value) {
        //#if MC >= 1.19.4
        mc().options.damageTiltStrength().set(value);
        //#endif
    }

    @Override
    public double fovEffects() {
        return Opts.fovEffectScale(mc().options);
    }

    @Override
    public void setFovEffects(double value) {
        Opts.setFovEffectScale(mc().options, value);
    }

    /**
     * The launcher's „Tryb laptopa” switched while this game runs: the game's own video options change now, the way the
     * options screen would change them (the frame limiter and the chunk view follow at once), and options.txt is
     * written – so what the game saves when it closes is already right.
     */
    @Override
    public void gameOptions(java.util.Map<String, String> values) {
        if (video(values, null)) mc().options.save();
    }

    @Override
    public java.util.Map<String, String> tryOptions(java.util.Map<String, String> values) {
        java.util.Map<String, String> before = new java.util.LinkedHashMap<>();
        video(values, before);
        return before;
    }

    /** Sets video options now; `before` (may be null) gets what each of them was. → did any change? */
    @Override
    public java.util.Map<String, String> videoNow() {
        java.util.Map<String, String> out = mc().options == null ? new java.util.LinkedHashMap<>() : Opts.now(mc(), mc().options);
        if (!out.isEmpty()) out.put("glass", String.valueOf(Hammer.config().glassBlur));
        if (!out.isEmpty() && Hammer.scalesWorld()) out.put("world", String.valueOf(pl.hammershop.client.module.Modules.worldSize.percent()));
        return out;
    }

    private static boolean video(java.util.Map<String, String> values, java.util.Map<String, String> before) {
        Minecraft mc = mc();
        if (mc == null || mc.options == null || values == null || values.isEmpty()) return false;
        Options o = mc.options;
        boolean changed = false;
        for (java.util.Map.Entry<String, String> e : values.entrySet()) {
            try {
                String was = before == null ? null : Opts.video(mc, o, e.getKey());
                if (!Opts.setVideo(mc, o, e.getKey(), e.getValue())) continue;
                if (was != null) before.put(e.getKey(), was);
                changed = true;
            } catch (RuntimeException ex) {
                Log.warn("Launcher: ustawienie gry „" + e.getKey() + "” nie zmieniło się", ex);
            }
        }
        return changed;
    }

    @Override
    public double gamma() {
        return Opts.gamma(mc().options);
    }

    @Override
    public void setGamma(double value) {
        Options o = mc().options;
        double now = Opts.gamma(o);
        if (value > 1.0 && now <= 1.0) normalGamma = now;
        Opts.setGamma(o, value);
    }

    private static double normalGamma = 0.5;
    private static double heldGamma = Double.NaN;

    /** While the game writes options.txt, brightness is the player's own value; fullbright comes back right after. */
    public static void beforeOptionsSave(Options o) {
        double now = Opts.gamma(o);
        if (now <= 1.0) return;
        heldGamma = now;
        Opts.setGamma(o, normalGamma);
    }

    public static void afterOptionsSave(Options o) {
        if (Double.isNaN(heldGamma)) return;
        Opts.setGamma(o, heldGamma);
        heldGamma = Double.NaN;
    }

    @Override
    public boolean smoothCamera() {
        return mc().options.smoothCamera;
    }

    @Override
    public void setSmoothCamera(boolean on) {
        mc().options.smoothCamera = on;
    }

    @Override
    public int cameraMode() {
        return mc().options.getCameraType().ordinal();
    }

    @Override
    public void setCameraMode(int mode) {
        CameraType[] all = CameraType.values();
        mc().options.setCameraType(all[Math.max(0, Math.min(all.length - 1, mode))]);
    }

    @Override
    public boolean inGameFocus() {
        return screen() == null && mc().mouseHandler.isMouseGrabbed();
    }

    @Override
    public boolean entityDead(int entityId) {
        ClientLevel level = mc().level;
        return level != null && level.getEntity(entityId) instanceof LivingEntity e && e.isDeadOrDying();
    }

    @Override
    public boolean keepsHud() {
        return true;
    }

    @Override
    public boolean scalesWorld() {
        return WorldScale.works();
    }

    @Override
    public int screenHz() {
        try {
            //#if MC >= 26.3
            var monitor = mc().getWindow().findBestMonitor();
            int hz = monitor == null ? 0 : Math.round(monitor.currentMode().getRefreshRate());
            //#else
            int hz = mc().getWindow().getRefreshRate();
            //#endif
            return hz >= 24 && hz <= 1000 ? hz : 60;
        } catch (RuntimeException e) {
            return 60;
        }
    }

    @Override
    public int frameLimit() {
        return Opts.frameLimit(mc().options, screenHz());
    }

    @Override
    public boolean windowActive() {
        return mc().isWindowActive();
    }

    /** What the player has set for „pause when the window is left”, while a test has it off. */
    private Boolean pauses;

    @Override
    public void testing(boolean on) {
        net.minecraft.client.Options o = mc().options;
        if (o == null) return;
        if (on) {
            if (pauses == null) pauses = o.pauseOnLostFocus;
            o.pauseOnLostFocus = false;
            if (!windowActive() && game().menuOpen()) setScreen(null);
        } else if (pauses != null) {
            o.pauseOnLostFocus = pauses;
            pauses = null;
        }
    }

    @Override
    public void turnPlayer(float yawDelta) {
        LocalPlayer p = player();
        //#if MC >= 1.17
        if (p != null) p.setYRot(p.getYRot() + yawDelta);
        //#else
        if (p != null) p.yRot += yawDelta;
        //#endif
    }

    @Override
    public int[] loadImage(String name, Path file) {
        try {
            if (java.nio.file.Files.size(file) > 24L * 1024 * 1024) return null;
            try (java.io.InputStream in = java.nio.file.Files.newInputStream(file)) {
                return image(name, in);
            }
        } catch (Exception e) {
            Log.warn("Nie udało się wczytać obrazu " + file.getFileName(), e);
            return null;
        }
    }

    /** A PNG as the texture hammerclient:textures/&lt;name&gt;.png → {width, height}, or null when it is no usable picture. */
    static int[] image(String name, java.io.InputStream in) throws java.io.IOException {
        com.mojang.blaze3d.platform.NativeImage image = com.mojang.blaze3d.platform.NativeImage.read(in);
        int w = image.getWidth();
        int h = image.getHeight();
        if (w < 1 || h < 1 || w > 8192 || h > 8192) {
            image.close();
            return null;
        }
        //#if MC >= 26.4
        ownTexture(Identifier.fromNamespaceAndPath("hammerclient", "textures/" + name + ".png"), "hammerclient " + name, image);
        //#else
        //#if MC >= 1.21.5
        net.minecraft.client.renderer.texture.DynamicTexture texture = new net.minecraft.client.renderer.texture.DynamicTexture(() -> "hammerclient " + name, image);
        //#else
        net.minecraft.client.renderer.texture.DynamicTexture texture = new net.minecraft.client.renderer.texture.DynamicTexture(image);
        //#endif
        mc().getTextureManager().register(Identifier.fromNamespaceAndPath("hammerclient", "textures/" + name + ".png"), texture);
        //#endif
        return new int[] {w, h};
    }

    /** Blocks the minimap looks down through before it gives up on a column (glass towers, deep caves). */
    private static final int SURFACE_DEPTH = 96;
    private final net.minecraft.core.BlockPos.MutableBlockPos surfacePos = new net.minecraft.core.BlockPos.MutableBlockPos();

    @Override
    public long surface(int x, int z) {
        ClientLevel level = mc().level;
        if (level == null || !level.hasChunk(x >> 4, z >> 4)) return Long.MIN_VALUE;
        net.minecraft.core.BlockPos.MutableBlockPos pos = surfacePos;
        // grass, flowers and torches do not count (they would only speckle the map); water and leaves do
        int y = level.getHeight(net.minecraft.world.level.levelgen.Heightmap.Types.MOTION_BLOCKING, x, z) - 1;
        int bottom = y - SURFACE_DEPTH;
        net.minecraft.world.level.block.state.BlockState state = level.getBlockState(pos.set(x, y, z));
        net.minecraft.world.level.material.MapColor color = state.getMapColor(level, pos);
        while (color == net.minecraft.world.level.material.MapColor.NONE && y > bottom) {
            state = level.getBlockState(pos.set(x, --y, z));
            color = state.getMapColor(level, pos);
        }
        int low;
        if (!state.getFluidState().isEmpty()) {
            // a waterlogged block shows the water, like on a map
            net.minecraft.world.level.material.MapColor fluid = state.getFluidState().createLegacyBlock().getMapColor(level, pos);
            if (fluid != net.minecraft.world.level.material.MapColor.NONE) color = fluid;
        }
        if (color == net.minecraft.world.level.material.MapColor.WATER) {
            int depth = 0;
            while (depth < 63 && !level.getBlockState(pos.set(x, y - depth - 1, z)).getFluidState().isEmpty()) depth++;
            low = (color.col & 0xFFFFFF) | 1 << 24 | depth << 25;
        } else low = color == net.minecraft.world.level.material.MapColor.NONE ? 0 : color.col & 0xFFFFFF;
        return (long) y << 32 | (low & 0xFFFFFFFFL);
    }

    @Override
    public int block(int x, int y, int z) {
        ClientLevel level = mc().level;
        if (level == null || !level.hasChunk(x >> 4, z >> 4)) return UNLOADED;
        net.minecraft.core.BlockPos.MutableBlockPos pos = surfacePos.set(x, y, z);
        net.minecraft.world.level.block.state.BlockState state = level.getBlockState(pos);
        if (state.isAir()) return OPEN;
        boolean fluid = !state.getFluidState().isEmpty();
        // (anything one bumps into closes the way, glass and a shut door too: a room nobody has opened stays unseen)
        if (!fluid && state.getCollisionShape(level, pos).isEmpty()) return OPEN;
        net.minecraft.world.level.material.MapColor color = (fluid ? state.getFluidState().createLegacyBlock() : state).getMapColor(level, pos);
        // an ore does not stand out from the netherrack, not even one that lies open far away
        if (state.getBlock() == net.minecraft.world.level.block.Blocks.ANCIENT_DEBRIS) color = net.minecraft.world.level.material.MapColor.NETHER;
        return SOLID | (color.col & 0xFFFFFF) | (color == net.minecraft.world.level.material.MapColor.WATER ? 1 << 24 : 0);
    }

    //#if MC >= 26.4
    /** Sizes of the textures made by {@link #setImage}, so a picture of the same size only goes to the GPU again. */
    private static final Map<String, int[]> IMAGE_SIZES = new HashMap<>();
    //#else
    private static final Map<String, net.minecraft.client.renderer.texture.DynamicTexture> IMAGES = new HashMap<>();
    //#endif

    @Override
    public boolean setImage(String name, int[] argb, int w, int h) {
        if (w < 1 || h < 1 || argb.length < w * h) return false;
        try {
            Identifier id = Identifier.fromNamespaceAndPath("hammerclient", "textures/" + name + ".png");
            //#if MC >= 26.4
            int[] size = IMAGE_SIZES.get(name);
            net.minecraft.client.renderer.texture.TextureResources old = OWN_TEXTURES.get(id);
            com.mojang.blaze3d.platform.NativeImage image = new com.mojang.blaze3d.platform.NativeImage(w, h, false);
            fill(image, argb, w, h);
            if (old != null && size != null && size[0] == w && size[1] == h) {
                try {
                    image.writeToGpuTexture(com.mojang.blaze3d.systems.RenderSystem.getDevice().createCommandEncoder(), old.texture());
                } finally {
                    image.close();
                }
            } else {
                ownTexture(id, "hammerclient " + name, image);
                IMAGE_SIZES.put(name, new int[] {w, h});
            }
            //#else
            net.minecraft.client.renderer.texture.DynamicTexture texture = IMAGES.get(name);
            com.mojang.blaze3d.platform.NativeImage pixels = texture == null ? null : texture.getPixels();
            if (pixels != null && pixels.getWidth() == w && pixels.getHeight() == h) {
                fill(pixels, argb, w, h);
                texture.upload();
            } else {
                com.mojang.blaze3d.platform.NativeImage image = new com.mojang.blaze3d.platform.NativeImage(w, h, false);
                fill(image, argb, w, h);
                //#if MC >= 1.21.5
                texture = new net.minecraft.client.renderer.texture.DynamicTexture(() -> "hammerclient " + name, image);
                //#else
                texture = new net.minecraft.client.renderer.texture.DynamicTexture(image);
                //#endif
                mc().getTextureManager().register(id, texture); // closes the one it replaces
                IMAGES.put(name, texture);
            }
            //#endif
            return true;
        } catch (Exception e) {
            Log.warn("Nie udało się zrobić obrazu " + name, e);
            return false;
        }
    }

    /** Lets go of a texture made by {@link #setImage} – nothing may draw with it any more. */
    static void dropImage(String name) {
        Identifier id = Identifier.fromNamespaceAndPath("hammerclient", "textures/" + name + ".png");
        //#if MC >= 26.4
        IMAGE_SIZES.remove(name);
        mc().getTextureManager().release(id);
        net.minecraft.client.renderer.texture.TextureResources old = OWN_TEXTURES.remove(id);
        if (old != null) old.close();
        //#else
        IMAGES.remove(name);
        mc().getTextureManager().release(id);
        //#endif
    }

    private static final GameTextures TEXTURES = new GameTextures();

    @Override
    public Platform.Textures textures() {
        return TEXTURES;
    }

    private static void fill(com.mojang.blaze3d.platform.NativeImage image, int[] argb, int w, int h) {
        for (int y = 0; y < h; y++) {
            for (int x = 0; x < w; x++) {
                int c = argb[y * w + x];
                //#if MC >= 1.21.2
                image.setPixel(x, y, c);
                //#else
                image.setPixelRGBA(x, y, (c & 0xFF00FF00) | ((c >> 16) & 0xFF) | ((c & 0xFF) << 16)); // ABGR
                //#endif
            }
        }
    }

    // ───────────── Game ─────────────

    static net.minecraft.client.Camera camera() {
        //#if MC >= 26.2
        return mc().gameRenderer.mainCamera();
        //#else
        return mc().gameRenderer.getMainCamera();
        //#endif
    }

    static net.minecraft.world.phys.Vec3 cameraPosition() {
        //#if MC >= 1.21.11
        return camera().position();
        //#else
        return camera().getPosition();
        //#endif
    }

    @Override
    public double cameraX() {
        return cameraPosition().x;
    }

    @Override
    public double cameraY() {
        return cameraPosition().y;
    }

    @Override
    public double cameraZ() {
        return cameraPosition().z;
    }

    @Override
    public float cameraYaw() {
        //#if MC >= 1.21.11
        return camera().yRot();
        //#else
        return camera().getYRot();
        //#endif
    }

    @Override
    public float cameraPitch() {
        //#if MC >= 1.21.11
        return camera().xRot();
        //#else
        return camera().getXRot();
        //#endif
    }

    @Override
    public String dimension() {
        ClientLevel level = mc().level;
        if (level == null) return "";
        //#if MC >= 1.21.11
        return level.dimension().identifier().toString();
        //#else
        return level.dimension().location().toString();
        //#endif
    }

    private String worldKey = "";
    private Object worldKeyOf;

    @Override
    public String worldKey() {
        Minecraft mc = mc();
        ClientLevel level = mc.level;
        if (level == null) return "";
        // Asked every frame; the answer only changes when the player joins another world or server.
        Object now = mc.getCurrentServer() != null ? mc.getCurrentServer() : mc.getSingleplayerServer();
        if (now == null) return "";
        if (now == worldKeyOf) return worldKey;
        String key = "";
        try {
            if (mc.getCurrentServer() != null) {
                String ip = mc.getCurrentServer().ip;
                key = ip == null ? "" : ip.trim().toLowerCase(java.util.Locale.ROOT);
            } else {
                Path root = mc.getSingleplayerServer().getWorldPath(net.minecraft.world.level.storage.LevelResource.ROOT).toAbsolutePath().normalize();
                key = "sp:" + (root.getFileName() != null ? root.getFileName().toString() : mc.getSingleplayerServer().getWorldData().getLevelName());
            }
        } catch (RuntimeException e) {
            key = "";
        }
        worldKeyOf = now;
        worldKey = key;
        return key;
    }

    @Override
    public boolean singleplayer() {
        return mc().getSingleplayerServer() != null;
    }

    @Override
    public boolean sharedWorld() {
        var server = mc().getSingleplayerServer();
        return server != null && server.isPublished();
    }

    private static LocalPlayer player() {
        Minecraft mc = mc();
        return mc.level == null ? null : mc.player;
    }

    @Override
    public boolean inWorld() {
        return player() != null;
    }

    @Override
    public int fps() {
        //#if MC >= 1.19.3
        return mc().getFps();
        //#else
        // before 1.19.3 the count was private; the debug line starts with it ("60 fps T: …")
        String line = mc().fpsString;
        int end = line == null ? -1 : line.indexOf(' ');
        try {
            return end > 0 ? Integer.parseInt(line.substring(0, end)) : 0;
        } catch (NumberFormatException e) {
            return 0;
        }
        //#endif
    }

    @Override
    public String playerName() {
        return mc().getUser().getName();
    }

    @Override
    public double x() {
        LocalPlayer p = player();
        return p == null ? 0 : p.getX();
    }

    @Override
    public double y() {
        LocalPlayer p = player();
        return p == null ? 0 : p.getY();
    }

    @Override
    public double z() {
        LocalPlayer p = player();
        return p == null ? 0 : p.getZ();
    }

    @Override
    public float yaw() {
        LocalPlayer p = player();
        //#if MC >= 1.17
        return p == null ? 0 : p.getYRot();
        //#else
        return p == null ? 0 : p.yRot;
        //#endif
    }

    @Override
    public float pitch() {
        LocalPlayer p = player();
        //#if MC >= 1.17
        return p == null ? 0 : p.getXRot();
        //#else
        return p == null ? 0 : p.xRot;
        //#endif
    }

    private String biome = "";
    private int biomeTick = -1;

    @Override
    public String biome() {
        LocalPlayer p = player();
        if (p == null) return "";
        if (biomeTick == ticks) return biome;
        biomeTick = ticks;
        //#if MC >= 1.18.2
        biome = mc().level.getBiome(p.blockPosition()).unwrapKey().map(key -> {
        //#else
        biome = mc().level.registryAccess().registryOrThrow(net.minecraft.core.Registry.BIOME_REGISTRY).getResourceKey(mc().level.getBiome(p.blockPosition())).map(key -> {
        //#endif
            //#if MC >= 1.21.11
            Identifier id = key.identifier();
            //#else
            Identifier id = key.location();
            //#endif
            String k = "biome." + id.getNamespace() + "." + id.getPath();
            String name = Component.translatable(k).getString();
            return name.equals(k) ? id.getPath().replace('_', ' ') : name;
        }).orElse("");
        return biome;
    }

    @Override
    public int ping() {
        Minecraft mc = mc();
        LocalPlayer p = player();
        if (p == null || mc.getConnection() == null || mc.getCurrentServer() == null) return -1;
        PlayerInfo info = mc.getConnection().getPlayerInfo(p.getUUID());
        return info == null ? -1 : info.getLatency();
    }

    @Override
    public String server() {
        Minecraft mc = mc();
        return mc.getCurrentServer() == null || mc.getCurrentServer().ip == null ? "" : mc.getCurrentServer().ip;
    }

    @Override
    public long dayTime() {
        ClientLevel level = mc().level;
        if (level == null) return 0;
        readingRealTime = true; // the day counter and clock show the server's time, not the time changer's
        try {
            //#if MC >= 26.1
            return level.getDefaultClockTime();
            //#else
            return level.getDayTime();
            //#endif
        } finally {
            readingRealTime = false;
        }
    }

    @Override
    public float health() {
        LocalPlayer p = player();
        return p == null ? 0 : p.getHealth();
    }

    @Override
    public float maxHealth() {
        LocalPlayer p = player();
        return p == null ? 20 : p.getMaxHealth();
    }

    @Override
    public int food() {
        LocalPlayer p = player();
        return p == null ? 20 : p.getFoodData().getFoodLevel();
    }

    @Override
    public float saturation() {
        LocalPlayer p = player();
        return p == null ? 0 : p.getFoodData().getSaturationLevel();
    }

    @Override
    public int hurtTime() {
        LocalPlayer p = player();
        return p == null ? 0 : p.hurtTime;
    }

    @Override
    public boolean sprinting() {
        LocalPlayer p = player();
        return p != null && p.isSprinting();
    }

    @Override
    public boolean menuOpen() {
        Screen open = screen();
        return mc().level != null && open != null && open.isPauseScreen();
    }

    /** The packs that are on, the top one first; the game's own and the mods' built-in resources are left out. */
    @Override
    public List<String> resourcePacks() {
        List<String> out = new ArrayList<>();
        try {
            for (net.minecraft.server.packs.repository.Pack pack : mc().getResourcePackRepository().getSelectedPacks()) {
                String id = pack.getId();
                if (id == null || id.equals("vanilla") || id.startsWith("fabric") || id.startsWith("mod_resources") || id.startsWith("mod/")) continue;
                out.add(0, pack.getTitle().getString());
            }
        } catch (RuntimeException e) {
            return List.of();
        }
        return out;
    }

    @Override
    public boolean flying() {
        LocalPlayer p = player();
        return p != null && (abilities(p).flying || p.isFallFlying());
    }

    @Override
    public boolean sneaking() {
        LocalPlayer p = player();
        return p != null && p.isShiftKeyDown();
    }

    @Override
    public int light() {
        LocalPlayer p = player();
        if (p == null) return 0;
        return mc().level.getLightEngine().getLayerListener(LightLayer.BLOCK).getLightValue(p.blockPosition());
    }

    @Override
    public int armor() {
        LocalPlayer p = player();
        return p == null ? 0 : p.getArmorValue();
    }

    @Override
    public float absorption() {
        LocalPlayer p = player();
        return p == null ? 0 : p.getAbsorptionAmount();
    }

    @Override
    public Target target() {
        LocalPlayer p = player();
        if (p == null || !(mc().crosshairPickEntity instanceof LivingEntity e) || !e.isAlive() || e.isInvisibleTo(p)) return null;
        //#if MC >= 1.19.4
        double distance = Math.sqrt(e.getBoundingBox().distanceToSqr(p.getEyePosition()));
        //#else
        double distance = Math.sqrt(OldWorld.distanceToSqr(e.getBoundingBox(), OldWorld.eyes(p)));
        //#endif
        return new Target(e.getName().getString(), e.getHealth(), e.getMaxHealth(), distance, e instanceof Player);
    }

    private Seen seen;
    private int seenId = -1;
    private int seenTick = -1;

    @Override
    public Seen seen() {
        LocalPlayer p = player();
        if (p == null || !(mc().crosshairPickEntity instanceof LivingEntity e) || !e.isAlive() || e.isInvisibleTo(p)) return null;
        if (seenTick == ticks && seenId == e.getId()) return seen;
        seenTick = ticks;
        seenId = e.getId();
        String skin = null;
        boolean hat = false;
        //#if MC >= 1.21.9
        // (players, and the game's own stand-ins for them: mannequins)
        if (e instanceof net.minecraft.client.entity.ClientAvatarEntity other) skin = other.getSkin().body().texturePath().toString();
        if (e instanceof net.minecraft.world.entity.Avatar other) hat = other.isModelPartShown(net.minecraft.world.entity.player.PlayerModelPart.HAT);
        //#else
        if (e instanceof net.minecraft.client.player.AbstractClientPlayer other) {
            //#if MC >= 1.20.2
            skin = other.getSkin().texture().toString();
            //#else
            skin = other.getSkinTextureLocation().toString();
            //#endif
            hat = other.isModelPartShown(net.minecraft.world.entity.player.PlayerModelPart.HAT);
        }
        //#endif
        seen = new Seen(skin, hat, List.of(item(e.getItemBySlot(EquipmentSlot.HEAD)), item(e.getItemBySlot(EquipmentSlot.CHEST)), item(e.getItemBySlot(EquipmentSlot.LEGS)),
                item(e.getItemBySlot(EquipmentSlot.FEET)), item(e.getMainHandItem()), item(e.getOffhandItem())));
        return seen;
    }

    private String block = "";
    private int blockTick = -1;

    @Override
    public String block() {
        Minecraft mc = mc();
        if (player() == null) return "";
        if (blockTick == ticks) return block;
        blockTick = ticks;
        block = mc.hitResult instanceof BlockHitResult hit && hit.getType() == HitResult.Type.BLOCK ? mc.level.getBlockState(hit.getBlockPos()).getBlock().getName().getString() : "";
        return block;
    }

    @Override
    public String playerUuid() {
        try {
            java.util.UUID id = userId();
            return id == null ? "" : hex(id);
        } catch (RuntimeException e) {
            return "";
        }
    }

    @Override
    public int xpLevel() {
        LocalPlayer p = player();
        return p == null ? 0 : p.experienceLevel;
    }

    @Override
    public float xpProgress() {
        LocalPlayer p = player();
        return p == null ? 0 : p.experienceProgress;
    }

    @Override
    public int air() {
        LocalPlayer p = player();
        return p == null ? 300 : p.getAirSupply();
    }

    @Override
    public int maxAir() {
        LocalPlayer p = player();
        return p == null ? 300 : p.getMaxAirSupply();
    }

    private static boolean readingRealWeather;

    /** The game's own rules ask about the rain (mixin/RealRainMixin): meanwhile „Własna pogoda” keeps quiet. Only the client's thread counts. */
    public static void realWeather(boolean asking) {
        if (mc().isSameThread()) readingRealWeather = asking;
    }

    /**
     * The weather module on this screen, or null to keep the world's weather: off, our own weather HUD (it shows what
     * the world really does), or rain / thunder / snow where the sky has no weather (Nether, End).
     */
    private static Tweaks.Weather ownWeather() {
        if (readingRealWeather) return null;
        Tweaks.Weather w = Hammer.weather();
        if (w == null || w.mode() == Tweaks.Weather.CLEAR) return w;
        ClientLevel level = mc().level;
        return level != null && level.dimensionType().hasSkyLight() && !level.dimensionType().hasCeiling() ? w : null;
    }

    /** Our own rain level for this screen, or -1 to keep the world's. */
    public static float fakeRain() {
        Tweaks.Weather w = ownWeather();
        return w == null ? -1f : w.rain();
    }

    /** Our own thunder level for this screen, or -1 to keep the world's. */
    public static float fakeThunder() {
        Tweaks.Weather w = ownWeather();
        return w == null ? -1f : w.thunder();
    }

    /**
     * Our own weather kind for the rain / snow drawn on this screen: 2 = snow, 1 = rain also where the biome is dry
     * (desert), 0 = the biome's own. Only for the game's render thread, never the built-in server.
     */
    public static int fakePrecipitation() {
        Tweaks.Weather w = ownWeather();
        if (w == null || w.mode() == Tweaks.Weather.CLEAR || !mc().isSameThread()) return 0;
        return w.snow() ? 2 : 1;
    }

    @Override
    public void weatherFlash(float where) {
        ClientLevel level = mc().level;
        LocalPlayer p = player();
        if (level == null || p == null || ownWeather() == null) return;
        level.setSkyFlashTime(2);
        double angle = where * Math.PI * 2, far = 60 + where * 120;
        level.playLocalSound(p.getX() + Math.cos(angle) * far, p.getY() + 30, p.getZ() + Math.sin(angle) * far,
                SoundEvents.LIGHTNING_BOLT_THUNDER, net.minecraft.sounds.SoundSource.WEATHER, 10000f, 0.8f + where * 0.2f, false);
    }

    @Override
    public int weather() {
        ClientLevel level = mc().level;
        if (level == null) return 0;
        readingRealWeather = true;
        try {
            return level.isThundering() ? 2 : level.isRaining() ? 1 : 0;
        } finally {
            readingRealWeather = false;
        }
    }

    @Override
    public float rainOnCamera() {
        ClientLevel level = mc().level;
        net.minecraft.client.Camera camera = camera();
        if (level == null || camera == null || !SkyRenderer.inAir(camera)) return 0;
        net.minecraft.core.BlockPos pos = net.minecraft.core.BlockPos.containing(cameraPosition());
        // raining (your own weather too), open sky above and rain – not snow – falling here
        return level.isRainingAt(pos) ? level.getRainLevel(1f) : 0;
    }

    @Override
    public float snowOnCamera() {
        ClientLevel level = mc().level;
        net.minecraft.client.Camera camera = camera();
        if (level == null || camera == null || !level.isRaining() || !SkyRenderer.inAir(camera)) return 0;
        net.minecraft.core.BlockPos pos = net.minecraft.core.BlockPos.containing(cameraPosition());
        if (!level.canSeeSky(pos) || level.getHeightmapPos(net.minecraft.world.level.levelgen.Heightmap.Types.MOTION_BLOCKING, pos).getY() > pos.getY()) return 0;
        return snowsAt(level, pos) ? level.getRainLevel(1f) : 0;
    }

    private List<String> online = List.of();
    private int onlineTick = -100;

    private List<String> onlineNames = List.of();
    private int onlineNamesTick = -100;

    @Override
    public List<String> onlinePlayerNames() {
        Minecraft mc = mc();
        if (player() == null || mc.getConnection() == null) return List.of();
        if (ticks - onlineNamesTick >= 20 || ticks < onlineNamesTick) {
            onlineNamesTick = ticks;
            List<String> out = new ArrayList<>();
            for (PlayerInfo info : listed(mc.getConnection())) {
                //#if MC >= 1.21.9
                String name = info.getProfile().name();
                //#else
                String name = info.getProfile().getName();
                //#endif
                if (name != null && !name.isEmpty()) out.add(name);
            }
            onlineNames = out;
        }
        return onlineNames;
    }

    @Override
    public List<String> onlinePlayers() {
        Minecraft mc = mc();
        if (player() == null || mc.getConnection() == null) return List.of();
        // Asked every frame; the list is rebuilt once a second.
        if (ticks - onlineTick >= 20 || ticks < onlineTick) {
            onlineTick = ticks;
            List<String> out = new ArrayList<>();
            for (PlayerInfo info : listed(mc.getConnection())) {
                java.util.UUID id = profileId(info);
                // the player's own line is their account (the server may have made up another id)
                if (id != null) out.add(own(id) ? playerUuid() : account(id, nameOf(info.getProfile())));
            }
            online = out;
        }
        return online;
    }

    @Override
    public List<String> nearbyPlayers(double radius) {
        Minecraft mc = mc();
        LocalPlayer me = player();
        if (me == null || mc.level == null) return List.of();
        List<net.minecraft.client.player.AbstractClientPlayer> found = new ArrayList<>();
        for (net.minecraft.client.player.AbstractClientPlayer p : mc.level.players()) if (p != me && p.distanceToSqr(me) <= radius * radius) found.add(p);
        found.sort(java.util.Comparator.comparingDouble(p -> p.distanceToSqr(me)));
        List<String> out = new ArrayList<>(found.size());
        for (net.minecraft.client.player.AbstractClientPlayer p : found) out.add(entry(p).uuid);
        return out;
    }

    @Override
    public List<Game.Nearby> playersAround(double radius) {
        Minecraft mc = mc();
        LocalPlayer me = player();
        if (me == null || mc.level == null) return List.of();
        List<net.minecraft.client.player.AbstractClientPlayer> found = new ArrayList<>();
        for (net.minecraft.client.player.AbstractClientPlayer p : mc.level.players()) {
            if (p != me && !p.isSpectator() && p.distanceToSqr(me) <= radius * radius) found.add(p);
        }
        found.sort(java.util.Comparator.comparingDouble(p -> p.distanceToSqr(me)));
        List<Game.Nearby> out = new ArrayList<>(found.size());
        for (net.minecraft.client.player.AbstractClientPlayer p : found) {
            CapeEntry e = entry(p);
            out.add(new Game.Nearby(e.uuid, e.name, p.getX(), p.getY(), p.getZ()));
        }
        return out;
    }

    @Override
    public float attackCharge() {
        LocalPlayer p = player();
        return p == null ? 1f : p.getAttackStrengthScale(0f);
    }

    // The lists below are rebuilt once per game tick, not per frame.
    private List<Effect> effects = List.of();
    private int effectsTick = -1;
    private List<Item> equipment = List.of();
    private int equipmentTick = -1;
    private List<Item> inventory = List.of();
    private int inventoryTick = -1;

    @Override
    public List<Effect> effects() {
        LocalPlayer p = player();
        if (p == null) return List.of();
        if (effectsTick != ticks) {
            effectsTick = ticks;
            List<Effect> out = new ArrayList<>();
            for (MobEffectInstance e : p.getActiveEffects()) {
                //#if MC >= 1.20.5
                MobEffect effect = e.getEffect().value();
                //#else
                MobEffect effect = e.getEffect();
                //#endif
                out.add(new Effect(effect.getDisplayName().getString(), e.getAmplifier(), e.getDuration(), infinite(e), effect.getColor(), effect.isBeneficial()));
            }
            effects = out;
        }
        return effects;
    }

    private static Item item(ItemStack s) {
        if (s == null || s.isEmpty()) return Item.EMPTY;
        return new Item(s, BuiltInRegistries.ITEM.getKey(s.getItem()).toString(), s.getHoverName().getString(), s.getCount(), s.getDamageValue(), s.isDamageableItem() ? s.getMaxDamage() : 0);
    }

    @Override
    public List<Item> equipment() {
        LocalPlayer p = player();
        if (p == null) return List.of();
        if (equipmentTick != ticks) {
            equipmentTick = ticks;
            equipment = List.of(item(p.getItemBySlot(EquipmentSlot.HEAD)), item(p.getItemBySlot(EquipmentSlot.CHEST)), item(p.getItemBySlot(EquipmentSlot.LEGS)), item(p.getItemBySlot(EquipmentSlot.FEET)), item(p.getMainHandItem()), item(p.getOffhandItem()));
        }
        return equipment;
    }

    @Override
    public List<Item> inventory() {
        LocalPlayer p = player();
        if (p == null) return List.of();
        if (inventoryTick != ticks) {
            inventoryTick = ticks;
            List<Item> out = new ArrayList<>(36);
            //#if MC >= 1.17
            for (int i = 0; i < 36; i++) out.add(item(p.getInventory().getItem(i)));
            //#else
            for (int i = 0; i < 36; i++) out.add(item(p.inventory.getItem(i)));
            //#endif
            inventory = out;
        }
        return inventory;
    }
}
