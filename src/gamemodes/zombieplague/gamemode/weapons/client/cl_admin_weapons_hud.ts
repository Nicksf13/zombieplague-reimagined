import type { WeaponAdminActions, WeaponAdminState, WeaponDraft } from "./cl_admin_weapons";
import type { WeaponCatalogPage, WeaponEntry } from "../shared/sh_admin_weapons";

const { families, slots } = include("sh_admin_weapons.lua") as typeof import("../shared/sh_admin_weapons");
const { addWeaponGrid } = include("cl_weapon_grid.lua") as typeof import("./cl_weapon_grid");

const slotLabels = { 1: "zombieplague.weaponmenuprimary", 2: "zombieplague.weaponmenusecondary", 3: "zombieplague.weaponmenumelee" };
const familyLabel = (family: ZPWeaponFamily): string => "zombieplague.weaponmenufamily" + family;
const phrase = (key: string): string => language.GetPhrase(key);
const name = (entry: WeaponEntry): string => entry.NamePhrase ? phrase(entry.NamePhrase) :
    entry.PrettyName.startsWith("#") ? phrase(entry.PrettyName.substring(1)) : entry.PrettyName;

export class AdminWeaponsHUD {
    private root: GLuaPanel | undefined;
    private status: GLuaPanel | undefined;
    private rows: GLuaPanel | undefined;
    private formID: string | undefined;
    private catalog: WeaponCatalogPage | undefined;
    private state: WeaponAdminState | undefined;
    private controls: GLuaPanel[] = [];
    private prev: GLuaPanel | undefined;
    private next: GLuaPanel | undefined;
    private page: GLuaPanel | undefined;

    constructor(private content: ZPMenuScrollPanel, private width: number, private palette: ZPThemePalette,
        private square: boolean, private actions: WeaponAdminActions, private confirmRemoval: ZPAction) {
        ZPMenuControls.ScrollPanel(content, palette, square);
    }

    private Label(parent: GLuaPanel, text: string, y: number, height: number): GLuaPanel {
        const label = vgui.Create("DLabel", parent);
        label.SetPos(0, y); label.SetSize(this.width, height);
        label.SetFont("DermaDefault"); label.SetColor(this.palette.Text); label.SetWrap(true); label.SetText(text);
        return label;
    }

    private Button(parent: GLuaPanel, text: string, x: number, y: number, width: number, action: ZPAction,
        active?: (this: void) => boolean): GLuaPanel {
        const button = parent.Add("DButton");
        button.SetPos(x, y); button.SetSize(width, 36); button.SetText(""); button.SetTooltip(text);
        button.Paint = (w, h) => {
            const marked = active?.() === true;
            draw.RoundedBox(this.square ? 0 : 4, 0, 0, w, h, this.palette.Panel);
            if (marked) draw.RoundedBox(0, 0, h - 2, w, 2, this.palette.Accent);
            const color = !button.IsEnabled() ? this.palette.Muted : marked || button.IsHovered() ? this.palette.Accent : this.palette.Text;
            draw.DrawText(ZPMenuControls.FitText(text, w - 20), "DermaDefault", 10, 11, color, TEXT_ALIGN_LEFT);
        };
        button.DoClick = () => { if (button.IsEnabled()) action(); };
        return button;
    }

    private Input(parent: GLuaPanel, value: string, x: number, y: number, width: number): ZPTextEntry {
        const input = vgui.Create("DTextEntry", parent);
        ZPMenuControls.TextEntry(input, this.palette, this.square);
        input.SetPos(x, y); input.SetSize(width, 34); input.SetText(value);
        return input;
    }

    private Combo<T>(parent: GLuaPanel, value: T, options: readonly T[], label: (this: void, item: T) => string,
        y: number, change: (this: void, item: T) => void): void {
        const combo = vgui.Create<T>("DComboBox", parent);
        ZPMenuControls.ComboBox(combo, this.palette, this.square);
        combo.SetPos(0, y); combo.SetSize(this.width, 34); combo.SetSortItems(false);
        for (const option of options) combo.AddChoice(phrase(label(option)), option);
        combo.SetValue(phrase(label(value)));
        combo.OnSelect = (_index, _text, selected) => change(selected);
        this.controls.push(combo);
    }

    private SelectPage(direction: number, search: string): void {
        const query = this.state?.Query;
        if (query) this.actions.List(query.Available, search, search.trim() === query.Search ? query.Page + direction : 1);
    }

    private CreateList(root: GLuaPanel, state: WeaponAdminState): void {
        const half = (this.width - 8) / 2;
        const input = this.Input(root, state.SearchText, 0, 48, this.width - 142);
        input.SetPlaceholderText(phrase("zombieplague.weaponmenusearch"));
        input.OnChange = () => this.actions.QueueSearch(input.GetValue());
        const tab = (available: boolean, key: string): GLuaPanel => this.Button(root, phrase(key), available ? half + 8 : 0,
            0, half, () => this.actions.List(available, input.GetValue(), 1), () => this.state?.Query.Available === available);
        this.controls.push(tab(false, "zombieplague.adminweaponsregistered"), tab(true, "zombieplague.adminweaponsavailable"));
        const search = (): void => this.actions.List(this.state?.Query.Available ?? false, input.GetValue(), 1);
        input.OnEnter = () => search();
        this.controls.push(this.Button(root, phrase("zombieplague.botmetricssearch"), this.width - 134, 47, 134, search));
        this.prev = this.Button(root, phrase("zombieplague.botmetricsprevious"), 0, 92, half * 0.7, () => this.SelectPage(-1, input.GetValue()));
        this.next = this.Button(root, phrase("zombieplague.botmetricsnext"), this.width - half * 0.7, 92, half * 0.7, () => this.SelectPage(1, input.GetValue()));
        this.page = this.Label(root, "", 92, 36);
        this.page.SetPos(half * 0.7 + 12, 92); this.page.SetSize(this.width - half * 1.4 - 24, 36);
        this.status = this.Label(root, "", 131, 45);
    }

    private CreateForm(root: GLuaPanel, draft: WeaponDraft, adding: boolean): void {
        const title = this.Label(root, phrase(adding ? "zombieplague.adminweaponadd" : "zombieplague.adminweaponedit"), 0, 30);
        title.SetFont("Trebuchet18");
        this.Label(root, draft.WeaponID, 32, 26).SetTooltip(draft.WeaponID);
        this.Label(root, phrase("zombieplague.adminweaponname"), 65, 22);
        const input = this.Input(root, draft.PrettyName, 0, 88, this.width);
        input.OnChange = () => this.actions.Change({ PrettyName: input.GetValue() });
        this.Label(root, phrase("zombieplague.adminweaponslot"), 131, 24);
        this.Combo(root, draft.WeaponType, slots, kind => slotLabels[kind], 155, WeaponType => this.actions.Change({ WeaponType }));
        this.Label(root, phrase("zombieplague.adminweaponfamily"), 198, 24);
        this.Combo(root, draft.Family, families, familyLabel, 222, Family => this.actions.Change({ Family }));
        const half = (this.width - 12) / 2;
        this.Label(root, phrase("zombieplague.adminweapondamage"), 265, 36).SetSize(half, 36);
        const order = this.Label(root, phrase("zombieplague.adminweaponorder"), 265, 36);
        order.SetPos(half + 12, 265); order.SetSize(half, 36);
        const damageInput = this.Input(root, draft.DamageMultiplier, 0, 304, half);
        damageInput.OnChange = () => this.actions.Change({ DamageMultiplier: damageInput.GetValue() });
        const orderInput = this.Input(root, draft.Order, half + 12, 304, half);
        orderInput.OnChange = () => this.actions.Change({ Order: orderInput.GetValue() });
        this.controls.push(input, damageInput, orderInput);
        this.controls.push(this.Button(root, phrase("zombieplague.adminsave"), 0, 354, adding ? this.width : half, () => this.actions.Save()));
        if (!adding) this.controls.push(this.Button(root, phrase("zombieplague.adminweaponremove"), half + 12, 354, half, this.confirmRemoval));
        this.status = this.Label(root, "", 395, 54);
        root.SetSize(this.width, 451);
    }

    Update(state: WeaponAdminState): void {
        this.state = state;
        const id = state.Form?.WeaponID;
        if (!this.root || this.formID !== id) {
            this.root?.Remove();
            this.root = this.content.Add("DPanel");
            this.root.SetPos(0, 0); this.root.Paint = () => {};
            this.formID = id; this.rows = undefined; this.catalog = undefined; this.controls = [];
            this.prev = undefined; this.next = undefined; this.page = undefined;
            this.content.GetVBar().SetScroll(0);
            if (state.Form) this.CreateForm(this.root, state.Form, state.Query.Available);
            else this.CreateList(this.root, state);
        }
        if (!state.Form && (!this.rows || this.catalog !== state.Catalog)) {
            this.rows?.Remove();
            const rows = this.root.Add("DPanel");
            this.rows = rows;
            rows.SetPos(0, 180); rows.Paint = () => {};
            const entries = state.Catalog?.Entries ?? [];
            const height = addWeaponGrid(rows, entries.map(entry => {
                const title = name(entry);
                return { ID: entry.WeaponID, Name: title, Tooltip: title + "  ·  " + entry.WeaponID };
            }), { Width: this.width, Palette: this.palette, Square: this.square, Enabled: !state.Pending },
            id => this.actions.Edit(id));
            rows.SetSize(this.width, height);
            this.root.SetSize(this.width, 180 + height);
            this.catalog = state.Catalog;
            this.content.GetVBar().SetScroll(0);
        }
        for (const control of this.controls) control.SetEnabled(!state.Pending);
        this.prev?.SetEnabled(!state.Pending && state.Catalog !== undefined && state.Query.Page > 1);
        this.next?.SetEnabled(!state.Pending && state.Catalog?.HasNext === true);
        this.page?.SetText(state.Catalog ? string.format(phrase("zombieplague.adminweaponpage"), state.Query.Page) : "");
        this.status?.SetText(state.Feedback !== "" ? phrase(state.Feedback) : state.Pending ? phrase("zombieplague.weaponmenuwaiting") :
            state.Catalog?.Entries.length === 0 ? phrase("zombieplague.weaponmenuempty") : "");
    }
}
