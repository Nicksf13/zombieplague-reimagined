import test from "node:test";
import { run } from "./helpers/lua-runtime.mjs";
import { botSetup } from "./helpers/adaptive-bots.mjs";

const setup = botSetup + `
local bots=include("sv_bots.lua").bots
local function basicBot(team)
    local bot=newPlayer(team,0)
    bots:Attach(bot,nil,"basic")
    return bot
end
`;

test("basic and adaptive bots coexist, with only adaptive combat writing learned experience", () => run(setup + `
    local host=newPlayer(TEAM_HUMANS,-4000,false)
    consoleCommands.zp_addaibot(host,"zp_addaibot",{"1","basic"})
    assert(#players==1 and messages[#messages].Phrase=="zombieplague.commandnotaccess")
    host.admin=true
    commands.aibot(host,{"1","basic"})
    assert(#players==2 and messages[#messages].Phrase=="zombieplague.aibotbasiccreated" and messages[#messages].Arguments[1]==1)
    consoleCommands.zp_addaibot(host,"zp_addaibot",{"1","aggressive"})
    local basic,adaptive=players[2],players[3]
    local enemy=newPlayer(TEAM_ZOMBIES,500,false)
    assert(bots:GetStatus(basic).Kind=="basic" and bots:GetStatus(basic).ID==64)
    assert(bots:GetStatus(adaptive).Kind=="adaptive" and bots:GetStatus(adaptive).ID==1)

    now=11; bots:Update()
    now=11.5; bots:Update()
    local basicInput,adaptiveInput=command(),command()
    bots:Command(basic,basicInput); bots:Command(adaptive,adaptiveInput)
    assert(basicInput.buttons & IN_ATTACK~=0 and adaptiveInput.buttons & IN_ATTACK~=0)
    local snapshot=ZPBotMetricsProtocol.Snapshot(bots:Diagnostics(0,1))
    assert(snapshot.Rows[1].Kind=="basic" and snapshot.Rows[1].Reason=="profile")
    assert(snapshot.Rows[1].Samples==0 and not snapshot.Rows[1].Decision and not snapshot.Rows[1].Motion and not snapshot.Rows[1].Place)
    assert(snapshot.Rows[2].Decision and snapshot.Rows[2].Motion)
    bots:Damage(enemy,damage(basic,20),true)
    bots:Damage(enemy,damage(adaptive,20),true)
    bots:EndRound(HUMANS_WIN)
    assert(bots:GetStatus(basic).Samples==0 and bots:GetStatus(adaptive).Samples==1)
    assert(not sharedMemory(64,"human","HumanDefault") and sharedMemory(1,"human","HumanDefault"))
`));

test("basic bots use connected nav areas to patrol around a corner and continue after arrival", () => run(setup + `
    loaded=true
    local start,bend,destination=newArea(1,0),newArea(2,0,200),newArea(3,400)
    start.adjacent={bend}; bend.adjacent={start,destination}; destination.adjacent={bend}
    local bot=basicBot(TEAM_HUMANS)
    now=11; bots:Update()
    local plan=bots:Snapshot()[1]
    assert(plan.Goal[1]==400 and plan.Waypoint[2]>40 and math.abs(plan.Waypoint[1])<1 and plan.Route.Route=="mesh")
    local cmd=command(); bots:Command(bot,cmd)
    assert(math.abs(cmd.forward)+math.abs(cmd.side)>0 and cmd.buttons & IN_ATTACK==0)
    bot.position=bend.center; now=11.25; bots:Update()
    assert(bots:Snapshot()[1].Waypoint[1]>40)
    bot.position=destination.center; now=11.5; bots:Update()
    assert(bots:Snapshot()[1].Goal[1]~=400)
`));

test("a basic patrol temporarily drops a stalled destination and chooses another reachable one", () => run(setup + `
    loaded=true
    local start,first,second=newArea(1,0),newArea(2,400),newArea(3,-200)
    start.adjacent={first,second}; first.adjacent={start}; second.adjacent={start}
    basicBot(TEAM_ZOMBIES)
    now=11; bots:Update(); assert(bots:Snapshot()[1].Goal[1]==400)
    now=12.1; bots:Update(); now=13.2; bots:Update()
    now=13.5; bots:Update(); assert(bots:Snapshot()[1].Goal[1]==-200)
`));

test("a basic survivor follows observed teammates, keeps space and never tracks an unseen teammate", () => run(setup + `
    local bot=basicBot(TEAM_HUMANS)
    local ally=newPlayer(TEAM_HUMANS,450,false)
    now=11; bots:Update(); assert(bots:Snapshot()[1].Goal[1]==450)
    local cmd=command(); bots:Command(bot,cmd); assert(cmd.forward>0)

    ally.position=Vector(680,0,0); blockedTarget=680
    now=11.25; bots:Update(); assert(bots:Snapshot()[1].Goal[1]==450)
    bot.position=Vector(450,0,0)
    now=11.5; bots:Update(); assert(#bots:Snapshot()[1].Goal==0)
    blockedTarget=nil; ally.position=Vector(540,0,0)
    now=11.75; bots:Update(); bots:Command(bot,cmd)
    assert(bots:Snapshot()[1].Wait and cmd.forward==0 and cmd.side==0 and not bots:Diagnostics(0,1).Rows[1].Blocked)
`));

test("a basic bot switches from human retreat to zombie pursuit after infection and obeys round gates", () => run(setup + `
    local bot=basicBot(TEAM_HUMANS)
    local infected=newPlayer(TEAM_ZOMBIES,400,false)
    local human=newPlayer(TEAM_HUMANS,480,false)
    bot.health=20
    now=11; bots:Update()
    assert(bots:GetStatus(bot).Action=="retreat" and bots:Snapshot()[1].Goal[1]<0)
    bot.team=TEAM_ZOMBIES; bot.weapon=newWeapon(-1); bot.weapons={bot.weapon}
    hooks.ZPInfectionEvent.ZPAdaptiveBots(bot,infected)
    now=11.25; bots:Update(); local cmd=command(); bots:Command(bot,cmd)
    local status=bots:GetStatus(bot)
    assert(status.Kind=="basic" and status.Role=="zombie" and status.Action=="attack" and status.Samples==0)
    assert(bots:Snapshot()[1].Target==human:EntIndex() and cmd.forward>0 and cmd.buttons & IN_ATTACK==0)
    RoundManager.FreezeTimeActive=true; bots:Command(bot,cmd)
    assert(cmd.forward==0 and cmd.side==0 and cmd.buttons==0)
    RoundManager.FreezeTimeActive=false; values.zp_bot_ai_enabled=false; bots:Command(bot,cmd)
    assert(cmd.forward==0 and cmd.side==0 and cmd.buttons==0)
`));
