export default new ExtraItemDefinition({
    ID: "ZPFrostGrenade",
    Name: "ExtraItemFrostGrenadeName",
    Price: 10,
    Type: ITEM_HUMAN,
    CanBuy: function (this: ZPExtraItem, player: ZPServerPlayer) { return ZPElementalGrenades.CanBuy(player, "frost"); },
    OnBuy: function (this: ZPExtraItem, player: ZPServerPlayer) { return ZPElementalGrenades.Give(player, "frost"); },
});
