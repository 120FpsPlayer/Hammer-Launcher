package pl.hammershop.client.module;

import pl.hammershop.client.api.Platform;
import pl.hammershop.client.api.Platform.Feature;
import pl.hammershop.client.module.feature.ChatTweaks;
import pl.hammershop.client.module.feature.Crosshair;
import pl.hammershop.client.module.feature.Freelook;
import pl.hammershop.client.module.feature.ItemPreview;
import pl.hammershop.client.module.feature.Overlays;
import pl.hammershop.client.module.feature.TabBadge;
import pl.hammershop.client.module.feature.TabPing;
import pl.hammershop.client.module.feature.Tweaks;
import pl.hammershop.client.module.feature.Visuals;
import pl.hammershop.client.module.feature.WaypointsModule;
import pl.hammershop.client.module.feature.Zoom;
import pl.hammershop.client.module.hud.Armor;
import pl.hammershop.client.module.hud.Compass;
import pl.hammershop.client.module.hud.DurabilityWarning;
import pl.hammershop.client.module.hud.FpsGraph;
import pl.hammershop.client.module.hud.HealthWarning;
import pl.hammershop.client.module.hud.InfoHuds;
import pl.hammershop.client.module.hud.InventoryHud;
import pl.hammershop.client.module.hud.ItemCounter;
import pl.hammershop.client.module.hud.Keystrokes;
import pl.hammershop.client.module.hud.Minimap;
import pl.hammershop.client.module.hud.MoreHuds;
import pl.hammershop.client.module.hud.MusicHuds;
import pl.hammershop.client.module.hud.Potions;
import pl.hammershop.client.module.hud.TargetHud;
import pl.hammershop.client.module.hud.VanillaHud;
import pl.hammershop.client.module.hud.Watermark;

import java.util.ArrayList;
import java.util.List;

/** Every module of Hammer Client, in the order the module panel shows them. */
public final class Modules {
    public static final List<Module> ALL = new ArrayList<>();
    public static final List<HudModule> HUD = new ArrayList<>();

    public static Zoom zoom;
    public static Freelook freelook;
    public static Crosshair crosshair;
    public static Tweaks.TimeChanger timeChanger;
    public static Tweaks.Weather weather;
    public static WaypointsModule waypoints;
    public static pl.hammershop.client.module.feature.WorldMapModule worldMap;
    public static Tweaks.AutoSprint autoSprint;
    public static Tweaks.AutoWalk autoWalk;
    public static TabPing tabPing;
    public static TabBadge tabBadge;
    public static pl.hammershop.client.module.feature.FriendColor friendColor;
    public static pl.hammershop.client.module.feature.TitlesModule titles;
    public static pl.hammershop.client.module.feature.MovesModule moves;
    public static pl.hammershop.client.module.feature.EmotesModule emotes;
    public static pl.hammershop.client.module.feature.ReactionsModule reactions;
    public static pl.hammershop.client.module.feature.GraffitiModule graffiti;
    public static pl.hammershop.client.module.feature.EntranceModule entrance;
    public static ChatTweaks chat;
    public static pl.hammershop.client.module.feature.StreamerMode streamer;
    public static Overlays overlays;
    public static Visuals.BlockOutline outline;
    public static Visuals.HitColor hitColor;
    public static Visuals.Hitboxes hitboxes;
    public static pl.hammershop.client.module.feature.TntTimer tntTimer;
    public static pl.hammershop.client.module.feature.PingModule pings;
    public static pl.hammershop.client.module.hud.MeasureHud measure;
    public static pl.hammershop.client.module.feature.PlanModule plans;
    public static pl.hammershop.client.module.feature.ReplayModule replay;
    public static pl.hammershop.client.module.feature.AnvilModule anvil;
    public static pl.hammershop.client.module.feature.ClipsModule clips;
    public static pl.hammershop.client.module.feature.SkyModule sky;
    public static pl.hammershop.client.module.feature.Effects.LandingWave landingWave;
    public static pl.hammershop.client.module.feature.Effects.Ambience ambience;
    public static pl.hammershop.client.module.feature.Effects.BlockAnimations blockAnimations;
    public static pl.hammershop.client.module.feature.World.Clouds clouds;
    public static pl.hammershop.client.module.feature.World.Fog fog;
    public static pl.hammershop.client.module.feature.World.SkyEffects skyEffects;
    public static pl.hammershop.client.module.feature.World.RainScreen rainScreen;
    public static pl.hammershop.client.module.feature.World.Breath breath;
    public static pl.hammershop.client.module.feature.World.Footprints footprints;
    public static pl.hammershop.client.module.feature.World.WetWorld wetWorld;
    // „Efekty” (FxModules): effects on your own screen, and the moods of the world
    public static pl.hammershop.client.module.feature.FxModules.KillEffects killEffects;
    public static pl.hammershop.client.module.feature.FxModules.HitEffects hitEffects;
    public static pl.hammershop.client.module.feature.FxModules.SwordTrailModule swordTrail;
    public static pl.hammershop.client.module.feature.FxModules.Aura aura;
    public static pl.hammershop.client.module.feature.FxModules.JumpRing jumpRing;
    public static pl.hammershop.client.module.feature.FxModules.Dissolve dissolve;
    public static pl.hammershop.client.module.feature.FxModules.NeonGridModule neonGrid;
    public static pl.hammershop.client.module.feature.FxModules.ColorFilter colorFilter;
    public static pl.hammershop.client.module.feature.MoodsModule moods;
    public static Visuals.ChunkBorders chunkBorders;
    public static Visuals.OldAnimations oldAnimations;
    public static Visuals.ItemPhysics itemPhysics;
    public static Visuals.MotionBlur motionBlur;
    public static Visuals.Saturation saturation;
    public static Visuals.GlintColor glintColor;
    /** „Kuźnia stylów”: the look of swords, tools, armour, crystals, blocks, fire … ({@link pl.hammershop.client.core.Styles208}). */
    public static pl.hammershop.client.module.feature.StyleForge styleForge;
    public static pl.hammershop.client.module.feature.Sounds sounds;
    public static Visuals.Hands hands;
    public static Visuals.Particles particles;
    public static Visuals.BackgroundFps backgroundFps;
    public static ItemPreview itemPreview;
    public static pl.hammershop.client.module.feature.Extras.Photo photo;
    public static pl.hammershop.client.module.feature.Extras.Summary summary;
    public static pl.hammershop.client.module.feature.Extras.DeathPoint deathPoint;
    public static pl.hammershop.client.module.feature.Extras.AfkMode afk;
    public static pl.hammershop.client.module.feature.Extras.Calculator calculator;
    public static pl.hammershop.client.module.feature.Extras.PauseMenu pauseMenu;
    public static pl.hammershop.client.module.hud.ExtraHuds.TodoHud todo;
    /** The card on the screen when a friend writes ({@link pl.hammershop.client.core.Chats}). */
    public static pl.hammershop.client.module.hud.FriendChat friendChat;
    public static MusicHuds.NowPlaying nowPlaying;
    public static MusicHuds.Lyrics lyrics;
    public static pl.hammershop.client.module.hud.ExtraHuds.TimerHud timer;
    public static pl.hammershop.client.module.hud.ExtraHuds.HungerWarning lowFood;
    public static HealthWarning lowHealth;
    /** The game's own scoreboard and boss bar, moved / resized in the HUD editor. */
    public static VanillaHud.Scoreboard scoreboard;
    public static VanillaHud bossBar;
    public static VanillaHud title;
    public static VanillaHud actionBar;

    // ── the „Wydajność” tab and the HUDs of the big update (one block: fields, then addPerformance below) ──
    public static pl.hammershop.client.module.feature.Perf.Turbo turbo;
    public static pl.hammershop.client.module.feature.Perf.Guard fpsGuard;
    public static pl.hammershop.client.module.feature.Perf.WorldSize worldSize;
    public static pl.hammershop.client.module.feature.Perf.EntityLimit entityLimit;
    public static pl.hammershop.client.module.feature.Perf.BlockLimit blockLimit;
    public static pl.hammershop.client.module.feature.Perf.NameLimit nameLimit;
    public static pl.hammershop.client.module.feature.Perf.NoAnimations noAnimations;
    public static pl.hammershop.client.module.feature.Perf.MenuFps menuFps;
    public static pl.hammershop.client.module.feature.Perf.OwnName ownName;
    public static pl.hammershop.client.module.hud.PerfHuds.Pickups pickups;
    public static pl.hammershop.client.module.hud.PerfHuds.Stats perfStats;

    /**
     * The tab's order: turbo first, then the limits, then what moved here from other tabs (their ids are unchanged, so
     * saved settings stay), then the rest. The hooks exist on the modern platform only – 1.8.9 keeps „Tryb AFK”, the
     * frame statistics and the ping graph.
     */
    private static void addPerformance(Platform p) {
        turbo = null;
        fpsGuard = null;
        worldSize = null;
        entityLimit = null;
        blockLimit = null;
        nameLimit = null;
        noAnimations = null;
        menuFps = null;
        ownName = null;
        pickups = null;
        boolean hooks = p.supports(Feature.PERFORMANCE);
        List<Module> moved = new ArrayList<>();
        for (Module m : new Module[] {particles, backgroundFps, afk}) if (m != null && ALL.remove(m)) moved.add(m);
        if (hooks) {
            add(fpsGuard = new pl.hammershop.client.module.feature.Perf.Guard());
            add(turbo = new pl.hammershop.client.module.feature.Perf.Turbo());
            if (p.supports(Feature.WORLD_SCALE)) add(worldSize = new pl.hammershop.client.module.feature.Perf.WorldSize());
            add(entityLimit = new pl.hammershop.client.module.feature.Perf.EntityLimit());
            add(blockLimit = new pl.hammershop.client.module.feature.Perf.BlockLimit());
            add(nameLimit = new pl.hammershop.client.module.feature.Perf.NameLimit());
            add(noAnimations = new pl.hammershop.client.module.feature.Perf.NoAnimations());
        }
        for (Module m : moved) add(m);
        if (hooks) add(menuFps = new pl.hammershop.client.module.feature.Perf.MenuFps());
        add(perfStats = new pl.hammershop.client.module.hud.PerfHuds.Stats());
        add(new pl.hammershop.client.module.hud.PerfHuds.PingGraph());
        if (p.supports(Feature.TPS)) add(new pl.hammershop.client.module.hud.PerfHuds.Lag());
        if (hooks) {
            add(pickups = new pl.hammershop.client.module.hud.PerfHuds.Pickups());
            add(new pl.hammershop.client.module.hud.PerfHuds.Elytra());
            add(new pl.hammershop.client.module.hud.PerfHuds.Packs());
            add(ownName = new pl.hammershop.client.module.feature.Perf.OwnName());
        }
    }

    private Modules() {
    }

    /** Builds the list, leaving out what this game version cannot do. */
    public static void init(Platform p) {
        ALL.clear();
        HUD.clear();
        zoom = null;
        freelook = null;
        crosshair = null;
        timeChanger = null;
        weather = null;
        waypoints = null;
        worldMap = null;
        tabPing = null;
        tabBadge = null;
        friendColor = null;
        titles = null;
        moves = null;
        emotes = null;
        reactions = null;
        graffiti = null;
        entrance = null;
        chat = null;
        streamer = null;
        overlays = null;
        outline = null;
        hitColor = null;
        hitboxes = null;
        sky = null;
        landingWave = null;
        ambience = null;
        blockAnimations = null;
        clouds = null;
        fog = null;
        skyEffects = null;
        rainScreen = null;
        breath = null;
        footprints = null;
        wetWorld = null;
        killEffects = null;
        hitEffects = null;
        swordTrail = null;
        aura = null;
        jumpRing = null;
        dissolve = null;
        neonGrid = null;
        colorFilter = null;
        moods = null;
        chunkBorders = null;
        oldAnimations = null;
        itemPhysics = null;
        motionBlur = null;
        saturation = null;
        clips = null;
        measure = null;
        plans = null;
        replay = null;
        anvil = null;
        glintColor = null;
        styleForge = null;
        sounds = null;
        hands = null;
        particles = null;
        backgroundFps = null;
        itemPreview = null;
        photo = null;
        summary = null;
        deathPoint = null;
        afk = null;
        calculator = null;
        pauseMenu = null;
        todo = null;
        friendChat = null;
        timer = null;
        lowFood = null;
        lowHealth = null;
        scoreboard = null;
        bossBar = null;
        title = null;
        actionBar = null;
        // HUD
        add(new InfoHuds.Fps());
        add(new InfoHuds.Cps());
        add(new Keystrokes());
        add(new InfoHuds.Coords());
        add(new Compass());
        add(new Minimap());
        add(new Armor());
        add(new Potions());
        add(new InfoHuds.Ping());
        add(new InfoHuds.Clock());
        add(new InventoryHud());
        add(new ItemCounter());
        if (p.supports(Feature.COMBO)) {
            add(new InfoHuds.Combo());
            add(new InfoHuds.Reach());
        }
        add(new TargetHud());
        add(new InfoHuds.Health());
        add(new InfoHuds.BlockInfo());
        add(new InfoHuds.Speed());
        add(new InfoHuds.Saturation());
        add(new InfoHuds.Server());
        if (p.supports(Feature.TPS)) add(new InfoHuds.Tps());
        add(new InfoHuds.Memory());
        add(new InfoHuds.Day());
        add(new InfoHuds.Light());
        add(new InfoHuds.Session());
        add(new InfoHuds.Stopwatch());
        if (p.supports(Feature.COMBO)) add(new InfoHuds.Kills());
        // the song that plays on this computer (the launcher says which), and its words
        add(nowPlaying = new MusicHuds.NowPlaying());
        add(lyrics = new MusicHuds.Lyrics());
        add(new FpsGraph());
        add(new MoreHuds.HeldItem());
        add(new MoreHuds.Xp());
        add(new MoreHuds.Air());
        if (p.supports(Feature.ATTACK_COOLDOWN)) add(new MoreHuds.AttackCharge());
        add(new MoreHuds.Players());
        add(new MoreHuds.WorldTime());
        add(new MoreHuds.WeatherHud());
        add(new MoreHuds.Rotation());
        add(new MoreHuds.Portal());
        add(new MoreHuds.Chunk());
        add(new Watermark());
        if (p.supports(Feature.VANILLA_HUD)) {
            add(scoreboard = new VanillaHud.Scoreboard());
            add(bossBar = new VanillaHud.BossBar());
            add(title = new VanillaHud.Title());
            add(actionBar = new VanillaHud.ActionBar());
        }
        // gameplay
        if (p.supports(Feature.ZOOM)) add(zoom = new Zoom());
        if (p.supports(Feature.FREELOOK)) add(freelook = new Freelook());
        if (p.supports(Feature.WAYPOINTS)) add(waypoints = new WaypointsModule());
        add(worldMap = new pl.hammershop.client.module.feature.WorldMapModule());
        if (p.supports(Feature.CHAT)) add(chat = new ChatTweaks());
        add(streamer = new pl.hammershop.client.module.feature.StreamerMode());
        if (p.supports(Feature.EMOTES)) add(emotes = new pl.hammershop.client.module.feature.EmotesModule());
        if (p.supports(Feature.REACTIONS)) add(reactions = new pl.hammershop.client.module.feature.ReactionsModule());
        if (p.supports(Feature.GRAFFITI)) add(graffiti = new pl.hammershop.client.module.feature.GraffitiModule());
        if (p.supports(Feature.ENTRANCES)) add(entrance = new pl.hammershop.client.module.feature.EntranceModule());
        add(pings = new pl.hammershop.client.module.feature.PingModule());
        add(clips = new pl.hammershop.client.module.feature.ClipsModule());
        add(measure = new pl.hammershop.client.module.hud.MeasureHud());
        if (p.supports(Feature.REPLAYS)) add(replay = new pl.hammershop.client.module.feature.ReplayModule());
        if (p.supports(Feature.PLANS)) add(plans = new pl.hammershop.client.module.feature.PlanModule());
        if (p.supports(Feature.GAME_SCREENS)) add(anvil = new pl.hammershop.client.module.feature.AnvilModule());
        add(new Tweaks.ToggleSprint());
        add(autoSprint = new Tweaks.AutoSprint());
        add(autoWalk = new Tweaks.AutoWalk());
        add(new Tweaks.ToggleSneak());
        add(new DurabilityWarning());
        add(tntTimer = new pl.hammershop.client.module.feature.TntTimer());
        add(lowHealth = new HealthWarning());
        add(lowFood = new pl.hammershop.client.module.hud.ExtraHuds.HungerWarning());
        add(new pl.hammershop.client.module.hud.ExtraHuds.InventoryWarning());
        add(new pl.hammershop.client.module.hud.BreakReminder());
        // 2.9
        if (p.supports(Feature.WAYPOINTS)) add(deathPoint = new pl.hammershop.client.module.feature.Extras.DeathPoint());
        add(summary = new pl.hammershop.client.module.feature.Extras.Summary());
        add(todo = new pl.hammershop.client.module.hud.ExtraHuds.TodoHud());
        add(friendChat = new pl.hammershop.client.module.hud.FriendChat());
        add(timer = new pl.hammershop.client.module.hud.ExtraHuds.TimerHud());
        if (p.supports(Feature.CHAT)) add(calculator = new pl.hammershop.client.module.feature.Extras.Calculator());
        add(afk = new pl.hammershop.client.module.feature.Extras.AfkMode());
        add(pauseMenu = new pl.hammershop.client.module.feature.Extras.PauseMenu());
        if (p.supports(Feature.SOUND_VOLUMES)) add(sounds = new pl.hammershop.client.module.feature.Sounds());
        // visual
        if (p.supports(Feature.STYLES)) add(styleForge = new pl.hammershop.client.module.feature.StyleForge());
        if (p.supports(Feature.CROSSHAIR)) add(crosshair = new Crosshair());
        if (p.supports(Feature.PHOTO)) add(photo = new pl.hammershop.client.module.feature.Extras.Photo());
        if (p.supports(Feature.FULLBRIGHT)) add(new Tweaks.Fullbright());
        if (p.supports(Feature.TAB_PING)) add(tabPing = new TabPing());
        if (p.supports(Feature.TAB_BADGE)) add(tabBadge = new TabBadge());
        if (p.supports(Feature.TAB_BADGE)) add(friendColor = new pl.hammershop.client.module.feature.FriendColor(p.supports(Feature.VISUALS)));
        if (p.supports(Feature.TITLES)) add(titles = new pl.hammershop.client.module.feature.TitlesModule());
        if (p.supports(Feature.EMOTES)) add(moves = new pl.hammershop.client.module.feature.MovesModule()); // (where an emote can pose the player, a walk can)
        if (p.supports(Feature.OVERLAYS)) add(overlays = new Overlays());
        if (p.supports(Feature.VISUALS)) {
            add(outline = new Visuals.BlockOutline(p.supports(Feature.OUTLINE_WIDTH)));
            add(hitColor = new Visuals.HitColor());
            add(hitboxes = new Visuals.Hitboxes(p.supports(Feature.OUTLINE_WIDTH)));
            add(chunkBorders = new Visuals.ChunkBorders(p.supports(Feature.OUTLINE_WIDTH)));
            add(hands = new Visuals.Hands());
            add(oldAnimations = new Visuals.OldAnimations());
            add(itemPhysics = new Visuals.ItemPhysics());
            if (p.supports(Feature.MOTION_BLUR)) add(motionBlur = new Visuals.MotionBlur());
            add(glintColor = new Visuals.GlintColor());
            add(particles = new Visuals.Particles());
            add(backgroundFps = new Visuals.BackgroundFps());
            add(itemPreview = new ItemPreview());
            // effects of the fight, on your own screen only
            add(killEffects = new pl.hammershop.client.module.feature.FxModules.KillEffects());
            add(hitEffects = new pl.hammershop.client.module.feature.FxModules.HitEffects());
            add(swordTrail = new pl.hammershop.client.module.feature.FxModules.SwordTrailModule());
            add(aura = new pl.hammershop.client.module.feature.FxModules.Aura());
        }
        if (p.supports(Feature.SATURATION)) add(saturation = new Visuals.Saturation());
        add(new Tweaks.NoHurtCam());
        add(new Tweaks.StaticFov());
        // world (the „Świat” tab)
        // the moods first: one click sets the modules below together
        if (p.supports(Feature.VISUALS) && p.supports(Feature.SKY)) add(moods = new pl.hammershop.client.module.feature.MoodsModule(p.supports(Feature.PHOTO_FILTERS)));
        if (p.supports(Feature.VISUALS) && p.supports(Feature.SKY)) add(sky = new pl.hammershop.client.module.feature.SkyModule());
        if (p.supports(Feature.WEATHER)) add(weather = new Tweaks.Weather());
        if (p.supports(Feature.TIME_CHANGER)) add(timeChanger = new Tweaks.TimeChanger());
        if (p.supports(Feature.VISUALS)) {
            add(clouds = new pl.hammershop.client.module.feature.World.Clouds());
            add(fog = new pl.hammershop.client.module.feature.World.Fog());
            add(skyEffects = new pl.hammershop.client.module.feature.World.SkyEffects());
            add(ambience = new pl.hammershop.client.module.feature.Effects.Ambience());
            add(rainScreen = new pl.hammershop.client.module.feature.World.RainScreen());
            add(breath = new pl.hammershop.client.module.feature.World.Breath());
            add(footprints = new pl.hammershop.client.module.feature.World.Footprints());
            add(wetWorld = new pl.hammershop.client.module.feature.World.WetWorld());
            add(landingWave = new pl.hammershop.client.module.feature.Effects.LandingWave());
            add(blockAnimations = new pl.hammershop.client.module.feature.Effects.BlockAnimations());
            add(jumpRing = new pl.hammershop.client.module.feature.FxModules.JumpRing());
            add(dissolve = new pl.hammershop.client.module.feature.FxModules.Dissolve());
            add(neonGrid = new pl.hammershop.client.module.feature.FxModules.NeonGridModule());
            // the colour filter runs through the game's post effects (the same ones as photo mode's filters)
            if (p.supports(Feature.PHOTO_FILTERS)) add(colorFilter = new pl.hammershop.client.module.feature.FxModules.ColorFilter());
        }
        addPerformance(p);
    }

    private static void add(Module m) {
        ALL.add(m);
        if (m instanceof HudModule h) HUD.add(h);
    }

    /** Applies the state of the active profile (at start and when the profile changes). */
    public static void apply(boolean first) {
        // the launcher's „Słaby komp / laptop”, in whatever profile is on now
        var config = pl.hammershop.client.Hammer.config();
        if (turbo != null && config != null) turbo.launcher(config.turbo);
        for (Module m : ALL) {
            if (m.enabled()) m.onEnable();
            else if (!first) m.onDisable();
        }
    }

    public static void tick() {
        for (Module m : ALL) if (m.enabled()) m.tick();
    }

    public static Module byId(String id) {
        for (Module m : ALL) if (m.id.equals(id)) return m;
        return null;
    }
}
