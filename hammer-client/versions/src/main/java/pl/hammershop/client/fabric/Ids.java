package pl.hammershop.client.fabric;

import net.minecraft.resources.Identifier;

/** Ids made the same way on every game version (before 1.21 with the constructor; versions/renames.txt points here). */
public final class Ids {
    private Ids() {
    }

    public static Identifier of(String namespace, String path) {
        //#if MC >= 1.21
        return Identifier.fromNamespaceAndPath(namespace, path);
        //#else
        return new Identifier(namespace, path);
        //#endif
    }

    public static Identifier vanilla(String path) {
        //#if MC >= 1.21
        return Identifier.withDefaultNamespace(path);
        //#else
        return new Identifier("minecraft", path);
        //#endif
    }
}
