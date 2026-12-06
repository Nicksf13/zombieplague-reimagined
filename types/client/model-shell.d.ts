interface GLuaMatrix {
    Set(this: GLuaMatrix, source: GLuaMatrix): void;
    Scale(this: GLuaMatrix, scale: GLuaVector): void;
    GetTranslation(this: GLuaMatrix): GLuaVector;
    SetTranslation(this: GLuaMatrix, position: GLuaVector): void;
}
interface GLuaModelShell {
    SetNoDraw(this: GLuaModelShell, hidden: boolean): void;
    DrawShadow(this: GLuaModelShell, enabled: boolean): void;
    SetMaterial(this: GLuaModelShell, material: string): void;
    SetColor(this: GLuaModelShell, color: GLuaColor): void;
    SetRenderMode(this: GLuaModelShell, mode: number): void;
    SetPos(this: GLuaModelShell, position: ZPModelShellPosition): void;
    SetAngles(this: GLuaModelShell, angles: GLuaAngle): void;
    SetSkin(this: GLuaModelShell, skin: number): void;
    SetBodygroup(this: GLuaModelShell, id: number, value: number): void;
    SetModelScale(this: GLuaModelShell, scale: number, duration: number): void;
    GetBoneName(this: GLuaModelShell, id: number): string;
    SetBoneMatrix(this: GLuaModelShell, id: number, matrix: GLuaMatrix): void;
    AddCallback(this: GLuaModelShell, event: "BuildBonePositions",
        callback: (this: void, entity: GLuaModelShell, bones: number) => void): number | undefined;
    InvalidateBoneCache(this: GLuaModelShell): void;
    SetupBones(this: GLuaModelShell): void;
    DrawModel(this: GLuaModelShell): void;
    Remove(this: GLuaModelShell): void;
}
interface ZPClientPlayer {
    GetAngles(this: ZPClientPlayer): GLuaAngle;
    GetSkin(this: ZPClientPlayer): number;
    GetNumBodyGroups(this: ZPClientPlayer): number;
    GetBodygroup(this: ZPClientPlayer, id: number): number;
    SetupBones(this: ZPClientPlayer): void;
    GetBoneCount(this: ZPClientPlayer): number | undefined;
    GetBoneName(this: ZPClientPlayer, id: number): string;
    GetBoneMatrix(this: ZPClientPlayer, id: number): GLuaMatrix | undefined;
}
declare const RENDERGROUP_TRANSLUCENT: number, RENDERMODE_TRANSALPHA: number, RENDERMODE_TRANSADD: number;
declare function ClientsideModel(this: void, model: string, group: number): GLuaModelShell;
declare function Matrix(this: void): GLuaMatrix;
/** @noSelf */
declare namespace hook { function Add(event: "PreCleanupMap", id: string, callback: (this: void) => void): void; }
