export {};
AddCSLuaFile();
ENT.Type = "anim";
ENT.Base = "zp_grenade_base";
ENT.PrintName = "#zombieplague.extraitemfiregrenadename";
ENT.Author = "Zombie Plague";
ENT.Category = "Zombie Plague";
ENT.GrenadeKind = "fire";
ENT.Initialize = function (): void {
    this.BaseClass.Initialize(this);
    this.SetModel("models/weapons/w_grenade.mdl");
    this.SetTrailColor(Color(255, 90, 20));
    this.SetPlasmaColor(Color(255, 32, 0));
};
ENT.Explode = function (): void { if (SERVER) ZPElementalGrenades.Detonate(this); };
