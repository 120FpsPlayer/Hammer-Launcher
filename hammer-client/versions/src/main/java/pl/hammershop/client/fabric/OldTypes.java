package pl.hammershop.client.fabric;

//#if MC < 1.21
import com.mojang.blaze3d.vertex.DefaultVertexFormat;
import com.mojang.blaze3d.vertex.VertexFormat;
import net.minecraft.client.renderer.RenderStateShard;
import net.minecraft.client.renderer.RenderType;

/**
 * Render types newer game versions have and older ones lack (versions/renames.txt points here). Extends RenderType
 * only to reach its protected render state parts; never instantiated.
 */
public abstract class OldTypes extends RenderType {
    /** 1.21's debug_structure_quads: coloured see-through quads, both sides, depth tested but not written. */
    //#if MC >= 1.19.3
    private static final RenderType STRUCTURE_QUADS = create("hammerclient_structure_quads", DefaultVertexFormat.POSITION_COLOR,
            VertexFormat.Mode.QUADS, 1536, CompositeState.builder()
                    .setShaderState(POSITION_COLOR_SHADER)
                    .setTransparencyState(TRANSLUCENT_TRANSPARENCY)
                    .setCullState(NO_CULL)
                    .setDepthTestState(LEQUAL_DEPTH_TEST)
                    .setWriteMaskState(COLOR_WRITE)
                    .createCompositeState(false));
    //#elif MC < 1.17
    // 1.16 and older: no shaders yet, a public RenderType.create and the GL mode as a number.
    private static final RenderType STRUCTURE_QUADS = create("hammerclient_structure_quads", DefaultVertexFormat.POSITION_COLOR,
            org.lwjgl.opengl.GL11.GL_QUADS, 1536, CompositeState.builder()
                    .setTextureState(NO_TEXTURE)
                    // the shader of later versions has no fog and blends the corners' colours
                    .setFogState(NO_FOG)
                    .setShadeModelState(SMOOTH_SHADE)
                    .setTransparencyState(TRANSLUCENT_TRANSPARENCY)
                    .setCullState(NO_CULL)
                    .setDepthTestState(LEQUAL_DEPTH_TEST)
                    .setWriteMaskState(COLOR_WRITE)
                    .createCompositeState(false));
    //#else
    // Before 1.19.3 RenderType.create was not reachable from outside the game's package: the same states are set up
    // and cleared by a render type of our own.
    private static final RenderStateShard[] STATES = {POSITION_COLOR_SHADER, TRANSLUCENT_TRANSPARENCY, NO_CULL, LEQUAL_DEPTH_TEST, COLOR_WRITE};
    private static final RenderType STRUCTURE_QUADS = new RenderType("hammerclient_structure_quads", DefaultVertexFormat.POSITION_COLOR,
            VertexFormat.Mode.QUADS, 1536, false, false,
            () -> {
                for (RenderStateShard state : STATES) state.setupRenderState();
            },
            () -> {
                for (RenderStateShard state : STATES) state.clearRenderState();
            }) {
    };
    //#endif

    private OldTypes() {
        //#if MC >= 1.17
        super(null, null, null, 0, false, false, null, null);
        //#else
        super(null, null, 0, 0, false, false, null, null);
        //#endif
    }

    public static RenderType structureQuads() {
        return STRUCTURE_QUADS;
    }
}
//#endif
