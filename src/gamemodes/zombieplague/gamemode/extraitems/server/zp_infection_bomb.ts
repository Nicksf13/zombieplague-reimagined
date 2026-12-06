const { giveGrenade } = include("zombieplague/gamemode/sv_grenade_inventory.lua") as typeof import("../../weapons/server/grenades/sv_grenade_inventory");

export default new ExtraItemDefinition({
    ID: "ZPInfectionBomb",
    Name: "ExtraItemInfectionBombName",
    Price: 10,
    Type: ITEM_ZOMBIE,
    OnBuy: function (this: ZPExtraItem, ply: ZPServerPlayer) {
        if (!giveGrenade(ply, INFECTION_BOMB, true)) return false;
        ply.SelectWeapon(INFECTION_BOMB);
        return true;
    },
    CanBuy: function (this: ZPExtraItem, ply: ZPServerPlayer) {
        const round = RoundManager as ZPServerRoundManager;
        return ply.Alive() && round.IsPlayingRound() && !round.IsSpecialRound();
    },
});

