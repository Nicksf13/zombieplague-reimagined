# Clearing destructible route obstructions

Bots can attack a nearby destructible wall or prop that blocks their current
navigation step. Previously the navigator only issued use input for doors;
other obstructions went through ordinary avoidance and recovery.

The navigator supplies an entity hit by its obstruction hull trace. `BotBreaker`
accepts `func_breakable`, `func_breakable_surf`, `prop_physics`,
`prop_physics_multiplayer` and `prop_dynamic` only when they have positive finite
health and `m_takedamage == 2`. Unbreakable-glass brush material is excluded.
The [engine breakable implementation](https://github.com/ValveSoftware/source-sdk-2013/blob/master/src/game/server/func_break.cpp)
uses that damage field to distinguish ordinary damage from trigger-only objects.
The field is read through [Entity:GetInternalVariable](https://wiki.facepunch.com/gmod/Entity:GetInternalVariable).
Unsupported addon entities and surfaces without positive health remain ordinary
obstacles. This behavior does not make solid world geometry destructible.

Only an exposed surface within 96 units of the bot's eyes qualifies. The surface
and intervening collision are checked again for every command, so a teammate
stepping into the line suppresses attacks. Visible enemy combat, recent incoming
damage, water, airborne traversal, cooperative boosts and traffic control take
priority. Frozen, disabled and inactive-round command gates still apply.

Zombies use their equipped melee weapon and approach only to its validated reach,
with slow movement subject to the existing collision and ground-support checks.
Humans use their normal equipped weapon, switching/reloading and ammunition gates.
Normal aim alignment, acquisition delay and alternating primary-attack presses
remain active. The bot never removes the entity, invokes its break input, changes
its health, grants ammunition or deals damage directly. The weapon and engine
decide whether an attack actually damages or destroys it.

Actual health reduction renews a four-second progress deadline. Four seconds
without damage, or twenty seconds total, abandon the attempt and impose a
twenty-second entity retry fence (at most sixteen retained exclusions per bot).
This bounds attempts against damage filters or unsuitable weapons. Lifecycle
resets discard temporary attempts and exclusions. A destroyed or cleared obstacle
ends the action on the next plan and ordinary navigation resumes.

## Planning transient passages

The pathfinder also recognizes flat walking connections involving
[`NAV_MESH_TRANSIENT`](https://wiki.facepunch.com/gmod/Enums/NAV_MESH) areas.
Mark the relevant areas with `nav_transient` while editing the mesh, then save
the mesh with `nav_save`. Existing unmarked local obstruction detection remains
available. The attribute signals a changing passage; it does not identify a
particular action or make an entity destructible.

For these connections, a crouched player-hull sweep identifies a single
destructible obstruction between the area centers. A second predictive sweep,
with that entity filtered out, must be clear. Ground samples at most 48 units
apart must still find supported, reasonably level floor with the same filter.
This does not remove or modify anything in the world. Other players are ignored
only during this map-geometry assessment; normal movement and attack checks
still include them. Probes cover at most 512 units and an 18-unit elevation
change, with at most 32 connection assessments per search. If this budget is
exhausted, the bot can follow a partial route and continue from its frontier.

A verified obstruction becomes an explicit prerequisite attached to the route
step. The route cost adds `walkSpeed * clamp(1 + health / 40, 2, 20)` so a cheaper
detour can win. These seconds are a bounded planning estimate, not an estimate
of actual addon weapon damage. The cost disappears once the passage is clear.
A blocked transient destination can be considered, and same-area destinations
receive the same inspection. Lua blocks, `func_nav_blocker` blocks and closed
prop-door blocks remain authoritative. Unknown obstacles, additional walls,
unsupported floor and damage-trigger-only entities cannot qualify.

`BotPassageTraversal` approaches the surface using validated movement options,
then hands control to `BotBreaker` within its existing 96-unit observation range.
Eight seconds without approach progress, or twenty seconds approaching in total,
reject the connection for twenty seconds. Damage-attempt exclusions also feed
back into planning, allowing the next search to select a detour. Resetting the
bot clears temporary passage state. Route changes preserve the original goal.
Approaching and breaking cancel pending movement credit and are recorded as
controller interventions, rather than movement or combat learning successes.

The current connection is physically rechecked while following it. A newly
identified obstruction triggers another route search to compare its cost.
Destruction alone does not confirm success: the sweep and floor checks must pass before
ordinary navigation resumes. A physically clear transient passage can be used
while the engine's transient blocked status catches up; the code never calls
`MarkAsUnblocked` or changes navigation attributes. Cooperative boost approach
validation, boost execution and navigation benchmarks require passages that do
not need breaking. Pre-round exploration, visible enemy combat and recent
incoming damage also disable planned breaking.

This stage handles one automatically identified breakable per connection.
Button-to-door associations and multi-action sequences still require a separate
map annotation contract and are not inferred from `transient`. The navmesh must
already contain the required connection; this behavior does not create areas or
connections, and steep, water and ladder traversal retain their existing rules.

## Execution and validation

The destination remains unchanged, including an active shelter visit. Temporary
breaking explicitly substitutes motion/tactical execution, cancels pending movement
credit, and does not count as a combat success or a learned movement outcome.
Recordings include the current `Breakable` entity index; activity exports include
`Breakable:started`. Both are diagnostics rather than rewards.

Local Lua simulations cover detection, native attack input, actual melee reach,
human reload handling, indestructible/trigger-only objects, aim/reaction, friendly
blocking, progress timeouts, shelter preservation and resuming after destruction.
In GMod, verify actual breakable materials, damage filters, weapon animations,
near-surface collision and team traffic on the target maps. The NavMesh still
needs a usable connection through the passage; breaking does not create one.

Additional local simulations cover transient blocked areas and destinations,
same-area prerequisites, route costs and detours, explicit blockers, predictive
clearance and floor validation, approach timeouts, damage retry feedback, native
controller attack input, and resuming after a verified physical opening. In GMod,
also check `nav_transient` placement, real nav area centers, native blocked-state
update delays, and the route choice between a destructible passage and a detour.
