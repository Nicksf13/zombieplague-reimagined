import { botSetup } from "./adaptive-bots.mjs";

export const passageSetup = botSetup + `
local barriers={}
local floorAt=function() return true end
local function newBarrier(x,health)
    local entity={x=x,y=0,halfY=72,health=health or 100,class="func_breakable",damageMode=2}
    function entity:EntIndex() return 90 end
    function entity:GetClass() return self.class end
    function entity:IsPlayer() return false end
    function entity:Health() return self.health end
    function entity:GetInternalVariable(name) return name=="m_takedamage" and self.damageMode or self.material end
    function entity:NearestPoint(p) return Vector(math.max(self.x-4,math.min(self.x+4,p.x)),math.max(-self.halfY,math.min(self.halfY,p.y)),math.max(0,math.min(96,p.z))) end
    function entity:Remove() error("navigation must not remove geometry") end
    function entity:TakeDamageInfo() error("navigation must attack through player commands") end
    barriers[#barriers+1]=entity; return entity
end
local function ignored(filter,entity)
    if filter==entity then return true end
    if type(filter)=="table" then for _,other in ipairs(filter) do if other==entity then return true end end end
    return false
end
local function collision(options)
    local best,hit
    for _,entity in ipairs(barriers) do
        if not entity.invalid and not ignored(options.filter,entity) then
            local lo,hi=0,1
            local low={x=entity.x-4,y=-entity.halfY,z=0}
            local high={x=entity.x+4,y=entity.halfY,z=96}
            for _,axis in ipairs({"x","y","z"}) do
                local origin,delta=options.start[axis],options.endpos[axis]-options.start[axis]
                local minimum=low[axis]-(options.maxs and options.maxs[axis] or 0)
                local maximum=high[axis]-(options.mins and options.mins[axis] or 0)
                if math.abs(delta)<0.001 then
                    if origin<minimum or origin>maximum then lo,hi=2,-1 end
                else
                    local a,b=(minimum-origin)/delta,(maximum-origin)/delta
                    lo,hi=math.max(lo,math.min(a,b)),math.min(hi,math.max(a,b))
                end
            end
            if lo<=hi and (not best or lo<best) then best,hit=lo,entity end
        end
    end
    if not hit then return {Hit=false,Entity=emptyEntity,HitPos=options.endpos} end
    local a,b=options.start,options.endpos
    return {Hit=true,Entity=hit,Fraction=best,StartSolid=best==0,HitPos=Vector(a.x+(b.x-a.x)*best,a.y+(b.y-a.y)*best,a.z+(b.z-a.z)*best)}
end
util.TraceHull=function(options) traceCount=traceCount+1; return collision(options) end
util.TraceLine=function(options)
    traceCount=traceCount+1
    if options.mask==MASK_PLAYERSOLID and options.endpos.z<options.start.z then
        return {Hit=floorAt(options.start.x,options.start.y,options.filter),Entity=emptyEntity,
            HitPos=Vector(options.start.x,options.start.y,0),HitNormal=Vector(0,0,1)}
    end
    return collision(options)
end
local function passageArea(id,x,y)
    local area=newArea(id,x,y)
    area.flags=0
    function area:HasAttributes(flag) return self.flags & flag~=0 end
    function area:Contains(p) return math.abs(p.x-self.center.x)<=90 and math.abs(p.y-self.center.y)<=90 end
    function area:GetClosestPointOnArea(p) return Vector(math.max(self.center.x-90,math.min(self.center.x+90,p.x)),math.max(self.center.y-90,math.min(self.center.y+90,p.y)),0) end
    return area
end
loaded=true
local bot=newPlayer(TEAM_ZOMBIES,0)
bot.weapon=newWeapon(-1); bot.weapon.HitDistance=40; bot.weapons={bot.weapon}
local start,gate,goal=passageArea(1,0,0),passageArea(2,180,0),passageArea(3,360,0)
start.adjacent={gate}; gate.adjacent={goal}; gate.flags=NAV_MESH_TRANSIENT; gate.blocked=true
local barrier=newBarrier(120)
local routing=include("sv_bot_pathfinding.lua")
local physics=include("sv_bot_motion_physics.lua").physics
local function route(policy) return routing.findPath(bot,goal.center,physics(bot),function() return 1 end,bot:GetPos(),policy) end
`;
