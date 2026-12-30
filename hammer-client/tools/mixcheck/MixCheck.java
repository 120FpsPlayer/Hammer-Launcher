import org.objectweb.asm.*;
import org.objectweb.asm.tree.*;

import java.io.*;
import java.nio.file.*;
import java.util.*;
import java.util.zip.*;

/**
 * Offline check of Hammer Client's mixins against one Minecraft version: target classes, methods, @At targets,
 * handler signatures, shadows, accessors – what the compiler cannot see and what otherwise closes the game when a screen
 * opens for the first time. Run by check.sh. Usage: java -cp asm:asm-tree MixCheck.java <mixin classes dir> <mc jar>...
 */
public class MixCheck {
    static final List<ZipFile> JARS = new ArrayList<>();
    static final Map<String, ClassNode> CACHE = new HashMap<>();
    static int problems;
    static String current;

    static ClassNode cls(String name) {
        if (CACHE.containsKey(name)) return CACHE.get(name);
        ClassNode node = null;
        try {
            InputStream in = null;
            for (ZipFile z : JARS) {
                ZipEntry e = z.getEntry(name + ".class");
                if (e != null) { in = z.getInputStream(e); break; }
            }
            if (in == null) in = ClassLoader.getSystemResourceAsStream(name + ".class");
            if (in != null) {
                node = new ClassNode();
                new ClassReader(in.readAllBytes()).accept(node, ClassReader.SKIP_FRAMES);
            }
        } catch (IOException ignored) {
        }
        CACHE.put(name, node);
        return node;
    }

    static void bad(String msg) {
        System.out.println("  ✗ " + current + ": " + msg);
        problems++;
    }

    static Object val(AnnotationNode a, String key) {
        if (a == null || a.values == null) return null;
        for (int i = 0; i < a.values.size(); i += 2) if (a.values.get(i).equals(key)) return a.values.get(i + 1);
        return null;
    }

    @SuppressWarnings("unchecked")
    static List<Object> list(AnnotationNode a, String key) {
        Object v = val(a, key);
        if (v == null) return List.of();
        if (v instanceof List) return (List<Object>) v;
        return List.of(v);
    }

    static List<AnnotationNode> anns(List<AnnotationNode> a, List<AnnotationNode> b) {
        List<AnnotationNode> all = new ArrayList<>();
        if (a != null) all.addAll(a);
        if (b != null) all.addAll(b);
        return all;
    }

    static AnnotationNode ann(List<AnnotationNode> all, String desc) {
        for (AnnotationNode a : all) if (a.desc.equals(desc)) return a;
        return null;
    }

    /** Methods of the class and its supers with this name (and descriptor when given). */
    static MethodNode findMethod(String owner, String name, String desc) {
        for (String c = owner; c != null; ) {
            ClassNode n = cls(c);
            if (n == null) return null;
            for (MethodNode m : n.methods) if (m.name.equals(name) && (desc == null || m.desc.equals(desc))) return m;
            for (String i : n.interfaces) {
                MethodNode m = findMethod(i, name, desc);
                if (m != null) return m;
            }
            c = n.superName;
        }
        return null;
    }

    static FieldNode findField(String owner, String name, String desc) {
        for (String c = owner; c != null; ) {
            ClassNode n = cls(c);
            if (n == null) return null;
            for (FieldNode f : n.fields) if (f.name.equals(name) && (desc == null || f.desc.equals(desc))) return f;
            c = n.superName;
        }
        return null;
    }

    /** The target methods a selector names: with a descriptor exactly that one, without one the first of the name. */
    static List<MethodNode> select(ClassNode target, String selector) {
        String name = selector, desc = null;
        int p = selector.indexOf('(');
        if (p >= 0) { name = selector.substring(0, p); desc = selector.substring(p); }
        if (name.startsWith("L") && name.contains(";")) name = name.substring(name.indexOf(';') + 1);
        boolean all = name.endsWith("*");
        if (all) name = name.substring(0, name.length() - 1);
        List<MethodNode> out = new ArrayList<>();
        for (MethodNode m : target.methods) {
            if (!(all ? m.name.startsWith(name) : m.name.equals(name))) continue;
            if (desc != null && !m.desc.equals(desc)) continue;
            out.add(m);
            if (!all && desc == null) break;
        }
        return out;
    }

    static String targetOwner(String t) { return t.substring(1, t.indexOf(';')); }

    /** The instructions an @At finds in a method (count), or -1 when the kind is not checked. */
    static int atCount(MethodNode m, AnnotationNode at) {
        String value = (String) val(at, "value");
        String target = (String) val(at, "target");
        List<Object> args = list(at, "args");
        if (m.instructions == null) return 0;
        int count = 0;
        switch (value) {
            case "HEAD", "TAIL", "RETURN", "TAIL_RETURN" -> { return -1; }
            case "INVOKE", "INVOKE_ASSIGN", "INVOKE_STRING" -> {
                String owner = targetOwner(target);
                String rest = target.substring(target.indexOf(';') + 1);
                String name = rest.substring(0, rest.indexOf('('));
                String desc = rest.substring(rest.indexOf('('));
                String ldc = null;
                for (Object a : args) if (a.toString().startsWith("ldc=")) ldc = a.toString().substring(4);
                for (AbstractInsnNode i = m.instructions.getFirst(); i != null; i = i.getNext()) {
                    if (i instanceof MethodInsnNode mi && mi.owner.equals(owner) && mi.name.equals(name) && mi.desc.equals(desc)) {
                        if (ldc != null) {
                            AbstractInsnNode prev = i.getPrevious();
                            while (prev != null && prev.getOpcode() == -1) prev = prev.getPrevious();
                            if (!(prev instanceof LdcInsnNode l && ldc.equals(l.cst))) continue;
                        }
                        count++;
                    }
                }
                if (findMethod(owner, name, desc) == null && cls(owner) != null) bad("@At target method missing: " + target);
                return count;
            }
            case "FIELD" -> {
                String owner = targetOwner(target);
                String rest = target.substring(target.indexOf(';') + 1);
                String name = rest.substring(0, rest.indexOf(':'));
                String desc = rest.substring(rest.indexOf(':') + 1);
                Object opcode = val(at, "opcode");
                for (AbstractInsnNode i = m.instructions.getFirst(); i != null; i = i.getNext())
                    if (i instanceof FieldInsnNode f && f.owner.equals(owner) && f.name.equals(name) && f.desc.equals(desc)
                            && (opcode == null || f.getOpcode() == (Integer) opcode)) count++;
                return count;
            }
            case "NEW" -> {
                String type = target.startsWith("L") ? targetOwner(target) : target;
                for (AbstractInsnNode i = m.instructions.getFirst(); i != null; i = i.getNext())
                    if (i instanceof TypeInsnNode t && t.getOpcode() == Opcodes.NEW && t.desc.equals(type)) count++;
                return count;
            }
            case "CONSTANT" -> {
                for (Object a : args) {
                    String s = a.toString();
                    if (s.startsWith("intValue=")) count += constCount(m, Integer.parseInt(s.substring(9)));
                    else if (s.startsWith("floatValue=")) count += ldcCount(m, Float.parseFloat(s.substring(11)));
                    else if (s.startsWith("doubleValue=")) count += ldcCount(m, Double.parseDouble(s.substring(12)));
                    else return -1;
                }
                return count;
            }
            default -> { return -1; }
        }
    }

    static int constCount(MethodNode m, int v) {
        int n = 0;
        for (AbstractInsnNode i = m.instructions.getFirst(); i != null; i = i.getNext()) {
            if (i instanceof IntInsnNode x && (x.getOpcode() == Opcodes.BIPUSH || x.getOpcode() == Opcodes.SIPUSH) && x.operand == v) n++;
            else if (i instanceof LdcInsnNode l && Integer.valueOf(v).equals(l.cst)) n++;
            else if (i.getOpcode() >= Opcodes.ICONST_M1 && i.getOpcode() <= Opcodes.ICONST_5 && i.getOpcode() - Opcodes.ICONST_0 == v) n++;
        }
        return n;
    }

    static int ldcCount(MethodNode m, Object v) {
        int n = 0;
        for (AbstractInsnNode i = m.instructions.getFirst(); i != null; i = i.getNext())
            if (i instanceof LdcInsnNode l && v.equals(l.cst)) n++;
        return n;
    }

    /** Is parameter `i` of a handler marked with @Coerce? */
    static boolean coerced(MethodNode h, int i) {
        for (List<AnnotationNode>[] all : java.util.Arrays.asList(h.visibleParameterAnnotations, h.invisibleParameterAnnotations)) {
            if (all == null || i >= all.length || all[i] == null) continue;
            for (AnnotationNode an : all[i]) if (an.desc.endsWith("/injection/Coerce;")) return true;
        }
        return false;
    }

    static String args(Type[] t, int from, int to) {
        StringBuilder b = new StringBuilder();
        for (int i = from; i < to; i++) b.append(t[i].getDescriptor());
        return b.toString();
    }

    public static void main(String[] a) throws Exception {
        Path dir = Path.of(a[0]);
        for (int i = 1; i < a.length; i++) JARS.add(new ZipFile(a[i]));
        List<Path> files;
        try (var s = Files.walk(dir)) {
            files = s.filter(p -> p.toString().endsWith(".class")).sorted().toList();
        }
        for (Path f : files) {
            ClassNode mixin = new ClassNode();
            new ClassReader(Files.readAllBytes(f)).accept(mixin, 0);
            List<AnnotationNode> ca = anns(mixin.visibleAnnotations, mixin.invisibleAnnotations);
            AnnotationNode mx = ann(ca, "Lorg/spongepowered/asm/mixin/Mixin;");
            if (mx == null) continue;
            current = mixin.name.substring(mixin.name.lastIndexOf('/') + 1);
            boolean pseudo = ann(ca, "Lorg/spongepowered/asm/mixin/Pseudo;") != null;
            List<ClassNode> targets = new ArrayList<>();
            for (Object t : list(mx, "value")) {
                ClassNode n = cls(((Type) t).getInternalName());
                if (n == null) bad("target class missing: " + t); else targets.add(n);
            }
            for (Object t : list(mx, "targets")) {
                ClassNode n = cls(t.toString().replace('.', '/'));
                if (n == null) { if (!pseudo) bad("target class missing: " + t); } else targets.add(n);
            }
            if (targets.isEmpty()) continue;
            for (FieldNode fld : mixin.fields) {
                List<AnnotationNode> fa = anns(fld.visibleAnnotations, fld.invisibleAnnotations);
                if (ann(fa, "Lorg/spongepowered/asm/mixin/Shadow;") == null) continue;
                for (ClassNode t : targets)
                    if (findField(t.name, fld.name, fld.desc) == null) bad("@Shadow field missing: " + fld.name + " " + fld.desc + " in " + t.name);
            }
            for (MethodNode h : mixin.methods) {
                List<AnnotationNode> ma = anns(h.visibleAnnotations, h.invisibleAnnotations);
                for (ClassNode t : targets) check(t, h, ma);
            }
        }
        System.out.println(problems == 0 ? "MixCheck: OK" : "MixCheck: " + problems + " problem(s)");
        System.exit(problems == 0 ? 0 : 1);
    }

    static final String INJ = "Lorg/spongepowered/asm/mixin/injection/";

    static void check(ClassNode t, MethodNode h, List<AnnotationNode> ma) {
        if (ann(ma, "Lorg/spongepowered/asm/mixin/Shadow;") != null) {
            String name = h.name.startsWith("shadow$") ? h.name.substring(7) : h.name;
            if (findMethod(t.name, name, h.desc) == null) bad("@Shadow method missing: " + name + h.desc + " in " + t.name);
        }
        AnnotationNode acc = ann(ma, "Lorg/spongepowered/asm/mixin/gen/Accessor;");
        if (acc != null) {
            String name = (String) val(acc, "value");
            if (name == null) name = Character.toLowerCase(h.name.replaceFirst("^(get|is|set)", "").charAt(0)) + h.name.replaceFirst("^(get|is|set)", "").substring(1);
            String want = h.desc.startsWith("()") ? h.desc.substring(2) : h.desc.substring(1, h.desc.indexOf(')'));
            if (findField(t.name, name, null) == null) bad("@Accessor field missing: " + name + " in " + t.name);
            else if (findField(t.name, name, want) == null) bad("@Accessor field of another type: " + name + " in " + t.name + ", wanted " + want);
        }
        AnnotationNode inv = ann(ma, "Lorg/spongepowered/asm/mixin/gen/Invoker;");
        if (inv != null) {
            String name = (String) val(inv, "value");
            if (findMethod(t.name, name, h.desc) == null) bad("@Invoker method missing: " + name + h.desc + " in " + t.name);
        }
        for (AnnotationNode an : ma) {
            String kind = an.desc;
            boolean inject = kind.equals(INJ + "Inject;");
            boolean redirect = kind.equals(INJ + "Redirect;");
            boolean modArg = kind.equals(INJ + "ModifyArg;");
            boolean modVar = kind.equals(INJ + "ModifyVariable;");
            boolean modConst = kind.equals(INJ + "ModifyConstant;");
            boolean wrap = kind.equals("Lcom/llamalad7/mixinextras/injector/wrapoperation/WrapOperation;");
            if (!(inject || redirect || modArg || modVar || modConst || wrap)) continue;
            Object require = val(an, "require");
            boolean optional = require != null && (Integer) require == 0;
            for (Object sel : list(an, "method")) {
                List<MethodNode> found = select(t, sel.toString());
                if (found.isEmpty()) {
                    bad((optional ? "(optional) " : "") + "no method " + sel + " in " + t.name + " for " + h.name);
                    continue;
                }
                for (MethodNode m : found) {
                    Type[] ta = Type.getArgumentTypes(m.desc);
                    Type[] ha = Type.getArgumentTypes(h.desc);
                    if (inject) {
                        int ci = -1;
                        for (int i = 0; i < ha.length; i++) if (ha[i].getDescriptor().contains("mixin/injection/callback/CallbackInfo")) { ci = i; break; }
                        // @Coerce: a handler may take a supertype of what the game passes (a class our code cannot name)
                        if (ci == ta.length) for (int i = 0; i < ci; i++) if (coerced(h, i)) ha[i] = ta[i];
                        if (ci < 0) bad(h.name + ": no CallbackInfo");
                        else if (ci != 0 && !args(ha, 0, ci).equals(args(ta, 0, ta.length)))
                            bad(h.name + ": handler args (" + args(ha, 0, ci) + ") ≠ target " + m.name + m.desc);
                        else if (ci >= 0) {
                            boolean ret = Type.getReturnType(m.desc) != Type.VOID_TYPE;
                            boolean cir = ha[ci].getDescriptor().contains("CallbackInfoReturnable");
                            if (ret != cir && !m.name.equals("<init>")) bad(h.name + ": " + (cir ? "CallbackInfoReturnable on void " : "CallbackInfo on non-void ") + m.name + m.desc);
                        }
                    }
                    if (modVar) {
                        Object argsOnly = val(an, "argsOnly");
                        Type v = Type.getReturnType(h.desc);
                        if (Boolean.TRUE.equals(argsOnly)) {
                            boolean has = false;
                            for (Type x : ta) if (x.equals(v)) has = true;
                            if (!has) bad(h.name + ": no argument of type " + v + " in " + m.name + m.desc);
                        }
                    }
                    if (modConst) {
                        for (Object c : list(an, "constant")) {
                            AnnotationNode cn = (AnnotationNode) c;
                            Object iv = val(cn, "intValue");
                            if (iv != null && constCount(m, (Integer) iv) == 0) bad(h.name + ": constant " + iv + " not in " + m.name);
                            Object fv = val(cn, "floatValue");
                            if (fv != null && ldcCount(m, fv) == 0) bad(h.name + ": constant " + fv + "F not in " + m.name);
                            Object dv = val(cn, "doubleValue");
                            if (dv != null && ldcCount(m, dv) == 0) bad(h.name + ": constant " + dv + "D not in " + m.name);
                        }
                    }
                    for (Object atO : list(an, "at")) {
                        AnnotationNode at = (AnnotationNode) atO;
                        int n = atCount(m, at);
                        Object ord = val(at, "ordinal");
                        if (n == 0) bad((optional ? "(optional) " : "") + h.name + ": @At " + val(at, "value") + " " + val(at, "target") + " " + list(at, "args") + " not found in " + m.name + m.desc);
                        else if (ord != null && n >= 0 && (Integer) ord >= n) bad(h.name + ": ordinal " + ord + " ≥ " + n + " in " + m.name);
                        String target = (String) val(at, "target");
                        if ((redirect || wrap || modArg) && target != null && "INVOKE".equals(val(at, "value"))) {
                            String owner = targetOwner(target);
                            String rest = target.substring(target.indexOf(';') + 1);
                            String desc = rest.substring(rest.indexOf('('));
                            String name = rest.substring(0, rest.indexOf('('));
                            MethodNode called = findMethod(owner, name, desc);
                            boolean isStatic = called != null && (called.access & Opcodes.ACC_STATIC) != 0;
                            String expect = (called == null || isStatic ? "" : Type.getObjectType(owner).getDescriptor()) + args(Type.getArgumentTypes(desc), 0, Type.getArgumentTypes(desc).length);
                            if (redirect) {
                                String got = args(ha, 0, ha.length);
                                if (called != null && !got.startsWith(expect)) bad(h.name + ": redirect args (" + got + ") ≠ (" + expect + ")");
                                if (called != null && !Type.getReturnType(h.desc).equals(Type.getReturnType(desc))) bad(h.name + ": redirect returns " + Type.getReturnType(h.desc) + " not " + Type.getReturnType(desc));
                            }
                            if (wrap) {
                                String got = args(ha, 0, ha.length);
                                if (called != null && !got.startsWith(expect + "Lcom/llamalad7/mixinextras/injector/wrapoperation/Operation;")) bad(h.name + ": wrap args (" + got + ") ≠ (" + expect + " Operation …)");
                            }
                            if (modArg) {
                                Object idx = val(an, "index");
                                Type[] ca = Type.getArgumentTypes(desc);
                                Type v = Type.getReturnType(h.desc);
                                if (idx != null && ((Integer) idx >= ca.length || !ca[(Integer) idx].equals(v))) bad(h.name + ": arg " + idx + " of " + name + desc + " is not " + v);
                            }
                        }
                    }
                    Object atSingle = val(an, "at");
                    if (atSingle instanceof AnnotationNode) { /* handled by list() */ }
                }
            }
        }
    }
}
