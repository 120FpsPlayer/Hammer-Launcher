package pl.hammershop.client.fabric;

//#if MC >= 1.20.2
import com.mojang.realmsclient.RealmsAvailability;
import com.mojang.realmsclient.RealmsMainScreen;
import com.mojang.realmsclient.dto.RealmsServer;
//#if MC >= 1.21
import com.mojang.realmsclient.dto.RealmsServerPlayerLists;
//#endif
import com.mojang.realmsclient.gui.RealmsDataFetcher;
import com.mojang.realmsclient.gui.RealmsServerList;
import com.mojang.realmsclient.gui.screens.RealmsPendingInvitesScreen;
import com.mojang.realmsclient.gui.task.DataFetcher;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.network.chat.Component;
import pl.hammershop.client.api.Platform;
import pl.hammershop.client.api.Platform.RealmEntry;

import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CompletableFuture;

/**
 * The game's own Realms list for {@link pl.hammershop.client.screens.RealmsScreen} (1.20.2 and newer: from there on the game
 * keeps the list, the check and the way into a Realm apart from its screen).
 *
 * Nothing here talks to Mojang by itself. Whether Realms can be used is the game's own check
 * ({@link RealmsAvailability#get()}, the very answer its Realms screen waits for – when it says no, our screen says so and
 * the game's own error screen is a click away). The list, the players online and the number of invitations come from the
 * game's own data fetcher ({@link Minecraft#realmsDataFetcher()}): we listen to the tasks the game's Realms screen listens
 * to, at the pace the game set for them, and only while our screen is open. „Dołącz” is {@link RealmsMainScreen#play} – the
 * game's own path with its version checks and questions. Invitations open the game's own screen; buying, renewing and a
 * Realm's settings stay on the game's Realms screen.
 */
final class RealmsBook implements Platform.RealmBook {
    static final RealmsBook INSTANCE = new RealmsBook();

    private boolean open;
    private CompletableFuture<RealmsAvailability.Result> availability;
    private DataFetcher.Subscription subscription;
    /** The game's own list object: it keeps the game's order (own Realms first) as its screen shows it. */
    private RealmsServerList servers;
    private boolean answered;
    /** The game's answer when it said no. */
    private RealmsAvailability.Result refused;
    private int invites;
    //#if MC >= 1.21
    private RealmsServerPlayerLists online;
    //#endif
    private final List<RealmsServer> rows = new ArrayList<>();
    private List<RealmEntry> shown = List.of();

    private RealmsBook() {
    }

    @Override
    public void open() {
        open = true;
        answered = false;
        refused = null;
        subscription = null;
        invites = 0;
        //#if MC >= 1.21
        online = null;
        //#endif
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
        if (!open || refused != null) return;
        if (subscription == null) {
            RealmsAvailability.Result result = availability == null ? null : availability.getNow(null);
            if (result == null) return;
            if (result.type() != RealmsAvailability.Type.SUCCESS) {
                refused = result;
                return;
            }
            RealmsDataFetcher data = Minecraft.getInstance().realmsDataFetcher();
            DataFetcher.Subscription made = data.dataFetcher.createSubscription();
            made.subscribe(data.serverListUpdateTask, update -> {
                //#if MC >= 1.20.3
                servers.updateServersList(update.serverList());
                //#else
                servers.updateServersList(update);
                //#endif
                answered = true;
                rebuild();
            });
            made.subscribe(data.pendingInvitesTask, count -> invites = count == null ? 0 : count);
            //#if MC >= 1.21
            made.subscribe(data.onlinePlayersTask, lists -> {
                online = lists;
                rebuild();
            });
            //#endif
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
            boolean minigame = s.worldType == RealmsServer.WorldType.MINIGAME && s.getMinigameName() != null;
            //#if MC >= 1.21.2
            String mode = minigame ? s.getMinigameName() : s.gameMode < 0 ? "" : RealmsMainScreen.getGameModeComponent(s.gameMode, s.isHardcore).getString();
            boolean hardcore = s.isHardcore;
            //#else
            String mode = minigame ? s.getMinigameName() : "";
            boolean hardcore = false;
            //#endif
            //#if MC >= 1.21
            int players = online == null ? -1 : online.getProfileResultsFor(s.id).size();
            //#else
            int players = -1;
            //#endif
            //#if MC >= 1.20.3
            String version = text(s.activeVersion);
            boolean fits = s.isCompatible();
            //#else
            String version = "";
            boolean fits = true;
            //#endif
            //#if MC >= 1.21.6
            boolean play = s.shouldPlayButtonBeActive();
            //#else
            boolean play = !s.expired && s.state == RealmsServer.State.OPEN;
            //#endif
            out.add(new RealmEntry(s.id, text(s.getName()), text(s.getDescription()), text(s.owner), s.ownerUUID != null && mc.isLocalPlayer(s.ownerUUID), state, s.expired, s.daysLeft,
                    mode, hardcore, version, fits, players, play));
        }
        shown = out;
    }

    private static String text(String s) {
        return s == null ? "" : s;
    }

    @Override
    public int status() {
        return refused != null ? 2 : answered ? 1 : 0;
    }

    @Override
    public String trouble() {
        if (refused == null) return null;
        RealmsAvailability.Type type = refused.type();
        return type == RealmsAvailability.Type.INCOMPATIBLE_CLIENT ? "client" : type == RealmsAvailability.Type.NEEDS_PARENTAL_CONSENT ? "consent"
                : type == RealmsAvailability.Type.AUTHENTICATION_ERROR ? "account" : "error";
    }

    @Override
    public void showTrouble() {
        RealmsAvailability.Result result = refused;
        if (result == null) return;
        Screen here = here();
        OwnScreens.later(() -> {
            Screen error = result.createErrorScreen(here);
            if (error != null) FabricPlatform.setScreen(error);
        });
    }

    @Override
    public int invites() {
        return invites;
    }

    @Override
    public void showInvites() {
        Screen here = here();
        OwnScreens.later(() -> FabricPlatform.setScreen(new RealmsPendingInvitesScreen(here, Component.translatable("mco.invites.title"))));
    }

    /** Our screen as the game's „back” finds it. */
    private static Screen here() {
        Screen now = FabricPlatform.screen();
        return now instanceof BridgeScreen bridge ? new BridgeScreen(bridge.ui) : now;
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
