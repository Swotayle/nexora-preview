# PIXELVERSE 05E asset licenses

All model assets are stored locally as native `.glb` files and loaded at runtime from this folder. No runtime CDN request is used. No paid asset or remote model service is used.

| Asset | Use | License | Source |
| --- | --- | --- | --- |
| `models/sci-fi-spaceship.glb` | Player and enemy ship | CC0 1.0 Universal | [Grab3D Sci-Fi Spaceship](https://grab3d.com/models/sci-fi/sci-fi-spaceship/) |
| `models/asteroid.glb` | Reusable asteroid field | CC0 1.0 Universal | [Grab3D Asteroid](https://grab3d.com/models/sci-fi/asteroid/) |
| `models/sports-car.glb` | Rival and traffic cars only | CC0 1.0 Universal | [Grab3D Sports Car](https://grab3d.com/models/vehicles/sports-car/) |
| `models/neon-runner.glb` | Animated player character | CC0 1.0 Universal | [Three.js RobotExpressive example](https://github.com/mrdoob/three.js/tree/r187/examples/models/gltf/RobotExpressive) |
| Skyline Drift player vehicle | Original runtime-generated Bayside-blue R34-inspired coupe with dual projector lamps, four round rear lamps, spoiler, glass, and detailed wheels | NEXORA project code | Created for PIXELVERSE; not a licensed Nissan model and not an exact GT-R replica |
| Memory Matrix cards and symbols | Original runtime-generated 3D geometry and holographic artwork | NEXORA project code | Created for PIXELVERSE; no external image/model assets |

Grab3D's [license page](https://grab3d.com/license/) identifies its CC0 1.0 model downloads as public domain. The Three.js example README identifies the RobotExpressive model as CC0 by Tomás Laulhé, with modifications by Don McCurdy; the animation clips are distributed with that asset. Model transforms are normalized at load time for the game scenes; the files remain in their downloaded form.

The bundled Three.js r187 engine and example modules are under the [MIT License](https://github.com/mrdoob/three.js/blob/r187/LICENSE), included at `vendor/three/LICENSE`. Their code is hosted locally; browser gameplay makes no runtime requests to a model CDN. No redistributable, exact R34 model with a verifiable license was established, so the player car is an original R34-inspired design. The sports-car GLB is used only for rivals and traffic and is not presented as an R34.

