import test from "node:test";
import { run } from "./helpers/lua-runtime.mjs";

const setup = `
local now=10
CurTime=function() return now end
OBS_MODE_IN_EYE=4
IsValid=function(value) return type(value)=="table" and not value.removed end
local shells,forgotten={},{}
ZPModelShell={Draw=function(_,ply,color,scale,angles) shells[#shells+1]={ply=ply,color=color,scale=scale,angles=angles} end,
    Forget=function(_,ply) forgotten[#forgotten+1]=ply end}
local function makePlayer()
    local p={position={x=100,y=0,z=0},expiry=14}
    function p:Alive() return not self.dead end
    function p:IsZombie() return not self.human end
    function p:GetNWFloat(key,fallback) assert(key=="ZPFrozenUntil"); return self.expiry end
    function p:IsDormant() return self.dormant end
    function p:GetNoDraw() return self.hidden end
    function p:GetPos() return self.position end
    function p:GetRenderAngles() return {p=0,y=70,r=0} end
    function p:ShouldDrawLocalPlayer() return self.thirdPerson end
    function p:GetObserverMode() return self.observerMode end
    function p:GetObserverTarget() return self.target end
    return p
end
local viewer,target=makePlayer(),makePlayer()
function LocalPlayer() return viewer end
function EyePos() return {x=0,y=0,z=64} end
player={GetAll=function() return {target} end}
include("cl_frozen_shell.lua")
local function paint(depth,skybox,skybox3d)
    shells,forgotten={},{}
    hooks.PostDrawTranslucentRenderables.ZPFrozenModelShell(depth,skybox,skybox3d)
end
`;

test("frozen zombies receive an enlarged blue model shell only during their replicated effect", () => run(setup + `
    paint(); assert(#shells==1 and shells[1].ply==target and shells[1].color.b==255)
    assert(shells[1].scale==1.06 and shells[1].angles.y==70)
    now=14; paint(); assert(#shells==0 and forgotten[1]==target)
`));

test("frozen shells stop on death, cure, hiding and distance and respect first-person and skybox passes", () => run(setup + `
    for _,field in ipairs({"dead","human","dormant","hidden"}) do
        target[field]=true; paint(); assert(#shells==0 and forgotten[1]==target)
        target[field]=false
    end
    target.position.x=3000; paint(); assert(#shells==0)
    target.position.x=100
    paint(true); assert(#shells==0)
    paint(false,true); assert(#shells==0)
    paint(false,false,true); assert(#shells==0)
    viewer.observerMode=OBS_MODE_IN_EYE; viewer.target=target
    paint(); assert(#shells==0)
    viewer.observerMode=0; viewer=target; paint(); assert(#shells==0)
    viewer.thirdPerson=true; paint(); assert(#shells==1)
`));
