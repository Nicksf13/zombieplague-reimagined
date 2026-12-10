export {};

const maxSeparation = 64;
const pending = new Map<ZPServerPlayer, { Attacker: ZPServerPlayer }>();

function canSeparate(this: void, ply: ZPServerPlayer): boolean {
    return IsValid(ply) && ply.Alive() && ply.IsSolid() && !ply.InVehicle();
}

function separate(this: void, target: ZPServerPlayer, attacker: ZPServerPlayer): void {
    const [targetMin, targetMax] = target.WorldSpaceAABB();
    const [attackerMin, attackerMax] = attacker.WorldSpaceAABB();
    if (targetMin.x >= attackerMax.x || targetMax.x <= attackerMin.x ||
        targetMin.y >= attackerMax.y || targetMax.y <= attackerMin.y ||
        targetMin.z >= attackerMax.z || targetMax.z <= attackerMin.z) return;

    const origin = target.GetPos();
    const mins = Vector(targetMin.x - origin.x, targetMin.y - origin.y, targetMin.z - origin.z);
    const maxs = Vector(targetMax.x - origin.x, targetMax.y - origin.y, targetMax.z - origin.z);
    const candidates = [
        Vector(origin.x + attackerMin.x - targetMax.x - 1, origin.y, origin.z),
        Vector(origin.x + attackerMax.x - targetMin.x + 1, origin.y, origin.z),
        Vector(origin.x, origin.y + attackerMin.y - targetMax.y - 1, origin.z),
        Vector(origin.x, origin.y + attackerMax.y - targetMin.y + 1, origin.z),
    ].sort((a, b) => origin.DistToSqr(a) - origin.DistToSqr(b));

    const grounded = target.OnGround();
    // Each destination clears the attacker by a unit. Ignore that body for the
    // sweep so starting inside it does not hide walls, props, or other players.
    const trace = (start: GLuaVector, endpos: GLuaVector): GLuaTrace => util.TraceHull({
        start, endpos, mins, maxs, filter: [target, attacker], mask: MASK_PLAYERSOLID,
        collisiongroup: COLLISION_GROUP_PLAYER_MOVEMENT,
    });
    for (const position of candidates) {
        if (origin.DistToSqr(position) > maxSeparation * maxSeparation) break;
        if (!util.IsInWorld(position)) continue;
        const path = trace(origin, position);
        if (path.Hit || path.StartSolid || path.AllSolid) continue;
        if (grounded) {
            const floor = trace(position, Vector(position.x, position.y, position.z - 18));
            if (!floor.Hit || floor.StartSolid || floor.AllSolid || (floor.HitNormal?.z ?? 0) < 0.7 ||
                (IsValid(floor.Entity) && floor.Entity.IsPlayer())) continue;
        }
        target.SetPos(position);
        return;
    }
}

function cancel(this: void, ply: ZPServerPlayer): void {
    for (const [target, request] of pending)
        if (target === ply || request.Attacker === ply) pending.delete(target);
}

const hookID = "ZPInfectionSeparation";
hook.Add("ZPInfectionEvent", hookID, (target, attacker) => {
    if (target === attacker) return;
    const request = { Attacker: attacker };
    pending.set(target, request);
    // Combat conversion changes the live player's hull in place. Check the
    // published bounds after the damage event and its role changes finish.
    timer.Simple(engine.TickInterval(), () => {
        if (pending.get(target) !== request) return;
        pending.delete(target);
        if (canSeparate(target) && canSeparate(attacker) && target.IsZombie()) separate(target, attacker);
    });
});
hook.Add("PlayerSpawn", hookID, cancel);
hook.Add("PlayerDeath", hookID, cancel);
hook.Add("PlayerDisconnected", hookID, cancel);
hook.Add("ZPCureEvent", hookID, cancel);
hook.Add("PostCleanupMap", hookID, () => pending.clear());
