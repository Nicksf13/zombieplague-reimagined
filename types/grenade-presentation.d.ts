interface GLuaGrenadeLight {
    pos: GLuaVector; r: number; g: number; b: number;
    brightness: number; Decay: number; Size: number; DieTime: number;
}
declare function DynamicLight(this: void, index: number): GLuaGrenadeLight | undefined;
/** @noSelf */
declare namespace render {
    function DrawBeam(start: GLuaVector, end: GLuaVector, width: number,
        textureStart: number, textureEnd: number, color: GLuaColor): void;
}
interface ZPGrenade {
    IsDormant(this: ZPGrenade): boolean;
    GetModel(this: ZPGrenade): string | undefined;
    GetModelScale(this: ZPGrenade): number;
    GetNumBodyGroups(this: ZPGrenade): number;
    SetupBones(this: ZPGrenade): void;
}
