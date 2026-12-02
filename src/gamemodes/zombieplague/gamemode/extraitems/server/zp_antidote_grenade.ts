const { giveGrenade } = include("zombieplague/gamemode/sv_grenade_inventory.lua") as typeof import("../../weapons/server/grenades/sv_grenade_inventory");

export default new ExtraItemDefinition({
    ID: "ZPAntidoteGrenade",
    Name: "ExtraItemAntidoteGrenade",
    Price: 10,
    BuySounds: ["items/medshot4.wav"],
    OnBuy: function (this: ZPExtraItem, ply: ZPServerPlayer) {
        if (!giveGrenade(ply, ANTIDOTE_GRENADE, true)) return false;
        ply.SelectWeapon(ANTIDOTE_GRENADE);
        return true;
    },
    CanBuy: function (this: ZPExtraItem, ply: ZPServerPlayer) {
        const round = RoundManager as ZPServerRoundManager;
        return ply.Alive() && round.IsPlayingRound() && !round.IsSpecialRound() && !round.LastZombie();
    },
});

