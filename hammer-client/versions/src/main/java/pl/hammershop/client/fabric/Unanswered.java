package pl.hammershop.client.fabric;

import net.minecraft.client.multiplayer.ServerData;
import net.minecraft.network.chat.Component;
import pl.hammershop.client.core.Log;

/**
 * A server in the list that did not answer: an address nobody knows, a server that is off, a line that broke. The game writes its
 * „can't connect” into the entry, an ERROR per server into the log, and goes on asking for ever on the screen. Eight dead servers
 * looked like eight faults of the game to a player whose game had closed for another reason (30 December) – so it is one quiet
 * line each, and the entry says „offline” (PingFailedMixin).
 */
public final class Unanswered {
    private Unanswered() {
    }

    public static void told(ServerData server, Component why) {
        Log.info("Serwer nie odpowiada: " + server.ip + " (" + why.getString() + ")");
        //#if MC >= 1.20.5
        server.setState(ServerData.State.UNREACHABLE);
        //#endif
    }
}
