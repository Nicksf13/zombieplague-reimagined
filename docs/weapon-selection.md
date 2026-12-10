# Weapon selection

The weapon menu filters the enabled server catalog by display name and family.
The built-in themes present the catalog as a grid of weapon icons and names.
Tiles use a SWEP's icon override, its entity thumbnail, or its selection texture
in that order, with a generic weapon icon for missing art. The client loads and
caches images as tiles are painted. Hovering a tile shows the full name and any
selection status or description.

Search is case-insensitive, trims surrounding whitespace and combines with the
family filter. Filtering is local and does not send network requests. The search
field survives list updates so typing does not lose the caret. The open menu
captures keyboard input for search; Escape closes it.

After an acknowledged selection, both manual and spawn menus advance to the
first missing nonempty slot in primary, secondary, melee order. Already selected
slots are skipped. Search and family filters reset on slot changes. Both menus
close after the server confirms the last missing choice. Opening a manual menu
with an already complete loadout still allows changing selections. Invalid
choices, throttled requests and preference acknowledgments do not advance it.

## Families

All 154 built-in registrations explicitly declare `Family`. The supported values
are `smg`, `machinegun`, `rifle`, `sniper`, `shotgun`, `pistol`, `revolver`, `melee`, and `other`.
The menu offers only families present in the current slot's enabled catalog.
Secondary weapons have separate pistol and revolver families (29 pistols and
11 revolvers across the supported registrations). The scoped Raging Bull remains
a revolver; the .357 Desert Eagle remains a pistol. Precision weapons include the
HL2 crossbow and the primary-slot Contender. Family affects filtering, never slot
rules, damage, availability or delivery.

M9K classifications follow the author's [Small Arms](https://steamcommunity.com/sharedfiles/filedetails/?id=128093075),
[Assault Rifles](https://steamcommunity.com/sharedfiles/filedetails/?id=128089118),
and [Heavy Weapons](https://steamcommunity.com/sharedfiles/filedetails/?id=128091208)
lists where available. This places Honey Badger/PDR/USC among SMGs, M14 among
rifles, and Remington 7615P among precision weapons. ArcCW variants use their
in-game role, including the AUG Para SMG; its upstream pack is
[ArcCW Counter-Strike+](https://github.com/necoarctic/ArcCW-CS-).

Addon definitions may provide the same optional `Family` field. Unclassified or
invalid addon families fall back to `pistol` for secondary, `melee` for melee,
and `other` for primary. The shared protocol validates incoming family metadata.
Missing family metadata in older version-1 replies uses the same fallback.

## Remembering choices

Save choice is enabled by default, preserving the existing loadout behavior.
The preference belongs to the connected player, like the existing weapon choices;
it is not a disk-backed profile. A bounded version-1 `ZPWeaponMenuRemember` request
contains version (8 bits), request ID (31 bits), and preference (1 bit). The server
rate-limits it and acknowledges with a `preferences` reply and authoritative
snapshot. The control remains disabled while a request is pending. An omitted
`Remember` field in an older snapshot defaults to true.

Disabling this preference leaves current inventory, per-life delivery flags and
current selections intact. `RoundManager.Prepare` clears all three selected weapon
definitions before the next round's spawn. Human loadout then supplies the existing
fallback crowbar, and the normal spawn prompt asks for available missing choices.
Class conversions and respawns within the same round preserve its choices.
Re-enabling the preference retains those choices at subsequent round boundaries.

Lua runtime tests cover filtering in all three themes, retained search controls,
manual and automatic progression, preference validation and round clearing.
Real VGUI focus, scrolling and engine weapon delivery still require GMod testing.

## Administering the catalog

A Garry's Mod superadmin can open **Administration → Content → Weapons**. The
registered list edits the loadout weapons, and the available list adds installed,
spawnable SWEPs that the gamemode has yet to register. The available list respects
SWEP spawn restrictions and existing Lua-defined availability. Both tabs show
the weapon grid. Each tile's tooltip gives the display name and class name so
similarly named weapons can be distinguished.
Both lists filter half a second after the last text change and start each new
search on the first page. You can keep typing while the list updates. Enter and
the **Search** button submit the current text as soon as the list is ready.
The player selector has its own catalog limit.

The same form sets the display name, loadout slot, family, damage multiplier
between 0 and 100, and menu order between -10000 and 10000. Lower orders appear
first. Renaming a weapon replaces its scripted display name or translation key.
The class name identifies the underlying SWEP, and scripted projectile bindings
and callbacks carry forward into the live registration.

Successful saves update the live catalog and damage rules. A slot change clears
the affected saved choices from their former slot. Current inventories and
per-life delivery flags follow the usual loadout rules. Refetch the weapon
selection list to see saved changes in an already open player menu.

Use **Remove weapon** in a registered weapon's form to take it out of the player
selector. Confirming clears saved choices for that weapon and applies the removal
across restarts. Players holding it keep it until the usual inventory reset.
A removed weapon can be added again from **Weapons to add** when available, with
its previous settings prefilled.

The server loads Lua registrations before applying JSON from
`garrysmod/data/zombieplague/content/weapons.json`. For edited registrations the
file records the changed fields, so other fields take their current Lua values
on each load. Added SWEPs are recorded by class name and become available when
the corresponding addon is present. The file records removals alongside the
saved fields for each weapon. The server keeps a backup of the last valid file
during replacement and rejects stale saves or removals from another admin session.

The weapon catalog depends on the `ContentStore<T>` interface. A future storage
backend can implement the same load and save operations for the versioned weapon
document. Additional content editors can use the same storage interface with
their own validators and data files.
