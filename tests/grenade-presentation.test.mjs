import test from "node:test";
import { run } from "./helpers/lua-runtime.mjs";

const setup = `
SERVER,CLIENT=false,true
RENDERGROUP_BOTH=1
local now=10
function CurTime() return now end
function Vector(x,y,z) return {x=x,y=y,z=z} end
local shells,forgotten={},{}
ZPModelShell={Draw=function(_,source,color,scale) shells[#shells+1]={source=source,color=color,scale=scale} end,
    Forget=function(_,source) forgotten[#forgotten+1]=source end}
local light
local lights={}
function DynamicLight(id) light={}; lights[id]=light; return light end
render={DrawSprite=function() error("Grenade plasma must use a model shell") end,
    DrawBeam=function() error("Grenade plasma must use a model shell") end}
ENT={nw={},position=Vector(100,200,300),GetPos=function(self) return self.position end,
    EntIndex=function() return 25 end,IsDormant=function(self) return self.dormant end}
function ENT:GetNWFloat(key,fallback) return self.nw[key] or fallback or 0 end
function ENT:GetNWVector(key) return self.nw[key] or Vector(0,0,0) end
include("zombieplague/entities/entities/zp_grenade_base.lua")
`;

test("the base renders networked plasma as a larger copy of the projectile model", () => run(setup + `
    assert(ENT.RenderGroup==RENDERGROUP_BOTH)
    ENT:DrawTranslucent(); assert(#shells==0 and forgotten[1]==ENT)
    ENT.nw.ZPGrenadePlasma=Vector(80,180,255); ENT.nw.ZPGrenadePlasmaAlpha=180
    ENT:DrawTranslucent()
    assert(#shells==1 and shells[1].source==ENT and shells[1].color.g==180 and shells[1].color.a==180)
    assert(shells[1].scale==1.15)
    ENT.nw.ZPGrenadePlasmaAlpha=0
    ENT:DrawTranslucent(); assert(#shells==1 and forgotten[2]==ENT)
`));

test("the light grenade illuminates its current position only while active and visible to the client", () => run(setup + `
    local base=ENT
    ENT=setmetatable({BaseClass=base},{__index=base})
    include("zombieplague/entities/entities/zp_flare_grenade.lua")
    ENT:Think(); assert(not light)
    ENT.nw.ZPLightUntil=12
    ENT:Think(); assert(lights[25]==light and light.pos.z==308 and light.r==255 and light.b==110)
    assert(light.Size==400 and light.DieTime==10.2)
    ENT.position=Vector(200,300,400)
    now=11.95; ENT:Think(); assert(light.pos.x==200 and light.pos.z==408 and light.DieTime==12)
    light=nil; ENT.dormant=true; ENT:Think(); assert(not light)
    ENT.dormant=false; now=12; ENT:Think(); assert(not light)
`));
