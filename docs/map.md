# The map

There are two maps. New games are fought over a **drawn land**, like a page from an old atlas. The lobby, and saves made before it, show the **3D table** with its round island. `S.land` tells them apart: older saves have none.

No model files and no images. Everything comes from a seed, and fonts are the only outside assets. The idea came from watching Azgaar's Fantasy Map Generator, but no code or data of it is used.

# The drawn land

## From seed to screen

```
drawLand(seed, n)         server/land.js           in the background, when the host begins. Unfair lands are thrown away
  -> growRealm(seed, n)   engine/realm.js          the land and everything on it
  -> packLand(w)          shared/land.js           small enough to send and to save
/land.json                server/index.js          the same text for every screen, kept in saves/<id>.land.json
  -> unpackLand(d)        shared/land.js
  -> makeAtlas(land)      public/table/atlas.js    once per game: outlines, woods, fields, bridges, places for names
  -> paint(...)           public/table/paint.js    the still picture, only when the view or the realm changes
  -> life(...)            public/table/life.js     all that moves, on every frame
```

| File in `public/table/` | Job |
|---|---|
| `drawn.js` | `DrawnMap`: camera, hands, and the pictures that slide under the camera |
| `atlas.js` | `makeAtlas` and `gather` (who holds what) |
| `paint.js` | `paint`, names, borders, fields, and `prepare` for pictures made ahead of time |
| `ground.js` | Ground of each season, and the sea |
| `stamps.js` | Trees, peaks, houses, drawn once and stamped many times |
| `towns.js` | Castles, villages, buildings, siege camps |
| `life.js` | Smoke, surf, ships, carts, herds, people, birds, weather, unrest |
| `battle.js` | Battles and sieges |
| `figures.js` | The little pictures of men, horses, ships and flags |
| `tools.js` | Colours, curves and other small helpers |

The phone draws its own small map from the same land, in `public/phone/map.js`.

## The land

The board is 1600 x 900 map units (`W`, `H`). Grids are 400 x 225 cells of 4 units (`GW`, `GH`, `CELL`), row by row. `cellOf(x, y)` gives the cell of a point.

- `provinces`: `id`, `name`, `kind` (`capital`, `home` or `wild`), `homeOf`, `biome`, `resource`, `adj`, `x`, `y`. Id 0 is the capital, and homes follow. In `S` the `y` is called `z`.
- `villages`: `x`, `y`, `province`, `kind`, `size` (1 to 3), `name`.
- `rivers`: lists of `[x, y, water]`. `roads` and `tracks`: lists of `[x, y]`. One route may be made of several `roads`, some only 2 points long, but every pair of neighbours is joined.
- `L`: about how far a cell is from the coast, above 0 on land. `E`: height from 0 to 1. `own`: which province. `main`: part of the big land, not an islet. `lake`.

Everything here is public. Never put anything secret in it.

Changing `growRealm` changes which land a seed gives. Saves are safe, because each has its land beside it, but one that has lost that file can no longer be opened.

## Drawing

- `paint` and `life` take a `view` of `{ x, y, z }`: the place of map point 0, 0 on the screen, and how many pixels a map unit takes.
- The camera never waits for a picture. Finished ones are moved and stretched, and a new one is painted out of sight, one piece a frame. A piece needs `wide` in its view, or its names get the wrong size.
- What a lord builds, a revolt, a siege or a new owner shows by itself, as long as it is in `pub.provinces`.
- Movement must follow only from the time and fixed seeds, so that any moment can be drawn by itself.
- Mountains are small on purpose: never wider than a castle. Gabriel asked for that.
- `gather` in `atlas.js` sets `ruin` on a burned village, from `burnt` in `publicView`: `at` is when, in played time, and `by` whose banners were seen. `paint.js` draws the ashes. `burning` in `life.js` adds a minute of fire and riders, then smoke for about a season.
- Smoke keeps away from the names of towns (`at.nameBoxes`), and village names from windmills.

## Speed

The target is Intel Iris Xe graphics at 1600 x 900. Measured there: 60 frames per second at rest, about 50 in flight, and 5 seconds from "Begin" to the map.

`window.table` is available in the browser console, for example `table.lookProvince(3)`, `table.overview()`, `table.fps`. `table.scale` is the sharpness of what moves, which drops first when the computer falls behind.

# The 3D table

Only for the lobby and for older saves. Do not build new things on it.

## From seed to screen

```
S.seed, S.n
  -> makeWorld(seed, n)    shared/world.js           towns, regions, names, neighbours   (server and browser)
  -> growLand(world)       public/table/land.js      heights, rivers, roads, forests     (browser only)
  -> WarTable.build(pub)   public/table/scene.js     turns that into meshes, once per game
  -> WarTable.sync(pub)    public/table/scene.js     castles, flags, sieges, seasons, on every update
```

Here the server never sends terrain. It sends the seed, and the browser grows the same land from it.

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

## Speed of the 3D table

The target is an ordinary laptop: Intel Iris Xe graphics, 1600 x 900, at about 40 frames per second or better. The picture lowers its own resolution when it falls behind (`tune` in `scene.js`), so check `table.scale` as well as `table.fps`.

- `window.table` is available in the browser console, for example `table.lookProvince(3)`, `table.overview()`, `table.fps`.
- The ground shader and the trees cost the most. Noise is read from a texture made at start-up (`noiseTexture`), because computing it in the shader was too slow.
- Repeated things use `InstancedMesh`. Shadows are redrawn only when something changes.
- Building the land blocks the page, so long loops call `tick()` to keep the loading bar moving.
