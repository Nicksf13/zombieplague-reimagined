export {};

const identities = {
    fire: { Name: "zombieplague.extraitemfiregrenadename", Color: Color(255, 100, 35) },
    frost: { Name: "zombieplague.extraitemfrostgrenadename", Color: Color(80, 180, 255) },
    flare: { Name: "zombieplague.extraitemflaregrenadename", Color: Color(255, 210, 110) },
    decoy: { Name: "zombieplague.extraitemdecoyname", Color: Color(195, 130, 255) },
};
const fallback: ZPThemePalette = {
    Accent: Color(239, 190, 76), Surface: Color(11, 17, 22, 238), Panel: Color(24, 33, 42, 245),
    Text: Color(235, 239, 244), Muted: Color(160, 171, 182),
};

function fade(this: void, color: GLuaColor, alpha: number): GLuaColor {
    return Color(color.r, color.g, color.b, color.a * alpha / 255);
}

function polygon(this: void, x: number, y: number, size: number, points: readonly (readonly [number, number])[],
    color: GLuaColor): void {
    surface.SetDrawColor(color.r, color.g, color.b, color.a);
    surface.DrawPoly(points.map(([px, py]) => ({ x: x + px * size, y: y + py * size })));
}

// Convex polygons and thick line segments stay sharp without addon icon assets.
function line(this: void, x1: number, y1: number, x2: number, y2: number, thickness: number, color: GLuaColor): void {
    const dx = x2 - x1, dy = y2 - y1, length = Math.sqrt(dx * dx + dy * dy);
    if (length === 0) return;
    const nx = -dy / length * thickness / 2, ny = dx / length * thickness / 2;
    surface.SetDrawColor(color.r, color.g, color.b, color.a);
    surface.DrawPoly([{ x: x1 + nx, y: y1 + ny }, { x: x1 - nx, y: y1 - ny },
        { x: x2 - nx, y: y2 - ny }, { x: x2 + nx, y: y2 + ny }]);
}

function icon(this: void, kind: ZPGrenadeIdentityKind, x: number, y: number, size: number,
    color: GLuaColor, background: GLuaColor): void {
    draw.NoTexture();
    if (kind === "fire") {
        polygon(x, y, size, [[0, -0.5], [0.3, -0.08], [0.4, 0.15], [0.3, 0.38], [0.08, 0.5],
            [-0.2, 0.45], [-0.37, 0.28], [-0.4, 0.03], [-0.25, -0.18]], color);
        polygon(x, y, size, [[0, -0.08], [0.17, 0.2], [0.12, 0.35], [0, 0.42],
            [-0.12, 0.32], [-0.14, 0.18]], background);
        return;
    }
    const thickness = Math.max(2, size / 16);
    if (kind === "decoy") {
        polygon(x, y, size, [[-0.5, -0.13], [-0.31, -0.13], [-0.31, 0.13], [-0.5, 0.13]], color);
        polygon(x, y, size, [[-0.31, -0.13], [-0.06, -0.32], [-0.06, 0.32], [-0.31, 0.13]], color);
        for (const offset of [-0.26, 0, 0.26])
            line(x + size * 0.12, y + size * offset * 0.55, x + size * 0.46, y + size * offset, thickness, color);
        return;
    }
    const rays = kind === "frost" ? 6 : 8;
    for (let index = 0; index < rays; index++) {
        const angle = index * Math.PI * 2 / rays - Math.PI / 2;
        const dx = Math.cos(angle), dy = Math.sin(angle);
        const start = kind === "frost" ? 0 : 0.31;
        line(x + dx * size * start, y + dy * size * start,
            x + dx * size * 0.5, y + dy * size * 0.5, thickness, color);
        if (kind !== "frost") continue;
        for (const side of [-1, 1])
            line(x + dx * size * 0.3, y + dy * size * 0.3,
                x + (dx * 0.17 - dy * side * 0.13) * size,
                y + (dy * 0.17 + dx * side * 0.13) * size, thickness, color);
    }
    if (kind === "flare")
        polygon(x, y, size, [[0, -0.22], [0.22, 0], [0, 0.22], [-0.22, 0]], color);
}

function style(this: void): { Palette: ZPThemePalette; Radius: number } {
    const theme = ZPThemes.GetTheme();
    return { Palette: theme?.Palette ?? fallback,
        Radius: theme?.Square ? 0 : ZPThemes.GetActiveID() === "hl2" ? 8 : 5 };
}

_G.ZPGrenadeIdentity = {
    DrawSelection(this: void, kind, x, y, width, height, alpha): void {
        const size = Math.min(48, width - 24, height - 36);
        if (size < 8 || alpha <= 0) return;
        const identity = identities[kind], theme = style();
        const background = fade(theme.Palette.Surface, alpha), color = fade(identity.Color, alpha);
        draw.RoundedBox(theme.Radius, x + 4, y + 4, width - 8, height - 8, background);
        icon(kind, x + width / 2, y + 10 + size / 2, size, color, background);
        const label = ZPMenuControls.FitText(language.GetPhrase(identity.Name), width - 20, "DermaDefaultBold");
        surface.SetFont("DermaDefaultBold");
        const [textWidth] = surface.GetTextSize(label);
        draw.DrawText(label, "DermaDefaultBold", x + (width - textWidth) / 2, y + height - 24,
            fade(theme.Palette.Text, alpha), TEXT_ALIGN_LEFT);
        draw.RoundedBox(0, x + 12, y + height - 8, width - 24, 2, color);
    },
    DrawHUD(this: void, kind): void {
        const identity = identities[kind], theme = style();
        const name = language.GetPhrase(identity.Name);
        surface.SetFont("ZPMenuOptionTitle");
        const [textWidth] = surface.GetTextSize(name);
        const margin = ScrW() < 800 ? 12 : 24;
        const width = Math.min(Math.max(200, textWidth + 64), 360, ScrW() - margin * 2);
        const x = ScrW() - margin - width, y = ScrH() - margin - 112;
        draw.RoundedBox(theme.Radius, x, y, width, 40, theme.Palette.Surface);
        draw.RoundedBox(0, x + 8, y + 38, width - 16, 2, identity.Color);
        icon(kind, x + 25, y + 19, 26, identity.Color, theme.Palette.Surface);
        draw.DrawText(ZPMenuControls.FitText(name, width - 60, "ZPMenuOptionTitle"),
            "ZPMenuOptionTitle", x + 48, y + 7, theme.Palette.Text, TEXT_ALIGN_LEFT);
    },
};
