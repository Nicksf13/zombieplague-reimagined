export {};

function background(this: void, panel: GLuaPanel, palette: ZPThemePalette, square: boolean,
    width: number, height: number, active: boolean): void {
    const radius = square ? 0 : 4;
    const border = panel.IsEnabled() && (active || panel.IsHovered()) ? palette.Accent : palette.Muted;
    draw.RoundedBox(radius, 0, 0, width, height, border);
    draw.RoundedBox(radius, 1, 1, width - 2, height - 2, palette.Panel);
}

// Keep native editing, selection and menu lifetime. Only presentation is replaced.
_G.ZPMenuControls = {
    CloseButton(this: void, button, palette, square): void {
        button.SetText("");
        button.Paint = (width, height) => {
            const highlighted = button.IsEnabled() && button.IsHovered();
            draw.RoundedBox(square ? 0 : 4, 0, 0, width, height, highlighted ? palette.Accent : palette.Panel);
            surface.SetFont("Trebuchet18");
            const [textWidth, textHeight] = surface.GetTextSize("X");
            draw.DrawText("X", "Trebuchet18", (width - textWidth) / 2, (height - textHeight) / 2,
                !button.IsEnabled() ? palette.Muted : highlighted ? Color(12, 18, 22) : palette.Text, TEXT_ALIGN_LEFT);
        };
    },
    FitText(this: void, text, width, font = "DermaDefault"): string {
        surface.SetFont(font);
        if (surface.GetTextSize(text)[0] <= width) return text;
        let end = text.length;
        while (end > 0) {
            end--;
            while (end > 0 && text.charCodeAt(end) >= 128 && text.charCodeAt(end) < 192) end--;
            const candidate = text.substring(0, end) + "…";
            if (surface.GetTextSize(candidate)[0] <= width) return candidate;
        }
        return "…";
    },
    Menu(this: void, menu, palette, radius): void {
        menu.Paint = (width, height) => {
            draw.RoundedBox(radius, 0, 0, width, height, palette.Muted);
            draw.RoundedBox(radius, 1, 1, width - 2, height - 2, palette.Surface);
        };
    },
    MenuOption(this: void, option, palette, selected): void {
        option.SetFont("DermaDefault"); option.SetTextInset(12, 0);
        option.Paint = (width, height) => {
            const hovered = option.IsEnabled() && option.IsHovered();
            draw.RoundedBox(0, 1, 0, width - 2, height, hovered ? palette.Accent : palette.Surface);
            if (!hovered && selected?.()) draw.RoundedBox(0, 1, 0, 3, height, palette.Accent);
            option.SetTextColor(!option.IsEnabled() ? palette.Muted : hovered ? Color(12, 18, 22) : palette.Text);
            return false;
        };
    },
    ScrollPanel(this: void, panel, palette, square): void {
        const bar = panel.GetVBar(); bar.SetWide(12);
        bar.Paint = (width, height) => { draw.RoundedBox(square ? 0 : 3, 0, 0, width, height, palette.Surface); };
        bar.btnGrip.Paint = (width, height) => { draw.RoundedBox(square ? 0 : 3, 1, 0, width - 2, height,
            !bar.IsEnabled() ? palette.Panel : bar.btnGrip.IsHovered() ? palette.Accent : palette.Muted); };
        for (const [button, glyph] of [[bar.btnUp, "▲"], [bar.btnDown, "▼"]] as const) button.Paint = (width, height) => {
            draw.RoundedBox(square ? 0 : 3, 0, 0, width, height, palette.Panel);
            draw.DrawText(glyph, "DermaDefault", Math.max(0, (width - 10) / 2), Math.max(0, (height - 14) / 2),
                !bar.IsEnabled() ? palette.Muted : button.IsHovered() ? palette.Accent : palette.Text, TEXT_ALIGN_LEFT);
        };
    },
    TextEntry(this: void, entry, palette, square): void {
        entry.SetFont("DermaDefault");
        entry.SetTextInset(8, 0);
        entry.Paint = (width, height) => {
            background(entry, palette, square, width, height, entry.HasFocus());
            const color = entry.IsEnabled() ? palette.Text : palette.Muted;
            entry.DrawTextEntryText(color, palette.Accent, color);
            const placeholder = entry.GetPlaceholderText();
            if (entry.GetValue() === "" && !entry.HasFocus() && placeholder) {
                surface.SetFont("DermaDefault");
                const [, textHeight] = surface.GetTextSize(placeholder);
                draw.DrawText(placeholder, "DermaDefault", 8, (height - textHeight) / 2, palette.Muted, TEXT_ALIGN_LEFT);
            }
        };
    },
    ComboBox(this: void, combo, palette, square): void {
        combo.SetFont("DermaDefault");
        combo.SetTextInset(8, 0);
        combo.Paint = (width, height) => {
            background(combo, palette, square, width, height, combo.IsMenuOpen());
            combo.SetTextColor(combo.IsEnabled() ? palette.Text : palette.Muted);
            return false; // Let DLabel draw the native caption once.
        };
        combo.DropButton.Paint = (width, height) => {
            draw.DrawText("▼", "DermaDefault", Math.max(0, (width - 10) / 2), Math.max(0, (height - 14) / 2),
                !combo.IsEnabled() ? palette.Muted : combo.IsMenuOpen() ? palette.Accent : palette.Text, TEXT_ALIGN_LEFT);
        };
        combo.OnMenuOpened = menu => {
            ZPMenuControls.Menu(menu, palette, square ? 0 : 4);
            for (const option of menu.GetCanvas().GetChildren())
                ZPMenuControls.MenuOption(option, palette, () => option.GetText() === combo.GetText());
        };
    },
    CheckBoxLabel(this: void, checkbox, palette, square): void {
        const button = checkbox.Button;
        checkbox.Label.SetFont("DermaDefault");
        checkbox.Paint = () => { checkbox.SetTextColor(checkbox.IsEnabled() ? palette.Text : palette.Muted); };
        button.Paint = (width, height) => {
            background(button, palette, square, width, height, button.HasFocus() || checkbox.Label.IsHovered() || checkbox.GetChecked());
            if (!checkbox.GetChecked()) return;
            const color = checkbox.IsEnabled() ? palette.Accent : palette.Muted;
            surface.SetDrawColor(color.r, color.g, color.b, color.a);
            const left = Math.floor(width * 0.27), middle = Math.floor(width * 0.43), right = Math.floor(width * 0.74);
            const top = Math.floor(height * 0.29), bend = Math.floor(height * 0.65), start = Math.floor(height * 0.49);
            for (const offset of [0, 1]) {
                surface.DrawLine(left, start + offset, middle, bend + offset);
                surface.DrawLine(middle, bend + offset, right, top + offset);
            }
        };
    },
};
