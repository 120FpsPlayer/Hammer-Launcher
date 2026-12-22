package pl.hammershop.client.fabric;

import net.minecraft.SharedConstants;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.gui.screens.TitleScreen;
import net.minecraft.client.gui.screens.multiplayer.JoinMultiplayerScreen;
import net.minecraft.client.multiplayer.ServerData;
import net.minecraft.client.multiplayer.ServerList;
import net.minecraft.client.multiplayer.ServerStatusPinger;
import net.minecraft.client.resources.language.I18n;
import net.minecraft.client.server.LanServer;
import net.minecraft.client.server.LanServerDetection;
import net.minecraft.network.chat.Component;
import net.minecraft.network.chat.Style;
import pl.hammershop.client.api.Platform;
import pl.hammershop.client.api.Platform.ServerEntry;
import pl.hammershop.client.api.Platform.ServerState;
import pl.hammershop.client.api.Platform.Span;
import pl.hammershop.client.core.Log;
import pl.hammershop.client.ui.UiScreen;

import java.net.UnknownHostException;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.IdentityHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * The game's own server list for the Hammer server screen: servers.dat through the game's ServerList, statuses
 * through the game's ServerStatusPinger, games in the local network through the game's detector, joining through the
 * game's connect screen – step by step what the game's multiplayer screen does, so nothing is asked or sent that the
 * game itself would not ask or send, and both screens always show the same list.
 */
final class ServerBook implements Platform.Servers {
    static final ServerBook INSTANCE = new ServerBook();

    /** Status questions wait here, five at a time – as on the game's screen. */
    private static final ExecutorService POOL = Executors.newFixedThreadPool(5, task -> {
        Thread thread = new Thread(task, "Hammer server pinger");
        thread.setDaemon(true);
        return thread;
    });
    private static final Pattern PLAYERS = Pattern.compile("(\\d+)\\s*/\\s*(\\d+)");

    /** What an entry was made from: it is made anew only when one of these changed. */
    private static final class Cached {
        Object motd;
        Object status;
        Object version;
        Object players;
        Object icon;
        long ping;
        int state;
        String name;
        String ip;
        int packs;
        ServerEntry entry;
    }

    private ServerList servers;
    private ServerStatusPinger pinger = new ServerStatusPinger();
    private LanServerDetection.LanServerList lanList;
    private LanServerDetection.LanServerDetector lanDetector;
    private List<LanServer> lanServers = List.of();
    private List<ServerEntry> lanEntries = List.of();
    private final Map<ServerData, Cached> cache = new IdentityHashMap<>();
    /** Icons already handed to the game as textures: name → drawable (a broken picture is remembered as not). */
    private final Map<String, Boolean> icons = new HashMap<>();
    private long lastTick;

    private ServerBook() {
    }

    private static Minecraft mc() {
        return Minecraft.getInstance();
    }

    private ServerList servers() {
        if (servers == null) {
            servers = new ServerList(mc());
            servers.load();
        }
        return servers;
    }

    // ───────────── open, close, tick ─────────────

    @Override
    public void open() {
        servers = null;
        cache.clear();
        servers();
        pinger = new ServerStatusPinger();
        stopLan();
        try {
            lanList = new LanServerDetection.LanServerList();
            lanDetector = new LanServerDetection.LanServerDetector(lanList);
            lanDetector.start();
        } catch (Exception e) {
            Log.warn("Nie udało się zacząć szukania gier w sieci lokalnej", e);
            lanList = null;
            lanDetector = null;
        }
    }

    private void stopLan() {
        if (lanDetector != null) lanDetector.interrupt();
        lanDetector = null;
        lanList = null;
        lanServers = List.of();
        lanEntries = List.of();
    }

    @Override
    public void close() {
        stopLan();
        pinger.removeAll();
    }

    @Override
    public void tick() {
        long now = System.nanoTime();
        if (now - lastTick < 50_000_000L) return; // the game's screen moves these on once a tick
        lastTick = now;
        pinger.tick();
        if (lanList == null) return;
        //#if MC >= 1.19.3
        List<LanServer> found = lanList.takeDirtyServers();
        if (found == null) return;
        lanServers = found;
        //#else
        if (!lanList.isDirty()) return;
        lanServers = lanList.getServers();
        lanList.markClean();
        //#endif
        List<ServerEntry> entries = new ArrayList<>();
        boolean hide = mc().options.hideServerAddress;
        for (LanServer lan : lanServers) {
            String name = lan.getMotd();
            // the game's own „Ukryj adres serwera” covers the address here as on its screen
            String address = hide ? I18n.get("selectServer.hiddenAddress") : lan.getAddress();
            entries.add(new ServerEntry(name, address, List.of(new Span(name, -1, 0)), -1, -1, -1, "", ServerState.ONLINE, List.of(), null, Platform.PACKS_ASK, true));
        }
        lanEntries = entries;
    }

    // ───────────── the list ─────────────

    @Override
    public List<ServerEntry> list() {
        ServerList list = servers();
        List<ServerEntry> out = new ArrayList<>(list.size());
        for (int i = 0; i < list.size(); i++) out.add(entry(list.get(i)));
        return out;
    }

    @Override
    public List<ServerEntry> lan() {
        return lanEntries;
    }

    private static int stateOf(ServerData d) {
        //#if MC >= 1.20.5
        return switch (d.state()) {
            case INITIAL -> 0;
            case PINGING -> 1;
            case SUCCESSFUL -> 2;
            case INCOMPATIBLE -> 3;
            case UNREACHABLE -> 4;
        };
        //#else
        if (!d.pinged) return 0;
        if (d.ping == -2L) return 1;
        if (d.ping < 0L) return 4;
        return d.protocol == SharedConstants.getProtocolVersion() ? 2 : 3;
        //#endif
    }

    private static Object iconOf(ServerData d) {
        //#if MC >= 1.19.4
        return d.getIconBytes();
        //#else
        return d.getIconB64();
        //#endif
    }

    private static int packsOf(ServerData d) {
        return switch (d.getResourcePackStatus()) {
            case ENABLED -> Platform.PACKS_ON;
            case DISABLED -> Platform.PACKS_OFF;
            default -> Platform.PACKS_ASK;
        };
    }

    private ServerEntry entry(ServerData d) {
        Cached c = cache.get(d);
        int state = stateOf(d);
        Object icon = iconOf(d);
        int packs = packsOf(d);
        if (c != null && c.motd == d.motd && c.status == d.status && c.version == d.version && c.players == d.playerList && c.icon == icon && c.ping == d.ping
                && c.state == state && c.packs == packs && c.name.equals(d.name) && c.ip.equals(d.ip)) {
            return c.entry;
        }
        if (c == null) cache.put(d, c = new Cached());
        c.motd = d.motd;
        c.status = d.status;
        c.version = d.version;
        c.players = d.playerList;
        c.icon = icon;
        c.ping = d.ping;
        c.state = state;
        c.packs = packs;
        c.name = d.name == null ? "" : d.name;
        c.ip = d.ip == null ? "" : d.ip;

        int online = -1;
        int max = -1;
        if (d.status != null) {
            Matcher m = PLAYERS.matcher(d.status.getString().replaceAll("§.", ""));
            if (m.find()) {
                try {
                    online = Integer.parseInt(m.group(1));
                    max = Integer.parseInt(m.group(2));
                } catch (NumberFormatException e) {
                    online = -1;
                    max = -1;
                }
            }
        }
        List<String> players = new ArrayList<>();
        if (d.playerList != null) for (Component line : d.playerList) players.add(line.getString());
        ServerState[] states = {ServerState.WAITING, ServerState.PINGING, ServerState.ONLINE, ServerState.INCOMPATIBLE, ServerState.OFFLINE};
        String version = d.version == null ? "" : d.version.getString().replaceAll("§.", "");
        c.entry = new ServerEntry(c.name, c.ip, spans(d.motd), online, max, state == 2 || state == 3 ? d.ping : -1, version, states[state], players, texture(icon), packs, false);
        return c.entry;
    }

    /** A text of the game as runs of one look each. */
    private static List<Span> spans(Component text) {
        List<Span> out = new ArrayList<>();
        if (text == null) return out;
        //#if MC >= 26.4
        text.<Object>visitUnbounded((style, piece) -> {
        //#else
        text.<Object>visit((style, piece) -> {
        //#endif
            if (!piece.isEmpty()) {
                int flags = (style.isBold() ? Span.BOLD : 0) | (style.isItalic() ? Span.ITALIC : 0) | (style.isUnderlined() ? Span.UNDERLINE : 0)
                        | (style.isStrikethrough() ? Span.STRIKE : 0) | (style.isObfuscated() ? Span.MAGIC : 0);
                out.add(new Span(piece, style.getColor() == null ? -1 : style.getColor().getValue() & 0xFFFFFF, flags));
            }
            return Optional.empty();
        }, Style.EMPTY);
        return out;
    }

    /** The server's icon as a texture our screens can draw (64 × 64, as the game demands), or null. */
    private String texture(Object icon) {
        byte[] png;
        try {
            if (icon instanceof byte[] bytes) png = bytes;
            else if (icon instanceof String b64 && !b64.isEmpty()) png = java.util.Base64.getDecoder().decode(b64);
            else return null;
        } catch (IllegalArgumentException e) {
            return null;
        }
        // a PNG says its size in its first chunk: the game takes only 64 × 64
        if (png.length < 24 || png[1] != 'P' || png[2] != 'N' || png[3] != 'G' || size(png, 16) != 64 || size(png, 20) != 64) return null;
        String name = "servers/" + Integer.toHexString(java.util.Arrays.hashCode(png)) + Integer.toHexString(png.length);
        Boolean known = icons.get(name);
        if (known == null) {
            boolean ok = false;
            try {
                ok = FabricPlatform.image(name, new java.io.ByteArrayInputStream(png)) != null;
            } catch (Exception e) {
                Log.warn("Ikona serwera się nie wczytała", e);
            }
            icons.put(name, known = ok);
        }
        return known ? name : null;
    }

    private static int size(byte[] png, int at) {
        return (png[at] & 0xFF) << 24 | (png[at + 1] & 0xFF) << 16 | (png[at + 2] & 0xFF) << 8 | (png[at + 3] & 0xFF);
    }

    // ───────────── asking ─────────────

    @Override
    public void ping(int index) {
        ServerList list = servers();
        if (index < 0 || index >= list.size()) return;
        ServerData d = list.get(index);
        ServerStatusPinger pinger = this.pinger;
        Minecraft mc = mc();
        // the same steps as the game's own list entry takes the first time it is drawn
        //#if MC >= 1.20.5
        if (d.state() != ServerData.State.INITIAL) return;
        d.setState(ServerData.State.PINGING);
        POOL.submit(() -> {
            try {
                pinger.pingServer(d, () -> mc.execute(this::saveQuietly), () -> d.setState(d.protocol == SharedConstants.getProtocolVersion() ? ServerData.State.SUCCESSFUL : ServerData.State.INCOMPATIBLE)
                        //#if MC >= 1.21.11
                        , net.minecraft.server.network.EventLoopGroupHolder.remote(mc.options.useNativeTransport())
                        //#endif
                );
            } catch (UnknownHostException e) {
                d.setState(ServerData.State.UNREACHABLE);
                d.motd = Component.translatable("multiplayer.status.cannot_resolve");
            } catch (Exception e) {
                d.setState(ServerData.State.UNREACHABLE);
                d.motd = Component.translatable("multiplayer.status.cannot_connect");
            }
        });
        //#else
        if (d.pinged) return;
        d.pinged = true;
        d.ping = -2L;
        POOL.submit(() -> {
            try {
                pinger.pingServer(d, () -> mc.execute(this::saveQuietly));
            } catch (UnknownHostException e) {
                d.ping = -1L;
            } catch (Exception e) {
                d.ping = -1L;
            }
        });
        //#endif
    }

    /** A server told its name or icon anew: the game keeps that in servers.dat. */
    private void saveQuietly() {
        if (servers != null) servers.save();
    }

    @Override
    public void refresh() {
        pinger.removeAll();
        pinger = new ServerStatusPinger();
        servers = null;
        cache.clear();
        servers();
    }

    // ───────────── the forms ─────────────

    @Override
    public boolean validAddress(String address) {
        //#if MC >= 1.17
        return net.minecraft.client.multiplayer.resolver.ServerAddress.isValidAddress(address);
        //#else
        // the check of the game's own form on these versions
        return !address.isEmpty() && address.split(":").length > 0 && address.indexOf(' ') == -1;
        //#endif
    }

    @Override
    public String defaultName() {
        return I18n.get("selectServer.defaultName");
    }

    @Override
    public String lastDirect() {
        String last = mc().options.lastMpIp;
        return last == null ? "" : last;
    }

    private static ServerData fresh(String name, String address) {
        //#if MC >= 1.20.2
        return new ServerData(name, address, ServerData.Type.OTHER);
        //#else
        return new ServerData(name, address, false);
        //#endif
    }

    private static ServerData.ServerPackStatus packs(int packs) {
        return packs == Platform.PACKS_ON ? ServerData.ServerPackStatus.ENABLED : packs == Platform.PACKS_OFF ? ServerData.ServerPackStatus.DISABLED : ServerData.ServerPackStatus.PROMPT;
    }

    @Override
    public void add(String name, String address, int packs) {
        ServerList list = servers();
        ServerData made = fresh(name, address);
        made.setResourcePackStatus(packs(packs));
        //#if MC >= 1.19
        // a server joined directly before is kept hidden in the list: adding it brings that one up
        ServerData hidden = list.unhide(address);
        if (hidden != null) {
            hidden.copyNameIconFrom(made);
            hidden.setResourcePackStatus(packs(packs));
        } else list.add(made, false);
        //#else
        list.add(made);
        //#endif
        list.save();
    }

    @Override
    public void edit(int index, String name, String address, int packs) {
        ServerList list = servers();
        if (index < 0 || index >= list.size()) return;
        ServerData d = list.get(index);
        d.name = name;
        if (!address.equals(d.ip)) {
            d.ip = address;
            // another address: asked anew
            //#if MC >= 1.20.5
            d.setState(ServerData.State.INITIAL);
            //#else
            d.pinged = false;
            //#endif
        }
        d.setResourcePackStatus(packs(packs));
        list.save();
    }

    @Override
    public void remove(int index) {
        ServerList list = servers();
        if (index < 0 || index >= list.size()) return;
        ServerData d = list.get(index);
        list.remove(d);
        list.save();
        cache.remove(d);
    }

    @Override
    public void move(int index, int by) {
        ServerList list = servers();
        int other = index + by;
        if (index < 0 || other < 0 || index >= list.size() || other >= list.size()) return;
        list.swap(index, other); // saves itself
    }

    // ───────────── joining ─────────────

    @Override
    public void join(int index) {
        ServerList list = servers();
        if (index < 0 || index >= list.size()) return;
        connect(list.get(index));
    }

    @Override
    public void joinLan(int index) {
        if (index < 0 || index >= lanServers.size()) return;
        LanServer lan = lanServers.get(index);
        //#if MC >= 1.20.2
        connect(new ServerData(lan.getMotd(), lan.getAddress(), ServerData.Type.LAN));
        //#else
        connect(new ServerData(lan.getMotd(), lan.getAddress(), true));
        //#endif
    }

    @Override
    public void direct(String address) {
        Minecraft mc = mc();
        ServerList list = servers();
        ServerData made = fresh(I18n.get("selectServer.defaultName"), address);
        //#if MC >= 1.19
        // as the game does: the server is kept (hidden) so its resource-pack answer is remembered
        ServerData known = list.get(address);
        if (known != null) known.copyNameIconFrom(made);
        else list.add(made, true);
        list.save();
        //#endif
        mc.options.lastMpIp = address;
        mc.options.save();
        connect(made);
    }

    /** Joins through the game's own connect screen, on the next tick (we are in the middle of a frame). */
    private void connect(ServerData data) {
        Screen current = FabricPlatform.screen();
        UiScreen ui = current instanceof BridgeScreen b ? b.ui : null;
        OwnScreens.later(() -> {
            Minecraft mc = mc();
            // „Cancel” and a failed connection come back to a multiplayer screen – which is ours again
            Screen back = OwnScreens.parentFor(ui);
            Screen parent = new JoinMultiplayerScreen(back == null ? new TitleScreen() : back);
            //#if MC < 1.17
            mc.setScreen(new net.minecraft.client.gui.screens.ConnectScreen(parent, mc, data));
            //#else
            net.minecraft.client.gui.screens.ConnectScreen.startConnecting(parent, mc, net.minecraft.client.multiplayer.resolver.ServerAddress.parseString(data.ip), data
                    //#if MC >= 1.20.5
                    , false, null);
                    //#elif MC >= 1.20
                    , false);
                    //#else
                    );
                    //#endif
            //#endif
        });
    }
}
