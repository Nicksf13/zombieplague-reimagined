import test from "node:test";
import { run } from "./helpers/lua-runtime.mjs";
import { serverSetup } from "./helpers/weapon-menu.mjs";

const setup = serverSetup + `
    local disk, documents, serialized = {}, {}, 0
    local path = "zombieplague/content/weapons.json"
    local failRename = false
    file.Read = function(name, realm) assert(realm=="DATA"); return disk[name] end
    file.Exists = function(name, realm) assert(realm=="DATA"); return disk[name]~=nil end
    file.CreateDir = function(name) assert(name=="zombieplague/content") end
    file.Write = function(name, value) disk[name]=value; return true end
    file.Delete = function(name) disk[name]=nil end
    file.Rename = function(from, to)
        if disk[to] or not disk[from] or (failRename and from:find("%.pending%.")) then return false end
        disk[to],disk[from]=disk[from],nil
        return true
    end
    util.TableToJSON = function(data)
        serialized=serialized+1
        local encoded="document "..serialized
        documents[encoded]=data
        return encoded
    end
    util.JSONToTable = function(data) return documents[data] end

    local addon = {
        addon_carbine={PrintName="Field Carbine",Spawnable=true},
        addon_base={PrintName="Addon Base",Spawnable=false},
        addon_admin={PrintName="Admin Tool",Spawnable=true,AdminOnly=true},
        m9k_usp={PrintName="USP",Spawnable=true},
    }
    weapons.GetList = function()
        local entries={}
        for id in pairs(addon) do entries[#entries+1]={ClassName=id} end
        return entries
    end
    weapons.Get = function(id) return addon[id] end
    local other=newPlayer("76561198000000002")
    ply.super, other.super = true, true
    function ply:IsSuperAdmin() return self.super end
    other.IsSuperAdmin = ply.IsSuperAdmin
    player = {GetAll=function() return {ply,other} end}
    local strings, doubles
    net.ReadString = function() return table.remove(strings,1) end
    net.ReadDouble = function() return table.remove(doubles,1) end
    include("sv_admin_weapons.lua").loadWeaponSettings()
    local function list(viewer,id,available,search,page,advance)
        now=now+(advance or 0.3); sent={}; uints={1,id,page or 1}; strings={search or ""}; readBool=available
        receivers.ZPAdminWeaponsList(64+#strings[1]*8,viewer)
        return sent[2]
    end
    local function save(viewer,id,revision,adding,class,name,slot,family,damage,order,length,advance)
        now=now+(advance or 0.3); sent={}; uints={1,id,revision,slot,family}; strings={class,name}; doubles={damage,order}; readBool=adding
        receivers.ZPAdminWeaponsSave(length or 221+(#class+#name)*8,viewer)
        return sent[2] and sent[2].Code
    end
    local function remove(viewer,id,revision,class,length,advance)
        now=now+(advance or 0.3); sent={}; uints={1,id,revision}; strings={class}
        receivers.ZPAdminWeaponsRemove(length or 78+#class*8,viewer)
        return sent[2] and sent[2].Code
    end
    local function restart()
        include("sv_weaponmanager.lua")
        WeaponManager:SearchWeapons()
        include("sv_admin_weapons.lua").loadWeaponSettings()
    end
`;

test("the available catalog searches loaded public SWEPs, checks superadmin, and paginates", () => run(setup + `
    ply.super=false
    assert(not list(ply,1,true) and #uints==3)
    assert(not save(ply,2,1,true,"addon_carbine","Carbine",1,2,1,100) and #uints==5)
    assert(not disk[path] and not WeaponManager.PrimaryWeapons.addon_carbine)
    ply.super=true
    local response=list(ply,3,true,"cArBiNe")
    assert(sent.recipient==ply and response.Catalog.Revision==1 and #response.Catalog.Entries==1)
    assert(response.Catalog.Entries[1].WeaponID=="addon_carbine")
    for i=1,32 do addon["addon_other_"..i]={Spawnable=true} end
    local first=list(ply,4,true).Catalog
    local last=list(ply,5,true,"",999).Catalog
    assert(#first.Entries==16 and first.Page==1 and first.HasNext)
    assert(#last.Entries==1 and last.Page==3 and not last.HasNext)
    for _,class in ipairs({"addon_admin","addon_base","not_loaded","m9k_usp"}) do
        assert(save(ply,6,1,true,class,"Weapon",1,2,1,100)=="invalid")
    end
    assert(not disk[path])
`));

test("editing preserves script callbacks, updates projectile damage and clears choices in the former slot", () => run(setup + `
    local crossbow=WeaponManager.PrimaryWeapons.weapon_crossbow
    local give=crossbow.GiveWeapon
    selectWeapon(10,"primary","weapon_crossbow")
    assert(ply.PrimaryWeapon==crossbow and ply:GetPrimaryWeaponGiven())
    assert(save(ply,11,1,false,"weapon_crossbow","Crossbow",2,3,4.25,-12)=="saved")
    assert(WeaponManager.SecondaryWeapons.weapon_crossbow==crossbow and not WeaponManager.PrimaryWeapons.weapon_crossbow)
    assert(crossbow.GiveWeapon==give and crossbow.ProjectileID=="crossbow_bolt" and crossbow.Order==-12)
    assert(WeaponManager:GetWeaponMultiplier("crossbow_bolt")==4.25)
    assert(ply.PrimaryWeapon==nil and ply:GetPrimaryWeaponGiven() and ply.inventory.weapon_crossbow)
    local written=documents[disk[path]].Entries[1]
    assert(written.PrettyName==nil and written.Family==nil and written.WeaponType==2 and not written.Added)
    restart()
    local reloaded=WeaponManager.SecondaryWeapons.weapon_crossbow
    assert(reloaded and reloaded.Order==-12 and WeaponManager:GetWeaponMultiplier("crossbow_bolt")==4.25)
    assert(selectWeapon(12,"secondary","weapon_crossbow").Code=="issued")
`));

test("adding a SWEP persists, makes it selectable, and rejects stale or invalid edits", () => run(setup + `
    local base=list(other,20,true).Catalog.Revision
    assert(list(ply,21,true).Code=="catalog")
    assert(save(ply,22,base,true,"addon_carbine","#addon.carbine",1,2,2.5,4,nil,0)=="saved")
    assert(#list(ply,23,true,"addon_carbine",nil,0).Catalog.Entries==0)
    assert(save(other,22,base,true,"addon_carbine","Duplicate",1,2,1,100)=="conflict")
    assert(#list(ply,24,false,"addon_carbine").Catalog.Entries==1)
    local weapon=WeaponManager.PrimaryWeapons.addon_carbine
    assert(weapon.NamePhrase=="addon.carbine" and weapon.DamageMultiplier==2.5)
    assert(save(ply,25,2,false,"addon_carbine","Bad",1,15,0,7)=="invalid")
    assert(save(ply,26,2,false,"addon_carbine","Bad",1,2,0/0,7)=="invalid")
    assert(not save(ply,27,2,false,"addon_carbine","Bad",1,2,1,7,221) and serialized==1)
    assert(selectWeapon(28,"primary","addon_carbine").Code=="issued" and ply.inventory.addon_carbine)

    local definition=addon.addon_carbine
    addon.addon_carbine=nil
    restart()
    assert(not WeaponManager.PrimaryWeapons.addon_carbine and documents[disk[path]].Entries[1].Added)
    addon.addon_carbine=definition
    restart()
    assert(WeaponManager.PrimaryWeapons.addon_carbine.Order==4)
    assert(WeaponManager:GetWeaponMultiplier("addon_carbine")==2.5)
`));

test("failed saves keep the previous catalog and file, and corrupt primary data can use a backup", () => run(setup + `
    assert(save(ply,30,1,false,"weapon_ar2","AR2",1,2,3,100)=="saved")
    local previous=disk[path]
    failRename=true
    assert(save(ply,31,2,false,"weapon_ar2","AR2",1,2,5,100)=="storage")
    assert(disk[path]==previous and WeaponManager:GetWeaponMultiplier("weapon_ar2")==3)
    failRename=false
    assert(save(ply,32,2,false,"weapon_ar2","AR2",1,2,5,100)=="saved")
    disk[path]="invalid json"
    restart()
    assert(WeaponManager:GetWeaponMultiplier("weapon_ar2")==3)
    assert(save(ply,33,1,false,"weapon_ar2","AR2",1,2,7,100)=="storage" and disk[path]=="invalid json")
`));

test("removing a Lua-defined weapon clears saved choices and persists until it is added again", () => run(setup + `
    local id="weapon_crossbow"
    local original=WeaponManager.PrimaryWeapons[id]
    assert(save(ply,40,1,false,id,"Custom Crossbow",1,3,4.25,8)=="saved")
    assert(selectWeapon(41,"primary",id).Code=="issued")
    other.PrimaryWeapon=original
    other.SecondaryWeapon=WeaponManager.SecondaryWeapons.weapon_pistol
    local previous=disk[path]
    ply.super=false
    assert(not remove(ply,42,2,id) and #uints==3 and disk[path]==previous)
    ply.super=true
    assert(not remove(ply,43,2,id,78) and disk[path]==previous)
    assert(remove(ply,44,1,id)=="conflict" and disk[path]==previous)
    assert(#list(ply,45,false,id).Catalog.Entries==1)
    assert(remove(ply,46,2,id,nil,0)=="removed")
    assert(#list(ply,47,false,id,nil,0).Catalog.Entries==0)
    assert(not ply.PrimaryWeapon and not other.PrimaryWeapon and other.SecondaryWeapon)
    assert(ply:GetPrimaryWeaponGiven() and ply.inventory[id])
    assert(selectWeapon(48,"primary",id).Code=="invalid_weapon")
    local stored=documents[disk[path]].Entries[1]
    assert(stored.Removed and not stored.Added and stored.DamageMultiplier==4.25)

    restart()
    assert(not WeaponManager.PrimaryWeapons[id])
    local page=list(ply,49,true,id).Catalog
    assert(#page.Entries==1 and page.Entries[1].PrettyName=="Custom Crossbow" and page.Entries[1].Order==8)
    assert(save(ply,50,page.Revision,false,id,"Custom Crossbow",1,3,4.25,8)=="invalid")
    assert(not WeaponManager.PrimaryWeapons[id])
    assert(save(ply,51,page.Revision,true,id,"Custom Crossbow",1,3,4.25,8)=="saved")
    local restored=WeaponManager.PrimaryWeapons[id]
    assert(restored.ProjectileID=="crossbow_bolt" and restored.GiveWeapon==WeaponDefinition.prototype.GiveWeapon)
    assert(WeaponManager:GetWeaponMultiplier("crossbow_bolt")==4.25)
    stored=documents[disk[path]].Entries[1]
    assert(not stored.Removed and not stored.Added)
    restart()
    assert(WeaponManager.PrimaryWeapons[id].PrettyName=="Custom Crossbow")
`));

test("failed removal preserves added weapons and successful removal retains their settings for re-adding", () => run(setup + `
    local id="addon_carbine"
    assert(save(ply,60,1,true,id,"Patrol Carbine",2,5,1.75,33)=="saved")
    local previous=disk[path]
    failRename=true
    assert(remove(ply,61,2,id)=="storage" and disk[path]==previous and WeaponManager.SecondaryWeapons[id])
    failRename=false
    assert(remove(ply,62,2,id)=="removed")
    assert(remove(other,63,3,id)=="invalid" and WeaponManager:ServerHasWeapon(id))
    restart()
    assert(not WeaponManager.SecondaryWeapons[id])
    local page=list(ply,64,true,id).Catalog
    local entry=page.Entries[1]
    assert(entry and entry.PrettyName=="Patrol Carbine" and entry.DamageMultiplier==1.75 and entry.WeaponType==2)
    assert(save(ply,65,page.Revision,true,id,entry.PrettyName,entry.WeaponType,5,entry.DamageMultiplier,entry.Order)=="saved")
    restart()
    assert(WeaponManager.SecondaryWeapons[id].Order==33)
`));
