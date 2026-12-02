# Fire, frost and light grenades

The human extra-item shop offers fire, frost and light grenades alongside the
existing grenade items.

| Item ID | Price (ammo packs) | Weapon | Effect |
| --- | ---: | --- | --- |
| `ZPFireGrenade` | 10 | `zp_fire_grenade_thrower` | Ignite visible zombies within 240 Source units for six seconds, dealing 10 damage per second |
| `ZPFrostGrenade` | 10 | `zp_frost_grenade_thrower` | Freeze visible zombies within 240 Source units for four seconds |
| `ZPFlareGrenade` | 10 | `zp_flare_grenade_thrower` | Illuminate the surroundings for thirty seconds |

Each purchase equips the grenade and adds one throw, including while another
grenade of that kind is deployed. A successful server spawn with valid physics
spends one grenade on primary attack. The thrower is removed after its last use
unless another purchase refills it before the animation ends. Dead players,
zombies, frozen players and players outside an active round cannot throw. The
server allows up to 64 deployed elemental grenades at once and preserves stocked
grenades when a throw reaches that limit.

The weapon selector uses localized names and identifies fire with an orange flame,
frost with a blue snowflake and light with a yellow symbol. The equipped grenade also
shows the same symbol and name above the bottom-right HUD, including when fast
weapon switching bypasses the selector. The indicator disappears once the last
grenade is thrown or another weapon is selected. Panel geometry and colors follow
the active Classic, HL2, CS 1.6 or addon theme. The light grenade uses its localized
name in all 32 catalogs and retains the established item, weapon, entity and
localization identifiers. [Weapon selector](https://wiki.facepunch.com/gmod/WEAPON:DrawWeaponSelection)
and [equipped weapon HUD](https://wiki.facepunch.com/gmod/WEAPON:DrawHUD)

The projectiles directly inherit `zp_grenade_base` and leave `PhysicsCollide`
and `Arm` to that base. Right click cycles the same three activation modes as
the infection and antidote launchers. The default activates at impact. The other
modes start a five-second fuse on impact or at throw time. The server confirms
the selected mode with a localized popup and configures the spawned entity after
its base initializer. Impact modes require collision, and the base entity
controls the complete fuse duration.
Abandoned projectiles are removed after sixty seconds without detonating.

Red/orange, blue and warm yellow trails identify fire, frost and light grenades. An
emissive, model-shaped glow covers each projectile before activation. The trail
ends on activation. Fire and frost remove the projectile. The light grenade
keeps its physical model and warm glow and casts light from its current position
for thirty seconds after activation. The server replicates the end time and
clients renew a short-lived light while the projectile is active. [Garry's Mod
DynamicLight API](https://wiki.facepunch.com/gmod/Global.DynamicLight)

The server checks radius, visibility and the target's living zombie team before
applying fire or frost, including Nemesis. Neither grenade applies its status
to humans or props. Native fire uses a zero spread radius for visuals. A
server-owned one-second damage budget deals 10 damage per second for six seconds,
including the final tick. Native `entityflame` damage is suppressed for these
burns to avoid duplicate damage, and the tagged damage bypasses weapon/class
damage multipliers. Attribution and ordinary combat statistics still use the
living human thrower. Frost uses engine freezing, which blocks
movement, turning and attacks without overwriting class movement values. The
client draws a saturated blue coating, an enlarged emissive copy of the frozen
player's model and animated blue plasma ribbons while `ZPFrozenUntil` is active.
The shell copies the pose, skin, bodygroups and scale of the player's model.
A frozen Nemesis shows both the red role aura and the blue frost effect.

This follows the CS 1.6 / AMX Mod X visual reference: classic ZP used
`kRenderFxGlowShell` around the model and `TE_BEAMFOLLOW` for the separate trail,
as shown in the preserved [ZP 4.3 grenade code](https://forums.alliedmods.net/showthread.php?nojs=1&t=242977).
GMod recreates that model-shaped field with client-only duplicates. A textured
coating uses 80% of the configured alpha, followed by a bright additive shell
at 75-85%. Frozen zombies also use the animated ribbon and sprite renderer.
Projectile shells are 15% larger and frozen-player shells are 6% larger. Depth testing
keeps them behind geometry. Cached copies are released on effect removal, model
changes, loss of visibility, map cleanup, shutdown or client code reload.

Fire thaws grenade-owned frost, and frost extinguishes grenade-owned fire.
Repeated frost refreshes its expiry without losing the original freeze state.
Thawing preserves a freeze that existed before frost and an active round freeze.
Death, respawn, cure and infection clear the affected player's statuses.
Owner death, infection or disconnect removes deployed grenades. Invalid owners
also stop their ongoing burns. Round transitions and map cleanup remove statuses,
projectiles and trails. The service checks remaining lifetimes and burn damage
budgets every 0.1 seconds.

## Grenade base presentation API

Descendants can set `TrailColor` and `PlasmaColor` defaults on their entity table,
or call the following methods after the base initializer:

```lua
function ENT:Initialize()
    self.BaseClass.Initialize(self)
    self:SetTrailColor(Color(255, 90, 20))
    self:SetPlasmaColor(Color(255, 90, 20, 220))
end
```

`SetTrailColor(color)` creates or replaces the server-owned sprite trail.
`SetTrailColor(nil)` removes it; `GetTrailColor()` returns the server's current
configuration. `SetPlasmaColor(color)` replicates RGB and opacity from the server
using NW variables, and `GetPlasmaColor()` reads that configuration in either
realm. `SetPlasmaColor(nil)` disables plasma. Existing grenades remain uncolored
unless a descendant opts in. The base removes its trail and arming timer on
removal; descendants overriding `OnRemove` must preserve that cleanup when using
these features. Plasma renders with depth testing, without exposing projectiles
through walls. Glow rendering and light allocation run in the client realm.

The engine signatures are documented in
[Player:Crouching](https://wiki.facepunch.com/gmod/Player:Crouching),
[util.SpriteTrail](https://wiki.facepunch.com/gmod/util.SpriteTrail),
[Entity:Ignite](https://wiki.facepunch.com/gmod/Entity:Ignite) and
[Entity:SetNWVector](https://wiki.facepunch.com/gmod/Entity:SetNWVector).

## Validation

Run `npm run build` and `npm test`. Regressions cover repeat purchases, server validation,
projectile inheritance, all three base activation modes, fuse idempotency,
configurable effects, fixed burn DPS and attribution, overlapping freezes,
expiry, lifecycle cleanup, emissive glow passes, dynamic illumination,
distinct weapon selector icons, themed equipped indicators, Unicode name fitting,
the 32 localization catalogs and editor project diagnostics. These checks use
simulated GMod APIs. Actual flame damage, physics, animation, audio and lighting
still require a multiplayer test inside Garry's Mod.
