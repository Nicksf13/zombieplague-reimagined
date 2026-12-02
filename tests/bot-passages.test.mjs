import test from "node:test";
import { run } from "./helpers/lua-runtime.mjs";
import { passageSetup } from "./helpers/bot-passages.mjs";

test("transient connections plan an explicit breaking prerequisite even when the engine reports the area blocked", () => run(passageSetup + `
    local path=route()
    assert(path.Kind=="complete" and path.Steps[1].Passage.Entity==barrier)
    assert(path.Steps[1].From==1 and path.Steps[1].To==2)
    gate.flags=0; assert(route().Kind=="unreachable","ordinary blocked areas remain blocked")
    gate.flags=NAV_MESH_TRANSIENT; gate.blocked=false
    assert(route().Steps[1].Passage.Entity==barrier,"physical detection also works before a blocked-state update")
    barrier.invalid=true
    assert(not route().Steps[1].Passage,"an open passage needs no action")
    gate.blocked=true
    assert(route().Kind=="complete","verified clear geometry tolerates a stale transient block")
`));

test("breaking carries a route cost, allowing a cheaper detour and a harder wall to change the decision", () => run(passageSetup + `
    local bend,exit=passageArea(4,0,600),passageArea(5,360,600)
    start.adjacent={gate,bend}; bend.adjacent={exit}; exit.adjacent={goal}
    assert(route().Steps[1].To==2,"the short destructible passage costs less than the long detour")
    barrier.health=1000
    assert(route().Steps[1].To==4,"a stronger wall makes the detour preferable")
    barrier.invalid=true
    assert(route().Steps[1].To==2,"cleared geometry returns to normal travel cost")
`));

test("explicit blockers, doors, indestructible entities and trigger-only objects cannot be bypassed by transient", () => run(passageSetup + `
    for _,flag in ipairs({NAV_MESH_BLOCKED_LUA,NAV_MESH_NAV_BLOCKER,NAV_MESH_BLOCKED_PROPDOOR}) do
        gate.flags=NAV_MESH_TRANSIENT | flag
        assert(route().Kind=="unreachable")
    end
    gate.flags=NAV_MESH_TRANSIENT
    for _,class in ipairs({"worldspawn","func_door","func_button","unknown_addon_entity"}) do
        barrier.class=class; assert(route().Kind=="unreachable",class)
    end
    barrier.class="func_breakable"; barrier.damageMode=0; assert(route().Kind=="unreachable")
    barrier.damageMode=2; barrier.material=7; assert(route().Kind=="unreachable")
    barrier.material=0; barrier.health=0; assert(route().Kind=="unreachable")
    barrier.health=100
    assert(route({AllowBreaking=false}).Kind=="unreachable","boost prerequisites cannot require breaking")
`));

test("removing one wall must leave collision clearance and supported ground", () => run(passageSetup + `
    local second=newBarrier(160); second.class="worldspawn"
    assert(route().Kind=="unreachable","another obstruction behind the wall invalidates the candidate")
    second.invalid=true
    floorAt=function(x) return x<80 or x>150 end
    assert(route().Kind=="unreachable","breaking must not create a route over a hole")
    floorAt=function(_,_,filter) return not ignored(filter,barrier) end
    assert(route().Kind=="unreachable","the wall cannot supply the floor it would remove")
    floorAt=function() return true end
    assert(route().Kind=="complete")
`));

test("a blocked transient destination and a passage inside one area retain the same prerequisite", () => run(passageSetup + `
    goal.flags=NAV_MESH_TRANSIENT; goal.blocked=true
    assert(route().Kind=="complete","a transient goal is inspected instead of rejected before search")
    areas={start}; start.adjacent={}; start.flags=NAV_MESH_TRANSIENT; start.blocked=true
    function start:Contains() return true end
    function start:GetClosestPointOnArea(p) return Vector(p.x,p.y,0) end
    local path=routing.findPath(bot,Vector(240,0,0),physics(bot),function() return 1 end)
    assert(path.Kind=="complete" and path.Steps[1].Passage.Entity==barrier)
    path=routing.findPath(bot,Vector(240,0,0),physics(bot),function() return math.huge end)
    assert(path.Kind=="unreachable","same-area retries must respect rejected passages")
`));

test("the navigator approaches a planned wall, yields to normal attacks and resumes after physical clearance", () => run(passageSetup + `
    local navigator=construct(include("sv_bot_navigation.lua").BotNavigator)
    local steering=navigator:Steer(bot,goal.center,now)
    assert(steering.Controller=="breakable_passage" and steering.Position and steering.Position.x>0)
    assert(steering.Obstruction==barrier and not steering.Unreachable)
    bot.position=Vector(88,0,0); now=now+0.25
    steering=navigator:Steer(bot,goal.center,now)
    assert(steering.Obstruction==barrier and not steering.Position)
    barrier.invalid=true; now=now+0.25
    steering=navigator:Steer(bot,goal.center,now)
    assert(steering.Position and not steering.Obstruction and not steering.Unreachable)
    assert(gate.blocked,"navigation must never force an engine area to become unblocked")
`));

test("failed damage attempts feed back into route planning and select an available detour", () => run(passageSetup + `
    local breaker=construct(include("sv_bot_breakables.lua").BotBreaker)
    local navigator=construct(include("sv_bot_navigation.lua").BotNavigator,function(entity) return breaker:CanAttempt(entity,now) end)
    local bend,exit=passageArea(4,0,600),passageArea(5,360,600)
    start.adjacent={gate,bend}; bend.adjacent={exit}; exit.adjacent={goal}
    assert(navigator:Steer(bot,goal.center,now).Obstruction==barrier)
    bot.position=Vector(88,0,0)
    local senses={Visible=false,Allies=0,Enemies=0}
    for index=0,3 do
        now=11+index
        assert(breaker:Resolve(bot,navigator:Steer(bot,goal.center,now),senses,now))
    end
    now=15; assert(not breaker:Resolve(bot,navigator:Steer(bot,goal.center,now),senses,now))
    assert(not breaker:CanAttempt(barrier,now))
    now=15.25; navigator:Steer(bot,goal.center,now)
    now=15.5; local steering=navigator:Steer(bot,goal.center,now)
    assert(navigator.path[1].To==4 and steering.Position and not steering.Obstruction)
    now=36; assert(breaker:CanAttempt(barrier,now))
`));

test("an approach without physical progress is bounded and resets with navigation lifecycle", () => run(passageSetup + `
    local navigator=construct(include("sv_bot_navigation.lua").BotNavigator)
    assert(navigator:Steer(bot,goal.center,now).Obstruction==barrier)
    now=18; local steering=navigator:Steer(bot,goal.center,now)
    assert(steering.Stuck and not steering.Position)
    now=18.25; steering=navigator:Steer(bot,goal.center,now)
    assert(steering.Unreachable and not steering.Obstruction)
    navigator:Reset(); now=19
    assert(navigator:Steer(bot,goal.center,now).Obstruction==barrier)
`));

test("the controller preserves its goal and uses ordinary player attack commands for planned passages", () => run(passageSetup + `
    local bots=include("sv_bots.lua").bots
    bots:Attach(bot,"aggressive"); bots.bots[1].Wander=goal.center
    now=11; bots:Update()
    local plan=bots.bots[1].Plan
    assert(plan.Goal.x==360 and plan.Steering.Controller=="breakable_passage" and not plan.Breakable)
    bot.position=Vector(88,0,0); now=11.25; bots:Update()
    now=11.5; bots:Update()
    local cmd=command(); bots:Command(bot,cmd)
    assert(bots.bots[1].Plan.Breakable.Entity==barrier and cmd.buttons & IN_ATTACK~=0,
        tostring(cmd.buttons)..":"..tostring(bots.bots[1].RecordingInput and bots.bots[1].RecordingInput.AttackGate))
    assert(barrier.health==100 and bots.bots[1].Brain:Samples()==0)
    barrier.invalid=true; now=12; bots:Update(); cmd=command(); bots:Command(bot,cmd)
    assert(not bots.bots[1].Plan.Breakable and cmd.forward>0 and bots.bots[1].Plan.Goal.x==360)
`));

test("a newly blocked transient connection replans its action cost before approaching", () => run(passageSetup + `
    local bend,exit=passageArea(4,0,200),passageArea(5,360,200)
    start.adjacent={gate,bend}; bend.adjacent={exit}; exit.adjacent={goal}
    barrier.invalid=true; gate.blocked=false
    local navigator=construct(include("sv_bot_navigation.lua").BotNavigator)
    assert(navigator:Steer(bot,goal.center,now).Position and navigator.path[1].To==2)
    barrier.invalid=false; gate.blocked=true; now=10.25
    assert(not navigator:Steer(bot,goal.center,now).Position)
    now=10.5; local steering=navigator:Steer(bot,goal.center,now)
    assert(navigator.path[1].To==4 and steering.Position and not steering.Obstruction)
`));

test("a destroyed entity cannot confirm a passage that has lost its floor or gained another obstacle", () => run(passageSetup + `
    local navigator=construct(include("sv_bot_navigation.lua").BotNavigator)
    assert(navigator:Steer(bot,goal.center,now).Obstruction==barrier)
    barrier.invalid=true; floorAt=function(x) return x<80 end; now=10.25
    local steering=navigator:Steer(bot,goal.center,now)
    assert(steering.Stuck and not steering.Position)
    navigator:Reset(); floorAt=function() return true end; barrier.invalid=false
    assert(navigator:Steer(bot,goal.center,now).Obstruction==barrier)
    barrier.invalid=true; local replacement=newBarrier(140); replacement.class="worldspawn"; now=10.5
    steering=navigator:Steer(bot,goal.center,now)
    assert(steering.Stuck and not steering.Position)
`));

test("transient inspection budgets continue from a reachable frontier instead of declaring long routes impossible", () => run(passageSetup + `
    barrier.invalid=true; areas={}
    local first=newArea(1,0)
    local function marked(_,flag) return flag==NAV_MESH_TRANSIENT end
    first.HasAttributes=marked
    local previous=first
    for index=2,41 do
        local area=newArea(index,(index-1)*64); area.HasAttributes=marked
        previous.adjacent={area}; previous=area
    end
    local path=routing.findPath(bot,previous.center,physics(bot),function() return 1 end)
    assert(path.Kind=="partial" and path.Detail.Reason=="budget" and #path.Steps==32)
    local frontier=path.Steps[#path.Steps].Position
    path=routing.findPath(bot,previous.center,physics(bot),function() return 1 end,frontier)
    assert(path.Kind=="complete","the next bounded search continues from the frontier")
`));

test("pre-round exploration and disabled breaking cannot retain a planned destruction action", () => run(passageSetup + `
    local navigator=construct(include("sv_bot_navigation.lua").BotNavigator)
    assert(navigator:Steer(bot,goal.center,now).Obstruction==barrier)
    now=10.25
    local steering=navigator:Steer(bot,goal.center,now,nil,false,nil,40,false)
    assert(steering.Unreachable and not steering.Obstruction)
    local bots=include("sv_bots.lua").bots
    bots:Attach(bot,"aggressive"); bots.bots[1].Wander=goal.center
    RoundManager.GetRoundState=function() return ROUND_STARTING_NEW_ROUND end
    now=11; bots:Update(); local cmd=command(); bots:Command(bot,cmd)
    assert(not bots.bots[1].Plan.Breakable and cmd.buttons & IN_ATTACK==0)
    assert(not bots.bots[1].Plan.Steering.Obstruction)
`));
