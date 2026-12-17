package pl.hammershop.client.fabric;

//#if MC < 1.21
import com.mojang.blaze3d.vertex.DefaultVertexFormat;
import com.mojang.blaze3d.vertex.VertexFormat;
import net.minecraft.client.renderer.RenderType;

/**
 * Render types newer game versions have and older ones lack (versions/renames.txt points here). Extends RenderType
 * only to reach its protected render state parts; never instantiated.
 */
public abstract class OldTypes extends RenderType {
    /** 1.21's debug_structure_quads: coloured see-through quads, both sides, depth tested but not written. */
    private static final RenderType STRUCTURE_QUADS = create("hammerclient_structure_quads", DefaultVertexFormat.POSITION_COLOR,
            VertexFormat.Mode.QUADS, 1536, CompositeState.builder()
                    .setShaderState(POSITION_COLOR_SHADER)
                    .setTransparencyState(TRANSLUCENT_TRANSPARENCY)
                    .setCullState(NO_CULL)
                    .setDepthTestState(LEQUAL_DEPTH_TEST)
                    .setWriteMaskState(COLOR_WRITE)
                    .createCompositeState(false));

    private OldTypes() {
        super(null, null, null, 0, false, false, null, null);
    }

    public static RenderType structureQuads() {
        return STRUCTURE_QUADS;
    }
}
//#endif
