package pl.hammershop.client.legacy;

import net.fabricmc.loader.api.FabricLoader;
import net.minecraft.block.BlockState;
import net.minecraft.block.material.Material;
import net.minecraft.block.material.MaterialColor;
import net.minecraft.client.MinecraftClient;
import net.minecraft.client.gui.screen.GameMenuScreen;
import net.minecraft.client.gui.screen.Screen;
import net.minecraft.client.gui.screen.TitleScreen;
import net.minecraft.client.network.AbstractClientPlayerEntity;
import net.minecraft.client.network.PlayerListEntry;
import net.minecraft.client.option.GameOptions;
import net.minecraft.client.option.KeyBinding;
import net.minecraft.client.resource.language.I18n;
import net.minecraft.client.sound.PositionedSoundInstance;
import net.minecraft.client.texture.NativeImageBackedTexture;
import net.minecraft.client.util.Window;
import net.minecraft.entity.Entity;
import net.minecraft.entity.LivingEntity;
import net.minecraft.entity.effect.StatusEffect;
import net.minecraft.entity.effect.StatusEffectInstance;
import net.minecraft.entity.player.PlayerEntity;
import net.minecraft.item.Item;
import net.minecraft.item.ItemStack;
import net.minecraft.text.ClickEvent;
import net.minecraft.util.Formatting;
import net.minecraft.text.HoverEvent;
import net.minecraft.text.LiteralText;
import net.minecraft.text.Style;
import net.minecraft.text.Text;
import net.minecraft.util.Identifier;
import net.minecraft.util.hit.BlockHitResult;
import net.minecraft.util.math.BlockPos;
import net.minecraft.world.LightType;
import net.minecraft.world.World;
import org.lwjgl.input.Keyboard;
import org.lwjgl.input.Mouse;
import pl.hammershop.client.Hammer;
import pl.hammershop.client.api.Game;
import pl.hammershop.client.api.Keys;
import pl.hammershop.client.api.Platform;
import pl.hammershop.client.core.Log;
import pl.hammershop.client.screens.HudEditorScreen;
import pl.hammershop.client.screens.MainMenuScreen;
import pl.hammershop.client.ui.UiScreen;

import javax.imageio.ImageIO;
import java.awt.image.BufferedImage;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Collections;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Hammer Client's link to the old games (Legacy Fabric, 1.8.9): the {@link Platform} and {@link Game}, and the hooks
 * the mixins call. The shared code (menu, panel, HUD, settings, look of the cape) is the same as on the newer games;
 * what needs the newer game's drawing (skies, cosmetics on the body, emotes, photo mode…) is switched off here.
 */
public final class LegacyPlatform implements Platform, Game {
    public static final LegacyPlatform INSTANCE = new LegacyPlatform();
    /** Our key bindings by id (Keys.id), made when the game builds its options. */
    static final Map<String, KeyBinding> KEYS = new LinkedHashMap<>();
    private static final LegacyGfx GFX = new LegacyGfx();
    private static boolean ready;
    private static boolean failed;
    private static boolean menuBroken;
    private static long pauseDrawn;
    private static volatile Runnable pendingOpen;
    private static volatile String pendingJoin;

    private LegacyPlatform() {
    }

    static MinecraftClient mc() {
        return MinecraftClient.getInstance();
    }

    // ───────────── start ─────────────

    /** Our bindings, made once – the game's options add them to its list before they read options.txt. */
    public static KeyBinding[] keyBindings() {
        if (KEYS.isEmpty()) {
            for (Keys k : Keys.values()) KEYS.put(k.id, new KeyBinding(k.binding(), LegacyKeys.defaultKey(k), "category.hammerclient"));
        }
        return KEYS.values().toArray(new KeyBinding[0]);
    }

    /** Hammer Client starts on first use, once the game has its options. If that fails the game simply runs without it. */
    static boolean ok() {
        if (ready) return true;
        if (failed) return false;
        MinecraftClient mc = mc();
        if (mc == null || mc.options == null) return false;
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

    // ───────────── hooks (called by the mixins) ─────────────

    public static void tick() {
        Runnable open = pendingOpen;
        if (open != null) {
            pendingOpen = null;
            open.run();
        }
        if (!ok()) return;
        String join = pendingJoin;
        if (join != null) {
            pendingJoin = null;
            connect(join);
        }
        pollKeys(true);
        toggles();
        watchInput();
        try {
            Hammer.tick();
        } catch (RuntimeException e) {
            Log.warn("Hammer Client: błąd w ticku", e);
        }
    }

    // In a world the game reads the keyboard and mouse itself (Screen.handleInput runs only with a screen open), so the
    // player counts as present („Tryb AFK”, the break reminder) while a key or button is held or the view turns.
    private static float lastYaw = Float.NaN, lastPitch = Float.NaN;

    private static void watchInput() {
        boolean active = Mouse.isButtonDown(0) || Mouse.isButtonDown(1) || Mouse.isButtonDown(2);
        for (int key = 1; !active && key < Keyboard.KEYBOARD_SIZE; key++) active = Keyboard.isKeyDown(key);
        PlayerEntity player = mc().player;
        if (player != null) {
            if (!Float.isNaN(lastYaw) && (player.yaw != lastYaw || player.pitch != lastPitch)) active = true;
            lastYaw = player.yaw;
            lastPitch = player.pitch;
        }
        if (active) activity();
    }

    // Our keys are read from the keyboard itself as well: the game hands a key press to one binding only.
    private static final Map<String, int[]> KEY_STATE = new HashMap<>(); // id → {down (0/1), ticks a press still waits}
    private static final int PRESS_TICKS = 2;

    private static void pollKeys(boolean tick) {
        // F3 held: the next key is one of the game's own shortcuts (F3+B hitboxes, F3+H tooltips…), not ours
        boolean free = mc().currentScreen == null && !Keyboard.isKeyDown(Keyboard.KEY_F3);
        for (Map.Entry<String, KeyBinding> e : KEYS.entrySet()) {
            KeyBinding k = e.getValue();
            boolean down = LegacyKeys.down(k.getCode());
            int[] state = KEY_STATE.computeIfAbsent(e.getKey(), id -> new int[2]);
            if (tick && state[1] > 0) state[1]--;
            boolean clicked = false;
            while (k.wasPressed()) clicked = true;
            boolean typed = down && state[0] == 0;
            if ((clicked || typed) && free) state[1] = PRESS_TICKS;
            state[0] = down ? 1 : 0;
        }
    }

    /** The vanilla title screen becomes our main menu (unless the player turned that off). */
    public static Screen swap(Screen screen) {
        if (screen != null && ok()) {
            Screen menu = LegacyPause.swap(screen);
            if (menu != null) return menu;
        }
        if (!(screen instanceof TitleScreen) && !(screen == null && mc().world == null)) return screen;
        if (menuBroken || !ok()) return screen;
        UiScreen menu = Hammer.mainMenu();
        return menu == null ? screen : new LegacyScreen(menu);
    }

    public static void frame() {
        if (ready) Hammer.frame();
    }

    @Override
    public boolean keepsHud() {
        return true;
    }

    @Override
    public int screenHz() {
        int hz = org.lwjgl.opengl.Display.getDisplayMode() == null ? 0 : org.lwjgl.opengl.Display.getDisplayMode().getFrequency();
        return hz >= 24 && hz <= 1000 ? hz : 60;
    }

    @Override
    public int frameLimit() {
        GameOptions o = mc().options;
        int most = o.maxFramerate >= 260 ? 0 : o.maxFramerate, hz = screenHz();
        return o.vsync ? most > 0 ? Math.min(most, hz) : hz : most;
    }

    public static void hud() {
        if (!ok()) return;
        pollKeys(false);
        MinecraftClient mc = mc();
        if (mc.options.hudHidden || mc.options.debugEnabled) return;
        if (mc.currentScreen instanceof LegacyScreen s && s.ui instanceof HudEditorScreen) return; // the editor draws the HUD itself
        GFX.begin();
        try {
            Hammer.renderHud(GFX);
        } catch (RuntimeException e) {
            Log.warn("HUD Hammer nie narysował się", e);
        } finally {
            GFX.end();
        }
    }

    static void drawScreen(UiScreen ui) {
        if (!ok()) return;
        boolean drawn;
        GFX.begin();
        try {
            drawn = Hammer.renderScreen(ui, GFX, mouseX(), mouseY());
        } finally {
            GFX.end();
        }
        if (!drawn) {
            // Never let one of our screens take the game down: close it; a broken main menu gives way to the vanilla one.
            if (ui instanceof MainMenuScreen) menuBroken = true;
            mc().setScreen(null);
        }
    }

    /** Our buttons on the vanilla pause menu. */
    public static void pauseOverlay() {
        if (!ok()) return;
        GFX.begin();
        try {
            Hammer.renderPauseOverlay(GFX, mouseX(), mouseY());
        } finally {
            GFX.end();
        }
        pauseDrawn = System.nanoTime();
    }

    /** A left click while the pause menu (with our buttons) is showing; true = one of our buttons took it. */
    public static boolean pauseClick() {
        if (!ready || System.nanoTime() - pauseDrawn > 500_000_000L || !(mc().currentScreen instanceof GameMenuScreen)) return false;
        return Hammer.pauseClick(mouseX(), mouseY());
    }

    /** The FOV the game uses this frame (zoom). */
    public static float fov(float fov) {
        if (!ready) return fov;
        try {
            return (float) Hammer.fov(fov);
        } catch (RuntimeException e) {
            return fov;
        }
    }

    /** A mouse wheel turn in the game: true = zoom took it (the hotbar stays). */
    public static boolean scroll(int amount) {
        if (!ready || amount == 0) return false;
        return INSTANCE.inGameFocus() && Hammer.zoomScroll(Math.signum(amount));
    }

    public static boolean hideCrosshair() {
        return ready && Hammer.hideVanillaCrosshair();
    }

    public static void attacked(Entity target) {
        if (!ready || target == null || mc().player == null) return;
        Hammer.attacked(reach(mc().player, target), target.getEntityId());
    }

    /**
     * From the eyes to the nearest point of the box a hit counts on, as the game itself measures its three blocks (and as
     * the newer versions here do) – not from feet to feet, which made every hit look half a block longer.
     */
    private static float reach(Entity from, Entity to) {
        float m = to.getTargetingMargin();
        net.minecraft.util.math.Box b = to.getBoundingBox().expand(m, m, m);
        double y = from.y + from.getEyeHeight();
        double dx = Math.max(0, Math.max(b.minX - from.x, from.x - b.maxX));
        double dy = Math.max(0, Math.max(b.minY - y, y - b.maxY));
        double dz = Math.max(0, Math.max(b.minZ - from.z, from.z - b.maxZ));
        return (float) Math.sqrt(dx * dx + dy * dy + dz * dz);
    }

    public static void activity() {
        if (ready) Hammer.activity();
    }

    /** A chat line or command the player sends; true = it was ours and must not reach the server. */
    public static boolean ownChat(String message) {
        if (!ready || message == null) return false;
        return message.startsWith("/") ? Hammer.localCommand(message.substring(1)) : Hammer.ownChat(message);
    }

    private static float mouseX() {
        MinecraftClient mc = mc();
        return (float) Mouse.getX() * new Window(mc).getWidth() / Math.max(1, mc.width);
    }

    private static float mouseY() {
        MinecraftClient mc = mc();
        int h = new Window(mc).getHeight();
        return h - (float) Mouse.getY() * h / Math.max(1, mc.height) - 1;
    }

    // ───────────── capes ─────────────

    private static final Map<UUID, String> HEX = new HashMap<>();

    private static String hex(UUID id) {
        String s = HEX.get(id);
        if (s == null) {
            if (HEX.size() > 4000) HEX.clear();
            s = id.toString().replace("-", "");
            HEX.put(id, s);
        }
        return s;
    }

    /** The account a player's look is kept under – a made-up id (offline-mode server) is looked up by nickname. */
    private static String account(UUID id, String name) {
        return id.version() == 4 ? hex(id) : pl.hammershop.client.core.Accounts.of(hex(id), name);
    }

    /** The badge that belongs to the name the player list is about to draw: 1 the hammer, 2 the hammer with a +, 0 none (mixin/TabMixin). */
    private static int tabBadge;
    private static String tabName = "";
    private static final Identifier[] BADGES = {null, new Identifier("hammerclient", "textures/font/badge_hammer.png"), new Identifier("hammerclient", "textures/font/badge_plus.png")};
    private static final int[] BADGE_WIDE = {0, 8, 14};

    /**
     * A name on the player list (Tab) with room for the Hammer badge in front of it – these games have no pictures inside
     * letters, so the room is made of spaces (4 pixels each) and the badge is drawn over them. The same name: no badge.
     */
    public static String tabName(net.minecraft.client.network.PlayerListEntry entry, String name) {
        tabBadge = 0;
        if (!ready || entry == null || name == null || entry.getProfile() == null || entry.getProfile().getId() == null) return name;
        try {
            var streamer = Hammer.streamer();
            if (streamer != null && streamer.hideNick()) name = pl.hammershop.client.module.feature.StreamerMode.replaceNick(name, mc().getSession().getUsername(), streamer.alias());
            UUID id = entry.getProfile().getId();
            AbstractClientPlayerEntity me = mc().player;
            boolean self = me != null && id.equals(me.getUuid()) || entry.getProfile().getName() != null && entry.getProfile().getName().equals(mc().getSession().getUsername());
            String who = self ? hex(id) : account(id, entry.getProfile().getName());
            if (!self) name = friendName(name, who, entry.getProfile().getName());
            int kind = Hammer.tabBadge(who, self);
            if (kind != 1 && kind != 2) return name;
            tabBadge = kind;
            tabName = (kind == 2 ? "    " : "   ") + name;
            return tabName;
        } catch (RuntimeException e) {
            tabBadge = 0;
            return name;
        }
    }

    /** „Znajomi na kolorowo” on the player list: these games write one of sixteen colours, so the nearest one – the colours round the nick go on after it. */
    private static String friendName(String name, String account, String nick) {
        int rgb = Hammer.friendColor(account, false);
        if (rgb < 0) return name;
        String color = "\u00a7" + Integer.toHexString(pl.hammershop.client.core.ServerText.nearest(rgb));
        int[] at = pl.hammershop.client.module.feature.FriendColor.nick(name.replaceAll("\u00a7.", "\u0001\u0001"), nick);
        String heart = pl.hammershop.client.module.Modules.friendColor.heart() ? color + "\u2764 \u00a7r" : "";
        if (at == null) return heart + name;
        String before = name.substring(0, at[0]);
        StringBuilder codes = new StringBuilder("\u00a7r");
        for (int i = 0; i + 1 < before.length(); i++) if (before.charAt(i) == '\u00a7') codes.append(before, i, i + 2);
        return heart + before + color + name.substring(at[0], at[1]) + codes + name.substring(at[1]);
    }

    /** „Tryb streamera” in the chat: your nick becomes the name picked for the stream, a private message only says that one came. */
    public static net.minecraft.text.Text chatLine(net.minecraft.text.Text message) {
        if (!ready || message == null) return message;
        try {
            var streamer = Hammer.streamer();
            if (streamer == null) return message;
            String plain = message.asUnformattedString();
            String key = message instanceof net.minecraft.text.TranslatableText t ? t.getKey() : null;
            if (streamer.hideMessages() && pl.hammershop.client.module.feature.StreamerMode.privateMessage(plain, key)) {
                return new net.minecraft.text.LiteralText("\u2709 " + Hammer.t("streamer.private")).setStyle(new net.minecraft.text.Style().setFormatting(net.minecraft.util.Formatting.DARK_GRAY).setItalic(true));
            }
            if (!streamer.hideNick()) return message;
            String nick = mc().getSession().getUsername(), alias = streamer.alias();
            if (pl.hammershop.client.module.feature.StreamerMode.replaceNick(plain, nick, alias).equals(plain)) return message;
            // piece by piece, each in its own colour and with its own click
            net.minecraft.text.Text out = new net.minecraft.text.LiteralText("");
            for (net.minecraft.text.Text part : message) {
                out.append(new net.minecraft.text.LiteralText(pl.hammershop.client.module.feature.StreamerMode.replaceNick(part.computeValue(), nick, alias)).setStyle(part.getStyle().copy()));
            }
            return out;
        } catch (RuntimeException e) {
            return message;
        }
    }

    /** The player list has just drawn `text`: the badge goes over the room in front of the name it belongs to. */
    public static void tabDrawn(String text, float x, float y) {
        int kind = tabBadge;
        if (kind == 0 || text == null || !text.endsWith(tabName)) return;
        tabBadge = 0;
        com.mojang.blaze3d.platform.GlStateManager.color(1, 1, 1, 1);
        com.mojang.blaze3d.platform.GlStateManager.enableBlend();
        mc().getTextureManager().bindTexture(BADGES[kind]);
        net.minecraft.client.gui.DrawableHelper.drawTexture((int) x, (int) y, 0, 0, BADGE_WIDE[kind], 8, BADGE_WIDE[kind], 8);
    }

    private static final Map<String, Boolean> MOVING = new HashMap<>();
    private static final Map<String, Boolean> DESIGNS = new HashMap<>();
    private static final Map<String, Boolean> ITEM_CAPES = new HashMap<>();
    private static final Map<String, Identifier> CAPE_IDS = new HashMap<>();

    /** The cape texture a player is drawn with: a Hammer cape, or null to leave the game's own. */
    public static Identifier cape(AbstractClientPlayerEntity player) {
        if (!ready || player == null) return null;
        try {
            String id = Hammer.cape(account(player.getUuid(), player.getGameProfile().getName()), player == mc().player);
            if (id == null) return null;
            pl.hammershop.client.core.Cosmetics.MovingCape moving = pl.hammershop.client.core.Cosmetics.movingCape(id);
            if (moving != null && !movingCape(moving)) return null;
            if (id.startsWith(pl.hammershop.client.core.CapeDesign.PREFIX) && !designCape(id)) return null;
            if (id.startsWith(pl.hammershop.client.core.ItemCapes.PREFIX) && !itemCape(id)) return null;
            String name = moving != null ? "capes/" + id + "/" + moving.frameAt(System.currentTimeMillis()) : "capes/" + id;
            return CAPE_IDS.computeIfAbsent(name, LegacyGfx::id);
        } catch (RuntimeException e) {
            return null;
        }
    }

    private static boolean designCape(String id) {
        Boolean known = DESIGNS.get(id);
        if (known != null) return known;
        if (DESIGNS.size() >= 160) return false;
        byte[] png = pl.hammershop.client.core.CapeDesign.drawn(id.substring(pl.hammershop.client.core.CapeDesign.PREFIX.length()));
        if (png == null) return false; // being drawn: asked again next frame
        boolean ok = false;
        try {
            ok = png.length > 0 && texture("capes/" + id, ImageIO.read(new java.io.ByteArrayInputStream(png))) != null;
        } catch (Exception e) {
            Log.warn("Nie udało się narysować peleryny z kreatora", e);
        }
        DESIGNS.put(id, ok);
        return ok;
    }

    private static boolean itemCape(String id) {
        Boolean known = ITEM_CAPES.get(id);
        if (known != null) return known;
        if (ITEM_CAPES.size() >= pl.hammershop.client.core.ItemCapes.MAX) return false;
        byte[] png = pl.hammershop.client.core.ItemCapes.bytes(id);
        if (png == null) return false; // still on its way: asked again next frame
        boolean ok = false;
        try {
            int[] size = texture("capes/" + id, ImageIO.read(new java.io.ByteArrayInputStream(png)));
            ok = size != null && size[0] == size[1] * 2;
        } catch (Exception e) {
            Log.warn("Nie udało się wczytać peleryny na kod", e);
        }
        ITEM_CAPES.put(id, ok);
        return ok;
    }

    /** Cuts a moving cape's strip into one texture per frame, once. */
    private static boolean movingCape(pl.hammershop.client.core.Cosmetics.MovingCape cape) {
        Boolean known = MOVING.get(cape.id());
        if (known != null) return known;
        boolean ok = false;
        try (java.io.InputStream in = LegacyPlatform.class.getResourceAsStream("/assets/hammerclient/textures/capes/" + cape.id() + ".png")) {
            if (in == null) throw new java.io.FileNotFoundException(cape.id());
            BufferedImage strip = ImageIO.read(in);
            int w = strip.getWidth();
            int h = w / 2;
            if (h < 1 || strip.getHeight() != h * cape.frames()) throw new IllegalStateException("zły rozmiar " + w + "×" + strip.getHeight());
            for (int f = 0; f < cape.frames(); f++) texture("capes/" + cape.id() + "/" + f, strip.getSubimage(0, f * h, w, h));
            ok = true;
        } catch (Exception e) {
            Log.warn("Nie udało się przygotować ruchomej peleryny " + cape.id(), e);
        }
        MOVING.put(cape.id(), ok);
        return ok;
    }

    // ───────────── textures ─────────────

    private static final Map<String, NativeImageBackedTexture> OWN = new HashMap<>();

    /** A picture as the texture hammerclient:textures/&lt;name&gt;.png; {width, height}, or null. */
    private static int[] texture(String name, BufferedImage image) {
        if (image == null) return null;
        Identifier id = LegacyGfx.id(name);
        NativeImageBackedTexture old = OWN.remove(name);
        if (old != null) mc().getTextureManager().close(id);
        NativeImageBackedTexture t = new NativeImageBackedTexture(image);
        mc().getTextureManager().loadTexture(id, t);
        OWN.put(name, t);
        return new int[]{image.getWidth(), image.getHeight()};
    }

    @Override
    public int[] loadImage(String name, Path file) {
        try {
            if (!Files.isRegularFile(file) || Files.size(file) > 16L * 1024 * 1024) return null;
            BufferedImage image = ImageIO.read(file.toFile());
            if (image == null || image.getWidth() > 4096 || image.getHeight() > 4096) return null;
            return texture(name, image);
        } catch (Exception e) {
            return null;
        }
    }

    @Override
    public int[] pictureSize() {
        return new int[] {mc().width, mc().height};
    }

    @Override
    public boolean setImage(String name, int[] argb, int w, int h) {
        if (argb == null || w <= 0 || h <= 0 || argb.length < w * h) return false;
        try {
            NativeImageBackedTexture t = OWN.get(name);
            if (t == null || t.getPixels().length != w * h || sizes.getOrDefault(name, -1) != w) {
                if (t != null) mc().getTextureManager().close(LegacyGfx.id(name));
                t = new NativeImageBackedTexture(w, h);
                mc().getTextureManager().loadTexture(LegacyGfx.id(name), t);
                OWN.put(name, t);
                sizes.put(name, w);
            }
            System.arraycopy(argb, 0, t.getPixels(), 0, w * h);
            t.upload();
            return true;
        } catch (RuntimeException e) {
            return false;
        }
    }

    private static final Map<String, Integer> sizes = new HashMap<>();

    private static final LegacyTextures TEXTURES = new LegacyTextures();

    @Override
    public Textures textures() {
        return TEXTURES;
    }

    /** How deep the minimap looks for a block with a colour (glass, air above caves). */
    private static final int SURFACE_DEPTH = 96;
    private static final BlockPos.Mutable SURFACE_POS = new BlockPos.Mutable();

    @Override
    public long surface(int x, int z) {
        World world = mc().world;
        if (world == null || !world.isLoaded(SURFACE_POS.setPosition(x, 64, z), false)) return Long.MIN_VALUE;
        int y = world.getHighestBlock(SURFACE_POS).getY() - 1;
        int bottom = Math.max(0, y - SURFACE_DEPTH);
        BlockState state = world.getBlockState(SURFACE_POS.setPosition(x, y, z));
        MaterialColor color = state.getBlock().getMaterialColor(state);
        while ((color == null || color == MaterialColor.AIR) && y > bottom) {
            state = world.getBlockState(SURFACE_POS.setPosition(x, --y, z));
            color = state.getBlock().getMaterialColor(state);
        }
        int low;
        if (state.getBlock().getMaterial() == Material.WATER) {
            int depth = 0;
            while (depth < 63 && y - depth - 1 >= 0 && world.getBlockState(SURFACE_POS.setPosition(x, y - depth - 1, z)).getBlock().getMaterial() == Material.WATER) depth++;
            low = (MaterialColor.WATER.color & 0xFFFFFF) | 1 << 24 | depth << 25;
        } else low = color == null || color == MaterialColor.AIR ? 0 : color.color & 0xFFFFFF;
        return (long) y << 32 | (low & 0xFFFFFFFFL);
    }

    @Override
    public int block(int x, int y, int z) {
        World world = mc().world;
        if (world == null || !world.isLoaded(SURFACE_POS.setPosition(x, 64, z), false)) return UNLOADED;
        BlockState state = world.getBlockState(SURFACE_POS.setPosition(x, y, z));
        net.minecraft.block.Block block = state.getBlock();
        Material material = block.getMaterial();
        if (material == Material.AIR) return OPEN;
        // (anything one bumps into closes the way, glass and a shut door too: a room nobody has opened stays unseen)
        if (!material.isFluid() && block.getCollisionBox(world, SURFACE_POS, state) == null) return OPEN;
        MaterialColor color = block.getMaterialColor(state);
        int rgb = color == null ? 0 : color.color & 0xFFFFFF;
        return SOLID | rgb | (material == Material.WATER ? 1 << 24 : 0);
    }

    // ───────────── Platform ─────────────

    @Override
    public boolean supports(Feature feature) {
        return switch (feature) {
            case ZOOM, CROSSHAIR, COMBO, FULLBRIGHT, CAPES, WAYPOINTS, SOUND_VOLUMES, PAUSE_SCREEN, STYLES, TAB_BADGE, SATURATION, BORDERLESS -> true;
            default -> false;
        };
    }

    @Override
    public boolean fullscreen() {
        return MinecraftClient.getInstance().isFullscreen();
    }

    @Override
    public void borderless(boolean on, boolean byHand) {
        MinecraftClient mc = MinecraftClient.getInstance();
        if (!mc.isFullscreen()) {
            if (on && Hammer.config().borderless) mc.toggleFullscreen(); // („Zawsze” fills the screen; going live never makes a full screen out of a window)
        } else if (LegacyWindow.bare() != LegacyWindow.wanted()) {
            try {
                LegacyWindow.fullscreen(true);
                org.lwjgl.opengl.Display.setVSyncEnabled(mc.options.vsync);
            } catch (org.lwjgl.LWJGLException e) {
                Log.warn("Nie udało się zmienić pełnego ekranu", e);
            }
        }
        mc.options.save();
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
        GameOptions o = mc().options;
        // the old games write the code as „pl_PL”; ours are lower case
        return o == null || o.language == null ? "en_us" : o.language.toLowerCase(java.util.Locale.ROOT);
    }

    @Override
    public Game game() {
        return this;
    }

    @Override
    public void show(UiScreen screen) {
        mc().setScreen(screen == null ? null : new LegacyScreen(screen));
    }

    @Override
    public UiScreen shown() {
        return mc().currentScreen instanceof LegacyScreen s ? s.ui : null;
    }

    @Override
    public PauseBook pauseBook() {
        return LegacyPause.INSTANCE;
    }

    /** On the next tick, outside the frame our clicks are handled in. */
    static void later(Runnable action) {
        pendingOpen = action;
    }

    @Override
    public void showVanilla(Vanilla which, UiScreen back) {
        // our clicks are handled while the frame is drawn: the next tick opens it, outside the frame
        pendingOpen = () -> {
            MinecraftClient mc = mc();
            Screen parent = back == null ? null : new LegacyScreen(back);
            switch (which) {
                case SINGLEPLAYER -> mc.setScreen(new net.minecraft.client.gui.screen.world.SelectWorldScreen(parent));
                case MULTIPLAYER -> mc.setScreen(new net.minecraft.client.gui.screen.multiplayer.MultiplayerScreen(parent));
                case CONTROLS -> mc.setScreen(new net.minecraft.client.gui.screen.options.ControlsOptionsScreen(parent, mc.options));
                default -> mc.setScreen(new net.minecraft.client.gui.screen.SettingsScreen(parent, mc.options));
            }
        };
    }

    @Override
    public void quit() {
        mc().scheduleStop();
    }

    @Override
    public void openUrl(String url) {
        if (url == null || !url.startsWith("https://")) return;
        try {
            org.lwjgl.Sys.openURL(url);
        } catch (RuntimeException | LinkageError e) {
            Log.warn("Nie udało się otworzyć " + url, e);
        }
    }

    @Override
    public void clickSound() {
        mc().getSoundManager().play(PositionedSoundInstance.master(new Identifier("gui.button.press"), 1.0F));
    }

    @Override
    public void pingSound() {
        mc().getSoundManager().play(PositionedSoundInstance.master(new Identifier("random.orb"), 1.6F));
    }

    @Override
    public boolean aimBlock(double[] out, double reach) {
        MinecraftClient mc = mc();
        if (mc.player == null || mc.world == null) return false;
        net.minecraft.util.math.Vec3d eye = new net.minecraft.util.math.Vec3d(mc.player.x, mc.player.y + mc.player.getEyeHeight(), mc.player.z), way = mc.player.getRotationVector(1.0F);
        BlockHitResult hit = mc.world.rayTrace(eye, new net.minecraft.util.math.Vec3d(eye.x + way.x * reach, eye.y + way.y * reach, eye.z + way.z * reach), false, true, false);
        if (hit == null || hit.type != BlockHitResult.Type.BLOCK) return false;
        out[0] = hit.pos.x;
        out[1] = hit.pos.y;
        out[2] = hit.pos.z;
        return true;
    }

    @Override
    public boolean aimedBlock(int[] out, double reach) {
        MinecraftClient mc = mc();
        if (mc.player == null || mc.world == null) return false;
        net.minecraft.util.math.Vec3d eye = new net.minecraft.util.math.Vec3d(mc.player.x, mc.player.y + mc.player.getEyeHeight(), mc.player.z), way = mc.player.getRotationVector(1.0F);
        BlockHitResult hit = mc.world.rayTrace(eye, new net.minecraft.util.math.Vec3d(eye.x + way.x * reach, eye.y + way.y * reach, eye.z + way.z * reach), false, false, false);
        if (hit == null || hit.type != BlockHitResult.Type.BLOCK) return false;
        out[0] = hit.getBlockPos().getX();
        out[1] = hit.getBlockPos().getY();
        out[2] = hit.getBlockPos().getZ();
        out[3] = hit.direction.getOffsetX();
        out[4] = hit.direction.getOffsetY();
        out[5] = hit.direction.getOffsetZ();
        return true;
    }

    @Override
    public long worldHome() {
        if (mc().world == null) return 0;
        BlockPos p = mc().world.getSpawnPos();
        // packed the way the newer games pack it: a friend on another version stands in the same place
        return (p.getX() & 0x3FFFFFFL) << 38 | (p.getZ() & 0x3FFFFFFL) << 12 | p.getY() & 0xFFFL;
    }

    @Override
    public String clipboard() {
        String s = Screen.getClipboard();
        return s == null ? "" : s;
    }

    @Override
    public void setClipboard(String text) {
        Screen.setClipboard(text);
    }

    @Override
    public void sendChat(String text) {
        MinecraftClient mc = mc();
        if (mc.player == null || text == null || text.trim().isEmpty()) return;
        mc.player.sendChatMessage(text);
    }

    private static Text prefix() {
        Text line = new LiteralText("Hammer » ");
        line.setStyle(new Style().setFormatting(Formatting.GOLD));
        return line;
    }

    @Override
    public void localChat(String text) {
        MinecraftClient mc = mc();
        if (mc.player == null || text == null) return;
        Text body = new LiteralText(text);
        body.setStyle(new Style().setFormatting(Formatting.GRAY));
        mc.inGameHud.getChatHud().addMessage(prefix().append(body));
    }

    @Override
    public void localChatAction(String text, String action, String command, String hover) {
        localChatActions(text, java.util.Collections.singletonList(new String[]{action, command, hover}));
    }

    @Override
    public void localChatActions(String text, List<String[]> actions) {
        MinecraftClient mc = mc();
        if (mc.player == null || text == null) return;
        Text body = new LiteralText(text);
        body.setStyle(new Style().setFormatting(Formatting.GRAY));
        Text line = prefix().append(body);
        for (String[] a : actions) {
            Text button = new LiteralText("[" + a[0] + "]");
            button.setStyle(new Style().setFormatting(Formatting.AQUA).setUnderline(true)
                .setClickEvent(new ClickEvent(ClickEvent.Action.RUN_COMMAND, "/" + a[1]))
                .setHoverEvent(new HoverEvent(HoverEvent.Action.SHOW_TEXT, new LiteralText(a[2] == null ? a[0] : a[2]))));
            line.append(new LiteralText(" ")).append(button);
        }
        mc.inGameHud.getChatHud().addMessage(line);
    }

    @Override
    public void actionBar(String text) {
        if (mc().player == null || text == null) return;
        mc().inGameHud.setOverlayMessage(text, false);
    }

    @Override
    public boolean hudHidden() {
        return mc().options.hudHidden;
    }

    @Override
    public void setHudHidden(boolean hidden) {
        mc().options.hudHidden = hidden;
    }

    @Override
    public void screenshot(java.util.function.Consumer<String> done) {
        MinecraftClient mc = mc();
        try {
            Text message = net.minecraft.client.util.ScreenshotUtils.saveScreenshot(mc.runDirectory, mc.width, mc.height, mc.getFramebuffer());
            mc.inGameHud.getChatHud().addMessage(message);
            done.accept(message.asUnformattedString());
        } catch (RuntimeException e) {
            done.accept(e.toString());
        }
    }

    @Override
    public String accessToken() {
        try {
            String t = mc().getSession().getAccessToken();
            return t == null ? "" : t;
        } catch (RuntimeException e) {
            return "";
        }
    }

    @Override
    public void joinServer(String address) {
        if (address == null || address.trim().isEmpty()) return;
        pendingJoin = address.trim();
    }

    private static void connect(String address) {
        MinecraftClient mc = mc();
        if (mc.world != null) {
            mc.world.disconnect();
            mc.connect(null);
        }
        Screen back = mc.currentScreen;
        mc.setScreen(new net.minecraft.client.gui.screen.ConnectScreen(back, mc, new net.minecraft.client.network.ServerInfo(address, address, false)));
    }

    // ───────────── keys ─────────────

    @Override
    public boolean keyHeld(String id) {
        KeyBinding k = KEYS.get(id);
        return k != null && (k.isPressed() || (mc().currentScreen == null && !Keyboard.isKeyDown(Keyboard.KEY_F3) && LegacyKeys.down(k.getCode())));
    }

    @Override
    public boolean keyDownNow(String id) {
        KeyBinding k = KEYS.get(id);
        return k != null && (k.isPressed() || LegacyKeys.down(k.getCode()));
    }

    @Override
    public boolean keyPressed(String id) {
        int[] state = KEY_STATE.get(id);
        if (state == null || state[1] <= 0) return false;
        state[1] = 0;
        return true;
    }

    @Override
    public String keyName(String id) {
        KeyBinding k = KEYS.get(id);
        return k == null ? "?" : codeName(k.getCode());
    }

    private static String codeName(int code) {
        try {
            return GameOptions.getFormattedNameForKeyCode(code);
        } catch (RuntimeException e) {
            return "?";
        }
    }

    /** Physical state of one of our keys – also while a screen is open. */
    static boolean rawKeyDown(String id) {
        KeyBinding k = KEYS.get(id);
        return k != null && k.getCode() > 0 && LegacyKeys.down(k.getCode());
    }

    private static String capturing;
    static boolean keysChanged;

    @Override
    public List<KeyBind> keyBinds() {
        KeyBinding[] all = mc().options.allKeys.clone();
        java.util.Arrays.sort(all); // by category, as the game's own Controls list
        List<KeyBind> list = new ArrayList<>(all.length);
        for (KeyBinding k : all) {
            String conflict = null;
            if (k.getCode() != 0) {
                for (KeyBinding o : all) {
                    if (o != k && o.getCode() == k.getCode() && !(k.getCode() == k.getDefaultCode() && o.getCode() == o.getDefaultCode())) {
                        conflict = I18n.translate(o.getTranslationKey());
                        break;
                    }
                }
            }
            list.add(new KeyBind(k.getTranslationKey(), I18n.translate(k.getTranslationKey()), I18n.translate(k.getCategory()), codeName(k.getCode()),
                k.getCode() == 0, k.getCode() == k.getDefaultCode(), conflict));
        }
        return list;
    }

    private static KeyBinding binding(String name) {
        if (name == null) return null;
        for (KeyBinding k : mc().options.allKeys) if (k.getTranslationKey().equals(name)) return k;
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
        if (id == null) for (KeyBinding k : mc().options.allKeys) k.setCode(k.getDefaultCode());
        else {
            KeyBinding k = binding(id);
            if (k == null) return;
            k.setCode(k.getDefaultCode());
        }
        saveKeys();
    }

    private static void saveKeys() {
        KeyBinding.updateKeysByCode();
        mc().options.save();
        keysChanged = true;
    }

    static boolean capturing() {
        return capturing != null;
    }

    /** A key was pressed while one is awaited: Esc cancels, Backspace or Delete leave the binding without a key. */
    static void captured(int key) {
        KeyBinding k = binding(capturing);
        capturing = null;
        keysChanged = true;
        if (k == null || key == Keyboard.KEY_ESCAPE) return;
        k.setCode(key == Keyboard.KEY_BACK || key == Keyboard.KEY_DELETE ? 0 : key);
        saveKeys();
    }

    /** A mouse button while a key is awaited: left and right cancel (they are how you click), the others are bound. */
    static void capturedMouse(int button) {
        KeyBinding k = binding(capturing);
        capturing = null;
        keysChanged = true;
        if (k == null || button == 0 || button == 1) return;
        k.setCode(button - 100);
        saveKeys();
    }

    private static KeyBinding move(Move key) {
        GameOptions o = mc().options;
        return switch (key) {
            case FORWARD -> o.forwardKey;
            case BACK -> o.backKey;
            case LEFT -> o.leftKey;
            case RIGHT -> o.rightKey;
            case JUMP -> o.jumpKey;
            case SNEAK -> o.sneakKey;
            case SPRINT -> o.sprintKey;
            case ATTACK -> o.attackKey;
            case USE -> o.useKey;
        };
    }

    @Override
    public boolean moveKey(Move key) {
        KeyBinding k = move(key);
        return k.isPressed() || mc().currentScreen == null && LegacyKeys.down(k.getCode());
    }

    @Override
    public void holdMoveKey(Move key, boolean down) {
        if (mc().options == null) return;
        KeyBinding k = move(key);
        if (k.isPressed() == down || k.getCode() == 0) return;
        if (!down && LegacyKeys.down(k.getCode())) return; // the player holds it himself
        KeyBinding.setKeyPressed(k.getCode(), down);
    }

    @Override
    public String moveKeyName(Move key) {
        return codeName(move(key).getCode());
    }

    @Override
    public boolean mouseHeld(int button) {
        try {
            return Mouse.isButtonDown(button);
        } catch (RuntimeException e) {
            return false;
        }
    }

    // The old games have no sprint / sneak toggle, damage tilt or FOV effects slider: Hammer Client does them itself.
    // A toggle holds the game's own key (like a held key), so the game decides the rest – sprint only forward, etc.
    private static final class Toggle {
        boolean enabled, held, was;

        void tick(KeyBinding k) {
            int code = k.getCode();
            boolean down = code != 0 && LegacyKeys.down(code);
            if (!enabled) {
                if (held && code != 0 && !down) KeyBinding.setKeyPressed(code, false);
                held = false;
                was = down;
                return;
            }
            // a press while typing (Shift for a capital letter, Ctrl+V) does not flip it
            if (down && !was && mc().currentScreen == null) held = !held;
            was = down;
            if (code != 0 && k.isPressed() != (held || down)) KeyBinding.setKeyPressed(code, held || down);
        }
    }

    private static final Toggle SPRINT = new Toggle();
    private static final Toggle SNEAK = new Toggle();
    private static volatile double damageTilt = 1;
    private static volatile double fovEffects = 1;

    private static void toggles() {
        GameOptions o = mc().options;
        if (o == null || mc().player == null) return;
        SPRINT.tick(o.sprintKey);
        SNEAK.tick(o.sneakKey);
    }

    /** The frame limit this frame: lower in the background („Mniej FPS w tle”) or while away („Tryb AFK”). */
    public static int framerateLimit(int vanilla) {
        if (!ready) return vanilla;
        try {
            return Hammer.framerateLimit(vanilla, org.lwjgl.opengl.Display.isActive());
        } catch (RuntimeException e) {
            return vanilla;
        }
    }

    /** The „Głośność dźwięków” factor of one played sound, 1 = unchanged. */
    public static float soundVolume(net.minecraft.client.sound.SoundInstance sound, net.minecraft.client.sound.SoundCategory category) {
        if (!ready || sound == null || sound.getIdentifier() == null) return 1f;
        try {
            return Hammer.soundVolume(sound.getIdentifier().getPath(), category == null ? "" : category.getName());
        } catch (RuntimeException e) {
            return 1f;
        }
    }

    /** True: the camera does not shake when the player is hurt (HurtCamMixin). */
    public static boolean noHurtCam() {
        return damageTilt <= 0;
    }

    /** How much of the speed / sprint / bow FOV change is kept, 0–1 (FovEffectsMixin). */
    public static float fovEffectsScale() {
        return (float) fovEffects;
    }

    @Override
    public boolean toggleSprint() {
        return SPRINT.enabled;
    }

    @Override
    public void setToggleSprint(boolean on) {
        SPRINT.enabled = on;
    }

    @Override
    public boolean toggleSneak() {
        return SNEAK.enabled;
    }

    @Override
    public void setToggleSneak(boolean on) {
        SNEAK.enabled = on;
    }

    @Override
    public double damageTilt() {
        return damageTilt;
    }

    @Override
    public void setDamageTilt(double value) {
        damageTilt = Math.max(0, Math.min(1, value));
    }

    @Override
    public double fovEffects() {
        return fovEffects;
    }

    @Override
    public void setFovEffects(double value) {
        fovEffects = Math.max(0, Math.min(1, value));
    }

    @Override
    public void gameOptions(Map<String, String> values) {
        if (video(values, null)) mc().options.save();
    }

    @Override
    public Map<String, String> tryOptions(Map<String, String> values) {
        Map<String, String> before = new java.util.LinkedHashMap<>();
        video(values, before);
        return before;
    }

    private static final String[] VIDEO = {"maxFps", "vsync", "renderDistance", "entityShadows", "particles", "clouds"};
    private static final String[] CLOUDS = {"off", "fast", "fancy"};

    @Override
    public Map<String, String> videoNow() {
        Map<String, String> out = new java.util.LinkedHashMap<>();
        if (mc().options == null) return out;
        for (String key : VIDEO) out.put(key, video(mc().options, key));
        return out;
    }

    private static String video(GameOptions o, String key) {
        return switch (key) {
            case "maxFps" -> String.valueOf(o.maxFramerate);
            case "vsync" -> String.valueOf(o.vsync);
            case "renderDistance" -> String.valueOf(o.viewDistance);
            case "entityShadows" -> String.valueOf(o.entityShadows);
            case "particles" -> String.valueOf(o.particle);
            case "clouds" -> CLOUDS[Math.max(0, Math.min(2, o.cloudMode))];
            default -> null;
        };
    }

    private static boolean video(Map<String, String> values, Map<String, String> before) {
        GameOptions o = mc().options;
        if (o == null || values == null) return false;
        boolean changed = false;
        for (Map.Entry<String, String> e : values.entrySet()) {
            try {
                String was = video(o, e.getKey()), value = e.getValue().trim();
                switch (e.getKey()) {
                    case "maxFps" -> {
                        int fps = Integer.parseInt(value);
                        if (fps < 10 || fps > 260) continue;
                        o.maxFramerate = fps;
                    }
                    case "vsync" -> {
                        o.vsync = Boolean.parseBoolean(value);
                        org.lwjgl.opengl.Display.setVSyncEnabled(o.vsync);
                    }
                    case "renderDistance" -> {
                        int view = Integer.parseInt(value);
                        if (view < 2 || view > 32) continue;
                        o.viewDistance = view;
                    }
                    case "particles" -> {
                        int p = Integer.parseInt(value);
                        if (p < 0 || p > 2) continue;
                        o.particle = p;
                    }
                    case "entityShadows" -> o.entityShadows = Boolean.parseBoolean(value);
                    case "clouds" -> {
                        int c = java.util.Arrays.asList(CLOUDS).indexOf(value);
                        if (c < 0) continue;
                        o.cloudMode = c;
                    }
                    default -> {
                        continue;
                    }
                }
                if (before != null && was != null) before.put(e.getKey(), was);
                changed = true;
            } catch (RuntimeException ignored) {
                // a value this game does not take is skipped
            }
        }
        return changed;
    }

    @Override
    public double gamma() {
        return mc().options.gamma;
    }

    @Override
    public void setGamma(double value) {
        mc().options.gamma = (float) value;
    }

    @Override
    public boolean smoothCamera() {
        return mc().options.smoothCameraEnabled;
    }

    @Override
    public void setSmoothCamera(boolean on) {
        mc().options.smoothCameraEnabled = on;
    }

    @Override
    public int cameraMode() {
        return mc().options.perspective;
    }

    @Override
    public void setCameraMode(int mode) {
        mc().options.perspective = Math.max(0, Math.min(2, mode));
    }

    @Override
    public boolean inGameFocus() {
        MinecraftClient mc = mc();
        return mc.currentScreen == null && mc.focused;
    }

    @Override
    public boolean entityDead(int entityId) {
        MinecraftClient mc = mc();
        if (mc.world == null) return false;
        Entity e = mc.world.getEntityById(entityId);
        if (e == null) return false;
        return e.removed || e instanceof LivingEntity l && l.getHealth() <= 0;
    }

    @Override
    public boolean windowActive() {
        return org.lwjgl.opengl.Display.isActive();
    }

    /** What the player has set for „pause when the window is left”, while a test has it off. */
    private Boolean pauses;

    @Override
    public void testing(boolean on) {
        GameOptions o = mc().options;
        if (o == null) return;
        if (on) {
            if (pauses == null) pauses = o.pauseOnLostFocus;
            o.pauseOnLostFocus = false;
            if (!windowActive() && mc().currentScreen != null) mc().setScreen(null);
        } else if (pauses != null) {
            o.pauseOnLostFocus = pauses;
            pauses = null;
        }
    }

    @Override
    public void turnPlayer(float yawDelta) {
        if (mc().player != null) mc().player.yaw += yawDelta;
    }

    // ───────────── Game ─────────────

    @Override
    public boolean inWorld() {
        return mc().world != null && mc().player != null;
    }

    @Override
    public int fps() {
        return MinecraftClient.getCurrentFps();
    }

    @Override
    public String playerName() {
        return mc().getSession().getUsername();
    }

    @Override
    public double x() {
        return mc().player == null ? 0 : mc().player.x;
    }

    @Override
    public double y() {
        return mc().player == null ? 0 : mc().player.y;
    }

    @Override
    public double z() {
        return mc().player == null ? 0 : mc().player.z;
    }

    @Override
    public float yaw() {
        return mc().player == null ? 0 : mc().player.yaw;
    }

    @Override
    public float pitch() {
        return mc().player == null ? 0 : mc().player.pitch;
    }

    private static BlockPos feet() {
        PlayerEntity p = mc().player;
        return new BlockPos(p.x, p.y, p.z);
    }

    @Override
    public String biome() {
        if (!inWorld()) return "";
        try {
            return mc().world.getBiome(feet()).name;
        } catch (RuntimeException e) {
            return "";
        }
    }

    @Override
    public int ping() {
        MinecraftClient mc = mc();
        if (mc.player == null || mc.isInSingleplayer() || mc.getNetworkHandler() == null) return -1;
        PlayerListEntry entry = mc.getNetworkHandler().getPlayerListEntry(mc.player.getUuid());
        return entry == null ? -1 : entry.getLatency();
    }

    @Override
    public String server() {
        net.minecraft.client.network.ServerInfo s = mc().getCurrentServerEntry();
        return s == null || mc().isInSingleplayer() ? "" : s.address;
    }

    @Override
    public long dayTime() {
        return mc().world == null ? 0 : mc().world.getTimeOfDay();
    }

    @Override
    public float health() {
        return mc().player == null ? 0 : mc().player.getHealth();
    }

    @Override
    public float maxHealth() {
        return mc().player == null ? 20 : mc().player.getMaxHealth();
    }

    @Override
    public int food() {
        return mc().player == null ? 0 : mc().player.getHungerManager().getFoodLevel();
    }

    @Override
    public float saturation() {
        return mc().player == null ? 0 : mc().player.getHungerManager().getSaturationLevel();
    }

    @Override
    public int hurtTime() {
        return mc().player == null ? 0 : mc().player.hurtTime;
    }

    @Override
    public boolean sprinting() {
        return mc().player != null && mc().player.isSprinting();
    }

    @Override
    public boolean flying() {
        return mc().player != null && mc().player.abilities.flying;
    }

    @Override
    public boolean sneaking() {
        return mc().player != null && mc().player.isSneaking();
    }

    @Override
    public int light() {
        if (!inWorld()) return 0;
        return mc().world.getLightAtPos(LightType.BLOCK, feet());
    }

    @Override
    public List<Effect> effects() {
        if (mc().player == null) return Collections.emptyList();
        Collection<StatusEffectInstance> all = mc().player.getStatusEffectInstances();
        List<Effect> list = new ArrayList<>(all.size());
        for (StatusEffectInstance e : all) {
            int id = e.getEffectId();
            StatusEffect type = id >= 0 && id < StatusEffect.STATUS_EFFECTS.length ? StatusEffect.STATUS_EFFECTS[id] : null;
            if (type == null) continue;
            list.add(new Effect(I18n.translate(type.getTranslationKey()), e.getAmplifier(), e.getDuration(), false, type.getColor(), !type.isNegative()));
        }
        return list;
    }

    private static Item item(ItemStack stack) {
        if (stack == null || stack.getItem() == null || stack.count <= 0) return Item.EMPTY;
        Identifier id = net.minecraft.item.Item.REGISTRY.getIdentifier(stack.getItem());
        return new Item(stack, id == null ? "" : id.toString(), stack.getCustomName(), stack.count, stack.isDamageable() ? stack.getDamage() : 0,
            stack.isDamageable() ? stack.getMaxDamage() : 0);
    }

    @Override
    public List<Item> equipment() {
        PlayerEntity p = mc().player;
        if (p == null) return Collections.nCopies(6, Item.EMPTY);
        List<Item> list = new ArrayList<>(6);
        for (int slot = 3; slot >= 0; slot--) list.add(item(p.inventory.armor[slot]));
        list.add(item(p.inventory.getMainHandStack()));
        list.add(Item.EMPTY); // no off hand before 1.9
        return list;
    }

    @Override
    public List<Item> inventory() {
        PlayerEntity p = mc().player;
        if (p == null) return Collections.nCopies(36, Item.EMPTY);
        List<Item> list = new ArrayList<>(36);
        for (int i = 0; i < 36; i++) list.add(item(p.inventory.main[i]));
        return list;
    }

    @Override
    public int armor() {
        return mc().player == null ? 0 : mc().player.getArmorProtectionValue();
    }

    @Override
    public float absorption() {
        return mc().player == null ? 0 : mc().player.getAbsorption();
    }

    @Override
    public Target target() {
        MinecraftClient mc = mc();
        Entity e = mc.targetedEntity;
        if (!(e instanceof LivingEntity l) || mc.player == null || l.isInvisibleTo(mc.player)) return null;
        return new Target(l.getTranslationKey(), l.getHealth(), l.getMaxHealth(), reach(mc.player, l), l instanceof PlayerEntity);
    }

    @Override
    public Seen seen() {
        MinecraftClient mc = mc();
        if (!(mc.targetedEntity instanceof LivingEntity l) || mc.player == null || l.isInvisibleTo(mc.player)) return null;
        String skin = null;
        boolean hat = false;
        if (l instanceof net.minecraft.client.network.AbstractClientPlayerEntity other) {
            skin = String.valueOf(other.getSkinId());
            hat = other.isPartVisible(net.minecraft.client.render.entity.PlayerModelPart.HAT);
        }
        List<Item> worn = new ArrayList<>(6);
        for (int slot = 4; slot >= 1; slot--) worn.add(item(l.getMainSlot(slot)));
        worn.add(item(l.getStackInHand()));
        worn.add(Item.EMPTY); // no off hand before 1.9
        return new Seen(skin, hat, worn);
    }

    @Override
    public String block() {
        MinecraftClient mc = mc();
        BlockHitResult hit = mc.result;
        if (mc.world == null || hit == null || hit.type != BlockHitResult.Type.BLOCK || hit.getBlockPos() == null) return "";
        try {
            return mc.world.getBlockState(hit.getBlockPos()).getBlock().getTranslatedName();
        } catch (RuntimeException e) {
            return "";
        }
    }

    private static Entity camera() {
        Entity e = mc().getCameraEntity();
        return e != null ? e : mc().player;
    }

    /** In F5 the camera stands away from the player (as the game placed it for this picture): the waypoint markers are seen from there. */
    private static net.minecraft.util.math.Vec3d away(Entity e) {
        return e == null || mc().options.perspective == 0 ? null : net.minecraft.client.render.Camera.getEntityPos(e, 1);
    }

    @Override
    public double cameraX() {
        Entity e = camera();
        net.minecraft.util.math.Vec3d away = away(e);
        return away != null ? away.x : e == null ? 0 : e.x;
    }

    @Override
    public double cameraY() {
        Entity e = camera();
        net.minecraft.util.math.Vec3d away = away(e);
        return away != null ? away.y : e == null ? 0 : e.y + e.getEyeHeight();
    }

    @Override
    public double cameraZ() {
        Entity e = camera();
        net.minecraft.util.math.Vec3d away = away(e);
        return away != null ? away.z : e == null ? 0 : e.z;
    }

    @Override
    public float cameraYaw() {
        Entity e = camera();
        if (e == null) return 0;
        return mc().options.perspective == 2 ? e.yaw + 180 : e.yaw;
    }

    @Override
    public float cameraPitch() {
        Entity e = camera();
        if (e == null) return 0;
        return mc().options.perspective == 2 ? -e.pitch : e.pitch;
    }

    @Override
    public String dimension() {
        if (mc().world == null) return "";
        int type = mc().world.dimension.getType();
        return type == -1 ? "minecraft:the_nether" : type == 1 ? "minecraft:the_end" : "minecraft:overworld";
    }

    private static Object worldKeyOf;
    private static String worldKey = "";

    @Override
    public String worldKey() {
        MinecraftClient mc = mc();
        if (mc.world == null) return "";
        Object now = mc.getServer() != null ? mc.getServer() : mc.getCurrentServerEntry();
        if (now == null) return "";
        if (now == worldKeyOf) return worldKey;
        String key = "";
        try {
            if (mc.getServer() != null) key = "sp:" + mc.getServer().getLevelName();
            else {
                String ip = mc.getCurrentServerEntry().address;
                key = ip == null ? "" : ip.trim().toLowerCase(java.util.Locale.ROOT);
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
        return mc().isInSingleplayer();
    }

    @Override
    public boolean sharedWorld() {
        return mc().getServer() != null && mc().getServer().isPublished();
    }

    @Override
    public String playerUuid() {
        try {
            String id = mc().getSession().getUuid();
            return id == null ? "" : id.replace("-", "").toLowerCase(java.util.Locale.ROOT);
        } catch (RuntimeException e) {
            return "";
        }
    }

    @Override
    public int xpLevel() {
        return mc().player == null ? 0 : mc().player.experienceLevel;
    }

    @Override
    public float xpProgress() {
        return mc().player == null ? 0 : mc().player.experienceProgress;
    }

    @Override
    public int air() {
        return mc().player == null ? 300 : mc().player.getAir();
    }

    @Override
    public int maxAir() {
        return 300;
    }

    @Override
    public int weather() {
        if (mc().world == null) return 0;
        return mc().world.isThundering() ? 2 : mc().world.isRaining() ? 1 : 0;
    }

    @Override
    public List<String> onlinePlayers() {
        MinecraftClient mc = mc();
        if (mc.getNetworkHandler() == null || mc.isInSingleplayer() && !sharedWorld()) return Collections.emptyList();
        List<String> list = new ArrayList<>();
        for (PlayerListEntry e : mc.getNetworkHandler().getPlayerList()) {
            if (e.getProfile() != null && e.getProfile().getId() != null) list.add(account(e.getProfile().getId(), e.getProfile().getName()));
        }
        return list;
    }

    @Override
    public List<String> onlinePlayerNames() {
        MinecraftClient mc = mc();
        if (mc.getNetworkHandler() == null) return Collections.emptyList();
        List<String> list = new ArrayList<>();
        for (PlayerListEntry e : mc.getNetworkHandler().getPlayerList()) if (e.getProfile() != null) list.add(e.getProfile().getName());
        return list;
    }

    @Override
    public List<String> nearbyPlayers(double radius) {
        List<String> list = new ArrayList<>();
        for (Nearby n : playersAround(radius)) list.add(n.uuid());
        return list;
    }

    @Override
    public List<Nearby> playersAround(double radius) {
        MinecraftClient mc = mc();
        if (mc.world == null || mc.player == null) return Collections.emptyList();
        List<Object[]> found = new ArrayList<>();
        for (Object o : mc.world.playerEntities) {
            if (!(o instanceof PlayerEntity p) || p == mc.player) continue;
            double d = mc.player.distanceTo(p);
            if (d > radius) continue;
            found.add(new Object[]{d, new Nearby(account(p.getUuid(), p.getGameProfile().getName()), p.getGameProfile().getName(), p.x, p.y, p.z)});
        }
        found.sort((a, b) -> Double.compare((Double) a[0], (Double) b[0]));
        List<Nearby> list = new ArrayList<>(found.size());
        for (Object[] f : found) list.add((Nearby) f[1]);
        return list;
    }

    @Override
    public float attackCharge() {
        return 1; // no attack cooldown before 1.9
    }
}
