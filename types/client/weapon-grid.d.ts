interface GLuaMaterial {
    Width(this: GLuaMaterial): number;
    Height(this: GLuaMaterial): number;
}

interface GLuaWeaponIconFields {
    readonly IconOverride?: string;
    readonly WepSelectIcon?: number;
}

/** @noSelf */
declare namespace weapons { function Get(className: string): GLuaWeaponIconFields | undefined; }

/** @noSelf */
declare namespace surface {
    function GetTextureSize(id: number): LuaMultiReturn<[number, number]>;
    function SetTexture(id: number): void;
}
