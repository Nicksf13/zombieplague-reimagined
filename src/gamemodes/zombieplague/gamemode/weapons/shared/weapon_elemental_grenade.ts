export {};
// Included with each variant's SWEP table active.
AddCSLuaFile();
const decoy = SWEP.GrenadeKind === "decoy";
SWEP.Base = "weapon_base";
SWEP.Author = "Zombie Plague";
SWEP.Instructions = "#zombieplague.elementalgrenadeinstructions";
SWEP.Spawnable = false;
SWEP.AdminOnly = true;
SWEP.ViewModel = "models/weapons/c_grenade.mdl";
SWEP.WorldModel = "models/weapons/w_grenade.mdl";
SWEP.UseHands = true;
SWEP.DrawAmmo = true;
SWEP.DrawCrosshair = true;
SWEP.AutoSwitchTo = false;
SWEP.AutoSwitchFrom = false;
SWEP.Slot = 5;
SWEP.Primary.ClipSize = 1;
SWEP.Primary.DefaultClip = 1;
SWEP.Primary.Automatic = false;
SWEP.Primary.Ammo = "none";
SWEP.Secondary.ClipSize = -1;
SWEP.Secondary.DefaultClip = -1;
SWEP.Secondary.Automatic = false;
SWEP.Secondary.Ammo = "none";
SWEP.Initialize = function (): void {
    this.SetHoldType("grenade");
    this.ProjectileMode = EXPLODE_ON_HIT_MODE;
    this.ProjectileDelay = 5;
};
SWEP.PrimaryAttack = function (): void {
    if (!this.CanPrimaryAttack()) return;
    const owner = this.GetOwner();
    if (!IsValid(owner) || !owner.Alive() || !owner.IsHuman() || owner.IsFrozen()) return;
    if (SERVER && (!IsFirstTimePredicted() || !(decoy ? ZPDecoy.Throw(this) : ZPElementalGrenades.Throw(this)))) return;
    this.SetNextPrimaryFire(CurTime() + 1);
    this.SendWeaponAnim(ACT_VM_THROW);
    owner.SetAnimation(PLAYER_ATTACK1);
    if (!SERVER) return;
    this.EmitSound(decoy && file.Exists("sound/weapons/pinpull.wav", "GAME") ? "weapons/pinpull.wav" : "weapons/slam/throw.wav");
    this.TakePrimaryAmmo(1);
    if (this.Clip1() === 0)
        timer.Simple(0.6, () => { if (IsValid(this) && this.Clip1() === 0) this.Remove(); });
};
SWEP.SecondaryAttack = function (): void {
    if (this.Clip1() <= 0) return;
    const owner = this.GetOwner();
    if (!IsValid(owner) || !owner.Alive() || !owner.IsHuman() || owner.IsFrozen()) return;
    this.SetNextSecondaryFire(CurTime() + 0.3);
    if (!SERVER) return;
    this.ProjectileMode = ((this.ProjectileMode + 1) % 3) as ZPGrenadeMode;
    const phrase = this.ProjectileMode === EXPLODE_ON_HIT_MODE ? "zpgrenadeexplodeonhit" :
        this.ProjectileMode === ARM_ON_HIT_MODE ? "zpgrenadearmonhit" : "zpgrenadetimemode";
    SendPopupMessage(owner, { Phrase: "zombieplague." + phrase, Arguments: [this.ProjectileDelay] });
    SendSound(owner, "buttons/button14.wav");
};
SWEP.Reload = function (): void {};
SWEP.OnDrop = function (): void { if (SERVER) this.Remove(); };
if (CLIENT) {
    SWEP.DrawWeaponSelection = function (x, y, width, height, alpha): void {
        if (this.GrenadeKind) ZPGrenadeIdentity.DrawSelection(this.GrenadeKind, x, y, width, height, alpha);
    };
    SWEP.DrawHUD = function (): void {
        if (this.GrenadeKind && this.Clip1() > 0) ZPGrenadeIdentity.DrawHUD(this.GrenadeKind);
    };
}
