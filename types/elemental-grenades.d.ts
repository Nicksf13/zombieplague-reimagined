interface ZPElementalGrenadeService {
    CanBuy(this: ZPElementalGrenadeService, player: ZPServerPlayer, kind: ZPElementalGrenadeKind): boolean;
    Give(this: ZPElementalGrenadeService, player: ZPServerPlayer, kind: ZPElementalGrenadeKind): boolean;
    Throw(this: ZPElementalGrenadeService, weapon: ZPScriptedWeapon): boolean;
    Detonate(this: ZPElementalGrenadeService, grenade: ZPGrenade): void;
    IsBurnDamage(this: ZPElementalGrenadeService, damage: GLuaDamageInfo): boolean;
}
declare const ZPElementalGrenades: ZPElementalGrenadeService;
interface ZPGlobals { ZPElementalGrenades: ZPElementalGrenadeService; }

interface ZPGrenade {
    RenderGroup: number;
    GrenadeKind?: ZPElementalGrenadeKind;
    Trail?: GLuaEntity;
    TrailColor?: GLuaColor;
    PlasmaColor?: GLuaColor;
    SetTrailColor(this: ZPGrenade, color?: GLuaColor): void;
    GetTrailColor(this: ZPGrenade): GLuaColor | undefined;
    SetPlasmaColor(this: ZPGrenade, color?: GLuaColor): void;
    GetPlasmaColor(this: ZPGrenade): GLuaColor | undefined;
    DrawTranslucent?(this: ZPGrenade): void;
    OnRemove?(this: ZPGrenade): void;
}
declare const RENDERGROUP_BOTH: number;
interface ZPScriptedWeapon {
    GrenadeKind?: ZPGrenadeIdentityKind;
    DrawWeaponSelection(this: ZPScriptedWeapon, x: number, y: number, width: number, height: number, alpha: number): void;
    DrawHUD(this: ZPScriptedWeapon): void;
}
interface ZPGrenade {
    SetNWVector(this: ZPGrenade, key: string, value: GLuaVector): void;
    GetNWVector(this: ZPGrenade, key: string, fallback?: GLuaVector): GLuaVector;
    SetNWFloat(this: ZPGrenade, key: string, value: number): void;
    GetNWFloat(this: ZPGrenade, key: string, fallback?: number): number;
}
/** @noSelf */
declare namespace hook {
    function Add(name: "EntityTakeDamage", id: string,
        callback: (this: void, target: GLuaEntity, damage: GLuaDamageInfo) => boolean | undefined): void;
}
interface ZPServerPlayer {
    Ignite(this: ZPServerPlayer, seconds: number, radius?: number): void;
    Extinguish(this: ZPServerPlayer): void;
}
interface GLuaDamageInfo {
    GetDamageCustom(this: GLuaDamageInfo): number;
    SetDamageCustom(this: GLuaDamageInfo, value: number): void;
}
/** @noSelf */
declare namespace ents {
    function Create(name: "zp_fire_grenade"): ZPGrenade;
    function Create(name: "zp_frost_grenade"): ZPGrenade;
    function Create(name: "zp_flare_grenade"): ZPGrenade;
}
/** @noSelf */
declare namespace util {
    function SpriteTrail(entity: GLuaEntity, attachment: number, color: GLuaColor, additive: boolean,
        startWidth: number, endWidth: number, lifetime: number, textureResolution: number, texture: string): GLuaEntity;
}
