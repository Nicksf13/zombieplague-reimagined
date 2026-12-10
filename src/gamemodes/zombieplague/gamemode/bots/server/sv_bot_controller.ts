import type { BotBrain as BrainType } from "./sv_bot_brain";
import type { BotNavigator as NavigatorType } from "./sv_bot_navigation";
import type { BotPerception as PerceptionType, BotSenses } from "./sv_bot_perception";
import type { BotPlan, DestinationRequest } from "./sv_bot_motor";
import type { BotMetrics as MetricsType } from "./sv_bot_metrics";
import type { BotMotionLearner as MotionType } from "./sv_bot_motion";
import type { BotPlaces as PlacesType } from "./sv_bot_places";
import type { BotDamageGuard as GuardType } from "./sv_bot_damage_guard";
import type { BotExecutionTracker as ExecutionType, MotorExecution } from "./sv_bot_execution";
import type { BotExperience } from "./sv_bot_contexts";
import type { Intervention } from "./sv_bot_experience_trace";
const { profiles } = include("sv_bot_brain.lua") as typeof import("./sv_bot_brain");
const { BotContexts, scopeFor, isProfile } = include("sv_bot_contexts.lua") as typeof import("./sv_bot_contexts");
export { isProfile };
const { BasicBotPolicy } = include("sv_bot_basic.lua") as typeof import("./sv_bot_basic");
const { BotMetrics } = include("sv_bot_metrics.lua") as typeof import("./sv_bot_metrics");
const { BotNavigator } = include("sv_bot_navigation.lua") as typeof import("./sv_bot_navigation");
const { BotPerception, role } = include("sv_bot_perception.lua") as typeof import("./sv_bot_perception");
const motor = include("sv_bot_motor.lua") as typeof import("./sv_bot_motor");
const { BotPlaces } = include("sv_bot_places.lua") as typeof import("./sv_bot_places");
const { BotPlaceCatalog } = include("sv_bot_place_catalog.lua") as typeof import("./sv_bot_place_catalog");
const { BotBoostManager } = include("sv_bot_boost.lua") as typeof import("./sv_bot_boost");
const { BotStatistics } = include("sv_bot_statistics.lua") as typeof import("./sv_bot_statistics");
const { evaluationRequested } = include("sv_bot_learning_gate.lua") as typeof import("./sv_bot_learning_gate");
const { BotTrafficManager } = include("sv_bot_traffic.lua") as typeof import("./sv_bot_traffic");
const { BotDamageGuard } = include("sv_bot_damage_guard.lua") as typeof import("./sv_bot_damage_guard");
const { BotExperienceTrace } = include("sv_bot_experience_trace.lua") as typeof import("./sv_bot_experience_trace");
const { BotExecutionTracker } = include("sv_bot_execution.lua") as typeof import("./sv_bot_execution");
const { BotDamageEvents, fallDamage } = include("sv_bot_damage_events.lua") as typeof import("./sv_bot_damage_events");
const { physics } = include("sv_bot_motion_physics.lua") as typeof import("./sv_bot_motion_physics");
const { BotObjectives } = include("sv_bot_objectives.lua") as typeof import("./sv_bot_objectives");
const { BotHearing } = include("sv_bot_hearing.lua") as typeof import("./sv_bot_hearing");
const { BotContacts } = include("sv_bot_contacts.lua") as typeof import("./sv_bot_contacts");
const { BotBreaker } = include("sv_bot_breakables.lua") as typeof import("./sv_bot_breakables");
const { BotJumpControl } = include("sv_bot_jump_control.lua") as typeof import("./sv_bot_jump_control");
const { BotActivity } = include("sv_bot_activity.lua") as typeof import("./sv_bot_activity");
interface ManagedBot {
    RecordingInput?: { Time: number; Gate: string; AttackGate: string; Forward: number; Side: number; Keys: number; Controllers: string[] };
    Player: ZPServerPlayer; Basic?: InstanceType<typeof BasicBotPolicy>; Brain?: BrainType; Navigation: NavigatorType; Perception: PerceptionType;
    ID: number; Profile: ZPBotProfile; Role: ZPBotRole; Plan?: BotPlan; NextThink: number; Wander?: GLuaVector;
    Scope: ZPBotScope; Metrics: MetricsType; Motion?: MotionType;
    Places?: PlacesType;
    Breaker: InstanceType<typeof BotBreaker>;
    Policy: string;
    Guard: GuardType;
    Execution?: ExecutionType;
    Objectives: InstanceType<typeof BotObjectives>; Jumps: InstanceType<typeof BotJumpControl>; SafeSince?: number;
}

export class BotController implements ZPBotManager {
    readonly Statistics: InstanceType<typeof BotStatistics> = new BotStatistics(ply => {
        const bot = this.Find(ply);
        const position = ply.GetPos();
        return [bot?.ID ?? 0, scopeFor(ply).Role, scopeFor(ply).ClassID, bot?.Policy ?? "external",
            this.Boosts.Store.Version(), ply.Health(), ply.GetMaxHealth(), ply.GetRunSpeed(), ply.GetJumpPower(),
            ply.GetWeapons().map(weapon => weapon.GetClass()).sort().join(","), position.x, position.y, position.z].join(":");
    });
    readonly Trace: InstanceType<typeof BotExperienceTrace> = new BotExperienceTrace(this.Statistics.Session);
    readonly Hearing = new BotHearing();
    private contacts = new BotContacts();
    readonly Activity = new BotActivity(this.Statistics.Session, this.Statistics.Code);
    private damageEvents = new BotDamageEvents(this.Statistics.Session);
    private statisticsDeaths = new Set<ZPServerPlayer>();
    private evaluation = false;
    private experiment = "";
    private benchmarks = new Map<ZPServerPlayer, GLuaVector>();
    Benchmark(id: number, goal: GLuaVector): boolean {
        const bot = this.bots.find(entry => entry.ID === id);
        if (!evaluationRequested() || !bot?.Brain || !bot.Player.Alive() || bot.Player.IsFrozen() || (RoundManager as ZPServerRoundManager).FreezeTimeActive ||
            (RoundManager as ZPServerRoundManager).GetPlayersToPlay(true).some(other => other !== bot.Player && other.Alive() && other.Team() !== bot.Player.Team())) return false;
        this.Clear(bot); this.benchmarks.set(bot.Player, goal); return true;
    }
    readonly Boosts: InstanceType<typeof BotBoostManager> = new BotBoostManager((ply, component, amount) => { const bot = this.Find(ply); if (bot) this.Statistics.Reward(bot.ID, "boost", component, amount); },
        ply => { const bot = this.Find(ply); return bot ? this.Trace.Channel(bot.ID, bot.Scope) : undefined; },
        (ply, name) => { const bot = this.Find(ply); if (bot) this.Activity.Event(bot.ID, name); });
    ManagedPlayers(kind?: ZPBotKind): ZPServerPlayer[] {
        return this.bots.filter(bot => kind === undefined || kind === (bot.Basic ? "basic" : "adaptive")).map(bot => bot.Player);
    }
    Snapshot(): object[] {
        return this.bots.filter(bot => IsValid(bot.Player)).slice(0, 128).map(bot => {
            const plan = bot.Plan, goal = plan?.Goal, enemy = plan?.Senses.EnemyPosition, steering = plan?.Steering.Position, aim = plan?.Senses.AimPosition;
            const waypoint = plan?.Steering.Waypoint;
            return { ID: bot.ID, Kind: bot.Basic ? "basic" : "adaptive", Entity: bot.Player.EntIndex(), Scope: { ...bot.Scope }, Policy: bot.Policy,
                NextThink: bot.NextThink, PlanAt: plan?.Updated, ReadyAt: plan?.ReadyAt, Action: plan?.Action,
                Visible: plan?.Senses.Visible, Target: plan?.Senses.Target?.EntIndex(),
                Breakable: plan?.Breakable?.Entity.EntIndex(),
                Contact: plan?.Senses.Contact ? { Reporter: plan.Senses.Contact.Reporter, Time: plan.Senses.Contact.Time,
                    Position: [plan.Senses.Contact.Position.x, plan.Senses.Contact.Position.y, plan.Senses.Contact.Position.z] } : undefined,
                Enemy: enemy ? [enemy.x, enemy.y, enemy.z] : [], Goal: goal ? [goal.x, goal.y, goal.z] : [],
                Steering: steering ? [steering.x, steering.y, steering.z] : [], Aim: aim ? [aim.x, aim.y, aim.z] : [],
                Wait: plan?.Wait === true, Stuck: plan?.Steering.Stuck, Move: plan?.Steering.Pick?.Action,
                Route: bot.Navigation.Status(), Navigation: bot.Navigation.Diagnostic(), Boost: plan?.Boost, Input: bot.RecordingInput,
                BlockedProbe: plan?.Steering.Probe,
                BlockedSupport: plan?.Steering.SupportProbe,
                Waypoint: waypoint ? [waypoint.x, waypoint.y, waypoint.z] : [],
                Traffic: this.traffic.Diagnostic(bot.Player, CurTime()),
                Decision: plan?.DecisionID, Motion: plan?.MotionID, Stage: plan?.StageID };
        });
    }
    MarkTrace(id: number, label: string): void {
        const bot = this.bots.find(entry => entry.ID === id); if (!bot?.Brain || !bot.Motion || !bot.Places) return;
        const trace = this.Trace.Channel(id, bot.Scope), tactical = bot.Brain.ExperienceID(), place = bot.Places.ExperienceID(), boost = this.Boosts.ExperienceID(bot.Player);
        trace.Record({ Kind: "marker", Learner: "motion", Experience: trace.NewID("marker"), Reason: label,
            Open: { Tactical: tactical !== "" ? [tactical] : [], Motion: bot.Motion.PendingExperiences(),
                Place: place !== "" ? [place] : [], Boost: boost !== "" ? [boost] : [] } });
    }
    private bots: ManagedBot[] = [];
    private contexts = new BotContexts((id, system, component, amount) => this.Statistics.Reward(id, system, component, amount), (id, scope) => this.Trace.Channel(id, scope), true);
    private placeCatalog = new BotPlaceCatalog();
    private cursor = 0;
    private traffic = new BotTrafficManager();
    Available(): number { return 64 - this.bots.length; }
    Attach(ply: ZPServerPlayer, requested?: ZPBotProfile, kind: ZPBotKind = "adaptive"): void {
        if (!IsValid(ply) || !ply.IsBot() || ply.ZPIdleTestBot || this.Find(ply) || this.Available() <= 0) return;
        const basic = kind === "basic";
        // Use the upper slots for transient bots so the first adaptive bot can usually reuse identity 1.
        let id = basic ? 64 : 1;
        while (this.bots.some(bot => bot.ID === id)) id += basic ? -1 : 1;
        const profile = basic ? "cooperative" : this.ChooseProfile(ply, id, requested);
        const experience = basic ? undefined : this.contexts.Get(ply, id, profile);
        const scope = experience?.Scope ?? scopeFor(ply);
        const breaker = new BotBreaker();
        const bot: ManagedBot = { Player: ply, Scope: scope, Metrics: experience?.Metrics ?? new BotMetrics(ZPBotMetricsProtocol.Empty()),
            Navigation: new BotNavigator(entity => breaker.CanAttempt(entity, CurTime())), Perception: new BotPerception(),
            Breaker: breaker, Policy: "basic-v1", Guard: new BotDamageGuard(id),
            Objectives: new BotObjectives(name => this.Activity.Event(id, name)), Jumps: new BotJumpControl(),
            ID: id, Profile: profile, Role: role(ply) ?? "human", NextThink: CurTime() + (id % 5) * 0.04 };
        if (experience) {
            this.LoadExperience(bot, experience);
            this.Statistics.Attach(id);
        } else bot.Basic = new BasicBotPolicy();
        bot.Metrics.Reset();
        this.bots.push(bot);
    }
    private ChooseProfile(ply: ZPServerPlayer, id: number, requested?: ZPBotProfile): ZPBotProfile {
        const savedProfile = this.contexts.Profile(ply, id);
        const preferred = (evaluationRequested() ? savedProfile : requested) ?? savedProfile;
        if (preferred) return preferred;
        const counts = profiles.map(profile => this.bots.filter(bot => !bot.Basic && bot.Profile === profile).length);
        const choices = profiles.filter((_profile, index) => counts[index] === Math.min(...counts));
        return choices[math.random(1, choices.length) - 1] ?? "aggressive";
    }
    private LoadExperience(bot: ManagedBot, experience = this.contexts.Get(bot.Player, bot.ID, bot.Profile)): void {
        const trace = this.Trace.Channel(bot.ID, experience.Scope);
        bot.Brain = experience.Brain; bot.Metrics = experience.Metrics; bot.Motion = experience.Motion; bot.Policy = experience.Policy;
        bot.Places = new BotPlaces(this.placeCatalog, experience.Places, bot.ID, bot.Profile, trace, name => this.Activity.Event(bot.ID, name), true);
        bot.Execution = new BotExecutionTracker(trace);
    }
    private Find(ply: ZPServerPlayer): ManagedBot | undefined { return this.bots.find(bot => bot.Player === ply); }
    private CanMove(): boolean {
        const state = RoundManager.GetRoundState();
        return !(RoundManager as ZPServerRoundManager).FreezeTimeActive &&
            (state === ROUND_PLAYING || state === ROUND_STARTING_NEW_ROUND);
    }
    GetStatus(ply: ZPServerPlayer): ZPBotStatus | undefined {
        const bot = this.Find(ply);
        return bot ? { ID: bot.ID, Kind: bot.Basic ? "basic" : "adaptive", Profile: bot.Brain?.ActiveProfile() ?? bot.Profile,
            Role: bot.Role, Action: bot.Plan?.Action ?? "defend", Samples: bot.Brain?.Samples() ?? 0 } : undefined;
    }
    private Clear(bot: ManagedBot, reason = "reset_or_inactive"): void {
        this.contacts.Remove(bot.Player);
        bot.Breaker.Reset();
        motor.resetWeapons(bot.Player);
        bot.Objectives.Reset(); bot.Jumps.Reset(); delete bot.SafeSince;
        bot.Execution?.Reset(CurTime());
        this.traffic.Remove(bot.Player); bot.Guard.Reset();
        this.Boosts.Cancel(bot.Player);
        this.Activity.Reset(bot.ID);
        bot.Basic?.Reset(); bot.Brain?.Reset(reason); bot.Navigation.Reset(); bot.Perception.Reset();
        bot.Metrics.Reset();
        bot.Motion?.Cancel(reason);
        bot.Places?.Reset();
        this.Statistics.Finish(bot.ID, "interrupted", reason);
        delete bot.Plan; delete bot.Wander; bot.NextThink = CurTime();
    }
    private SyncScope(bot: ManagedBot): void {
        if (!IsValid(bot.Player) || !role(bot.Player)) return;
        const scope = scopeFor(bot.Player);
        if (ZPBotMetricsProtocol.Key(scope) === ZPBotMetricsProtocol.Key(bot.Scope)) return;
        this.Clear(bot, "scope_changed");
        this.benchmarks.delete(bot.Player);
        if (bot.Basic) bot.Metrics = new BotMetrics(ZPBotMetricsProtocol.Empty());
        else this.LoadExperience(bot);
        bot.Scope = scope; bot.Role = scope.Role; bot.Metrics.Reset();
    }
    Reset(ply: ZPServerPlayer): void { this.statisticsDeaths.delete(ply); this.benchmarks.delete(ply); const bot = this.Find(ply); if (bot) { this.Clear(bot); this.SyncScope(bot); } }
    Remove(ply: ZPServerPlayer): void {
        this.statisticsDeaths.delete(ply);
        const bot = this.Find(ply);
        if (!bot) return;
        this.Clear(bot);
        this.benchmarks.delete(ply);
        this.bots = this.bots.filter(other => other !== bot);
    }

    private Plan(bot: ManagedBot, players: ZPServerPlayer[], now: number): void {
        const ply = bot.Player, currentRole = role(ply);
        if (!IsValid(ply) || !ply.Alive() || !currentRole || ply.IsFrozen()) { this.Clear(bot); bot.NextThink = now + 1; return; }
        this.SyncScope(bot);
        this.Activity.Context(bot.ID, bot.Scope);
        const { Basic: basic, Brain: brain, Motion: motion, Places: places } = bot;
        if (motion) {
            const observedPhysics = physics(ply);
            motion.Observe({ Mode: observedPhysics.Mode, Position: ply.GetPos(), Velocity: ply.GetVelocity(), Run: observedPhysics.Run, Controlled: true, Moving: false });
        }
        const benchmark = this.benchmarks.get(ply);
        if (benchmark && players.some(other => other !== ply && other.Alive() && other.Team() !== ply.Team())) {
            this.Statistics.Finish(bot.ID, "interrupted", "opponent_joined"); this.benchmarks.delete(ply); this.Clear(bot); return;
        }
        const playing = !benchmark && RoundManager.GetRoundState() === ROUND_PLAYING;
        // The infection countdown is unfrozen preparation: explore without combat decisions.
        const senses: BotSenses = playing ? bot.Perception.Observe(ply, players, now, bot.Navigation.IsFollowing()) : { Visible: false, Allies: 0, Enemies: 0 };
        if (playing) this.contacts.Report(ply, senses, now);
        senses.RecentDamage = bot.Objectives.UnderFire(now);
        const sound = playing && !basic ? this.Hearing.Listen(ply, now) : undefined;
        if (sound) senses.Sound = sound;
        if (currentRole === "zombie" && bot.Objectives.Inspected(senses, now)) { delete senses.EnemyPosition; delete senses.AimPosition; delete senses.Target; }
        if (playing && !basic && !senses.EnemyPosition) {
            const contact = this.contacts.Listen(ply, players, now);
            if (contact) {
                senses.Contact = contact;
                if (contact.ID !== bot.Plan?.Senses.Contact?.ID) this.Activity.Event(bot.ID, "Contact:received");
            }
        }
        const distance = senses.EnemyPosition ? Math.sqrt(ply.GetPos().DistToSqr(senses.EnemyPosition)) : Infinity;
        let action: ZPBotAction = "group";
        if (basic) action = basic.Action(ply, senses);
        else if (brain) {
            const health = ply.Health() / Math.max(1, ply.GetMaxHealth());
            if (senses.Visible) action = brain.Decide({ Role: currentRole, Variant: bot.Scope.Variant, Health: health, Distance: distance,
                Allies: senses.Allies, Enemies: senses.Enemies, HasAlly: senses.AllyPosition !== undefined, RecentDamage: senses.RecentDamage }, now);
            else if (playing && brain.ContinueRetreat(false, now, health)) action = "retreat";
            else brain.Finish();
        }
        const follow = basic?.Follow(ply, senses, now);
        const holding = follow?.Holding === true;
        const profile = brain?.ActiveProfile() ?? bot.Profile;
        places?.SetProfile(profile);
        const requested: DestinationRequest = basic && currentRole === "human" && !senses.Visible ?
            { Goal: holding ? undefined : follow?.Goal, Move: follow ? "follow_ally" : "none", Interventions: [] } : motor.request(ply, senses, action, profile);
        const interventions: Intervention[] = [...requested.Interventions];
        const movementAction = requested.Withdraw ? "retreat" : action;
        const objective = bot.Objectives.Resolve(ply, senses, movementAction, requested, now);
        let goal = objective.Goal;
        const cooperating = this.Boosts.Token(ply) !== undefined || this.traffic.Control(ply, now) !== undefined;
        const place = benchmark || cooperating || objective.Mode === "investigate" ? undefined : places?.Update(ply, senses, movementAction, now);
        if (place) {
            goal = place.Goal;
            // Cover implements a selected retreat/defense; it does not replace its tactical purpose.
            if (action !== "retreat" && action !== "defend") interventions.push({ Controller: "places", Reason: "place_destination", Tactical: true, Motion: false });
        }
        if (benchmark) goal = benchmark;
        if (!goal && !holding) {
            if (!bot.Wander || ply.GetPos().DistToSqr(bot.Wander) < 2500) {
                const wander = bot.Navigation.Wander(ply);
                if (wander) bot.Wander = wander;
                else if (basic) delete bot.Wander;
            }
            goal = bot.Wander;
        }
        const chasing = goal !== undefined && goal === senses.EnemyPosition;
        const sprintPreferred = movementAction === "retreat" || (currentRole === "zombie" && (action === "attack" || (ply.IsNemesis() && chasing) ||
            (objective.Mode === "investigate" && (senses.EnemyPosition !== undefined || senses.Contact !== undefined)))) ||
            (currentRole === "human" && place !== undefined && !place.Holding);
        const intent = benchmark ? "benchmark:" + benchmark.x + ":" + benchmark.y + ":" + benchmark.z : place ? "place:" + place.Key : follow?.Key ??
            (objective.Key + (goal === bot.Wander && goal ? ":" + goal.x + ":" + goal.y + ":" + goal.z : ""));
        let boost = basic ? undefined : this.Boosts.Control(ply, now);
        if (boost) goal = boost.Goal;
        let steering = boost?.Steering ?? (goal ? bot.Navigation.Steer(ply, goal, now, motion, sprintPreferred, boost ? "boost:" + boost.Token : intent,
            follow?.Tolerance ?? (!boost && !place && chasing ? requested.ArrivalTolerance : undefined), playing && !boost && !senses.Visible && !senses.RecentDamage) :
            { Jump: false, Duck: false, Use: false, Stuck: false });
        if (!basic && !boost && steering.Unreachable && goal) {
            const availablePeers = this.bots.filter(peer => !peer.Basic && (peer === bot ||
                (senses.KnownAllies?.includes(peer.Player) === true && !peer.Objectives.UnderFire(now) && !peer.Plan?.Senses.Visible))).map(peer => peer.Player);
            if ((movementAction === "retreat" && senses.EnemyPosition && this.Boosts.Escape(ply, senses.EnemyPosition, availablePeers, now)) ||
                this.Boosts.Start(ply, goal, availablePeers, now)) {
                boost = this.Boosts.Control(ply, now);
                if (boost) { goal = boost.Goal; steering = boost.Steering ?? bot.Navigation.Steer(ply, goal, now, motion, false, "boost:" + boost.Token, undefined, false); }
            }
        }
        const motionID = motion?.ExperienceID() ?? "", stageID = motion?.Stage() ?? "";
        const localRequest = { Local: steering.Pick?.Action ?? "wait", Waypoint: steering.Position ? [steering.Position.x, steering.Position.y, steering.Position.z] : [] };
        if (boost?.Steering) motion?.Cancel("controller_substitution", false, { Controller: "boost", Reason: "cooperative_boost", Tactical: true, Motion: true });
        if (boost) interventions.push({ Controller: "boost", Reason: "cooperative_boost", Tactical: true, Motion: boost.Steering !== undefined });
        if (boost && steering.Unreachable) { this.Boosts.Cancel(ply); boost = undefined; }
        if (!goal) {
            motion?.Cancel("no_destination");
            if (basic && bot.Plan?.Goal) bot.Navigation.Reset(false);
        }
        if (!boost) {
            this.traffic.Request(ply, steering, this.bots.map(other => ({ Player: other.Player, ID: other.ID,
                Target: other.Plan?.Steering.Waypoint ?? other.Plan?.Steering.Position, Entry: other.Plan?.Steering.Entry,
                Busy: other.Plan?.Boost !== undefined })), now);
            const negotiated = this.traffic.Control(ply, now);
            if (negotiated) {
                steering = negotiated; motion?.Cancel("controller_substitution", false, { Controller: "traffic", Reason: "negotiated_passage", Tactical: true, Motion: true });
                interventions.push({ Controller: "traffic", Reason: "negotiated_passage", Tactical: true, Motion: true });
            }
        } else this.traffic.Remove(ply);
        if (place && steering.Unreachable) places?.Failed();
        const stalled = basic && goal && steering.Stuck && !steering.Controller && !steering.Use && !steering.Obstruction && !steering.Blocker;
        if ((steering.Unreachable || stalled) && !boost) bot.Objectives.Failed(now);
        if ((steering.Unreachable || stalled) && chasing && senses.Target && (!senses.Visible || distance > 160)) {
            bot.Perception.Ignore(senses.Target, now); brain?.Finish(); action = "group";
            senses.Visible = false; delete senses.Target; delete senses.AimPosition; delete senses.EnemyPosition;
        }
        if (steering.Unreachable || stalled) {
            if (follow) basic?.FollowFailed(now);
            if (goal && goal === bot.Wander) { bot.Navigation.SearchFailed(goal, now); delete bot.Wander; }
            if (stalled) bot.Navigation.Reset(false);
        }
        const breaking = playing && !benchmark && !boost && !this.traffic.Control(ply, now) ? bot.Breaker.Resolve(ply, steering, senses, now) : undefined;
        if (breaking) {
            steering = breaking.Steering;
            const intervention = { Controller: "breakable", Reason: "clear_route_obstruction", Tactical: true, Motion: true };
            interventions.push(intervention); motion?.Cancel("controller_substitution", false, intervention);
            if (bot.Plan?.Breakable?.Entity !== breaking.Entity) this.Activity.Event(bot.ID, "Breakable:started");
        }
        if (steering.Controller === "breakable_passage")
            interventions.push({ Controller: "breakable_passage", Reason: "clear_route_obstruction", Tactical: true, Motion: true });
        const sameContact = senses.Target !== undefined && senses.Target === bot.Plan?.Senses.Target;
        const recentContact = sameContact && now - (bot.Plan?.LastVisibleAt ?? -Infinity) <= 0.6;
        const acquired = senses.Visible && (!bot.Plan?.Senses.Visible || !sameContact) && !recentContact;
        const lastVisibleAt = senses.Visible ? now : sameContact ? bot.Plan?.LastVisibleAt : undefined;
        if (steering.Controller) interventions.push({ Controller: steering.Controller, Reason: "validated_traversal", Tactical: false, Motion: false });
        if (places && interventions.some(value => value.Controller === "traffic" || value.Controller === "boost")) places.Intervene(interventions.find(value => value.Controller === "traffic" || value.Controller === "boost"));
        if (brain) for (const intervention of interventions) brain.Intervene(intervention);
        bot.Plan = { Senses: senses, Steering: steering, Action: action, Updated: now,
            WithdrawForAmmo: requested.Withdraw === true,
            Wait: holding || place?.Holding === true || (!!boost && !steering.Position) || (!!breaking && !steering.Position),
            DecisionID: brain?.ExperienceID() ?? "", MotionID: motionID, StageID: stageID, Interventions: interventions,
            Requested: { Goal: requested.Goal ? [requested.Goal.x, requested.Goal.y, requested.Goal.z] : [], Move: requested.Move, ...localRequest },
            ReadyAt: acquired || (breaking && bot.Plan?.Breakable?.Entity !== breaking.Entity) ? now + 0.2 + (bot.ID % 5) * 0.05 : bot.Plan?.ReadyAt ?? now + 0.2 };
        if (breaking) bot.Plan.Breakable = { Entity: breaking.Entity, Aim: breaking.Aim };
        if (goal) bot.Plan.Goal = goal;
        if (lastVisibleAt !== undefined) bot.Plan.LastVisibleAt = lastVisibleAt;
        if (boost) bot.Plan.Boost = boost.Token;
        if (steering.Jump) this.Activity.Event(bot.ID, "Jump:" + (boost ? "boost" : steering.Pick?.JumpReason ?? steering.Controller ?? "unknown") + ":requested");
        if (place?.Look) bot.Plan.Look = place.Look;
        if (follow && !steering.Position) bot.Plan.Look = Vector(follow.Goal.x, follow.Goal.y, ply.EyePos().z);
        if (place?.Holding && !interventions.some(value => value.Motion)) { bot.Plan.Steering.Duck = place.Duck; bot.Plan.Steering.Stuck = false; }
        if (brain && action === "retreat" && currentRole === "human" && bot.Objectives.Safe(ply, senses, now) && !interventions.some(value => value.Tactical)) {
            bot.SafeSince ??= now;
            if (now - bot.SafeSince >= 3) { brain.Escaped(true); brain.Finish("confirmed_escape", "success"); delete bot.SafeSince; }
        } else delete bot.SafeSince;
        bot.Metrics.Observe(ply, bot.Plan, goal, bot.Navigation.Status(), now);
        if (brain && motion) this.Statistics.Observe(bot.ID, ply, bot.Scope, () => util.SHA256(this.contexts.Version({ Brain: brain, Motion: motion }) + this.Boosts.Store.Version()), bot.Plan, goal, intent, bot.Navigation.Status(), now);
        if (benchmark && this.Statistics.NavigationFinished(bot.ID)) { this.benchmarks.delete(ply); this.Clear(bot); }
        bot.NextThink = now + 0.2;
    }

    Update(): void {
        const evaluating = evaluationRequested();
        const experiment = ["zp_bot_stats_scenario", "zp_bot_stats_difficulty", "zp_bot_stats_cohort", "zp_bot_stats_opponent", "zp_bot_stats_sample", "zp_bot_stats_timeout", "zp_bot_stats_stuck_speed", "zp_bot_learning", "zp_bot_contact_radius", "zp_bot_hearing_gunshot_radius", "zp_bot_hearing_footstep_radius", "zp_run_drain", "zp_run_should_drain", "zp_realistic_mode", "sv_gravity"]
            .map(name => { const value = GetConVar(name)?.GetString() ?? ""; return value.length + ":" + value; }).join("");
        if (evaluating !== this.evaluation || (this.experiment !== "" && experiment !== this.experiment)) {
            const adaptive = this.bots.filter(bot => !bot.Basic);
            for (const bot of adaptive) this.Clear(bot);
            this.contexts.Save(); this.contexts.SetEvaluation(evaluating); this.evaluation = evaluating;
            for (const bot of adaptive) this.LoadExperience(bot);
        }
        this.experiment = experiment;
        for (const bot of [...this.bots]) if (!IsValid(bot.Player)) this.Remove(bot.Player);
        if (!evaluating) this.benchmarks.clear();
        if (!cvars.Bool("zp_bot_ai_enabled", true) || (!this.CanMove() && this.benchmarks.size === 0)) {
            this.contacts.Reset();
            for (const bot of this.bots) if (bot.Plan) this.Clear(bot);
            return;
        }
        const players = (RoundManager as ZPServerRoundManager).GetPlayersToPlay(true), start = SysTime();
        let planned = 0;
        for (let checked = 0; checked < this.bots.length && planned < 2; checked++) {
            if ((SysTime() - start) * 1000 >= 2) break;
            this.cursor = this.cursor % this.bots.length;
            const bot = this.bots[this.cursor++];
            if (bot && CurTime() >= bot.NextThink) {
                if (this.CanMove() || this.benchmarks.has(bot.Player)) this.Plan(bot, players, CurTime());
                else this.Clear(bot);
                planned++;
            }
        }
    }
    Command(ply: ZPServerPlayer, command: GLuaUserCommand): void {
        const bot = this.Find(ply);
        if (!bot) return;
        command.ClearButtons(); command.ClearMovement(); command.SetImpulse(0);
        bot.Motion?.Input(0, ply.EyeAngles().p);
        const blocked = !cvars.Bool("zp_bot_ai_enabled", true) ? "ai_disabled" : (!this.CanMove() && !this.benchmarks.has(ply)) ? "round_inactive" :
            !ply.Alive() ? "dead" : ply.IsFrozen() ? "frozen" : role(ply) !== bot.Role ? "role_changed" : !bot.Plan ? "missing_plan" :
            CurTime() - bot.Plan.Updated > 0.75 ? "plan_expired" : undefined;
        if (blocked || !bot.Plan) { this.SuppressCommand(bot, blocked ?? "missing_plan"); return; }
        if (bot.Plan.Boost && this.Boosts.Token(ply) !== bot.Plan.Boost) { this.SuppressCommand(bot, "boost_session_changed"); return; }
        const negotiated = this.traffic.Control(ply, CurTime()), defensive = !bot.Plan.Senses.Visible && bot.Plan.Action !== "retreat" ? bot.Guard.Look(ply, CurTime()) : undefined;
        const interventions = [...(bot.Plan.Interventions ?? [])];
        if (negotiated && !interventions.some(value => value.Controller === "traffic")) interventions.push({ Controller: "traffic", Reason: "negotiated_passage", Tactical: true, Motion: true });
        const plan: BotPlan = { ...bot.Plan, Steering: negotiated ?? bot.Plan.Steering, Interventions: interventions, ...(defensive ? { DefensiveLook: defensive } : {}) };
        const crouchFlight = bot.Jumps.Crouch(ply, CurTime());
        if (crouchFlight || plan.Steering.Pick?.Action === "jumpduck") plan.Steering = { ...plan.Steering, Duck: crouchFlight };
        if (plan.Steering.Jump && !plan.JumpIssued && ply.OnGround() && CurTime() - plan.Updated < 0.12 && !bot.Jumps.Allow(ply, plan.Steering, CurTime())) {
            plan.Steering = { ...plan.Steering, Jump: false };
            interventions.push({ Controller: "jump_control", Reason: "launch_cooldown_or_no_progress", Tactical: false, Motion: true });
        }
        const keys = motor.apply(ply, command, plan, bot.ID, RoundManager.GetRoundState() === ROUND_PLAYING && !this.benchmarks.has(ply), execution => {
            const issued = execution.Commanded;
            bot.RecordingInput = { Time: CurTime(), Gate: "", AttackGate: execution.AttackGate ?? "unknown", Forward: issued.Forward, Side: issued.Side, Keys: issued.Keys,
                Controllers: execution.Interventions.map(value => value.Controller + ":" + value.Reason) };
            this.ObserveExecution(bot, plan, execution);
            this.Activity.Observe(bot.ID, bot.Scope, ply, plan, execution, bot.Objectives.UnderFire(CurTime()), CurTime());
        });
        bot.Plan.JumpIssued = plan.JumpIssued === true;
        bot.Jumps.Issued(plan.Steering, keys, CurTime());
        this.Boosts.Input(ply, keys);
    }
    private ObserveExecution(bot: ManagedBot, plan: BotPlan, execution: MotorExecution): void {
        const { Player: ply, Brain: brain, Motion: motion, Places: places } = bot;
        if (!brain || !motion || !places) return;
        const motionID = motion.ExperienceID() || plan.MotionID || "", issued = execution.Commanded;
        const moving = Math.abs(issued.Forward) + Math.abs(issued.Side) > 1;
        const tacticalInput = moving || Math.floor(issued.Keys / IN_ATTACK) % 2 === 1 || (plan.Action === "defend" && plan.Wait === true);
        for (const intervention of execution.Interventions) brain.Intervene(intervention, plan.DecisionID);
        if (tacticalInput && !execution.Interventions.some(value => value.Tactical)) brain.Executed(plan.DecisionID ?? "");
        const controlled = !execution.Interventions.some(value => value.Motion);
        if (controlled && (moving || plan.Wait) && plan.Goal) places.Executed(plan.Goal);
        if (!controlled) {
            const intervention = execution.Interventions.find(value => value.Motion);
            motion.Cancel("controller_substitution", false, intervention);
            // Clearing a local obstruction temporarily implements the same shelter route.
            if (intervention?.Controller !== "breakable") places.Intervene(intervention);
        }
        bot.Execution?.Command({ Decision: plan.DecisionID ?? "", Experience: motionID, Stage: plan.StageID ?? motion.Stage(), Action: plan.Action,
            Requested: plan.Requested ?? { Goal: [], Move: plan.Steering.Pick?.Action ?? "none" } }, execution, CurTime());
        const state = physics(ply);
        motion.Input(issued.Keys, ply.EyeAngles().p, { Mode: state.Mode, Position: ply.GetPos(), Velocity: ply.GetVelocity(), Run: state.Run,
            Controlled: controlled, Moving: Math.abs(issued.WorldX) + Math.abs(issued.WorldY) > 1 });
    }
    private SuppressCommand(bot: ManagedBot, reason: string): void {
        motor.resetWeapons(bot.Player);
        bot.Jumps.CancelFlight();
        bot.RecordingInput = { Time: CurTime(), Gate: reason, AttackGate: "command_gated", Forward: 0, Side: 0, Keys: 0, Controllers: [] };
        this.Activity.Gate(bot.ID);
        const plan = bot.Plan; if (!plan) return;
        const intervention = { Controller: "command_gate", Reason: reason, Tactical: true, Motion: true };
        bot.Brain?.Intervene(intervention, plan.DecisionID); bot.Motion?.Cancel("controller_substitution", false, intervention); bot.Places?.Intervene(intervention); this.Boosts.Cancel(bot.Player);
        bot.Execution?.Command({ Decision: plan.DecisionID ?? "", Experience: plan.MotionID ?? "", Stage: plan.StageID ?? "", Action: plan.Action,
            Requested: plan.Requested ?? { Goal: [], Move: "none" } }, { Interventions: [intervention],
            Commanded: { Forward: 0, Side: 0, Keys: 0, Yaw: bot.Player.EyeAngles().y, WorldX: 0, WorldY: 0 } }, CurTime());
    }

    private JumpDamage(bot: ManagedBot, damage: GLuaDamageInfo): void {
        if (fallDamage(damage) || damage.IsDamageType(DMG_DROWN) || damage.IsDamageType(DMG_DROWNRECOVER)) return;
        const target = bot.Player, plan = bot.Plan, attacker = damage.GetAttacker();
        const hunting = plan && (plan.Action === "attack" || (plan.Action !== "retreat" && plan.Goal !== undefined && plan.Goal === plan.Senses.EnemyPosition));
        if (hunting && CurTime() - plan.Updated <= 0.75 && this.CanMove() && cvars.Bool("zp_bot_ai_enabled", true) &&
            RoundManager.GetRoundState() === ROUND_PLAYING && !target.IsFrozen() && role(target) === "zombie" &&
            IsValid(attacker) && attacker.IsPlayer() && role(attacker) === "human" &&
            !target.OnGround() && target.WaterLevel() < 2 && target.GetMoveType() !== MOVETYPE_LADDER)
            bot.Motion?.ShotWhileJumping(damage.GetDamage());
    }
    Damage(target: GLuaEntity, damage: GLuaDamageInfo, took: boolean): void {
        if (took && cvars.Bool("zp_bot_ai_enabled", true) && IsValid(target) && target.IsPlayer() && (this.CanMove() || this.benchmarks.has(target))) {
            const movementVictim = this.Find(target);
            if (movementVictim) this.SyncScope(movementVictim);
            if (movementVictim && !this.statisticsDeaths.has(target)) this.EnvironmentDamage(movementVictim, damage);
        }
        if (!took || RoundManager.GetRoundState() !== ROUND_PLAYING || !IsValid(target) || !target.IsPlayer() || damage.GetDamage() <= 0) return;
        if (!this.damageEvents.Claim(damage, target.EntIndex(), "combat")) return;
        const attacker = damage.GetAttacker();
        const victim = this.Find(target);
        const source = IsValid(attacker) && attacker.IsPlayer() ? this.Find(attacker) : undefined;
        if (attacker === target || (IsValid(attacker) && attacker.IsPlayer() && attacker.Team() === target.Team())) return;
        if (victim) this.SyncScope(victim);
        if (victim && IsValid(attacker) && attacker.IsPlayer() && attacker.Team() !== target.Team() &&
            IsValid(attacker.GetActiveWeapon()) && attacker.GetActiveWeapon().GetMaxClip1() > 0) {
            const known = victim.Plan?.Senses;
            if (known?.Target === attacker && known.EnemyPosition) victim.Guard.Damage(damage.GetDamage(), target.GetMaxHealth(), known.EnemyPosition, CurTime());
        }
        if (source) this.SyncScope(source);
        if (victim && IsValid(attacker) && attacker.IsPlayer()) victim.Objectives.Damage(CurTime());
        if (victim) this.JumpDamage(victim, damage);
        if (victim && IsValid(attacker) && attacker.IsPlayer()) victim.Motion?.InvalidateCausality("combat_damage_possible_displacement");
        victim?.Brain?.DamageTaken(damage.GetDamage(), target.GetMaxHealth(), IsValid(attacker) && attacker.IsPlayer() && role(attacker) === "human", CurTime());
        victim?.Places?.Damage(damage.GetDamage(), target.GetMaxHealth());
        victim?.Metrics.Event("DamageTaken", damage.GetDamage());
        if (victim) this.Statistics.Event(victim.ID, "Taken", damage.GetDamage());
        if (IsValid(attacker) && attacker.IsPlayer() && role(attacker) && role(target))
            source?.Brain?.Reward(Math.min(1, damage.GetDamage() / Math.max(1, target.GetMaxHealth())) * 0.8, "damage_dealt");
        source?.Metrics.Event("DamageDealt", damage.GetDamage());
        if (source) this.Statistics.Event(source.ID, "Dealt", damage.GetDamage());
    }
    private EnvironmentDamage(bot: ManagedBot, damage: GLuaDamageInfo): void {
        const fall = fallDamage(damage);
        if (!fall && !damage.IsDamageType(DMG_DROWN) && !damage.IsDamageType(DMG_DROWNRECOVER)) return;
        if (damage.GetDamage() <= 0) return;
        const event = this.damageEvents.Claim(damage, bot.ID, "environment"); if (!event) return;
        bot.Motion?.Harm(damage.GetDamage(), event, fall);
        if (fall) this.Statistics.Fall(bot.ID);
    }
    Infection(target: ZPServerPlayer, attacker: ZPServerPlayer): void {
        // This hook runs after infection. Credit only an active human episode, never round setup.
        const victim = this.Find(target), source = this.Find(attacker);
        if (source) this.SyncScope(source);
        if (target !== attacker && RoundManager.GetRoundState() === ROUND_PLAYING && victim?.Role === "human") {
            victim.Brain?.Reward(-1, "infection_taken"); victim.Brain?.Finish("infection", "failure"); victim.Places?.Death();
        }
        if (target !== attacker && RoundManager.GetRoundState() === ROUND_PLAYING && source?.Role === "zombie") {
            this.Activity.Event(source.ID, "Infections");
            source.Brain?.Reward(1, "infection_dealt"); source.Metrics.Event("Infections", 1);
        }
        if (victim) { this.Clear(victim); this.SyncScope(victim); }
    }
    Death(ply: ZPServerPlayer, killer: GLuaEntity, damage?: GLuaDamageInfo): void {
        if (this.statisticsDeaths.has(ply) || (damage && !this.damageEvents.Claim(damage, ply.EntIndex(), "death"))) return;
        const victim = this.Find(ply);
        if (victim) this.SyncScope(victim);
        // Process the lethal event before closing experiences. Post-damage will claim the same receipt and skip it.
        if (damage) this.Damage(ply, damage, true);
        if (this.CanMove() && damage && victim) this.EnvironmentDamage(victim, damage);
        if (RoundManager.GetRoundState() === ROUND_PLAYING) {
            victim?.Brain?.Death();
            victim?.Places?.Death();
            victim?.Metrics.Event("Deaths", 1);
            if (killer !== ply && IsValid(killer) && killer.IsPlayer() && killer.Team() !== ply.Team()) {
                const source = this.Find(killer);
                if (source) { this.SyncScope(source); source.Brain?.Reward(0.6, "kill"); source.Metrics.Event("Kills", 1); }
            }
        }
        if (!this.statisticsDeaths.has(ply)) {
            this.statisticsDeaths.add(ply);
            victim?.Motion?.Cancel();
            const hostile = killer !== ply && IsValid(killer) && killer.IsPlayer() && killer.Team() !== ply.Team();
            if (victim) this.Statistics.Death(victim.ID, damage && fallDamage(damage) ? "fall" : hostile ? "enemy" : IsValid(killer) ? "environment" : "unknown");
            if (hostile && RoundManager.GetRoundState() === ROUND_PLAYING) {
                const source = hostile ? this.Find(killer as ZPServerPlayer) : undefined;
                if (source) this.Statistics.Event(source.ID, "Kills", 1);
            }
        }
        if (victim) this.Clear(victim, "death");
    }
    EndRound(result: ZPRoundEndReason): void {
        this.Hearing.Reset();
        this.contacts.Reset();
        for (const bot of this.bots) {
            const won = bot.Role === "human" ? result === HUMANS_WIN : result === ZOMBIES_WIN;
            if (bot.Player.Alive() && bot.Plan?.Senses.Visible) {
                bot.Brain?.Reward(won ? 0.35 : -0.15, "round_result"); bot.Brain?.Finish("round_result", won ? "success" : "failure");
            }
            bot.Places?.Finish();
        }
        this.Statistics.EndRound(result);
        for (const bot of this.bots) {
            this.Clear(bot, "round_end");
        }
        this.Save();
    }
    Save(): void {
        this.Boosts.Save();
        this.contexts.Save();
        for (const bot of this.bots) if (!bot.Basic && IsValid(bot.Player)) bot.Policy = this.contexts.Get(bot.Player, bot.ID, bot.Profile).Policy;
        this.Statistics.Save();
    }
    Diagnostics(page: number, requestID: number): ZPBotMetricsSnapshot {
        const rows: ZPBotDiagnostic[] = [];
        const bots = this.bots.filter(bot => IsValid(bot.Player));
        for (const bot of bots.slice(page * 16, page * 16 + 16)) {
            this.SyncScope(bot);
            const ply = bot.Player, plan = bot.Plan, route = bot.Navigation.Status();
            const goal = plan?.Goal;
            const diagnostic: ZPBotDiagnostic = { ID: bot.ID, Kind: bot.Basic ? "basic" : "adaptive", EntityID: ply.EntIndex(), Name: ply.Name().substring(0, 128),
                Profile: bot.Brain?.ActiveProfile() ?? bot.Profile, Scope: { ...bot.Scope }, Action: plan?.Action ?? "defend",
                Reason: plan?.Senses.Visible ? bot.Brain?.Reason() ?? "profile" : "search",
                Alive: ply.Alive(), Active: plan !== undefined && CurTime() - plan.Updated <= 0.75 && ply.Alive() && !ply.IsFrozen() &&
                    this.CanMove() && cvars.Bool("zp_bot_ai_enabled", true),
                Route: route.Route, Remaining: route.Remaining, Goal: goal ? string.format("%d, %d, %d", Math.floor(goal.x), Math.floor(goal.y), Math.floor(goal.z)) : "",
                Replans: route.Replans, Blocked: bot.Metrics.Blocked,
                Breath: Math.max(0, ply.GetBreath()), MaxBreath: Math.max(0, ply.GetMaxBreath()), Sprinting: bot.Metrics.Sprinting,
                DrainEnabled: ply.IsHuman() && RunShouldDrain(ply) && cvars.Number("zp_run_drain", 1) > 0,
                Samples: bot.Brain?.Samples() ?? 0, LastReward: bot.Metrics.LastReward, Totals: bot.Metrics.Totals() };
            const decision = plan?.Senses.Visible ? bot.Brain?.Decision() : undefined;
            if (decision) diagnostic.Decision = decision;
            const motion = bot.Motion?.Diagnostic(), navigation = bot.Navigation.Diagnostic();
            if (motion && navigation) {
                motion.Navigation = navigation;
                // Send one projected path per bot so a full diagnostics page remains bounded.
                if (navigation.Path.length > 0) motion.Path = [];
            }
            if (motion) diagnostic.Motion = motion;
            if (bot.Places) diagnostic.Place = bot.Places.Diagnostic(CurTime());
            rows.push(diagnostic);
        }
        return { Version: 1, RequestID: requestID, Page: page, Total: bots.length, Learning: cvars.Bool("zp_bot_learning", true), Rows: rows };
    }
}
