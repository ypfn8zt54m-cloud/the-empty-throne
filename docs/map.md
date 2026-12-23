# The 3D map

No model files and no images: everything is generated from a seed and drawn with three.js. Fonts are the only outside assets.

## From seed to screen

```
S.seed, S.n
  -> makeWorld(seed, n)    shared/world.js           towns, regions, names, neighbours   (server and browser)
  -> growLand(world)       public/table/land.js      heights, rivers, roads, forests     (browser only)
  -> WarTable.build(pub)   public/table/scene.js     turns that into meshes, once per game
  -> WarTable.sync(pub)    public/table/scene.js     castles, flags, sieges, seasons, on every update
```

The server never sends terrain. It sends the seed, and the browser grows the same land from it.

| File in `public/table/` | Job |
|---|---|
| `land.js` | `growLand`: all terrain data. No three.js in it |
| `materials.js` | Shaders for land, sea, trees, stone, flags, wood. Shared values in `U` |
| `build.js` | Castles, villages, ships, camps, soldiers, trees, flags |
| `scene.js` | `WarTable`: camera, light, effects, battles, `build`, `sync`, `look`, `pick` |

## Coordinates

- The board runs from -100 to 100 in `x` and `z` (`HALF` in `land.js`). `y` is up and the sea is at 0.
- Grids are `RES` x `RES` (512), row by row: index `j * RES + i`, where `i` follows `x` and `j` follows `z`.

## What the two steps must return

`makeWorld(seed, n)` returns `{ seed, n, provinces, regions, locate }`.

- Each province: `id`, `name`, `kind` (`capital`, `home` or `wild`), `biome`, `resource`, `x`, `z`, `adj` (ids of neighbours), plus `homeOf` for homes and `inner` for some wild land.
- `id` equals the position in the array. Id 0 is the capital. There are exactly `n` homes, with `homeOf` from 0 to `n - 1`.
- `locate(x, z)` returns `{ id, edge }`: which province a point is in, and its distance to the border.
- At most 20 provinces: that is the size of `uOwner` in `materials.js`.
- Every province must be reachable, and every resource must exist. `npm test` checks both.

`growLand(world, progress)` returns `{ R, H, mapA, mapB, ids, I, height, trees, sample, pad, bridges }`.

- `H`: the heights, one per grid cell. `height(x, z)` reads them smoothly.
- `mapA`: river, forest, farmland, distance to border. `mapB`: shading, road, dryness. One byte each, used by the shaders.
- `ids`: province ids on a finer 1024 grid (`I`), for sharp borders.
- `trees`: a list of `{ x, y, z, conifer, s, r, c }`.
- `sample(name, x, z)`: reads `river`, `road`, `forest` or `farm`.

## Making the map from real data

The easiest route is to **replace only the heights** and keep the rest.

1. In `growLand`, the first big loop sets `H[k]` for every cell. Read your height data there in place of the noise. Resample it to 512 x 512 and scale it: today, land by the shore is around 0.2 to 2, towns sit at 2.1 to 3.6, and trees stop at 9.5.
2. Keep the flattening around towns (the lines using `near`, `flat` and `ph`), and keep towns above the sea. Castles, battles and roads need it.
3. Rivers, roads, shading and trees are worked out from `H` afterwards, so they follow by themselves.

**Moving towns or borders too** means changing `makeWorld` and `locate`. The rules use the same function for neighbours and marching distances, so this changes gameplay. Run the tests and `npm run balance`.

Things to know first:

- `makeWorld` is synchronous and runs in both Node and the browser. Data for it has to work in both, for example a JavaScript module in `shared/`. Data needed only by `growLand` can be fetched, because `growLand` is async.
- The web server only sends the file types in `TYPES` and the folders in `MOUNTS`, both in `server/index.js`. PNG and JSON already work.
- A save stores the seed and the provinces, not the terrain. Changing `makeWorld` makes the map disagree with old saves. If you do, store which generator a game uses in `S`, and keep the old one for old saves.
- Only use data whose licence allows it to be published here, and note the source.

## Speed

The target is an ordinary laptop: Intel Iris Xe graphics, 1600 x 900, at about 40 frames per second or better. The picture lowers its own resolution when it falls behind (`tune` in `scene.js`), so check `table.scale` as well as `table.fps`.

- `window.table` is available in the browser console, for example `table.lookProvince(3)`, `table.overview()`, `table.fps`.
- The ground shader and the trees cost the most. Noise is read from a texture made at start-up (`noiseTexture`), because computing it in the shader was too slow.
- Repeated things use `InstancedMesh`. Shadows are redrawn only when something changes.
- Building the land blocks the page, so long loops call `tick()` to keep the loading bar moving.
