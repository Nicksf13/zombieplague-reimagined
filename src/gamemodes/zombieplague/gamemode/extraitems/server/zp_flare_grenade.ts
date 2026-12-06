export default new ExtraItemDefinition({
    ID: "ZPFlareGrenade",
    Name: "ExtraItemFlareGrenadeName",
    Price: 10,
    Type: ITEM_HUMAN,
    CanBuy: function (this: ZPExtraItem, player: ZPServerPlayer) { return ZPElementalGrenades.CanBuy(player, "flare"); },
    OnBuy: function (this: ZPExtraItem, player: ZPServerPlayer) { return ZPElementalGrenades.Give(player, "flare"); },
});
