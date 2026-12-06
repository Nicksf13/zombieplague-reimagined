import type { BotSteering } from "./sv_bot_navigation";
import type { NavStep } from "./sv_bot_pathfinding";
import type { MotionPhysics } from "./sv_bot_motion_physics";
import type { PassagePolicy } from "./sv_bot_passages";
const passages = include("sv_bot_passages.lua") as typeof import("./sv_bot_passages");
const { visibleSurface } = include("sv_bot_breakables.lua") as typeof import("./sv_bot_breakables");
const movement = include("sv_bot_motion_actions.lua") as typeof import("./sv_bot_motion_actions");
export interface PassageControl { Steering?: BotSteering; Failed?: boolean; Replan?: boolean; }
interface PassageContract {
    Reset(): void;
    Control(ply: ZPServerPlayer, step: NavStep, state: MotionPhysics, now: number, policy: PassagePolicy): PassageControl | undefined;
}
export class BotPassageTraversal implements PassageContract {
    private approach: { Entity: GLuaEntity; Edge: string; Started: number; Progress: number; Distance: number } | undefined;
    Reset(): void { this.approach = undefined; }
    Control(ply: ZPServerPlayer, step: NavStep, state: MotionPhysics, now: number, policy: PassagePolicy): PassageControl | undefined {
        if (!step.Area || step.Ladder || state.Mode !== "ground" || step.Area.IsUnderwater()) { this.Reset(); return; }
        const source = step.Source ?? step.Area;
        if (Math.abs(source.ComputeAdjacentConnectionHeightChange(step.Area)) > 18) { this.Reset(); return; }
        const assessment = passages.inspect(ply, source, step.Area, state, policy,
            step.Passage?.From ?? (step.From === step.To ? ply.GetPos() : source.GetCenter()), step.Passage?.To ?? step.Position);
        if (!assessment) { delete step.Passage; this.Reset(); return; }
        if (!assessment.Allowed) { this.Reset(); return { Failed: true }; }
        const action = assessment.Action;
        if (!action) { delete step.Passage; this.Reset(); return; }
        if (action.Entity !== step.Passage?.Entity) { this.Reset(); return { Replan: true }; }
        step.Passage = action;
        const steering: BotSteering = { Jump: false, Duck: step.Area.HasAttributes(NAV_MESH_CROUCH), Use: false,
            Stuck: false, Obstruction: action.Entity, Controller: "breakable_passage" };
        // BotBreaker owns damage progress, attack input and its entity retry fence once the surface is in reach.
        if (visibleSurface(ply, action.Entity)) { this.Reset(); return { Steering: steering }; }
        const pos = ply.GetPos(), aim = action.Entity.NearestPoint(ply.EyePos());
        const distance = Math.sqrt(ply.EyePos().DistToSqr(aim)), edge = step.From + ">" + step.To;
        if (!this.approach || this.approach.Entity !== action.Entity || this.approach.Edge !== edge)
            this.approach = { Entity: action.Entity, Edge: edge, Started: now, Progress: now, Distance: distance };
        if (distance < this.approach.Distance - 8) { this.approach.Distance = distance; this.approach.Progress = now; }
        if (now - this.approach.Progress >= 8 || now - this.approach.Started >= 20) { this.Reset(); return { Failed: true }; }
        const dx = aim.x - pos.x, dy = aim.y - pos.y, length = Math.max(1, Math.sqrt(dx * dx + dy * dy));
        const clearance = state.Width / 2 + 8;
        const target = Vector(aim.x - dx / length * clearance, aim.y - dy / length * clearance, pos.z);
        const surface = movement.options(ply, target, state, false, false, steering.Duck, false, undefined, false, 80);
        let pick: typeof surface.Options[number] | undefined;
        for (const option of surface.Options) if (!pick || option.Preference > pick.Preference) pick = option;
        steering.Waypoint = target;
        if (surface.Blocker) steering.Blocker = surface.Blocker;
        if (pick) { steering.Pick = pick; steering.Position = pick.Position; steering.Duck = pick.Duck; }
        return { Steering: steering };
    }
}
