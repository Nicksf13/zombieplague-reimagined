export {};
AddCSLuaFile();
ENT.Type = "anim";
ENT.Base = "zp_grenade_base";
ENT.PrintName = "#zombieplague.extraitemdecoyname";
ENT.Author = "Zombie Plague";
ENT.Category = "Zombie Plague";
const plasma = Color(195, 130, 255);
ENT.Initialize = function (): void {
    this.BaseClass.Initialize(this);
    this.SetModel("models/weapons/w_grenade.mdl");
    this.SetTrailColor(plasma);
    this.SetPlasmaColor(plasma);
};
ENT.PhysicsCollide = function (data, physics): void {
    if (SERVER && typeof data === "object" && data !== null && "Speed" in data &&
        typeof data.Speed === "number" && Number.isFinite(data.Speed) && data.Speed >= 40 &&
        CurTime() >= (this.NextDecoyImpact ?? 0)) {
        this.NextDecoyImpact = CurTime() + 0.15;
        this.EmitSound(file.Exists("sound/weapons/hegrenade/he_bounce-1.wav", "GAME")
            ? "weapons/hegrenade/he_bounce-1.wav" : "weapons/slam/throw.wav");
    }
    // Preserve the base's one-shot arming even when an impact is too soft to make a sound.
    this.BaseClass.PhysicsCollide(this, data, physics);
};
// The base activates the selected mode through Explode.
ENT.Explode = function (): void { if (SERVER) ZPDecoy.Activate(this); };
ENT.OnRemove = function (): void {
    this.BaseClass.OnRemove(this);
    if (SERVER) ZPDecoy.Forget(this);
};
