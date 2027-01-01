package pl.hammershop.client.fabric.mixin;

//#if MC >= 1.21.5
import com.mojang.blaze3d.vertex.BufferBuilder;
import com.mojang.blaze3d.vertex.ByteBufferBuilder;
//#if MC >= 26.4
import com.mojang.blaze3d.vertex.VertexFormat;
//#elif MC >= 26.3
import com.mojang.renderpearl.api.vertex.VertexFormat;
//#else
import com.mojang.blaze3d.vertex.VertexFormat;
//#endif
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.gen.Accessor;

/** Thousands of finished corners of our HUD go into the game's buffer in one go ({@link pl.hammershop.client.fabric.Bulk}), not one call for each number. */
@Mixin(BufferBuilder.class)
public interface BufferBuilderAccessor {
    @Accessor("buffer")
    ByteBufferBuilder getHammerBuffer();

    @Accessor("format")
    VertexFormat getHammerFormat();

    @Accessor("vertexSize")
    int getHammerVertexSize();

    @Accessor("vertices")
    int getHammerVertices();

    @Accessor("vertices")
    void setHammerVertices(int vertices);

    @Accessor("vertexPointer")
    void setHammerVertexPointer(long pointer);

    @Accessor("elementsToFill")
    int getHammerElementsToFill();

    @Accessor("elementsToFill")
    void setHammerElementsToFill(int elements);
}
//#endif
