import type { NavStep } from "./sv_bot_pathfinding";
import type { MotionPhysics } from "./sv_bot_motion_physics";
import type { MotionSurface } from "./sv_bot_motion_actions";
const { BotGroundTraversal } = include("sv_bot_ground.lua") as typeof import("./sv_bot_ground");
const movement = include("sv_bot_motion_actions.lua") as typeof import("./sv_bot_motion_actions");
const { nearEdge, supported } = include("sv_bot_precision_support.lua") as typeof import("./sv_bot_precision_support");
const { alignment } = include("sv_bot_precision_alignment.lua") as typeof import("./sv_bot_precision_alignment");
export interface PrecisionControl { Target: GLuaVector; Entry: GLuaVector | undefined; SpeedLimit: number; Phase: "align" | "cross"; Surface: MotionSurface; }
interface PrecisionContract { Reset(): void; Control(ply: ZPServerPlayer, step: NavStep, physics: MotionPhysics, duck: boolean, now: number, obstacle?: boolean): PrecisionControl | undefined; }
function areaSpan(area: GLuaNavArea): number {
    const low = area.GetClosestPointOnArea(Vector(-1e7, -1e7, 0)), high = area.GetClosestPointOnArea(Vector(1e7, 1e7, 0));
    return Math.min(high.x - low.x, high.y - low.y);
}
function recenter(area: GLuaNavArea | undefined, position: GLuaVector, width: number): GLuaVector | undefined {
    if (!area) return;
    const closest = area.GetClosestPointOnArea(position);
    if ((closest.x - position.x) ** 2 + (closest.y - position.y) ** 2 > (width / 2) ** 2 || Math.abs(closest.z - position.z) > 24) return;
    const low = area.GetClosestPointOnArea(Vector(-1e7, -1e7, 0)), high = area.GetClosestPointOnArea(Vector(1e7, 1e7, 0));
    const x = high.x - low.x, y = high.y - low.y, margin = Math.min(6, Math.min(x, y) / 4);
    const center = area.GetCenter();
    if (x < y && x <= width * 2 && (position.x < low.x + margin || position.x > high.x - margin))
        return area.GetClosestPointOnArea(Vector(center.x, position.y, position.z));
    if (y < x && y <= width * 2 && (position.y < low.y + margin || position.y > high.y - margin))
        return area.GetClosestPointOnArea(Vector(position.x, center.y, position.z));
}
export class BotPrecisionTraversal implements PrecisionContract {
    private ground = new BotGroundTraversal();
    private edge = "";
    private active = false;
    private previous: GLuaVector | undefined;
    private progressed = 0;
    private trail: GLuaVector[] = [];
    private recovery: { Target: GLuaVector; Until: number } | undefined;
    private nextRecovery = 0;
    private alignment: GLuaVector | undefined;
    Reset(): void {
        this.ground.Reset(); this.edge = ""; this.active = false; this.previous = undefined;
        this.trail = []; this.recovery = undefined; this.progressed = 0; this.nextRecovery = 0;
        this.alignment = undefined;
    }
    Control(ply: ZPServerPlayer, step: NavStep, physics: MotionPhysics, duck: boolean, now: number, obstacle = false): PrecisionControl | undefined {
        if (physics.Mode !== "ground" || step.Ladder || !step.Area || step.Area.HasAttributes(NAV_MESH_JUMP) ||
            Math.abs(step.Area.GetClosestPointOnArea(ply.GetPos()).z - ply.GetPos().z) > 24) { this.Reset(); return; }
        const edge = step.From + ">" + step.To, pos = ply.GetPos();
        if (edge !== this.edge) { this.Reset(); this.edge = edge; }
        const entry = step.Area.GetClosestPointOnArea(pos);
        const nearEntry = (entry.x - pos.x) ** 2 + (entry.y - pos.y) ** 2 <= (physics.Width + 48) ** 2;
        const targetSpan = areaSpan(step.Area), sourceSpan = step.Source ? areaSpan(step.Source) : targetSpan;
        const narrowLimit = Math.max(48, physics.Width * 2);
        this.active = this.active || obstacle || sourceSpan <= narrowLimit ||
            (nearEntry && targetSpan <= narrowLimit) || nearEdge(ply, step.Position, physics.Width);
        if (!this.active) return;
        // Dense support probes can verify that floor continues through a small gap in the mesh.
        const checkpoint = this.ground.Control(ply, step, physics.Width, physics.Speed, true, 4, Math.min(32, physics.Width));
        const supportMargin = Math.max(0.5, Math.min(3, Math.min(sourceSpan, targetSpan) / 4));
        // Once crossing, returning to the source center would undo the validated exit.
        const sourceCenter = checkpoint?.Phase === "cross" ? undefined : recenter(step.Source ?? step.Area, pos, physics.Width);
        const destinationCenter = step.Source && !sourceCenter ? recenter(step.Area, pos, physics.Width) : undefined;
        const edgeRecovery = (sourceCenter !== undefined || destinationCenter !== undefined) && !supported(ply, pos, pos, undefined, supportMargin);
        const center = sourceCenter ?? (edgeRecovery ? destinationCenter : undefined);
        let target = center ?? checkpoint?.Target ?? step.Position;
        const distance = Math.sqrt(pos.DistToSqr(target));
        let pace = Math.min(80, physics.Speed * 0.45, checkpoint?.SpeedLimit ?? Infinity, Math.max(4, distance / 0.25));
        if (!this.previous || pos.DistToSqr(this.previous) > 36) {
            if (this.previous && supported(ply, this.previous, pos)) this.trail = [...this.trail.slice(-5), this.previous];
            this.previous = Vector(pos.x, pos.y, pos.z); this.progressed = now;
        }
        const options = (point: GLuaVector, speed: number): MotionSurface => movement.options(ply, point, physics, false, false, duck, false, undefined, false, speed,
            edgeRecovery && point === center, supportMargin);
        let surface = options(target, pace);
        if (this.alignment && (pos.x - this.alignment.x) ** 2 + (pos.y - this.alignment.y) ** 2 <= 4) this.alignment = undefined;
        if (!this.alignment && surface.Obstacle && !surface.Dynamic && surface.Options.length === 0)
            this.alignment = alignment(ply, target, duck);
        if (this.alignment) {
            target = this.alignment; surface = options(target, pace); this.recovery = undefined;
            if (surface.Options.length === 0) this.alignment = undefined;
        }
        if (surface.Dynamic) { this.progressed = now; this.recovery = undefined; }
        if (this.recovery && (now >= this.recovery.Until || pos.DistToSqr(this.recovery.Target) < 4)) this.recovery = undefined;
        if (!this.alignment && !surface.Dynamic && !this.recovery && now >= this.nextRecovery && now - this.progressed >= 1.2) {
            // A short, previously supported retreat lets the next approach re-align without random side steps.
            const retreat = [...this.trail].reverse().find(point => pos.DistToSqr(point) >= 16 && pos.DistToSqr(point) <= 576 && options(point, 32).Options.length > 0);
            if (retreat) { this.recovery = { Target: retreat, Until: now + 0.6 }; this.nextRecovery = now + 2; this.progressed = now; }
        }
        if (this.recovery) {
            target = this.recovery.Target; pace = Math.min(pace, 32); surface = options(target, pace);
            for (const option of surface.Options) option.Action = "back";
        }
        return { Target: target, Entry: checkpoint && target === checkpoint.Target ? checkpoint.Entry : undefined,
            SpeedLimit: pace, Phase: this.alignment || this.recovery || center ? "align" : checkpoint?.Phase ?? "align", Surface: surface };
    }
}
