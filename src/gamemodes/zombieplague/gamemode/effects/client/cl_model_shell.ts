export {};
interface ModelShell {
    ID: number; Source: object; Entity: GLuaModelShell; Model: string;
    Scale: number; Seen: number; Matrices: Record<number, GLuaMatrix | undefined>;
}

CreateMaterial("zp_glow_shell_emissive", "UnlitGeneric", {
    "$basetexture": "models/debug/debugwhite", "$translucent": 1,
    "$additive": 1, "$model": 1, "$vertexcolor": 1, "$vertexalpha": 1, "$ignorez": 0,
});

class ModelShellRenderer implements ZPModelShellRenderer {
    private shells: Record<number, ModelShell | undefined> = {};

    private CopyPose<Source extends ZPModelShellSource<Source>>(source: Source, shell: ModelShell): void {
        const origin = source.GetPos(), factor = shell.Scale;
        for (let bone = 0; bone < (source.GetBoneCount() ?? 0); bone++) {
            if (source.GetBoneName(bone) === "__INVALIDBONE__") { delete shell.Matrices[bone]; continue; }
            const original = source.GetBoneMatrix(bone);
            if (!original) { delete shell.Matrices[bone]; continue; }
            const matrix = shell.Matrices[bone] ?? Matrix();
            shell.Matrices[bone] = matrix;
            // Copy before scaling: the real player's bones, hitboxes and model stay untouched.
            matrix.Set(original);
            matrix.Scale(Vector(factor, factor, factor));
            const position = original.GetTranslation();
            matrix.SetTranslation(Vector(origin.x + (position.x - origin.x) * factor,
                origin.y + (position.y - origin.y) * factor, origin.z + (position.z - origin.z) * factor));
        }
    }
    private DrawLayer<Source extends ZPModelShellSource<Source>>(source: Source, shell: ModelShell,
        color: GLuaColor, scale: number, opacity: number, emissive: boolean): void {
        const entity = shell.Entity;
        shell.Scale = scale;
        entity.SetMaterial(emissive ? "!zp_glow_shell_emissive" : "");
        entity.SetRenderMode(emissive ? RENDERMODE_TRANSADD : RENDERMODE_TRANSALPHA);
        entity.SetColor(Color(color.r, color.g, color.b, color.a * opacity));
        this.CopyPose(source, shell);
        entity.SetModelScale((source.GetBoneCount() ?? 0) > 0 ? 1 : source.GetModelScale() * scale, 0);
        entity.InvalidateBoneCache(); entity.SetupBones(); entity.DrawModel();
    }
    Draw<Source extends ZPModelShellSource<Source>>(source: Source, color: GLuaColor, scale: number, angles?: GLuaAngle): void {
        if (!IsValid(source) || color.a <= 0) { this.Forget(source); return; }
        const model = source.GetModel();
        if (!model) { this.Forget(source); return; }
        const id = source.EntIndex();
        let shell = this.shells[id];
        if (shell && (shell.Source !== source || shell.Model !== model || !IsValid(shell.Entity))) {
            this.Destroy(shell); shell = undefined;
        }
        if (!shell) {
            const entity = ClientsideModel(model, RENDERGROUP_TRANSLUCENT);
            if (!IsValid(entity)) return;
            entity.SetNoDraw(true); entity.DrawShadow(false);
            shell = { ID: id, Source: source, Entity: entity, Model: model, Scale: scale, Seen: CurTime(), Matrices: {} };
            const created = shell;
            entity.AddCallback("BuildBonePositions", (clone, count) => {
                for (let bone = 0; bone < count; bone++) {
                    const matrix = created.Matrices[bone];
                    if (matrix && clone.GetBoneName(bone) !== "__INVALIDBONE__") clone.SetBoneMatrix(bone, matrix);
                }
            });
            this.shells[id] = shell;
        }
        shell.Seen = CurTime(); shell.Scale = scale;
        const entity = shell.Entity;
        entity.SetPos(source.GetPos()); entity.SetAngles(angles ?? source.GetAngles());
        entity.SetSkin(source.GetSkin());
        for (let group = 0; group < source.GetNumBodyGroups(); group++) entity.SetBodygroup(group, source.GetBodygroup(group));
        source.SetupBones();
        // Preserve model detail with a saturated coating, then add a bright expanded shell.
        this.DrawLayer(source, shell, color, 1, 0.8, false);
        this.DrawLayer(source, shell, color, scale, 0.8 + Math.sin(CurTime() * 3) * 0.05, true);
    }
    private Destroy(shell: ModelShell): void {
        if (IsValid(shell.Entity)) shell.Entity.Remove();
        delete this.shells[shell.ID];
    }
    Forget(source: object): void {
        for (const [, shell] of pairs(this.shells)) if (shell?.Source === source) this.Destroy(shell);
    }
    Clear(): void { for (const [, shell] of pairs(this.shells)) if (shell) this.Destroy(shell); }
    Tick(): void {
        for (const [, shell] of pairs(this.shells)) if (shell &&
            (!IsValid(shell.Source) || !IsValid(shell.Entity) || CurTime() - shell.Seen > 0.5)) this.Destroy(shell);
    }
}
if (ZPModelShell !== undefined) ZPModelShell.Clear();
const renderer = new ModelShellRenderer();
_G.ZPModelShell = renderer;
hook.Add("Think", "ZPModelShells", () => renderer.Tick());
hook.Add("PreCleanupMap", "ZPModelShells", () => renderer.Clear());
hook.Add("ShutDown", "ZPModelShells", () => renderer.Clear());
