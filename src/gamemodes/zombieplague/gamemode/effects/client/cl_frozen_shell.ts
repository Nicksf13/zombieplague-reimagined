export {};
const ice = Color(0, 80, 255);
hook.Add("PostDrawTranslucentRenderables", "ZPFrozenModelShell", (depth, skybox, drawing3DSkybox) => {
    if (depth || skybox || drawing3DSkybox) return;
    const viewer = LocalPlayer();
    if (!IsValid(viewer)) return;
    const eye = EyePos();
    for (const entry of player.GetAll()) {
        const ply = entry as ZPClientPlayer;
        if (!IsValid(ply)) continue;
        if (!ply.Alive() || !ply.IsZombie() || ply.GetNWFloat("ZPFrozenUntil", 0) <= CurTime() ||
            ply.IsDormant() || ply.GetNoDraw() || (ply === viewer && !viewer.ShouldDrawLocalPlayer()) ||
            (viewer.GetObserverMode() === OBS_MODE_IN_EYE && viewer.GetObserverTarget() === ply)) {
            ZPModelShell.Forget(ply); continue;
        }
        const origin = ply.GetPos();
        if ((eye.x - origin.x) ** 2 + (eye.y - origin.y) ** 2 + (eye.z - origin.z) ** 2 >= 2560 ** 2) {
            ZPModelShell.Forget(ply); continue;
        }
        ZPModelShell.Draw(ply, ice, 1.06, ply.GetRenderAngles());
    }
});
