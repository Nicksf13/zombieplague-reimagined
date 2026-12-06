export {};
const { GrenadeStatus } = include("sv_grenade_status.lua") as typeof import("./sv_grenade_status");
const { giveGrenade } = include("sv_grenade_inventory.lua") as typeof import("./sv_grenade_inventory");
interface ThrownGrenade {
    ID: number; Entity: ZPGrenade; Owner: ZPServerPlayer; Kind: ZPElementalGrenadeKind;
    Expires: number; LitUntil: number;
}
const weapons: Record<ZPElementalGrenadeKind, string> = {
    fire: "zp_fire_grenade_thrower", frost: "zp_frost_grenade_thrower", flare: "zp_flare_grenade_thrower",
};

class ElementalGrenades implements ZPElementalGrenadeService {
    private thrown: Record<number, ThrownGrenade | undefined> = {};
    private statuses = new GrenadeStatus();

    private Allowed(player: ZPServerPlayer): boolean {
        return IsValid(player) && player.Alive() && player.IsHuman() && RoundManager.GetRoundState() === ROUND_PLAYING;
    }
    CanBuy(player: ZPServerPlayer): boolean { return this.Allowed(player); }
    Give(player: ZPServerPlayer, kind: ZPElementalGrenadeKind): boolean {
        const className = weapons[kind];
        if (!this.CanBuy(player) || !giveGrenade(player, className)) return false;
        player.SelectWeapon(className);
        return true;
    }
    Throw(weapon: ZPScriptedWeapon): boolean {
        const owner = weapon.GetOwner(), kind = weapon.GrenadeKind;
        if (!kind || kind === "decoy" || !this.Allowed(owner) || owner.IsFrozen() || weapon.Clip1() < 1 ||
            Object.keys(this.thrown).length >= 64) return false;
        const aim = owner.GetAimVector(), eye = owner.EyePos();
        const trace = util.TraceHull({ start: eye, endpos: Vector(eye.x + aim.x * 40, eye.y + aim.y * 40, eye.z + aim.z * 40),
            filter: owner, mins: Vector(-4, -4, -4), maxs: Vector(4, 4, 4), mask: MASK_SHOT_HULL });
        if (trace.StartSolid || trace.HitSky) return false;
        const entity = kind === "fire" ? ents.Create("zp_fire_grenade") :
            kind === "frost" ? ents.Create("zp_frost_grenade") : ents.Create("zp_flare_grenade");
        if (!IsValid(entity)) return false;
        entity.SetOwner(owner); entity.SetPos(trace.HitPos); entity.Spawn();
        // Spawn runs the base initializer. Apply the launcher's selected contract afterwards.
        entity.SetMode(weapon.ProjectileMode);
        entity.SetExplosionDelay(weapon.ProjectileDelay);
        const physics = entity.GetPhysicsObject();
        if (!IsValid(physics)) { entity.Remove(); return false; }
        const velocity = owner.GetVelocity();
        physics.SetVelocity(Vector(aim.x * 700 + velocity.x, aim.y * 700 + velocity.y, aim.z * 700 + velocity.z + 120));
        this.thrown[entity.EntIndex()] = { ID: entity.EntIndex(), Entity: entity, Owner: owner, Kind: kind, Expires: CurTime() + 60, LitUntil: 0 };
        if (weapon.ProjectileMode === TIME_MODE) entity.Arm();
        return true;
    }
    Detonate(grenade: ZPGrenade): void {
        if (!IsValid(grenade)) return;
        const entry = this.thrown[grenade.EntIndex()];
        if (!entry || entry.Entity !== grenade || entry.LitUntil > 0) return;
        if (!this.Allowed(entry.Owner)) { this.Destroy(entry); return; }
        grenade.SetTrailColor(undefined);
        if (entry.Kind === "flare") {
            entry.LitUntil = CurTime() + 30;
            grenade.SetNWFloat("ZPLightUntil", entry.LitUntil);
            return;
        }
        const frost = entry.Kind === "frost";
        grenade.EmitSound(frost ? "physics/glass/glass_impact_bullet4.wav" : "ambient/fire/ignite.wav");
        ParticleEffectManager.EmitExplosion(50, frost ? Color(80, 180, 255) : Color(255, 90, 20), grenade.GetPos());
        for (const zombie of (RoundManager as ZPServerRoundManager).GetAliveZombies()) {
            if (IsValid(zombie) && zombie.Alive() && zombie.IsZombie() &&
                grenade.GetPos().DistToSqr(zombie.GetPos()) <= 240 ** 2 && grenade.Visible(zombie))
                this.statuses.Apply(zombie, entry.Owner, entry.Kind);
        }
        this.Destroy(entry);
    }
    private Destroy(entry: ThrownGrenade): void {
        delete this.thrown[entry.ID];
        if (IsValid(entry.Entity)) entry.Entity.Remove();
    }
    ClearPlayer(player: ZPServerPlayer): void {
        this.statuses.Clear(player);
        for (const [, entry] of pairs(this.thrown)) if (entry?.Owner === player) this.Destroy(entry);
    }
    Clear(): void {
        this.statuses.ClearAll();
        for (const [, entry] of pairs(this.thrown)) if (entry) this.Destroy(entry);
    }
    Tick(): void {
        this.statuses.Tick();
        const now = CurTime();
        for (const [, entry] of pairs(this.thrown)) {
            if (!entry) continue;
            if (!IsValid(entry.Entity) || !this.Allowed(entry.Owner) ||
                now >= (entry.LitUntil > 0 ? entry.LitUntil : entry.Expires)) this.Destroy(entry);
        }
    }
    AttributeBurn(target: GLuaEntity, damage: GLuaDamageInfo): boolean | undefined {
        return this.statuses.AttributeBurn(target, damage);
    }
    IsBurnDamage(damage: GLuaDamageInfo): boolean { return this.statuses.IsBurnDamage(damage); }
}
const grenades = new ElementalGrenades();
_G.ZPElementalGrenades = grenades;
timer.Create("ZPElementalGrenades", 0.1, 0, () => grenades.Tick());
for (const event of ["ZPEndRound", "ZPPrePreparingRound", "PreCleanupMap", "ShutDown"])
    hook.Add(event, "ZPElementalGrenades", () => grenades.Clear());
const clearPlayer = (player: ZPServerPlayer): void => grenades.ClearPlayer(player);
hook.Add("PlayerSpawn", "ZPElementalGrenades", clearPlayer);
hook.Add("PlayerDeath", "ZPElementalGrenades", clearPlayer);
hook.Add("PlayerDisconnected", "ZPElementalGrenades", clearPlayer);
hook.Add("ZPCureEvent", "ZPElementalGrenades", clearPlayer);
hook.Add("ZPInfectionEvent", "ZPElementalGrenades", clearPlayer);
hook.Add("EntityTakeDamage", "ZPElementalGrenadeBurn", (target, damage) => grenades.AttributeBurn(target, damage));
