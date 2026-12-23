package pl.hammershop.client.preview;

import pl.hammershop.client.api.Platform;
import pl.hammershop.client.api.Platform.RealmEntry;

import java.util.ArrayList;
import java.util.List;

/** A Realms list as the game would hand it to the Hammer Realms screen. */
public final class FakeRealms implements Platform.RealmBook {
    public final List<RealmEntry> realms = new ArrayList<>();
    public final List<String> calls = new ArrayList<>();
    public int status = 1;
    public String trouble;
    public int invites;
    public int opened;
    public int closed;
    public int ticks;

    /** Own Realm first (as the game orders them), friends' Realms, a closed one, an expired one, one on another version. */
    public FakeRealms sample() {
        realms.clear();
        realms.add(new RealmEntry(4101, "Kuźnia Hammera", "Survival z ekipą – budujemy miasto pod górą", "HammerGracz", true, "open", false, 9, "Tryb przetrwania", false, "26.4.1", true, 3, true));
        realms.add(new RealmEntry(5207, "Wyspy Zuzi", "§bSkyBlock §7od zera, bez griefu", "Zuzia2012", false, "open", false, 21, "Tryb przetrwania", false, "26.4.1", true, 0, true));
        realms.add(new RealmEntry(6033, "Hardcore u Bartka", "Jedno życie. Powodzenia.", "Bartek", false, "open", false, 30, "Tryb hardcore", true, "26.4.1", true, 1, true));
        realms.add(new RealmEntry(7310, "Klasa 7b", "Świat na lekcje informatyki", "pan_ziemniak", false, "closed", false, 12, "Tryb kreatywny", false, "26.4.1", true, -1, false));
        realms.add(new RealmEntry(8122, "Stary Realm", "", "HammerGracz", true, "closed", true, 0, "Tryb przetrwania", false, "26.3", true, -1, false));
        realms.add(new RealmEntry(9004, "Minigry 東京", "Parkour i PvP", "Tomek07", false, "open", false, 3, "Tryb przygodowy", false, "26.5-snapshot", false, 2, false));
        return this;
    }

    @Override public void open() { opened++; }
    @Override public void close() { closed++; }
    @Override public void tick() { ticks++; }
    @Override public int status() { return status; }
    @Override public String trouble() { return trouble; }
    @Override public void showTrouble() { calls.add("trouble"); }
    @Override public int invites() { return invites; }
    @Override public void showInvites() { calls.add("invites"); }
    @Override public List<RealmEntry> list() { return status == 1 ? realms : List.of(); }
    @Override public void play(int index) { calls.add("play:" + realms.get(index).id()); }
}
