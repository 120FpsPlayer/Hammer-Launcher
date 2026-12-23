package pl.hammershop.client.fabric;

//#if MC >= 26.4
import com.mojang.realmsclient.RealmsAvailability;
import com.mojang.realmsclient.RealmsMainScreen;
import com.mojang.realmsclient.dto.RealmsServer;
import com.mojang.realmsclient.dto.RealmsServerPlayerLists;
import com.mojang.realmsclient.gui.RealmsDataFetcher;
import com.mojang.realmsclient.gui.RealmsServerList;
import com.mojang.realmsclient.gui.task.DataFetcher;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.screens.Screen;
import pl.hammershop.client.api.Platform;
import pl.hammershop.client.api.Platform.RealmEntry;

import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CompletableFuture;

/**
 * The game's own Realms list for {@link pl.hammershop.client.screens.RealmsScreen}.
 *
 * Nothing here talks to Mojang by itself. Whether Realms can be used is the game's own check
 * ({@link RealmsAvailability#get()}, the very answer its Realms screen waits for – when it says no, the game's own
 * error screen is shown). The list and the players online come from the game's own data fetcher
 * ({@link Minecraft#realmsDataFetcher()}): we listen to the two tasks the game's Realms screen listens to, at the
 * pace the game set for them, and only while our screen is open. „Dołącz” is {@link RealmsMainScreen#play} – the
 * game's own path with its version checks and questions. Buying, renewing, invitations and a Realm's settings stay on
 * the game's screen.
 */
final class RealmsBook implements Platform.RealmBook {
    static final RealmsBook INSTANCE = new RealmsBook();

    private boolean open;
    private CompletableFuture<RealmsAvailability.Result> availability;
    private DataFetcher.Subscription subscription;
    /** The game's own list object: it keeps the game's order (own Realms first) as its screen shows it. */
    private RealmsServerList servers;
    private boolean answered;
    private RealmsServerPlayerLists online;
    private final List<RealmsServer> rows = new ArrayList<>();
    private List<RealmEntry> shown = List.of();

    private RealmsBook() {
    }

    @Override
    public void open() {
        open = true;
        answered = false;
        subscription = null;
        online = null;
        rows.clear();
        shown = List.of();
        servers = new RealmsServerList(Minecraft.getInstance());
        availability = RealmsAvailability.get();
    }

    @Override
    public void close() {
        open = false;
        subscription = null;
        availability = null;
    }

    @Override
    public void tick() {
        if (!open) return;
        Minecraft mc = Minecraft.getInstance();
        if (subscription == null) {
            RealmsAvailability.Result result = availability == null ? null : availability.getNow(null);
            if (result == null) return;
            Screen current = FabricPlatform.screen();
            if (!(current instanceof BridgeScreen bridge) || !(bridge.ui instanceof pl.hammershop.client.screens.RealmsScreen)) return;
            // not for this account or this game right now: the game's own screen says why, Back leads where ours led
            Screen error = result.createErrorScreen(OwnScreens.parentFor(bridge.ui));
            if (error != null) {
                open = false;
                FabricPlatform.setScreen(error);
                return;
            }
            RealmsDataFetcher data = mc.realmsDataFetcher();
            DataFetcher.Subscription made = data.dataFetcher.createSubscription();
            made.subscribe(data.serverListUpdateTask, update -> {
                servers.updateServersList(update.serverList());
                answered = true;
                rebuild();
            });
            made.subscribe(data.onlinePlayersTask, lists -> {
                online = lists;
                rebuild();
            });
            subscription = made;
        }
        subscription.tick();
    }

    private void rebuild() {
        Minecraft mc = Minecraft.getInstance();
        rows.clear();
        List<RealmEntry> out = new ArrayList<>();
        for (RealmsServer s : servers) {
            rows.add(s);
            String state = s.state == RealmsServer.State.OPEN ? "open" : s.state == RealmsServer.State.UNINITIALIZED ? "new" : "closed";
            String mode = s.isMinigameActive() && s.getMinigameName() != null ? s.getMinigameName()
                    : s.gameMode < 0 ? "" : RealmsMainScreen.getGameModeComponent(s.gameMode, s.isHardcore).getString();
            int players = online == null ? -1 : online.getProfileResultsFor(s.id).size();
            out.add(new RealmEntry(s.id, text(s.getName()), text(s.getDescription()), text(s.owner), mc.isLocalPlayer(s.ownerUUID), state, s.expired, s.daysLeft,
                    mode, s.isHardcore, text(s.activeVersion), s.isCompatible(), players, s.shouldPlayButtonBeActive()));
        }
        shown = out;
    }

    private static String text(String s) {
        return s == null ? "" : s;
    }

    @Override
    public int status() {
        return answered ? 1 : 0;
    }

    @Override
    public List<RealmEntry> list() {
        return shown;
    }

    @Override
    public void play(int index) {
        if (index < 0 || index >= rows.size()) return;
        RealmsServer server = rows.get(index);
        OwnScreens.later(() -> RealmsMainScreen.play(server, FabricPlatform.screen()));
    }
}
//#endif
