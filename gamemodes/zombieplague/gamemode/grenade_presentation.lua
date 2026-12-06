-- Generated from src/gamemodes/zombieplague/gamemode/weapons/shared/grenade_presentation.ts. DO NOT EDIT; run npm run build.
local ____exports = {}
function ____exports.drawPlasma(grenade)
    local color = grenade:GetPlasmaColor()
    if color then
        ZPModelShell:Draw(grenade, color, 1.15)
    else
        ZPModelShell:Forget(grenade)
    end
end
return ____exports
