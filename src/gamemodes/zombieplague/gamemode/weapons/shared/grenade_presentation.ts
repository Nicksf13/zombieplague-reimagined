// Loaded only by the grenade base's CLIENT branch. No gameplay state lives here.

export function drawPlasma(this: void, grenade: ZPGrenade): void {
    const color = grenade.GetPlasmaColor();
    if (color) ZPModelShell.Draw(grenade, color, 1.15);
    else ZPModelShell.Forget(grenade);
}

