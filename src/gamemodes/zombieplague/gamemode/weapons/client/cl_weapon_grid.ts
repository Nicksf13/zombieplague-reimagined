interface WeaponTile {
    ID: string;
    Name: string;
    Tooltip?: string;
    Selected?: boolean;
}

interface WeaponGridOptions {
    Width: number;
    Height?: number;
    Palette: ZPThemePalette;
    Square: boolean;
    Enabled?: boolean;
}

type WeaponIcon = { Width: number; Height: number } & ({ Material: GLuaMaterial } | { Texture: number });
const icons = new Map<string, WeaponIcon | false>();
const gap = 10;
const minWidth = 124;

function materialIcon(this: void, path: string): WeaponIcon | undefined {
    const material = Material(path, "smooth");
    if (material.IsError()) return;
    const width = material.Width(), height = material.Height();
    if (width > 0 && height > 0) return { Material: material, Width: width, Height: height };
}

function loadIcon(this: void, id: string): WeaponIcon | undefined {
    const weapon = weapons.Get(id);
    const override = weapon?.IconOverride;
    if (typeof override === "string" && override !== "") {
        const icon = materialIcon(override);
        if (icon) return icon;
    }
    if (string.match(id, "^[%w_%-]+$")) {
        const icon = materialIcon("entities/" + id + ".png");
        if (icon) return icon;
    }
    const texture = weapon?.WepSelectIcon;
    if (typeof texture === "number" && Number.isInteger(texture) && texture > 0) {
        const [width, height] = surface.GetTextureSize(texture);
        if (width > 0 && height > 0) return { Texture: texture, Width: width, Height: height };
    }
    return materialIcon("icon16/gun.png");
}

function getIcon(this: void, id: string): WeaponIcon | false {
    const cached = icons.get(id);
    if (cached !== undefined) return cached;
    const icon = loadIcon(id) ?? false;
    icons.set(id, icon);
    return icon;
}

export function addWeaponGrid(this: void, parent: GLuaPanel, entries: readonly WeaponTile[],
    options: WeaponGridOptions, choose: (this: void, id: string) => void): number {
    if (entries.length === 0) return 0;
    const { Palette: palette, Square: square } = options;
    const width = Math.max(1, options.Width), height = options.Height ?? 104;
    const columns = Math.max(1, Math.floor((width + gap) / (minWidth + gap)));
    const tileWidth = Math.floor((width - (columns - 1) * gap) / columns);
    const captionHeight = height < 60 ? 19 : 26;
    const font = "DermaDefault", radius = square ? 0 : 4;

    entries.forEach((entry, index) => {
        const button = parent.Add("DButton");
        button.SetText(""); button.SetTooltip(entry.Tooltip ?? entry.Name);
        button.SetPos((index % columns) * (tileWidth + gap), Math.floor(index / columns) * (height + gap));
        button.SetSize(tileWidth, height);
        button.SetEnabled(options.Enabled !== false);
        const name = ZPMenuControls.FitText(entry.Name, Math.max(0, tileWidth - 12), font);
        const [nameWidth, nameHeight] = surface.GetTextSize(name);
        let icon: WeaponIcon | false | undefined;

        button.Paint = (w, h) => {
            const enabled = button.IsEnabled();
            const marked = entry.Selected || (enabled && (button.IsHovered() || vgui.GetKeyboardFocus() === button));
            draw.RoundedBox(radius, 0, 0, w, h, marked ? palette.Accent : palette.Panel);
            draw.RoundedBox(radius, 1, 1, w - 2, h - 2, palette.Panel);
            const previewHeight = h - captionHeight - 8;
            draw.RoundedBox(radius, 4, 4, w - 8, previewHeight, palette.Surface);

            // Load art only when a tile is painted and reuse it across filter updates.
            icon ??= getIcon(entry.ID);
            if (icon) {
                const scale = Math.min((w - 16) / icon.Width, (previewHeight - 4) / icon.Height, 2);
                const iconWidth = icon.Width * scale, iconHeight = icon.Height * scale;
                if ("Material" in icon) surface.SetMaterial(icon.Material);
                else surface.SetTexture(icon.Texture);
                surface.SetDrawColor(255, 255, 255, enabled ? 255 : 120);
                surface.DrawTexturedRect((w - iconWidth) / 2, 4 + (previewHeight - iconHeight) / 2, iconWidth, iconHeight);
            }
            draw.DrawText(name, font, (w - nameWidth) / 2, h - captionHeight + (captionHeight - nameHeight) / 2,
                !enabled ? palette.Muted : marked ? palette.Accent : palette.Text, TEXT_ALIGN_LEFT);
        };
        button.DoClick = () => { if (button.IsEnabled()) choose(entry.ID); };
    });
    return Math.ceil(entries.length / columns) * (height + gap) - gap;
}
