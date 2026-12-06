export default new ExtraItemDefinition({
    ID: "ZPFireGrenade",
    Name: "ExtraItemFireGrenadeName",
    Price: 10,
    Type: ITEM_HUMAN,
    CanBuy: function (this: ZPExtraItem, player: ZPServerPlayer) { return ZPElementalGrenades.CanBuy(player, "fire"); },
    OnBuy: function (this: ZPExtraItem, player: ZPServerPlayer) { return ZPElementalGrenades.Give(player, "fire"); },
});
