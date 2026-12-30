package pl.hammershop.client.fabric;

//#if MC >= 1.19

import net.minecraft.client.Minecraft;
import net.minecraft.client.OptionInstance;
import net.minecraft.client.Options;
import net.minecraft.client.gui.components.Button;
import net.minecraft.client.gui.components.CycleButton;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.gui.screens.options.OptionsScreen;
import net.minecraft.network.chat.CommonComponents;
import net.minecraft.network.chat.Component;
import net.minecraft.world.entity.player.PlayerModelPart;
import pl.hammershop.client.Hammer;
import pl.hammershop.client.api.Platform;
import pl.hammershop.client.api.Platform.GameOption;
import pl.hammershop.client.api.Platform.GameScreen;
import pl.hammershop.client.core.Log;
import pl.hammershop.client.fabric.mixin.OptionAccessor;
import pl.hammershop.client.ui.UiScreen;

import java.lang.reflect.Method;
import java.lang.reflect.Modifier;
import java.lang.reflect.Proxy;
import java.util.ArrayList;
import java.util.EnumMap;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;

/**
 * The game's own options for the Hammer options screen. Nothing here knows an option by heart: the list is what the
 * game itself walks through when it writes options.txt (the same walk, with the same keys), every name and every
 * written-out value comes from the option, and a value is set the way the game's own button or slider sets it – so
 * a game version without an option simply has no row, and a changed option does what it does on the game's screen.
 * The game's sub-screens (video, language, resource packs…) are opened by pressing the button of the game's own
 * options screen, so a mod that puts its own screen behind that button (Sodium's video settings) keeps working.
 */
final class GameOpts implements Platform.OptionBook {
    static final GameOpts INSTANCE = new GameOpts();

    /**
     * Options the game keeps but does not put on a screen for everybody (a debug value, one platform only, a row the
     * game's screen switches off by its own rules): those stay on the game's own screens.
     */
    private static final Set<String> NOT_OURS = Set.of("chatPreview", "telemetryOptInExtra", "debugGuiScale", "preferredGraphicsBackend", "preferDXGIPresent",
            "macFullscreenMenuVisibility", "allowCursorChanges", "quitShortcuts", "ctrlClickEmulatesRightClick", "inGameNotification", "sharePresence");
    /** Changing one of these makes the game load its textures again when its video screen closes. */
    private static final Set<String> TEXTURES = Set.of("mipmapLevels", "maxAnisotropyBit", "textureFiltering");

    /** One row: an option of the game, a skin part, or (before 1.19.3) the volume of one kind of sound. */
    private static final class Entry {
        final String id;
        OptionInstance<Object> option;
        PlayerModelPart part;
        net.minecraft.sounds.SoundSource sound;
        /** How this option's values are walked – found once. */
        boolean shaped;
        Object values;
        Method toSlider;
        Method fromSlider;
        Method valueList;
        Object setter;
        Method setterSet;
        List<Object> choices;
        long choicesAt;

        Entry(String id) {
            this.id = id;
        }
    }

    private List<Entry> entries;
    private final Map<String, Entry> byId = new HashMap<>();
    private boolean broken;
    private List<GameOption> cached;
    private long cachedAt;
    /** The texture options as they were when the screen opened. */
    private Map<String, Object> texturesBefore;
    private final Map<GameScreen, Boolean> has = new EnumMap<>(GameScreen.class);
    private boolean hasInWorld;

    private GameOpts() {
    }

    private static Minecraft mc() {
        return Minecraft.getInstance();
    }

    /** False when this game's options cannot be read our way – then the game's own screen stays. */
    boolean usable() {
        return entries() != null;
    }

    // ───────────── the list ─────────────

    @SuppressWarnings("unchecked")
    private List<Entry> entries() {
        if (entries != null || broken) return entries;
        try {
            // The game's own walk over everything it keeps in options.txt: a private method of Options that takes
            // one of its nested "visitor" interfaces. The visitor here changes nothing – it hands every value back.
            Method walk = null;
            int most = 0;
            for (Method m : Options.class.getDeclaredMethods()) {
                if (m.getReturnType() != void.class || m.getParameterCount() != 1 || Modifier.isStatic(m.getModifiers())) continue;
                Class<?> visitor = m.getParameterTypes()[0];
                if (!visitor.isInterface() || !visitor.getName().startsWith(Options.class.getName() + "$")) continue;
                int count = visitor.getMethods().length;
                if (count > most) {
                    most = count;
                    walk = m;
                }
            }
            if (walk == null) throw new IllegalStateException("no options walk");
            Class<?> visitor = walk.getParameterTypes()[0];
            List<Entry> found = new ArrayList<>();
            Map<String, PlayerModelPart> parts = new HashMap<>();
            for (PlayerModelPart part : PlayerModelPart.values()) parts.put("modelPart_" + part.getId(), part);
            Object proxy = Proxy.newProxyInstance(visitor.getClassLoader(), new Class<?>[] {visitor}, (self, method, args) -> {
                if (method.getDeclaringClass() == Object.class) {
                    return switch (method.getName()) {
                        case "hashCode" -> System.identityHashCode(self);
                        case "equals" -> self == args[0];
                        default -> "Hammer options reader";
                    };
                }
                if (args == null || args.length < 2 || !(args[0] instanceof String key)) return null;
                if (args[1] instanceof OptionInstance<?> option) {
                    if (!NOT_OURS.contains(key)) {
                        Entry e = new Entry(key);
                        e.option = (OptionInstance<Object>) option;
                        found.add(e);
                    }
                } else if (args[1] instanceof Boolean && parts.containsKey(key)) {
                    Entry e = new Entry(key);
                    e.part = parts.get(key);
                    found.add(e);
                }
                //#if MC < 1.19.3
                else if (args[1] instanceof Float && key.startsWith("soundCategory_")) {
                    for (net.minecraft.sounds.SoundSource source : net.minecraft.sounds.SoundSource.values()) {
                        if (!key.equals("soundCategory_" + source.getName())) continue;
                        Entry e = new Entry(key);
                        e.sound = source;
                        found.add(e);
                    }
                }
                //#endif
                return method.getReturnType() == void.class ? null : args[1];
            });
            walk.setAccessible(true);
            walk.invoke(mc().options, proxy);
            if (found.isEmpty()) throw new IllegalStateException("the options walk gave nothing");
            for (Entry e : found) byId.put(e.id, e);
            entries = found;
            Log.info("Ustawienia Hammer: " + found.size() + " opcji gry");
        } catch (Throwable t) {
            broken = true;
            Log.warn("Ustawienia Hammer: nie da się odczytać opcji gry – zostaje ekran gry", t);
        }
        return entries;
    }

    /** Finds how an option's set of values is walked: by the shape of its methods, the same on every game version. */
    private static void shape(Entry e) {
        if (e.shaped) return;
        e.shaped = true;
        Object values = e.option.values();
        if (values == null) return;
        e.values = values;
        for (Method m : values.getClass().getMethods()) {
            if (Modifier.isStatic(m.getModifiers()) || m.getDeclaringClass() == Object.class) continue;
            Class<?>[] in = m.getParameterTypes();
            Class<?> out = m.getReturnType();
            if (in.length == 1 && out == double.class && !in[0].isPrimitive()) {
                if (e.toSlider == null || in[0] == Object.class) e.toSlider = m;
            } else if (in.length == 1 && in[0] == double.class && out != void.class && !out.isPrimitive()) {
                if (e.fromSlider == null || out == Object.class) e.fromSlider = m;
            } else if (in.length == 0 && CycleButton.ValueListSupplier.class.isAssignableFrom(out)) {
                e.valueList = m;
            } else if (in.length == 0 && out.isInterface() && out.getName().contains("$")) {
                // the set's own way to put a value in (the graphics option asks the GPU warning list first)
                for (Method s : out.getMethods()) {
                    Class<?>[] sin = s.getParameterTypes();
                    if (sin.length != 2 || sin[0] != OptionInstance.class || !Modifier.isAbstract(s.getModifiers())) continue;
                    try {
                        m.setAccessible(true);
                        s.setAccessible(true);
                        e.setter = m.invoke(values);
                        e.setterSet = s;
                    } catch (Throwable t) {
                        e.setter = null;
                        e.setterSet = null;
                    }
                }
            }
        }
        if (e.toSlider == null || e.fromSlider == null) {
            e.toSlider = null;
            e.fromSlider = null;
        } else {
            e.toSlider.setAccessible(true);
            e.fromSlider.setAccessible(true);
        }
        if (e.valueList != null) e.valueList.setAccessible(true);
    }

    @SuppressWarnings("unchecked")
    private static List<Object> choices(Entry e) {
        long now = System.currentTimeMillis();
        if (e.choices != null && now - e.choicesAt < 2000) return e.choices;
        List<Object> list = null;
        if (e.valueList != null) {
            try {
                CycleButton.ValueListSupplier<Object> supplier = (CycleButton.ValueListSupplier<Object>) e.valueList.invoke(e.values);
                list = new ArrayList<>(supplier.getSelectedList());
            } catch (Throwable t) {
                list = null;
            }
        }
        e.choices = list;
        e.choicesAt = now;
        return list;
    }

    private static String say(Entry e, Object value) {
        try {
            Component text = ((OptionAccessor) (Object) e.option).getHammerToString().apply(value);
            return bare(e, text == null ? "" : text.getString());
        } catch (Throwable t) {
            return String.valueOf(value);
        }
    }

    private static String caption(Entry e) {
        Component caption = ((OptionAccessor) (Object) e.option).getHammerCaption();
        return caption == null ? e.id : caption.getString();
    }

    /** What the row is called. The game calls its set of graphics settings just „Domyślne” (Preset): ours says what it is, as before 1.21.11. */
    private static String label(Entry e) {
        return e.id.equals("graphicsPreset") ? Hammer.t("gameopts.graphics") : caption(e);
    }

    /** The game writes a slider's value as „Name: value” – the row shows the name itself, so only the value stays. */
    private static String bare(Entry e, String text) {
        String caption = caption(e);
        if (text.startsWith(caption + ": ")) return text.substring(caption.length() + 2);
        return text;
    }

    @Override
    public List<GameOption> list() {
        List<Entry> all = entries();
        if (all == null) return List.of();
        long now = System.currentTimeMillis();
        if (cached != null && now - cachedAt < 250) return cached;
        Minecraft mc = mc();
        if (texturesBefore == null) {
            texturesBefore = new HashMap<>();
            for (String id : TEXTURES) if (byId.containsKey(id) && byId.get(id).option != null) texturesBefore.put(id, byId.get(id).option.get());
        }
        List<GameOption> out = new ArrayList<>(all.size());
        for (Entry e : all) {
            try {
                GameOption row = row(mc, e);
                if (row != null) out.add(row);
            } catch (Throwable t) {
                // an option that cannot be shown our way stays on the game's own screen
            }
        }
        cached = out;
        cachedAt = now;
        return out;
    }

    private static GameOption row(Minecraft mc, Entry e) throws Exception {
        if (e.part != null) {
            return new GameOption(e.id, GameOption.Kind.TOGGLE, e.part.getName().getString(), "", mc.options.isModelPartEnabled(e.part) ? 1 : 0, List.of());
        }
        //#if MC < 1.19.3
        if (e.sound != null) {
            float volume = mc.options.getSoundSourceVolume(e.sound);
            return new GameOption(e.id, GameOption.Kind.SLIDER, Component.translatable("soundCategory." + e.sound.getName()).getString(), percent(volume), volume, List.of());
        }
        //#endif
        // rows the game's own screen switches off by its own rules are not offered here either
        if (e.id.equals("narrator") && !mc.getNarrator().isActive()) return null;
        if (e.id.equals("highContrast") && !mc.getResourcePackRepository().getAvailableIds().contains("high_contrast")) return null;
        shape(e);
        Object value = e.option.get();
        String label = label(e);
        List<Object> choices = choices(e);
        if (value instanceof Boolean on && choices != null && choices.size() == 2) {
            // a plain on / off is a switch; „Przełącz / Przytrzymaj” and the like keep their words
            if (say(e, true).equals(CommonComponents.OPTION_ON.getString()) && say(e, false).equals(CommonComponents.OPTION_OFF.getString())) {
                return new GameOption(e.id, GameOption.Kind.TOGGLE, label, "", on ? 1 : 0, List.of());
            }
        }
        if (choices != null && (choices.size() <= 12 || e.toSlider == null)) {
            if (!choices.contains(value)) {
                choices = new ArrayList<>(choices);
                choices.add(value);
            }
            List<String> names = new ArrayList<>(choices.size());
            for (Object choice : choices) names.add(say(e, choice));
            int at = choices.indexOf(value);
            return new GameOption(e.id, GameOption.Kind.CHOICE, label, names.get(at), at, names);
        }
        if (e.toSlider == null) return null;
        double at = ((Number) e.toSlider.invoke(e.values, value)).doubleValue();
        return new GameOption(e.id, GameOption.Kind.SLIDER, label, say(e, value), Math.max(0, Math.min(1, at)), List.of());
    }

    //#if MC < 1.19.3
    private static String percent(double volume) {
        return volume <= 0 ? CommonComponents.OPTION_OFF.getString() : Math.round(volume * 100) + "%";
    }
    //#endif

    @Override
    public String preview(String id, double position) {
        if (entries() == null) return "";
        Entry e = byId.get(id);
        if (e == null) return "";
        //#if MC < 1.19.3
        if (e.sound != null) return percent(position);
        //#endif
        if (e.option == null) return "";
        shape(e);
        if (e.fromSlider == null) return "";
        try {
            return say(e, e.fromSlider.invoke(e.values, Math.max(0, Math.min(1, position))));
        } catch (Throwable t) {
            return "";
        }
    }

    // ───────────── changing ─────────────

    @Override
    public void set(String id, double value) {
        if (entries() == null) return;
        Entry e = byId.get(id);
        if (e == null) return;
        Screen current = FabricPlatform.screen();
        UiScreen ui = current instanceof BridgeScreen b ? b.ui : null;
        // on the game's next tick, where its own buttons work too – never in the middle of a frame
        OwnScreens.later(() -> {
            try {
                apply(e, value, ui);
            } catch (Throwable t) {
                Log.warn("Ustawienia Hammer: opcja „" + id + "” się nie ustawiła", t);
            }
            cached = null;
        });
    }

    private void apply(Entry e, double value, UiScreen ui) throws Exception {
        Minecraft mc = mc();
        if (e.part != null) {
            boolean on = value >= 0.5;
            if (mc.options.isModelPartEnabled(e.part) == on) return;
            //#if MC >= 1.21.2
            mc.options.setModelPart(e.part, on);
            //#else
            mc.options.toggleModelPart(e.part, on);
            //#endif
            return;
        }
        //#if MC < 1.19.3
        if (e.sound != null) {
            mc.options.setSoundCategoryVolume(e.sound, (float) Math.max(0, Math.min(1, value)));
            return;
        }
        //#endif
        shape(e);
        Object now = e.option.get();
        Object next;
        List<Object> choices = choices(e);
        if (now instanceof Boolean && choices != null && choices.size() == 2 && say(e, true).equals(CommonComponents.OPTION_ON.getString())
                && say(e, false).equals(CommonComponents.OPTION_OFF.getString())) {
            next = value >= 0.5;
        } else if (choices != null && (choices.size() <= 12 || e.toSlider == null)) {
            int at = (int) Math.round(value);
            if (at < 0 || at >= choices.size()) return;
            next = choices.get(at);
        } else if (e.fromSlider != null) {
            next = e.fromSlider.invoke(e.values, Math.max(0, Math.min(1, value)));
        } else return;
        if (Objects.equals(now, next)) return;
        if (e.setter != null && e.setterSet != null && choices != null) e.setterSet.invoke(e.setter, e.option, next);
        else e.option.set(next);
        //#if MC < 26.1
        // the game's video screen does this itself after a click on these versions
        if (e.id.equals("guiScale")) mc.resizeDisplay();
        //#endif
        if (mc.getGpuWarnlistManager().isShowingWarning()) {
            // the game wants to warn about this graphics card first: that talk belongs to its own video screen
            mc.getGpuWarnlistManager().dismissWarning();
            if (ui != null) open(GameScreen.VIDEO, ui);
        }
    }

    @Override
    public void save() {
        Minecraft mc = mc();
        if (texturesBefore != null) {
            boolean changed = false;
            for (Map.Entry<String, Object> before : texturesBefore.entrySet()) {
                Entry e = byId.get(before.getKey());
                if (e != null && e.option != null && !Objects.equals(before.getValue(), e.option.get())) changed = true;
            }
            texturesBefore = null;
            Entry mipmaps = byId.get("mipmapLevels");
            if (changed && mipmaps != null && mipmaps.option != null && mipmaps.option.get() instanceof Integer levels) {
                // what the game's video screen does when it closes
                mc.updateMaxMipLevel(levels);
                mc.delayTextureReload();
            }
        }
        mc.options.save();
        cached = null;
    }

    // ───────────── the game's own screens ─────────────

    /** The game's options screen. */
    static Screen gameScreen(Screen parent) {
        Minecraft mc = mc();
        //#if MC >= 26.1 && MC < 26.3
        return new OptionsScreen(parent, mc.options, mc.level != null);
        //#else
        return new OptionsScreen(parent, mc.options);
        //#endif
    }

    private static List<String> keys(GameScreen which) {
        return switch (which) {
            case VIDEO -> List.of("options.video");
            case LANGUAGE -> List.of("options.language");
            case PACKS -> List.of("options.resourcepack");
            case SKIN -> List.of("options.skinCustomisation");
            case SOUNDS -> List.of("options.sounds");
            case CONTROLS -> List.of("options.controls");
            case CHAT -> List.of("options.chat", "options.chat.title");
            case ACCESSIBILITY -> List.of("options.accessibility", "options.accessibility.title");
            case ONLINE -> List.of("options.online");
        };
    }

    /** Builds the game's (never shown) options screen, so its buttons exist. */
    private static void build(Screen host) {
        Minecraft mc = mc();
        int w = mc.getWindow().getGuiScaledWidth();
        int h = mc.getWindow().getGuiScaledHeight();
        //#if MC >= 1.21.11
        host.init(w, h);
        //#else
        host.init(mc, w, h);
        //#endif
    }

    /** The button of the game's options screen that opens this sub-screen, or null. */
    private static Button button(Screen host, GameScreen which) {
        List<String> keys = keys(which);
        for (Object child : host.children()) {
            if (!(child instanceof Button button) || !button.active) continue;
            if (button.getMessage().getContents() instanceof net.minecraft.network.chat.contents.TranslatableContents text && keys.contains(text.getKey())) return button;
        }
        return null;
    }

    @Override
    public boolean has(GameScreen which) {
        boolean inWorld = mc().level != null;
        if (inWorld != hasInWorld || has.isEmpty()) {
            hasInWorld = inWorld;
            has.clear();
            // one look at the game's options screen tells which of its sub-screens this game (and world) has
            try {
                Screen host = gameScreen(null);
                build(host);
                for (GameScreen screen : GameScreen.values()) has.put(screen, button(host, screen) != null);
            } catch (Throwable t) {
                Log.warn("Ustawienia Hammer: ekrany gry są niedostępne", t);
                for (GameScreen screen : GameScreen.values()) has.put(screen, false);
            }
        }
        return has.getOrDefault(which, false);
    }

    @Override
    public void open(GameScreen which, UiScreen back) {
        OwnScreens.later(() -> {
            // The game's own button is pressed, so whatever stands behind it on this installation opens – also a
            // mod's screen. That screen goes „back” to the hidden options screen, which turns into `back` again.
            Screen host = gameScreen(OwnScreens.parentFor(back));
            build(host);
            Button button = button(host, which);
            if (button == null) return;
            if (back != null) OwnScreens.returnTo(host, back);
            else OwnScreens.classic(host);
            //#if MC >= 1.21.9
            button.onPress(new net.minecraft.client.input.MouseButtonInfo(0, 0));
            //#else
            button.onPress();
            //#endif
        });
    }
}
//#endif
