package pl.hammershop.client.legacy;

import net.minecraft.client.MinecraftClient;
import net.minecraft.client.gui.screen.GameMenuScreen;
import net.minecraft.client.gui.screen.Screen;
import net.minecraft.client.gui.widget.ButtonWidget;
import pl.hammershop.client.Hammer;
import pl.hammershop.client.api.Platform;
import pl.hammershop.client.legacy.mixin.ScreenButtons;
import pl.hammershop.client.ui.UiScreen;

import java.util.ArrayList;
import java.util.List;

/**
 * The old game's pause menu behind „Menu gry”: built but never shown, its buttons read and pressed on it (the same idea as
 * PauseMenuBook of the newer versions).
 */
final class LegacyPause implements Platform.PauseBook {
    static final LegacyPause INSTANCE = new LegacyPause();

    private GameMenuScreen host;
    private UiScreen owner;
    private boolean built;
    /** The game's own menu asked for on purpose („Klasyczne menu gry”): not swapped. */
    private GameMenuScreen plain;

    private LegacyPause() {
    }

    /** Our screen in place of the game's pause menu – also when the game comes back to the hidden one. Null = the game's stays. */
    static Screen swap(Screen screen) {
        LegacyPause p = INSTANCE;
        if (screen == null || screen.getClass() != GameMenuScreen.class || screen == p.plain) return null;
        if (screen == p.host) return new LegacyScreen(p.owner);
        if (!Hammer.pauseScreen()) return null;
        p.host = (GameMenuScreen) screen;
        p.owner = new pl.hammershop.client.screens.GameMenuScreen();
        p.built = false;
        return new LegacyScreen(p.owner);
    }

    @Override
    public void open() {
        Screen now = MinecraftClient.getInstance().currentScreen;
        if (host == null || built || now == null) return;
        built = true;
        host.init(MinecraftClient.getInstance(), now.width, now.height);
    }

    private static Kind kind(int id) {
        return switch (id) {
            case 0 -> Kind.OPTIONS;
            case 1 -> Kind.QUIT;
            case 4 -> Kind.RESUME;
            case 5 -> Kind.ADVANCEMENTS;
            case 6 -> Kind.STATS;
            case 7 -> Kind.LAN;
            default -> Kind.OTHER;
        };
    }

    @Override
    public List<Entry> entries() {
        List<Entry> out = new ArrayList<>();
        if (host == null || !built) return out;
        List<ButtonWidget> buttons = ((ScreenButtons) host).getHammerButtons();
        for (int i = 0; i < buttons.size(); i++) {
            ButtonWidget b = buttons.get(i);
            if (b.visible && b.message != null && !b.message.isBlank()) out.add(new Entry(kind(b.id), b.message, b.active, i));
        }
        return out;
    }

    @Override
    public void press(Entry entry) {
        LegacyPlatform.later(() -> {
            if (host == null || LegacyPlatform.INSTANCE.shown() != owner) return;
            List<ButtonWidget> buttons = ((ScreenButtons) host).getHammerButtons();
            if (entry.index() < buttons.size() && buttons.get(entry.index()).active) ((ScreenButtons) host).hammerPress(buttons.get(entry.index()));
        });
    }

    @Override
    public String worldName() {
        net.minecraft.server.MinecraftServer server = MinecraftClient.getInstance().getServer();
        String name = server == null ? null : server.getServerName();
        return name == null ? "" : name.replaceAll("§.", "").strip();
    }

    @Override
    public void classic() {
        LegacyPlatform.later(() -> {
            plain = new GameMenuScreen();
            MinecraftClient.getInstance().setScreen(plain);
        });
    }
}
