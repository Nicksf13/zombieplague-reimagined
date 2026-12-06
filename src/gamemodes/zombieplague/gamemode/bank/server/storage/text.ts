const directory = "zombieplague/bank";
const legacyDirectory = "zombie_plague";

export class TextBankStorage implements ZPBankStorage {
    Init(): void {
        file.CreateDir(directory);
    }
    GetPlayerAmmopacks(ply: ZPServerPlayer): number {
        const filename = ply.SteamID64() + ".txt";
        // Legacy balances remain available until the first save in the new directory.
        const stored = file.Read(directory + "/" + filename, "DATA") ?? file.Read(legacyDirectory + "/" + filename, "DATA");
        // Corrupt files must not propagate nil into Player state and net.WriteInt.
        return tonumber(stored ?? "0") ?? 0;
    }
    Save: ZPBankStorage["Save"] = (id, amount): void => {
        file.Write(directory + "/" + id + ".txt", tostring(amount));
    };
}
Bank.BankStorageSource = new TextBankStorage();
