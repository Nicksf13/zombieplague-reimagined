export {};
AddCSLuaFile();
ENT.Type = "anim";
ENT.Base = "zp_grenade_base";
ENT.PrintName = "#zombieplague.extraitemfrostgrenadename";
ENT.Author = "Zombie Plague";
ENT.Category = "Zombie Plague";
ENT.GrenadeKind = "frost";
ENT.Initialize = function (): void {
    this.BaseClass.Initialize(this);
    this.SetModel("models/weapons/w_grenade.mdl");
    this.SetTrailColor(Color(80, 180, 255));
    this.SetPlasmaColor(Color(0, 80, 255));
};
ENT.Explode = function (): void { if (SERVER) ZPElementalGrenades.Detonate(this); };
