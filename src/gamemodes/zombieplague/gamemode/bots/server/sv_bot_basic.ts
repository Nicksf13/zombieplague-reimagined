import type { BotSenses } from "./sv_bot_perception";

interface FollowGoal { Goal: GLuaVector; Key: string; Tolerance: number; Holding: boolean; }
interface Leader { Player: ZPServerPlayer; Position: GLuaVector; Expires: number; }
interface BasicPolicy {
    Reset(): void;
    Action(ply: ZPServerPlayer, senses: BotSenses): ZPBotAction;
    Follow(ply: ZPServerPlayer, senses: BotSenses, now: number): FollowGoal | undefined;
    FollowFailed(now: number): void;
}

export class BasicBotPolicy implements BasicPolicy {
    private leader: Leader | undefined;
    private followAfter = 0;

    Reset(): void {
        this.leader = undefined;
        this.followAfter = 0;
    }

    Action(ply: ZPServerPlayer, senses: BotSenses): ZPBotAction {
        if (ply.IsZombie()) return senses.EnemyPosition ? "attack" : "group";
        if (!senses.Visible) return "group";
        return ply.Health() < ply.GetMaxHealth() * 0.35 ? "retreat" : "attack";
    }

    Follow(ply: ZPServerPlayer, senses: BotSenses, now: number): FollowGoal | undefined {
        if (!ply.IsHuman() || senses.Visible || ply.WaterLevel() >= 2) {
            this.leader = undefined;
            return;
        }
        if (now < this.followAfter) return;

        const position = ply.GetPos();
        let closest: ZPServerPlayer | undefined, distance = Infinity;
        for (const ally of senses.KnownAllies ?? []) {
            if (ally.IsBot()) continue; // Two bots should not wait on each other to start patrolling.
            const range = position.DistToSqr(ally.GetPos());
            if (range < distance) { closest = ally; distance = range; }
        }
        if (closest) {
            const seen = closest.GetPos();
            this.leader = { Player: closest, Position: Vector(seen.x, seen.y, seen.z), Expires: now + 4 };
        }
        const leader = this.leader;
        if (!leader || !IsValid(leader.Player) || !leader.Player.Alive() || !leader.Player.IsHuman() || now >= leader.Expires) {
            this.leader = undefined;
            return;
        }
        const tolerance = closest ? 140 : 48;
        const arrived = ply.OnGround() && Math.abs(position.z - leader.Position.z) <= 24 && position.DistToSqr(leader.Position) < tolerance ** 2;
        if (!closest && arrived) {
            this.leader = undefined;
            return;
        }
        return { Goal: leader.Position, Key: "follow:" + leader.Player.EntIndex(), Tolerance: tolerance, Holding: arrived };
    }

    FollowFailed(now: number): void {
        this.leader = undefined;
        this.followAfter = now + 5;
    }
}
