import type { BotSteering } from "./sv_bot_navigation";
const { supported, walkingTrace } = include("sv_bot_precision_support.lua") as typeof import("./sv_bot_precision_support");
const { options } = include("sv_bot_motion_actions.lua") as typeof import("./sv_bot_motion_actions");
const { physics } = include("sv_bot_motion_physics.lua") as typeof import("./sv_bot_motion_physics");
/** Target is the preferred local navigation waypoint, with the immediate steering point as a fallback. */
export interface TrafficPeer { Player: ZPServerPlayer; ID: number; Target: GLuaVector | undefined; Entry: GLuaVector | undefined; Busy: boolean; }
interface ParkingPlan { X: number; Y: number; Points: GLuaVector[]; }
interface Passage extends ParkingPlan {
    Passer: ZPServerPlayer; Yielder: ZPServerPlayer; Started: number;
    ProgressAt: number; Progress: number;
}
export interface TrafficDiagnostic { Passer: number; Yielder: number; Ready: boolean; Seconds: number; Idle: number; Parking: number[]; }
interface TrafficContract {
    Remove(ply: ZPServerPlayer): void;
    Request(ply: ZPServerPlayer, steering: BotSteering, peers: TrafficPeer[], now: number): void;
    Control(ply: ZPServerPlayer, now: number): BotSteering | undefined;
    Diagnostic(ply: ZPServerPlayer, now: number): TrafficDiagnostic | undefined;
}
const wait = (): BotSteering => ({ Jump: false, Duck: false, Use: false, Stuck: false, Precision: true });

/** Test a horizontal sweep against the parked player, expanded by the passing hull. */
function crossesParking(from: GLuaVector, to: GLuaVector, park: GLuaVector, clearanceX: number, clearanceY: number): boolean {
    if (park.x < Math.min(from.x, to.x) - clearanceX || park.x > Math.max(from.x, to.x) + clearanceX ||
        park.y < Math.min(from.y, to.y) - clearanceY || park.y > Math.max(from.y, to.y) + clearanceY) return false;
    const dx = to.x - from.x, dy = to.y - from.y;
    return Math.abs((park.x - from.x) * dy - (park.y - from.y) * dx) <= Math.abs(dy) * clearanceX + Math.abs(dx) * clearanceY;
}

export class BotTrafficManager implements TrafficContract {
    private passages = new Map<ZPServerPlayer, Passage>();
    private retry = new Map<ZPServerPlayer, number>();
    Diagnostic(ply: ZPServerPlayer, now: number): TrafficDiagnostic | undefined {
        const passage = this.passages.get(ply); if (!passage) return;
        if (!IsValid(passage.Passer) || !IsValid(passage.Yielder)) return;
        const target = passage.Points[0];
        return { Passer: passage.Passer.EntIndex(), Yielder: passage.Yielder.EntIndex(), Ready: target === undefined,
            Seconds: Math.max(0, now - passage.Started), Idle: Math.max(0, now - passage.ProgressAt),
            Parking: target ? [target.x, target.y, target.z] : [] };
    }
    Remove(ply: ZPServerPlayer): void {
        const passage = this.passages.get(ply);
        if (passage) { this.passages.delete(passage.Passer); this.passages.delete(passage.Yielder); }
        this.retry.delete(ply);
    }
    private Available(ply: ZPServerPlayer): boolean { return IsValid(ply) && ply.Alive() && !ply.IsFrozen() && ply.OnGround() && ply.WaterLevel() < 2 && ply.GetMoveType() !== MOVETYPE_LADDER; }
    private Parking(passer: TrafficPeer, ply: ZPServerPlayer): ParkingPlan | undefined {
        const origin = passer.Player.GetPos(), pos = ply.GetPos(), waypoint = passer.Target, entry = passer.Entry;
        const corner = entry && waypoint && (entry.x - waypoint.x) ** 2 + (entry.y - waypoint.y) ** 2 > 1 ? waypoint : undefined;
        const start = corner ?? origin, target = entry ?? waypoint ?? pos;
        let dx = target.x - start.x, dy = target.y - start.y;
        if (dx * dx + dy * dy <= 1) { dx = pos.x - origin.x; dy = pos.y - origin.y; }
        const length = Math.sqrt(dx * dx + dy * dy);
        if (length <= 1) return;
        const x = dx / length, y = dy / length;
        const [mins, maxs] = ply.GetHull(), [passMins, passMaxs] = passer.Player.GetHull();
        // The clearance includes the four-unit parking arrival tolerance.
        const clearanceX = Math.max(passMaxs.x - mins.x, maxs.x - passMins.x) + 4;
        const clearanceY = Math.max(passMaxs.y - mins.y, maxs.y - passMins.y) + 4;
        const margin = Math.abs(y) * clearanceX + Math.abs(x) * clearanceY + 8;
        const pastYielder = (pos.x - origin.x) * x + (pos.y - origin.y) * y + Math.max(clearanceX, clearanceY);
        const reach = Math.max(length, pastYielder);
        const end = corner && entry ? entry : Vector(origin.x + x * reach, origin.y + y * reach, origin.z);
        const clear = (from: GLuaVector, to: GLuaVector): boolean => supported(ply, from, to) &&
            !walkingTrace(ply, Vector(from.x, from.y, from.z + 4), Vector(to.x, to.y, to.z + 4), mins, maxs).Hit;
        // Reach a wider section before stepping sideways; never sidestep off a beam.
        for (const back of [0, 32, 64, 96, 128]) {
            const approach = Vector(pos.x + x * back, pos.y + y * back, pos.z);
            if (!clear(pos, approach)) continue;
            for (const side of [1, -1]) {
                const park = Vector(approach.x - y * margin * side, approach.y + x * margin * side, pos.z);
                if (crossesParking(start, end, park, clearanceX, clearanceY) ||
                    (corner && crossesParking(origin, corner, park, clearanceX, clearanceY))) continue;
                if (clear(approach, park)) return { X: x, Y: y, Points: back > 0 ? [approach, park] : [park] };
            }
        }
    }
    Request(ply: ZPServerPlayer, steering: BotSteering, peers: TrafficPeer[], now: number): void {
        const blocker = steering.Blocker;
        if (!blocker || steering.Position || steering.Pick || this.passages.has(ply) || this.passages.has(blocker) || now < (this.retry.get(ply) ?? 0) ||
            !this.Available(ply) || !this.Available(blocker) || ply.Team() !== blocker.Team() || ply.GetPos().DistToSqr(blocker.GetPos()) > 160 * 160) return;
        const requester = peers.find(peer => peer.Player === ply), other = peers.find(peer => peer.Player === blocker);
        if (!requester || !other || requester.Busy || other.Busy) return;
        this.retry.set(ply, now + 1);
        const a = ply.GetPos(), b = blocker.GetPos(), dx = b.x - a.x, dy = b.y - a.y;
        const otherTarget = other.Target;
        const toward = otherTarget ? (otherTarget.x - b.x) * dx + (otherTarget.y - b.y) * dy : 0;
        if (otherTarget && toward > 4) return; // A following bot waits for the leader instead of pushing it backwards.
        const opposite = otherTarget && toward < -4;
        const current = { ...requester, Target: steering.Waypoint ?? requester.Target, Entry: steering.Entry ?? requester.Entry };
        let passer = opposite && other.ID < current.ID ? other : current, yielder = passer === current ? other : current;
        let plan = this.Parking(passer, yielder.Player);
        // A bot on a beam can pass first if only the opposite platform has room to park.
        if (!plan && opposite) {
            [passer, yielder] = [yielder, passer];
            plan = this.Parking(passer, yielder.Player);
        }
        const parking = plan?.Points[0];
        if (!plan || !parking) return;
        const passage: Passage = { ...plan, Passer: passer.Player, Yielder: yielder.Player, Started: now,
            ProgressAt: now, Progress: -Math.sqrt(yielder.Player.GetPos().DistToSqr(parking)) };
        this.passages.set(passage.Passer, passage); this.passages.set(passage.Yielder, passage);
    }
    Control(ply: ZPServerPlayer, now: number): BotSteering | undefined {
        const passage = this.passages.get(ply); if (!passage) return;
        const a = passage.Passer, b = passage.Yielder;
        if (!this.Available(a) || !this.Available(b)) { this.Remove(ply); return; }
        const pos = a.GetPos(), otherPosition = b.GetPos();
        const previousTarget = passage.Points[0];
        while (passage.Points[0] && otherPosition.DistToSqr(passage.Points[0]) < 16) passage.Points.shift();
        const target = passage.Points[0];
        const progress = target ? -Math.sqrt(otherPosition.DistToSqr(target)) : pos.x * passage.X + pos.y * passage.Y;
        if (target !== previousTarget || progress - passage.Progress >= 4) {
            passage.ProgressAt = now;
            passage.Progress = progress;
        }
        // Only progress toward the current parking point or through the lane extends the reservation.
        if (now - passage.ProgressAt > 3 || now - passage.Started > 12) {
            this.Remove(ply); this.retry.set(a, now + 2); this.retry.set(b, now + 2); return;
        }
        if (a.Team() !== b.Team() ||
            (pos.x - otherPosition.x) * passage.X + (pos.y - otherPosition.y) * passage.Y > physics(a).Width + 16) {
            this.Remove(ply); return;
        }
        if (ply === a) return target ? wait() : undefined;
        if (!target) return wait();
        const surface = options(ply, target, physics(ply), false, false, false, false, undefined, false, 48);
        const pick = surface.Options[0];
        return pick ? { ...wait(), Position: pick.Position, Pick: pick, Duck: pick.Duck } : wait();
    }
}
