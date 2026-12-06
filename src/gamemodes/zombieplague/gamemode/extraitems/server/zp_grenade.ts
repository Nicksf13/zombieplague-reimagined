WeaponManager.AddWeaponMultiplier("npc_grenade_frag", 5);

export default new ExtraItemDefinition({
    ID: "ZPGrenade",
    Name: "ExtraItemGrenadeName",
    Price: 10,
    OnBuy: function (this: ZPExtraItem, ply: ZPServerPlayer) {
        const weapon = ply.GetWeapon("weapon_frag");
        if (IsValid(weapon)) return ply.GiveAmmo(1, weapon.GetPrimaryAmmoType(), true) > 0;
        return IsValid(ply.Give("weapon_frag"));
    },
});

