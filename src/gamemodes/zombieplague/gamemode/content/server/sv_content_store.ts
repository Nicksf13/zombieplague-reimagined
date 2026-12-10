export interface ContentStore<T> {
    Load(this: ContentStore<T>): T | undefined;
    Save(this: ContentStore<T>, data: T): boolean;
}

const maxBytes = 1024 * 1024;

export class JsonContentStore<T extends object> implements ContentStore<T> {
    private path: string;
    private backup: string;
    private staging: string;
    private source: string | undefined;
    private writable = false;

    constructor(private directory: string, name: string, private empty: (this: void) => T,
        private decode: (this: void, value: unknown) => T | undefined) {
        const base = directory + "/" + name;
        this.path = base + ".json";
        this.backup = base + ".backup.json";
        this.staging = base + ".pending.json";
    }

    private Decode(raw: string): T | undefined {
        return raw.length <= maxBytes ? this.decode(util.JSONToTable(raw)) : undefined;
    }

    Load(): T | undefined {
        this.writable = false;
        const [ok, data] = pcall(() => {
            this.source = file.Read(this.path, "DATA");
            const present = this.source !== undefined || file.Exists(this.path, "DATA");
            if (this.source !== undefined) {
                const decoded = this.Decode(this.source);
                if (decoded !== undefined) { this.writable = true; return decoded; }
            }
            const backup = file.Read(this.backup, "DATA");
            const recovered = backup !== undefined ? this.Decode(backup) : undefined;
            if (present) {
                print("[Zombie Plague] Invalid content file: " + this.path);
                return recovered;
            }
            if (backup === undefined && !file.Exists(this.backup, "DATA")) {
                this.writable = true;
                return this.empty();
            }
            this.writable = recovered !== undefined;
            return recovered;
        });
        return ok ? data : undefined;
    }

    Save(data: T): boolean {
        if (!this.writable) return false;
        const [ok, saved] = pcall(() => {
            const current = file.Read(this.path, "DATA");
            if (current !== this.source || (current === undefined && file.Exists(this.path, "DATA"))) return false;
            const json = util.TableToJSON(data, true);
            if (!json || json.length > maxBytes) return false;
            file.CreateDir(this.directory);
            if (!file.Write(this.staging, json) || file.Read(this.staging, "DATA") !== json) return false;
            // Keep a verified copy before replacing the DATA file on platforms where rename needs a free target.
            if (current !== undefined) {
                if (!file.Write(this.backup, current) || file.Read(this.backup, "DATA") !== current) return false;
                file.Delete(this.path);
            }
            if (!file.Rename(this.staging, this.path)) {
                if (current !== undefined && !file.Exists(this.path, "DATA")) file.Rename(this.backup, this.path);
                return false;
            }
            this.source = json;
            return true;
        });
        return ok && saved === true;
    }
}
