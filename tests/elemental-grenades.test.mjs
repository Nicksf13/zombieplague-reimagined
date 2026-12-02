import test from "node:test";
import { run } from "./helpers/lua-runtime.mjs";
import { elementalSetup as setup } from "./helpers/elemental-grenades.mjs";

test("the three elemental items stack one grenade per purchase and enforce team and round rules", () => run(setup + `
    include("sv_extraitem_definition.lua")
    for _,kind in ipairs({"fire","frost","flare"}) do
        local item=include("extraitems/zp_"..kind.."_grenade.lua").default
        assert(item.Type==ITEM_HUMAN or item.Type==0)
        assert(item:CanBuy(human) and not item:CanBuy(zombie))
        round=0; assert(not item:CanBuy(human)); round=ROUND_PLAYING
        local class="zp_"..kind.."_grenade_thrower"
        assert(item:OnBuy(human) and human.selected==class and item:CanBuy(human))
        local weapon=human:GetWeapon(class)
        assert(item:OnBuy(human) and human:GetWeapon(class)==weapon and weapon:Clip1()==2)
        weapon:PrimaryAttack(); assert(weapon:Clip1()==1)
        assert(item:OnBuy(human) and weapon:Clip1()==2)
        weapon:PrimaryAttack(); assert(weapon:Clip1()==1 and #deferred==0)
    end
    assert(#projectiles==6)
`));

test("the thrower cycles all grenade-base modes and the base alone decides when to explode", () => run(setup + `
    zombie.position=Vector(100,0,0)
    for _,kind in ipairs({"fire","frost","flare"}) do
        local weapon=newWeapon(human,kind)
        assert(weapon.ProjectileMode==EXPLODE_ON_HIT_MODE and weapon.ProjectileDelay==5)
        weapon:SecondaryAttack(); assert(weapon.ProjectileMode==ARM_ON_HIT_MODE)
        local notice=modeNotices[#modeNotices]
        assert(notice[1]==human and notice[2].Phrase=="zombieplague.zpgrenadearmonhit" and notice[2].Arguments[1]==5)
        weapon:PrimaryAttack(); local grenade=projectiles[#projectiles]
        assert(grenade.Base=="zp_grenade_base" and grenade.Mode==ARM_ON_HIT_MODE and not grenade.Armed)
        grenade:PhysicsCollide({},{}); assert(grenade.Armed and timers[grenade.Timer][1]==5)
        hook.Run("ZPEndRound")
        weapon=newWeapon(human,kind); weapon:SecondaryAttack(); weapon:SecondaryAttack()
        assert(weapon.ProjectileMode==TIME_MODE)
        assert(modeNotices[#modeNotices][2].Phrase=="zombieplague.zpgrenadetimemode")
        weapon:PrimaryAttack(); grenade=projectiles[#projectiles]
        assert(grenade.Mode==TIME_MODE and grenade.Armed and timers[grenade.Timer][1]==5)
        local timerID=grenade.Timer; grenade:PhysicsCollide({},{}); assert(grenade.Timer==timerID and not grenade.removed)
        hook.Run("ZPEndRound")
        weapon=newWeapon(human,kind)
        weapon:SecondaryAttack(); weapon:SecondaryAttack(); weapon:SecondaryAttack()
        assert(weapon.ProjectileMode==EXPLODE_ON_HIT_MODE)
        assert(modeNotices[#modeNotices][2].Phrase=="zombieplague.zpgrenadeexplodeonhit")
        weapon:PrimaryAttack(); grenade=projectiles[#projectiles]
        assert(not grenade.Armed); grenade:PhysicsCollide({},{})
        assert(kind=="flare" and grenade.nw.ZPLightUntil==now+30 or kind~="flare" and grenade.removed)
        hook.Run("ZPEndRound")
    end
`));

test("fire deals exactly 10 damage each second for six seconds, without native or weapon damage multipliers", () => run(setup + `
    include("sv_event_combat.lua")
    function human:GetDamageAmplifier() error("Burn DPS must not depend on class damage multipliers") end
    function human:GetActiveWeapon() error("Burn DPS must not depend on the currently equipped weapon") end
    zombie.position=Vector(100,0,0)
    local grenade=launch("fire"); detonate(grenade); local started=now
    local native=DamageInfo(); native:SetDamage(1); native:SetDamageType(DMG_BURN)
    native:SetInflictor({GetClass=function() return "entityflame" end})
    zombie:TakeDamageInfo(native); assert(not zombie.damage)
    advance(started+0.9); assert(not zombie.damage)
    for second=1,6 do
        advance(started+second); assert(zombie.damage==10*second and human.dealt==10*second)
    end
    assert(not zombie.burning)
    advance(started+9); assert(zombie.damage==60)
`));

test("repurchasing a spent elemental grenade before its throw animation ends keeps the new round", () => run(setup + `
    local grenade,weapon=launch("flare")
    assert(weapon:Clip1()==0 and #deferred==1)
    assert(ZPElementalGrenades:Give(human,"flare"))
    deferred[1](); assert(not weapon.removed and weapon:Clip1()==1)
    weapon:PrimaryAttack(); assert(#projectiles==2 and not grenade.removed and weapon:Clip1()==0)
    deferred[2](); assert(weapon.removed)
`));

test("grenades inherit configurable trails and plasma, arm only once, and consume one weapon", () => run(setup + `
    local grenade,weapon=launch("fire",nil,ARM_ON_HIT_MODE)
    assert(grenade.Base=="zp_grenade_base" and grenade:GetTrailColor().r==255)
    assert(grenade:GetPlasmaColor().g==32 and grenade.nw.ZPGrenadePlasma.x==255)
    assert(grenade.velocity.x==710 and grenade.velocity.z==120 and weapon.consumed==1)
    assert(ZPElementalGrenades:CanBuy(human,"fire") and ZPElementalGrenades:CanBuy(human,"frost"))
    grenade:PhysicsCollide({},{}); local id=grenade.Timer
    grenade:PhysicsCollide({},{}); assert(grenade.Timer==id and timers[id][1]==5)
    local trail=grenade.Trail
    grenade:SetTrailColor(Color(1,2,3)); assert(trail.removed and grenade.Trail.color.g==2)
    grenade:SetPlasmaColor(nil); assert(grenade:GetPlasmaColor()==nil and grenade.nw.ZPGrenadePlasmaAlpha==0)
    grenade:SetPlasmaColor(Color(10,20,30,100)); assert(grenade:GetPlasmaColor().a==100)
    grenade:Remove(); assert(grenade.Trail.removed and not timers[id])
    weapon:PrimaryAttack(); assert(#projectiles==1)
    deferred[1](); assert(weapon.removed)
`));

test("fire ignites only visible nearby zombies without spreading and attributes burn damage to the thrower", () => run(setup + `
    local grenade=launch("fire")
    zombie.position=Vector(100,0,0)
    local hidden=extraZombie(100); hidden.blocked=true
    local far=extraZombie(1000)
    detonate(grenade)
    assert(grenade.removed and zombie.burning==6 and zombie.spread==0)
    assert(not human.burning and not friend.burning and not hidden.burning and not far.burning)
    local damage=DamageInfo(); damage:SetDamageType(DMG_BURN)
    damage:SetInflictor({GetClass=function() return "entityflame" end})
    assert(hooks.EntityTakeDamage.ZPElementalGrenadeBurn(zombie,damage)==true,"Do not add weak native ticks on top of the DPS budget")
    advance(now+1); assert(zombie.damage==10)
    human.team=TEAM_ZOMBIES
    assert(hooks.EntityTakeDamage.ZPElementalGrenadeBurn(zombie,damage)==true and not zombie.burning)
`));

test("frost refreshes its duration, extinguishes fire, and preserves preexisting and round freezes", () => run(setup + `
    zombie.position=Vector(100,0,0)
    local fire=launch("fire"); detonate(fire); assert(zombie.burning)
    local frost=launch("frost"); detonate(frost)
    assert(zombie.frozen and not zombie.burning and zombie.nw.ZPFrozenUntil==now+4)
    local expiry=zombie.nw.ZPFrozenUntil
    advance(expiry-1)
    local nextFrost=newWeapon(human,"frost"); nextFrost:PrimaryAttack(); detonate(projectiles[#projectiles])
    assert(zombie.nw.ZPFrozenUntil>expiry)
    advance(expiry); assert(zombie.frozen)
    advance(zombie.nw.ZPFrozenUntil); assert(not zombie.frozen and zombie.nw.ZPFrozenUntil==0)
    zombie.frozen=true
    newWeapon(human,"frost"):PrimaryAttack(); detonate(projectiles[#projectiles])
    advance(zombie.nw.ZPFrozenUntil); assert(zombie.frozen,"Preserve a freeze owned by another system")
    zombie.frozen=false
    newWeapon(human,"frost"):PrimaryAttack(); detonate(projectiles[#projectiles])
    RoundManager.FreezeTimeActive=true
    advance(zombie.nw.ZPFrozenUntil); assert(zombie.frozen,"Round freeze must survive frost expiry")
`));

test("the light grenade stays visible and illuminates for thirty seconds from its first activation", () => run(setup + `
    local grenade=launch("flare"); local trail=grenade.Trail
    assert(not grenade.nw.ZPLightUntil)
    detonate(grenade)
    assert(grenade.model=="models/weapons/w_grenade.mdl" and not grenade.removed and trail.removed)
    assert(grenade:GetPlasmaColor().g==210 and #projectiles==1)
    assert(#explosions==0 and not zombie.burning and not zombie.frozen)
    local expiry=now+30
    advance(now+1); detonate(grenade); assert(grenade.nw.ZPLightUntil==expiry)
    advance(expiry-0.1); assert(not grenade.removed)
    advance(expiry); assert(grenade.removed)
`));

test("obstructed launches, invalid physics, frozen owners and prediction cannot consume ammunition", () => run(setup + `
    local weapon=newWeapon(human,"fire")
    blocked=true; weapon:PrimaryAttack(); assert(not weapon.consumed and #projectiles==0)
    blocked=false; createFailure=true; weapon:PrimaryAttack(); assert(not weapon.consumed)
    createFailure=false; badPhysics=true; weapon:PrimaryAttack(); assert(not weapon.consumed and projectiles[1].removed)
    badPhysics=false; human.frozen=true; weapon:PrimaryAttack(); assert(not weapon.consumed)
    human.frozen=false; IsFirstTimePredicted=function() return false end
    weapon:PrimaryAttack(); assert(not weapon.consumed)
    IsFirstTimePredicted=function() return true end
    CLIENT,SERVER=true,false; weapon:PrimaryAttack(); assert(not weapon.consumed and #projectiles==1)
    weapon:SecondaryAttack()
    assert(weapon.ProjectileMode==EXPLODE_ON_HIT_MODE and weapon.nextMode==now+0.3 and #modeNotices==0)
`));

test("impact grenades wait for actual contact and abandoned projectiles expire without a fabricated explosion", () => run(setup + `
    zombie.position=Vector(100,0,0)
    local grenade=launch("fire"); advance(now+3)
    assert(not grenade.removed and not zombie.burning)
    local flare=launch("flare"); human.removed=true
    advance(now+0.1); assert(flare.removed and grenade.removed and not zombie.burning)
`));

test("death, cure, spawn, disconnect and map/round cleanup remove owned status effects and projectiles", () => run(setup + `
    zombie.position=Vector(100,0,0)
    for _,event in ipairs({"PlayerDeath","ZPCureEvent","PlayerSpawn","PlayerDisconnected","ZPInfectionEvent"}) do
        newWeapon(human,"frost"):PrimaryAttack(); detonate(projectiles[#projectiles]); assert(zombie.frozen)
        hook.Run(event,zombie); assert(not zombie.frozen and zombie.nw.ZPFrozenUntil==0)
    end
    for _,event in ipairs({"ZPEndRound","PreCleanupMap","ZPPrePreparingRound"}) do
        newWeapon(human,"fire"):PrimaryAttack(); detonate(projectiles[#projectiles])
        newWeapon(human,"frost"):PrimaryAttack(); detonate(projectiles[#projectiles])
        local flare=newWeapon(human,"flare"); flare:PrimaryAttack(); local entity=projectiles[#projectiles]
        hook.Run(event); assert(not zombie.frozen and not zombie.burning and entity.removed)
    end
`));
