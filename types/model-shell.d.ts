// Shared consumers can request client rendering without importing client runtime code.
interface ZPModelShellPosition { x: number; y: number; z: number; }
interface ZPModelShellSource<Source> {
    EntIndex(this: Source): number;
    GetModel(this: Source): string | undefined;
    GetPos(this: Source): ZPModelShellPosition;
    GetAngles(this: Source): GLuaAngle;
    GetModelScale(this: Source): number;
    GetSkin(this: Source): number;
    GetNumBodyGroups(this: Source): number;
    GetBodygroup(this: Source, id: number): number;
    SetupBones(this: Source): void;
    GetBoneCount(this: Source): number | undefined;
    GetBoneName(this: Source, id: number): string;
    GetBoneMatrix(this: Source, id: number): GLuaMatrix | undefined;
}
interface ZPModelShellRenderer {
    Draw<Source extends ZPModelShellSource<Source>>(this: ZPModelShellRenderer, source: Source,
        color: GLuaColor, scale: number, angles?: GLuaAngle): void;
    Forget(this: ZPModelShellRenderer, source: object): void;
    Clear(this: ZPModelShellRenderer): void;
    Tick(this: ZPModelShellRenderer): void;
}
declare const ZPModelShell: ZPModelShellRenderer;
interface ZPGlobals { ZPModelShell: ZPModelShellRenderer; }
