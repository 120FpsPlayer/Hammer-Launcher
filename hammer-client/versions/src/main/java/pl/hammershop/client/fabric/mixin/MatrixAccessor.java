package pl.hammershop.client.fabric.mixin;

//#if MC < 1.19.3
import com.mojang.math.Matrix4f;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.gen.Accessor;

/** The cells of the game's own Matrix4f (before 1.19.3): before 1.17 it could not be loaded from numbers, and none of them can be scaled from the outside (see Poses). */
@Mixin(Matrix4f.class)
public interface MatrixAccessor {
    @Accessor("m00")
    void hammer$m00(float value);

    @Accessor("m01")
    void hammer$m01(float value);

    @Accessor("m02")
    void hammer$m02(float value);

    @Accessor("m03")
    void hammer$m03(float value);

    @Accessor("m10")
    void hammer$m10(float value);

    @Accessor("m11")
    void hammer$m11(float value);

    @Accessor("m12")
    void hammer$m12(float value);

    @Accessor("m13")
    void hammer$m13(float value);

    @Accessor("m20")
    void hammer$m20(float value);

    @Accessor("m21")
    void hammer$m21(float value);

    @Accessor("m22")
    void hammer$m22(float value);

    @Accessor("m23")
    void hammer$m23(float value);

    @Accessor("m30")
    void hammer$m30(float value);

    @Accessor("m31")
    void hammer$m31(float value);

    @Accessor("m32")
    void hammer$m32(float value);

    @Accessor("m33")
    void hammer$m33(float value);

    @Accessor("m00")
    float hammer$m00();

    @Accessor("m01")
    float hammer$m01();

    @Accessor("m02")
    float hammer$m02();

    @Accessor("m03")
    float hammer$m03();

    @Accessor("m10")
    float hammer$m10();

    @Accessor("m11")
    float hammer$m11();

    @Accessor("m12")
    float hammer$m12();

    @Accessor("m13")
    float hammer$m13();

    @Accessor("m20")
    float hammer$m20();

    @Accessor("m21")
    float hammer$m21();

    @Accessor("m22")
    float hammer$m22();

    @Accessor("m23")
    float hammer$m23();
}
//#endif
