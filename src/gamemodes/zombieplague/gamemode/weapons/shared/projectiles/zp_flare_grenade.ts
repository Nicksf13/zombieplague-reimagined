export {};
AddCSLuaFile();
ENT.Type = "anim";
ENT.Base = "zp_grenade_base";
ENT.PrintName = "#zombieplague.extraitemflaregrenadename";
ENT.Author = "Zombie Plague";
ENT.Category = "Zombie Plague";
ENT.GrenadeKind = "flare";
const lightColor = Color(255, 210, 110);
ENT.Initialize = function (): void {
    this.BaseClass.Initialize(this);
    this.SetModel("models/weapons/w_grenade.mdl");
    this.SetTrailColor(lightColor);
    this.SetPlasmaColor(lightColor);
};
ENT.Explode = function (): void { if (SERVER) ZPElementalGrenades.Detonate(this); };
if (CLIENT) {
    ENT.Think = function (): void {
        const now = CurTime(), until = this.GetNWFloat("ZPLightUntil", 0);
        if (until <= now || this.IsDormant()) return;
        const light = DynamicLight(this.EntIndex());
        if (!light) return;
        const position = this.GetPos();
        light.pos = Vector(position.x, position.y, position.z + 8);
        light.r = lightColor.r; light.g = lightColor.g; light.b = lightColor.b;
        light.brightness = 3; light.Size = 400; light.Decay = 0;
        // Stop refreshing as soon as the entity expires, leaves the PVS or is removed.
        light.DieTime = Math.min(until, now + 0.2);
    };
}
