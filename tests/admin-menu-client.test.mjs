import test from "node:test";
import { run } from "./helpers/lua-runtime.mjs";
import { clientSetup, panelsSetup } from "./helpers/weapon-menu.mjs";

const setup = clientSetup + panelsSetup + `
viewer.admin=true
viewer.superadmin=true
local singleplayer=false
local botsEnabled=true
GetGlobalBool=function(name,fallback) assert(name=="ZPTestBotsEnabled"); return botsEnabled end
game={SinglePlayer=function() return singleplayer end}
local botCommands={}
RunConsoleCommand=function(...) botCommands[#botCommands+1]={...} end
surface.SetFont=function() end
surface.GetTextSize=function(text) return #text*8,16 end
function viewer:IsAdmin() return self.admin end
function viewer:IsSuperAdmin() return self.superadmin end
function panelMeta:SetEnabled(value) self.enabled=value end
function panelMeta:SetWrap(value) self.wrap=value end
function panelMeta:SetScroll(value) self.scroll=value end
function panelMeta:SetFont(value) self.font=value end
function panelMeta:SetText(value) self.text=value end
function panelMeta:GetValue() return self.text or "" end
local dialogs={}
function panelMeta:DoModal()
    assert(self.popup)
    self.modal=true
    dialogs[#dialogs+1]=self
end
local uints,strings={},{}
net.ReadUInt=function() return table.remove(uints,1) end
net.ReadString=function() return table.remove(strings,1) end
include("sh_admin_config.lua"); include("sh_server_cvars.lua")
include("sh_bot_metrics_protocol.lua")
include("cl_admin_menu.lua"); include("cl_admin_menu_hud.lua")
include("cl_theme_hud.lua"); include("cl_weapon_menu_hud.lua")
local function replyAdmin(code,values,reload,token,id)
    uints={id or sent[4],code,5,token or 0}
    strings=values or {"1","1","0","","c","100"}
    readBool=reload or false
    receivers.ZPAdminSettingsReply(1000)
end
local function openEnvironment()
    ZPMainMenu:Open(); ZPMainMenu:Activate("admin")
    assert(ZPAdminMenu:GetState().Page=="admin")
    ZPAdminMenu:Navigate("settings"); ZPAdminMenu:Navigate("environment")
    replyAdmin(0)
end
local function activeFrame()
    for _,panel in ipairs(panels) do
        if panel.kind=="DFrame" and not panel.removed then return panel end
    end
end
`;

test("content navigation and the shared weapon form honor permissions, themes and server replies", () => run(setup + `
    local function weaponState() return ZPAdminMenu:GetState().Weapons end
    local function findPanel(kind, value)
        for _,panel in ipairs(panels) do
            if not panel.removed and panel.kind==kind and (not value or panel.text==value or panel.tooltip==value) then return panel end
        end
    end
    local function weaponsReply(code, catalog, id)
        readTable={Version=1,RequestID=id or sent[3],Code=code,Catalog=catalog}
        receivers.ZPAdminWeaponsReply(2000)
    end
    net.WriteDouble=net.WriteUInt
    viewer.superadmin=false
    ZPAdminMenu:Open(); ZPAdminMenu:Navigate("content"); ZPAdminMenu:Navigate("weapons")
    assert(ZPAdminMenu:GetState().Page=="admin" and requests==0)
    viewer.superadmin=true
    ZPAdminMenu:Rebuild(); activeFrame().children[3].children[4]:DoClick()
    assert(ZPAdminMenu:GetState().Page=="content")
    activeFrame().children[3].children[1]:DoClick()
    assert(sent[1]=="ZPAdminWeaponsList" and sent[4]==false and weaponState().Pending)
    local entry={WeaponID="addon_carbine",PrettyName="Field Carbine",WeaponType=1,Family="other",DamageMultiplier=1,Order=100}
    local empty={Entries={},Page=1,Revision=1,HasNext=false}
    weaponsReply("catalog",empty,sent[3]+1); assert(weaponState().Pending)
    weaponsReply("catalog",empty)
    findPanel("DButton","zombieplague.adminweaponsavailable"):DoClick(); assert(sent[4]==true)
    weaponsReply("catalog",{Entries={entry},Page=1,Revision=1,HasNext=false})
    local search=findPanel("DTextEntry")
    assert(search.placeholder=="zombieplague.weaponmenusearch")
    search:SetText("carbine"); search:OnEnter(); assert(sent[6]=="carbine")
    weaponsReply("catalog",{Entries={entry},Page=1,Revision=1,HasNext=false})
    findPanel("DButton","Field Carbine  ·  addon_carbine"):DoClick()
    assert(findPanel("DLabel","zombieplague.adminweaponadd"))
    local draftName=findPanel("DTextEntry","Field Carbine")
    draftName:SetText("Patrol Carbine"); draftName:OnChange()
    local damage=findPanel("DTextEntry","1")
    damage:SetText("1,5"); damage:OnChange()
    local slot=findPanel("DComboBox","zombieplague.weaponmenuprimary")
    slot:OnSelect(2,"zombieplague.weaponmenusecondary",2)
    for _,theme in ipairs({"classic","hl2","cs16"}) do
        ZPThemes:UseTheme(theme); ZPAdminMenu:Rebuild(); paintAll()
        assert(findPanel("DComboBox","zombieplague.weaponmenusecondary").OnMenuOpened)
        assert(findPanel("DTextEntry","Patrol Carbine").Paint and weaponState().Form.WeaponType==2)
    end
    local save=findPanel("DButton","zombieplague.adminsave")
    save:DoClick(); assert(sent[1]=="ZPAdminWeaponsSave" and sent[5] and sent[6]=="addon_carbine")
    assert(sent[7]=="Patrol Carbine" and sent[8]==2 and sent[10]==1.5 and not save:IsEnabled())
    weaponsReply("storage"); assert(weaponState().Form and save:IsEnabled())
    save:DoClick(); weaponsReply("saved")
    assert(not weaponState().Form and weaponState().Feedback=="zombieplague.adminsaved")
    assert(sent[1]=="ZPAdminWeaponsList" and sent[4]==true)
    weaponsReply("catalog",{Entries={},Page=1,Revision=2,HasNext=false})
    findPanel("DButton","zombieplague.adminweaponsregistered"):DoClick()
    weaponsReply("catalog",{Entries={entry},Page=1,Revision=2,HasNext=false})
    findPanel("DButton","Field Carbine  ·  addon_carbine"):DoClick()
    assert(findPanel("DLabel","zombieplague.adminweaponedit"))
    ZPAdminMenu:Back(); assert(not weaponState().Form and ZPAdminMenu:GetState().Page=="weapons")
    viewer.superadmin=false; hooks.Think.ZPAdminMenu()
    assert(ZPAdminMenu:GetState().Page=="admin" and not weaponState().Catalog)
`));

test("weapon removal requires confirmation, keeps the form after rejection, and refreshes after success", () => run(setup + `
    language.GetPhrase=function(key)
        if key=="zombieplague.adminweaponremovewarning" then return "Remove %s from the loadout selector?" end
        return key
    end
    local id="weapon_ar2"
    local entry={WeaponID=id,PrettyName="AR2",WeaponType=1,Family="rifle",DamageMultiplier=1,Order=100}
    local function replyWeapons(code, catalog)
        readTable={Version=1,RequestID=sent[3],Code=code,Catalog=catalog}
        receivers.ZPAdminWeaponsReply(2000)
    end
    local function openRemoval()
        for _,panel in ipairs(panels) do
            if panel.tooltip=="zombieplague.adminweaponremove" and not panel.removed then
                panel:DoClick(); return dialogs[#dialogs]
            end
        end
    end
    ZPAdminMenu:Open(); ZPAdminMenu:Navigate("content"); ZPAdminMenu:Navigate("weapons")
    replyWeapons("catalog",{Entries={entry},Page=1,Revision=3,HasNext=false})
    ZPAdminMenu.WeaponEditor:Edit(id)
    local before=requests
    local dialog=openRemoval(); paintAll()
    assert(dialog.modal and dialog.children[2].text=="Remove "..id.." from the loadout selector?" and requests==before)
    dialog.children[3]:DoClick()
    dialog.children[4]:DoClick()
    assert(dialog.removed and requests==before)

    dialog=openRemoval(); dialog.children[4]:DoClick()
    assert(requests==before+1 and sent[1]=="ZPAdminWeaponsRemove" and sent[4]==3 and sent[5]==id)
    replyWeapons("storage")
    assert(ZPAdminMenu:GetState().Weapons.Form.WeaponID==id)
    dialog=openRemoval(); dialog.children[4]:DoClick()
    replyWeapons("saved"); assert(ZPAdminMenu:GetState().Weapons.Pending)
    replyWeapons("removed")
    assert(sent[1]=="ZPAdminWeaponsList" and sent[4]==false)
    replyWeapons("catalog",{Entries={},Page=1,Revision=4,HasNext=false})
    local state=ZPAdminMenu:GetState().Weapons
    assert(not state.Form and state.Feedback=="zombieplague.adminweaponremoved" and #state.Catalog.Entries==0)
    ZPAdminMenu.WeaponEditor:List(true,"",1)
    replyWeapons("catalog",{Entries={entry},Page=1,Revision=4,HasNext=false})
    ZPAdminMenu.WeaponEditor:Edit(id)
    assert(ZPAdminMenu:GetState().Weapons.Form and not openRemoval())
`));

test("content weapon cards use the addon theme geometry and open the matching weapon", () => run(setup + `
    local base=ZPThemes:GetTheme()
    local palette={Accent=Color(128,224,214),Panel=Color(30,50,60),Surface=Color(20,37,46),Text=Color(245,249,251),Muted=Color(149,179,188)}
    ZPThemes:RegisterTheme("addongrid",{Name="Addon",Palette=palette,Square=true,CreateWeaponMenu=base.CreateWeaponMenu,PaintPlayerHUD=base.PaintPlayerHUD})
    assert(ZPThemes:UseTheme("addongrid"))
    ZPAdminMenu:Open(); ZPAdminMenu:Navigate("content"); ZPAdminMenu:Navigate("weapons")
    local entries={
        {WeaponID="weapon_ar2",PrettyName="Pulse Rifle",WeaponType=1,Family="rifle",DamageMultiplier=1,Order=100},
        {WeaponID="weapon_smg1",PrettyName="SMG",WeaponType=1,Family="smg",DamageMultiplier=1,Order=100},
    }
    readTable={Version=1,RequestID=sent[3],Code="catalog",Catalog={Entries=entries,Page=1,Revision=1,HasNext=false}}
    receivers.ZPAdminWeaponsReply(2000)
    local tiles={}
    for _,panel in ipairs(panels) do
        if not panel.removed and (panel.tooltip=="Pulse Rifle  ·  weapon_ar2" or panel.tooltip=="SMG  ·  weapon_smg1") then
            tiles[#tiles+1]=panel
        end
    end
    assert(#tiles==2 and tiles[2].x>tiles[1].x and tiles[2].y==tiles[1].y)
    local border,name
    draw.RoundedBox=function(radius,x,y,w,h,color)
        assert(radius==0); if x==0 and y==0 then border=color end
    end
    draw.DrawText=function(text) name=text end
    tiles[2]:RequestFocus(); tiles[2]:Paint(tiles[2].w,tiles[2].h)
    assert(border==palette.Accent and name=="SMG")
    tiles[2]:DoClick()
    assert(ZPAdminMenu:GetState().Weapons.Form.WeaponID=="weapon_smg1")
`));

const weaponSearchSetup = setup + `
    local searchTime=10
    function SysTime() return searchTime end
    local function advanceSearch(time)
        searchTime=time; hooks.Think.ZPAdminMenu()
    end
    local function weaponControl(kind, caption)
        for _,panel in ipairs(panels) do
            if panel.kind==kind and not panel.removed and (panel.tooltip==caption or panel.placeholder==caption) then return panel end
        end
        error(caption)
    end
    local function searchField()
        return weaponControl("DTextEntry","zombieplague.weaponmenusearch")
    end
    local function typeSearch(text)
        local field=searchField(); field:SetText(text); field:OnChange()
        return field
    end
    local function replyCatalog(page, hasNext)
        readTable={Version=1,RequestID=sent[3],Code="catalog",Catalog={Entries={},Page=page,Revision=1,HasNext=hasNext}}
        receivers.ZPAdminWeaponsReply(2000)
    end
    ZPAdminMenu:Open(); ZPAdminMenu:Navigate("content"); ZPAdminMenu:Navigate("weapons")
`;

test("both weapon lists search half a second after the last edit and start on page one", () => run(weaponSearchSetup + `
    replyCatalog(1,true)
    weaponControl("DButton","zombieplague.botmetricsnext"):DoClick()
    assert(sent[5]==2); replyCatalog(2,true)
    local before=requests
    typeSearch("ca"); advanceSearch(10.25); typeSearch("carbine")
    ZPThemes:UseTheme("cs16"); ZPAdminMenu:Rebuild()
    assert(searchField():GetValue()=="carbine")
    advanceSearch(10.74); assert(requests==before)
    advanceSearch(10.75); assert(requests==before+1 and sent[4]==false and sent[5]==1 and sent[6]=="carbine")
    replyCatalog(1,false)

    weaponControl("DButton","zombieplague.adminweaponsavailable"):DoClick()
    assert(sent[4]==true and sent[6]=="carbine"); replyCatalog(1,false)
    before=requests
    typeSearch("pistol"); advanceSearch(11.24); assert(requests==before)
    advanceSearch(11.25); assert(requests==before+1 and sent[4]==true and sent[5]==1 and sent[6]=="pistol")
    replyCatalog(1,false)
    before=requests
    typeSearch("shotgun"):OnEnter()
    assert(requests==before+1 and sent[6]=="shotgun"); replyCatalog(1,false)
    advanceSearch(12); assert(requests==before+1)
`));

test("weapon search retains the latest text during a request and cancels when leaving the page", () => run(weaponSearchSetup + `
    local before=requests
    assert(searchField():IsEnabled())
    typeSearch("pistol"); advanceSearch(10.5)
    typeSearch("rifle"); advanceSearch(11)
    assert(requests==before)
    replyCatalog(1,false); advanceSearch(11)
    assert(requests==before+1 and sent[6]=="rifle" and searchField():GetValue()=="rifle")
    replyCatalog(1,false)

    typeSearch("crossbow"); ZPAdminMenu:Back(); advanceSearch(12)
    assert(requests==before+1 and ZPAdminMenu:GetState().Page=="content")
    ZPAdminMenu:Navigate("weapons")
    assert(sent[6]=="" and searchField():GetValue()=="")
`));

test("safe points in Tools equip a dedicated weapon and close the admin frame", () => run(setup + `
    local equipped=0; ZPBotSafeEditor={Open=function() equipped=equipped+1 end}
    for _,theme in ipairs({"classic","hl2","cs16"}) do
        ZPThemes:UseTheme(theme); ZPAdminMenu:Open(); ZPAdminMenu:Navigate("tools")
        activeFrame().children[3].children[2]:DoClick()
        assert(not activeFrame())
    end
    assert(equipped==3)
`));

test("recording menu acknowledges server state, survives theme changes and ignores closed replies", () => run(setup + `
    local function replyRecording(enabled,seconds,result,path,id,length)
        uints={id or sent[3],seconds or 0,result or 0}; strings={path or ""}; readBool=enabled
        receivers.ZPBotRecordingReply(length or 200)
    end
    ZPAdminMenu:Open(); ZPAdminMenu:Navigate("recording")
    assert(sent[1]=="ZPBotRecordingRequest" and sent[4]==0)
    assert(ZPAdminMenu:GetState().Recording.Pending and not ZPAdminMenu:GetState().Recording.Ready)
    replyRecording(false,0,0,"",sent[3]+1); assert(ZPAdminMenu:GetState().Recording.Pending)
    replyRecording(false)
    assert(ZPAdminMenu:GetState().Recording.Ready)
    for _,theme in ipairs({"classic","hl2","cs16"}) do
        ZPThemes:UseTheme(theme); paintAll()
        assert(ZPAdminMenu:GetState().Page=="recording")
    end
    ZPAdminMenu:RecordingAction(1); assert(sent[4]==1)
    replyRecording(true,20)
    assert(ZPAdminMenu:GetState().Recording.Enabled and ZPAdminMenu:GetState().Recording.Seconds==20)
    ZPAdminMenu:RecordingAction(3); assert(sent[4]==3)
    replyRecording(true,22,1,"data/zombieplague/bots/diagnostics/test.json")
    assert(ZPAdminMenu:GetState().Recording.Feedback=="zombieplague.brecsaved")
    assert(ZPAdminMenu:GetState().Recording.Enabled)
    ZPAdminMenu:RecordingAction(2); local id=sent[3]
    ZPAdminMenu:Close(); local before=requests
    replyRecording(false,23,0,"",id)
    assert(ZPAdminMenu:GetState().Recording.Enabled)
    ZPAdminMenu:RecordingAction(1); assert(requests==before)
    viewer.superadmin=false; ZPAdminMenu:Open(); ZPAdminMenu:Navigate("recording")
    assert(ZPAdminMenu:GetState().Page=="admin")
`));

test("round page lists authoritative modes, starts eligible modes, and ignores closed or stale replies", () => run(setup + `
    ZPAdminMenu:Open(); ZPAdminMenu:Navigate("rounds")
    assert(sent[1]=="ZPAdminRoundsRequest" and sent[4]==0 and ZPAdminMenu:GetState().Rounds.Pending)
    local function replyRounds(sequence)
        uints={1,sequence or sent[3],2,2,5}
        strings={"","SimpleRound","RoundSimpleName","NemesisRound","RoundNemesisName"}
        local bools={true,false}
        local old=net.ReadBool; net.ReadBool=function() return table.remove(bools,1) end
        receivers.ZPAdminRoundsReply(2000); net.ReadBool=old
    end
    replyRounds(sent[3]+1); assert(ZPAdminMenu:GetState().Rounds.Pending)
    replyRounds()
    local state=ZPAdminMenu:GetState().Rounds
    assert(#state.Entries==2 and state.Entries[1].Allowed and not state.Entries[2].Allowed and not state.Pending)
    local before=requests
    ZPAdminMenu:StartRound("NemesisRound"); ZPAdminMenu:StartRound("unknown"); assert(requests==before)
    for _,theme in ipairs({"classic","hl2","cs16"}) do
        ZPThemes:UseTheme(theme); paintAll()
        assert(ZPAdminMenu:GetState().Page=="rounds")
    end
    ZPAdminMenu:StartRound("SimpleRound")
    assert(requests==before+1 and sent[4]==1 and sent[5]=="SimpleRound")
    now=now+6; hooks.Think.ZPAdminMenu()
    assert(ZPAdminMenu:GetState().Rounds.Feedback=="zombieplague.weaponmenutimeout")
    ZPAdminMenu:RefreshRounds(); local id=sent[3]
    ZPAdminMenu:Back(); assert(ZPAdminMenu:GetState().Page=="admin")
    replyRounds(id); assert(not ZPAdminMenu:GetState().Rounds.Pending)
    ZPAdminMenu:Close(); before=requests
    ZPAdminMenu:StartRound("SimpleRound"); ZPAdminMenu:RefreshRounds(); assert(requests==before)
`));

test("admin navigation is visible only to admins and loads authoritative values", () => run(setup + `
    assert(#ZPMainMenu:GetState().Entries==6)
    viewer.admin=false
    assert(#ZPMainMenu:GetState().Entries==5)
    ZPAdminMenu:Open(); assert(not activeFrame() and requests==0)
    viewer.admin=true; openEnvironment()
    local state=ZPAdminMenu:GetState()
    assert(state.Ready and not state.Pending and not state.Dirty and requests==1)
    assert(activeFrame().keyboard==true)
    assert(not ZPMainMenu:GetState().Open and not ZPSettings:GetState().Open)
    ZPAdminMenu:Back(); assert(ZPAdminMenu:GetState().Page=="settings")
    ZPAdminMenu:Back(); assert(ZPAdminMenu:GetState().Page=="admin")
    ZPAdminMenu:Back(); assert(ZPMainMenu:GetState().Open)
    paintAll()
`));

test("bots page offers only AI creation with a bounded quantity in every theme", () => run(setup + `
    for _,theme in ipairs({"classic","hl2","cs16"}) do
        ZPThemes:UseTheme(theme)
        ZPAdminMenu:Open()
        activeFrame().children[3].children[2]:DoClick()
        assert(ZPAdminMenu:GetState().Page=="bots")
        activeFrame().children[3].children[1]:DoClick()
        assert(ZPAdminMenu:GetState().Page=="botadd")
        local content=activeFrame().children[3]
        assert(content.children[1].text=="zombieplague.adminbotshelp")
        local quantity=content.children[2].children[2]
        assert(quantity.kind=="DComboBox" and #quantity.choices==16 and quantity.text=="1")
        local kind=content.children[2].children[4]
        assert(kind.kind=="DComboBox" and kind.OnMenuOpened and #kind.choices==2)
        assert(kind.choices[1][2]=="adaptive" and kind.choices[2][2]=="basic")
        content.children[3]:DoClick()
        assert(botCommands[#botCommands][1]=="zp_addaibot" and botCommands[#botCommands][2]=="1" and not botCommands[#botCommands][3])
        paintAll()
        ZPAdminMenu:Back(); assert(ZPAdminMenu:GetState().Page=="bots")
    end
    assert(#botCommands==3)
    ZPAdminMenu:AddBot(); assert(#botCommands==3)
    ZPAdminMenu:Navigate("botadd")
    for _,reason in ipairs({"permission","singleplayer","disabled"}) do
        viewer.superadmin=reason~="permission"
        singleplayer=reason=="singleplayer"; botsEnabled=reason~="disabled"
        ZPAdminMenu:Rebuild()
        assert(not ZPAdminMenu:GetState().CanAddBot)
        local content=activeFrame().children[3]; local button=content.children[3]
        assert(not button:IsEnabled() and not content.children[2].children[2]:IsEnabled() and not content.children[2].children[4]:IsEnabled())
        button:DoClick(); ZPAdminMenu:AddBot(); assert(#botCommands==3)
    end
    viewer.superadmin=true; singleplayer=false; botsEnabled=true
    viewer.admin=false; ZPAdminMenu:AddBot(); assert(#botCommands==3)
    viewer.admin=true; ZPAdminMenu:Close(); ZPAdminMenu:AddBot(); assert(#botCommands==3)
`));

test("AI bot quantity and type survive rebuild and reopening and require permission to change", () => run(setup + `
    ZPAdminMenu:Open(); ZPAdminMenu:Navigate("botadd")
    local content=activeFrame().children[3]; local quantity=content.children[2].children[2]
    assert(content.children[2].kind=="DPanel" and quantity.sorted==false)
    for i=1,16 do assert(quantity.choices[i][1]==tostring(i) and quantity.choices[i][2]==i) end
    quantity:OnSelect(6,"6",6)
    assert(ZPAdminMenu:GetState().BotCount==6 and quantity.text=="6")
    content.children[3]:DoClick(); assert(botCommands[1][1]=="zp_addaibot" and botCommands[1][2]=="6")
    local kind=content.children[2].children[4]
    kind:OnSelect(2,"zombieplague.botmetricsbasic","basic")
    assert(ZPAdminMenu:GetState().BotKind=="basic" and kind.text=="zombieplague.botmetricsbasic")
    ZPAdminMenu:SetBotKind("test"); assert(ZPAdminMenu:GetState().BotKind=="basic")
    for _,invalid in ipairs({0,-1,1.5,17,0/0,math.huge,"3",{}}) do ZPAdminMenu:SetBotCount(invalid); assert(ZPAdminMenu:GetState().BotCount==6) end
    ZPAdminMenu:Rebuild(); assert(activeFrame().children[3].children[2].children[2].text=="6")
    ZPAdminMenu:Close(); ZPAdminMenu:SetBotCount(2)
    ZPAdminMenu:Open(); ZPAdminMenu:Navigate("botadd"); assert(ZPAdminMenu:GetState().BotCount==6)
    ZPAdminMenu:SetBotCount(16); ZPAdminMenu:AddBot(); assert(botCommands[2][2]=="16" and botCommands[2][3]=="basic")
    viewer.superadmin=false; ZPAdminMenu:SetBotCount(2); ZPAdminMenu:SetBotKind("adaptive"); ZPAdminMenu:AddBot()
    assert(ZPAdminMenu:GetState().BotCount==16 and ZPAdminMenu:GetState().BotKind=="basic" and #botCommands==2)
`));

test("Bots groups creation, boost editing and history without starting diagnostics on the hub", () => run(setup + `
    for _,theme in ipairs({"classic","hl2","cs16"}) do
        ZPThemes:UseTheme(theme); ZPAdminMenu:Open()
        assert(#activeFrame().children[3].children==4)
        local before=requests
        ZPAdminMenu:Navigate("bots"); assert(requests==before)
        local choices=activeFrame().children[3].children
        assert(#choices==4)
        choices[1]:DoClick(); assert(ZPAdminMenu:GetState().Page=="botadd")
        ZPAdminMenu:Back(); assert(ZPAdminMenu:GetState().Page=="bots")
        choices=activeFrame().children[3].children
        choices[3]:DoClick(); assert(botCommands[#botCommands][1]=="zp_bot_statistics")
        ZPAdminMenu:Open(); ZPAdminMenu:Navigate("bots")
        local equipped=0; ZPBotBoostEditor={Open=function() equipped=equipped+1 end}
        activeFrame().children[3].children[2]:DoClick(); assert(ZPAdminMenu:GetState().Page=="tools")
        activeFrame().children[3].children[1]:DoClick(); assert(equipped==1 and not activeFrame())
        ZPAdminMenu:Open(); ZPAdminMenu:Navigate("bots"); ZPAdminMenu:Back()
        assert(ZPAdminMenu:GetState().Page=="admin")
    end
`));

test("form edits wait for save, validate bounds, and stay disabled until acknowledgment", () => run(setup + `
    openEnvironment()
    ZPAdminMenu:SetValue(5,"200"); ZPAdminMenu:Save()
    assert(requests==1 and ZPAdminMenu:GetState().Feedback=="zombieplague.adminerror")
    ZPAdminMenu:SetValue(5,"10"); ZPAdminMenu:Save()
    assert(requests==2 and sent[3]==1 and sent[5]==5 and sent[11]=="10")
    assert(ZPAdminMenu:GetState().Pending)
    ZPAdminMenu:SetValue(5,"50"); assert(ZPAdminMenu:GetState().Values[6]=="10")
    replyAdmin(1,{"1","1","0","","c","10"})
    assert(not ZPAdminMenu:GetState().Pending and not ZPAdminMenu:GetState().Dirty)
    assert(ZPAdminMenu:GetState().Feedback=="zombieplague.adminsaved")
    local detached=ZPAdminMenu:GetState(); detached.Values[1]="tampered"
    assert(ZPAdminMenu:GetState().Values[1]=="1")
    local input
    for _,panel in ipairs(panels) do if panel.kind=="DTextEntry" and not panel.removed then input=panel end end
    input:SetText("20"); input:OnChange()
    assert(ZPAdminMenu:GetState().Dirty and ZPAdminMenu:GetState().Values[6]=="20" and requests==2)
    paintAll()
`));

test("save and restart button states follow real edits and a successful save", () => run(setup + `
    openEnvironment()
    local frame=activeFrame()
    local restart,refresh,save=frame.children[4],frame.children[5],frame.children[6]
    assert(not save:IsEnabled() and not restart:IsEnabled())
    assert(refresh.tooltip=="zombieplague.adminrefreshhelp")
    ZPAdminMenu:SetValue(5,"100.0")
    assert(not ZPAdminMenu:GetState().Dirty and not save:IsEnabled())
    ZPAdminMenu:SetValue(0,"0"); assert(save:IsEnabled() and not restart:IsEnabled())
    ZPAdminMenu:SetValue(0,"1"); assert(not save:IsEnabled())
    ZPAdminMenu:Refresh(); replyAdmin(0,{"0","1","0","","c","100"},true,0)
    assert(not save:IsEnabled() and not restart:IsEnabled())
    ZPAdminMenu:SetValue(5,"10"); assert(save:IsEnabled())
    save:DoClick(); assert(not save:IsEnabled() and not restart:IsEnabled())
    replyAdmin(2); assert(save:IsEnabled() and not restart:IsEnabled())
    save:DoClick(); replyAdmin(1,{"0","1","0","","c","10"},true,99)
    assert(not save:IsEnabled() and restart:IsEnabled())
    ZPAdminMenu:SetValue(5,"20"); assert(save:IsEnabled() and not restart:IsEnabled())
    ZPAdminMenu:SetValue(5,"10"); assert(not save:IsEnabled() and restart:IsEnabled())
    local color
    draw.DrawText=function(text,font,x,y,value) color=value end
    save:Paint(save.w,save.h)
    assert(color==ZPThemes:GetTheme().Palette.Muted)
    refresh:DoClick(); replyAdmin(0,{"0","1","0","","c","10"},true,0)
    assert(not restart:IsEnabled())
`));

test("restart confirmation is modal, uses each active theme, and closes on theme changes", () => run(setup + `
    openEnvironment()
    ZPAdminMenu:SetValue(0,"0"); ZPAdminMenu:Save()
    replyAdmin(1,{"0","1","0","","c","100"},true,99)
    for _,theme in ipairs({"classic","hl2","cs16"}) do
        ZPThemes:UseTheme(theme)
        ZPAdminMenu:ConfirmReload()
        local dialog=dialogs[#dialogs]
        assert(dialog.modal and dialog.popup and not dialog.removed)
        local painted={}
        draw.RoundedBox=function(radius,x,y,w,h,color) painted[#painted+1]={radius,color} end
        dialog:Paint(dialog.w,dialog.h)
        assert(painted[1][1]==(theme=="cs16" and 0 or 8))
        assert(painted[1][2]==ZPThemes:GetTheme().Palette.Surface)
        assert(painted[2][2]==ZPThemes:GetTheme().Palette.Accent)
        dialog.children[3]:DoClick()
        assert(dialog.removed and requests==2)
    end
    ZPAdminMenu:ConfirmReload(); local dialog=dialogs[#dialogs]
    ZPThemes:UseTheme("classic")
    assert(dialog.removed and requests==2)
`));

test("restart requires a saved pending change and explicit confirmation; cancel sends nothing", () => run(setup + `
    openEnvironment()
    ZPAdminMenu:ConfirmReload(); assert(#dialogs==0)
    ZPAdminMenu:SetValue(0,"0"); ZPAdminMenu:ConfirmReload(); assert(#dialogs==0)
    ZPAdminMenu:Save(); replyAdmin(1,{"0","1","0","","c","100"},true,99)
    assert(ZPAdminMenu:GetState().ReloadRequired)
    local before=requests
    ZPAdminMenu:ConfirmReload()
    assert(#dialogs==1 and requests==before)
    assert(dialogs[1].children[2].text=="zombieplague.adminreloadwarning" and dialogs[1].modal)
    dialogs[1].children[3]:DoClick() -- Cancel.
    assert(dialogs[1].removed)
    assert(requests==before)
    ZPAdminMenu:ConfirmReload(); dialogs[2].children[4]:DoClick()
    assert(requests==before+1 and sent[3]==2 and sent[5]==5 and sent[6]==99)
    ZPAdminMenu:ConfirmReload(); assert(#dialogs==2)
`));

test("stale replies, closed dialogs, timeouts, and permission loss cannot reopen or reload", () => run(setup + `
    openEnvironment()
    ZPAdminMenu:SetValue(0,"0"); ZPAdminMenu:Save()
    local id=sent[4]
    replyAdmin(1,nil,false,0,id-1); assert(ZPAdminMenu:GetState().Pending)
    now=now+6; hooks.Think.ZPAdminMenu()
    assert(not ZPAdminMenu:GetState().Pending and ZPAdminMenu:GetState().Feedback=="zombieplague.weaponmenutimeout")
    replyAdmin(1,nil,false,0,id); assert(ZPAdminMenu:GetState().Dirty)
    ZPAdminMenu:Refresh(); replyAdmin(0,{"0","1","0","","c","100"},true,0)
    assert(not ZPAdminMenu:GetState().CanReload)
    ZPAdminMenu:SetValue(5,"10"); ZPAdminMenu:Save()
    replyAdmin(1,{"0","1","0","","c","10"},true,99)
    ZPAdminMenu:ConfirmReload(); local confirm=function() dialogs[1].children[4]:DoClick() end
    ZPMainMenu:Open(); assert(dialogs[1].removed)
    local before=requests; confirm(); assert(requests==before and ZPMainMenu:GetState().Open)
    ZPMainMenu:Activate("admin"); viewer.admin=false; hooks.Think.ZPAdminMenu()
    assert(not activeFrame())
    viewer.admin=true; openEnvironment()
    ZPThemes:UseTheme("hl2"); assert(activeFrame())
    ZPSettings:Open(); assert(ZPSettings:GetState().Open)
    for _,panel in ipairs(panels) do
        if panel.kind=="DTextEntry" then assert(panel.removed) end
    end
`));
