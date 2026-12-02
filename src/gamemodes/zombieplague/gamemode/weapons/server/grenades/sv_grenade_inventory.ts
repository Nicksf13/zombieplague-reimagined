export function giveGrenade(this: void, player: ZPServerPlayer, className: string, allowZombie = false): GLuaWeapon | undefined {
    const carried = player.GetWeapon(className);
    if (IsValid(carried)) {
        carried.SetClip1(Math.max(0, carried.Clip1()) + 1);
        return carried;
    }
    if (allowZombie && !player.ZombieCanUseWeapon(className)) player.AddZombieAllowedWeapon(className);
    const given = player.Give(className);
    return IsValid(given) ? given : undefined;
}
