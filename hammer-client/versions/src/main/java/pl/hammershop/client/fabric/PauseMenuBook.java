package pl.hammershop.client.fabric;

import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.components.AbstractButton;
import net.minecraft.client.gui.screens.PauseScreen;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.resources.language.I18n;
import pl.hammershop.client.api.Platform;
import pl.hammershop.client.ui.UiScreen;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/**
 * The game's own pause menu behind „Menu gry” ({@code screens/GameMenuScreen}): the very screen the game wanted to show is
 * built but never shown. Its buttons – the game's, the server's, other mods' – are read from it and pressed on it, so
 * each does exactly what it always did; a screen opened from it comes back to it, and with that to ours.
 */
final class PauseMenuBook implements Platform.PauseBook {
    static final PauseMenuBook INSTANCE = new PauseMenuBook();

    /** What the game's own buttons are called in its language files (several versions of them). */
    private static final Map<String, Kind> KEYS = Map.ofEntries(
            Map.entry("menu.returnToGame", Kind.RESUME), Map.entry("gui.advancements", Kind.ADVANCEMENTS), Map.entry("gui.stats", Kind.STATS), Map.entry("menu.options", Kind.OPTIONS),
            Map.entry("options.worldOptions.button", Kind.WORLD), Map.entry("menu.shareToLan", Kind.LAN), Map.entry("menu.playerReporting", Kind.PLAYERS), Map.entry("menu.other_players", Kind.PLAYERS),
            Map.entry("menu.sendFeedback", Kind.FEEDBACK), Map.entry("menu.feedback", Kind.FEEDBACK), Map.entry("menu.reportBugs", Kind.BUGS), Map.entry("menu.returnToMenu", Kind.QUIT),
            Map.entry("menu.disconnect", Kind.QUIT), Map.entry("gui.friends.open", Kind.FRIENDS));

    private PauseScreen host;
    private UiScreen owner;
    private boolean built;
    private final List<AbstractButton> buttons = new ArrayList<>();

    private PauseMenuBook() {
    }

    /** The game wanted to show this pause menu; `ui` is shown in its place. */
    void behind(PauseScreen screen, UiScreen ui) {
        host = screen;
        owner = ui;
        built = false;
        OwnScreens.returnTo(screen, ui);
    }

    @Override
    public void open() {
        if (host == null || built) return;
        built = true;
        Minecraft mc = Minecraft.getInstance();
        int w = mc.getWindow().getGuiScaledWidth();
        int h = mc.getWindow().getGuiScaledHeight();
        //#if MC >= 1.21.11
        host.init(w, h);
        //#else
        host.init(mc, w, h);
        //#endif
    }

    private static Kind kind(AbstractButton button, String label) {
        //#if MC >= 1.19
        if (button.getMessage().getContents() instanceof net.minecraft.network.chat.contents.TranslatableContents text) {
            Kind kind = KEYS.get(text.getKey());
            if (kind != null) return kind;
        }
        //#endif
        // (older games, and a button that wraps the text once more: by its words)
        for (Map.Entry<String, Kind> e : KEYS.entrySet()) if (I18n.get(e.getKey()).equals(label)) return e.getValue();
        return Kind.OTHER;
    }

    @Override
    public List<Entry> entries() {
        List<Entry> out = new ArrayList<>();
        buttons.clear();
        if (host == null) return out;
        for (Object child : host.children()) {
            if (!(child instanceof AbstractButton button) || !LoadingPainter.visible(button)) continue;
            String label = button.getMessage().getString().strip();
            if (label.isEmpty()) continue; // nothing to call it by: it stays on „Klasyczne menu gry”
            out.add(new Entry(kind(button, label), label, button.active, buttons.size()));
            buttons.add(button);
        }
        return out;
    }

    @Override
    public void press(Entry entry) {
        if (entry.index() < 0 || entry.index() >= buttons.size()) return;
        AbstractButton button = buttons.get(entry.index());
        // not inside the frame: the game may open a screen of its own, or leave the world
        OwnScreens.later(() -> {
            if (!(FabricPlatform.screen() instanceof BridgeScreen b) || b.ui != owner || !button.active) return;
            //#if MC >= 1.21.9
            button.onPress(new net.minecraft.client.input.MouseButtonInfo(0, 0));
            //#else
            button.onPress();
            //#endif
        });
    }

    @Override
    public String worldName() {
        return LoadingPainter.worldName(Minecraft.getInstance());
    }

    @Override
    public void classic() {
        OwnScreens.later(() -> {
            Screen plain = OwnScreens.classic(new PauseScreen(true));
            FabricPlatform.setScreen(plain);
        });
    }
}
