package pl.hammershop.client.core;

import static org.junit.jupiter.api.Assertions.assertEquals;

import org.junit.jupiter.api.Test;

/** The name a ping says: only „Mój serwer” under its own name is asked for by the address behind it. */
class PingNameTest {
    @Test
    void oursNamesTheAddressBehindIt() {
        assertEquals("happy-otter.tun.ply.gg.", PingName.name("moj-survival.hammerclient.com", "happy-otter.tun.ply.gg."));
        assertEquals("happy-otter.tun.ply.gg", PingName.name(" Moj-Survival.HammerClient.com. ", "happy-otter.tun.ply.gg"));
    }

    @Test
    void everyOtherServerIsAskedAsTheGameDoesIt() {
        for (String typed : new String[] {"mc.hypixel.net", "hammerclient.com", ".hammerclient.com", "x.hammerclient.com.example.org", "xhammerclient.com", "192.168.0.14", ""}) {
            assertEquals(typed, PingName.name(typed, "somewhere.example.net"));
        }
        assertEquals(null, PingName.name(null, "somewhere.example.net"));
    }

    @Test
    void withoutAnAddressTheTypedNameStays() {
        assertEquals("moj-survival.hammerclient.com", PingName.name("moj-survival.hammerclient.com", null));
        assertEquals("moj-survival.hammerclient.com", PingName.name("moj-survival.hammerclient.com", ""));
    }
}
