type ZPElementalGrenadeKind = "fire" | "frost" | "flare";
type ZPGrenadeIdentityKind = ZPElementalGrenadeKind | "decoy";

interface ZPGrenadeIdentity {
    DrawSelection(this: void, kind: ZPGrenadeIdentityKind, x: number, y: number,
        width: number, height: number, alpha: number): void;
    DrawHUD(this: void, kind: ZPGrenadeIdentityKind): void;
}
declare const ZPGrenadeIdentity: ZPGrenadeIdentity;
interface ZPGlobals { ZPGrenadeIdentity: ZPGrenadeIdentity; }
