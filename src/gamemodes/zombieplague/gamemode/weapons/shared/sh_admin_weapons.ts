export interface WeaponSettings {
    WeaponID: string;
    PrettyName: string;
    WeaponType: ZPWeaponType;
    Family: ZPWeaponFamily;
    DamageMultiplier: number;
    Order: number;
}

export interface WeaponEntry extends WeaponSettings { NamePhrase?: string; }
export interface WeaponCatalogQuery { Available: boolean; Search: string; Page: number; }
export interface WeaponCatalogPage {
    Entries: WeaponEntry[];
    Page: number;
    HasNext: boolean;
    Revision: number;
}

export type WeaponWriteResult = "saved" | "removed" | "invalid" | "conflict" | "storage";
export type WeaponReply =
    { RequestID: number; Code: "catalog"; Catalog: WeaponCatalogPage } |
    { RequestID: number; Code: WeaponWriteResult | "rate" };

export const slots = [1, 2, 3] as const;
export const families: readonly ZPWeaponFamily[] = ["smg", "machinegun", "rifle", "sniper", "shotgun", "pistol", "revolver", "melee", "other"];
export const pageSize = 16;
export const maxText = 128;

export const record = (value: unknown): Record<string, unknown> | undefined =>
    typeof value === "object" && value !== null ? value as Record<string, unknown> : undefined;

export function textField(this: void, value: unknown): value is string {
    return typeof value === "string" && value.length <= maxText && value.split("").every(character => {
        const byte = character.charCodeAt(0);
        return byte >= 32 && byte !== 127;
    });
}

export const identifier = (value: unknown): value is string => textField(value) && value.trim().length > 0 && value === value.trim();
export const slot = (value: unknown): value is ZPWeaponType => value === 1 || value === 2 || value === 3;
export const damage = (value: unknown): value is number => typeof value === "number" && value >= 0 && value <= 100;
export const order = (value: unknown): value is number => typeof value === "number" && value >= -10000 && value <= 10000;
export const defaultFamily = (kind: ZPWeaponType): ZPWeaponFamily => kind === 2 ? "pistol" : kind === 3 ? "melee" : "other";

export function settings(this: void, value: unknown): WeaponSettings | undefined {
    const data = record(value);
    if (!data || !identifier(data.WeaponID) || !textField(data.PrettyName) || data.PrettyName.trim() === "" ||
        !slot(data.WeaponType) || !ZPWeaponMenuProtocol.Family(data.Family) || !damage(data.DamageMultiplier) || !order(data.Order)) return;
    return { WeaponID: data.WeaponID, PrettyName: data.PrettyName.trim(), WeaponType: data.WeaponType,
        Family: data.Family, DamageMultiplier: data.DamageMultiplier, Order: data.Order };
}

export function reply(this: void, value: unknown): WeaponReply | undefined {
    const data = record(value);
    if (!data || data.Version !== 1 || !ZPWeaponMenuProtocol.RequestID(data.RequestID)) return;
    const code = data.Code, id = data.RequestID;
    if (code === "saved" || code === "removed" || code === "invalid" || code === "conflict" || code === "storage" || code === "rate")
        return { RequestID: id, Code: code };
    const catalog = record(data.Catalog), entries = record(catalog?.Entries);
    if (code !== "catalog" || !catalog || !entries || typeof catalog.HasNext !== "boolean" ||
        !ZPWeaponMenuProtocol.RequestID(catalog.Revision) || !ZPWeaponMenuProtocol.RequestID(catalog.Page) || catalog.Page > 65535) return;
    const count = Object.keys(entries).length;
    if (count > pageSize) return;
    const result: WeaponEntry[] = [];
    for (let index = 1; index <= count; index++) {
        const entry = settings(entries[index]), phrase = record(entries[index])?.NamePhrase;
        if (!entry || (phrase !== undefined && !identifier(phrase))) return;
        result.push(phrase === undefined ? entry : { ...entry, NamePhrase: phrase });
    }
    return { RequestID: id, Code: code, Catalog: { Entries: result, Page: catalog.Page, HasNext: catalog.HasNext, Revision: catalog.Revision } };
}
