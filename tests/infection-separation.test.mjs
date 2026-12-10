import test from "node:test";
import { run } from "./helpers/lua-runtime.mjs";

const setup = `
GM={}; GAMEMODE=GM
SCREENFADE={IN=1}
MASK_PLAYERSOLID,COLLISION_GROUP_PLAYER_MOVEMENT=33636363,8
local callbacks, players, obstacles, sweeps = {}, {}, {}, {}
local tick=0.015
engine={TickInterval=function() return tick end}
timer.Simple=function(delay,callback) assert(delay==tick); callbacks[#callbacks+1]=callback end
local function nextTick()
    local ready=callbacks; callbacks={}
    for _,ply in ipairs(players) do ply.scale=ply.nextScale or ply.scale end
    for _,callback in ipairs(ready) do callback() end
end
function Vector(x,y,z)
    return {x=x,y=y,z=z,DistToSqr=function(self,other) return (self.x-other.x)^2+(self.y-other.y)^2+(self.z-other.z)^2 end}
end
function IsValid(value) return type(value)=="table" and not value.invalid end
local meta={}
function FindMetaTable() return meta end
function meta:Alive() return self.alive end
function meta:IsSolid() return self.solid end
function meta:InVehicle() return self.inVehicle end
function meta:OnGround() return self.grounded end
function meta:IsHuman() return self.team==TEAM_HUMANS end
function meta:IsZombie() return self.team==TEAM_ZOMBIES end
function meta:SetTeam(team) self.team=team end
function meta:IsPlayer() return true end
function meta:IsBot() return false end
function meta:GetZombieClass() return self.class end
function meta:GetPos() return self.pos end
function meta:SetPos(value) self.pos=value; self.moves=self.moves+1 end
function meta:SetModelScale(scale) self.nextScale=scale end
function meta:WorldSpaceAABB()
    local half,height=16*self.scale,(self.ducked and 36 or 72)*self.scale
    return Vector(self.pos.x-half,self.pos.y-half,self.pos.z),Vector(self.pos.x+half,self.pos.y+half,self.pos.z+height)
end
function meta:SteamID64() return tostring(self.id) end
function meta:TakeArmorDamage(amount) return amount end
function meta:GetDamageAmplifier() return 1 end
for _,name in ipairs({"GetNextZombieClass","GetActiveWeapon","StripWeapons","SetMaxHealth","SetHealth","SetWalkSpeed",
    "SetRunSpeed","SetCrouchedWalkSpeed","SetAuxGravity","SetMaxBreath","SetBreath","SetJumpPower","SetDamageAmplifier",
    "SetFootstep","FlashlightIsOn","AllowFlashlight","SetModel","SetupHands","SetMaxAbilityPower","SetAbilityPower",
    "ScreenFade","SetScreenFilter","AddFrags","AddDeaths","AddPoints","GiveAmmoPacks","TakeLastDamage"}) do meta[name]=function() end end
local function addPlayer(team,x,y,z)
    local ply=setmetatable({id=#players+1,team=team,pos=Vector(x,y or 0,z or 0),class={},scale=1,
        alive=true,solid=true,grounded=true,moves=0},{__index=meta})
    players[#players+1]=ply; return ply
end
local supports=function() return true end
util.IsInWorld=function() return true end
local function blocks(min,max,otherMin,otherMax)
    return min.x<otherMax.x and max.x>otherMin.x and min.y<otherMax.y and max.y>otherMin.y and min.z<otherMax.z and max.z>otherMin.z
end
util.TraceHull=function(trace)
    assert(trace.mask==MASK_PLAYERSOLID and trace.collisiongroup==COLLISION_GROUP_PLAYER_MOVEMENT)
    local from,dest,mins,maxs=trace.start,trace.endpos,trace.mins,trace.maxs
    if dest.z<from.z then
        return supports(from) and {Hit=true,HitNormal=Vector(0,0,1)} or {Hit=false}
    end
    sweeps[#sweeps+1]=trace
    local min=Vector(math.min(from.x,dest.x)+mins.x,math.min(from.y,dest.y)+mins.y,from.z+mins.z)
    local max=Vector(math.max(from.x,dest.x)+maxs.x,math.max(from.y,dest.y)+maxs.y,from.z+maxs.z)
    for _,box in ipairs(obstacles) do if blocks(min,max,box[1],box[2]) then return {Hit=true,HitWorld=true} end end
    for _,ply in ipairs(players) do
        if ply~=trace.filter[1] and ply~=trace.filter[2] and IsValid(ply) and ply:Alive() and blocks(min,max,ply:WorldSpaceAABB()) then
            return {Hit=true,Entity=ply}
        end
    end
    return {Hit=false}
end
player={GetAll=function() return players end}
RoundManager={IsRealisticMod=function() return true end,IsSpecialRound=function() return false end,LastHuman=function() return false end}
WeaponManager={GetWeaponMultiplier=function() return 1 end}
InfectionSounds={}
include("sv_player_infection.lua"); include("sv_infection_separation.lua")
include("sv_infectionmanager.lua"); include("sv_event_combat.lua")
local function infect(target,attacker)
    local inflictor={GetClass=function() return "zp_weapon_fists" end}
    local damage={amount=20,GetAttacker=function() return attacker end,GetInflictor=function() return inflictor end}
    function damage:GetDamage() return self.amount end
    function damage:SetDamage(amount) self.amount=amount end
    function damage:ScaleDamage(multiplier) self.amount=self.amount*multiplier end
    GM:EntityTakeDamage(target,damage)
    assert(target:IsZombie() and damage.amount==0)
end
`;

test("a melee infection separates overlapping collision bounds after the zombie class takes effect", () => run(setup + `
    local attacker=addPlayer(TEAM_ZOMBIES,0)
    local target=addPlayer(TEAM_HUMANS,32.5)
    target.class.Scale=1.1
    infect(target,attacker)
    assert(target.moves==0 and #callbacks==1)
    nextTick()
    assert(target.moves==1 and attacker.moves==0 and #sweeps==1)
    assert(math.abs(target.pos.x-34.6)<0.001 and target.pos.y==0 and target.pos.z==0)
    assert(sweeps[1].filter[1]==target and sweeps[1].filter[2]==attacker)
    nextTick(); assert(target.moves==1)
`));

test("infection preserves touching or already separated players, including crouched collision bounds", () => run(setup + `
    local attacker=addPlayer(TEAM_ZOMBIES,0)
    attacker.ducked=true
    local riding=addPlayer(TEAM_HUMANS,0,0,36)
    infect(riding,attacker)
    nextTick(); assert(riding.moves==0 and #sweeps==0)
    local target=addPlayer(TEAM_HUMANS,28)
    infect(target,attacker)
    attacker.pos=Vector(-50,0,0)
    nextTick(); assert(target.moves==0 and #sweeps==0)
`));

test("infection separation checks the whole path for walls and other players", () => run(setup + `
    local attacker=addPlayer(TEAM_ZOMBIES,0)
    local target=addPlayer(TEAM_HUMANS,28)
    addPlayer(TEAM_HUMANS,28,-50)
    obstacles={{Vector(46,-100,0),Vector(48,100,80)}}
    infect(target,attacker); nextTick()
    assert(target.moves==1 and target.pos.x==28 and target.pos.y==33 and attacker.moves==0)
    assert(#sweeps>=2 and sweeps[1].endpos.x==33)
`));

test("grounded infection separation requires floor support and stops when every direction is blocked", () => run(setup + `
    local attacker=addPlayer(TEAM_ZOMBIES,0)
    local target=addPlayer(TEAM_HUMANS,28)
    supports=function(position) return position.x<=28 end
    infect(target,attacker); nextTick()
    assert(target.moves==1 and target.pos.x==28 and math.abs(target.pos.y)==33)
    target.team=TEAM_HUMANS; target.pos=Vector(28,0,0)
    supports=function() return false end
    infect(target,attacker); nextTick()
    assert(target.moves==1 and target.pos.x==28 and target.pos.y==0)
`));

test("infection separation clears pending checks when either player changes life or the map is cleaned", () => run(setup + `
    local attacker=addPlayer(TEAM_ZOMBIES,0)
    local target=addPlayer(TEAM_HUMANS,28)
    for index,event in ipairs({"PlayerSpawn","PlayerDeath","PlayerDisconnected","ZPCureEvent","PostCleanupMap"}) do
        target.team=TEAM_HUMANS
        infect(target,attacker)
        hook.Run(event,index%2==0 and target or attacker)
        nextTick(); assert(target.moves==0 and #sweeps==0,event)
    end
`));
