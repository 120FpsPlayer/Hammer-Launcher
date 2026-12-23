package pl.hammershop.client.fabric;

import java.util.ArrayList;
import java.util.List;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.components.Button;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.gui.screens.worldselection.SelectWorldScreen;
import net.minecraft.client.gui.screens.worldselection.WorldSelectionList;
import net.minecraft.client.resources.language.I18n;
import net.minecraft.world.level.storage.LevelSummary;
import pl.hammershop.client.api.Platform;
import pl.hammershop.client.api.Platform.WorldEntry;
import pl.hammershop.client.core.Log;
import pl.hammershop.client.fabric.mixin.SelectWorldAccessor;
import pl.hammershop.client.fabric.mixin.WorldEntryAccessor;
import pl.hammershop.client.ui.UiScreen;

/**
 * The game's world list for the Hammer worlds screen. Nothing of it is ours: a world screen of the game that is
 * never shown reads the saves folder into its own list, and every action is the method of that list's own entry –
 * the very code the game's buttons run, with its backup offers, warnings and questions. Whenever the game comes
 * back to that hidden screen (after „Edytuj”, a cancelled question, a deleted world) our screen is shown instead
 * ({@link OwnScreens#returnTo}).
 */
final class WorldBook implements Platform.Worlds {
    static final WorldBook INSTANCE = new WorldBook();

    /** The game's world screen behind ours, and the screen of ours it belongs to. */
    private SelectWorldScreen host;
    private UiScreen owner;
    private boolean loading;
    /** The game's rows as our screen last saw them, and what it shows for each. */
    private final List<WorldSelectionList.WorldListEntry> rows = new ArrayList<>();
    private List<WorldEntry> entries = List.of();
    /** The result of the game's reading that the list has been given already. */
    private Object applied;

    private WorldBook() {
    }

    private static Minecraft mc() {
        return Minecraft.getInstance();
    }

    private static UiScreen current() {
        return FabricPlatform.screen() instanceof BridgeScreen b ? b.ui : null;
    }

    // ───────────── the hidden screen ─────────────

    @Override
    public void open() {
        UiScreen ui = current();
        if (ui == null) return;
        // back from one of the game's own screens: its list has asked for the folder again by itself
        if (host != null && owner == ui) return;
        drop();
        owner = ui;
        loading = true;
        // not inside the frame: the game's list may open a screen of its own (an error, „create world”)
        OwnScreens.later(this::build);
    }

    @Override
    public void close() {
        UiScreen ui = owner;
        // closed for good (the menu again, a world being entered): the game's screen and its pictures are let go
        OwnScreens.later(() -> {
            Screen now = FabricPlatform.screen();
            if (owner == ui && (now == null || (now instanceof BridgeScreen b && b.ui != ui))) {
                drop();
                owner = null;
            }
        });
    }

    private void drop() {
        if (host != null) {
            try {
                host.removed(); // its entries give their pictures back
            } catch (Throwable ignored) {
                // nothing to give back then
            }
        }
        host = null;
        rows.clear();
        entries = List.of();
        applied = null;
        loading = false;
    }

    private void build() {
        UiScreen ui = owner;
        if (ui == null || current() != ui) {
            loading = false;
            return;
        }
        try {
            // No world at all: the game's list would open „create world” at once. Ours shows a friendly start first.
            //#if MC >= 1.19
            if (mc().getLevelSource().findLevelCandidates().isEmpty()) {
                loading = false;
                return;
            }
            //#else
            java.io.File[] folders = mc().getLevelSource().getBaseDir().toFile().listFiles(java.io.File::isDirectory);
            if (folders == null || folders.length == 0) {
                loading = false;
                return;
            }
            //#endif
        } catch (Exception e) {
            // the folder cannot be read: the game's own list says so in its own words
        }
        host = make(ui);
        //#if MC < 1.19
        loading = false;
        //#endif
    }

    /** A world screen of the game, built (its list and buttons exist) but never shown. */
    private static SelectWorldScreen make(UiScreen ui) {
        Minecraft mc = mc();
        SelectWorldScreen made = new SelectWorldScreen(OwnScreens.parentFor(ui));
        OwnScreens.returnTo(made, ui);
        int w = mc.getWindow().getGuiScaledWidth();
        int h = mc.getWindow().getGuiScaledHeight();
        //#if MC >= 1.21.11
        made.init(w, h);
        //#else
        made.init(mc, w, h);
        //#endif
        return made;
    }

    // ───────────── reading ─────────────

    @Override
    public void tick() {
        if (host == null) return;
        WorldSelectionList list = ((SelectWorldAccessor) host).getHammerList();
        if (list == null) return;
        //#if MC >= 1.19
        // what the game's list does while it is drawn: take the worlds once the background reading is done
        List<LevelSummary> now;
        try {
            now = ((pl.hammershop.client.fabric.mixin.WorldListAccessor) list).getHammerPending().getNow(null);
        } catch (java.util.concurrent.CancellationException | java.util.concurrent.CompletionException e) {
            now = List.of();
        }
        loading = now == null;
        if (now == null) return;
        if (now != applied) {
            applied = now;
            // an empty folder is left alone: the game's list would open „create world” by itself
            if (!now.isEmpty()) ((pl.hammershop.client.fabric.mixin.WorldListAccessor) list).hammerHandleNewLevels(now);
        }
        if (now.isEmpty()) {
            rows.clear();
            entries = List.of();
            return;
        }
        //#endif
        sync(list);
    }

    /** Our rows follow the game's list: rebuilt only when the list holds other entries than before. */
    private void sync(WorldSelectionList list) {
        List<?> children = list.children();
        int n = 0;
        boolean same = true;
        for (Object child : children) {
            if (!(child instanceof WorldSelectionList.WorldListEntry row)) continue;
            if (n >= rows.size() || rows.get(n) != row) same = false;
            n++;
        }
        if (same && n == rows.size()) return;
        rows.clear();
        List<WorldEntry> out = new ArrayList<>();
        for (Object child : children) {
            if (!(child instanceof WorldSelectionList.WorldListEntry row)) continue;
            rows.add(row);
            out.add(entry(((WorldEntryAccessor) (Object) row).getHammerSummary(), out.size()));
        }
        entries = out;
    }

    private static WorldEntry entry(LevelSummary s, int index) {
        String name = s.getLevelName();
        if (name == null || name.isBlank()) name = I18n.get("selectWorld.world") + " " + (index + 1); // as the game names it
        //#if MC >= 1.20.5
        boolean cheats = s.hasCommands();
        //#else
        boolean cheats = s.hasCheats();
        //#endif
        // what the game's own four buttons would allow for this world
        //#if MC >= 1.20.3
        boolean play = s.primaryActionActive(), edit = s.canEdit(), delete = s.canDelete(), recreate = s.canRecreate();
        //#elif MC >= 1.17
        boolean play = !s.isDisabled(), edit = play, delete = play, recreate = play;
        //#else
        boolean play = !s.isLocked(), edit = play, delete = play, recreate = play;
        //#endif
        String mode = I18n.get("gameMode." + s.getGameMode().getName());
        return new WorldEntry(s.getLevelId(), name, s.getLastPlayed(), mode, s.isHardcore(), cheats, s.getWorldVersionName().getString(),
                ServerBook.spans(s.getInfo()), play, edit, delete, recreate, icon(s));
    }

    /** The world's own picture (icon.png in its folder, as the game shows it) as a texture, or null. */
    private static String icon(LevelSummary s) {
        try {
            //#if MC >= 1.19
            java.nio.file.Path file = s.getIcon();
            //#else
            java.nio.file.Path file = s.getIcon() == null ? null : s.getIcon().toPath();
            //#endif
            if (file == null || !java.nio.file.Files.isRegularFile(file, java.nio.file.LinkOption.NOFOLLOW_LINKS) || java.nio.file.Files.size(file) > 1_000_000) return null;
            return Icons.texture("worlds", java.nio.file.Files.readAllBytes(file));
        } catch (Exception e) {
            return null;
        }
    }

    @Override
    public boolean loading() {
        return loading;
    }

    @Override
    public List<WorldEntry> list() {
        return entries;
    }

    @Override
    public void reload() {
        UiScreen ui = owner;
        if (ui == null) return;
        drop();
        loading = true;
        OwnScreens.later(this::build);
    }

    // ───────────── the game's own actions ─────────────

    private interface Action {
        void run(WorldSelectionList.WorldListEntry row);
    }

    /** One of the entry's own methods, outside the frame – only when the game's own button for it would be active. */
    private void act(int index, boolean allowed, Action action) {
        if (!allowed || index < 0 || index >= rows.size()) return;
        WorldSelectionList.WorldListEntry row = rows.get(index);
        OwnScreens.later(() -> action.run(row));
    }

    private WorldEntry at(int index) {
        return index >= 0 && index < entries.size() ? entries.get(index) : null;
    }

    @Override
    public void play(int index) {
        WorldEntry e = at(index);
        act(index, e != null && e.canPlay(), WorldSelectionList.WorldListEntry::joinWorld);
    }

    @Override
    public void edit(int index) {
        WorldEntry e = at(index);
        act(index, e != null && e.canEdit(), WorldSelectionList.WorldListEntry::editWorld);
    }

    @Override
    public void delete(int index) {
        WorldEntry e = at(index);
        act(index, e != null && e.canDelete(), WorldSelectionList.WorldListEntry::deleteWorld);
    }

    @Override
    public void recreate(int index) {
        WorldEntry e = at(index);
        act(index, e != null && e.canRecreate(), WorldSelectionList.WorldListEntry::recreateWorld);
    }

    @Override
    public void create() {
        UiScreen ui = owner;
        if (ui == null) return;
        OwnScreens.later(() -> {
            Screen before = FabricPlatform.screen();
            if (host == null) {
                // no world yet: the game's list, built now, opens „create world” by itself
                host = make(ui);
                if (FabricPlatform.screen() != before) return;
            }
            Button button = button(host, "selectWorld.create");
            if (button == null) {
                Log.warn("Ekran światów Hammer: brak przycisku „Stwórz nowy świat” – otwieram listę gry", null);
                FabricPlatform.setScreen(OwnScreens.classic(new SelectWorldScreen(OwnScreens.parentFor(ui))));
                return;
            }
            //#if MC >= 1.21.9
            button.onPress(new net.minecraft.client.input.MouseButtonInfo(0, 0));
            //#else
            button.onPress();
            //#endif
        });
    }

    /** The button of the game's world screen with this text key, or null. */
    private static Button button(Screen screen, String key) {
        for (Object child : screen.children()) {
            if (!(child instanceof Button button)) continue;
            //#if MC >= 1.19
            if (button.getMessage().getContents() instanceof net.minecraft.network.chat.contents.TranslatableContents text && key.equals(text.getKey())) return button;
            //#else
            if (button.getMessage() instanceof net.minecraft.network.chat.TranslatableComponent text && key.equals(text.getKey())) return button;
            //#endif
        }
        return null;
    }
}
