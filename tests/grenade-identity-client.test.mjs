import test from "node:test";
import { run } from "./helpers/lua-runtime.mjs";

const setup = `
SERVER,CLIENT=false,true
local width,height=1280,720
function ScrW() return width end
function ScrH() return height end
TEXT_ALIGN_LEFT=0
local palette={Accent=Color(240,190,70),Surface=Color(11,17,22,238),Panel=Color(24,33,42),
    Text=Color(235,239,244),Muted=Color(160,171,182)}
local theme,id={Palette=palette,Square=false},"classic"
ZPThemes={GetTheme=function() return theme end,GetActiveID=function() return id end}
local phrases={
    ["zombieplague.extraitemfiregrenadename"]="Fire Grenade",
    ["zombieplague.extraitemfrostgrenadename"]="Frost Grenade",
    ["zombieplague.extraitemflaregrenadename"]="Light grenade",
    ["zombieplague.extraitemdecoyname"]="Decoy grenade",
}
language={GetPhrase=function(key) return assert(phrases[key],key) end}
local labels,boxes,polygons={},{},{}
local font,color
surface={SetFont=function(value) font=value end,
    GetTextSize=function(text) return utf8.len(text)*(font=="ZPMenuOptionTitle" and 12 or 7),18 end,
    SetDrawColor=function(r,g,b,a) color=Color(r,g,b,a) end,
    DrawPoly=function(vertices) polygons[#polygons+1]={points=vertices,color=color} end}
draw={NoTexture=function() end,
    DrawText=function(text,font,x,y,color) labels[#labels+1]={text=text,font=font,x=x,y=y,color=color} end,
    RoundedBox=function(radius,x,y,w,h,color) boxes[#boxes+1]={radius=radius,x=x,y=y,w=w,h=h,color=color} end}
include("cl_menu_controls.lua")
include("cl_grenade_identity.lua")
local held={}
for _,kind in ipairs({"fire","frost","flare","decoy"}) do
    SWEP={Primary={},Secondary={},ammo=1,Clip1=function(self) return self.ammo end}
    include("zombieplague/entities/weapons/zp_"..kind.."_grenade_thrower.lua")
    held[kind]=SWEP
end
local function clear() labels,boxes,polygons={},{},{} end
local function sameColor(actual,expected)
    assert(actual.r==expected.r and actual.g==expected.g and actual.b==expected.b)
    assert(math.abs(actual.a-expected.a)<0.01)
end
`;

test("held grenades have distinct localized selector names, colors and silhouettes", () => run(setup + `
    local shapes={}
    for _,entry in ipairs({{"fire",Color(255,100,35)},{"frost",Color(80,180,255)},
        {"flare",Color(255,210,110)},{"decoy",Color(195,130,255)}}) do
        local kind,expected=entry[1],entry[2]
        clear()
        local weapon=held[kind]
        weapon:DrawWeaponSelection(20,30,200,100,255)
        assert(#labels==1 and labels[1].text==phrases[weapon.PrintName:sub(2)])
        sameColor(labels[1].color,palette.Text)
        sameColor(boxes[#boxes].color,expected)
        sameColor(polygons[1].color,expected)
        assert(boxes[1].radius==5)
        assert(not shapes[#polygons]); shapes[#polygons]=true
        for _,polygon in ipairs(polygons) do
            for _,point in ipairs(polygon.points) do
                assert(point.x>=20 and point.x<=220 and point.y>=30 and point.y<=130)
            end
        end
    end
`));

test("equipping with fast switching shows the selected grenade and throwing hides its indicator", () => run(setup + `
    for _,kind in ipairs({"frost","fire","flare","decoy","frost"}) do
        clear()
        held[kind]:DrawHUD()
        assert(#labels==1 and labels[1].text==phrases[held[kind].PrintName:sub(2)])
        assert(#polygons>0 and #boxes==2)
        assert(boxes[1].x+boxes[1].w<=width and boxes[1].y+boxes[1].h<height-64)
    end
    held.decoy.ammo=0
    clear(); held.decoy:DrawHUD()
    assert(#labels==0 and #boxes==0 and #polygons==0)
`));

test("grenade panels follow Classic, HL2, CS 1.6 and addon palettes and geometry", () => run(setup + `
    for _,entry in ipairs({{"classic",false,5},{"hl2",false,8},{"cs16",true,0},{"addon",true,0}}) do
        id=entry[1]
        theme={Square=entry[2],Palette={Accent=Color(120,30,40),Surface=Color(50,60,70,180),
            Panel=Color(20,30,40),Text=Color(210,220,230),Muted=Color(100,110,120)}}
        clear(); held.decoy:DrawHUD()
        assert(boxes[1].radius==entry[3]); sameColor(boxes[1].color,theme.Palette.Surface)
        sameColor(labels[1].color,theme.Palette.Text)
        clear(); held.decoy:DrawWeaponSelection(0,0,200,100,127.5)
        assert(boxes[1].radius==entry[3] and boxes[1].color.a==90)
        assert(labels[1].color.a==127.5 and polygons[1].color.a==127.5)
    end
    theme=nil; clear(); held.fire:DrawHUD()
    assert(#labels==1 and boxes[1].radius==5)
`));

test("language changes resolve at draw time and long Unicode names fit compact screens", () => run(setup + `
    width,height=640,480
    phrases["zombieplague.extraitemfrostgrenadename"]="Granada de Gelo"
    held.frost:DrawHUD()
    assert(labels[1].text=="Granada de Gelo")
    phrases["zombieplague.extraitemfrostgrenadename"]=string.rep("冰霜",30)
    clear(); held.frost:DrawHUD()
    assert(utf8.len(labels[1].text) and labels[1].text:find("…",1,true))
    assert(boxes[1].x>=12 and boxes[1].x+boxes[1].w<=width-12)
    surface.SetFont(labels[1].font)
    assert(labels[1].x+surface.GetTextSize(labels[1].text)<=boxes[1].x+boxes[1].w-12)
    clear(); held.frost:DrawWeaponSelection(10,20,130,80,255)
    assert(utf8.len(labels[1].text) and labels[1].x>=10)
    assert(labels[1].x+surface.GetTextSize(labels[1].text)<=140)
    clear(); held.frost:DrawWeaponSelection(0,0,200,100,0)
    held.frost:DrawWeaponSelection(0,0,20,20,255)
    assert(#labels==0 and #boxes==0 and #polygons==0)
`));
