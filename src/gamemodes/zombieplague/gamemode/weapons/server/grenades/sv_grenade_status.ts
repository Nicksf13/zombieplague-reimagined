interface GrenadeStatusContract {
    Apply(player: ZPServerPlayer, attacker: ZPServerPlayer, kind: "fire" | "frost"): void;
    Clear(player: ZPServerPlayer): void;
    ClearAll(): void;
    Tick(): void;
    AttributeBurn(target: GLuaEntity, damage: GLuaDamageInfo): boolean | undefined;
    IsBurnDamage(damage: GLuaDamageInfo): boolean;
}
interface ZombieStatus {
    ID: number; Player: ZPServerPlayer; BurnUntil: number; NextBurnDamage: number; FrozenUntil: number;
    WasFrozen: boolean; Attacker?: ZPServerPlayer;
}

export class GrenadeStatus implements GrenadeStatusContract {
    private players: Record<number, ZombieStatus | undefined> = {};

    Apply(player: ZPServerPlayer, attacker: ZPServerPlayer, kind: "fire" | "frost"): void {
        const id = player.EntIndex();
        let status = this.players[id];
        if (status && status.Player !== player) this.Clear(status.Player);
        status = this.players[id] ?? { ID: id, Player: player, BurnUntil: 0, NextBurnDamage: 0, FrozenUntil: 0, WasFrozen: false };
        this.players[id] = status;
        if (kind === "fire") {
            this.Thaw(status);
            if (status.BurnUntil === 0) status.NextBurnDamage = CurTime() + 1;
            status.BurnUntil = CurTime() + 6;
            status.Attacker = attacker;
            // Zero spread radius prevents the fire from igniting nearby humans or map props.
            player.Ignite(6, 0);
        } else {
            this.Extinguish(status);
            if (status.FrozenUntil === 0) status.WasFrozen = player.IsFrozen();
            status.FrozenUntil = CurTime() + 4;
            player.Freeze(true);
            player.SetNWFloat("ZPFrozenUntil", status.FrozenUntil);
        }
    }
    private Thaw(status: ZombieStatus): void {
        if (status.FrozenUntil <= 0) return;
        status.FrozenUntil = 0;
        if (!IsValid(status.Player)) return;
        status.Player.SetNWFloat("ZPFrozenUntil", 0);
        if (!status.WasFrozen && !(RoundManager as ZPServerRoundManager).FreezeTimeActive) status.Player.Freeze(false);
    }
    private Extinguish(status: ZombieStatus): void {
        if (status.BurnUntil <= 0) return;
        status.BurnUntil = 0;
        status.NextBurnDamage = 0;
        delete status.Attacker;
        if (IsValid(status.Player)) status.Player.Extinguish();
    }
    Clear(player: ZPServerPlayer): void {
        // Do not query EntIndex on removed players; entity indices can also be reused.
        for (const [, status] of pairs(this.players)) if (status?.Player === player) {
            this.Thaw(status); this.Extinguish(status); delete this.players[status.ID];
        }
    }
    ClearAll(): void { for (const [, status] of pairs(this.players)) if (status) this.Clear(status.Player); }
    Tick(): void {
        for (const [, status] of pairs(this.players)) {
            if (!status) continue;
            const player = status.Player;
            if (!IsValid(player) || !player.Alive() || !player.IsZombie() || RoundManager.GetRoundState() !== ROUND_PLAYING) {
                this.Clear(player); continue;
            }
            if (status.FrozenUntil > 0 && status.FrozenUntil <= CurTime()) this.Thaw(status);
            if (status.BurnUntil > 0) {
                const attacker = status.Attacker;
                if (!attacker || !IsValid(attacker) || !attacker.Alive() || !attacker.IsHuman()) this.Extinguish(status);
                else {
                    const until = Math.min(CurTime(), status.BurnUntil);
                    if (status.NextBurnDamage <= until) {
                        const ticks = Math.floor(until - status.NextBurnDamage) + 1;
                        status.NextBurnDamage += ticks;
                        const damage = DamageInfo();
                        damage.SetDamage(10 * ticks); damage.SetDamageType(DMG_BURN);
                        damage.SetDamageCustom(0x5a5046);
                        damage.SetAttacker(attacker); damage.SetInflictor(attacker);
                        player.TakeDamageInfo(damage);
                    }
                    if (status.BurnUntil <= CurTime()) this.Extinguish(status);
                }
            }
            if (status.FrozenUntil === 0 && status.BurnUntil === 0) this.Clear(player);
        }
    }
    AttributeBurn(target: GLuaEntity, damage: GLuaDamageInfo): boolean | undefined {
        const status = this.players[target.EntIndex()];
        if (!status || status.Player !== target || status.BurnUntil <= 0 || !damage.IsDamageType(DMG_BURN)) return;
        const attacker = status.Attacker;
        if (!status.Player.IsZombie() || !status.Player.Alive() || !attacker || !IsValid(attacker) || !attacker.Alive() ||
            !attacker.IsHuman() || RoundManager.GetRoundState() !== ROUND_PLAYING) {
            this.Clear(status.Player); return true;
        }
        if (!this.IsBurnDamage(damage) && damage.GetInflictor().GetClass() === "entityflame") return true;
        damage.SetAttacker(attacker);
        // The projectile is already removed; use the living thrower as a valid inflictor.
        damage.SetInflictor(attacker);
        return undefined;
    }
    IsBurnDamage(damage: GLuaDamageInfo): boolean { return damage.GetDamageCustom() === 0x5a5046; }
}
