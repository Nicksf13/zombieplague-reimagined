import type { WeaponReply, WeaponWriteResult } from "../shared/sh_admin_weapons";
import type { WeaponDocument } from "./sv_admin_weapon_catalog";

const { JsonContentStore } = include("sv_content_store.lua") as typeof import("../../content/server/sv_content_store");
const { WeaponCatalog, decodeWeapons } = include("sv_admin_weapon_catalog.lua") as typeof import("./sv_admin_weapon_catalog");
const { families, identifier, maxText, settings, textField } = include("sh_admin_weapons.lua") as typeof import("../shared/sh_admin_weapons");

const store = new JsonContentStore<WeaponDocument>("zombieplague/content", "weapons", () => ({ Version: 1, Entries: [] }), decodeWeapons);
const catalog = new WeaponCatalog(WeaponManager, store);
const nextList: Record<string, number | undefined> = {};
const nextWrite: Record<string, number | undefined> = {};

export function loadWeaponSettings(this: void): void { catalog.Load(); }

function send(this: void, ply: ZPServerPlayer, reply: WeaponReply): void {
    net.Start("ZPAdminWeaponsReply");
    net.WriteTable({ Version: 1, ...reply });
    net.Send(ply);
}

function sendWriteResult(this: void, ply: ZPServerPlayer, id: number, code: WeaponWriteResult): void {
    // A successful update triggers a list refresh, which can arrive on the same tick.
    if (code === "saved" || code === "removed") delete nextList[ply.SteamID64()];
    send(ply, { RequestID: id, Code: code });
}

function allow(this: void, ply: ZPServerPlayer, id: number, requests: Record<string, number | undefined>): boolean {
    const key = ply.SteamID64(), now = CurTime();
    if ((requests[key] ?? 0) > now) {
        send(ply, { RequestID: id, Code: "rate" });
        return false;
    }
    requests[key] = now + 0.2;
    return true;
}

for (const name of ["ZPAdminWeaponsList", "ZPAdminWeaponsSave", "ZPAdminWeaponsRemove", "ZPAdminWeaponsReply"]) util.AddNetworkString(name);

net.Receive("ZPAdminWeaponsList", (length, ply) => {
    if (!IsValid(ply) || !ply.IsSuperAdmin() || length < 64 || length > 64 + maxText * 8) return;
    const version = net.ReadUInt(8), id = net.ReadUInt(31);
    if (version !== 1 || !ZPWeaponMenuProtocol.RequestID(id) || !allow(ply, id, nextList)) return;
    const available = net.ReadBool(), page = net.ReadUInt(16), search = net.ReadString();
    if (!textField(search) || length !== 64 + search.length * 8 || page < 1) return;
    send(ply, { RequestID: id, Code: "catalog", Catalog: catalog.Page({ Available: available, Page: page, Search: search.trim() }) });
});

net.Receive("ZPAdminWeaponsSave", (length, ply) => {
    // Header, two string terminators, slot, family, and two double-precision numbers.
    const fixedBits = 221;
    if (!IsValid(ply) || !ply.IsSuperAdmin() || length < fixedBits || length > fixedBits + maxText * 16) return;
    const version = net.ReadUInt(8), id = net.ReadUInt(31);
    if (version !== 1 || !ZPWeaponMenuProtocol.RequestID(id) || !allow(ply, id, nextWrite)) return;
    const revision = net.ReadUInt(31), adding = net.ReadBool();
    const className = net.ReadString(), name = net.ReadString();
    if (length !== fixedBits + (className.length + name.length) * 8) return;
    const input = settings({ WeaponID: className, PrettyName: name, WeaponType: net.ReadUInt(2), Family: families[net.ReadUInt(4)],
        DamageMultiplier: net.ReadDouble(), Order: net.ReadDouble() });
    const code = input && ZPWeaponMenuProtocol.RequestID(revision) ? catalog.Save(input, revision, adding) : "invalid";
    sendWriteResult(ply, id, code);
});

net.Receive("ZPAdminWeaponsRemove", (length, ply) => {
    const fixedBits = 78; // Version, request ID, revision and class name terminator.
    if (!IsValid(ply) || !ply.IsSuperAdmin() || length < fixedBits || length > fixedBits + maxText * 8) return;
    const version = net.ReadUInt(8), id = net.ReadUInt(31), revision = net.ReadUInt(31);
    if (version !== 1 || !ZPWeaponMenuProtocol.RequestID(id) || !ZPWeaponMenuProtocol.RequestID(revision) || !allow(ply, id, nextWrite)) return;
    const className = net.ReadString();
    if (length !== fixedBits + className.length * 8) return;
    sendWriteResult(ply, id, identifier(className) ? catalog.Remove(className, revision) : "invalid");
});

hook.Add("PlayerDisconnected", "ZPAdminWeapons", ply => {
    delete nextList[ply.SteamID64()];
    delete nextWrite[ply.SteamID64()];
});
