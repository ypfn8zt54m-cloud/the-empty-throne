# The 3D map

No model files and no images: everything is generated from a seed and drawn with three.js. Fonts are the only outside assets.

## From seed to screen

```
S.landSeed, S.n
  -> drawLand(seed, n)     server/land.js            worker runs makeWorld and packLand
  -> createGame(..., land) engine/game.js            uses the generated province graph
  -> /land.json            server/index.js           active public map only
  -> unpackLand(data)      shared/land.js            restores terrain samplers on both screens
  -> growLand(world)       public/table/land.js      detailed relief, channel carving, textures and trees
  -> WarTable.build        public/table/scene.js     turns that into meshes, once per game
  -> WarTable.sync(pub)    public/table/scene.js     castles, flags, sieges, seasons, burned villages, on every update
```

`public/connection.js` fetches one map per game generation and attaches the restored world to the latest state. Reconnects reuse the map. The phone uses the same coastline, ownership grid and roads as the table. The simulation has an independent private seed. Only the map seed appears in `pub.seed`.

| File in `public/table/` | Job |
|---|---|
| `land.js` | `growLand`: 3D heightmap, masks and bridge placement |
| `materials.js` | Shaders for land, sea, trees, stone, flags, wood. Shared values in `U` |
| `build.js` | Castles, towns, `hamlet` (a village) and `ruins`, bridges, ships, camps, soldiers, trees, flags |
| `scene.js` | `WarTable`: camera, light, effects, battles, `build`, `sync`, `look`, `pick`, `syncVillages`, `makeFire` |

## Coordinates

- The board runs from -100 to 100 in `x` and `z` (`HALF` in `land.js`). `y` is up and the sea is at 0.
- The shared geography grid is 201 x 201 with one world unit between samples. The 3D texture grids are `RES` x `RES` (512), row by row: index `j * RES + i`, where `i` follows `x` and `j` follows `z`.

## What the two steps must return

`makeWorld(seed, n)` returns `{ seed, n, shape, provinces, regions, locate, coast, elevation, isLake, roads, rivers, villages }`.

- Each province: `id`, `name`, `kind` (`capital`, `home` or `wild`), `biome`, `resource`, `x`, `z`, `adj` (ids of neighbours), plus `homeOf` for homes.
- `id` equals the position in the array. Id 0 is the capital. There are exactly `n` homes, with `homeOf` from 0 to `n - 1`.
- `locate(x, z)` returns `{ id, edge }`: which province a point is in, and its distance to the border. Near a border the surrounding cells vote, so that borders bend smoothly instead of following the grid.
- Each village: `x`, `z`, `province`, `kind` (`farming`, `mill`, `herding`, `fishing`, `logging` or `mining`), `size` from 1 to 3, `name`, and `track`, the points from the village to the nearest road. Its place in the list is its id, in the rules as well. Maps saved before there were villages have an empty list.
- At most 20 provinces: that is the size of `uOwner` in `materials.js`.
- Every province must be reachable, and every resource must exist. `npm test` checks both.

`growLand(world, progress)` returns `{ R, H, mapA, mapB, ids, I, height, trees, sample, pad, bridges }`.

- `H`: the heights, one per grid cell. `height(x, z)` reads them smoothly.
- `mapA`: river, forest, farmland, distance to border. `mapB`: shading, road, dryness, and 255 minus how burned the ground is. One byte each, used by the shaders.
- `ids`: province ids on a finer 2048 grid (`I`), for sharp borders.
- `trees`: a list of `{ x, y, z, conifer, s, r, c }`.
- `sample(name, x, z)`: reads `river`, `road`, `forest` or `farm`.

## How terrain determines the game

1. `shared/geography.js` builds one of six seeded shapes (long, horseshoe, twins, star, bitten, innersea). It separates the mainland, lakes and islands, then grows ranges and hills. Positive `coast(x, z)` means dry ground. Keep the shipping lane at radius 91 to 94 open.
2. `shared/realm.js` scatters sites on the connected interior and reserves room for foundations. The biggest sites can become capitals. There are 11, 13, 15 or 18 provinces for two through five players.
3. `shared/paths.js` floods inland from lake and sea shores. Rainfall increases with elevation. The resulting rivers are lines of [x, z, flow] points. Territories grow from the sites by travel cost, with penalties for slopes, high ground and river crossings.
4. The survey counts shared dry borders. Four or more grid edges make a connection. The cheapest crossing joins two paths back to the towns. Beach and island ownership is filled afterwards and creates no marching links.
5. The generator looks for nonadjacent homes two marches from the capital. It scores access to nearby provinces, assigns regions and resources, and remaps all IDs together. If no candidate passes every balance preference, it uses the best eligible candidate. A failed placement retries with another variation of the same shape.
6. Each road is { a, b, points } with [x, z] pairs ordered from province a to b. The phone follows these points in either direction for march previews. The table cuts channels downhill in order of flow, paints roads, and builds a timber bridge at each crossing. Castle gates face a local road.
7. `shared/villages.js` settles every territory with one to six villages: by streams and bays, near roads, on low ground, clear of towns and borders. At most two in five live by the sea.

Mountains are few and low on purpose: Gabriel asked for that. `ranges` and `heights` in `geography.js` place them, and `growLand` keeps every peak under 6.5, below the towers of a castle. A test checks it.

## Burning villages

`burnt` in `publicView` lists the burned villages of a territory: `at` is when, in played time, and `by` whose banners were seen.

- `syncVillages` swaps the houses for ruins 24 seconds after `at`, and `scorch` blackens the fields through the last channel of `mapB`.
- `kindle` places flames, smoke and six riders. Their age comes from `gameTime()`, so a pause or a reload shows the right moment. The fire lasts a minute, the thin smoke about a season.
- When people come back, `burnt` is gone and everything returns by itself.

Use `makeWorld(seed, n, shape)` to exercise a specific template in tests. Only the table adds fine surface noise. Changes to shared generation require a server restart and fresh browser pages. Check both `npm test` and `npm run balance` after layout changes.

## Saving and loading

- The server writes the public terrain once to `saves/<id>.land.json`. It preserves the Float32 coast and height grids, mainland and lake masks, province IDs, towns, river flows and roads. The renderer rebuilds meshes, vegetation and materials from this data.
- The private `saves/<id>.json` holds the seats, game state and SHA-256 digest of the terrain file. Save format 3 is independent of engine rules version 2. Previous save formats are hidden and rejected.
- Each write uses a temporary file and a rename. The server writes the map before the first checkpoint. If either write fails, autosave retries and the host cannot leave until it succeeds.
- Loading checks the map digest and province graph before switching games. A missing or damaged map can be recreated only if the generated bytes have the original digest. Back up both files together, especially before changing generation. Restored games start paused.

## Speed

The target is an ordinary laptop: Intel Iris Xe graphics, 1600 x 900, at about 40 frames per second or better. The picture lowers its own resolution when it falls behind (`tune` in `scene.js`), so check `table.scale` as well as `table.fps`.

- `window.table` is available in the browser console, for example `table.lookProvince(3)`, `table.overview()`, `table.fps`.
- The ground shader and the trees cost the most. Noise is read from a texture made at start-up (`noiseTexture`), because computing it in the shader was too slow.
- Repeated things use `InstancedMesh`. Shadows are redrawn only when something changes.
- Building the land blocks the page, so long loops call `tick()` to keep the loading bar moving.
