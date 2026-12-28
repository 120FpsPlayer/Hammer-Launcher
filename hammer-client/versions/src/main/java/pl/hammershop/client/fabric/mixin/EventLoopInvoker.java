package pl.hammershop.client.fabric.mixin;

import net.minecraft.util.thread.BlockableEventLoop;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.gen.Invoker;

import java.util.function.BooleanSupplier;

/** The game's own way to wait on its main thread: what other threads hand over is done meanwhile. */
@Mixin(BlockableEventLoop.class)
public interface EventLoopInvoker {
    @Invoker("managedBlock")
    void hammer$block(BooleanSupplier until);
}
