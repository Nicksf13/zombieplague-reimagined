import type { ContentStore } from "../../content/server/sv_content_store";
import type { WeaponCatalogPage, WeaponCatalogQuery, WeaponEntry, WeaponSettings, WeaponWriteResult } from "../shared/sh_admin_weapons";

const { defaultFamily, identifier, pageSize, record, settings, slots } =
    include("sh_admin_weapons.lua") as typeof import("../shared/sh_admin_weapons");

type WeaponChanges = Partial<Omit<WeaponSettings, "WeaponID">>;
type WeaponOverride = WeaponChanges & { WeaponID: string; Added: boolean; Removed?: true };
export interface WeaponDocument { Version: 1; Entries: WeaponOverride[]; }

export function decodeWeapons(this: void, value: unknown): WeaponDocument | undefined {
    const document = record(value), entries = record(document?.Entries);
    if (document?.Version !== 1 || !entries) return;
    const overrides: WeaponOverride[] = [];
    const seen: Record<string, true | undefined> = {};
    const count = Object.keys(entries).length;
    for (let index = 1; index <= count; index++) {
        const data = record(entries[index]);
        if (!data || typeof data.Added !== "boolean" || (data.Removed !== undefined && typeof data.Removed !== "boolean")) return;
        const fields = settings(data.Added ? data : {
            PrettyName: "_", WeaponType: 1, Family: "other", DamageMultiplier: 1, Order: 100, ...data,
        });
        if (!fields || seen[fields.WeaponID]) return;
        seen[fields.WeaponID] = true;
        overrides.push({ WeaponID: fields.WeaponID, Added: data.Added,
            ...(data.Removed === true ? { Removed: true } : {}),
            ...(data.PrettyName !== undefined ? { PrettyName: fields.PrettyName } : {}),
            ...(data.WeaponType !== undefined ? { WeaponType: fields.WeaponType } : {}),
            ...(data.Family !== undefined ? { Family: fields.Family } : {}),
            ...(data.DamageMultiplier !== undefined ? { DamageMultiplier: fields.DamageMultiplier } : {}),
            ...(data.Order !== undefined ? { Order: fields.Order } : {}),
        });
    }
    return { Version: 1, Entries: overrides };
}

interface Registration { Definition: ZPRegisteredWeapon; Slot: ZPWeaponType; }
interface AdminWeaponCatalog {
    Load(this: AdminWeaponCatalog): void;
    Page(this: AdminWeaponCatalog, query: WeaponCatalogQuery): WeaponCatalogPage;
    Save(this: AdminWeaponCatalog, input: WeaponSettings, revision: number, adding: boolean): WeaponWriteResult;
    Remove(this: AdminWeaponCatalog, id: string, revision: number): WeaponWriteResult;
}

export class WeaponCatalog implements AdminWeaponCatalog {
    private document: WeaponDocument | undefined;
    private revision = 1;
    private removedWeapons: Record<string, Registration | undefined> = {};

    constructor(private manager: ZPServerWeaponManager, private store: ContentStore<WeaponDocument>) {}

    private Registrations(id: string): Registration[] {
        const found: Registration[] = [];
        for (const kind of slots) {
            const definition = this.manager.GetWeaponsTableByWeaponType(kind)[id];
            if (definition) found.push({ Definition: definition, Slot: kind });
        }
        return found;
    }

    private AvailableEntry(id: string): WeaponEntry | undefined {
        if (!identifier(id) || this.Registrations(id).length > 0) return;
        const removed = this.removedWeapons[id];
        if (removed && !removed.Definition.ShouldBeEnabled()) return;
        if (this.manager.HasWeaponDefinition(id)) return removed && this.Entry(removed.Definition, removed.Slot);
        const swep = weapons.Get(id);
        if (swep ? swep.Spawnable !== true || swep.AdminOnly : !NATIVE_WEAPONS.includes(id)) return;
        if (removed) return this.Entry(removed.Definition, removed.Slot);
        return { WeaponID: id, PrettyName: identifier(swep?.PrintName) ? swep.PrintName : id,
            WeaponType: 1, Family: "other", DamageMultiplier: 1, Order: 100 };
    }

    private Entry(weapon: ZPRegisteredWeapon, kind: ZPWeaponType): WeaponEntry | undefined {
        const entry = settings({ WeaponID: weapon.WeaponID, PrettyName: weapon.PrettyName, WeaponType: kind,
            Family: ZPWeaponMenuProtocol.Family(weapon.Family) ? weapon.Family : defaultFamily(kind),
            DamageMultiplier: weapon.DamageMultiplier, Order: weapon.Order });
        if (!entry) return;
        return identifier(weapon.NamePhrase) ? { ...entry, NamePhrase: weapon.NamePhrase } : entry;
    }

    Page(query: WeaponCatalogQuery): WeaponCatalogPage {
        const matches: WeaponEntry[] = [];
        const search = query.Search.toLowerCase();
        const match = (id: string, name: string): boolean => id.toLowerCase().includes(search) || name.toLowerCase().includes(search);
        if (query.Available) {
            const seen: Record<string, true | undefined> = {};
            for (const id of [...NATIVE_WEAPONS, ...Object.keys(this.removedWeapons), ...weapons.GetList().map(swep => swep.ClassName)]) {
                if (!identifier(id) || seen[id]) continue;
                seen[id] = true;
                const entry = this.AvailableEntry(id);
                if (entry && match(id, entry.PrettyName)) matches.push(entry);
            }
        } else {
            for (const kind of slots) {
                for (const [id, definition] of pairs(this.manager.GetWeaponsTableByWeaponType(kind))) {
                    const entry = this.Entry(definition, kind);
                    if (entry && this.Registrations(id).length === 1 && match(entry.WeaponID, entry.PrettyName)) matches.push(entry);
                }
            }
        }
        matches.sort((a, b) => a.PrettyName.toLowerCase() < b.PrettyName.toLowerCase() ? -1 :
            a.PrettyName.toLowerCase() > b.PrettyName.toLowerCase() ? 1 : a.WeaponID < b.WeaponID ? -1 : a.WeaponID === b.WeaponID ? 0 : 1);
        const page = Math.min(query.Page, Math.max(1, Math.ceil(matches.length / pageSize)));
        return { Page: page, HasNext: page * pageSize < matches.length, Revision: this.revision,
            Entries: matches.slice((page - 1) * pageSize, page * pageSize) };
    }

    private Apply(edit: WeaponOverride, registration?: Registration, live = false): void {
        const phrase = edit.PrettyName?.startsWith("#") === true ? edit.PrettyName.substring(1) : undefined;
        if (!registration) {
            const fields = settings(edit);
            if (!edit.Added || !fields || !this.AvailableEntry(edit.WeaponID)) return;
            if (!this.manager.ServerHasWeapon(edit.WeaponID)) this.manager.ServerWeapons.push(edit.WeaponID);
            const weapon = new WeaponDefinition(identifier(phrase) ? { ...fields, NamePhrase: phrase } : fields);
            this.manager.AddWeapon(weapon, fields.WeaponType);
            return;
        }
        const { Definition: weapon, Slot: previous } = registration;
        if (edit.PrettyName !== undefined) {
            weapon.PrettyName = edit.PrettyName;
            if (identifier(phrase)) weapon.NamePhrase = phrase;
            else delete weapon.NamePhrase;
        }
        if (edit.Family !== undefined) weapon.Family = edit.Family;
        if (edit.Order !== undefined) weapon.Order = edit.Order;
        if (edit.DamageMultiplier !== undefined) {
            weapon.DamageMultiplier = edit.DamageMultiplier;
            this.manager.AddWeaponMultiplier(weapon.ProjectileID ?? weapon.WeaponID, edit.DamageMultiplier);
        }
        if (edit.WeaponType === undefined || edit.WeaponType === previous) return;
        delete this.manager.GetWeaponsTableByWeaponType(previous)[weapon.WeaponID];
        weapon.WeaponType = edit.WeaponType;
        this.manager.GetWeaponsTableByWeaponType(edit.WeaponType)[weapon.WeaponID] = weapon;
        if (live) this.ClearChoices(weapon.WeaponID, previous);
    }

    private ClearChoices(id: string, slot: ZPWeaponType): void {
        for (const ply of player.GetAll()) {
            if (slot === WEAPON_PRIMARY && ply.PrimaryWeapon?.WeaponID === id) ply.PrimaryWeapon = undefined;
            if (slot === WEAPON_SECONDARY && ply.SecondaryWeapon?.WeaponID === id) ply.SecondaryWeapon = undefined;
            if (slot === WEAPON_MELEE && ply.MeleeWeapon?.WeaponID === id) ply.MeleeWeapon = undefined;
        }
    }

    private Unregister(id: string, registration: Registration): void {
        this.removedWeapons[id] = registration;
        delete this.manager.GetWeaponsTableByWeaponType(registration.Slot)[id];
    }

    Load(): void {
        this.document = this.store.Load();
        for (const edit of this.document?.Entries ?? []) {
            const registrations = this.Registrations(edit.WeaponID);
            if (registrations.length > 1) continue;
            this.Apply(edit, registrations[0]);
            if (edit.Removed) {
                const registration = this.Registrations(edit.WeaponID)[0];
                if (registration) this.Unregister(edit.WeaponID, registration);
            }
        }
    }

    private Commit(document: WeaponDocument, edit: WeaponOverride): boolean {
        const next: WeaponDocument = { Version: 1, Entries: [...document.Entries.filter(entry => entry.WeaponID !== edit.WeaponID), edit] };
        if (!this.store.Save(next)) return false;
        this.document = next;
        this.revision = (this.revision % 2147483647) + 1;
        return true;
    }

    Save(input: WeaponSettings, revision: number, adding: boolean): WeaponWriteResult {
        if (revision !== this.revision) return "conflict";
        if (!this.document) return "storage";
        const id = input.WeaponID;
        if (adding && !this.AvailableEntry(id)) return "invalid";
        const registrations = this.Registrations(id);
        const current = adding ? this.removedWeapons[id] : registrations.length === 1 ? registrations[0] : undefined;
        if (!current) {
            if (!adding) return "invalid";
            const edit: WeaponOverride = { ...input, Added: true };
            if (!this.Commit(this.document, edit)) return "storage";
            this.Apply(edit);
            return "saved";
        }

        const fields = this.Entry(current.Definition, current.Slot);
        if (!fields) return "invalid";
        const family = ZPWeaponMenuProtocol.Family(current.Definition.Family) ? fields.Family : defaultFamily(input.WeaponType);
        const changes: WeaponChanges = {
            ...(input.PrettyName !== fields.PrettyName ? { PrettyName: input.PrettyName } : {}),
            ...(input.WeaponType !== fields.WeaponType ? { WeaponType: input.WeaponType } : {}),
            ...(input.Family !== family ? { Family: input.Family } : {}),
            ...(input.DamageMultiplier !== fields.DamageMultiplier ? { DamageMultiplier: input.DamageMultiplier } : {}),
            ...(input.Order !== fields.Order ? { Order: input.Order } : {}),
        };
        if (!adding && Object.keys(changes).length === 0) return "saved";
        const previous = this.document.Entries.find(entry => entry.WeaponID === id);
        const edit: WeaponOverride = { ...previous, ...changes, WeaponID: id, Added: previous?.Added ?? false };
        delete edit.Removed;
        if (!this.Commit(this.document, edit)) return "storage";
        if (adding) {
            this.manager.GetWeaponsTableByWeaponType(current.Slot)[id] = current.Definition;
            delete this.removedWeapons[id];
        }
        this.Apply({ ...changes, WeaponID: id, Added: edit.Added }, current, !adding);
        return "saved";
    }

    Remove(id: string, revision: number): WeaponWriteResult {
        if (revision !== this.revision) return "conflict";
        if (!this.document) return "storage";
        const registrations = this.Registrations(id), current = registrations[0];
        if (!current || registrations.length !== 1) return "invalid";
        const previous = this.document.Entries.find(entry => entry.WeaponID === id);
        const edit: WeaponOverride = { ...previous, WeaponID: id, Added: previous?.Added ?? false, Removed: true };
        if (!this.Commit(this.document, edit)) return "storage";
        this.Unregister(id, current);
        this.ClearChoices(id, current.Slot);
        return "removed";
    }
}
