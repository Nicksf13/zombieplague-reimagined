import { radarServerSetup } from "./radar.mjs";

export const elementalSetup = radarServerSetup + `
SERVER,CLIENT=true,false
GM={}; GAMEMODE=GM
ITEM_HUMAN,ITEM_ZOMBIE=0,1
SOLID_VPHYSICS,MOVETYPE_VPHYSICS,MASK_SHOT_HULL=1,2,3
ACT_VM_THROW,PLAYER_ATTACK1,DMG_BURN=4,5,8
IsValid=function(value) return type(value)=="table" and not value.removed end
IsFirstTimePredicted=function() return true end
local deferred,projectiles,trails,explosions,modeNotices={},{},{},{},{}
local blocked,badPhysics,createFailure=false,false,false
function SendPopupMessage(owner,message) modeNotices[#modeNotices+1]={owner,message} end
function SendSound() end
function DamageInfo()
    local damage={amount=0,custom=0}
    function damage:SetDamage(value) self.amount=value end
    function damage:GetDamage() return self.amount end
    function damage:ScaleDamage(value) self.amount=self.amount*value end
    function damage:SetDamageType(value) self.kind=value end
    function damage:IsDamageType(value) return self.kind==value end
    function damage:SetDamageCustom(value) self.custom=value end
    function damage:GetDamageCustom() return self.custom end
    function damage:SetAttacker(value) self.attacker=value end
    function damage:GetAttacker() return self.attacker end
    function damage:SetInflictor(value) self.inflictor=value end
    function damage:GetInflictor() return self.inflictor end
    return damage
end
timer.Simple=function(_,callback) deferred[#deferred+1]=callback end
timer.Remove=function(name) timers[name]=nil end
util.TraceHull=function(options) return {HitPos=options.endpos,StartSolid=blocked} end
util.SpriteTrail=function(entity,attachment,color,additive,startWidth,endWidth,lifetime,resolution,texture)
    local trail={entity=entity,color=color,texture=texture}
    function trail:Remove() self.removed=true end
    trails[#trails+1]=trail; return trail
end
ParticleEffectManager={EmitExplosion=function(_,count,color,pos) explosions[#explosions+1]={Color=color,Pos=pos} end}
local function prepare(ply)
    ply.held={}; ply.nw={}
    function ply:IsHuman() return self.team==TEAM_HUMANS end
    function ply:IsFrozen() return self.frozen==true end
    function ply:Freeze(value) self.frozen=value end
    function ply:GetAimVector() return Vector(1,0,0) end
    function ply:EyePos() return Vector(self.position.x,self.position.y,self.position.z+64) end
    function ply:GetVelocity() return Vector(10,0,0) end
    function ply:SetAnimation(value) self.animation=value end
    function ply:GetWeapon(class) return self.held[class] end
    function ply:SelectWeapon(class) self.selected=class end
    function ply:SetNWFloat(key,value) self.nw[key]=value end
    function ply:Ignite(duration,radius) self.burning=duration; self.spread=radius end
    function ply:Extinguish() self.burning=nil end
    function ply:GetClass() return "player" end
    function ply:AddTotalDamage(value) self.dealt=(self.dealt or 0)+value end
    function ply:TakeDamageInfo(damage)
        if hooks.EntityTakeDamage.ZPElementalGrenadeBurn(self,damage) then return end
        hook.Call("ZPDamageAttackerIsPlayer",GM,damage:GetAttacker(),self,damage)
        self.damage=(self.damage or 0)+damage:GetDamage()
    end
    return ply
end
prepare(human); prepare(zombie); prepare(friend)
local function extraZombie(x) return prepare(newPlayer(#players+1,TEAM_ZOMBIES,x)) end
function RoundManager:GetAliveZombies()
    local result={}; for _,ply in ipairs(players) do if ply:IsZombie() and ply:Alive() then result[#result+1]=ply end end
    return result
end
local entityEngine={}
function entityEngine:EntIndex() assert(not self.removed); return self.id end
function entityEngine:SetOwner(owner) self.owner=owner end
function entityEngine:GetOwner() return self.owner end
function entityEngine:SetPos(pos) self.position=pos end
function entityEngine:GetPos() return self.position end
function entityEngine:SetModel(model) self.model=model end
function entityEngine:PhysicsInit() end
function entityEngine:SetMoveType(value) self.moveType=value end
function entityEngine:SetSolid(value) self.solid=value end
function entityEngine:PhysWake() end
function entityEngine:EmitSound(sound) self.sounds[#self.sounds+1]=sound end
function entityEngine:StopSound(sound) self.stopped=sound end
function entityEngine:SetNWFloat(key,value) self.nw[key]=value end
function entityEngine:GetNWFloat(key,fallback) return self.nw[key] or fallback or 0 end
function entityEngine:SetNWVector(key,value) self.nw[key]=value end
function entityEngine:GetNWVector(key,fallback) return self.nw[key] or fallback or Vector(0,0,0) end
function entityEngine:Visible(other) return not other.blocked end
function entityEngine:GetPhysicsObject()
    if badPhysics then return nil end
    return {SetVelocity=function(_,velocity) self.velocity=velocity end}
end
function entityEngine:Spawn() self:Initialize() end
function entityEngine:Remove()
    if self.removed then return end
    if self.OnRemove then self:OnRemove() end
    self.removed=true
end
ENT=setmetatable({},{__index=entityEngine})
include("zombieplague/entities/entities/zp_grenade_base.lua")
local base,definitions=ENT,{}
-- Registration order must not require the base constants at file evaluation time.
local savedMode=ARM_ON_HIT_MODE; ARM_ON_HIT_MODE=nil
for _,kind in ipairs({"fire","frost","flare"}) do
    ENT=setmetatable({BaseClass=base},{__index=base})
    include("zombieplague/entities/entities/zp_"..kind.."_grenade.lua")
    definitions["zp_"..kind.."_grenade"]=ENT
end
ARM_ON_HIT_MODE=savedMode
ents={Create=function(class)
    if createFailure then return nil end
    local entity=setmetatable({id=200+#projectiles,sounds={},nw={}},{__index=assert(definitions[class])})
    projectiles[#projectiles+1]=entity; return entity
end}
local weaponEngine={}
function weaponEngine:GetOwner() return self.Owner end
function weaponEngine:Clip1() return self.clip end
function weaponEngine:SetClip1(count) self.clip=count end
function weaponEngine:CanPrimaryAttack() return self.clip>0 end
function weaponEngine:TakePrimaryAmmo(count) self.clip=self.clip-count; self.consumed=(self.consumed or 0)+count end
function weaponEngine:SetNextPrimaryFire(value) self.nextShot=value end
function weaponEngine:SetNextSecondaryFire(value) self.nextMode=value end
function weaponEngine:SendWeaponAnim(value) self.animation=value end
function weaponEngine:SetHoldType(value) self.hold=value end
function weaponEngine:EmitSound(value) self.sound=value end
function weaponEngine:Remove()
    self.removed=true
    if self.Owner.held[self.class]==self then self.Owner.held[self.class]=nil end
end
local function newWeapon(ply,kind)
    local class="zp_"..kind.."_grenade_thrower"
    SWEP=setmetatable({Primary={},Secondary={},Owner=ply,class=class,clip=1},{__index=weaponEngine})
    include("zombieplague/entities/weapons/"..class..".lua")
    SWEP:Initialize(); ply.held[class]=SWEP; return SWEP
end
for _,ply in ipairs(players) do
    function ply:Give(class) return newWeapon(self,assert(class:match("^zp_(.+)_grenade_thrower$"))) end
end
include("sv_elemental_grenades.lua")
local function advance(time) now=time; timers.ZPElementalGrenades[2]() end
local function launch(kind,owner,mode)
    owner=owner or human
    ZPElementalGrenades:Give(owner,kind)
    local weapon=owner.held["zp_"..kind.."_grenade_thrower"]
    if mode~=nil then weapon.ProjectileMode=mode end
    weapon:PrimaryAttack(); return projectiles[#projectiles],weapon
end
local function detonate(entity)
    entity:PhysicsCollide({},{})
    if not entity.removed and entity.Timer and timers[entity.Timer] then
        local entry=timers[entity.Timer]; now=now+entry[1]; entry[2]()
    end
end
`;
