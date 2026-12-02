import test from "node:test";
import { run } from "./helpers/lua-runtime.mjs";

const setup = `
SERVER,CLIENT=false,true
RENDERGROUP_TRANSLUCENT,RENDERMODE_TRANSALPHA,RENDERMODE_TRANSADD=1,2,3
local now=10
CurTime=function() return now end
IsValid=function(value) return type(value)=="table" and not value.removed end
function Vector(x,y,z) return {x=x,y=y,z=z} end
function Matrix()
    local m={scale=1,pos=Vector(0,0,0)}
    function m:Set(other) self.scale=other.scale; self.pos=Vector(other.pos.x,other.pos.y,other.pos.z) end
    function m:Scale(v) assert(v.x==v.y and v.y==v.z); self.scale=self.scale*v.x end
    function m:GetTranslation() return self.pos end
    function m:SetTranslation(v) self.pos=v end
    return m
end
local materials,clones={},{}
function CreateMaterial(name,shader,params)
    assert(shader=="UnlitGeneric" and params["$translucent"]==1 and params["$ignorez"]==0)
    assert(params["$additive"]==1,"Glow must emit light color instead of drawing a faint alpha film")
    assert(params["$model"]==1 and params["$vertexalpha"]==1 and params["$vertexcolor"]==1)
    assert(params["$basetexture"]=="models/debug/debugwhite")
    materials[name]=params; return params
end
local failCreate=false
function ClientsideModel(model,group)
    if failCreate then return nil end
    assert(group==RENDERGROUP_TRANSLUCENT)
    local clone={model=model,groups={},matrices={},layers={}}
    function clone:SetNoDraw(value) self.hidden=value end
    function clone:DrawShadow(value) self.shadow=value end
    function clone:SetMaterial(value) self.material=value end
    function clone:SetRenderMode(value) self.mode=value end
    function clone:SetColor(value) self.color=value end
    function clone:SetPos(value) self.position=value end
    function clone:SetAngles(value) self.angles=value end
    function clone:SetSkin(value) self.skin=value end
    function clone:SetBodygroup(id,value) self.groups[id]=value end
    function clone:SetModelScale(value,duration) assert(duration==0); self.scale=value end
    function clone:GetBoneName(id) return id==1 and "__INVALIDBONE__" or "bone"..id end
    function clone:SetBoneMatrix(id,matrix) assert(id~=1); self.matrices[id]=matrix end
    function clone:AddCallback(event,callback) assert(event=="BuildBonePositions" and not self.callback); self.callback=callback end
    function clone:InvalidateBoneCache() self.invalidated=true end
    function clone:SetupBones() assert(self.invalidated); self.callback(self,3) end
    function clone:DrawModel()
        self.draws=(self.draws or 0)+1
        self.layers[#self.layers+1]={material=self.material,mode=self.mode,color=self.color}
    end
    function clone:Remove() self.removed=true end
    clones[#clones+1]=clone; return clone
end
local function source(id)
    local s={id=id or 25,model="models/player/zombie.mdl",position=Vector(100,200,300),boneCount=3,scale=2}
    function s:EntIndex() assert(not self.removed); return self.id end
    function s:GetModel() return self.model end
    function s:GetPos() return self.position end
    function s:GetAngles() return {p=0,y=20,r=0} end
    function s:GetSkin() return 3 end
    function s:GetNumBodyGroups() return 2 end
    function s:GetBodygroup(id) return id+2 end
    function s:GetModelScale() return self.scale end
    function s:SetupBones() end
    function s:GetBoneCount() return self.boneCount end
    function s:GetBoneName(id) return id==1 and "__INVALIDBONE__" or "bone"..id end
    s.bone=Matrix(); s.bone.scale=2; s.bone.pos=Vector(100,200,360)
    function s:GetBoneMatrix(id) if id==0 then return self.bone end end
    return s
end
local target=source()
include("cl_model_shell.lua")
`;

test("glow uses a strong textured coating and emissive shell while preserving the source pose and hitboxes", () => run(setup + `
    local color=Color(80,180,255,200)
    ZPModelShell:Draw(target,color,1.06)
    local shell=clones[1]
    assert(shell.hidden and shell.shadow==false and shell.mode==RENDERMODE_TRANSADD)
    assert(shell.material=="!zp_glow_shell_emissive" and shell.model==target.model)
    assert(shell.skin==3 and shell.groups[0]==2 and shell.groups[1]==3)
    assert(shell.color.b==255 and shell.color.a>140)
    assert(#shell.layers==2 and shell.layers[1].material=="" and shell.layers[1].mode==RENDERMODE_TRANSALPHA)
    assert(shell.layers[1].color.a==160 and shell.layers[2].mode==RENDERMODE_TRANSADD)
    assert(math.abs(shell.matrices[0].scale-2.12)<0.00001 and math.abs(shell.matrices[0].pos.z-363.6)<0.00001)
    assert(shell.scale==1 and not shell.matrices[1] and not shell.matrices[2])
    assert(target.bone.scale==2 and target.bone.pos.z==360 and target.scale==2)
    target.bone.pos.z=340; ZPModelShell:Draw(target,color,1.06)
    assert(#clones==1 and shell.draws==4 and math.abs(shell.matrices[0].pos.z-342.4)<0.00001)
`));

test("unboned projectiles retain the source's existing scale and follow its position and rotation", () => run(setup + `
    target.boneCount=0
    ZPModelShell:Draw(target,Color(255,90,20),1.15)
    assert(clones[1].scale==2.3 and clones[1].position.x==100 and clones[1].angles.y==20)
    target.position=Vector(800,300,200)
    ZPModelShell:Draw(target,Color(255,90,20),1.15)
    assert(#clones==1 and clones[1].position.x==800 and target.scale==2)
`));

test("model changes, reused entity indices, missing models and failed creation cannot retain the wrong shell", () => run(setup + `
    ZPModelShell:Draw(target,Color(0,100,200),1.06)
    target.model="models/player/new.mdl"; ZPModelShell:Draw(target,Color(0,100,200),1.06)
    assert(clones[1].removed and #clones==2)
    local replacement=source(target.id); ZPModelShell:Draw(replacement,Color(0,100,200),1.06)
    assert(clones[2].removed and #clones==3)
    replacement.model=nil; ZPModelShell:Draw(replacement,Color(0,100,200),1.06)
    assert(clones[3].removed)
    failCreate=true; ZPModelShell:Draw(target,Color(0,100,200),1.06); assert(#clones==3)
`));

test("disabled effects, removed owners, visibility loss, map cleanup and code reload release client models", () => run(setup + `
    ZPModelShell:Draw(target,Color(0,100,200),1.06)
    ZPModelShell:Draw(target,Color(0,100,200,0),1.06); assert(clones[1].removed)
    ZPModelShell:Draw(target,Color(0,100,200),1.06)
    now=10.6; hooks.Think.ZPModelShells(); assert(clones[2].removed)
    ZPModelShell:Draw(target,Color(0,100,200),1.06)
    target.removed=true; hooks.Think.ZPModelShells(); assert(clones[3].removed)
    target.removed=false; ZPModelShell:Draw(target,Color(0,100,200),1.06)
    hooks.PreCleanupMap.ZPModelShells(); assert(clones[4].removed)
    ZPModelShell:Draw(target,Color(0,100,200),1.06)
    include("cl_model_shell.lua"); assert(clones[5].removed)
    ZPModelShell:Draw(target,Color(0,100,200),1.06)
    hooks.ShutDown.ZPModelShells(); assert(clones[6].removed)
`));
