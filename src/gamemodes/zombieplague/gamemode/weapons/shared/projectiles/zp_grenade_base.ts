export {};
AddCSLuaFile();
_G.EXPLODE_ON_HIT_MODE = 0;
_G.ARM_ON_HIT_MODE = 1;
_G.TIME_MODE = 2;
ENT.Type = "anim";
ENT.Base = "base_anim";
ENT.PrintName = "Zombie Plague Base Grenade";
ENT.Author = "The Fire Fuchs";
ENT.Category = "Zombie Plague";
ENT.Mode = EXPLODE_ON_HIT_MODE;
ENT.Initialize = function (): void {
    this.SetModel("models/Items/grenadeAmmo.mdl");
    this.PhysicsInit(SOLID_VPHYSICS);
    this.SetMoveType(MOVETYPE_VPHYSICS);
    this.SetSolid(SOLID_VPHYSICS);
    this.SetExplosionDelay(0);
    if (SERVER && this.TrailColor) this.SetTrailColor(this.TrailColor);
    if (SERVER && this.PlasmaColor) this.SetPlasmaColor(this.PlasmaColor);
};
ENT.PhysicsCollide = function (): void {
    if (!SERVER)
        return;
    if (this.Mode === EXPLODE_ON_HIT_MODE)
        this.Explode();
    else if (this.Mode === ARM_ON_HIT_MODE) {
        this.OnHit();
        this.Arm();
    }
};
ENT.SetMode = function (mode): void { this.Mode = mode; };
ENT.SetExplosionDelay = function (delay): void { this.ExplosionDelay = delay; };
ENT.GetExplosionDelay = function (): number { return this.ExplosionDelay; };
// Defaults can be declared by descendants; setters also support changes after Spawn.
ENT.SetTrailColor = function (color): void {
    if (color) this.TrailColor = color; else delete this.TrailColor;
    if (!SERVER) return;
    if (this.Trail && IsValid(this.Trail)) this.Trail.Remove();
    delete this.Trail;
    if (color) this.Trail = util.SpriteTrail(this, 0, color, true, 12, 0, 0.6, 1 / 24, "trails/laser");
};
ENT.GetTrailColor = function (): GLuaColor | undefined { return this.TrailColor; };
ENT.SetPlasmaColor = function (color): void {
    if (color) this.PlasmaColor = color; else delete this.PlasmaColor;
    if (!SERVER) return;
    this.SetNWVector("ZPGrenadePlasma", color ? Vector(color.r, color.g, color.b) : Vector(0, 0, 0));
    this.SetNWFloat("ZPGrenadePlasmaAlpha", color?.a ?? 0);
};
ENT.GetPlasmaColor = function (): GLuaColor | undefined {
    if (SERVER) return this.PlasmaColor;
    const alpha = this.GetNWFloat("ZPGrenadePlasmaAlpha", 0);
    if (alpha <= 0) return;
    const color = this.GetNWVector("ZPGrenadePlasma");
    return Color(color.x, color.y, color.z, alpha);
};
ENT.OnHit = function (): void { };
ENT.Explode = function (): void { if (SERVER)
    this.Remove(); };
ENT.Arm = function (): void {
    if (!SERVER || this.Timer)
        return;
    this.Armed = true;
    this.Timer = "ZPGrenade" + tostring(this.EntIndex()) + ":" + tostring(CurTime());
    timer.Create(this.Timer, Math.max(0, this.GetExplosionDelay()), 1, () => { if (IsValid(this))
        this.Explode(); });
};
if (SERVER)
    ENT.Think = function (): void { if (!this.FirstThink) {
        this.PhysWake();
        this.FirstThink = true;
        delete this.Think;
    } };
ENT.OnRemove = function (): void {
    if (!SERVER) return;
    if (this.Timer) timer.Remove(this.Timer);
    if (this.Trail && IsValid(this.Trail)) this.Trail.Remove();
};
if (CLIENT) {
    const presentation = include("zombieplague/gamemode/grenade_presentation.lua") as typeof import("../grenade_presentation");
    ENT.RenderGroup = RENDERGROUP_BOTH;
    ENT.DrawTranslucent = function (): void { presentation.drawPlasma(this); };
}
