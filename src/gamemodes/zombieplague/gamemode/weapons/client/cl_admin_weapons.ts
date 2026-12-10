import type { WeaponCatalogPage, WeaponCatalogQuery, WeaponSettings } from "../shared/sh_admin_weapons";

const { families, reply, settings, textField } = include("sh_admin_weapons.lua") as typeof import("../shared/sh_admin_weapons");

export interface WeaponDraft extends Omit<WeaponSettings, "DamageMultiplier" | "Order"> {
    DamageMultiplier: string;
    Order: string;
}

export interface WeaponAdminState {
    readonly Query: WeaponCatalogQuery;
    readonly SearchText: string;
    readonly Catalog: WeaponCatalogPage | undefined;
    readonly Form: WeaponDraft | undefined;
    readonly Pending: boolean;
    readonly Feedback: string;
}

export interface WeaponAdminActions {
    List(this: WeaponAdminActions, available: boolean, search: string, page: number): void;
    QueueSearch(this: WeaponAdminActions, text: string): void;
    Edit(this: WeaponAdminActions, id: string): void;
    Change(this: WeaponAdminActions, patch: Partial<Omit<WeaponDraft, "WeaponID">>): void;
    Save(this: WeaponAdminActions): void;
}

const feedback = {
    saved: "zombieplague.adminsaved",
    removed: "zombieplague.adminweaponremoved",
    invalid: "zombieplague.weaponmenuinvalidweapon",
    conflict: "zombieplague.adminweaponconflict",
    storage: "zombieplague.adminweaponstorage",
    rate: "zombieplague.weaponmenuratelimited",
};
const timeout = "zombieplague.weaponmenutimeout";
type WeaponRequest = "list" | "save" | "remove";

const numberField = (value: string): number | undefined => value.trim() === "" ? undefined : Number(value.trim().replace(",", "."));

export class AdminWeaponsClient implements WeaponAdminActions {
    private active = false;
    private sequence = 0;
    private query: WeaponCatalogQuery = { Available: false, Search: "", Page: 1 };
    private searchText = "";
    private searchAt: number | undefined;
    private catalog: WeaponCatalogPage | undefined;
    private form: WeaponDraft | undefined;
    private feedback = "";
    private pending: { ID: number; Request: WeaponRequest; Deadline: number } | undefined;

    constructor(private changed: ZPAction) {}

    State(): WeaponAdminState {
        return { Query: this.query, SearchText: this.searchText, Catalog: this.catalog, Form: this.form,
            Pending: this.pending !== undefined, Feedback: this.feedback };
    }

    private Allowed(): boolean {
        const ply = LocalPlayer();
        return this.active && IsValid(ply) && ply.IsSuperAdmin();
    }

    Open(): void { this.active = true; this.List(false, "", 1); }
    Stop(): void {
        this.active = false;
        this.pending = undefined;
        this.catalog = undefined;
        this.form = undefined;
        this.feedback = "";
        this.query = { Available: false, Search: "", Page: 1 };
        this.searchText = "";
        this.searchAt = undefined;
    }

    private Begin(message: string, request: WeaponRequest): void {
        this.sequence = (this.sequence % 2147483647) + 1;
        this.pending = { ID: this.sequence, Request: request, Deadline: CurTime() + 5 };
        net.Start(message);
        net.WriteUInt(1, 8);
        net.WriteUInt(this.sequence, 31);
    }

    List(available: boolean, search: string, page: number): void {
        if (!this.Allowed() || this.pending || this.form || page < 1 || page > 65535) return;
        this.searchText = search;
        this.searchAt = undefined;
        if (!textField(search)) {
            this.feedback = "zombieplague.adminweaponsearchlimit";
            this.changed();
            return;
        }
        this.feedback = "";
        this.RequestList({ Available: available, Search: search.trim(), Page: page });
    }

    QueueSearch(text: string): void {
        if (!this.Allowed() || this.form || text === this.searchText) return;
        this.searchText = text;
        this.searchAt = SysTime() + 0.5;
    }

    private RequestList(query: WeaponCatalogQuery): void {
        this.query = query;
        this.catalog = undefined;
        this.Begin("ZPAdminWeaponsList", "list");
        net.WriteBool(query.Available);
        net.WriteUInt(query.Page, 16);
        net.WriteString(query.Search);
        net.SendToServer();
        this.changed();
    }

    Edit(id: string): void {
        if (!this.Allowed() || this.pending || this.form) return;
        const entry = this.catalog?.Entries.find(weapon => weapon.WeaponID === id);
        if (!entry) return;
        this.searchText = this.query.Search;
        this.searchAt = undefined;
        this.form = { ...entry, DamageMultiplier: tostring(entry.DamageMultiplier), Order: tostring(entry.Order) };
        this.feedback = "";
        this.changed();
    }

    Change(patch: Partial<Omit<WeaponDraft, "WeaponID">>): void {
        if (!this.Allowed() || !this.form || this.pending) return;
        this.form = { ...this.form, ...patch };
    }

    Back(): boolean {
        if (!this.form) return false;
        const refresh = this.pending !== undefined || this.feedback === feedback.conflict || this.feedback === feedback.invalid || this.feedback === timeout;
        this.form = undefined;
        this.pending = undefined;
        this.feedback = "";
        if (refresh && this.Allowed()) this.RequestList(this.query);
        else this.changed();
        return true;
    }

    Save(): void {
        if (!this.Allowed() || this.pending || !this.form || !this.catalog) return;
        const fields = settings({ ...this.form, DamageMultiplier: numberField(this.form.DamageMultiplier), Order: numberField(this.form.Order) });
        if (!fields) {
            this.feedback = "zombieplague.adminweaponvalues";
            this.changed();
            return;
        }
        this.feedback = "";
        this.Begin("ZPAdminWeaponsSave", "save");
        net.WriteUInt(this.catalog.Revision, 31);
        net.WriteBool(this.query.Available);
        net.WriteString(fields.WeaponID);
        net.WriteString(fields.PrettyName);
        net.WriteUInt(fields.WeaponType, 2);
        net.WriteUInt(families.indexOf(fields.Family), 4);
        net.WriteDouble(fields.DamageMultiplier);
        net.WriteDouble(fields.Order);
        net.SendToServer();
        this.changed();
    }

    Remove(id: string, revision: number): void {
        if (!this.Allowed() || this.pending || this.query.Available || this.form?.WeaponID !== id || this.catalog?.Revision !== revision) return;
        this.feedback = "";
        this.Begin("ZPAdminWeaponsRemove", "remove");
        net.WriteUInt(revision, 31);
        net.WriteString(id);
        net.SendToServer();
        this.changed();
    }

    Receive(length: number): void {
        if (!this.Allowed() || !this.pending || length < 24 || length > 128000) return;
        const data = reply(net.ReadTable());
        if (!data || data.RequestID !== this.pending.ID) return;
        const request = this.pending.Request;
        if (data.Code === "catalog") {
            if (request !== "list") return;
            this.catalog = data.Catalog;
            this.query = { ...this.query, Page: data.Catalog.Page };
        } else {
            if ((data.Code !== "rate" && request === "list") ||
                (data.Code === "saved" && request !== "save") || (data.Code === "removed" && request !== "remove")) return;
            this.feedback = feedback[data.Code];
        }
        this.pending = undefined;
        if (data.Code === "saved" || data.Code === "removed") {
            this.form = undefined;
            this.RequestList(this.query);
        } else this.changed();
    }

    Tick(): void {
        if (this.pending && CurTime() > this.pending.Deadline) {
            this.pending = undefined;
            this.feedback = timeout;
            this.changed();
        }
        if (!this.pending && this.searchAt !== undefined && SysTime() >= this.searchAt) {
            this.searchAt = undefined;
            this.List(this.query.Available, this.searchText, 1);
        }
    }
}
