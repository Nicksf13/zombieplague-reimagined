import type { MotionPhysics } from "./sv_bot_motion_physics";
const { breakable } = include("sv_bot_breakables.lua") as typeof import("./sv_bot_breakables");
export interface BreakablePassage { Entity: GLuaEntity; From: GLuaVector; To: GLuaVector; Seconds: number; }
export interface PassagePolicy {
    AllowBreaking?: boolean;
    CanBreak?: (this: void, entity: GLuaEntity) => boolean;
}
export interface PassageAssessment { Allowed: boolean; Action?: BreakablePassage; }
export function transient(area: GLuaNavArea): boolean { return area.HasAttributes(NAV_MESH_TRANSIENT); }
export function explicitBlock(area: GLuaNavArea): boolean {
    return area.HasAttributes(NAV_MESH_BLOCKED_LUA) || area.HasAttributes(NAV_MESH_NAV_BLOCKER) ||
        area.HasAttributes(NAV_MESH_BLOCKED_PROPDOOR);
}
/** Inspect map geometry only. Players still participate in command-time collision and attack checks. */
export function assess(ply: ZPServerPlayer, from: GLuaVector, to: GLuaVector, policy: PassagePolicy = {}): PassageAssessment {
    const distance = Math.sqrt(from.DistToSqr(to));
    if (!Number.isFinite(distance) || distance > 512 || Math.abs(to.z - from.z) > 18) return { Allowed: false };
    const filter: GLuaEntity[] = [...player.GetAll() as ZPServerPlayer[], ply];
    const [mins, maxs] = ply.GetHullDuck();
    const start = Vector(from.x, from.y, from.z + 4), endpos = Vector(to.x, to.y, to.z + 4);
    const sweep = (): GLuaTrace => util.TraceHull({ start, endpos, filter, mask: MASK_PLAYERSOLID, mins, maxs });
    const trace = sweep();
    let action: BreakablePassage | undefined;
    if (trace.Hit || trace.StartSolid || trace.AllSolid) {
        const entity = trace.Entity;
        if (policy.AllowBreaking === false || trace.HitWorld || !breakable(entity) || policy.CanBreak?.(entity) === false) return { Allowed: false };
        filter.push(entity);
        const cleared = sweep();
        if (cleared.Hit || cleared.StartSolid || cleared.AllSolid) return { Allowed: false };
        // A bounded planning penalty, not a promise about an addon's actual weapon damage.
        action = { Entity: entity, From: from, To: to, Seconds: Math.max(2, Math.min(20, 1 + entity.Health() / 40)) };
    }
    // Removing the candidate must leave a supported passage, not a hole where the floor used to be.
    const samples = Math.max(1, Math.ceil(distance / 48));
    for (let index = 0; index <= samples; index++) {
        const fraction = index / samples, x = from.x + (to.x - from.x) * fraction, y = from.y + (to.y - from.y) * fraction;
        const z = from.z + (to.z - from.z) * fraction;
        const ground = util.TraceLine({ start: Vector(x, y, z + 18), endpos: Vector(x, y, z - 24), filter, mask: MASK_PLAYERSOLID });
        if (!ground.Hit || ground.StartSolid || ground.AllSolid || Math.abs(ground.HitPos.z - z) > 24 ||
            (ground.HitNormal && ground.HitNormal.z < 0.7)) return { Allowed: false };
    }
    return action ? { Allowed: true, Action: action } : { Allowed: true };
}
/** Only flat walking connections may replace a transient engine block with a verified physical passage. */
export function inspect(ply: ZPServerPlayer, source: GLuaNavArea, area: GLuaNavArea, state: MotionPhysics,
    policy: PassagePolicy = {}, origin = source.GetCenter(), destination = area.GetCenter()): PassageAssessment | undefined {
    if (!transient(source) && !transient(area)) return;
    if (explicitBlock(source) || explicitBlock(area)) return { Allowed: false };
    if (state.Mode !== "ground" || source.IsUnderwater() || area.IsUnderwater()) return { Allowed: false };
    if (area.IsBlocked(-2) && !transient(area)) return { Allowed: false };
    return assess(ply, origin, destination, policy);
}
